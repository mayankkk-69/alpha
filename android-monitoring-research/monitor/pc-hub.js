#!/usr/bin/env node
/**
 * PC Command Center — API-Only Monitor Backend
 * Zero external dependencies. Secured with X-API-Token + local/private IP check.
 * Run with: node pc-hub.js
 *
 * Optional env vars:
 *   HOST              Bind address (default: 0.0.0.0 so Docker LAMP can reach host.docker.internal)
 *   PORT              Port number (default: 3000)
 *   PC_HUB_API_TOKEN  Shared secret required in X-API-Token header
 */

const http = require('http');
const https = require('https');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec, execFile, spawn } = require('child_process');

// --- Zero-Dependency .env Loader ---
function loadEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (!key) continue;
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}
loadEnvFile(path.resolve(__dirname, '..', '.env'));
loadEnvFile(path.resolve(__dirname, '.env'));

const VERSION = '1.1.0';
const HOST = process.env.HOST || '0.0.0.0';
const PORT = parseInt(process.env.PORT, 10) || 3000;
const API_TOKEN = process.env.PC_HUB_API_TOKEN || 'pc-hub-local-token-change-me';
const AUTO_UPDATE_ENABLED = process.env.PC_HUB_AUTO_UPDATE !== '0';
const UPDATE_INTERVAL_MS = Math.max(15, parseInt(process.env.PC_HUB_UPDATE_INTERVAL_SEC, 10) || 60) * 1000;
let updateBaseUrl =
  process.env.PC_HUB_UPDATE_URL ||
  'http://127.0.0.1/ALPHA/android-monitoring-research/frontend/update.php';
const IS_WIN = process.platform === 'win32';

// --- Security Helpers ---
function isPrivateOrLocalIp(rawIp) {
  if (!rawIp) return false;
  const ip = rawIp.replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m) {
    const oct = Number(m[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  return false;
}

function isValidToken(provided) {
  if (typeof provided !== 'string' || !provided.length) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(API_TOKEN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function applyLocalCors(req, res) {
  const origin = req.headers.origin;
  if (origin && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Token');
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

// --- CPU Load Helper (delta between snapshots) ---
let prevCpuInfo = os.cpus();
function getCpuUsagePercent() {
  const curr = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;

  for (let i = 0; i < curr.length; i++) {
    const p = prevCpuInfo[i].times;
    const c = curr[i].times;
    const pTotal = p.user + p.nice + p.sys + p.idle + p.irq;
    const cTotal = c.user + c.nice + c.sys + c.idle + c.irq;
    idleDiff += c.idle - p.idle;
    totalDiff += cTotal - pTotal;
  }
  prevCpuInfo = curr;
  if (totalDiff === 0) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

function getLocalIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push({ interface: name, address: net.address });
      }
    }
  }
  return ips;
}

function getSystemSummary() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const cpus = os.cpus();

  return {
    hostname: os.hostname(),
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    uptimeSec: os.uptime(),
    homeDir: os.homedir(),
    cpuModel: cpus[0] ? cpus[0].model.trim() : 'Unknown CPU',
    cpuCores: cpus.length,
    cpuUsagePercent: getCpuUsagePercent(),
    totalMem,
    freeMem,
    usedMem,
    memUsagePercent: Math.round((usedMem / totalMem) * 100),
    ips: getLocalIps(),
    timestamp: Date.now(),
  };
}

function execAsync(cmd, timeoutMs = 5000) {
  return new Promise((resolve) => {
    exec(cmd, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve('');
      resolve(stdout.trim());
    });
  });
}

function psAsync(script, timeoutMs = 6000) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout) => {
        if (err) return resolve('');
        resolve((stdout || '').trim());
      }
    );
  });
}

const WIN_HELPER = path.join(__dirname, 'win_helper.py');
function pyHelperBuffer(args, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    execFile(
      'python',
      [WIN_HELPER, ...args],
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024, encoding: 'buffer', windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr && stderr.toString('utf8').trim()) || err.message;
          return reject(new Error(msg));
        }
        resolve(stdout);
      }
    );
  });
}

