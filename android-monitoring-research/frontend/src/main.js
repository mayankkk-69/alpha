
import {
  getDevices,
  setActiveDevice,
  getSystem,
  getDisks,
  getApps,
  getInstalledApps,
  controlApp,
  launchApp,
  getPreviewUrl,
  getProcesses,
  getPorts,
  getHardware,
  getFiles,
  openOnHost,
  getUpdateStatus,
  triggerUpdateCheck,
  getUploadedManifest,
  uploadNewRelease,
} from './api.js';
import {
  formatBytes,
  formatUptime,
  formatDate,
  formatTime,
  escapeHtml,
  severityClass,
  renderSparkline,
  splitBreadcrumbs,
  copyToClipboard,
} from './utils.js';

const MAX_HISTORY = 30;
const PINS_STORAGE_KEY = 'pc-hub-pinned-dirs';

function loadPins() {
  try {
    const raw = JSON.parse(localStorage.getItem(PINS_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((p) => typeof p === 'string' && p.trim()) : [];
  } catch {
    return [];
  }
}

function savePins(pins) {
  localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins));
}

function folderLabel(dirPath) {
  const parts = String(dirPath).replace(/[\\/]+$/, '').split(/[\\/]+/);
  return parts[parts.length - 1] || dirPath;
}

const state = {
  paused: false,
  online: true,
  lastError: '',
  lastUpdated: null,
  theme: localStorage.getItem('pc-hub-theme') || 'dark',
  devices: [],
  activeDeviceKey: localStorage.getItem('pc-hub-device') || '',
  system: null,
  hardware: null,
  cpuHistory: [],
  memHistory: [],
  disks: [],
  apps: [],
  appQuery: '',
  installedApps: [],
  launcherQuery: '',
  preview: {
    open: false,
    pid: 'screen',
    hwnd: '',
    title: 'Desktop Screen',
    paused: false,
    intervalMs: 1500,
    loading: false,
    lastBlobUrl: '',
  },
  ports: [],
  portQuery: '',
  processes: [],
  procQuery: '',
  procSort: { key: 'memBytes', dir: 'desc' },
  files: { current: '', parent: '', items: [] },
  fileQuery: '',
  fileSort: 'name',
  pins: loadPins(),
  updateStatus: null,
  uploadedManifest: null,
};

