import {
  getLogs, saveLogs, addLog, updateLog, deleteLog, clearLogs,
  calcAverage, getStorageInfo, getLogsInRange, DEBUG_MODE,
} from './storage.js';
import { renderChart } from './chart-renderer.js';

// ── State ─────────────────────────────────────────────────────────────────────

let allLogs = [];
let editingId = null;

// ── Chart ─────────────────────────────────────────────────────────────────────

let debugHitTargets = [];
let debugTooltip = null;

function setupDebugChart() {
  const wrapper = document.getElementById('debug-chart-wrapper');
  debugTooltip = document.createElement('div');
  debugTooltip.className = 'chart-tooltip';
  wrapper.appendChild(debugTooltip);

  const canvas = document.getElementById('debug-chart');
  canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.clientWidth / rect.width);
    const my = (e.clientY - rect.top) * (canvas.clientHeight / rect.height);

    let nearest = null;
    let nearestDist = Infinity;
    debugHitTargets.forEach(t => {
      const dist = Math.hypot(t.cx - mx, t.cy - my);
      if (dist < nearestDist) { nearestDist = dist; nearest = t; }
    });

    if (nearest && nearestDist < 22) {
      const d = new Date(nearest.data.timestamp);
      const label = d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      debugTooltip.innerHTML = `<strong>${nearest.data.count} tabs</strong><br>${label}`;

      let tx = nearest.cx + 12;
      let ty = nearest.cy - 34;
      if (tx + 140 > canvas.clientWidth) tx = nearest.cx - 148;
      if (ty < 0) ty = nearest.cy + 10;
      debugTooltip.style.left = `${tx}px`;
      debugTooltip.style.top = `${ty}px`;
      debugTooltip.style.opacity = '1';
    } else {
      debugTooltip.style.opacity = '0';
    }
  });
  canvas.addEventListener('mouseleave', () => { debugTooltip.style.opacity = '0'; });
}

function showDebugChart() {
  const startVal = document.getElementById('chart-start').value;
  const endVal = document.getElementById('chart-end').value;

  let logs = allLogs;
  if (startVal && endVal) {
    const startMs = new Date(startVal).getTime();
    const endMs = new Date(endVal).getTime();
    if (startMs < endMs) logs = getLogsInRange(allLogs, startMs, endMs);
  }

  debugHitTargets = renderChart(document.getElementById('debug-chart'), logs);

  const statsEl = document.getElementById('debug-chart-stats');
  if (logs.length > 0) {
    const avg = calcAverage(logs);
    const min = Math.min(...logs.map(l => l.count));
    const max = Math.max(...logs.map(l => l.count));
    statsEl.textContent =
      `avg ${avg.toFixed(1)} · min ${min} · max ${max} · ${logs.length} data point${logs.length !== 1 ? 's' : ''}`;
  } else {
    statsEl.textContent = 'No data in this range.';
  }
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

async function init() {
  setupDebugChart();

  if (!DEBUG_MODE) {
    document.querySelector('.badge-debug').style.display = 'none';
    document.getElementById('add-entry-section').style.display = 'none';
    // Trim table headers to just Date/Time + Tabs
    document.querySelector('#logs-table thead tr').innerHTML =
      '<th>Date / Time</th><th>Tabs</th>';
  }

  await refreshAll();
  bindEvents();
}

async function refreshAll() {
  allLogs = await getLogs();
  renderStats();
  renderTable(allLogs);
  showDebugChart();
  refreshRaw();
}

// ── Stats bar ─────────────────────────────────────────────────────────────────

async function renderStats() {
  document.getElementById('stat-count').textContent = allLogs.length;
  document.getElementById('stat-avg').textContent =
    allLogs.length ? calcAverage(allLogs).toFixed(1) + ' tabs' : '—';

  if (allLogs.length) {
    const fmt = { dateStyle: 'short', timeStyle: 'short' };
    document.getElementById('stat-first').textContent =
      new Date(allLogs[0].timestamp).toLocaleString([], fmt);
    document.getElementById('stat-last').textContent =
      new Date(allLogs[allLogs.length - 1].timestamp).toLocaleString([], fmt);
  } else {
    document.getElementById('stat-first').textContent = '—';
    document.getElementById('stat-last').textContent = '—';
  }

  const info = await getStorageInfo();
  const kb = (info.bytesUsed / 1024).toFixed(1);
  const totalKb = Math.round(info.quota / 1024);
  document.getElementById('stat-storage').textContent = `${kb} KB / ${totalKb} KB`;
}

// ── Log table ─────────────────────────────────────────────────────────────────

function renderTable(logs) {
  const tbody = document.getElementById('logs-tbody');
  tbody.innerHTML = '';
  const colCount = DEBUG_MODE ? 5 : 2;

  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">No log entries found.</td></tr>`;
    return;
  }

  // Newest first.
  [...logs].reverse().forEach(log => {
    const tr = document.createElement('tr');
    tr.dataset.id = log.id;
    if (String(editingId) === String(log.id)) {
      tr.innerHTML = buildEditRow(log);
      tr.classList.add('editing');
    } else {
      tr.innerHTML = buildViewRow(log);
    }
    tbody.appendChild(tr);
  });

  bindTableEvents();
}

