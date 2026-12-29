<?php
/**
 * Safe PHP proxy & local disk cache for real satellite imagery tiles (Esri World Imagery).
 * Usage: api/tile.php?z=16&x=46818&y=27360
 * Prevents browser CORS tainting on WebGL textures & radar canvas and speeds up repeat loads.
 */

$z = filter_input(INPUT_GET, 'z', FILTER_VALIDATE_INT);
$x = filter_input(INPUT_GET, 'x', FILTER_VALIDATE_INT);
$y = filter_input(INPUT_GET, 'y', FILTER_VALIDATE_INT);

if ($z === false || $z === null || $x === false || $x === null || $y === false || $y === null) {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Invalid z/x/y parameters']);
    exit;
}

if ($z < 10 || $z > 19) {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Zoom must be between 10 and 19']);
    exit;
}

$maxIndex = (1 << $z) - 1;
if ($x < 0 || $x > $maxIndex || $y < 0 || $y > $maxIndex) {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Tile coordinates out of bounds']);
    exit;
}

$cacheDir = __DIR__ . '/../cache/tiles';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}

$cacheFile = sprintf('%s/%d_%d_%d.jpg', $cacheDir, $z, $x, $y);

// Serve cached tile immediately if available and non-empty
if (is_file($cacheFile) && filesize($cacheFile) > 512) {
    header('Content-Type: image/jpeg');
    header('Cache-Control: public, max-age=2592000');
    header('X-Tile-Cache: HIT');
    readfile($cacheFile);
    exit;
}

// Fetch from Esri World Imagery (Note: Esri URL order is /{z}/{y}/{x})
$remoteUrl = sprintf(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/%d/%d/%d',
    $z,
    $y,
    $x
);

$data = false;
if (function_exists('curl_init')) {
    $ch = curl_init($remoteUrl);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_USERAGENT => 'GalliRush3D/1.0 (Local Open-World Game)',
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($response !== false && $httpCode === 200 && strlen($response) > 512) {
        $data = $response;
    }
} else {
    $ctx = stream_context_create([
        'http' => [
            'timeout' => 8,
            'header' => "User-Agent: GalliRush3D/1.0\r\n",
        ],
    ]);
    $response = @file_get_contents($remoteUrl, false, $ctx);
    if ($response !== false && strlen($response) > 512) {
        $data = $response;
    }
}

if ($data === false) {
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode(['error' => 'Failed to fetch satellite tile']);
    exit;
}

@file_put_contents($cacheFile, $data, LOCK_EX);

header('Content-Type: image/jpeg');
header('Cache-Control: public, max-age=2592000');
header('X-Tile-Cache: MISS');
echo $data;
