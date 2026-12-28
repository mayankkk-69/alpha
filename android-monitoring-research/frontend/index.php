<?php
declare(strict_types=1);

require_once __DIR__ . '/auth.php';

send_security_headers();
start_secure_session();

$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $action = $_POST['action'] ?? '';
    $csrf = $_POST['csrf_token'] ?? '';

    if (!verify_csrf($csrf)) {
        http_response_code(403);
        $error = 'Invalid security token. Please refresh and try again.';
    } elseif ($action === 'logout') {
        logout_user();
        header('Location: index.php');
        exit;
    } elseif ($action === 'change_password') {
        header('Content-Type: application/json; charset=utf-8');
        if (!is_authenticated()) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'Authentication required']);
            exit;
        }
        $curPass = (string)($_POST['current_password'] ?? '');
        $newPass = (string)($_POST['new_password'] ?? '');
        [$ok, $msg] = change_admin_password((int)$_SESSION['pc_hub_admin_id'], $curPass, $newPass);
        http_response_code($ok ? 200 : 400);
        echo json_encode(['ok' => $ok, 'message' => $msg, 'error' => $ok ? '' : $msg]);
        exit;
    } elseif ($action === 'login') {
        $username = trim((string)($_POST['username'] ?? ''));
        $password = (string)($_POST['password'] ?? '');
        [$ok, $msg] = attempt_login($username, $password);
        if ($ok) {
            header('Location: index.php');
            exit;
        }
        $error = $msg;
    }
}

$authenticated = is_authenticated();
$csrfToken = $_SESSION['csrf_token'] ?? '';
$currentUser = $_SESSION['pc_hub_user'] ?? '';
$apiProxy = 'api.php';
?><!doctype html>
<html lang="en" data-theme="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark light" />
    <link rel="icon" type="image/svg+xml" href="public/favicon.svg" />
    <link rel="stylesheet" href="src/style.css?v=<?= filemtime(__DIR__ . '/src/style.css') ?>" />
    <title>PC Command Center</title>
  </head>
  <body>
<?php if (!$authenticated): ?>
    <main class="auth-wrap">
      <section class="card auth-card" aria-label="Sign in">
        <div class="brand">
          <div class="brand-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
            </svg>
          </div>
          <div>
            <h1 class="brand-title">PC Command Center</h1>
            <div class="brand-sub">Sign in to access system telemetry</div>
          </div>
        </div>

        <?php if ($error !== ''): ?>
          <div class="auth-error" role="alert"><?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?></div>
        <?php endif; ?>

        <form method="post" action="index.php" class="auth-form" autocomplete="on">
          <input type="hidden" name="action" value="login" />
          <input type="hidden" name="csrf_token" value="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>" />

          <label class="field">
            <span>Username</span>
            <input type="text" name="username" class="input" required autofocus autocomplete="username" placeholder="admin" />
          </label>

          <label class="field">
            <span>Password</span>
            <input type="password" name="password" class="input" required autocomplete="current-password" placeholder="••••••••" />
          </label>

          <button type="submit" class="btn btn-primary">Unlock Dashboard</button>
        </form>
      </section>
    </main>
<?php else: ?>
    <div id="app"></div>
    <script>
      window.PC_HUB_CONFIG = <?= json_encode([
          'apiProxy' => $apiProxy,
          'user' => $currentUser,
          'csrfToken' => $csrfToken,
          'logoutAction' => 'index.php',
      ], JSON_UNESCAPED_SLASHES) ?>;
    </script>
    <script type="module" src="src/main.js?v=<?= filemtime(__DIR__ . '/src/main.js') ?>"></script>
<?php endif; ?>
  </body>
</html>