async function getDisks() {
  if (IS_WIN) {
    const out = await execAsync(
      'powershell -NoProfile -Command "Get-PSDrive -PSProvider FileSystem | Select-Object Name,Used,Free | ConvertTo-Json -Compress"'
    );
    try {
      const parsed = JSON.parse(out);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list.map((d) => {
        const used = Number(d.Used) || 0;
        const free = Number(d.Free) || 0;
        const total = used + free;
        return {
          mount: `${d.Name}:\\`,
          used,
          free,
          total,
          percent: total > 0 ? Math.round((used / total) * 100) : 0,
        };
      });
    } catch {
      return [];
    }
  }

  const out = await execAsync('df -kP');
  if (!out) return [];
  const lines = out.split('\n').slice(1);
  const seen = new Set();
  const disks = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 6) continue;
    const mount = parts[5];
    if (mount.startsWith('/dev') || mount.startsWith('/proc') || mount.startsWith('/sys') || seen.has(mount)) continue;
    seen.add(mount);
    const total = Number(parts[1]) * 1024;
    const used = Number(parts[2]) * 1024;
    const free = Number(parts[3]) * 1024;
    disks.push({
      mount,
      used,
      free,
      total,
      percent: total > 0 ? Math.round((used / total) * 100) : 0,
    });
  }
  return disks.slice(0, 8);
}

async function getTopProcesses() {
  if (IS_WIN) {
    const out = await execAsync(
      'powershell -NoProfile -Command "Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 25 Id,ProcessName,WorkingSet64,CPU | ConvertTo-Json -Compress"'
    );
    try {
      const parsed = JSON.parse(out);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list.map((p) => ({
        pid: p.Id,
        name: p.ProcessName,
        memBytes: Number(p.WorkingSet64) || 0,
        cpu: p.CPU ? Number(p.CPU).toFixed(1) : '0.0',
      }));
    } catch {
      return [];
    }
  }

  const out = await execAsync('ps -eo pid,comm,rss,pcpu --sort=-rss | head -n 26');
  if (!out) return [];
  return out
    .split('\n')
    .slice(1)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      return {
        pid: parts[0],
        name: parts[1],
        memBytes: (Number(parts[2]) || 0) * 1024,
        cpu: parts[3] || '0.0',
      };
    });
}

