// The optional sync of 2.0: every device signed in to one account (an e-mail address, a code sent to it) shares the
// same matches. The server (server/, see its README) keeps one record per storage key with a revision number; this
// file sends what changed here, takes in what changed elsewhere, and merges when both changed one key.
// Runs in the background (background.js, one runner for the whole browser); the dashboard asks it by message and
// calls the server itself only for the account (sign in, devices, delete). Without an account nothing here runs.
(function (root) {
  const SERVER = 'https://endstep-sync.tolarianstudio.com';
  // What follows me across devices; the caches, the screen state and the usage statistics stay here.
  const SYNCED = /^(match|note|dec|plan|ana):|^(decks|deckMerges|formatMoves|deletedMatches)$/;
  const BATCH = { records: 200, bytes: 2_000_000 }; // per request, under the server's 500 records and 5 MB
  // On Firefox the sync sends data the user allows at sign-in (release.sh declares them optional): the e-mail address
  // and the content of the matches. Taken back in about:addons, nothing is sent until allowed again.
  const FIREFOX_DATA = ['personallyIdentifyingInfo', 'websiteContent'];
  const MAX_VALUE = 250_000; // the server refuses a record over 256 KB: one is kept here, never sent
  // A sync reads only the keys changed since the last one: reading the whole storage at once froze all of Chrome for a
  // moment with tens of MB of decisions. All of it is read, in small parts, after a sign-in and once a day (a change
  // the background missed, a match in play left unfinished).
  const FULL_MS = 864e5;
  const READ = 50; // keys per storage call
  const bytes = (s) => new TextEncoder().encode(s).length;

  // A storage change that calls for a sync in a few seconds: a synced key, but not a match in play nor its decisions
  // (written together, one change), which go up once it is over.
  function due(changes, S) {
    return Object.keys(changes).some((k) => {
      if (!SYNCED.test(k)) return false;
      const m = /^(?:match|dec):(.+)$/.exec(k);
      const c = m && changes['match:' + m[1]];
      return !(c && c.newValue && S.isLive(c.newValue));
    });
  }

  // One text per value whatever the order of its fields, so that a value read back from storage hashes the same.
  function stable(v) {
    if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : stable(x))).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
    return JSON.stringify(v) ?? 'null';
  }
  // cyrb53: 53 bits, enough to tell a changed record from the one last synced.
  function hash(s) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  const hashOf = (v) => (v === null || v === undefined ? 0 : hash(stable(v)));
  const clone = (v) => (v === null || v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

  // One key changed here (mine) and elsewhere (theirs, null when deleted there): what both devices keep.
  // A match deleted anywhere is deleted everywhere; two copies of a match keep the fuller one (as a backup import does);
  // the maps of decks, merges, format moves and deleted matches join entry by entry; for the rest, this device's change
  // is the latest one.
  function merge(key, mine, theirs, S) {
    if (/^(match|note|dec|ana):/.test(key) && (mine === null || theirs === null)) return null;
    if (mine === null) return theirs;
    if (theirs === null) return mine;
    if (key.startsWith('match:')) {
      const a = S.normalizeMatch(clone(mine)), b = S.normalizeMatch(clone(theirs));
      if (!a || !b) return a || b;
      const keep = S.mergeMatch(a, b), other = keep === a ? b : a;
      if (other.mains) keep.mains = { ...other.mains, ...keep.mains }; // the main deck of each game, as each device saw it
      return keep;
    }
    if (/^(decks|deckMerges|formatMoves|deletedMatches)$|^dec:/.test(key) && isObj(mine) && isObj(theirs)) return { ...theirs, ...mine };
    return mine;
  }

  // A device's name in the list of devices: its browser and its system.
  function deviceName(nav, manifest, S) {
    const ua = nav.userAgent || '';
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
    return [S.browserName(manifest, nav), os].filter(Boolean).join(' · ');
  }

  // deps: { storage (chrome.storage.local), fetch, S (EndstepShared), now, allowed (false: Firefox's data permission taken back) }.
  function create({ storage, fetch, S, now = Date.now, allowed = async () => true }) {
    const server = async () => (await storage.get('syncServer')).syncServer || SERVER; // a local server for the tests
    // One call to the server: the answer's JSON, or an Error whose code is the server's (`signed_out`…) or `network`.
    async function api(method, path, body, token) {
      let r;
      try {
        r = await fetch((await server()) + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: body === undefined ? undefined : JSON.stringify(body) });
      } catch { throw Object.assign(new Error('network'), { code: 'network' }); }
      const text = await r.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* not ours: a proxy's error page */ }
      if (!r.ok) throw Object.assign(new Error((data && data.error) || 'server'), { code: (data && data.error) || 'server', status: r.status });
      return data;
    }

    const account = async () => (await storage.get('sync')).sync || null;
    // The synced keys changed since the last sync (background.js tells each storage change), kept in storage for a worker
    // that stops. touched: those changed while a sync runs, still to send after it.
    let dirtyP = null, touched = null;
    const dirty = () => dirtyP || (dirtyP = storage.get('syncDirty').then((r) => new Set(Array.isArray(r.syncDirty) ? r.syncDirty : [])));
    async function changed(keys) {
      const d = await dirty();
      if (touched) for (const k of keys) touched.add(k);
      const a = await account();
      if (!a || !a.token) return; // signed out: the next sign-in reads everything
      const n = d.size;
      for (const k of keys) d.add(k);
      if (d.size !== n) await storage.set({ syncDirty: [...d] });
    }
    async function setAccount(patch) {
      const cur = await account();
      if (cur && cur.token) await storage.set({ sync: { ...cur, ...patch } }); // signed out meanwhile: nothing to note
    }
    // Signed out by the server (this device removed from another one, or the account deleted): the matches stay here.
    async function dropToken(code) {
      const cur = await account();
      await storage.set({ sync: { email: cur && cur.email, error: code } });
      await storage.remove(['syncKnown', 'syncDirty']);
    }

    // Sign in: the code mailed to the address, then the token for this device. What this device knew of another account
    // goes: everything here is sent again and merged with what the account already has.
    const start = (email, lang) => api('POST', '/v1/auth/start', { email, lang });
    async function verify(email, code, device) {
      const r = await api('POST', '/v1/auth/verify', { email, code, device });
      await storage.remove(['syncKnown', 'syncDirty']);
      await storage.set({ sync: { token: r.token, email: r.email, device: r.device } });
      return r;
    }
    async function signOut() {
      const a = await account();
      if (a && a.token) await api('DELETE', '/v1/devices/current', undefined, a.token).catch(() => {}); // offline: the token dies with the account anyway
      await storage.remove(['sync', 'syncKnown', 'syncDirty']);
    }
    async function call(method, path) {
      const a = await account();
      if (!a || !a.token) throw Object.assign(new Error('signed_out'), { code: 'signed_out' });
      try { return await api(method, path, undefined, a.token); } catch (e) { if (e.code === 'signed_out') await dropToken('signed_out'); throw e; }
    }
    const devices = () => call('GET', '/v1/devices');
    const removeDevice = (id) => call('DELETE', `/v1/devices/${id}`);
    async function deleteAccount() {
      await call('DELETE', '/v1/account');
      await storage.remove(['sync', 'syncKnown', 'syncDirty']);
    }

    // One sync at a time. within: skipped when the last one is more recent than this (ms).
    let running = null;
    function run(opts) {
      return running || (running = runOnce(opts).finally(() => { running = null; }));
    }

    async function runOnce({ within = 0 } = {}) {
      const a = await account();
      if (!a || !a.token) return { skipped: 'signed_out' };
      if (within && a.at && now() - a.at < within) return { skipped: 'recent' };
      if (!(await allowed())) {
        if (a.error !== 'consent') await setAccount({ error: 'consent' });
        return { error: 'consent' };
      }
      await setAccount({ running: now() }); // shown by the dashboard while it lasts (a worker killed mid-way leaves it old)
      try {
        const result = await exchange(a.token);
        await setAccount({ running: null, at: now(), error: null, tooBig: result.tooBig || null });
        return result;
      } catch (e) {
        touched = null; // the keys not sent stay changed
        if (e.code === 'signed_out') { await dropToken('signed_out'); return { error: 'signed_out' }; }
        await setAccount({ running: null, error: e.code || 'server' });
        return { error: e.code || 'server' };
      }
    }

    // What changed here goes up, what changed elsewhere comes down, in as many requests as it takes.
    async function exchange(token) {
      // What this device knows of the account, tied to its token: a sync of a former sign-in ending late is not taken.
      const saved = (await storage.get('syncKnown')).syncKnown;
      const of = token.slice(0, 12);
      const st = saved && saved.of === of ? saved : { of, cursor: 0, known: {} };
      const known = st.known; // key -> [revision on the server, hash of the value both sides have (0: deleted)]
      const full = !st.full || now() - st.full > FULL_MS;
      const d = await dirty();
      touched = new Set();
      // The changed keys, and the match of changed decisions (to hold them while it is in play).
      const keys = full ? (await storage.getKeys()).filter((k) => SYNCED.test(k))
        : [...new Set([...d].flatMap((k) => (k.startsWith('dec:') ? [k, 'match:' + k.slice(4)] : [k])))];
      const local = new Map(), held = new Set();
      for (let i = 0; i < keys.length; i += READ) {
        for (const [k, v] of Object.entries(await storage.get(keys.slice(i, i + READ)))) {
          // A match in play goes up once it is over: every second of it would be a request.
          if (k.startsWith('match:') && v && S.isLive(v, now())) { held.add(k); held.add('dec:' + k.slice(6)); continue; }
          local.set(k, v);
        }
      }
      for (const k of held) local.delete(k);
      let tooBig = 0;
      const queue = new Map(); // key -> { value, base }
      for (const [k, v] of local) {
        const h = hashOf(v);
        if (known[k] && known[k][1] === h) continue;
        if (bytes(JSON.stringify(v)) > MAX_VALUE) { tooBig++; continue; }
        queue.set(k, { value: v, base: known[k] ? known[k][0] : 0 });
      }
      for (const k of full ? Object.keys(known) : keys) {
        const [rev, h] = known[k] || [];
        if (h && !local.has(k) && !held.has(k)) queue.set(k, { value: null, base: rev }); // deleted here
      }

      const writes = {}, removes = new Set(); // applied here at the end of each round, in one storage call
      const keep = (k, v, rev) => { // this value is what both sides now have
        known[k] = [rev, hashOf(v)];
        if (v === null) { removes.add(k); delete writes[k]; } else { writes[k] = v; removes.delete(k); }
      };
      let first = true, more = false, rounds = 0;
      while (first || more || queue.size) {
        if (++rounds > 1000) throw Object.assign(new Error('loop'), { code: 'server' });
        first = false;
        const push = [];
        let bytes = 0;
        for (const [k, item] of queue) {
          const size = item.value === null ? 4 : JSON.stringify(item.value).length;
          if (push.length && (push.length >= BATCH.records || bytes + size > BATCH.bytes)) break;
          push.push({ key: k, value: item.value, base: item.base });
          bytes += size;
          queue.delete(k);
        }
        const r = await api('POST', '/v1/sync', { since: st.cursor, push }, token);
        for (const p of push) if (r.written && p.key in r.written) known[p.key] = [r.written[p.key], hashOf(p.value)];
        // Changed on both sides: merged, then sent again from the server's revision (or taken as it is when the merge
        // gives the server's copy back).
        for (const c of r.conflicts || []) {
          const mine = push.find((p) => p.key === c.key).value;
          const merged = merge(c.key, mine, c.value, S);
          if (hashOf(merged) === hashOf(c.value)) keep(c.key, c.value, c.rev);
          else { queue.set(c.key, { value: merged, base: c.rev }); if (hashOf(merged) !== hashOf(mine)) { if (merged === null) removes.add(c.key); else writes[c.key] = merged; } }
        }
        for (const c of r.changes || []) {
          if (known[c.key] && known[c.key][0] >= c.rev) continue; // already here (sent from here, or read in an earlier round)
          const waiting = queue.get(c.key);
          if (waiting) { // changed here too, not sent yet: merged into what goes up
            const merged = merge(c.key, waiting.value, c.value, S);
            if (hashOf(merged) === hashOf(c.value)) { queue.delete(c.key); keep(c.key, c.value, c.rev); } else queue.set(c.key, { value: merged, base: c.rev });
            continue;
          }
          if (held.has(c.key)) continue; // my match in play: its end goes up and settles it
          keep(c.key, c.value, c.rev);
        }
        st.cursor = r.cursor;
        more = !!r.more;
        await apply(writes, removes);
        await storage.set({ syncKnown: st });
      }
      // What stays to send: the match in play, and what changed during this sync.
      d.clear();
      for (const k of [...held, ...touched]) d.add(k);
      touched = null;
      if (full) st.full = now();
      await storage.set({ syncKnown: st, syncDirty: [...d] });
      return { tooBig };
    }

    async function apply(writes, removes) {
      if (Object.keys(writes).length) await storage.set(writes);
      if (removes.size) await storage.remove([...removes]);
      for (const k of Object.keys(writes)) delete writes[k];
      removes.clear();
    }

    return { api, start, verify, signOut, devices, removeDevice, deleteAccount, run, account, changed };
  }

  const Sync = { SERVER, SYNCED, FIREFOX_DATA, stable, hash, merge, deviceName, due, create };
  if (typeof module === 'object' && module.exports) module.exports = Sync;
  else root.EndstepSync = Sync;
})(typeof self !== 'undefined' ? self : this);