function sourceBadge(source) {
  if (source === 'manual') return '<span class="badge-manual">manual</span>';
  if (source === 'demo')   return '<span class="badge-demo">demo</span>';
  return '<span class="badge-auto">auto</span>';
}

function buildViewRow(log) {
  const dateStr = new Date(log.timestamp).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  if (!DEBUG_MODE) {
    return `<td>${dateStr}</td><td class="col-count">${log.count}</td>`;
  }
  const idStr = String(log.id);
  const shortId = idStr.length > 12 ? `${idStr.slice(0, 12)}…` : idStr;
  return `
    <td>${dateStr}</td>
    <td class="col-count">${log.count}</td>
    <td>${sourceBadge(log.source)}</td>
    <td class="col-id"><code title="${idStr}">${shortId}</code></td>
    <td class="col-actions">
      <button class="btn btn-sm btn-ghost edit-btn" data-id="${log.id}">Edit</button>
      <button class="btn btn-sm btn-danger-ghost delete-btn" data-id="${log.id}">Delete</button>
    </td>`;
}

function buildEditRow(log) {
  const localDT = toLocalDTString(new Date(log.timestamp));
  return `
    <td><input type="datetime-local" class="edit-ts" value="${localDT}"></td>
    <td><input type="number" class="edit-count" value="${log.count}" min="0" max="9999"></td>
    <td>—</td>
    <td>—</td>
    <td class="col-actions">
      <button class="btn btn-sm btn-primary save-edit-btn" data-id="${log.id}">Save</button>
      <button class="btn btn-sm btn-ghost cancel-edit-btn">Cancel</button>
    </td>`;
}

function bindTableEvents() {
  document.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      editingId = btn.dataset.id;
      renderTable(allLogs);
    });
  });

  document.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this log entry?')) return;
      await deleteLog(btn.dataset.id);
      editingId = null;
      await refreshAll();
    });
  });

  document.querySelectorAll('.save-edit-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const tr = btn.closest('tr');
      const tsVal = tr.querySelector('.edit-ts').value;
      const countVal = parseInt(tr.querySelector('.edit-count').value, 10);
      if (!tsVal || isNaN(countVal) || countVal < 0) {
        alert('Please enter a valid date/time and a non-negative tab count.');
        return;
      }
      await updateLog(btn.dataset.id, new Date(tsVal).getTime(), countVal);
      editingId = null;
      await refreshAll();
    });
  });

  document.querySelectorAll('.cancel-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      editingId = null;
      renderTable(allLogs);
    });
  });
}

// ── Add-entry form ────────────────────────────────────────────────────────────

