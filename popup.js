import { getLogs, getLogsInRange, calcAverage, DEBUG_MODE } from './storage.js';
import { renderChart } from './chart-renderer.js';

// ── Tooltip ───────────────────────────────────────────────────────────────────

const tooltip = document.createElement('div');
tooltip.id = 'chart-tooltip';

/** CSS hit-targets returned by the last renderChart call. */
let hitTargets = [];

function setupTooltip() {
  document.getElementById('chart-wrapper').appendChild(tooltip);
  const canvas = document.getElementById('chart');

  canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.clientWidth / rect.width);
    const my = (e.clientY - rect.top) * (canvas.clientHeight / rect.height);

    let nearest = null;
    let nearestDist = Infinity;
    hitTargets.forEach(t => {
      const dist = Math.hypot(t.cx - mx, t.cy - my);
      if (dist < nearestDist) { nearestDist = dist; nearest = t; }
    });

    if (nearest && nearestDist < 22) {
      const d = new Date(nearest.data.timestamp);
      const label = d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      tooltip.innerHTML = `<strong>${nearest.data.count} tabs</strong><br>${label}`;

      // Clamp tooltip within the wrapper.
      let tx = nearest.cx + 12;
      let ty = nearest.cy - 34;
      if (tx + 140 > canvas.clientWidth) tx = nearest.cx - 148;
      if (ty < 0) ty = nearest.cy + 10;
      tooltip.style.left = `${tx}px`;
      tooltip.style.top = `${ty}px`;
      tooltip.style.opacity = '1';
    } else {
      tooltip.style.opacity = '0';
    }
  });

  canvas.addEventListener('mouseleave', () => { tooltip.style.opacity = '0'; });
}

// ── Chart ─────────────────────────────────────────────────────────────────────

async function showChart() {
  const startVal = document.getElementById('start-time').value;
  const endVal = document.getElementById('end-time').value;
  if (!startVal || !endVal) return;

  const startMs = new Date(startVal).getTime();
  const endMs = new Date(endVal).getTime();
  if (startMs >= endMs) {
    document.getElementById('chart-stats').textContent = 'Start time must be before end time.';
    return;
  }

  const logs = await getLogs();
  const filtered = getLogsInRange(logs, startMs, endMs);

  hitTargets = renderChart(document.getElementById('chart'), filtered);

  const statsEl = document.getElementById('chart-stats');
  if (filtered.length > 0) {
    const avg = calcAverage(filtered);
    const min = Math.min(...filtered.map(l => l.count));
    const max = Math.max(...filtered.map(l => l.count));
    statsEl.textContent =
      `avg ${avg.toFixed(1)} · min ${min} · max ${max} · ${filtered.length} data point${filtered.length !== 1 ? 's' : ''}`;
  } else {
    statsEl.textContent = 'No data in this range.';
  }
}

// ── Status & recent logs ──────────────────────────────────────────────────────

async function refreshStatus() {
  // Live tab count (service worker may be sleeping; fail gracefully).
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_TAB_COUNT' });
    if (res) document.getElementById('current-count').textContent = res.count;
  } catch {
    // Ignore — service worker waking up.
  }

  const logs = await getLogs();

  // Recent logs — newest first, up to 5 entries.
  const recent = logs.slice(-5).reverse();
  const ul = document.getElementById('recent-logs');
  ul.innerHTML = '';

  if (recent.length === 0) {
    ul.innerHTML = '<li class="empty">No logs yet.</li>';
    return;
  }

  recent.forEach(log => {
    const li = document.createElement('li');
    if (log.source !== 'auto') li.classList.add('manual');
    const d = new Date(log.timestamp);
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    li.innerHTML =
      `<span class="log-time">${date}, ${time}</span><span class="log-count">${log.count} tabs</span>`;
    ul.appendChild(li);
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Converts a Date to the value format required by <input type="datetime-local">. */
function toLocalDTString(date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  // Default range: last 24 hours.
  const now = new Date();
  document.getElementById('start-time').value = toLocalDTString(new Date(now.getTime() - 86400000));
  document.getElementById('end-time').value = toLocalDTString(new Date(now.getTime() + 60000));

  setupTooltip();
  await refreshStatus();
  await showChart();

  document.getElementById('log-now').style.display = DEBUG_MODE ? '' : 'none';

  document.getElementById('show-chart').addEventListener('click', showChart);

  document.getElementById('refresh-chart').addEventListener('click', async () => {
    const btn = document.getElementById('refresh-chart');
    btn.classList.add('spinning');
    btn.addEventListener('animationend', () => btn.classList.remove('spinning'), { once: true });
    const now = new Date();
    document.getElementById('end-time').value = toLocalDTString(new Date(now.getTime() + 60000));
    await refreshStatus();
    await showChart();
  });

  document.getElementById('log-now').addEventListener('click', async () => {
    const btn = document.getElementById('log-now');
    btn.disabled = true;
    btn.textContent = '…';
    try {
      await chrome.runtime.sendMessage({ type: 'LOG_NOW' });
      await refreshStatus();
      await showChart();
    } finally {
      btn.textContent = 'Log Now';
      btn.disabled = false;
    }
  });

  document.getElementById('open-debug').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('debug.html') });
  });

  // Refresh status every 30 s so "last logged" stays current.
  setInterval(refreshStatus, 30000);
});
