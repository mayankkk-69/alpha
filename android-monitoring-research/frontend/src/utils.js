export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes))) return '—';
  const num = Number(bytes);
  if (num <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(num) / Math.log(1024)));
  const val = num / Math.pow(1024, i);
  return `${val.toFixed(i === 0 ? 0 : val >= 100 ? 0 : 1)} ${units[i]}`;
}

export function formatUptime(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0 || d > 0) parts.push(`${h}h`);
  parts.push(`${m}m`);
  if (d === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

export function formatDate(ms) {
  if (!ms) return '—';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(ms) {
  if (!ms) return '—';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ms));
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function severityClass(percent) {
  const p = Number(percent) || 0;
  if (p >= 90) return 'sev-crit';
  if (p >= 75) return 'sev-warn';
  return 'sev-ok';
}

export function renderSparkline(values, { color = 'var(--accent)', id = 'spark' } = {}) {
  const width = 220;
  const height = 44;
  const pad = 3;
  const pts = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const step = (width - pad * 2) / Math.max(1, pts.length - 1);

  const coords = pts.map((v, i) => {
    const clamped = Math.max(0, Math.min(100, Number(v) || 0));
    const x = pad + i * step;
    const y = height - pad - (clamped / 100) * (height - pad * 2);
    return [x, y];
  });

  const linePath = coords
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${height} L${coords[0][0].toFixed(1)},${height} Z`;
  const [lastX, lastY] = coords[coords.length - 1];

  return `
    <svg class="sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="${escapeHtml(id)}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.35" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#${escapeHtml(id)})" />
      <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="2.8" fill="${color}" />
    </svg>
  `;
}

export function splitBreadcrumbs(dirPath) {
  if (!dirPath) return [];
  const isWindows = /^[a-zA-Z]:/.test(dirPath) || dirPath.includes('\\');
  const sep = isWindows ? '\\' : '/';
  const rawParts = dirPath.split(/[\\/]+/).filter(Boolean);
  const crumbs = [];

  if (isWindows) {
    let acc = '';
    for (let i = 0; i < rawParts.length; i++) {
      const part = rawParts[i];
      if (i === 0 && /^[a-zA-Z]:$/.test(part)) {
        acc = `${part}\\`;
        crumbs.push({ label: `${part}\\`, path: acc });
      } else {
        acc = acc.endsWith('\\') ? `${acc}${part}` : `${acc}\\${part}`;
        crumbs.push({ label: part, path: acc });
      }
    }
  } else {
    crumbs.push({ label: '/', path: '/' });
    let acc = '';
    for (const part of rawParts) {
      acc += `/${part}`;
      crumbs.push({ label: part, path: acc });
    }
  }
  return crumbs;
}

export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
