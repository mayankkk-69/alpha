<?php
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'reason' => 'Method not allowed']);
    exit;
}

// Load .env from gg/.env
$envPath = dirname(__DIR__) . '/.env';
$env = [];
if (is_file($envPath) && is_readable($envPath)) {
    foreach (file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
        [$k, $v] = explode('=', $line, 2);
        $env[trim($k)] = trim($v, " \t\n\r\0\x0B\"'");
    }
}

$apiKey = $env['GROQ_API_KEY'] ?? getenv('GROQ_API_KEY') ?: '';
$model  = $env['GROQ_MODEL'] ?? getenv('GROQ_MODEL') ?: 'llama-3.1-8b-instant';

if ($apiKey === '') {
    echo json_encode(['ok' => false, 'fallback' => true, 'reason' => 'GROQ_API_KEY not set in .env']);
    exit;
}

$raw = file_get_contents('php://input');
$input = json_decode($raw ?: '{}', true);
if (!is_array($input) || empty($input['npcs'])) {
    echo json_encode(['ok' => false, 'reason' => 'Invalid payload']);
    exit;
}

$world = $input['world'] ?? [];
$npcs  = $input['npcs'] ?? [];

$prompt = "You direct realistic street NPCs in an Indian open-world driving game (Delhi).\n"
    . "World: " . json_encode($world) . "\n"
    . "Nearby NPCs: " . json_encode($npcs) . "\n"
    . "Rules: make every NPC action reasonable for the situation — "
    . "if policeHeat>=1 or (playerSpeedKmh>85 and distM<10) -> flee (speedMult 1.5); "
    . "if drifting==true and distM>=8 -> cheer (speedMult 0, impressed Hinglish quip); "
    . "if weather=='monsoon' -> hurry (speedMult 1.35, rain/chai quip); "
    . "if playerSpeedKmh<15 -> stroll or pause peacefully and admire vehicle/street.\n"
    . "Return ONLY JSON: {\"decisions\":[{\"id\":number,\"behavior\":\"stroll\"|\"pause\"|\"hurry\"|\"cheer\"|\"flee\",\"speedMult\":number,\"quip\":string,\"turn\":boolean}]}. "
    . "Keep quip natural Hinglish (max 5 words, empty string for some so not everyone talks at once).";

$payload = json_encode([
    'model' => $model,
    'response_format' => ['type' => 'json_object'],
    'messages' => [
        ['role' => 'user', 'content' => $prompt]
    ],
    'temperature' => 0.7,
    'max_tokens' => 280
]);

$responseBody = false;
$httpCode = 0;

if (function_exists('curl_init')) {
    $ch = curl_init('https://api.groq.com/openai/v1/chat/completions');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_TIMEOUT => 8,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $apiKey
        ]
    ]);
    $responseBody = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
} else {
    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/json\r\nAuthorization: Bearer " . $apiKey . "\r\n",
            'content' => $payload,
            'timeout' => 8,
            'ignore_errors' => true
        ]
    ]);
    $responseBody = @file_get_contents('https://api.groq.com/openai/v1/chat/completions', false, $ctx);
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $httpCode = (int)$m[1];
    }
}

if (!$responseBody || $httpCode < 200 || $httpCode >= 300) {
    echo json_encode(['ok' => false, 'fallback' => true, 'reason' => 'Groq HTTP ' . $httpCode]);
    exit;
}

$data = json_decode($responseBody, true);
$content = $data['choices'][0]['message']['content'] ?? '';
$parsed = json_decode($content, true);
$decisions = $parsed['decisions'] ?? (is_array($parsed) ? $parsed : []);

echo json_encode(['ok' => true, 'decisions' => $decisions]);