async function getOpenedApps() {
  if (IS_WIN) {
    const script =
      '$all = Get-Process; ' +
      '$grp = @{}; ' +
      'foreach ($p in $all) { ' +
      '  if (-not $grp.ContainsKey($p.ProcessName)) { $grp[$p.ProcessName] = @{ mem = [int64]0; count = 0 } }; ' +
      '  $grp[$p.ProcessName].mem += [int64]$p.WorkingSet64; ' +
      '  $grp[$p.ProcessName].count += 1 ' +
      '}; ' +
      '$apps = @($all | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle.Trim().Length -gt 0 } | ForEach-Object { ' +
      '  $st = $null; try { if ($_.StartTime) { $st = [int64]([DateTimeOffset]$_.StartTime).ToUnixTimeMilliseconds() } } catch {}; ' +
      '  $isUwp = ($_.ProcessName -eq "ApplicationFrameHost"); ' +
      '  $friendly = if ($isUwp) { $_.MainWindowTitle } elseif ($_.Description) { $_.Description } elseif ($_.Product) { $_.Product } else { $_.ProcessName }; ' +
      '  [PSCustomObject]@{ ' +
      '    pid = $_.Id; ' +
      '    name = $_.ProcessName; ' +
      '    appName = $friendly; ' +
      '    company = if ($_.Company) { $_.Company } else { "" }; ' +
      '    windowTitle = $_.MainWindowTitle; ' +
      '    exePath = if ($_.Path) { $_.Path } else { "" }; ' +
      '    responding = [bool]$_.Responding; ' +
      '    startTimeMs = $st; ' +
      '    memBytes = [int64]$_.WorkingSet64; ' +
      '    groupMemBytes = if ($isUwp) { [int64]$_.WorkingSet64 } else { $grp[$_.ProcessName].mem }; ' +
      '    instances = if ($isUwp) { 1 } else { $grp[$_.ProcessName].count }; ' +
      '    cpu = if ($_.CPU) { [math]::Round($_.CPU, 1) } else { 0 } ' +
      '  } ' +
      '} | Sort-Object groupMemBytes -Descending); ' +
      'ConvertTo-Json -InputObject $apps -Compress';

    const out = await psAsync(script, 6000);
    try {
      const parsed = JSON.parse(out);
      return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    } catch {
      return [];
    }
  }

  if (process.platform === 'darwin') {
    const out = await execAsync(
      'osascript -e \'tell application "System Events" to get {name, unix id} of (every process whose background only is false)\''
    );
    if (!out) return [];
    return out.split(',').map((s) => s.trim()).filter(Boolean).map((name) => ({
      pid: 0,
      name,
      appName: name,
      company: '',
      windowTitle: name,
      exePath: '',
      responding: true,
      startTimeMs: null,
      memBytes: 0,
      groupMemBytes: 0,
      instances: 1,
      cpu: 0,
    }));
  }

  const out = await execAsync('wmctrl -lp 2>/dev/null');
  if (!out) return [];
  return out
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const parts = line.trim().split(/\s+/);
      const pid = Number(parts[2]) || 0;
      const title = parts.slice(4).join(' ') || 'Window';
      return {
        pid,
        name: title.split(' - ').pop() || title,
        appName: title.split(' - ').pop() || title,
        company: '',
        windowTitle: title,
        exePath: '',
        responding: true,
        startTimeMs: null,
        memBytes: 0,
        groupMemBytes: 0,
        instances: 1,
        cpu: 0,
      };
    });
}

async function getListeningPorts() {
  if (IS_WIN) {
    const out = await psAsync(
      '$procs = @{}; Get-Process | ForEach-Object { $procs[$_.Id] = $_.ProcessName }; ' +
      'Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | ' +
      'Select-Object LocalAddress,LocalPort,OwningProcess | ' +
      'Sort-Object LocalPort -Unique | Select-Object -First 40 | ' +
      'ForEach-Object { [PSCustomObject]@{ port=$_.LocalPort; address=$_.LocalAddress; pid=$_.OwningProcess; process=$procs[$_.OwningProcess] } } | ' +
      'ConvertTo-Json -Compress'
    );
    try {
      const parsed = JSON.parse(out);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const results = list
        .filter((item) => item && item.port)
        .map((item) => ({
          port: Number(item.port),
          address: item.address || '0.0.0.0',
          pid: Number(item.pid) || 0,
          process: item.process || 'unknown',
        }));
      if (results.length) return results;
    } catch {
      // Fall through to netstat fallback
    }

    const ns = await execAsync('netstat -ano -p tcp', 5000);
    if (!ns) return [];
    const seen = new Set();
    const fallback = [];
    for (const line of ns.split('\n')) {
      if (!line.includes('LISTENING')) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length < 5) continue;
      const local = parts[1];
      const idx = local.lastIndexOf(':');
      if (idx === -1) continue;
      const port = Number(local.slice(idx + 1));
      if (!port || seen.has(port)) continue;
      seen.add(port);
      fallback.push({
        port,
        address: local.slice(0, idx),
        pid: Number(parts[4]) || 0,
        process: 'pid-' + parts[4],
      });
    }
    return fallback.sort((a, b) => a.port - b.port).slice(0, 40);
  }

  const out = await execAsync('ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null');
  if (!out) return [];
  const seen = new Set();
  const ports = [];
  for (const line of out.split('\n').slice(1)) {
    const m = line.match(/([\d.:\[\]*]+):(\d+)\s+/);
    if (!m) continue;
    const port = Number(m[2]);
    if (seen.has(port)) continue;
    seen.add(port);
    const procMatch = line.match(/"([^"]+)",pid=(\d+)/);
    ports.push({
      port,
      address: m[1],
      pid: procMatch ? Number(procMatch[2]) : 0,
      process: procMatch ? procMatch[1] : 'unknown',
    });
  }
  return ports.sort((a, b) => a.port - b.port).slice(0, 40);
}