function bindAddForm() {
  const form = document.getElementById('add-form');

  document.getElementById('toggle-add-form').addEventListener('click', () => {
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden') && !document.getElementById('add-timestamp').value) {
      document.getElementById('add-timestamp').value = toLocalDTString(new Date());
    }
  });

  document.getElementById('cancel-add').addEventListener('click', () => {
    form.classList.add('hidden');
  });

  document.getElementById('add-entry-btn').addEventListener('click', async () => {
    const tsVal = document.getElementById('add-timestamp').value;
    const countVal = parseInt(document.getElementById('add-count').value, 10);
    if (!tsVal || isNaN(countVal) || countVal < 0) {
      alert('Please enter a valid date/time and a non-negative tab count.');
      return;
    }
    await addLog(new Date(tsVal).getTime(), countVal, 'manual');
    document.getElementById('add-count').value = '';
    await refreshAll();
  });
}

// ── Search / filter ───────────────────────────────────────────────────────────

function bindSearch() {
  document.getElementById('search-logs').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    const countEl = document.getElementById('filtered-count');

    if (!q) {
      renderTable(allLogs);
      countEl.textContent = '';
      return;
    }

    const filtered = allLogs.filter(log => {
      const dateStr = new Date(log.timestamp).toLocaleString().toLowerCase();
      return dateStr.includes(q) || String(log.count).includes(q) || log.source.includes(q);
    });

    renderTable(filtered);
    countEl.textContent = `${filtered.length} / ${allLogs.length}`;
  });
}

// ── Raw storage ───────────────────────────────────────────────────────────────

async function refreshRaw() {
  const panel = document.getElementById('raw-storage');
  if (panel.classList.contains('hidden')) return;
  const logs = await getLogs();
  document.getElementById('raw-json').textContent = JSON.stringify(logs, null, 2);
}

function bindRawToggle() {
  document.getElementById('toggle-raw').addEventListener('click', async () => {
    const panel = document.getElementById('raw-storage');
    panel.classList.toggle('hidden');
    document.getElementById('toggle-raw').textContent =
      panel.classList.contains('hidden') ? 'Show' : 'Hide';
    if (!panel.classList.contains('hidden')) await refreshRaw();
  });
}

// ── Import JSON ───────────────────────────────────────────────────────────────

function bindImport() {
  const fileInput = document.getElementById('import-file-input');

  document.getElementById('import-json').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async e => {
      let parsed;
      try {
        parsed = JSON.parse(e.target.result);
      } catch {
        alert('Invalid JSON file.');
        return;
      }
      if (!Array.isArray(parsed)) {
        alert('Import failed: expected an array of log entries.');
        return;
      }
      if (!confirm(`This will overwrite all ${allLogs.length} existing log entries with ${parsed.length} imported entries. Continue?`)) return;
      await saveLogs(parsed);
      editingId = null;
      await refreshAll();
    };
    reader.readAsText(file);
  });
}

// ── Export JSON ───────────────────────────────────────────────────────────────

async function exportLogs() {
  // Read raw stored data so entries with id === timestamp remain stripped.
  const result = await chrome.storage.local.get('tabLogs');
  const json = JSON.stringify(result['tabLogs'] || [], null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tab-average-logs-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Bind global actions ───────────────────────────────────────────────────────

function bindEvents() {
  if (DEBUG_MODE) bindAddForm();
  bindSearch();
  bindRawToggle();
  bindImport();

  document.getElementById('show-chart').addEventListener('click', showDebugChart);

  document.getElementById('refresh-chart').addEventListener('click', async () => {
    const btn = document.getElementById('refresh-chart');
    btn.classList.add('spinning');
    btn.addEventListener('animationend', () => btn.classList.remove('spinning'), { once: true });
    await refreshAll();
  });
  document.getElementById('export-json').addEventListener('click', exportLogs);

  document.getElementById('clear-all').addEventListener('click', async () => {
    if (!confirm('Delete ALL log entries? This cannot be undone.')) return;
    await clearLogs();
    editingId = null;
    await refreshAll();
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function toLocalDTString(date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
}

// ── Start ─────────────────────────────────────────────────────────────────────

init();
