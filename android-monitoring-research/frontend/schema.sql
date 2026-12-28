-- PC Command Center — MySQL / MariaDB Schema (v3 Outbound HTTPS Push/Poll)
-- Ready for direct import into Hostinger phpMyAdmin, cPanel, or local MySQL/MariaDB.
-- Select your target database first (or uncomment the two lines below for local setup):
-- CREATE DATABASE IF NOT EXISTS `pc_command_center` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- USE `pc_command_center`;

SET NAMES utf8mb4;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default seed admin (username: admin, password: password) — change immediately after first login!
INSERT IGNORE INTO `admins` (`username`, `password_hash`)
VALUES ('admin', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
