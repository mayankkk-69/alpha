<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

send_security_headers();
header('Content-Type: application/json; charset=utf-8');

$provided = $_SERVER['HTTP_X_API_TOKEN'] ?? '';
if (!is_string($provided) || $provided === '' || !hash_equals(get_api_token(), $provided)) {
    http_response_code(401);
    echo json_encode(['error' => 'Unauthorized: invalid or missing X-API-Token']);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

function agent_normalize_ip(string $raw): string {
    $ip = trim($raw);
    if (str_starts_with($ip, '::ffff:')) {
        $ip = substr($ip, 7);
    }
    return $ip;
}

function agent_fetch_pending_commands(PDO $pdo, string $deviceKey): array {
    $stmt = $pdo->prepare(
        'SELECT `id`, `command`, `payload_json`
         FROM `device_commands`
         WHERE `device_key` = :k AND `status` = \'pending\' AND `created_at` >= DATE_SUB(NOW(), INTERVAL 60 SECOND)
         ORDER BY `id` ASC
         LIMIT 10'
    );
    $stmt->execute([':k' => $deviceKey]);
    $rows = $stmt->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $payload = json_decode((string)($r['payload_json'] ?? '{}'), true);
        $out[] = [
            'id' => (int)$r['id'],
            'command' => (string)$r['command'],
            'payload' => is_array($payload) ? $payload : [],
        ];
    }
    return $out;
}

function agent_is_actively_viewed(PDO $pdo, string $deviceKey): bool {
    $stmt = $pdo->prepare(
        'SELECT CASE WHEN `last_viewed_at` IS NOT NULL AND `last_viewed_at` >= DATE_SUB(NOW(), INTERVAL 25 SECOND) THEN 1 ELSE 0 END
         FROM `devices` WHERE `device_key` = :k LIMIT 1'
    );
    $stmt->execute([':k' => $deviceKey]);
    return (int)$stmt->fetchColumn() === 1;
}

$action = trim((string)($_GET['action'] ?? 'sync'));

