const STORAGE_KEY = 'tabLogs';

/** Set to true to enable developer features (Log Now, Add Entry, edit/delete, etc.). */
export const DEBUG_MODE = false;

/**
 * Returns all stored log entries, sorted by timestamp ascending.
 * @returns {Promise<Array<{id: string, timestamp: number, count: number, source: string}>>}
 */
export async function getLogs() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  const logs = result[STORAGE_KEY] || [];
  // Reconstruct id from timestamp and source when stripped to save space.
  return logs.map(l => ({
    ...(l.id == null ? { id: l.timestamp } : {}),
    source: 'auto',
    ...l,
  }));
}

export async function saveLogs(logs) {
  // Strip id when it equals timestamp; strip source when it's 'auto'.
  const toStore = logs.map(l => {
    const out = { ...l };
    if (out.id === out.timestamp) delete out.id;
    if (out.source === 'auto') delete out.source;
    return out;
  });
  await chrome.storage.local.set({ [STORAGE_KEY]: toStore });
}

/**
 * Appends a new log entry and keeps the list sorted by timestamp.
 * Skips the entry if the chronologically previous log has the same count (dedup).
 * @param {number} timestamp - Unix ms
 * @param {number} count - Number of open tabs
 * @param {'auto'|'manual'|'demo'} source
 * @returns {Promise<object>} The created entry (or the existing duplicate)
 */
export async function addLog(timestamp, count, source = 'auto') {
  const logs = await getLogs();

  // Dedup: find the chronologically previous log and skip if same count.
  let prevLog = null;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].timestamp <= timestamp) { prevLog = logs[i]; break; }
  }
  if (prevLog && prevLog.count === count) return prevLog;

  const entry = { id: timestamp, timestamp, count, source };
  logs.push(entry);
  logs.sort((a, b) => a.timestamp - b.timestamp);
  await saveLogs(logs);
  return entry;
}

/**
 * Updates the timestamp and count of the entry with the given id.
 * @returns {Promise<boolean>} True if found and updated.
 */
export async function updateLog(id, timestamp, count) {
  const logs = await getLogs();
  const idx = logs.findIndex(l => String(l.id) === String(id));
  if (idx === -1) return false;
  logs[idx] = { ...logs[idx], timestamp, count };
  logs.sort((a, b) => a.timestamp - b.timestamp);
  await saveLogs(logs);
  return true;
}

/**
 * Deletes the entry with the given id.
 * @returns {Promise<boolean>} True if found and removed.
 */
export async function deleteLog(id) {
  const logs = await getLogs();
  const newLogs = logs.filter(l => String(l.id) !== String(id));
  if (newLogs.length === logs.length) return false;
  await saveLogs(newLogs);
  return true;
}

/** Removes all log entries. */
export async function clearLogs() {
  await saveLogs([]);
}

/**
 * Filters the given logs array to entries within [startMs, endMs].
 */
export function getLogsInRange(logs, startMs, endMs) {
  return logs.filter(l => l.timestamp >= startMs && l.timestamp <= endMs);
}

/**
 * Returns the mean tab count across the given logs, or 0 for an empty array.
 */
export function calcAverage(logs) {
  if (!logs.length) return 0;
  return logs.reduce((sum, l) => sum + l.count, 0) / logs.length;
}

/**
 * Aggregates logs older than 1 year into hour-long segments.
 * Each hour's average is computed from 60 minute-level values,
 * carrying forward the last known count when there is no data.
 */
export async function aggregateOldLogs() {
  const logs = await getLogs();
  const ONE_YEAR = 365.25 * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - ONE_YEAR;

  const oldLogs = [];
  const recentLogs = [];
  for (const l of logs) {
    (l.timestamp < cutoff ? oldLogs : recentLogs).push(l);
  }

  if (oldLogs.length === 0) return;

  // Check if already fully aggregated (all old entries are hourly aggregates).
  const nonAggregated = oldLogs.filter(l => l.source !== 'aggregated');
  if (nonAggregated.length === 0) return;

  // Group old logs by hour boundary.
  const hourMap = new Map();
  for (const log of oldLogs) {
    const h = Math.floor(log.timestamp / 3600000) * 3600000;
    if (!hourMap.has(h)) hourMap.set(h, []);
    hourMap.get(h).push(log);
  }

  const sortedHours = [...hourMap.keys()].sort((a, b) => a - b);
  const aggregated = [];
  let carry = 0;

  for (const hourStart of sortedHours) {
    const hourLogs = hourMap.get(hourStart);
    let sum = 0;
    let current = carry;
    let hIdx = 0;

    for (let min = 0; min < 60; min++) {
      const minuteTs = hourStart + min * 60000;
      while (hIdx < hourLogs.length && hourLogs[hIdx].timestamp <= minuteTs) {
        current = hourLogs[hIdx].count;
        hIdx++;
      }
      sum += current;
    }

    // Consume remaining logs (past minute 59) to update carry.
    while (hIdx < hourLogs.length) { current = hourLogs[hIdx].count; hIdx++; }
    carry = current;

    aggregated.push({
      id: hourStart,
      timestamp: hourStart,
      count: Math.round((sum / 60) * 10) / 10,
      source: 'aggregated',
    });
  }

  const combined = [...aggregated, ...recentLogs].sort((a, b) => a.timestamp - b.timestamp);
  await saveLogs(combined);
}

/**
 * Returns bytes used and the storage quota.
 * @returns {Promise<{bytesUsed: number, quota: number}>}
 */
export async function getStorageInfo() {
  return new Promise(resolve => {
    if (chrome.storage.local.getBytesInUse) {
      chrome.storage.local.getBytesInUse(null, bytes => {
        resolve({ bytesUsed: bytes, quota: chrome.storage.local.QUOTA_BYTES || 10485760 });
      });
    } else {
      resolve({ bytesUsed: 0, quota: 10485760 });
    }
  });
}
