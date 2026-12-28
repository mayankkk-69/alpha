const CFG = (typeof window !== 'undefined' && window.PC_HUB_CONFIG) || {};
const API_PROXY = CFG.apiProxy || 'api.php';
let activeDeviceKey = '';

export function setActiveDevice(deviceKey) {
  activeDeviceKey = deviceKey ? String(deviceKey) : '';
}

export function getActiveDevice() {
  return activeDeviceKey;
}

export async function getDevices() {
  const res = await fetch('devices.php', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 401) {
    window.location.reload();
    throw new Error('Session expired');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.devices || [];
}

async function fetchJson(route, { method = 'GET', params = null, body = null, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const qs = new URLSearchParams({ route });
  if (activeDeviceKey) qs.set('device', activeDeviceKey);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
  }

  const headers = { Accept: 'application/json' };
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    if (CFG.csrfToken) headers['X-CSRF-Token'] = CFG.csrfToken;
  }

  try {
    const res = await fetch(`${API_PROXY}?${qs.toString()}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
      signal: controller.signal,
    });

    if (res.status === 401) {
      window.location.reload();
      throw new Error('Session expired');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function getSystem() {
  return fetchJson('system', { timeoutMs: 4000 });
}

export function getDisks() {
  return fetchJson('disks', { timeoutMs: 8000 });
}

export function getApps() {
  return fetchJson('apps', { timeoutMs: 8000 });
}

export function getInstalledApps(refresh = false) {
  return fetchJson('installed-apps', { params: refresh ? { refresh: '1' } : null, timeoutMs: 10000 });
}

export function controlApp(pid, action, hwnd = '') {
  const body = { pid, action };
  if (hwnd) body.hwnd = String(hwnd);
  return fetchJson('app-action', { method: 'POST', body, timeoutMs: 8000 });
}

export function launchApp(appId) {
  return fetchJson('launch-app', { method: 'POST', body: { appId }, timeoutMs: 8000 });
}

export function getPreviewUrl(pid = 'screen', hwnd = '') {
  const qs = new URLSearchParams({ route: 'preview', pid: String(pid || 'screen'), t: String(Date.now()) });
  if (hwnd) qs.set('hwnd', String(hwnd));
  if (activeDeviceKey) qs.set('device', activeDeviceKey);
  return `${API_PROXY}?${qs.toString()}`;
}

export function getProcesses() {
  return fetchJson('processes', { timeoutMs: 8000 });
}

export function getPorts() {
  return fetchJson('ports', { timeoutMs: 8000 });
}

export function getHardware() {
  return fetchJson('hardware', { timeoutMs: 8000 });
}

export function getFiles(dirPath = '') {
  return fetchJson('files', { params: dirPath ? { path: dirPath } : null, timeoutMs: 8000 });
}

export function openOnHost(targetPath, app) {
  return fetchJson('open', { method: 'POST', body: { path: targetPath, app }, timeoutMs: 5000 });
}

export function getUpdateStatus() {
  return fetchJson('update-status', { timeoutMs: 5000 });
}

export function triggerUpdateCheck(updateUrl = '') {
  return fetchJson('check-update', {
    method: 'POST',
    body: updateUrl ? { updateUrl } : {},
    timeoutMs: 15000,
  });
}

export async function getUploadedManifest() {
  const res = await fetch('update.php?action=manifest', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function uploadNewRelease(file, version = '', notes = '') {
  const form = new FormData();
  form.append('file', file);
  if (version) form.append('version', version);
  if (notes) form.append('notes', notes);
  if (CFG.csrfToken) form.append('csrf_token', CFG.csrfToken);

  const res = await fetch('update.php', {
    method: 'POST',
    credentials: 'same-origin',
    headers: CFG.csrfToken ? { 'X-CSRF-Token': CFG.csrfToken } : {},
    body: form,
  });
  if (res.status === 401) {
    window.location.reload();
    throw new Error('Session expired');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data;
}
