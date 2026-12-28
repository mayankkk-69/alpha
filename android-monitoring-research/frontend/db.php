<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

/**
 * PC Command Center — MySQL / MariaDB PDO Connection
 * Reads settings from ../.env via config.php.
 */

function get_db(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $db = app_config()['db'];
    $host = $db['host'];
    $port = $db['port'];
    $name = $db['name'];
    $user = $db['user'];
    $pass = $db['pass'];

    $opts = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    // Try configured host first; only fall back to common Docker aliases if PC_HUB_DB_HOST is not explicitly set
    $hostsToTry = $db['host_explicit']
        ? [$host]
        : array_values(array_unique([$host, 'database', 'mysql', 'mariadb', 'db', '127.0.0.1']));

    $errors = [];
    foreach ($hostsToTry as $tryHost) {
        try {
            // Connect directly to the configured database first (required for Hostinger / shared MySQL hosts)
            $serverPdo = new PDO(
                "mysql:host={$tryHost};port={$port};dbname={$name};charset=utf8mb4",
                $user,
                $pass,
                $opts
            );
            ensure_admins_table($serverPdo);
            ensure_devices_table($serverPdo);
            $pdo = $serverPdo;
            return $pdo;
        } catch (PDOException $e) {
            // On local dev, auto-create the database if MySQL reports [1049] Unknown database
            if (str_contains($e->getMessage(), '[1049]') || str_contains($e->getMessage(), 'Unknown database')) {
                try {
                    $serverPdo = new PDO(
                        "mysql:host={$tryHost};port={$port};charset=utf8mb4",
                        $user,
                        $pass,
                        $opts
                    );
                    $safeDb = str_replace('`', '``', $name);
                    $serverPdo->exec("CREATE DATABASE IF NOT EXISTS `{$safeDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                    $serverPdo->exec("USE `{$safeDb}`");
                    ensure_admins_table($serverPdo);
                    ensure_devices_table($serverPdo);
                    $pdo = $serverPdo;
                    return $pdo;
                } catch (PDOException $e2) {
                    $errors[] = "{$tryHost}: {$e2->getMessage()}";
                    break;
                }
            }

            $errors[] = "{$tryHost}: {$e->getMessage()}";
            // If MySQL itself responded (e.g. Access denied 1045), stop trying other hosts immediately
            if (str_contains($e->getMessage(), '[1045]') || str_contains($e->getMessage(), 'Access denied')) {
                break;
            }
        }
    }

    throw new RuntimeException('Database connection failed (' . implode(' | ', $errors) . ')');
}

function ensure_admins_table(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `admins` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `username` VARCHAR(64) NOT NULL,
            `password_hash` VARCHAR(255) NOT NULL,
            `is_active` TINYINT(1) NOT NULL DEFAULT 1,
            `failed_attempts` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
            `locked_until` DATETIME NULL DEFAULT NULL,
            `last_login_at` DATETIME NULL DEFAULT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_admins_username` (`username`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    $count = (int)$pdo->query('SELECT COUNT(*) FROM `admins`')->fetchColumn();
    if ($count === 0) {
        $stmt = $pdo->prepare('INSERT INTO `admins` (`username`, `password_hash`) VALUES (:u, :h)');
        $stmt->execute([
            ':u' => 'admin',
            ':h' => password_hash('password', PASSWORD_BCRYPT),
        ]);
    }
}

function ensure_devices_table(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `devices` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
            `device_key` VARCHAR(128) NOT NULL,
            `hostname` VARCHAR(128) NOT NULL,
            `ip` VARCHAR(64) NOT NULL DEFAULT '',
            `lan_ip` VARCHAR(64) NOT NULL DEFAULT '',
            `port` INT UNSIGNED NOT NULL DEFAULT 0,
            `version` VARCHAR(32) NOT NULL DEFAULT '',
            `os_info` VARCHAR(128) NOT NULL DEFAULT '',
            `telemetry_json` MEDIUMTEXT NULL,
            `last_seen_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `last_viewed_at` DATETIME NULL DEFAULT NULL,
            `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (`id`),
            UNIQUE KEY `uq_devices_key` (`device_key`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");

    // Migrate existing `devices` table if created by earlier version
    $cols = $pdo->query('SHOW COLUMNS FROM `devices`')->fetchAll(PDO::FETCH_COLUMN);
    if (!in_array('telemetry_json', $cols, true)) {
        $pdo->exec('ALTER TABLE `devices` ADD COLUMN `telemetry_json` MEDIUMTEXT NULL AFTER `os_info`');
    }
    if (!in_array('last_viewed_at', $cols, true)) {
        $pdo->exec('ALTER TABLE `devices` ADD COLUMN `last_viewed_at` DATETIME NULL DEFAULT NULL AFTER `last_seen_at`');
    }

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `device_commands` (
            `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            `device_key` VARCHAR(128) NOT NULL,
            `command` VARCHAR(64) NOT NULL,
            `payload_json` TEXT NULL,
            `status` ENUM('pending', 'done', 'error') NOT NULL DEFAULT 'pending',
            `result_json` MEDIUMTEXT NULL,
            `result_blob` MEDIUMBLOB NULL,
            `result_mime` VARCHAR(64) NOT NULL DEFAULT 'application/json; charset=utf-8',
            `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `completed_at` DATETIME NULL DEFAULT NULL,
            PRIMARY KEY (`id`),
            KEY `idx_cmd_device_status` (`device_key`, `status`, `id`),
            KEY `idx_cmd_created` (`created_at`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
}
