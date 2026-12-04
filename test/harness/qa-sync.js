// QA of the sync (2.0) in the real extension: two Chrome profiles, the sync server running here (server/app.mjs, in
// memory, the codes caught instead of mailed), every other host blocked. The first profile holds the demo matches, the
// second none: both sign in from the dashboard's window and end up with the same matches; a match deleted on one goes
// from the other; a device signed out from the other finds itself signed out. Run from this folder: node qa-sync.js [shots dir]
// With --firefox, the same in two Firefox profiles (FIREFOX, the executable; /Applications/Firefox.app by default), the
// extension built by ../../release.sh firefox, every other host sent to a dead proxy.
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { puppeteer, CHROME } = require('./browser.js');
const EXT = path.resolve(__dirname, '../..');
const FX = process.argv.includes('--firefox');
const SHOTS = process.argv.slice(2).find((a) => !a.startsWith('--')) || null;
const FIREFOX = process.env.FIREFOX || '/Applications/Firefox.app/Contents/MacOS/firefox';
const BROWSER = FX ? 'Firefox' : 'Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const warn = process.emitWarning; // node:sqlite is still flagged experimental
process.emitWarning = (w, ...rest) => (/SQLite/.test(String(w)) ? undefined : warn.call(process, w, ...rest));

(async () => {
  const { createApp } = await import('../../server/app.mjs');
  const codes = {};
  const app = createApp({ sendCode: async (email, code) => { codes[email] = code; } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const server = `http://127.0.0.1:${app.address().port}`;
  const demo = JSON.parse(fs.readFileSync(path.join(__dirname, 'demo-data.js'), 'utf8').replace(/^window\.__DATA = /, '').replace(/;\s*$/, ''));
  const browsers = [];
  let fxBuild = null;
  if (FX) { // the Firefox package, as the store gets it
    const zip = require('child_process').execFileSync(path.join(EXT, 'release.sh'), ['firefox'], { encoding: 'utf8', env: { ...process.env, SYNC: '1' } }).split(':')[0].trim();
    fxBuild = fs.mkdtempSync(path.join(os.tmpdir(), 'endstep-fx-'));
    require('child_process').execFileSync('unzip', ['-q', zip, '-d', fxBuild]);
    // WebDriver BiDi does not open moz-extension:// pages itself (nor sees where a page went): a web page goes there, once
    // they are web accessible (this copy only), and the script reaches them with system access (MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).
    const m = JSON.parse(fs.readFileSync(path.join(fxBuild, 'manifest.json'), 'utf8'));
    m.web_accessible_resources = [{ resources: ['popup.html', 'dashboard.html'], matches: ['http://127.0.0.1/*'] }];
    fs.writeFileSync(path.join(fxBuild, 'manifest.json'), JSON.stringify(m));
  }
  const open = async (page, url) => {
    if (!FX) return page.goto(url);
    if (!(await page.evaluate(() => location.protocol)).startsWith('moz-extension')) await page.goto(`${server}/health`);
    await page.evaluate((u) => { location.href = u; }, url);
    for (let i = 0; i < 100; i++, await sleep(100)) {
      if (await page.evaluate((u) => location.href === u && document.readyState === 'complete', url).catch(() => false)) return;
    }
    throw new Error('could not open ' + url);
  };

  // A profile with the extension, its storage set, its dashboard open.
  async function launch(profile) {
    if (!FX) {
      const b = await puppeteer.launch({ executablePath: CHROME, headless: true, enableExtensions: [EXT], userDataDir: profile,
        args: ['--no-first-run', '--lang=fr', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
      const sw = await b.waitForTarget((x) => x.type() === 'service_worker' && x.url().startsWith('chrome-extension://'), { timeout: 10000 });
      return { b, base: `chrome-extension://${new URL(sw.url()).host}` };
    }
    const uuid = require('crypto').randomUUID();
    const dead = { 'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': 9, 'network.proxy.ssl': '127.0.0.1',
      'network.proxy.ssl_port': 9, 'network.proxy.no_proxies_on': '127.0.0.1', 'network.proxy.allow_hijacking_localhost': false };
    const b = await puppeteer.launch({ browser: 'firefox', executablePath: FIREFOX, headless: true, userDataDir: profile, dumpio: !!process.env.DUMPIO,
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      extraPrefsFirefox: { ...dead, 'intl.locale.requested': 'fr', 'intl.accept_languages': 'fr',
        'extensions.webextensions.uuids': JSON.stringify({ 'endstep-tracker@mcouzinet.github.io': uuid }),
        'extensions.webextOptionalPermissionPrompts': false } }); // the data permission asked at sign-in: granted, no prompt
    await b.installExtension(fxBuild);
    return { b, base: `moz-extension://${uuid}` };
  }
  async function device(data) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'endstep-qa-'));
    const { b, base } = await launch(profile);
    browsers.push({ b, profile });
    const page = await b.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: 1200, height: 900 });
    await open(page, `${base}/popup.html`);
    await page.evaluate(async (d) => { await chrome.storage.local.clear(); await chrome.storage.local.set(d); }, { ...data, syncServer: server, newsSeen: '9.9' });
    await open(page, `${base}/dashboard.html`);
    await page.waitForFunction(() => document.querySelector('#data-btn'));
    await sleep(500);
    return { b, page, errors };
  }
  const body = (d) => d.page.$eval('#sync-body', (el) => el.innerText.replace(/\s+/g, ' ').trim());
  const shot = async (d, name) => { if (SHOTS) await (await d.page.$('#sync')).screenshot({ path: path.join(SHOTS, name) }); };
  async function signIn(d, label, fromEmpty) {
    if (fromEmpty) await d.page.click('.empty [data-action="sync"]'); // a new device: its empty dashboard offers it
    else { await d.page.click('#data-btn'); await d.page.click('[data-action="sync"]'); }
    await d.page.waitForSelector('#sync[open] input[name="email"]');
    await shot(d, `sync-1-email-${label}.png`);
    await d.page.type('#sync input[name="email"]', 'me@example.com');
    await d.page.click('#sync button.primary');
    await sleep(1500);
    if (!(await d.page.$('#sync input[name="code"]'))) throw new Error('no code step: ' + (await body(d)) + ' ' + d.errors.join(' | '));
    await shot(d, `sync-2-code-${label}.png`);
    await d.page.type('#sync input[name="code"]', codes['me@example.com']);
    await d.page.click('#sync button.primary');
    await d.page.waitForFunction(() => /Synchronisé/.test(document.querySelector('#sync-body').innerText), { timeout: 15000 });
  }
  const count = (d) => d.page.evaluate('matches.length');

  try {
    const pc = await device(demo);
    const before = await count(pc);
    // A match in play stays on its device until it is over.
    const shared = await pc.page.evaluate('matches.filter((m) => !self.EndstepShared.isLive(m)).length');
    assert.ok(shared > 3, `${shared} demo matches over`);
    await signIn(pc, 'pc');
    await pc.page.waitForFunction(() => document.querySelectorAll('.sync-devices li').length === 1);
    console.log('pc:', await body(pc));
    assert.match(await body(pc), /Compte : me@example\.com\. Synchroniser maintenant Synchronisé à l’instant/);

    const phone = await device({});
    assert.equal(await count(phone), 0);
    await signIn(phone, 'phone', true);
    await phone.page.waitForFunction((n) => matches.length === n, { timeout: 15000 }, shared).catch(async (e) => {
      const st = await phone.page.evaluate(async () => { const all = await chrome.storage.local.get(null); return { keys: Object.keys(all).length, sync: all.sync, known: all.syncKnown && Object.keys(all.syncKnown.known).length, cursor: all.syncKnown && all.syncKnown.cursor }; });
      const pcst = await pc.page.evaluate(async () => { const all = await chrome.storage.local.get(null); return { sync: all.sync, known: all.syncKnown && Object.keys(all.syncKnown.known).length, cursor: all.syncKnown && all.syncKnown.cursor }; });
      throw new Error(e.message + ' phone ' + JSON.stringify(st) + ' pc ' + JSON.stringify(pcst));
    });
    await phone.page.waitForFunction(() => document.querySelectorAll('.sync-devices li').length === 2);
    await shot(phone, 'sync-3-signed-in.png');
    console.log('phone:', await body(phone));
    assert.match(await body(phone), new RegExp(`Appareils ${BROWSER} · macOS cet appareil Dernière synchro à l’instant ${BROWSER} · macOS Dernière synchro`));
    if (FX) { // the data permission asked at sign-in; taken back, nothing goes until "Sync now" asks it again
      const data = { data_collection: ['personallyIdentifyingInfo', 'websiteContent'] };
      assert.ok(await phone.page.evaluate((p) => browser.permissions.contains(p), data));
      await phone.page.evaluate((p) => browser.permissions.remove(p), data);
      assert.deepEqual(await phone.page.evaluate(() => chrome.runtime.sendMessage({ sync: 'now' })), { error: 'consent' });
      await phone.page.waitForFunction(() => /Firefox a besoin de ton accord/.test(document.querySelector('#sync-body').innerText));
      await phone.page.click('#sync [data-sync="now"]');
      await phone.page.waitForFunction(() => /Synchronisé/.test(document.querySelector('#sync-body').innerText), { timeout: 15000 });
      assert.ok(await phone.page.evaluate((p) => browser.permissions.contains(p), data));
    }
    // The menu's line says when.
    await phone.page.keyboard.press('Escape');
    assert.equal(await phone.page.$eval('#sync-sub', (el) => el.textContent), 'Synchronisé à l’instant');
    if (SHOTS) {
      await phone.page.setViewport({ width: 375, height: 760 });
      await phone.page.click('#data-btn');
      await sleep(300);
      await phone.page.screenshot({ path: path.join(SHOTS, 'sync-4-menu-phone.png') });
      await phone.page.keyboard.press('Escape');
      await phone.page.setViewport({ width: 1200, height: 900 });
    }

    // A match deleted on the phone (as the dashboard does it): the phone's background sends it a few seconds later,
    // and the PC's "Sync now" takes it away there.
    const gone = await phone.page.evaluate('matches.find((m) => m.status === "complete").id');
    await phone.page.evaluate(async (id) => {
      await chrome.storage.local.set({ deletedMatches: { [id]: { startedAt: 1 } } });
      await chrome.storage.local.remove(['match:' + id, 'note:' + id]);
    }, gone);
    await sleep(7000);
    await pc.page.click('#sync [data-sync="now"]');
    await pc.page.waitForFunction((n) => matches.length === n, { timeout: 15000 }, before - 1);
    assert.ok(!(await pc.page.evaluate((id) => matches.some((m) => m.id === id), gone)));

    // The PC signs the phone out; the phone's next sync says so, and its matches stay.
    await pc.page.waitForSelector('#sync [data-sync="remove"]'); // the list read again after "Sync now"
    await pc.page.click('#sync [data-sync="remove"]');
    await pc.page.waitForFunction(() => document.querySelectorAll('.sync-devices li').length === 1);
    // The phone opens its window before any sync told it: the window finds out, and says it once.
    await phone.page.click('#data-btn');
    await phone.page.click('[data-action="sync"]');
    await phone.page.waitForSelector('#sync[open] input[name="email"]');
    console.log('phone, signed out:', await body(phone));
    assert.equal((await body(phone)).match(/Cet appareil a été déconnecté/g).length, 1);
    assert.ok(await phone.page.$eval('#sync-sub', (el) => el.hidden));
    assert.equal(await phone.page.$eval('#sync input[name="email"]', (el) => el.value), 'me@example.com');
    assert.equal(await count(phone), shared - 1);

    // Signing out on the PC keeps its matches.
    await pc.page.click('#sync [data-sync="out"]');
    await pc.page.waitForSelector('#sync input[name="email"]');
    assert.equal(await count(pc), before - 1);
    assert.deepEqual([...pc.errors, ...phone.errors], []);
    console.log('qa-sync: ok');
  } finally {
    for (const { b, profile } of browsers) { await b.close(); fs.rmSync(profile, { recursive: true, force: true }); }
    app.close();
    if (fxBuild) fs.rmSync(fxBuild, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