try {
    $pdo = get_db();

    // --- 1. Full telemetry sync + fetch pending commands ---
    if ($action === 'sync') {
        $raw = file_get_contents('php://input') ?: '{}';
        $data = json_decode($raw, true);
        if (!is_array($data)) {
            http_response_code(400);
            echo json_encode(['error' => 'Invalid JSON body']);
            exit;
        }

        $hostname = substr(trim((string)($data['hostname'] ?? '')), 0, 128);
        $deviceKey = substr(trim((string)($data['deviceKey'] ?? $hostname)), 0, 128);
        if ($deviceKey === '' || $hostname === '') {
            http_response_code(400);
            echo json_encode(['error' => 'deviceKey and hostname are required']);
            exit;
        }

        $port = max(0, min(65535, (int)($data['port'] ?? 0)));
        $version = substr(trim((string)($data['version'] ?? '')), 0, 32);
        $osInfo = substr(trim((string)($data['osInfo'] ?? '')), 0, 128);
        $remoteIp = agent_normalize_ip((string)($_SERVER['REMOTE_ADDR'] ?? ''));

        $lanIp = '';
        if (!empty($data['ips']) && is_array($data['ips'])) {
            foreach ($data['ips'] as $ipItem) {
                $cand = is_array($ipItem) ? trim((string)($ipItem['address'] ?? '')) : trim((string)$ipItem);
                if ($cand !== '' && filter_var($cand, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
                    $lanIp = $cand;
                    break;
                }
            }
        }

        $telemetryJson = isset($data['telemetry']) && is_array($data['telemetry'])
            ? json_encode($data['telemetry'], JSON_UNESCAPED_SLASHES)
            : null;

        $stmt = $pdo->prepare(
            'INSERT INTO `devices` (`device_key`, `hostname`, `ip`, `lan_ip`, `port`, `version`, `os_info`, `telemetry_json`, `last_seen_at`)
             VALUES (:k, :h, :ip, :lan, :p, :v, :os, :tel, NOW())
             ON DUPLICATE KEY UPDATE
               `hostname` = VALUES(`hostname`),
               `ip` = VALUES(`ip`),
               `lan_ip` = VALUES(`lan_ip`),
               `port` = VALUES(`port`),
               `version` = VALUES(`version`),
               `os_info` = VALUES(`os_info`),
               `telemetry_json` = COALESCE(VALUES(`telemetry_json`), `telemetry_json`),
               `last_seen_at` = NOW()'
        );
        $stmt->execute([
            ':k' => $deviceKey,
            ':h' => $hostname,
            ':ip' => $remoteIp,
            ':lan' => $lanIp,
            ':p' => $port,
            ':v' => $version,
            ':os' => $osInfo,
            ':tel' => $telemetryJson,
        ]);

        // Opportunistic cleanup of old commands (> 5 minutes)
        if (random_int(1, 10) === 1) {
            $pdo->exec('DELETE FROM `device_commands` WHERE `created_at` < DATE_SUB(NOW(), INTERVAL 5 MINUTE)');
        }

        $active = agent_is_actively_viewed($pdo, $deviceKey);
        $commands = agent_fetch_pending_commands($pdo, $deviceKey);

        echo json_encode([
            'ok' => true,
            'active' => $active,
            'pollMs' => $active ? 1500 : 10000,
            'commands' => $commands,
        ]);
        exit;
    }

    // --- 2. Lightweight command poll (used during active viewing for fast responses) ---
    if ($action === 'poll') {
        $data = json_decode(file_get_contents('php://input') ?: '{}', true);
        $deviceKey = is_array($data) ? trim((string)($data['deviceKey'] ?? '')) : '';
        if ($deviceKey === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Missing deviceKey']);
            exit;
        }
        $active = agent_is_actively_viewed($pdo, $deviceKey);
        $commands = agent_fetch_pending_commands($pdo, $deviceKey);
        echo json_encode([
            'ok' => true,
            'active' => $active,
            'commands' => $commands,
        ]);
        exit;
    }

    // --- 3. Command result upload (JSON or binary JPEG) ---
    if ($action === 'result') {
        $cmdId = (int)($_GET['id'] ?? 0);
        $status = trim((string)($_GET['status'] ?? 'done'));
        if ($status !== 'done' && $status !== 'error') {
            $status = 'done';
        }
        if ($cmdId <= 0) {
            http_response_code(400);
            echo json_encode(['error' => 'Missing or invalid command id']);
            exit;
        }

        $contentType = strtolower(trim((string)($_SERVER['CONTENT_TYPE'] ?? 'application/json')));
        $rawBody = file_get_contents('php://input');
        if ($rawBody === false) {
            $rawBody = '';
        }

        if (str_starts_with($contentType, 'image/')) {
            $stmt = $pdo->prepare(
                'UPDATE `device_commands`
                 SET `status` = :s, `result_blob` = :b, `result_mime` = :m, `completed_at` = NOW()
                 WHERE `id` = :id'
            );
            $stmt->bindValue(':s', $status);
            $stmt->bindValue(':b', $rawBody, PDO::PARAM_LOB);
            $stmt->bindValue(':m', $contentType);
            $stmt->bindValue(':id', $cmdId, PDO::PARAM_INT);
            $stmt->execute();
        } else {
            $decoded = json_decode($rawBody, true);
            if ($status === 'done' && is_array($decoded) && !empty($decoded['imageBase64']) && is_string($decoded['imageBase64'])) {
                $bin = base64_decode($decoded['imageBase64'], true);
                if ($bin !== false) {
                    $mime = !empty($decoded['mime']) && is_string($decoded['mime']) ? $decoded['mime'] : 'image/jpeg';
                    $stmt = $pdo->prepare(
                        'UPDATE `device_commands`
                         SET `status` = :s, `result_blob` = :b, `result_mime` = :m, `completed_at` = NOW()
                         WHERE `id` = :id'
                    );
                    $stmt->bindValue(':s', $status);
                    $stmt->bindValue(':b', $bin, PDO::PARAM_LOB);
                    $stmt->bindValue(':m', $mime);
                    $stmt->bindValue(':id', $cmdId, PDO::PARAM_INT);
                    $stmt->execute();
                    echo json_encode(['ok' => true, 'id' => $cmdId]);
                    exit;
                }
            }

            $stmt = $pdo->prepare(
                'UPDATE `device_commands`
                 SET `status` = :s, `result_json` = :j, `result_mime` = \'application/json; charset=utf-8\', `completed_at` = NOW()
                 WHERE `id` = :id'
            );
            $stmt->execute([
                ':s' => $status,
                ':j' => $rawBody,
                ':id' => $cmdId,
            ]);
        }

        echo json_encode(['ok' => true, 'id' => $cmdId]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['error' => 'Unknown action (use sync, poll, or result)']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Database error: ' . $e->getMessage()]);
}
