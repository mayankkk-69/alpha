# PC Command Center

A self-hosted web dashboard for real-time host PC telemetry, window management, live screen/window previews, app launching, process/port inspection, and read-only file browsing.

Built with a **PHP + MySQL/MariaDB** authenticated frontend/proxy (designed for Apache / Docker LAMP) paired with a **~40 KB native zero-dependency Windows `.exe` agent** (`monitor/pc-hub.exe`, compiled with Windows' built-in `.NET` `csc.exe`).

---

## Architecture

```text
Browser (Vanilla ES-Module SPA + Multi-PC Device Switcher)
   │  PHP Session Cookie (PCHUB_SESSID) + CSRF Token
   ▼
PHP Frontend, Sync API & Command Queue (frontend/)  ◄──►  MySQL / MariaDB (`admins`, `devices`, `device_commands`)
   ▲  Outbound HTTPS Push/Poll (agent.php: telemetry sync + command results, TLS 1.2)
   │  Zero open ports on user PCs — works through any Wi-Fi / router / NAT
Native Windows Agent (monitor/pc-hub.exe, ~47 KB)
   │  Win32 API (EnumWindows/PrintWindow/user32/iphlpapi/kernel32) + WMI + GDI+
   ▼
Host OS (zero Node.js / zero Python / zero firewall rules required)
```

The browser never communicates directly with the Node.js agent and never receives `PC_HUB_API_TOKEN`. All API requests pass through `frontend/api.php` after session and CSRF verification.

---

## Features

- **Multi-PC Auto-Discovery & Dynamic Free Ports:** `pc-hub.exe` automatically picks any free port if the preferred port is busy, sends a heartbeat check-in every 25s to `frontend/devices.php`, and appears in the dashboard's topbar device switcher automatically.
- **System Telemetry:** Live CPU load and RAM usage with SVG sparklines, system uptime, OS/CPU specs, and IPv4 network interfaces.
- **Hardware & Power (Windows):** Battery percentage/charging status, GPU models/VRAM/drivers, and device manufacturer/model (cached 30s).
- **Opened Applications & Per-Window Control:** Enumerates every visible top-level taskbar window via Win32 `EnumWindows` (so multiple Chrome, VS Code, or IDE windows sharing one PID each appear individually) with per-window `hwnd` **Focus**, **Minimize**, **Maximize**, **Restore**, **Close**, and **Kill**.
- **Live Screen & Per-Window Preview (Windows):** Streams periodic JPEG snapshots of either the full desktop or any specific window (`hwnd`) into a modal viewer.
- **App Launcher (Windows):** Searches installed Start Menu apps (`Get-StartApps`) and launches them on the host PC.
- **Storage, Processes & Ports:** Mounted drive usage, top 25 processes by RAM (sortable/filterable), and up to 40 active listening TCP ports with owning process names.
- **Read-Only Directory Explorer:** Lazy-loaded file browser (up to 300 entries per folder) with drive pills, breadcrumbs, pinned folders (`localStorage`), and one-click buttons to open the current folder in host **File Explorer** or **VS Code**.
- **Verified Agent Auto-Updater:** Upload a new `pc-hub.js` release from the dashboard (`frontend/update.php`). Running agents poll for updates, verify SHA-256 checksums, syntax-check with `node --check`, back up to `.bak`, replace themselves, and restart automatically.
- **Admin Auth & Security:** MySQL-backed bcrypt authentication, 5-attempt / 5-minute account lockout, in-app password change modal, dark/light theme, and pause/resume polling.

---

## Project Layout

```text
android-monitoring-research/
├── .env.example                    # Template environment configuration
├── .env                            # Local environment secrets (gitignored)
├── README.md                       # Project overview & setup guide
├── frontend/
│   ├── .htaccess                   # Apache hardening (blocks .env, helpers, releases/)
│   ├── index.php                   # Login page & authenticated SPA shell
│   ├── agent.php                   # Outbound agent telemetry sync & command result API
│   ├── api.php                     # Authenticated dashboard API (reads snapshots / queues commands)
│   ├── devices.php                 # Registered devices list & management API
│   ├── auth.php                    # Sessions, CSRF, security headers, lockout, bcrypt auth
│   ├── config.php                  # .env loader & central PHP config
│   ├── db.php                      # PDO MySQL/MariaDB connector & auto-migration
│   ├── schema.sql                  # Reference SQL schema (`admins`, `devices`, `device_commands`)
│   ├── update.php                  # Release upload/manifest/download endpoint
│   ├── public/favicon.svg
│   └── src/
│       ├── main.js                 # Dashboard SPA UI, polling, and modals
│       ├── api.js                  # Fetch client for api.php & update.php
│       ├── utils.js                # Formatting, sparklines, breadcrumbs, escaping
│       └── style.css               # Dark/light theme styles
└── monitor/
    ├── pc-hub.cs                   # Native C# (.NET Framework 4.x) agent source (v2.0.0)
    ├── build.ps1                   # Compiles pc-hub.exe with .env defaults baked in
    ├── pc-hub.exe                  # Compiled ~40 KB standalone Windows agent (gitignored)
    ├── install-autostart.ps1       # Builds (if needed) & installs logon autostart
    ├── uninstall-autostart.ps1     # Stops agent & removes logon autostart
    ├── pc-hub.js                   # Cross-platform Node.js fallback agent (macOS/Linux)
    └── pc_command_center_guide.md  # Detailed monitor agent reference & API docs
```

---

## Requirements

- **Web Server / Frontend:** PHP 8.0+ (with `pdo_mysql`, `curl` recommended) on Apache (e.g., Docker LAMP) + MySQL or MariaDB.
- **Target Windows PC (Monitor Agent):** **Nothing to install** — `monitor/pc-hub.exe` runs out of the box on any Windows 10/11 PC (uses the built-in .NET Framework runtime).
- **Building `pc-hub.exe` (Dev Machine):** Built-in Windows `csc.exe` (already present on Windows 10/11).

---

## Quick Start

### 1. Configure `.env`

Copy `.env.example` to `.env` in the project root and set strong credentials:

```bash
cp .env.example .env
```

Generate a 64-character hex API token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Key variables in `.env`:

| Variable | Description | Default |
| --- | --- | --- |
| `PC_HUB_API_TOKEN` | Shared secret between PHP (`api.php`, `update.php`) and `monitor/pc-hub.js` | *(change immediately)* |
| `HOST` | Bind address for `pc-hub.js` (`0.0.0.0` allows Docker LAMP via `host.docker.internal`) | `0.0.0.0` |
| `PORT` | Port for `pc-hub.js` | `3000` |
| `PC_HUB_BACKEND_URL` | Explicit agent URL for `api.php` (blank auto-tries `host.docker.internal:3000`, then `127.0.0.1:3000`) | *(blank)* |
| `PC_HUB_AUTO_UPDATE` | Enable (`1`) or disable (`0`) agent self-update polling | `1` |
| `PC_HUB_UPDATE_INTERVAL_SEC` | Update polling interval in seconds (min `15`) | `60` |
| `PC_HUB_UPDATE_URL` | Full URL to `frontend/update.php` | `http://127.0.0.1/.../update.php` |
| `PC_HUB_DB_HOST` / `PORT` / `NAME` / `USER` / `PASS` | MySQL/MariaDB connection settings | `db` / `3306` / `alpha_db` / `root` |
| `APP_ENV` | `production` (hides PHP display errors) or `development` | `production` |

### 2. Initialize the Database

`frontend/db.php` automatically creates the configured database and `admins` table on first login if they do not exist, seeding a default admin account:

- **Username:** `admin`
- **Password:** `password`

*(Alternatively, import `frontend/schema.sql` manually.)*

> **Important:** Change the default password immediately after your first login using the **Password** button in the dashboard top bar.

### 3. Build & Start the Host Monitor Agent

Build and install the native ~40 KB Windows agent (auto-starts silently on every Windows logon):

```powershell
powershell -ExecutionPolicy Bypass -File monitor\install-autostart.ps1
```

To deploy to **another Windows PC**, build `monitor/pc-hub.exe` with your server's LAN IP baked in, copy the single `.exe` to that PC, and **double-click it** — no Node.js, Python, or `.env` file needed:

```powershell
powershell -ExecutionPolicy Bypass -File monitor\build.ps1 -UpdateUrl "http://<your-main-pc-lan-ip>/ALPHA/android-monitoring-research/frontend/update.php"
```

It will pick a free port, register auto-start, check in automatically, and appear in your dashboard's device dropdown.

For detailed agent flags and API endpoints, see [`monitor/pc_command_center_guide.md`](monitor/pc_command_center_guide.md).

### 4. Open the Dashboard

Open `frontend/index.php` via your Apache/LAMP server (for example `http://localhost/ALPHA/android-monitoring-research/frontend/`) and sign in.

---

## Deploying to Production (Hostinger / Shared PHP Hosting)

1. **Create a MySQL database** in Hostinger hPanel (note the database name, username, password, and host — usually `localhost`).
2. **Upload the contents of `frontend/`** into your Hostinger `public_html/` (or a subfolder like `public_html/monitor/`). Do **not** upload `frontend/node_modules/`.
3. **Create `.env`** inside that uploaded folder (protected from HTTP access by `frontend/.htaccess`) with a fresh 64-char token and your Hostinger MySQL credentials:
   ```env
   PC_HUB_API_TOKEN=<generate-new-64-char-hex-token>
   PC_HUB_DB_HOST=localhost
   PC_HUB_DB_PORT=3306
   PC_HUB_DB_NAME=<hostinger_db_name>
   PC_HUB_DB_USER=<hostinger_db_user>
   PC_HUB_DB_PASS=<hostinger_db_password>
   APP_ENV=production
   ```
4. **Open `https://yourdomain.com/monitor/index.php`**, sign in with `admin` / `password` (tables auto-create on first login), and **immediately change the password** via the **Password** button.
5. **Build the production `pc-hub.exe`** on your dev PC with your Hostinger URL and production token baked in:
   ```powershell
   powershell -ExecutionPolicy Bypass -File monitor\build.ps1 `
     -ServerUrl "https://yourdomain.com/monitor" `
     -ApiToken "<same-production-token>" `
     -OutFile "monitor\pc-hub-prod.exe"
   ```
6. **Share `pc-hub-prod.exe`** with your other Windows PC users. They simply **double-click it once** — no Node.js, no Python, no `.env`, no port forwarding, and no firewall popups. Their PC appears automatically in your dashboard dropdown from any Wi-Fi network.

---

## Security Notes

- **Network Isolation:** `pc-hub.js` rejects any request not originating from loopback (`127.0.0.1` / `::1`) or RFC 1918 private networks (`10.x`, `172.16–31.x`, `192.168.x`) and requires a timing-safe `X-API-Token` match on all `/api/*` routes.
- **Web Hardening:** `frontend/auth.php` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, strict CSP, and `HttpOnly` + `SameSite=Strict` session cookies. `frontend/.htaccess` blocks direct web access to `.env*`, internal PHP files, `schema.sql`, and `releases/`.
- **CSRF Protection:** All mutating `POST` requests to `index.php`, `api.php`, and `update.php` require a valid per-session CSRF token.
- **Read-Only Browsing:** The directory explorer cannot modify or delete files; host actions are limited to opening paths in File Explorer/VS Code, launching Start Menu apps, and window lifecycle controls.