let systemTimer = null;
let processTimer = null;
let slowTimer = null;
let previewTimer = null;
let toastTimer = null;

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('pc-hub-theme', theme);
  const btn = document.getElementById('themeBtn');
  if (btn) btn.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function renderShell() {
  document.getElementById('app').innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2"></rect>
              <line x1="8" y1="21" x2="16" y2="21"></line>
              <line x1="12" y1="17" x2="12" y2="21"></line>
            </svg>
          </div>
          <div>
            <h1 class="brand-title" id="hostTitle">PC Command Center</h1>
            <div class="brand-sub" id="osInfo">Connecting to monitor service...</div>
          </div>
        </div>

        <div class="topbar-controls">
          <select class="select" id="deviceSelect" aria-label="Select monitored PC" title="Switch monitored PC" style="max-width: 240px;">
            <option value="">Auto (Latest PC)</option>
          </select>
          <span class="status-pill online" id="statusPill">
            <span class="dot"></span>
            <span id="statusText">Connecting</span>
          </span>
          <span class="meta-time" id="lastUpdated">Updated —</span>
          <button type="button" class="btn" id="pauseBtn">Pause</button>
          <button type="button" class="btn" id="refreshBtn">Refresh</button>
          <button type="button" class="btn btn-active" id="openUpdateModalBtn">Update Agent</button>
          <button type="button" class="btn" id="openPassModalBtn">Password</button>
          <button type="button" class="btn" id="themeBtn">Light Mode</button>
          ${
            window.PC_HUB_CONFIG?.logoutAction
              ? `<form method="post" action="${escapeHtml(window.PC_HUB_CONFIG.logoutAction)}" style="display:inline">
                  <input type="hidden" name="action" value="logout" />
                  <input type="hidden" name="csrf_token" value="${escapeHtml(window.PC_HUB_CONFIG.csrfToken || '')}" />
                  <button type="submit" class="btn">Logout${window.PC_HUB_CONFIG.user ? ` (${escapeHtml(window.PC_HUB_CONFIG.user)})` : ''}</button>
                </form>`
              : ''
          }
        </div>
      </header>

      <div class="banner hidden" id="offlineBanner" role="alert">
        <div>
          <strong>Selected PC is offline.</strong>
          Make sure <code>pc-hub.exe</code> is running and has internet access.
          <span id="offlineDetail"></span>
        </div>
        <button type="button" class="btn btn-sm" id="retryBtn">Retry Now</button>
      </div>

      <section class="kpi-grid" aria-label="System Telemetry">
        <article class="card">
          <div class="card-head">
            <h2 class="card-title">CPU Load</h2>
            <span class="kpi-sub" id="cpuCoresBadge">—</span>
          </div>
          <div class="kpi-row">
            <div class="kpi-val" id="cpuVal">--%</div>
          </div>
          <div class="kpi-sub" id="cpuModel" title="">Loading CPU info...</div>
          <div class="progress"><div class="progress-fill" id="cpuBar"></div></div>
          <div id="cpuSpark"></div>
        </article>

        <article class="card">
          <div class="card-head">
            <h2 class="card-title">Memory (RAM)</h2>
            <span class="kpi-sub" id="memFreeBadge">—</span>
          </div>
          <div class="kpi-row">
            <div class="kpi-val" id="memVal">--%</div>
          </div>
          <div class="kpi-sub" id="memSub">Loading memory...</div>
          <div class="progress"><div class="progress-fill mem-bar" id="memBar"></div></div>
          <div id="memSpark"></div>
        </article>

        <article class="card">
          <div class="card-head">
            <h2 class="card-title">System Uptime</h2>
            <span class="kpi-sub" id="archBadge">—</span>
          </div>
          <div class="kpi-val" id="uptimeVal">--</div>
          <div class="kv-list" id="hostMetaList">
            <div class="kv-item"><span class="kv-key">Platform</span><span class="kv-val" id="platformVal">—</span></div>
            <div class="kv-item"><span class="kv-key">Home</span><span class="kv-val" id="homeVal">—</span></div>
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <h2 class="card-title">Network Interfaces</h2>
            <span class="kpi-sub" id="ipCountBadge">0 IPv4</span>
          </div>
          <div class="kv-list" id="ipList">
            <div class="kpi-sub">Loading network interfaces...</div>
          </div>
        </article>
      </section>

      <section class="hw-grid" aria-label="Hardware & Power">
        <article class="card">
          <div class="card-head">
            <h2 class="card-title">Power &amp; Device</h2>
            <span class="kpi-sub" id="batteryBadge">—</span>
          </div>
          <div class="kv-list" id="powerList">
            <div class="kpi-sub">Loading hardware info...</div>
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <h2 class="card-title">Graphics (GPU)</h2>
            <span class="kpi-sub" id="gpuCountBadge">—</span>
          </div>
          <div class="kv-list" id="gpuList">
            <div class="kpi-sub">Loading GPU info...</div>
          </div>
        </article>
      </section>

      <section class="card" aria-label="Opened Applications">
        <div class="card-head">
          <h2 class="card-title">Opened Applications (Active Windows)</h2>
          <div class="toolbar">
            <span class="kpi-sub" id="appsSummary">—</span>
            <button type="button" class="btn btn-sm btn-active" id="liveScreenBtn">Live Desktop Screen</button>
          </div>
        </div>
        <div class="toolbar">
          <input type="search" class="input" id="appSearch" placeholder="Filter by app name, window title, publisher, or PID..." aria-label="Filter opened applications" />
          <button type="button" class="btn btn-sm" id="refreshAppsBtn">Refresh Apps</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Application</th>
                <th>Window Title</th>
                <th>Status &amp; Uptime</th>
                <th class="num">PID</th>
                <th class="num">App Memory</th>
                <th class="num">CPU (s)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody id="appsBody">
              <tr><td colspan="7" class="empty-cell">Loading opened applications...</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="card" aria-label="App Launcher">
        <div class="card-head">
          <h2 class="card-title">App Launcher (Installed Apps)</h2>
          <div class="toolbar">
            <span class="kpi-sub" id="launcherSummary">—</span>
            <button type="button" class="btn btn-sm" id="reloadLauncherBtn">Reload List</button>
          </div>
        </div>
        <div class="toolbar">
          <input type="search" class="input" id="launcherSearch" placeholder="Search installed apps (Chrome, VS Code, Terminal, Notepad, Calculator...)" aria-label="Search installed apps" />
        </div>
        <div class="launcher-grid" id="launcherGrid">
          <div class="kpi-sub">Loading installed applications...</div>
        </div>
      </section>

      <section class="card" aria-label="Storage Drives">
        <div class="card-head">
          <h2 class="card-title">Storage Drives</h2>
          <div class="toolbar">
            <span class="kpi-sub" id="diskSummary">—</span>
            <button type="button" class="btn btn-sm" id="refreshDisksBtn">Rescan Drives</button>
          </div>
        </div>
        <div class="drives-grid" id="drivesGrid">
          <div class="kpi-sub">Loading drives...</div>
        </div>
      </section>

      <section class="split-grid">
        <div class="stack-col">
          <article class="card" aria-label="Active Processes">
            <div class="card-head">
              <h2 class="card-title">Top Processes</h2>
              <span class="kpi-sub" id="procSummary">—</span>
            </div>
            <div class="toolbar">
              <input type="search" class="input" id="procSearch" placeholder="Filter by process name or PID..." aria-label="Filter processes" />
              <button type="button" class="btn btn-sm" id="refreshProcBtn">Refresh</button>
            </div>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th class="sortable" data-sort="name">Process <span class="sort-ind" data-ind="name"></span></th>
                    <th class="sortable num" data-sort="pid">PID <span class="sort-ind" data-ind="pid"></span></th>
                    <th class="sortable num" data-sort="memBytes">Memory <span class="sort-ind" data-ind="memBytes"></span></th>
                    <th class="sortable num" data-sort="cpu">CPU <span class="sort-ind" data-ind="cpu"></span></th>
                  </tr>
                </thead>
                <tbody id="procBody">
                  <tr><td colspan="4" class="empty-cell">Loading processes...</td></tr>
                </tbody>
              </table>
            </div>
          </article>

          <article class="card" aria-label="Active Local Ports">
            <div class="card-head">
              <h2 class="card-title">Active Local Ports</h2>
              <span class="kpi-sub" id="portsSummary">—</span>
            </div>
            <div class="toolbar">
              <input type="search" class="input" id="portSearch" placeholder="Filter by port or process..." aria-label="Filter listening ports" />
              <button type="button" class="btn btn-sm" id="refreshPortsBtn">Refresh</button>
            </div>
            <div class="table-wrap table-wrap-sm">
              <table>
                <thead>
                  <tr>
                    <th>Port</th>
                    <th>Process</th>
                    <th class="num">PID</th>
                    <th>Address</th>
                  </tr>
                </thead>
                <tbody id="portsBody">
                  <tr><td colspan="4" class="empty-cell">Loading listening ports...</td></tr>
                </tbody>
              </table>
            </div>
          </article>
        </div>

        <article class="card" aria-label="Directory Explorer">
          <div class="card-head">
            <h2 class="card-title">Directory Explorer (Read-Only)</h2>
            <span class="kpi-sub" id="dirSummary">—</span>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-sm" id="upBtn" title="Parent directory">&uarr; Up</button>
            <button type="button" class="btn btn-sm" id="homeBtn" title="Home directory">Home</button>
            <button type="button" class="btn btn-sm" id="pinBtn" title="Pin or unpin current directory">Pin Folder</button>
            <button type="button" class="btn btn-sm" id="openExplorerBtn" title="Open current folder in File Explorer on host PC">Explorer</button>
            <button type="button" class="btn btn-sm" id="openVscodeBtn" title="Open current folder in VS Code on host PC">VS Code</button>
          </div>
          <div class="toolbar">
            <div class="drive-pills" id="drivePills"></div>
          </div>
          <div class="pins-bar hidden" id="pinsBar" aria-label="Pinned folders"></div>
          <div class="breadcrumbs" id="breadcrumbs" aria-label="Current path"></div>
          <div class="toolbar">
            <input type="search" class="input" id="fileSearch" placeholder="Filter items in this folder..." aria-label="Filter directory entries" />
            <select class="select" id="fileSort" aria-label="Sort directory entries">
              <option value="name">Sort: Name</option>
              <option value="size">Sort: Largest</option>
              <option value="mtime">Sort: Recently Modified</option>
            </select>
          </div>
          <div class="table-wrap table-wrap-tall">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th class="num">Size</th>
                  <th class="num">Modified</th>
                </tr>
              </thead>
              <tbody id="dirBody">
                <tr><td colspan="4" class="empty-cell">Loading directory...</td></tr>
              </tbody>
            </table>
          </div>
        </article>
      </section>
    </div>

    <dialog class="preview-dialog update-dialog" id="updateDialog" aria-label="Agent Auto-Update">
      <div class="preview-shell">
        <div class="preview-head">
          <div>
            <h3 class="preview-title">Agent Auto-Update (pc-hub.js)</h3>
            <div class="kpi-sub" id="updateBadge">Loading agent version...</div>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-sm" id="checkUpdateBtn">Check Now</button>
            <button type="button" class="btn btn-sm" id="closeUpdateModalBtn">Close</button>
          </div>
        </div>

        <div class="kv-list" id="updateInfoList">
          <div class="kpi-sub">Loading agent version info...</div>
        </div>

        <form class="update-form" id="uploadReleaseForm">
          <label class="field">
            <span>Upload New <code>pc-hub.js</code> Release</span>
            <input type="file" id="releaseFile" accept=".js" class="input" required />
          </label>
          <div class="toolbar">
            <input type="text" id="releaseVersion" class="input" placeholder="Version (auto-detected if blank)" aria-label="Version label" />
            <input type="text" id="releaseNotes" class="input" placeholder="Release notes (optional)..." aria-label="Release notes" />
          </div>
          <button type="submit" class="btn btn-primary" id="uploadReleaseBtn">Upload &amp; Push Update to All Devices</button>
        </form>

        <div class="kv-list" id="otherDevicesBox"></div>
      </div>
    </dialog>

    <dialog class="preview-dialog pass-dialog" id="passDialog" aria-label="Change Admin Password">
      <div class="preview-shell">
        <div class="preview-head">
          <div>
            <h3 class="preview-title">Change Admin Password</h3>
            <div class="kpi-sub">Updates your bcrypt password hash in MySQL <code>admins</code></div>
          </div>
          <button type="button" class="btn btn-sm" id="closePassModalBtn">Close</button>
        </div>
        <form class="auth-form" id="changePassForm">
          <label class="field">
            <span>Current Password</span>
            <input type="password" id="curPassInput" class="input" required autocomplete="current-password" />
          </label>
          <label class="field">
            <span>New Password (min 8 characters)</span>
            <input type="password" id="newPassInput" class="input" required minlength="8" autocomplete="new-password" />
          </label>
          <button type="submit" class="btn btn-primary" id="savePassBtn">Save New Password</button>
        </form>
      </div>
    </dialog>
    <dialog class="preview-dialog" id="previewDialog" aria-label="Live Window Preview">
      <div class="preview-shell">
        <div class="preview-head">
          <div>
            <h3 class="preview-title" id="previewTitle">Live Preview</h3>
            <div class="kpi-sub" id="previewMeta">Connecting...</div>
          </div>
          <div class="toolbar">
            <select class="select" id="previewRate" aria-label="Preview refresh rate">
              <option value="1000">1s</option>
              <option value="1500" selected>1.5s</option>
              <option value="3000">3s</option>
              <option value="5000">5s</option>
            </select>
            <button type="button" class="btn btn-sm" id="previewPauseBtn">Pause</button>
            <button type="button" class="btn btn-sm" id="previewSnapBtn">Snapshot</button>
            <button type="button" class="btn btn-sm" id="previewCloseModalBtn">Close</button>
          </div>
        </div>

        <div class="preview-actions hidden" id="previewAppControls">
          <button type="button" class="btn btn-sm" data-preview-action="focus">Focus</button>
          <button type="button" class="btn btn-sm" data-preview-action="minimize">Minimize</button>
          <button type="button" class="btn btn-sm" data-preview-action="maximize">Maximize</button>
          <button type="button" class="btn btn-sm" data-preview-action="restore">Restore</button>
          <button type="button" class="btn btn-sm btn-warn" data-preview-action="close">Close App</button>
          <button type="button" class="btn btn-sm btn-danger" data-preview-action="kill">Force Kill</button>
        </div>

        <div class="preview-stage">
          <img id="previewImg" class="preview-img hidden" alt="Live application preview" />
          <div id="previewError" class="preview-error hidden"></div>
        </div>
      </div>
    </dialog>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `;
}

function updateStatusUI() {
  const pill = document.getElementById('statusPill');
  const text = document.getElementById('statusText');
  const banner = document.getElementById('offlineBanner');
  const detail = document.getElementById('offlineDetail');
  const pauseBtn = document.getElementById('pauseBtn');
  const updatedEl = document.getElementById('lastUpdated');

  if (!state.online) {
    pill.className = 'status-pill offline';
    text.textContent = 'Offline';
    banner.classList.remove('hidden');
    detail.textContent = state.lastError ? ` (${state.lastError})` : '';
  } else if (state.paused) {
    pill.className = 'status-pill paused';
    text.textContent = 'Paused';
    banner.classList.add('hidden');
  } else {
    pill.className = 'status-pill online';
    text.textContent = 'Live • Secured';
    banner.classList.add('hidden');
  }

  pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
  pauseBtn.classList.toggle('btn-active', state.paused);
  updatedEl.textContent = state.lastUpdated ? `Updated ${formatTime(state.lastUpdated)}` : 'Updated —';
}

function renderSystem() {
  const s = state.system;
  if (!s) return;

  document.getElementById('hostTitle').textContent = s.hostname || 'PC Command Center';
  document.getElementById('osInfo').textContent = `${s.platform} ${s.release} • ${s.arch} • ${s.cpuCores} logical cores`;

  const cpuSev = severityClass(s.cpuUsagePercent);
  document.getElementById('cpuVal').textContent = `${s.cpuUsagePercent}%`;
  document.getElementById('cpuCoresBadge').textContent = `${s.cpuCores} cores`;
  const cpuModelEl = document.getElementById('cpuModel');
  cpuModelEl.textContent = s.cpuModel;
  cpuModelEl.title = s.cpuModel;
  const cpuBar = document.getElementById('cpuBar');
  cpuBar.style.width = `${s.cpuUsagePercent}%`;
  cpuBar.className = `progress-fill ${cpuSev}`;
  document.getElementById('cpuSpark').innerHTML = renderSparkline(state.cpuHistory, {
    color: cpuSev === 'sev-crit' ? 'var(--crit)' : cpuSev === 'sev-warn' ? 'var(--warn)' : 'var(--accent)',
    id: 'cpuGrad',
  });

  const memSev = severityClass(s.memUsagePercent);
  document.getElementById('memVal').textContent = `${s.memUsagePercent}%`;
  document.getElementById('memFreeBadge').textContent = `${formatBytes(s.freeMem)} free`;
  document.getElementById('memSub').textContent = `${formatBytes(s.usedMem)} used of ${formatBytes(s.totalMem)}`;
  const memBar = document.getElementById('memBar');
  memBar.style.width = `${s.memUsagePercent}%`;
  memBar.className = `progress-fill mem-bar ${memSev}`;
  document.getElementById('memSpark').innerHTML = renderSparkline(state.memHistory, {
    color: memSev === 'sev-crit' ? 'var(--crit)' : memSev === 'sev-warn' ? 'var(--warn)' : 'var(--purple)',
    id: 'memGrad',
  });

  document.getElementById('uptimeVal').textContent = formatUptime(s.uptimeSec);
  document.getElementById('archBadge').textContent = s.arch;
  document.getElementById('platformVal').textContent = `${s.platform} ${s.release}`;
  const homeVal = document.getElementById('homeVal');
  homeVal.textContent = s.homeDir;
  homeVal.title = s.homeDir;

  const ips = Array.isArray(s.ips) ? s.ips : [];
  document.getElementById('ipCountBadge').textContent = `${ips.length} IPv4`;
  const ipList = document.getElementById('ipList');
  if (!ips.length) {
    ipList.innerHTML = '<div class="kpi-sub">No external IPv4 interfaces found</div>';
  } else {
    ipList.innerHTML = ips
      .map(
        (net) => `
          <div class="kv-item">
            <span class="kv-key" title="${escapeHtml(net.interface)}">${escapeHtml(net.interface)}</span>
            <button type="button" class="copy-chip" data-copy="${escapeHtml(net.address)}" title="Copy IP address">
              ${escapeHtml(net.address)}
            </button>
          </div>
        `
      )
      .join('');
  }
}

function renderHardware() {
  const hw = state.hardware;
  const powerList = document.getElementById('powerList');
  const batBadge = document.getElementById('batteryBadge');
  const gpuList = document.getElementById('gpuList');
  const gpuBadge = document.getElementById('gpuCountBadge');

  if (!hw) return;

  const powerRows = [];
  if (hw.battery) {
    const statusText = hw.battery.charging ? 'Charging' : 'On Battery';
    batBadge.textContent = `${hw.battery.percent}% • ${statusText}`;
    powerRows.push(
      `<div class="kv-item"><span class="kv-key">Battery</span><span class="kv-val">${hw.battery.percent}% (${statusText})</span></div>`
    );
    if (hw.battery.estMinutes) {
      powerRows.push(
        `<div class="kv-item"><span class="kv-key">Est. Runtime</span><span class="kv-val">${Math.floor(hw.battery.estMinutes / 60)}h ${hw.battery.estMinutes % 60}m</span></div>`
      );
    }
  } else {
    batBadge.textContent = 'AC / Desktop';
    powerRows.push('<div class="kv-item"><span class="kv-key">Power</span><span class="kv-val">AC Power (no battery)</span></div>');
  }

  if (hw.device && (hw.device.manufacturer || hw.device.model)) {
    const modelText = [hw.device.manufacturer, hw.device.model].filter(Boolean).join(' ');
    powerRows.push(
      `<div class="kv-item"><span class="kv-key">Device</span><span class="kv-val" title="${escapeHtml(modelText)}">${escapeHtml(modelText)}</span></div>`
    );
  }
  powerList.innerHTML = powerRows.join('');

  const gpus = Array.isArray(hw.gpus) ? hw.gpus : [];
  gpuBadge.textContent = `${gpus.length} GPU${gpus.length === 1 ? '' : 's'}`;
  if (!gpus.length) {
    gpuList.innerHTML = '<div class="kpi-sub">No GPU telemetry available</div>';
  } else {
    gpuList.innerHTML = gpus
      .map(
        (g) => `
          <div class="kv-item">
            <span class="kv-key" title="${escapeHtml(g.name)}">${escapeHtml(g.name)}</span>
            <span class="kv-val">${g.vramBytes ? formatBytes(g.vramBytes) : ''}${g.driver ? ` • v${escapeHtml(g.driver)}` : ''}</span>
          </div>
        `
      )
      .join('');
  }
}

function renderDisks() {
  const grid = document.getElementById('drivesGrid');
  const pills = document.getElementById('drivePills');
  const summary = document.getElementById('diskSummary');

  if (!state.disks.length) {
    grid.innerHTML = '<div class="kpi-sub">No mounted drives detected.</div>';
    pills.innerHTML = '';
    summary.textContent = '0 drives';
    return;
  }

  const totalBytes = state.disks.reduce((acc, d) => acc + (d.total || 0), 0);
  const freeBytes = state.disks.reduce((acc, d) => acc + (d.free || 0), 0);
  summary.textContent = `${state.disks.length} drive${state.disks.length === 1 ? '' : 's'} • ${formatBytes(freeBytes)} free of ${formatBytes(totalBytes)}`;

  grid.innerHTML = state.disks
    .map((d) => {
      const sev = severityClass(d.percent);
      return `
        <button type="button" class="drive-card" data-open-dir="${escapeHtml(d.mount)}" title="Open ${escapeHtml(d.mount)} in Directory Explorer">
          <div class="drive-head">
            <span class="drive-mount">${escapeHtml(d.mount)}</span>
            <span class="drive-pct ${sev}">${d.percent}%</span>
          </div>
          <div class="progress">
            <div class="progress-fill ${sev}" style="width:${Math.min(100, d.percent)}%"></div>
          </div>
          <div class="drive-meta">
            <span>${formatBytes(d.used)} used</span>
            <span>${formatBytes(d.free)} free</span>
          </div>
          <div class="drive-meta">
            <span>Total</span>
            <span>${formatBytes(d.total)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  pills.innerHTML = state.disks
    .map(
      (d) =>
        `<button type="button" class="btn btn-sm" data-open-dir="${escapeHtml(d.mount)}">${escapeHtml(d.mount)}</button>`
    )
    .join('');
}

function renderApps() {
  const tbody = document.getElementById('appsBody');
  const summary = document.getElementById('appsSummary');
  const q = state.appQuery.trim().toLowerCase();

  const list = state.apps.filter((app) => {
    if (!q) return true;
    return (
      String(app.appName || '').toLowerCase().includes(q) ||
      String(app.name || '').toLowerCase().includes(q) ||
      String(app.windowTitle || '').toLowerCase().includes(q) ||
      String(app.company || '').toLowerCase().includes(q) ||
      String(app.pid || '').includes(q)
    );
  });

  const seenGroups = new Set();
  let uniqueGroupMem = 0;
  for (const app of list) {
    const key = app.name === 'ApplicationFrameHost' ? `${app.name}:${app.pid}` : app.name;
    if (!seenGroups.has(key)) {
      seenGroups.add(key);
      uniqueGroupMem += Number(app.groupMemBytes || app.memBytes || 0);
    }
  }

  summary.textContent = `${list.length} open window${list.length === 1 ? '' : 's'} • ${formatBytes(uniqueGroupMem)} total RAM`;

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No opened desktop applications found.</td></tr>';
    return;
  }

  const now = Date.now();
  tbody.innerHTML = list
    .map((app) => {
      const statusBadge = app.responding
        ? '<span class="app-status ok">Responding</span>'
        : '<span class="app-status hang">Not Responding</span>';

      const runDur =
        app.startTimeMs && now > app.startTimeMs
          ? formatUptime(Math.floor((now - app.startTimeMs) / 1000))
          : '';

      const procMeta = [
        `${app.name}`,
        app.instances > 1 ? `${app.instances} procs` : '',
        app.company || '',
      ]
        .filter(Boolean)
        .join(' • ');

      const memPrimary = formatBytes(app.groupMemBytes || app.memBytes);
      const memSub =
        app.instances > 1
          ? `<span class="cell-sub" title="Window process RAM">${formatBytes(app.memBytes)} win</span>`
          : '';

      const copyBtn = app.exePath
        ? `<button type="button" class="row-copy" data-copy="${escapeHtml(app.exePath)}" title="${escapeHtml(app.exePath)}">Copy Path</button>`
        : '';

      return `
        <tr>
          <td>
            <div class="app-cell">
              <div class="app-title-row">
                <span class="app-name" title="${escapeHtml(app.appName)}">${escapeHtml(app.appName)}</span>
                ${copyBtn}
              </div>
              <span class="cell-sub" title="${escapeHtml(procMeta)}">${escapeHtml(procMeta)}</span>
            </div>
          </td>
          <td>
            <div class="win-title" title="${escapeHtml(app.windowTitle)}">${escapeHtml(app.windowTitle)}</div>
          </td>
          <td>
            <div class="app-status-wrap">
              ${statusBadge}
              ${runDur ? `<span class="cell-sub">Open ${escapeHtml(runDur)}</span>` : ''}
            </div>
          </td>
          <td class="num">${escapeHtml(app.pid)}</td>
          <td class="num">
            <div class="mem-cell">
              <span>${memPrimary}</span>
              ${memSub}
            </div>
          </td>
          <td class="num">${escapeHtml(app.cpu)}</td>
          <td>
            <div class="action-group">
              <button type="button" class="btn btn-sm btn-active" data-preview-pid="${escapeHtml(app.pid)}" data-preview-hwnd="${escapeHtml(app.hwnd || '')}" data-preview-title="${escapeHtml(app.appName + ' — ' + app.windowTitle)}">Preview</button>
              <button type="button" class="btn btn-sm" data-app-pid="${escapeHtml(app.pid)}" data-app-hwnd="${escapeHtml(app.hwnd || '')}" data-app-action="focus" title="Bring window to front">Focus</button>
              <button type="button" class="btn btn-sm" data-app-pid="${escapeHtml(app.pid)}" data-app-hwnd="${escapeHtml(app.hwnd || '')}" data-app-action="minimize" title="Minimize window">Min</button>
              <button type="button" class="btn btn-sm" data-app-pid="${escapeHtml(app.pid)}" data-app-hwnd="${escapeHtml(app.hwnd || '')}" data-app-action="maximize" title="Maximize window">Max</button>
              <button type="button" class="btn btn-sm btn-danger" data-app-pid="${escapeHtml(app.pid)}" data-app-hwnd="${escapeHtml(app.hwnd || '')}" data-app-action="close" data-app-name="${escapeHtml(app.appName)}" title="Close window">Close</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderLauncher() {
  const grid = document.getElementById('launcherGrid');
  const summary = document.getElementById('launcherSummary');
  const q = state.launcherQuery.trim().toLowerCase();

  const filtered = state.installedApps.filter((a) =>
    !q ? true : String(a.name || '').toLowerCase().includes(q)
  );
  const shown = filtered.slice(0, q ? 36 : 18);
  summary.textContent = `${state.installedApps.length} installed${q ? ` • ${filtered.length} matching` : ''}`;

  if (!shown.length) {
    grid.innerHTML = '<div class="kpi-sub">No matching installed apps found.</div>';
    return;
  }

  grid.innerHTML = shown
    .map(
      (a) => `
        <button type="button" class="launch-chip" data-launch-id="${escapeHtml(a.appId)}" data-launch-name="${escapeHtml(a.name)}" title="Launch ${escapeHtml(a.name)}">
          <span class="launch-name">${escapeHtml(a.name)}</span>
          <span class="launch-go">Launch</span>
        </button>
      `
    )
    .join('');
}

function renderProcesses() {
  const tbody = document.getElementById('procBody');
  const summary = document.getElementById('procSummary');
  const q = state.procQuery.trim().toLowerCase();

  let list = state.processes.filter((p) => {
    if (!q) return true;
    return String(p.name).toLowerCase().includes(q) || String(p.pid).includes(q);
  });

  const { key, dir } = state.procSort;
  const mult = dir === 'asc' ? 1 : -1;
  list = [...list].sort((a, b) => {
    if (key === 'name') return String(a.name).localeCompare(String(b.name)) * mult;
    return (Number(a[key]) - Number(b[key])) * mult;
  });

  document.querySelectorAll('.sort-ind').forEach((el) => {
    const col = el.dataset.ind;
    el.textContent = col === key ? (dir === 'asc' ? '▲' : '▼') : '';
  });

  const totalProcMem = list.reduce((acc, p) => acc + (Number(p.memBytes) || 0), 0);
  summary.textContent = `${list.length} shown • ${formatBytes(totalProcMem)} RAM`;

  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No matching processes.</td></tr>';
    return;
  }

  const maxMem = Math.max(1, ...state.processes.map((p) => Number(p.memBytes) || 0));

  tbody.innerHTML = list
    .map((p) => {
      const pct = Math.min(100, Math.round(((Number(p.memBytes) || 0) / maxMem) * 100));
      return `
        <tr>
          <td><div class="proc-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</div></td>
          <td class="num">${escapeHtml(p.pid)}</td>
          <td class="num">
            <div class="mem-cell">
              <span>${formatBytes(p.memBytes)}</span>
              <div class="mini-bar"><div style="width:${pct}%"></div></div>
            </div>
          </td>
          <td class="num">${escapeHtml(p.cpu)}</td>
        </tr>
      `;
    })
    .join('');
}

function renderPorts() {
  const tbody = document.getElementById('portsBody');
  const summary = document.getElementById('portsSummary');
  const q = state.portQuery.trim().toLowerCase();

  const list = state.ports.filter((item) => {
    if (!q) return true;
    return (
      String(item.port).includes(q) ||
      String(item.process).toLowerCase().includes(q) ||
      String(item.pid).includes(q)
    );
  });

  summary.textContent = `${list.length} listening`;
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No matching listening ports.</td></tr>';
    return;
  }

  tbody.innerHTML = list
    .map(
      (p) => `
        <tr>
          <td><span class="port-badge">:${escapeHtml(p.port)}</span></td>
          <td><div class="proc-name" title="${escapeHtml(p.process)}">${escapeHtml(p.process)}</div></td>
          <td class="num">${escapeHtml(p.pid)}</td>
          <td class="mono-cell">${escapeHtml(p.address)}</td>
        </tr>
      `
    )
    .join('');
}

function renderPins() {
  const bar = document.getElementById('pinsBar');
  const pinBtn = document.getElementById('pinBtn');
  const current = state.files.current;
  const isPinned = Boolean(current && state.pins.includes(current));

  if (pinBtn) {
    pinBtn.textContent = isPinned ? 'Unpin' : 'Pin Folder';
    pinBtn.classList.toggle('btn-active', isPinned);
  }

  if (!state.pins.length) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  bar.innerHTML =
    '<span class="pins-label">Pinned:</span>' +
    state.pins
      .map(
        (p) => `
          <span class="pin-chip">
            <button type="button" class="pin-go" data-open-dir="${escapeHtml(p)}" title="${escapeHtml(p)}">${escapeHtml(folderLabel(p))}</button>
            <button type="button" class="pin-del" data-unpin="${escapeHtml(p)}" title="Unpin">&times;</button>
          </span>
        `
      )
      .join('');
}

function renderDirectory() {
  const { current, parent, items } = state.files;
  const crumbsEl = document.getElementById('breadcrumbs');
  const tbody = document.getElementById('dirBody');
  const summary = document.getElementById('dirSummary');
  const upBtn = document.getElementById('upBtn');

  upBtn.disabled = !parent || parent === current;
  renderPins();

  const crumbs = splitBreadcrumbs(current);
  crumbsEl.innerHTML = crumbs.length
    ? crumbs
        .map(
          (c, i) =>
            `${i > 0 ? '<span class="crumb-sep">/</span>' : ''}<button type="button" class="crumb-btn" data-open-dir="${escapeHtml(c.path)}">${escapeHtml(c.label)}</button>`
        )
        .join('')
    : '<span class="kpi-sub">—</span>';

  const q = state.fileQuery.trim().toLowerCase();
  let filtered = items.filter((item) => (!q ? true : item.name.toLowerCase().includes(q)));

  filtered = [...filtered].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    if (state.fileSort === 'size') return (b.size || 0) - (a.size || 0);
    if (state.fileSort === 'mtime') return (b.mtime || 0) - (a.mtime || 0);
    return a.name.localeCompare(b.name);
  });

  const dirsCount = filtered.filter((i) => i.isDir).length;
  const filesCount = filtered.length - dirsCount;
  summary.textContent = `${dirsCount} folders, ${filesCount} files`;

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty-cell">No items in this view.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const icon = item.isDir
        ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" stroke-width="2" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--muted)" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;

      const nameCell = item.isDir
        ? `<button type="button" class="file-link" data-open-dir="${escapeHtml(item.path)}" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button>`
        : `<span class="file-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>`;

      const badge = item.isDir
        ? '<span class="ext-badge dir">dir</span>'
        : `<span class="ext-badge">${escapeHtml(item.ext || 'file')}</span>`;

      return `
        <tr>
          <td>
            <div class="file-entry">
              ${icon}
              ${nameCell}
              <button type="button" class="row-copy" data-copy="${escapeHtml(item.path)}" title="Copy full path">Copy</button>
            </div>
          </td>
          <td>${badge}</td>
          <td class="num">${item.isDir ? '—' : formatBytes(item.size)}</td>
          <td class="num">${formatDate(item.mtime)}</td>
        </tr>
      `;
    })
    .join('');
}