let hardwareCache = { data: null, at: 0 };
async function getHardwareInfo() {
  const now = Date.now();
  if (hardwareCache.data && now - hardwareCache.at < 30000) {
    return hardwareCache.data;
  }

  if (IS_WIN) {
    const out = await psAsync(
      '$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1 EstimatedChargeRemaining,BatteryStatus,EstimatedRunTime; ' +
      '$gpus = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object Name,AdapterRAM,DriverVersion); ' +
      '$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue | Select-Object -First 1 Manufacturer,Model; ' +
      '[PSCustomObject]@{ battery=$bat; gpus=$gpus; device=$cs } | ConvertTo-Json -Depth 4 -Compress'
    );
    try {
      const parsed = JSON.parse(out);
      const bat = parsed.battery
        ? {
            percent: Number(parsed.battery.EstimatedChargeRemaining ?? 0),
            charging: [2, 6, 7, 8, 9].includes(Number(parsed.battery.BatteryStatus)),
            statusCode: Number(parsed.battery.BatteryStatus ?? 0),
            estMinutes:
              parsed.battery.EstimatedRunTime && parsed.battery.EstimatedRunTime < 10000
                ? Number(parsed.battery.EstimatedRunTime)
                : null,
          }
        : null;
      const gpus = (Array.isArray(parsed.gpus) ? parsed.gpus : parsed.gpus ? [parsed.gpus] : [])
        .filter((g) => g && g.Name)
        .map((g) => ({
          name: g.Name,
          vramBytes: Number(g.AdapterRAM) || 0,
          driver: g.DriverVersion || '',
        }));
      const device = parsed.device
        ? {
            manufacturer: (parsed.device.Manufacturer || '').trim(),
            model: (parsed.device.Model || '').trim(),
          }
        : null;

      const data = { battery: bat, gpus, device };
      hardwareCache = { data, at: now };
      return data;
    } catch {
      return { battery: null, gpus: [], device: null };
    }
  }

  const data = { battery: null, gpus: [], device: null };
  hardwareCache = { data, at: now };
  return data;
}

function listDirectory(targetPath) {
  const resolved = targetPath ? path.resolve(targetPath) : os.homedir();
  const entries = fs.readdirSync(resolved, { withFileTypes: true });
  const items = [];

  for (const entry of entries) {
    const fullPath = path.join(resolved, entry.name);
    let size = 0;
    let mtime = null;
    try {
      const stat = fs.statSync(fullPath);
      size = stat.size;
      mtime = stat.mtimeMs;
    } catch {
      continue;
    }
    items.push({
      name: entry.name,
      path: fullPath,
      isDir: entry.isDirectory(),
      ext: entry.isDirectory() ? '' : path.extname(entry.name).toLowerCase(),
      size,
      mtime,
    });
  }

  items.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    current: resolved,
    parent: path.dirname(resolved),
    items: items.slice(0, 300),
  };
}

function openOnHost(targetPath, app) {
  if (typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error('Missing path');
  }
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error('Path does not exist');
  }

  if (app === 'explorer') {
    if (IS_WIN) {
      execFile('explorer.exe', [resolved], { windowsHide: false }, () => {});
    } else if (process.platform === 'darwin') {
      execFile('open', [resolved], () => {});
    } else {
      execFile('xdg-open', [resolved], () => {});
    }
    return { opened: resolved, app: 'explorer' };
  }

  if (app === 'vscode') {
    const bin = IS_WIN ? 'code.cmd' : 'code';
    execFile(bin, [resolved], { windowsHide: true }, () => {});
    return { opened: resolved, app: 'vscode' };
  }

  throw new Error('Unsupported app target (use "explorer" or "vscode")');
}

