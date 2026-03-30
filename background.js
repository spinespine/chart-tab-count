import { addLog, aggregateOldLogs } from './storage.js';

const LOG_INTERVAL_MS = 10_000;

function startTimer() {
  setInterval(() => logTabCount('auto'), LOG_INTERVAL_MS);
}

// Start timer and run housekeeping on install.
chrome.runtime.onInstalled.addListener(async () => {
  startTimer();
  console.log('[TabAverage] Installed. Logging every', LOG_INTERVAL_MS / 1000, 'second(s).');
  await aggregateOldLogs();
});

// Restart the timer when Chrome wakes the service worker on startup.
chrome.runtime.onStartup.addListener(async () => {
  startTimer();
  await aggregateOldLogs();
});

async function logTabCount(source) {
  const tabs = await chrome.tabs.query({});
  const count = tabs.length;
  const entry = await addLog(Date.now(), count, source);
  console.log('[TabAverage] Logged', count, 'tab(s). Entry id:', entry.id);
  return entry;
}

// Messages from the popup or debug page.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'LOG_NOW') {
    logTabCount('manual')
      .then(entry => sendResponse({ success: true, entry }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true; // keep channel open for async response
  }

  if (message.type === 'GET_TAB_COUNT') {
    chrome.tabs.query({})
      .then(tabs => sendResponse({ count: tabs.length }))
      .catch(() => sendResponse({ count: 0 }));
    return true;
  }
});