async function refreshSystem() {
  try {
    const data = await getSystem();
    state.system = data;
    state.online = true;
    state.lastError = '';
    state.lastUpdated = data.timestamp || Date.now();
    state.cpuHistory.push(data.cpuUsagePercent);
    state.memHistory.push(data.memUsagePercent);
    if (state.cpuHistory.length > MAX_HISTORY) state.cpuHistory.shift();
    if (state.memHistory.length > MAX_HISTORY) state.memHistory.shift();
    renderSystem();
  } catch (err) {
    state.online = false;
    state.lastError = err.message;
  } finally {
    updateStatusUI();
  }
}

async function refreshDisks() {
  try {
    const data = await getDisks();
    state.disks = Array.isArray(data) ? data : [];
    renderDisks();
  } catch {
    // Handled by system heartbeat status
  }
}

async function refreshApps() {
  try {
    const data = await getApps();
    state.apps = Array.isArray(data) ? data : [];
    renderApps();
  } catch {
    // Handled by system heartbeat status
  }
}

async function refreshInstalledApps(force = false) {
  try {
    const data = await getInstalledApps(force);
    state.installedApps = Array.isArray(data) ? data : [];
    renderLauncher();
  } catch {
    // Handled by system heartbeat status
  }
}

async function runAppAction(pid, action, label = '', hwnd = '') {
  if (action === 'kill') {
    const ok = window.confirm(`Force kill ${label || 'PID ' + pid}? Unsaved work in that app will be lost.`);
    if (!ok) return;
  }
  try {
    await controlApp(Number(pid), action, hwnd);
    showToast(`Sent "${action}" to ${label || 'PID ' + pid}`);
    setTimeout(refreshApps, 600);
    if (state.preview.open && String(state.preview.pid) === String(pid) && action !== 'close' && action !== 'kill') {
      setTimeout(fetchPreviewFrame, 450);
    }
  } catch (err) {
    showToast(`Action failed: ${err.message}`);
  }
}