// --- App Control, Launcher & Live Window/Screen Preview ---
async function controlAppWindow(rawPid, action) {
  const pid = Number(rawPid);
  if (!Number.isInteger(pid) || pid <= 4 || pid === process.pid) {
    throw new Error('Invalid or protected PID');
  }
  const allowed = ['focus', 'minimize', 'maximize', 'restore', 'close', 'kill'];
  if (!allowed.includes(action)) {
    throw new Error('Unsupported action');
  }

  if (!IS_WIN) {
    if (action === 'kill') {
      process.kill(pid, 'SIGKILL');
      return { ok: true, pid, action };
    }
    if (action === 'close') {
      process.kill(pid, 'SIGTERM');
      return { ok: true, pid, action };
    }
    throw new Error('Window actions are currently supported on Windows');
  }

  await pyHelperBuffer(['action', String(pid), action], 6000);
  return { ok: true, pid, action };
}

let installedAppsCache = { data: null, at: 0 };
async function getInstalledApps(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && installedAppsCache.data && now - installedAppsCache.at < 300000) {
    return installedAppsCache.data;
  }

  if (!IS_WIN) {
    installedAppsCache = { data: [], at: now };
    return [];
  }

  const out = await psAsync(
    '$apps = @(Get-StartApps | Where-Object { $_.Name -and $_.AppID } | Sort-Object Name | ForEach-Object { [PSCustomObject]@{ name = $_.Name; appId = $_.AppID } }); ConvertTo-Json -InputObject $apps -Compress',
    8000
  );
  try {
    const parsed = JSON.parse(out);
    const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    installedAppsCache = { data: list, at: now };
    return list;
  } catch {
    return installedAppsCache.data || [];
  }
}

async function launchInstalledApp(appId) {
  if (typeof appId !== 'string' || !appId.trim()) {
    throw new Error('Missing appId');
  }
  const apps = await getInstalledApps();
  const match = apps.find((a) => a.appId === appId);
  if (!match) {
    throw new Error('App not found in installed apps list');
  }
  if (!IS_WIN) {
    throw new Error('App launching is currently supported on Windows');
  }
  execFile('explorer.exe', [`shell:AppsFolder\\${match.appId}`], { windowsHide: false }, () => {});
  return { ok: true, name: match.name, appId: match.appId };
}

let lastPreview = { key: '', buf: null, at: 0 };
async function capturePreviewJpeg(pidParam) {
  if (!IS_WIN) {
    throw new Error('Live preview capture is currently supported on Windows');
  }
  const isScreen = !pidParam || pidParam === 'screen';
  const pid = isScreen ? 0 : Number(pidParam);
  if (!isScreen && (!Number.isInteger(pid) || pid <= 0)) {
    throw new Error('Invalid PID');
  }

  const cacheKey = isScreen ? 'screen' : String(pid);
  const now = Date.now();
  if (lastPreview.key === cacheKey && lastPreview.buf && now - lastPreview.at < 450) {
    return lastPreview.buf;
  }

  const buf = await pyHelperBuffer(['preview', cacheKey], 8000);
  if (!buf || !buf.length) throw new Error('Empty preview image');
  lastPreview = { key: cacheKey, buf, at: Date.now() };
  return buf;
}

// --- Verified Self-Updater ---
function getCurrentScriptSha256() {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
  } catch {
    return '';
  }
}

const updateState = {
  version: VERSION,
  currentSha256: getCurrentScriptSha256(),
  checking: false,
  lastCheckAt: null,
  lastStatus: 'idle',
  lastError: '',
  remoteManifest: null,
};

function httpFetchBuffer(targetUrl, headers = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      u,
      {
        method: 'GET',
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Update request timed out'));
    });
    req.on('error', reject);
    req.end();
  });
}

function syntaxCheckFile(filePath) {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['--check', filePath], { timeout: 6000, windowsHide: true }, (err, _out, stderr) => {
      if (err) {
        return reject(new Error((stderr || err.message || 'Syntax check failed').trim()));
      }
      resolve();
    });
  });
}

