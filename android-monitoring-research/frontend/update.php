<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

send_security_headers();
start_secure_session();

$releasesDir = __DIR__ . '/releases';
$releaseFile = $releasesDir . '/pc-hub.exe';
$manifestFile = $releasesDir . '/manifest.json';

function has_valid_api_token(): bool {
    $provided = $_SERVER['HTTP_X_API_TOKEN'] ?? '';
    return is_string($provided) && $provided !== '' && hash_equals(get_api_token(), $provided);
}

function read_manifest(string $manifestFile, string $releaseFile): ?array {
    if (!is_file($manifestFile) || !is_file($releaseFile)) {
        return null;
    }
    $raw = @file_get_contents($manifestFile);
    if ($raw === false) return null;
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = trim((string)($_GET['action'] ?? ''));

// --- GET: manifest or download (allowed via PHP session OR X-API-Token) ---
if ($method === 'GET') {
    if (!is_authenticated() && !has_valid_api_token()) {
        header('Content-Type: application/json; charset=utf-8');
        http_response_code(401);
        echo json_encode(['error' => 'Unauthorized']);
        exit;
    }

    if ($action === 'manifest') {
        header('Content-Type: application/json; charset=utf-8');
        $manifest = read_manifest($manifestFile, $releaseFile);
        echo json_encode(['available' => $manifest !== null, 'manifest' => $manifest]);
        exit;
    }

    if ($action === 'download') {
        $manifest = read_manifest($manifestFile, $releaseFile);
        if (!$manifest || !is_file($releaseFile)) {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(404);
            echo json_encode(['error' => 'No uploaded release available']);
            exit;
        }
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="pc-hub.exe"');
        header('X-Update-SHA256: ' . ($manifest['sha256'] ?? ''));
        header('Content-Length: ' . (string)filesize($releaseFile));
        readfile($releaseFile);
        exit;
    }

    header('Content-Type: application/json; charset=utf-8');
    http_response_code(400);
    echo json_encode(['error' => 'Invalid action (use manifest or download)']);
    exit;
}

// --- POST: upload a new pc-hub.exe release (requires PHP session + CSRF) ---
if ($method === 'POST') {
    header('Content-Type: application/json; charset=utf-8');

    if (!is_authenticated()) {
        http_response_code(401);
        echo json_encode(['error' => 'Authentication required']);
        exit;
    }

    $csrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
    if (!verify_csrf($csrf)) {
        http_response_code(403);
        echo json_encode(['error' => 'Invalid CSRF token']);
        exit;
    }

    if (empty($_FILES['file']) || ($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        http_response_code(400);
        echo json_encode(['error' => 'Please select a valid pc-hub.exe file to upload']);
        exit;
    }

    $origName = (string)($_FILES['file']['name'] ?? '');
    $tmpPath = (string)($_FILES['file']['tmp_name'] ?? '');
    $size = (int)($_FILES['file']['size'] ?? 0);

    if (!preg_match('/\.exe$/i', $origName)) {
        http_response_code(400);
        echo json_encode(['error' => 'Only .exe files are allowed']);
        exit;
    }

    if ($size < 1024 || $size > 10 * 1024 * 1024) {
        http_response_code(400);
        echo json_encode(['error' => 'File must be between 1 KB and 10 MB']);
        exit;
    }

    $content = @file_get_contents($tmpPath);
    if ($content === false || substr($content, 0, 2) !== 'MZ') {
        http_response_code(400);
        echo json_encode(['error' => 'Uploaded file is not a valid Windows executable (.exe)']);
        exit;
    }

    if (!is_dir($releasesDir) && !@mkdir($releasesDir, 0755, true)) {
        http_response_code(500);
        echo json_encode(['error' => 'Could not create releases directory']);
        exit;
    }

    // Protect releases directory from direct web access
    $htaccess = $releasesDir . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents($htaccess, "Require all denied\n");
    }

    $version = trim((string)($_POST['version'] ?? ''));
    if ($version === '') {
        $version = date('Y.m.d-His');
    }
    $notes = trim((string)($_POST['notes'] ?? ''));
    $sha256 = hash('sha256', $content);

    $tmpSave = $releaseFile . '.tmp';
    if (@file_put_contents($tmpSave, $content) === false || !@rename($tmpSave, $releaseFile)) {
        http_response_code(500);
        echo json_encode(['error' => 'Failed to save uploaded release']);
        exit;
    }

    $manifest = [
        'version' => $version,
        'sha256' => $sha256,
        'size' => strlen($content),
        'filename' => 'pc-hub.exe',
        'notes' => $notes,
        'uploadedBy' => $_SESSION['pc_hub_user'] ?? 'admin',
        'uploadedAt' => gmdate('c'),
    ];
    @file_put_contents($manifestFile, json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

    echo json_encode(['ok' => true, 'manifest' => $manifest]);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
http_response_code(405);
echo json_encode(['error' => 'Method not allowed']);
