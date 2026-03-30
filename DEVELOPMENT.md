# Tab Average — Development & Publishing Guide

## Overview

Tab Average is a Chrome extension (Manifest V3) that:

- **Logs** the number of open tabs once every minute using `chrome.alarms`
- **Persists** all entries to `chrome.storage.local`
- **Displays** a canvas line chart of tab counts across any user-selected time range, with an average overlay
- **Provides** a full-featured debug panel for inspecting and manipulating log data during development

---

## Project Structure

```
tab-average/
├── manifest.json        Chrome extension manifest (MV3)
├── background.js        Service worker — alarm setup and tab-count logging
├── storage.js           Shared CRUD helpers for chrome.storage.local
├── chart-renderer.js    Canvas line chart with average line and tooltips
├── popup.html           Popup UI markup
├── popup.js             Popup logic (status, chart, "Log Now")
├── popup.css            Popup styles
├── debug.html           Debug panel markup (opens as a full tab)
├── debug.js             Debug panel logic
├── debug.css            Debug panel styles
└── DEVELOPMENT.md       This file
```

No build step is required — the extension uses vanilla ES modules.

---

## Running Locally

### Prerequisites

- Google Chrome version 109 or later (full Manifest V3 + ES-module service worker support)

### Steps

1. Open Chrome and navigate to `chrome://extensions`
2. Enable **Developer mode** with the toggle in the top-right corner
3. Click **"Load unpacked"**
4. Select the `tab-average/` directory (the folder that contains `manifest.json`)
5. The extension icon appears in the toolbar. Pin it via the puzzle-piece menu if needed.

### Reloading after code changes

After editing any file, return to `chrome://extensions` and click the **refresh icon** (↺) on the Tab Average card. For background script changes, also click **"Service Worker"** → close DevTools → reload.

---

## Testing Guide

### 1 — Verify automatic logging

The alarm fires every 60 seconds. Rather than waiting:

1. Open the popup and click **"Log Now"** to record an entry immediately.
2. Open a few extra tabs, then click **"Log Now"** again to create varied data.
3. The popup updates the "Last logged" value and the recent-logs list after each click.

To watch the background alarm fire in real time:

1. Go to `chrome://extensions` → Tab Average → click **"Service Worker"**
2. The DevTools console opens for the service worker.
3. Every minute you'll see: `[TabAverage] Logged N tab(s). Entry id: …`

### 2 — Test the chart

1. Click **Log Now** several times (optionally open/close tabs between clicks).
2. In the popup, set the **From / To** date range to cover your entries.
3. Click **Show** — a blue line chart renders with an orange dashed average line.
4. Hover over dots to see per-point tooltips (timestamp + tab count).
5. Try a range where there is no data to confirm the "No data in selected range" fallback.

Axis labels adapt automatically:
- Range < 24 h → `HH:MM`
- Range < 7 days → `Day HHh`
- Range ≥ 7 days → `M/D`

### 3 — Use the Debug Panel

Open it via the **⚙** gear icon in the popup, or via  
`chrome://extensions` → Tab Average → **"Details"** → **"Extension options"**.

#### Generate test data fast

Click **"Seed Demo Data"** to insert ~1441 entries (one per minute for 24 hours) with a realistic day/night tab pattern. Then use the popup chart to inspect them.

#### Add a manual entry

1. Click **"+ Add Entry"**
2. Set any date/time and tab count
3. Click **"Add"** — the entry appears in the table tagged `manual`

#### Edit an entry

Click **"Edit"** on any row, change the datetime or count inline, then click **"Save"**.  
Entries are re-sorted by timestamp after saving.

#### Delete an entry

Click **"Delete"** on any row and confirm the prompt.

#### Filter the table

Type in the **"Filter…"** box to search by date string, count, or source (`auto`, `manual`, `demo`).

#### View raw storage

Click **"Show"** in the **Raw Storage** section to see the full JSON array stored in `chrome.storage.local`.

#### Export

Click **"Export JSON"** to download all logs as a dated `.json` file.

#### Clear everything

Click **"Clear All"** and confirm to wipe all stored data.

---

## Debug Mode Feature Reference

| Feature | What it does |
|---|---|
| Seed Demo Data | Inserts ~1441 realistic entries over the last 24 h |
| Add Entry | Creates a log with a custom timestamp and tab count (`manual` source) |
| Edit Entry | Inline-edits any log's datetime or count |
| Delete Entry | Removes a single entry |
| Filter | Searches the table by date, count, or source |
| Raw Storage | Displays the full serialised JSON from `chrome.storage.local` |
| Export JSON | Downloads all logs as a `.json` file |
| Clear All | Deletes every stored entry |
| Stats bar | Shows entry count, storage usage, date range, and all-time average |

---

## Permissions Justification

| Permission | Reason |
|---|---|
| `tabs` | Needed to call `chrome.tabs.query({})` and count all open tabs |
| `storage` | Needed to persist log entries in `chrome.storage.local` |
| `alarms` | Needed to schedule the 1-minute recurring logging alarm in the service worker |

---

## Publishing to the Chrome Web Store

### Step 1 — Create a developer account

1. Visit the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
2. Sign in with a Google account
3. Pay the one-time **$5 USD** developer registration fee

### Step 2 — Prepare icons

The extension works without custom icons, but the store requires at least a 128 × 128 PNG.  
Create three icon files and add them to `manifest.json`:

```json
"icons": {
  "16":  "icons/icon16.png",
  "48":  "icons/icon48.png",
  "128": "icons/icon128.png"
},
"action": {
  "default_icon": { "16": "icons/icon16.png", "48": "icons/icon48.png" },
  "default_popup": "popup.html"
}
```

### Step 3 — Package the extension

Create a ZIP of the extension files (**not** a wrapper folder — `manifest.json` must be at the archive root):

```bash
cd tab-average
zip -r ../tab-average.zip . \
  --exclude "*.DS_Store" \
  --exclude "DEVELOPMENT.md" \
  --exclude ".git/*"
```

Verify the archive layout with `unzip -l ../tab-average.zip | head` — you should see `manifest.json` at the top level.

### Step 4 — Submit for review

1. In the Developer Dashboard click **"New Item"**
2. Upload `tab-average.zip`
3. Complete the store listing:
   - **Name**: Tab Average
   - **Short description** (≤ 132 chars): e.g. *Tracks your open tab count every minute and charts your average across any time range.*
   - **Category**: Productivity
   - **Screenshots**: at least one 1280 × 800 or 640 × 400 PNG (popup and/or debug panel)
4. Set **Visibility** (Public / Unlisted / Private)
5. Click **"Submit for review"**

New extensions typically take **1–3 business days** to review.

### Step 5 — Publish updates

1. Increment `"version"` in `manifest.json` (e.g. `1.0.0` → `1.0.1`)
2. Rebuild the ZIP
3. In the Dashboard → open your extension → **"Package"** tab → **"Upload new package"**
4. Submit for review

---

## Known Limitations

| Limitation | Details |
|---|---|
| Minimum alarm interval | `chrome.alarms` enforces a 1-minute minimum; sub-minute logging requires a different mechanism (e.g. a persistent offscreen document) |
| Service worker lifecycle | Chrome suspends the service worker between alarms. Logs are recorded when the alarm fires; the alarm survives suspension |
| Storage quota | `chrome.storage.local` has a default cap of 10 MB. At ~80 bytes per entry and one entry per minute, that supports roughly **130 000 entries** (~90 days of continuous logging) |
| Tab count scope | `chrome.tabs.query({})` returns tabs across all windows; there is no built-in per-window breakdown |
