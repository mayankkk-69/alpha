<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

send_security_headers();
start_secure_session();
header('Content-Type: application/json; charset=utf-8');

function has_valid_device_token(): bool {
    $provided = $_SERVER['HTTP_X_API_TOKEN'] ?? '';
    return is_string($provided) && $provided !== '' && hash_equals(get_api_token(), $provided);
}

function normalize_ip(string $raw): string {
    $ip = trim($raw);
    if (str_starts_with($ip, '::ffff:')) {
        $ip = substr($ip, 7);
    }
    return $ip;
}

function is_docker_or_local_ip(string $ip): bool {
    if ($ip === '' || $ip === '127.0.0.1' || $ip === '::1') {
        return true;
    }
    // Docker bridge gateways on Windows/Linux (e.g. 172.17.0.1, 172.18.0.1, 192.168.65.1)
    if (preg_match('/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.1$/', $ip)) {
        return true;
    }
    if ($ip === '192.168.65.1' || $ip === '192.168.65.254') {
        return true;
    }
    return false;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = trim((string)($_GET['action'] ?? ''));

// --- GET: list registered devices (requires PHP session) ---
if ($method === 'GET') {
    if (!is_authenticated()) {
        http_response_code(401);
        echo json_encode(['error' => 'Authentication required']);
        exit;
    }

    try {
        $pdo = get_db();
        $stmt = $pdo->query(
            'SELECT `id`, `device_key`, `hostname`, `ip`, `lan_ip`, `port`, `version`, `os_info`,
                    `last_seen_at`,
                    GREATEST(0, TIMESTAMPDIFF(SECOND, `last_seen_at`, NOW())) AS `age_sec`
             FROM `devices`
             ORDER BY `last_seen_at` DESC, `hostname` ASC'
        );
        $rows = $stmt->fetchAll();
        $devices = array_map(static function (array $r): array {
            $age = (int)$r['age_sec'];
            return [
                'id' => (int)$r['id'],
                'deviceKey' => (string)$r['device_key'],
                'hostname' => (string)$r['hostname'],
                'ip' => (string)$r['ip'],
                'lanIp' => (string)$r['lan_ip'],
                'port' => (int)$r['port'],
                'version' => (string)$r['version'],
                'osInfo' => (string)$r['os_info'],
                'lastSeenAt' => (string)$r['last_seen_at'],
                'ageSec' => $age,
                'online' => $age <= 90,
            ];
        }, $rows);

        echo json_encode(['devices' => $devices]);
        exit;
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => 'Database error: ' . $e->getMessage()]);
        exit;
    }
}

// --- POST ?action=delete: remove a device (requires PHP session + CSRF) ---
if ($method === 'POST' && $action === 'delete') {
    if (!is_authenticated()) {
        http_response_code(401);
        echo json_encode(['error' => 'Authentication required']);
        exit;
    }
    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!verify_csrf($csrf)) {
        http_response_code(403);
        echo json_encode(['error' => 'Invalid CSRF token']);
        exit;
    }

    $body = json_decode(file_get_contents('php://input') ?: '{}', true);
    $deviceKey = is_array($body) ? trim((string)($body['deviceKey'] ?? '')) : '';
    if ($deviceKey === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Missing deviceKey']);
        exit;
    }

    try {
        $pdo = get_db();
        $stmt = $pdo->prepare('DELETE FROM `devices` WHERE `device_key` = :k');
        $stmt->execute([':k' => $deviceKey]);
        echo json_encode(['ok' => true, 'deleted' => $stmt->rowCount()]);
        exit;
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => 'Database error: ' . $e->getMessage()]);
        exit;
    }
}

// --- POST (default): agent check-in / heartbeat (requires X-API-Token) ---
if ($method === 'POST') {
    if (!has_valid_device_token()) {
        http_response_code(401);
        echo json_encode(['error' => 'Unauthorized: invalid or missing X-API-Token']);
        exit;
    }

    $raw = file_get_contents('php://input') ?: '{}';
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid JSON body']);
        exit;
    }

    $hostname = substr(trim((string)($data['hostname'] ?? '')), 0, 128);
    $deviceKey = substr(trim((string)($data['deviceKey'] ?? $hostname)), 0, 128);
    $port = (int)($data['port'] ?? 0);
    $version = substr(trim((string)($data['version'] ?? '')), 0, 32);
    $osInfo = substr(trim((string)($data['osInfo'] ?? '')), 0, 128);
    $lanIp = '';
    if (!empty($data['ips']) && is_array($data['ips'])) {
        foreach ($data['ips'] as $ipItem) {
            $cand = is_array($ipItem) ? trim((string)($ipItem['address'] ?? '')) : trim((string)$ipItem);
            if ($cand !== '' && filter_var($cand, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
                $lanIp = $cand;
                break;
            }
        }
    } elseif (!empty($data['lanIp'])) {
        $lanIp = substr(trim((string)$data['lanIp']), 0, 64);
    }

    if ($deviceKey === '' || $hostname === '' || $port <= 0 || $port > 65535) {
        http_response_code(400);
        echo json_encode(['error' => 'deviceKey, hostname, and valid port are required']);
        exit;
    }

    $remoteIp = normalize_ip((string)($_SERVER['REMOTE_ADDR'] ?? ''));
    $reachIp = is_docker_or_local_ip($remoteIp) ? 'host.docker.internal' : $remoteIp;

    try {
        $pdo = get_db();
        $stmt = $pdo->prepare(
            'INSERT INTO `devices` (`device_key`, `hostname`, `ip`, `lan_ip`, `port`, `version`, `os_info`, `last_seen_at`)
             VALUES (:k, :h, :ip, :lan, :p, :v, :os, NOW())
             ON DUPLICATE KEY UPDATE
               `hostname` = VALUES(`hostname`),
               `ip` = VALUES(`ip`),
               `lan_ip` = VALUES(`lan_ip`),
               `port` = VALUES(`port`),
               `version` = VALUES(`version`),
               `os_info` = VALUES(`os_info`),
               `last_seen_at` = NOW()'
        );
        $stmt->execute([
            ':k' => $deviceKey,
            ':h' => $hostname,
            ':ip' => $reachIp,
            ':lan' => $lanIp,
            ':p' => $port,
            ':v' => $version,
            ':os' => $osInfo,
        ]);

        echo json_encode([
            'ok' => true,
            'deviceKey' => $deviceKey,
            'hostname' => $hostname,
            'ip' => $reachIp,
            'lanIp' => $lanIp,
            'port' => $port,
        ]);
        exit;
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['error' => 'Database error: ' . $e->getMessage()]);
        exit;
    }
}

http_response_code(405);
echo json_encode(['error' => 'Method not allowed']);