function scheduleSelfRestart() {
  setTimeout(() => {
    console.log('[updater] Restarting pc-hub.js with new version...');
    const doSpawnAndExit = () => {
      if (!process.env.pm_id) {
        const child = spawn(process.execPath, [__filename], {
          detached: true,
          stdio: 'ignore',
          env: process.env,
          windowsHide: true,
        });
        child.unref();
      }
      process.exit(0);
    };
    server.close(doSpawnAndExit);
    setTimeout(doSpawnAndExit, 1200).unref();
  }, 450);
}

async function checkAndApplyUpdate(overrideUrl = '') {
  if (updateState.checking) {
    return { updated: false, status: 'already-checking' };
  }
  if (overrideUrl && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(overrideUrl)) {
    updateBaseUrl = overrideUrl;
  }

  updateState.checking = true;
  updateState.lastCheckAt = Date.now();
  updateState.lastError = '';

  const tmpFile = `${__filename}.new`;
  const bakFile = `${__filename}.bak`;

  try {
    const manifestUrl = `${updateBaseUrl}${updateBaseUrl.includes('?') ? '&' : '?'}action=manifest`;
    const mRes = await httpFetchBuffer(manifestUrl, {
      'X-API-Token': API_TOKEN,
      Accept: 'application/json',
    });

    if (mRes.status !== 200) {
      throw new Error(`Manifest check failed (HTTP ${mRes.status})`);
    }

    const parsed = JSON.parse(mRes.body.toString('utf8'));
    if (!parsed.available || !parsed.manifest || !parsed.manifest.sha256) {
      updateState.remoteManifest = null;
      updateState.lastStatus = 'no-release';
      return { updated: false, status: 'no-release' };
    }

    const remote = parsed.manifest;
    updateState.remoteManifest = remote;
    updateState.currentSha256 = getCurrentScriptSha256();

    if (remote.sha256.toLowerCase() === updateState.currentSha256.toLowerCase()) {
      updateState.lastStatus = 'up-to-date';
      return { updated: false, status: 'up-to-date', version: VERSION };
    }

    // Download new version
    const dlUrl = `${updateBaseUrl}${updateBaseUrl.includes('?') ? '&' : '?'}action=download`;
    const dRes = await httpFetchBuffer(dlUrl, { 'X-API-Token': API_TOKEN }, 15000);
    if (dRes.status !== 200 || !dRes.body.length) {
      throw new Error(`Download failed (HTTP ${dRes.status})`);
    }

    const actualSha = crypto.createHash('sha256').update(dRes.body).digest('hex');
    if (actualSha.toLowerCase() !== remote.sha256.toLowerCase()) {
      throw new Error('SHA-256 mismatch on downloaded update');
    }

    // Stage to temporary file and syntax-check before replacing live script
    fs.writeFileSync(tmpFile, dRes.body);
    await syntaxCheckFile(tmpFile);

    // Backup current file and apply update
    fs.copyFileSync(__filename, bakFile);
    fs.writeFileSync(__filename, dRes.body);
    try { fs.unlinkSync(tmpFile); } catch {}

    updateState.currentSha256 = actualSha;
    updateState.lastStatus = 'updated-restarting';
    console.log(`[updater] Applied update ${remote.version} (${actualSha.slice(0, 12)})`);
    scheduleSelfRestart();

    return {
      updated: true,
      status: 'updated-restarting',
      newVersion: remote.version,
      sha256: actualSha,
    };
  } catch (err) {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch {}
    updateState.lastStatus = 'error';
    updateState.lastError = err.message;
    return { updated: false, status: 'error', error: err.message };
  } finally {
    updateState.checking = false;
  }
}

function getUpdateStatus() {
  return {
    version: VERSION,
    currentSha256: updateState.currentSha256,
    updateUrl: updateBaseUrl,
    autoUpdateEnabled: AUTO_UPDATE_ENABLED,
    intervalSec: Math.round(UPDATE_INTERVAL_MS / 1000),
    lastCheckAt: updateState.lastCheckAt,
    lastStatus: updateState.lastStatus,
    lastError: updateState.lastError,
    remoteManifest: updateState.remoteManifest,
  };
}

