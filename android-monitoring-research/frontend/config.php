<?php
declare(strict_types=1);

/**
 * PC Command Center — Central PHP Configuration & .env Loader
 * Works on Hostinger / shared PHP hosting even when putenv() is disabled.
 */

function parse_env_file(string $path): array {
    $values = [];
    if (!is_file($path) || !is_readable($path)) {
        return $values;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if (!is_array($lines)) {
        return $values;
    }

    foreach ($lines as $idx => $line) {
        if ($idx === 0 && str_starts_with($line, "\xEF\xBB\xBF")) {
            $line = substr($line, 3); // Strip UTF-8 BOM
        }
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $eqPos = strpos($trimmed, '=');
        if ($eqPos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $eqPos));
        $val = trim(substr($trimmed, $eqPos + 1));

        if ($key === '') {
            continue;
        }
        // Strip surrounding single or double quotes
        if (
            (str_starts_with($val, '"') && str_ends_with($val, '"') && strlen($val) >= 2) ||
            (str_starts_with($val, "'") && str_ends_with($val, "'") && strlen($val) >= 2)
        ) {
            $val = substr($val, 1, -1);
        }

        $values[$key] = $val;
        $_ENV[$key] = $val;
        if (function_exists('putenv')) {
            @putenv("{$key}={$val}");
        }
    }

    return $values;
}

function app_config(): array {
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }

    // Load parent .env first, then let frontend/.env override it
    $fileEnv = array_merge(
        parse_env_file(dirname(__DIR__) . '/.env'),
        parse_env_file(__DIR__ . '/.env')
    );

    $getRaw = static function (string $key) use ($fileEnv): ?string {
        if (array_key_exists($key, $fileEnv)) {
            return (string)$fileEnv[$key];
        }
        if (isset($_ENV[$key])) {
            return (string)$_ENV[$key];
        }
        $v = getenv($key);
        return $v !== false ? (string)$v : null;
    };

    $env = static function (string $key, string $default = '') use ($getRaw): string {
        $v = $getRaw($key);
        return ($v !== null && $v !== '') ? $v : $default;
    };

    $rawPass = $getRaw('PC_HUB_DB_PASS');
    $dbPass = $rawPass !== null ? $rawPass : 'root';
    $rawHost = $getRaw('PC_HUB_DB_HOST');

    $cfg = [
        'env' => $env('APP_ENV', 'production'),
        'api_token' => $env('PC_HUB_API_TOKEN', 'pc-hub-local-token-change-me'),
        'backend_url' => rtrim($env('PC_HUB_BACKEND_URL', ''), '/'),
        'db' => [
            'host' => $env('PC_HUB_DB_HOST', 'localhost'),
            'host_explicit' => $rawHost !== null && $rawHost !== '',
            'port' => $env('PC_HUB_DB_PORT', '3306'),
            'name' => $env('PC_HUB_DB_NAME', 'alpha_db'),
            'user' => $env('PC_HUB_DB_USER', 'root'),
            'pass' => $dbPass,
        ],
    ];

    if ($cfg['env'] === 'production') {
        ini_set('display_errors', '0');
    }

    return $cfg;
}
