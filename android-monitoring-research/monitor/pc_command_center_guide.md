# PC Command Center — Monitor Agent Guide (`pc-hub.exe`)

`monitor/pc-hub.exe` (v3.0.0) is a **~47 KB native zero-dependency Windows executable** compiled from `monitor/pc-hub.cs` using Windows' built-in `.NET Framework` compiler (`csc.exe`).

It uses **outbound-only HTTPS (TLS 1.2) push/poll** against `frontend/agent.php`:
- **No Node.js, no Python, and no `.env` file** needed on target PCs.
- **No open inbound ports and no Windows Firewall popups** — works behind any home/office Wi-Fi router or NAT (ideal for Hostinger or any cloud PHP host).
- **Adaptive sync rate:** pushes telemetry every ~2.5s + polls commands every 600ms while an admin is viewing the PC; drops to a lightweight 10s idle sync when nobody is viewing.

---

## Deploying to Another Windows PC (1-Click Setup)

1. Build `monitor/pc-hub.exe` on your dev machine pointing at your production (e.g. Hostinger) URL:
   ```powershell
   powershell -ExecutionPolicy Bypass -File monitor\build.ps1 `
     -ServerUrl "https://yourdomain.com/monitor" `
     -ApiToken "<your-production-api-token>"
   ```
2. Copy **only** `monitor/pc-hub.exe` to the other Windows PC.
3. **Double-click `pc-hub.exe`.** It automatically:
   - Copies itself to `%LOCALAPPDATA%\PCCommandCenter\pc-hub.exe`
   - Registers `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\PCCommandCenterAgent` (no Admin/UAC required)
   - Starts silently in the background and syncs outbound over HTTPS to `agent.php` (recording state in `%LOCALAPPDATA%\PCCommandCenter\agent.json`)
   - Appears automatically in your dashboard's device dropdown

### Command-Line Flags

| Flag | Behavior |
| --- | --- |
| *(none)* | If launched from outside `%LOCALAPPDATA%\PCCommandCenter`, installs, registers autostart, and launches in background. If launched from the install folder, runs the agent. |
| `--install` (`--silent`) | Installs/updates `%LOCALAPPDATA%\PCCommandCenter\pc-hub.exe`, sets startup Run key, and launches silently. |
| `--run` | Runs the HTTP monitor agent directly without installing. |
| `--status` | Checks `http://127.0.0.1:3000/health` and displays online/offline status. |
| `--uninstall` | Stops running `pc-hub.exe`, removes the Windows startup registry entry, and deletes the installed copy. |

---

## Local Scripts in `monitor/`

- `pc-hub.cs` — Native C# (.NET Framework 4.x) source code (free of secrets; compiled via `build.ps1`).
- `build.ps1` — Reads `../.env` (and optional `./.env` or CLI flags), injects defaults into a temp build copy, and compiles `pc-hub.exe` (`gitignored` because it embeds your API token).
- `install-autostart.ps1` — Builds `pc-hub.exe` if missing, cleans up any legacy Node task, installs to `%LOCALAPPDATA%\PCCommandCenter`, and launches `pc-hub.exe --run` detached via `Win32_Process.Create`.
- `uninstall-autostart.ps1` — Stops any running agent and removes startup entries and `%LOCALAPPDATA%\PCCommandCenter`.
- `pc-hub.js` — Cross-platform Node.js fallback agent (for macOS/Linux hosts).

---

## Configuration Priority

At runtime, `pc-hub.exe` resolves settings in this order:
1. Process environment variables (`HOST`, `PORT`, `PC_HUB_API_TOKEN`, `PC_HUB_UPDATE_URL`, `PC_HUB_AUTO_UPDATE`, `PC_HUB_UPDATE_INTERVAL_SEC`)
2. `.env` file next to `pc-hub.exe` or in `..\.env` (if present)
3. Defaults baked into `pc-hub.exe` by `build.ps1`

---

## API Endpoints

All `/api/*` endpoints require:
1. A source IP from loopback (`127.0.0.1`, `::1`) or a private LAN/Docker subnet (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).
2. A matching `X-API-Token` header (constant-time comparison).

### Health

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` or `/health` | Returns service status, version, runtime (`dotnet-native`), `deviceKey`, active `port`, and endpoint list (no token required). |

### Telemetry & Inspection (`GET`)

| Endpoint | Description |
| --- | --- |
| `/api/system` | Hostname, OS/arch, uptime, CPU model/cores/load %, RAM totals/%, and IPv4 interfaces. |
| `/api/hardware` | Battery status, GPUs (name, VRAM, driver), and computer manufacturer/model (native WMI, cached 30s). |
| `/api/disks` | Mounted drives with used, free, total bytes, and usage %. |
| `/api/apps` | Every visible, non-cloaked top-level taskbar window via Win32 `EnumWindows` (including multiple Chrome/Electron/IDE windows sharing one PID), returning `hwnd`, `pid`, window title, publisher, grouped memory, instance count, CPU time, and start time. |
| `/api/installed-apps` | Windows Start Menu apps (`Get-StartApps`, cached 5m; pass `?refresh=1` to refresh). |
| `/api/processes` | Top 25 processes sorted by memory usage (`WorkingSet64`). |
| `/api/ports` | Up to 40 listening TCP ports with local address, PID, and process name (native `iphlpapi.dll` `GetExtendedTcpTable`). |
| `/api/files?path=<dir>` | Read-only lazy directory listing (up to 300 entries; defaults to user profile directory). |
| `/api/preview?pid=<screen\|pid>&hwnd=<hwnd>` | Native Win32 `PrintWindow` / GDI+ JPEG capture (max 1280px wide, quality 70, cached 450ms) of the primary desktop or a specific window (`hwnd` preferred, `pid` fallback). |
| `/api/update-status` | Current agent version, SHA-256 hash, and update configuration. |

### Host Actions (`POST`, JSON body)

| Endpoint | Body | Description |
| --- | --- | --- |
| `/api/app-action` | `{ "pid": 1234, "hwnd": "...", "action": "focus\|minimize\|maximize\|restore\|close\|kill" }` | Native Win32 window control targeting the exact `hwnd` (or first window for `pid`): `ShowWindow`, `SetForegroundWindow`, `WM_CLOSE`, `Process.Kill`. Blocks PIDs `<= 4` and its own PID. |
| `/api/launch-app` | `{ "appId": "..." }` | Launches an installed Windows app validated against `Get-StartApps` via `explorer.exe shell:AppsFolder\<appId>`. |
| `/api/open` | `{ "path": "...", "app": "explorer\|vscode" }` | Opens an existing path in File Explorer or VS Code. |
| `/api/check-update` | `{}` | Returns current version status. |