// --- HTTP Server ---
const server = http.createServer(async (req, res) => {
  if (!isPrivateOrLocalIp(req.socket.remoteAddress)) {
    return sendJson(res, 403, { error: 'Forbidden: local/private network access only' });
  }

  applyLocalCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  // Health endpoint (no secrets exposed)
  if (url.pathname === '/' || url.pathname === '/health') {
    return sendJson(res, 200, {
      status: 'ok',
      service: 'pc-hub-api',
      version: VERSION,
      authRequired: true,
      endpoints: [
        '/api/system',
        '/api/disks',
        '/api/apps',
        '/api/installed-apps',
        '/api/processes',
        '/api/ports',
        '/api/hardware',
        '/api/files',
        '/api/preview',
        '/api/update-status',
        '/api/open',
        '/api/app-action',
        '/api/launch-app',
        '/api/check-update',
      ],
    });
  }

  if (url.pathname.startsWith('/api/')) {
    const token = req.headers['x-api-token'];
    if (!isValidToken(token)) {
      return sendJson(res, 401, { error: 'Unauthorized: invalid or missing X-API-Token' });
    }
  }

  try {
    if (req.method === 'GET' && url.pathname === '/api/system') {
      return sendJson(res, 200, getSystemSummary());
    }
    if (req.method === 'GET' && url.pathname === '/api/disks') {
      return sendJson(res, 200, await getDisks());
    }
    if (req.method === 'GET' && url.pathname === '/api/apps') {
      return sendJson(res, 200, await getOpenedApps());
    }
    if (req.method === 'GET' && url.pathname === '/api/installed-apps') {
      const refresh = url.searchParams.get('refresh') === '1';
      return sendJson(res, 200, await getInstalledApps(refresh));
    }
    if (req.method === 'GET' && url.pathname === '/api/preview') {
      const pidParam = url.searchParams.get('pid') || 'screen';
      const jpeg = await capturePreviewJpeg(pidParam);
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': jpeg.length,
        'Cache-Control': 'no-store',
      });
      return res.end(jpeg);
    }
    if (req.method === 'POST' && url.pathname === '/api/app-action') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await controlAppWindow(body.pid, body.action));
    }
    if (req.method === 'POST' && url.pathname === '/api/launch-app') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await launchInstalledApp(body.appId));
    }
    if (req.method === 'GET' && url.pathname === '/api/processes') {
      return sendJson(res, 200, await getTopProcesses());
    }
    if (req.method === 'GET' && url.pathname === '/api/ports') {
      return sendJson(res, 200, await getListeningPorts());
    }
    if (req.method === 'GET' && url.pathname === '/api/hardware') {
      return sendJson(res, 200, await getHardwareInfo());
    }
    if (req.method === 'GET' && url.pathname === '/api/files') {
      const target = url.searchParams.get('path') || '';
      return sendJson(res, 200, listDirectory(target));
    }
    if (req.method === 'GET' && url.pathname === '/api/update-status') {
      return sendJson(res, 200, getUpdateStatus());
    }
    if (req.method === 'POST' && url.pathname === '/api/check-update') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await checkAndApplyUpdate(body.updateUrl || ''));
    }
    if (req.method === 'POST' && url.pathname === '/api/open') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, openOnHost(body.path, body.app));
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`PC Command Center API v${VERSION} running at http://${HOST}:${PORT}`);
  console.log('Protected by X-API-Token + local/private IP check. Press Ctrl+C to stop.');
  if (AUTO_UPDATE_ENABLED) {
    console.log(`[updater] Auto-update enabled (every ${Math.round(UPDATE_INTERVAL_MS / 1000)}s) -> ${updateBaseUrl}`);
    setTimeout(() => checkAndApplyUpdate(), 8000).unref();
    setInterval(() => checkAndApplyUpdate(), UPDATE_INTERVAL_MS).unref();
  }
});
