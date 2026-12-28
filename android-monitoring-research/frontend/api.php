<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

send_security_headers();
start_secure_session();

if (!is_authenticated()) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(401);
    echo json_encode(['error' => 'Authentication required']);
    exit;
}

$allowedGet = ['system', 'disks', 'apps', 'installed-apps', 'processes', 'ports', 'hardware', 'files', 'preview', 'update-status'];
$allowedPost = ['open', 'app-action', 'launch-app', 'check-update'];

$route = trim((string)($_GET['route'] ?? ''));
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && !in_array($route, $allowedGet, true)) {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(404);
    echo json_encode(['error' => 'Unknown API route']);
    exit;
}

if ($method === 'POST') {
    if (!in_array($route, $allowedPost, true)) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(404);
        echo json_encode(['error' => 'Unknown API route']);
        exit;
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!verify_csrf($csrf)) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(403);
        echo json_encode(['error' => 'Invalid CSRF token']);
        exit;
    }
} elseif ($method !== 'GET') {
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

// Release PHP session lock immediately so parallel dashboard requests don't block each other while polling commands
session_write_close();

$queryParams = [];
if ($route === 'files' && isset($_GET['path']) && $_GET['path'] !== '') {
    $queryParams['path'] = (string)$_GET['path'];
} elseif ($route === 'preview') {
    if (isset($_GET['pid']) && $_GET['pid'] !== '') {
        $queryParams['pid'] = (string)$_GET['pid'];
    }
    if (isset($_GET['hwnd']) && $_GET['hwnd'] !== '') {
        $queryParams['hwnd'] = (string)$_GET['hwnd'];
    }
} elseif ($route === 'installed-apps' && isset($_GET['refresh']) && $_GET['refresh'] === '1') {
    $queryParams['refresh'] = '1';
}

$rawBody = $method === 'POST' ? (file_get_contents('php://input') ?: '{}') : null;
$deviceKey = trim((string)($_GET['device'] ?? ''));

// --- Resolve device from MySQL `devices` registry ---
$pdo = null;
$dev = null;
try {
    $pdo = get_db();
    if ($deviceKey !== '') {
        $stmt = $pdo->prepare(
            'SELECT `device_key`, `hostname`, `ip`, `lan_ip`, `port`, `telemetry_json`,
                    GREATEST(0, TIMESTAMPDIFF(SECOND, `last_seen_at`, NOW())) AS `age_sec`
             FROM `devices` WHERE `device_key` = :k LIMIT 1'
        );
        $stmt->execute([':k' => $deviceKey]);
        $dev = $stmt->fetch() ?: null;
        if (!$dev) {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(404);
            echo json_encode(['error' => 'Selected device not found']);
            exit;
        }
    } else {
        $stmt = $pdo->query(
            'SELECT `device_key`, `hostname`, `ip`, `lan_ip`, `port`, `telemetry_json`,
                    GREATEST(0, TIMESTAMPDIFF(SECOND, `last_seen_at`, NOW())) AS `age_sec`
             FROM `devices` ORDER BY `last_seen_at` DESC LIMIT 1'
        );
        $dev = $stmt->fetch() ?: null;
    }
} catch (Throwable $e) {
    $pdo = null;
}

// --- Outbound Push/Poll Cloud Mode (works on Hostinger / public internet with zero open ports) ---
if ($pdo instanceof PDO && $dev && !empty($dev['telemetry_json'])) {
    $resolvedKey = (string)$dev['device_key'];
    $ageSec = (int)$dev['age_sec'];

    // Mark device as actively viewed so agent speeds up sync & command polling
    if ($route === 'system' || $method === 'POST' || $route === 'preview' || $route === 'files') {
        $pdo->prepare('UPDATE `devices` SET `last_viewed_at` = NOW() WHERE `device_key` = :k')
            ->execute([':k' => $resolvedKey]);
    }

    if ($ageSec > 90) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(502);
        echo json_encode([
            'error' => "Device {$dev['hostname']} is offline (last seen {$ageSec}s ago)",
        ]);
        exit;
    }

    // 1. Instant snapshot routes served straight from MySQL telemetry_json
    $snapshotMap = [
        'system' => 'system',
        'disks' => 'disks',
        'apps' => 'apps',
        'processes' => 'processes',
        'ports' => 'ports',
        'hardware' => 'hardware',
        'update-status' => 'updateStatus',
    ];
    if ($method === 'GET' && isset($snapshotMap[$route])) {
        $telemetry = json_decode((string)$dev['telemetry_json'], true);
        $key = $snapshotMap[$route];
        $val = (is_array($telemetry) && array_key_exists($key, $telemetry)) ? $telemetry[$key] : null;
        if ($val === null) {
            $val = in_array($route, ['disks', 'apps', 'processes', 'ports'], true) ? [] : new stdClass();
        }
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($val, JSON_UNESCAPED_SLASHES);
        exit;
    }

    // 2. Interactive / on-demand routes relayed via `device_commands` queue
    $cmdPayload = $method === 'POST'
        ? (json_decode((string)$rawBody, true) ?: [])
        : $queryParams;

    $ins = $pdo->prepare(
        'INSERT INTO `device_commands` (`device_key`, `command`, `payload_json`, `status`, `created_at`)
         VALUES (:k, :c, :p, \'pending\', NOW())'
    );
    $ins->execute([
        ':k' => $resolvedKey,
        ':c' => $route,
        ':p' => json_encode($cmdPayload, JSON_UNESCAPED_SLASHES),
    ]);
    $cmdId = (int)$pdo->lastInsertId();

    $deadline = microtime(true) + ($route === 'preview' ? 8.0 : 9.0);
    $pollStmt = $pdo->prepare(
        'SELECT `status`, `result_json`, `result_blob`, `result_mime`
         FROM `device_commands` WHERE `id` = :id LIMIT 1'
    );

    while (microtime(true) < $deadline) {
        usleep(150000); // 150ms
        $pollStmt->execute([':id' => $cmdId]);
        $row = $pollStmt->fetch();
        if (!$row || $row['status'] === 'pending') {
            continue;
        }

        if ($row['status'] === 'error') {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(500);
            echo ($row['result_json'] !== null && $row['result_json'] !== '')
                ? $row['result_json']
                : json_encode(['error' => 'Agent command failed']);
            exit;
        }

        $mime = (string)($row['result_mime'] ?: 'application/json; charset=utf-8');
        if (str_starts_with($mime, 'image/') && $row['result_blob'] !== null) {
            header('Content-Type: ' . $mime);
            header('Cache-Control: no-store');
            echo $row['result_blob'];
            exit;
        }

        header('Content-Type: ' . $mime);
        echo ($row['result_json'] !== null && $row['result_json'] !== '') ? $row['result_json'] : '{}';
        exit;
    }

    header('Content-Type: application/json; charset=utf-8');
    http_response_code(504);
    echo json_encode(['error' => "Timed out waiting for {$dev['hostname']} to respond to '{$route}'"]);
    exit;
}

// --- Legacy Direct HTTP Proxy Fallback (for local LAN/Node agents with port > 0) ---
$query = $queryParams ? ('?' . http_build_query($queryParams)) : '';
$apiToken = get_api_token();
$isBinary = ($route === 'preview');
$configuredBase = app_config()['backend_url'];
$candidates = [];

if ($dev && (int)$dev['port'] > 0) {
    $p = (int)$dev['port'];
    $ip = trim((string)$dev['ip']);
    $lanIp = trim((string)$dev['lan_ip']);
    if ($ip !== '') $candidates[] = "http://{$ip}:{$p}";
    if ($ip === 'host.docker.internal') $candidates[] = "http://127.0.0.1:{$p}";
    if ($lanIp !== '' && $lanIp !== $ip) $candidates[] = "http://{$lanIp}:{$p}";
}
if (!$candidates) {
    $candidates = $configuredBase !== ''
        ? [$configuredBase]
        : ['http://host.docker.internal:3000', 'http://127.0.0.1:3000'];
}
$candidates = array_values(array_unique($candidates));

function proxy_request(string $url, string $method, string $token, ?string $body, bool $isBinary): array {
    $headers = [
        'Accept: ' . ($isBinary ? 'image/jpeg, application/json' : 'application/json'),
        'X-API-Token: ' . $token,
    ];
    if ($method === 'POST') {
        $headers[] = 'Content-Type: application/json';
    }

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_CONNECTTIMEOUT => 2,
            CURLOPT_TIMEOUT => 10,
        ]);
        if ($method === 'POST' && $body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        }
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $contentType = (string)(curl_getinfo($ch, CURLINFO_CONTENT_TYPE) ?: '');
        $err = curl_error($ch);
        curl_close($ch);
        if ($resp === false || $status === 0) {
            return [false, 502, $err ?: 'Connection failed', 'application/json; charset=utf-8'];
        }
        return [true, $status, $resp, $contentType ?: 'application/json; charset=utf-8'];
    }

    return [false, 502, 'cURL extension unavailable', 'application/json; charset=utf-8'];
}

$errors = [];
foreach ($candidates as $base) {
    $targetUrl = $base . '/api/' . $route . $query;
    [$ok, $status, $payload, $contentType] = proxy_request($targetUrl, $method, $apiToken, $rawBody, $isBinary);
    if ($ok) {
        header('Content-Type: ' . $contentType);
        http_response_code($status);
        echo $payload;
        exit;
    }
    $errors[] = "{$base} -> {$payload}";
}

header('Content-Type: application/json; charset=utf-8');
http_response_code(502);
echo json_encode([
    'error' => 'Monitor backend unreachable (' . implode(' | ', $errors) . ')',
]);