async function fetchPreviewFrame() {
  if (!state.preview.open || state.preview.loading) return;
  state.preview.loading = true;
  const img = document.getElementById('previewImg');
  const errEl = document.getElementById('previewError');
  const metaEl = document.getElementById('previewMeta');

  try {
    const res = await fetch(getPreviewUrl(state.preview.pid, state.preview.hwnd), { credentials: 'same-origin' });
    if (res.status === 401) {
      window.location.reload();
      return;
    }
    const ctype = res.headers.get('content-type') || '';
    if (!res.ok || !ctype.includes('image/')) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Preview error (${res.status})`);
    }
    const blob = await res.blob();
    const nextUrl = URL.createObjectURL(blob);
    if (state.preview.lastBlobUrl) URL.revokeObjectURL(state.preview.lastBlobUrl);
    state.preview.lastBlobUrl = nextUrl;

    img.src = nextUrl;
    img.classList.remove('hidden');
    errEl.classList.add('hidden');
    metaEl.textContent = `${state.preview.pid === 'screen' ? 'Full Desktop' : 'PID ' + state.preview.pid} • Updated ${formatTime(Date.now())}`;
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
    metaEl.textContent = state.preview.pid === 'screen' ? 'Full Desktop' : `PID ${state.preview.pid}`;
  } finally {
    state.preview.loading = false;
  }
}

function schedulePreview() {
  clearInterval(previewTimer);
  if (state.preview.open && !state.preview.paused) {
    previewTimer = setInterval(fetchPreviewFrame, state.preview.intervalMs);
  }
}

function openPreviewModal(pid, title, hwnd = '') {
  const dialog = document.getElementById('previewDialog');
  const titleEl = document.getElementById('previewTitle');
  const ctrlBar = document.getElementById('previewAppControls');
  const pauseBtn = document.getElementById('previewPauseBtn');

  state.preview.open = true;
  state.preview.pid = pid;
  state.preview.hwnd = hwnd || '';
  state.preview.title = title;
  state.preview.paused = false;

  titleEl.textContent = title;
  pauseBtn.textContent = 'Pause';
  pauseBtn.classList.remove('btn-active');
  ctrlBar.classList.toggle('hidden', pid === 'screen');

  if (!dialog.open) dialog.showModal();
  fetchPreviewFrame();
  schedulePreview();
}

function closePreviewModal() {
  const dialog = document.getElementById('previewDialog');
  state.preview.open = false;
  clearInterval(previewTimer);
  if (dialog && dialog.open) dialog.close();
}

async function refreshProcesses() {
  try {
    const data = await getProcesses();
    state.processes = Array.isArray(data) ? data : [];
    renderProcesses();
  } catch {
    // Handled by system heartbeat status
  }
}

async function refreshPorts() {
  try {
    const data = await getPorts();
    state.ports = Array.isArray(data) ? data : [];
    renderPorts();
  } catch {
    // Handled by system heartbeat status
  }
}

async function refreshHardware() {
  try {
    state.hardware = await getHardware();
    renderHardware();
  } catch {
    // Handled by system heartbeat status
  }
}

async function loadDirectory(dirPath = '') {
  try {
    const data = await getFiles(dirPath);
    state.files = data;
    state.fileQuery = '';
    const searchInput = document.getElementById('fileSearch');
    if (searchInput) searchInput.value = '';
    renderDirectory();
  } catch (err) {
    showToast(`Cannot open folder: ${err.message}`);
  }
}

function renderUpdatePanel() {
  const badge = document.getElementById('updateBadge');
  const list = document.getElementById('updateInfoList');
  if (!badge || !list) return;

  const st = state.updateStatus;
  const rel = state.uploadedManifest;

  if (!st) {
    badge.textContent = 'Unavailable';
    list.innerHTML = '<div class="kpi-sub">Waiting for monitor agent status...</div>';
    return;
  }

  const shortCur = st.currentSha256 ? st.currentSha256.slice(0, 12) : '—';
  const shortRel = rel && rel.sha256 ? rel.sha256.slice(0, 12) : 'none';
  const inSync = Boolean(rel && rel.sha256 && st.currentSha256 && rel.sha256 === st.currentSha256);

  badge.textContent = inSync
    ? `v${st.version} • Up to date`
    : `v${st.version} • Auto-check every ${st.intervalSec}s`;

  list.innerHTML = `
    <div class="kv-item">
      <span class="kv-key">Running Agent</span>
      <span class="kv-val">v${escapeHtml(st.version)} (${escapeHtml(shortCur)})</span>
    </div>
    <div class="kv-item">
      <span class="kv-key">Uploaded Release</span>
      <span class="kv-val">${rel ? `v${escapeHtml(rel.version)} (${escapeHtml(shortRel)})` : 'No release uploaded yet'}</span>
    </div>
    <div class="kv-item">
      <span class="kv-key">Updater Status</span>
      <span class="kv-val">${escapeHtml(st.lastStatus || 'idle')}${st.lastError ? ` — ${escapeHtml(st.lastError)}` : ''}</span>
    </div>
  `;

  const otherBox = document.getElementById('otherDevicesBox');
  if (otherBox) {
    const lanIp =
      (state.system?.ips || []).find((i) => /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(i.address))
        ?.address || window.location.hostname;
    const feedUrl = new URL('update.php', window.location.href).href.replace(
      /^(https?:\/\/)(localhost|127\.0\.0\.1)/i,
      `$1${lanIp}`
    );
    const runCmd = `PC_HUB_UPDATE_URL="${feedUrl}" node pc-hub.js`;
    otherBox.innerHTML = `
      <div class="kv-item">
        <span class="kv-key">Other Devices Feed URL</span>
        <button type="button" class="copy-chip" data-copy="${escapeHtml(feedUrl)}" title="Copy Update Feed URL">${escapeHtml(feedUrl)}</button>
      </div>
      <div class="kv-item">
        <span class="kv-key">Run on Other Devices</span>
        <button type="button" class="copy-chip" data-copy="${escapeHtml(runCmd)}" title="Copy command for other PCs">Copy Command</button>
      </div>
    `;
  }
}

async function refreshUpdateInfo() {
  const [st, mf] = await Promise.allSettled([getUpdateStatus(), getUploadedManifest()]);
  if (st.status === 'fulfilled') state.updateStatus = st.value;
  if (mf.status === 'fulfilled') state.uploadedManifest = mf.value.manifest || null;
  renderUpdatePanel();
}

function renderDeviceSelector() {
  const sel = document.getElementById('deviceSelect');
  if (!sel) return;
  if (!state.devices.length) {
    sel.innerHTML = '<option value="">Auto (Default PC)</option>';
    return;
  }
  sel.innerHTML = state.devices
    .map((d) => {
      const dot = d.online ? '●' : '○';
      const ipLabel = d.lanIp || d.ip || 'cloud';
      const label = d.port > 0 ? `${dot} ${d.hostname} (${ipLabel}:${d.port})` : `${dot} ${d.hostname} (${ipLabel})`;
      const selected = d.deviceKey === state.activeDeviceKey ? ' selected' : '';
      return `<option value="${escapeHtml(d.deviceKey)}"${selected}>${escapeHtml(label)}</option>`;
    })
    .join('');
}

async function refreshDevices() {
  try {
    const list = await getDevices();
    state.devices = list;
    if (list.length) {
      const exists = list.some((d) => d.deviceKey === state.activeDeviceKey);
      if (!exists) {
        const preferred = list.find((d) => d.online) || list[0];
        state.activeDeviceKey = preferred.deviceKey;
        localStorage.setItem('pc-hub-device', state.activeDeviceKey);
      }
      setActiveDevice(state.activeDeviceKey);
    }
    renderDeviceSelector();
  } catch {
    // Ignore transient device list errors
  }
}

async function refreshAll() {
  await Promise.all([
    refreshSystem(),
    refreshDisks(),
    refreshApps(),
    refreshInstalledApps(false),
    refreshProcesses(),
    refreshPorts(),
    refreshHardware(),
    refreshUpdateInfo(),
  ]);
  if (!state.files.current) {
    await loadDirectory('');
  }
}

function startPolling() {
  stopPolling();
  systemTimer = setInterval(() => {
    if (!state.paused) refreshSystem();
  }, 2500);
  processTimer = setInterval(() => {
    if (!state.paused) {
      refreshApps();
      refreshProcesses();
    }
  }, 5000);
  slowTimer = setInterval(() => {
    if (!state.paused) {
      refreshDisks();
      refreshPorts();
      refreshHardware();
    }
  }, 15000);
}

function stopPolling() {
  clearInterval(systemTimer);
  clearInterval(processTimer);
  clearInterval(slowTimer);
}

function bindEvents() {
  document.getElementById('pauseBtn').addEventListener('click', () => {
    state.paused = !state.paused;
    updateStatusUI();
    if (!state.paused) refreshSystem();
  });

  document.getElementById('refreshBtn').addEventListener('click', () => {
    refreshAll();
    showToast('Refreshed telemetry');
  });

  document.getElementById('retryBtn').addEventListener('click', () => {
    refreshAll();
  });

  document.getElementById('themeBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('refreshDisksBtn').addEventListener('click', async () => {
    await refreshDisks();
    showToast('Drives rescanned');
  });

  document.getElementById('refreshAppsBtn').addEventListener('click', async () => {
    await refreshApps();
    showToast('Opened apps refreshed');
  });

  document.getElementById('appSearch').addEventListener('input', (e) => {
    state.appQuery = e.target.value;
    renderApps();
  });

  document.getElementById('liveScreenBtn').addEventListener('click', () => {
    openPreviewModal('screen', 'Live Desktop Screen');
  });

  document.getElementById('launcherSearch').addEventListener('input', (e) => {
    state.launcherQuery = e.target.value;
    renderLauncher();
  });

  document.getElementById('reloadLauncherBtn').addEventListener('click', async () => {
    await refreshInstalledApps(true);
    showToast('Reloaded installed apps');
  });

  const previewDialog = document.getElementById('previewDialog');
  previewDialog.addEventListener('close', () => {
    state.preview.open = false;
    clearInterval(previewTimer);
  });
  previewDialog.addEventListener('click', (e) => {
    if (e.target === previewDialog) closePreviewModal();
  });

  document.getElementById('previewCloseModalBtn').addEventListener('click', closePreviewModal);
  document.getElementById('previewPauseBtn').addEventListener('click', () => {
    state.preview.paused = !state.preview.paused;
    const btn = document.getElementById('previewPauseBtn');
    btn.textContent = state.preview.paused ? 'Resume' : 'Pause';
    btn.classList.toggle('btn-active', state.preview.paused);
    schedulePreview();
    if (!state.preview.paused) fetchPreviewFrame();
  });

  document.getElementById('previewRate').addEventListener('change', (e) => {
    state.preview.intervalMs = Number(e.target.value) || 1500;
    schedulePreview();
  });

  document.getElementById('previewSnapBtn').addEventListener('click', () => {
    if (!state.preview.lastBlobUrl) return;
    const a = document.createElement('a');
    a.href = state.preview.lastBlobUrl;
    a.download = `pc-hub-preview-${state.preview.pid}-${Date.now()}.jpg`;
    a.click();
  });

  document.getElementById('previewAppControls').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preview-action]');
    if (!btn || state.preview.pid === 'screen') return;
    runAppAction(state.preview.pid, btn.dataset.previewAction, state.preview.title, state.preview.hwnd);
  });

  document.getElementById('refreshProcBtn').addEventListener('click', async () => {
    await refreshProcesses();
    showToast('Processes refreshed');
  });

  document.getElementById('refreshPortsBtn').addEventListener('click', async () => {
    await refreshPorts();
    showToast('Ports refreshed');
  });

  document.getElementById('procSearch').addEventListener('input', (e) => {
    state.procQuery = e.target.value;
    renderProcesses();
  });

  document.getElementById('portSearch').addEventListener('input', (e) => {
    state.portQuery = e.target.value;
    renderPorts();
  });

  document.querySelectorAll('th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const col = th.dataset.sort;
      if (state.procSort.key === col) {
        state.procSort.dir = state.procSort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.procSort = { key: col, dir: col === 'name' ? 'asc' : 'desc' };
      }
      renderProcesses();
    });
  });

  document.getElementById('upBtn').addEventListener('click', () => {
    if (state.files.parent) loadDirectory(state.files.parent);
  });

  document.getElementById('homeBtn').addEventListener('click', () => {
    loadDirectory(state.system?.homeDir || '');
  });

  document.getElementById('pinBtn').addEventListener('click', () => {
    const current = state.files.current;
    if (!current) return;
    if (state.pins.includes(current)) {
      state.pins = state.pins.filter((p) => p !== current);
      showToast('Folder unpinned');
    } else {
      state.pins = [...state.pins, current];
      showToast('Folder pinned');
    }
    savePins(state.pins);
    renderPins();
  });

  document.getElementById('openExplorerBtn').addEventListener('click', async () => {
    if (!state.files.current) return;
    try {
      await openOnHost(state.files.current, 'explorer');
      showToast('Opened in File Explorer');
    } catch (err) {
      showToast(`Failed: ${err.message}`);
    }
  });

  document.getElementById('openVscodeBtn').addEventListener('click', async () => {
    if (!state.files.current) return;
    try {
      await openOnHost(state.files.current, 'vscode');
      showToast('Opened in VS Code');
    } catch (err) {
      showToast(`Failed: ${err.message}`);
    }
  });

  document.getElementById('deviceSelect').addEventListener('change', (e) => {
    const key = e.target.value;
    state.activeDeviceKey = key;
    localStorage.setItem('pc-hub-device', key);
    setActiveDevice(key);
    state.cpuHistory = [];
    state.memHistory = [];
    state.files = { current: '', parent: '', items: [] };
    refreshAll();
    const dev = state.devices.find((d) => d.deviceKey === key);
    if (dev) showToast(`Switched to ${dev.hostname} (:${dev.port})`);
  });

  document.getElementById('fileSearch').addEventListener('input', (e) => {
    state.fileQuery = e.target.value;
    renderDirectory();
  });

  document.getElementById('fileSort').addEventListener('change', (e) => {
    state.fileSort = e.target.value;
    renderDirectory();
  });

  const updateDialog = document.getElementById('updateDialog');
  document.getElementById('openUpdateModalBtn').addEventListener('click', () => {
    refreshUpdateInfo();
    if (!updateDialog.open) updateDialog.showModal();
  });
  document.getElementById('closeUpdateModalBtn').addEventListener('click', () => {
    if (updateDialog.open) updateDialog.close();
  });
  updateDialog.addEventListener('click', (e) => {
    if (e.target === updateDialog) updateDialog.close();
  });

  const passDialog = document.getElementById('passDialog');
  document.getElementById('openPassModalBtn').addEventListener('click', () => {
    if (!passDialog.open) passDialog.showModal();
  });
  document.getElementById('closePassModalBtn').addEventListener('click', () => {
    if (passDialog.open) passDialog.close();
  });
  passDialog.addEventListener('click', (e) => {
    if (e.target === passDialog) passDialog.close();
  });

  document.getElementById('changePassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const curInput = document.getElementById('curPassInput');
    const newInput = document.getElementById('newPassInput');
    const btn = document.getElementById('savePassBtn');
    btn.disabled = true;
    try {
      const form = new URLSearchParams();
      form.set('action', 'change_password');
      form.set('csrf_token', window.PC_HUB_CONFIG?.csrfToken || '');
      form.set('current_password', curInput.value);
      form.set('new_password', newInput.value);

      const res = await fetch('index.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to update password');
      curInput.value = '';
      newInput.value = '';
      passDialog.close();
      showToast('Admin password updated in MySQL');
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  const localUpdateUrl = new URL('update.php', window.location.href).href.replace(
    /^http:\/\/localhost/i,
    'http://127.0.0.1'
  );

  document.getElementById('checkUpdateBtn').addEventListener('click', async () => {
    try {
      const res = await triggerUpdateCheck(localUpdateUrl);
      if (res.updated) {
        showToast(`Updating to v${res.newVersion} — restarting agent...`);
        setTimeout(refreshAll, 2500);
      } else if (res.status === 'error') {
        showToast(`Update check failed: ${res.error}`);
      } else {
        showToast(`Agent status: ${res.status}`);
      }
      await refreshUpdateInfo();
    } catch (err) {
      showToast(`Check failed: ${err.message}`);
    }
  });

  document.getElementById('uploadReleaseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('releaseFile');
    const verInput = document.getElementById('releaseVersion');
    const notesInput = document.getElementById('releaseNotes');
    const btn = document.getElementById('uploadReleaseBtn');
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;

    btn.disabled = true;
    btn.textContent = 'Uploading...';
    try {
      const up = await uploadNewRelease(file, verInput.value.trim(), notesInput.value.trim());
      state.uploadedManifest = up.manifest;
      renderUpdatePanel();
      showToast(`Uploaded v${up.manifest.version}. Triggering agent update...`);

      const res = await triggerUpdateCheck(localUpdateUrl);
      if (res.updated) {
        showToast(`Agent updated to v${res.newVersion} & restarting...`);
        fileInput.value = '';
        verInput.value = '';
        notesInput.value = '';
        setTimeout(refreshAll, 2500);
      } else if (res.status === 'up-to-date') {
        showToast('Uploaded file matches currently running pc-hub.js');
      } else if (res.status === 'error') {
        showToast(`Uploaded, but agent update failed: ${res.error}`);
      }
      await refreshUpdateInfo();
    } catch (err) {
      showToast(`Upload failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Upload & Auto-Update';
    }
  });

  document.getElementById('app').addEventListener('click', async (e) => {
    const previewBtn = e.target.closest('[data-preview-pid]');
    if (previewBtn) {
      openPreviewModal(
        previewBtn.dataset.previewPid,
        previewBtn.dataset.previewTitle || 'App Preview',
        previewBtn.dataset.previewHwnd || ''
      );
      return;
    }

    const appActionBtn = e.target.closest('[data-app-action]');
    if (appActionBtn) {
      runAppAction(
        appActionBtn.dataset.appPid,
        appActionBtn.dataset.appAction,
        appActionBtn.dataset.appName || '',
        appActionBtn.dataset.appHwnd || ''
      );
      return;
    }

    const launchBtn = e.target.closest('[data-launch-id]');
    if (launchBtn) {
      const name = launchBtn.dataset.launchName || 'app';
      try {
        await launchApp(launchBtn.dataset.launchId);
        showToast(`Launching ${name}...`);
        setTimeout(refreshApps, 1500);
      } catch (err) {
        showToast(`Launch failed: ${err.message}`);
      }
      return;
    }

    const unpinTarget = e.target.closest('[data-unpin]');
    if (unpinTarget) {
      state.pins = state.pins.filter((p) => p !== unpinTarget.dataset.unpin);
      savePins(state.pins);
      renderPins();
      showToast('Folder unpinned');
      return;
    }

    const dirTarget = e.target.closest('[data-open-dir]');
    if (dirTarget) {
      loadDirectory(dirTarget.dataset.openDir);
      return;
    }

    const copyTarget = e.target.closest('[data-copy]');
    if (copyTarget) {
      const ok = await copyToClipboard(copyTarget.dataset.copy);
      showToast(ok ? `Copied: ${copyTarget.dataset.copy}` : 'Copy failed');
    }
  });
}

// Init
renderShell();
applyTheme(state.theme);
bindEvents();
setInterval(() => {
  if (!state.paused) refreshDevices();
}, 15000);
refreshDevices().then(() => {
  refreshAll();
  startPolling();
});
