<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

/**
 * PC Command Center — PHP Session Auth (MySQL `admins` table) & Security Headers
 */

function get_api_token(): string {
    return app_config()['api_token'];
}

function send_security_headers(): void {
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header(
        "Content-Security-Policy: default-src 'self'; " .
        "script-src 'self' 'unsafe-inline'; " .
        "style-src 'self' 'unsafe-inline'; " .
        "img-src 'self' data: blob:; " .
        "connect-src 'self'; " .
        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    );
}

function start_secure_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['SERVER_PORT'] ?? null) == 443);

    session_name('PCHUB_SESSID');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'httponly' => true,
        'secure' => $isHttps,
        'samesite' => 'Strict',
    ]);
    session_start();

    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function is_authenticated(): bool {
    return !empty($_SESSION['pc_hub_auth']) && $_SESSION['pc_hub_auth'] === true && !empty($_SESSION['pc_hub_admin_id']);
}

function verify_csrf(?string $token): bool {
    return is_string($token)
        && isset($_SESSION['csrf_token'])
        && hash_equals($_SESSION['csrf_token'], $token);
}

function attempt_login(string $username, string $password): array {
    $username = trim($username);
    if ($username === '' || $password === '') {
        return [false, 'Username and password are required.'];
    }

    try {
        $pdo = get_db();
    } catch (Throwable $e) {
        return [false, 'Database error: ' . $e->getMessage()];
    }

    $stmt = $pdo->prepare(
        'SELECT `id`, `username`, `password_hash`, `is_active`, `failed_attempts`, `locked_until`
         FROM `admins` WHERE `username` = :u LIMIT 1'
    );
    $stmt->execute([':u' => $username]);
    $row = $stmt->fetch();

    if (!$row || (int)$row['is_active'] !== 1) {
        // Constant-time dummy verify to prevent username enumeration timing
        password_verify($password, '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');
        return [false, 'Invalid username or password.'];
    }

    if (!empty($row['locked_until']) && strtotime((string)$row['locked_until']) > time()) {
        return [false, 'Account temporarily locked due to failed logins. Please wait 5 minutes.'];
    }

    if (password_verify($password, (string)$row['password_hash'])) {
        // Rehash if algorithm/cost upgraded
        if (password_needs_rehash((string)$row['password_hash'], PASSWORD_BCRYPT)) {
            $newHash = password_hash($password, PASSWORD_BCRYPT);
            $pdo->prepare('UPDATE `admins` SET `password_hash` = :h WHERE `id` = :id')
                ->execute([':h' => $newHash, ':id' => $row['id']]);
        }

        $pdo->prepare(
            'UPDATE `admins` SET `failed_attempts` = 0, `locked_until` = NULL, `last_login_at` = NOW() WHERE `id` = :id'
        )->execute([':id' => $row['id']]);

        session_regenerate_id(true);
        $_SESSION['pc_hub_auth'] = true;
        $_SESSION['pc_hub_admin_id'] = (int)$row['id'];
        $_SESSION['pc_hub_user'] = (string)$row['username'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        return [true, ''];
    }

    $attempts = (int)$row['failed_attempts'] + 1;
    if ($attempts >= 5) {
        $pdo->prepare(
            'UPDATE `admins` SET `failed_attempts` = :a, `locked_until` = DATE_ADD(NOW(), INTERVAL 5 MINUTE) WHERE `id` = :id'
        )->execute([':a' => $attempts, ':id' => $row['id']]);
        return [false, 'Too many failed attempts. Account locked for 5 minutes.'];
    }

    $pdo->prepare('UPDATE `admins` SET `failed_attempts` = :a WHERE `id` = :id')
        ->execute([':a' => $attempts, ':id' => $row['id']]);
    return [false, 'Invalid username or password.'];
}

function change_admin_password(int $adminId, string $currentPassword, string $newPassword): array {
    if (strlen($newPassword) < 8) {
        return [false, 'New password must be at least 8 characters long.'];
    }
    try {
        $pdo = get_db();
        $stmt = $pdo->prepare('SELECT `password_hash` FROM `admins` WHERE `id` = :id LIMIT 1');
        $stmt->execute([':id' => $adminId]);
        $row = $stmt->fetch();
        if (!$row || !password_verify($currentPassword, (string)$row['password_hash'])) {
            return [false, 'Current password is incorrect.'];
        }
        $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $pdo->prepare('UPDATE `admins` SET `password_hash` = :h WHERE `id` = :id')
            ->execute([':h' => $newHash, ':id' => $adminId]);
        return [true, 'Password updated successfully.'];
    } catch (Throwable $e) {
        return [false, 'Database error: ' . $e->getMessage()];
    }
}

function logout_user(): void {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            $params['secure'],
            $params['httponly']
        );
    }
    session_destroy();
}
