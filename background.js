// Anonymous usage statistics (telemetry.js). Chrome, Edge and Safari run this file as a service worker; the Firefox
// build lists telemetry.js before it in background.scripts, where importScripts does not exist.
// Statistics must never cost the rest of this file: a telemetry.js left out of the Xcode projects stopped it all in Safari.
if (typeof importScripts === 'function') {
  try { importScripts('telemetry.js'); } catch (e) { console.warn('[endstep-tracker] no usage statistics', e); }
  // sync { 2.0: left out of the store packages by release.sh until then
  try { importScripts('shared.js', 'sync.js'); } catch (e) { console.warn('[endstep-tracker] no sync', e); }
  // } sync
}

// The toolbar icon opens popup.html. The popup and the in-page panel ask for the dashboard here: bring back its tab
// when one is open, otherwise open it.
async function openDashboard() {
  const url = chrome.runtime.getURL('dashboard.html');
  // Safari has no runtime.getContexts: search the tabs instead (a URL it keeps hidden only means a second tab).
  const tabs = chrome.runtime.getContexts
    ? (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).map((c) => ({ id: c.tabId, windowId: c.windowId, url: c.documentUrl }))
    : await chrome.tabs.query({});
  const open = tabs.find((t) => (t.url || '').startsWith(url));
  if (!open) return chrome.tabs.create({ url });
  await chrome.tabs.update(open.id, { active: true });
  // Firefox for Android has no windows API (one window); Safari on iPhone may lack it too.
  if (chrome.windows) await chrome.windows.update(open.windowId, { focused: true });
}

// Apple's packager says Safari ignores "world" in manifest content_scripts: release.sh leaves hook.js out of the
// Safari manifest and it is registered here instead, in the same page world at the same document_start.
if (!chrome.runtime.getManifest().content_scripts.some((c) => c.js.includes('hook.js'))) {
  chrome.scripting.getRegisteredContentScripts({ ids: ['hook'] }).then((r) => r.length || chrome.scripting.registerContentScripts([
    { id: 'hook', matches: ['https://endstep.cc/*'], js: ['hook.js'], runAt: 'document_start', world: 'MAIN' },
  ]));
}

// Reloading or updating the extension kills its content scripts in open Endstep tabs (Chrome only injects them on
// page load). Put them back: hook.js keeps running in the page and replays what the tab missed to the new content.js.
async function attachOpenTabs() {
  for (const tab of await chrome.tabs.query({ url: 'https://endstep.cc/*' })) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', files: ['hook.js'] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['tracker.js', 'meta.js', 'shared.js', 'content.js', 'overlay.js'] });
    } catch (e) {
      console.warn('[endstep-tracker] could not re-attach to tab', tab.id, e);
    }
  }
}
// Only when the extension is installed or updated, and not on Firefox, which puts the manifest's content scripts in the
// open tabs itself: a second copy would record every match twice (and a browser update reloads the tabs anyway).
const FIREFOX = typeof importScripts !== 'function'; // its build runs this file as a background script (see the top)
chrome.runtime.onInstalled.addListener(({ reason }) => { if (!FIREFOX && (reason === 'install' || reason === 'update')) attachOpenTabs(); });
// Nothing is new to a new user: the dashboard's "What's new" waits for the next release (X.Y).
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.storage.local.set({ newsSeen: chrome.runtime.getManifest().version.split('.').slice(0, 2).join('.') });
});
// Access to endstep.cc given back (it was set to "on click"): attach to the open tabs too.
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener((p) => { if ((p.origins || []).some((o) => o.includes('endstep.cc'))) attachOpenTabs(); });
}

// "REC" badge on the Endstep tab while a match is being tracked.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.openDashboard) { openDashboard(); return; }
  if (!sender.tab || !msg || !('live' in msg)) return;
  chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: '#b3261e' });
  chrome.action.setBadgeText({ tabId: sender.tab.id, text: msg.live ? 'REC' : '' });
});

// sync { The optional sync (sync.js), run here only, for the whole browser. Signed out, it sends nothing.
// When: a few seconds after a match, a note or a deck changes (a match in play waits for its end); when the dashboard,
// the popup or a new match asks; and at most every 15 minutes while the browser is in use (this worker wakes up).
if (self.EndstepSync && self.EndstepShared) {
  const S = self.EndstepShared;
  const Sync = self.EndstepSync.create({ storage: chrome.storage.local, fetch: (...a) => fetch(...a), S,
    allowed: FIREFOX ? () => browser.permissions.contains({ data_collection: self.EndstepSync.FIREFOX_DATA }).catch(() => false) : undefined });
  const WAKE_MS = 15 * 60e3;
  let later = null;
  let checked = 0;
  const wake = () => {
    if (Date.now() - checked < 60e3) return;
    checked = Date.now();
    Sync.run({ within: WAKE_MS });
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const synced = Object.keys(changes).filter((k) => self.EndstepSync.SYNCED.test(k));
    if (synced.length) Sync.changed(synced).catch(() => {});
    if (!self.EndstepSync.due(changes, S)) { wake(); return; }
    clearTimeout(later);
    later = setTimeout(() => Sync.run(), 5e3);
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || !msg.sync) return;
    // now: the dashboard's button; soon: a page opening or a match starting, skipped after a sync in the last 2 minutes.
    Sync.run({ within: msg.sync === 'soon' ? 2 * 60e3 : 0 }).then(reply, (e) => reply({ error: String(e) }));
    return true;
  });
  wake();
}
// } sync
