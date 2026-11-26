// The sync client (sync.js) against the real server (server/app.mjs, in memory): two devices, each with its own
// storage, sign in to one account and end up with the same matches.
const assert = require('assert');
const warn = process.emitWarning; // node:sqlite is still flagged experimental
process.emitWarning = (w, ...rest) => (/SQLite/.test(String(w)) ? undefined : warn.call(process, w, ...rest));
const S = require('../shared.js');
const Sync = require('../sync.js');

// chrome.storage.local, values copied in and out as the browser does.
function fakeStorage(init = {}) {
  const data = JSON.parse(JSON.stringify(init));
  const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  return {
    data,
    async get(keys) {
      const list = keys === null ? Object.keys(data) : typeof keys === 'string' ? [keys] : keys;
      return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, copy(data[k])]));
    },
    async set(items) { for (const [k, v] of Object.entries(items)) data[k] = copy(v); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
}

const T0 = Date.now() - 864e5;
const match = (id, extra = {}) => ({ id, startedAt: T0, updatedAt: T0, status: 'complete', result: 'W', mySeat: 0, score: [2, 0],
  players: [{ seat: 0, name: 'me' }, { seat: 1, name: 'opp-' + id }], games: [{ n: 1, log: [['x']] }], ...extra });
const matchKeys = (st) => Object.keys(st.data).filter((k) => k.startsWith('match:')).sort();

(async () => {
  // stable(): one text whatever the order of the fields.
  assert.strictEqual(Sync.stable({ b: 1, a: [1, { d: 2, c: undefined }] }), Sync.stable({ a: [1, { d: 2 }], b: 1 }));
  assert.notStrictEqual(Sync.hash(Sync.stable({ a: 1 })), Sync.hash(Sync.stable({ a: 2 })));
  // merge(): a deletion wins for a match, the fuller copy stays, maps join.
  assert.strictEqual(Sync.merge('match:x', null, match('x'), S), null);
  assert.strictEqual(Sync.merge('note:x', { notes: 'a' }, null, S), null);
  const full = match('x', { games: [{ n: 1, log: [['a'], ['b'], ['c']] }], mains: { 1: { Island: 20 } } });
  const half = match('x', { games: [{ n: 1, log: [['a']] }], formatId: 'pauper', mains: { 2: { Island: 19 } } });
  const m = Sync.merge('match:x', half, full, S);
  assert.strictEqual(m.games[0].log.length, 3);
  assert.strictEqual(m.formatId, 'pauper', 'the fuller copy takes what the other knows');
  assert.deepStrictEqual(Object.keys(m.mains).sort(), ['1', '2']);
  assert.deepStrictEqual(Sync.merge('deckMerges', { a: { id: 'b' } }, { c: { id: 'd' } }, S), { a: { id: 'b' }, c: { id: 'd' } });
  assert.deepStrictEqual(Sync.merge('note:x', { notes: 'mine' }, { notes: 'theirs' }, S), { notes: 'mine' });
  assert.strictEqual(Sync.deviceName({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15', maxTouchPoints: 0 },
    { browser_specific_settings: { safari: {} } }, S), 'Safari · macOS');

  const { createApp } = await import('../server/app.mjs');
  const codes = {};
  const app = createApp({ sendCode: async (email, code) => { codes[email] = code; }, limits: { pull: 250, push: 300 } });
  await new Promise((r) => app.listen(0, r));
  const server = `http://127.0.0.1:${app.address().port}`;
  let requests = 0;
  const counted = (...a) => { requests++; return fetch(...a); };
  const device = (init) => {
    const storage = fakeStorage({ ...init, syncServer: server });
    return { storage, sync: Sync.create({ storage, fetch: counted, S }) };
  };
  const signIn = async (d, name) => {
    await d.sync.start('me@example.com', 'fr');
    await d.sync.verify('me@example.com', codes['me@example.com'], name);
  };

  // The PC has two matches, one in play, a note and a deck merge; signed in, all of it goes up but the match in play.
  const live = match('live', { status: 'active', updatedAt: Date.now(), result: undefined });
  const pc = device({ 'match:a': match('a'), 'match:b': match('b'), 'match:live': live, 'note:a': { notes: 'pc' }, deckMerges: { d1: { id: 'd2', name: 'Fae' } }, settings: { overlay: true } });
  assert.deepStrictEqual(await pc.sync.run(), { skipped: 'signed_out' }, 'signed out: nothing runs');
  assert.strictEqual(requests, 0);
  await signIn(pc, 'Chrome · Windows');
  assert.deepStrictEqual(await pc.sync.run(), { tooBig: 0 });
  assert.strictEqual(pc.storage.data.sync.email, 'me@example.com');
  assert.ok(pc.storage.data.sync.at && !pc.storage.data.sync.error);
  let account = await pc.sync.api('GET', '/v1/account', undefined, pc.storage.data.sync.token);
  assert.strictEqual(account.records, 4, 'two matches, the note and the merges; never the match in play nor the settings');

  // The phone has its own match and a fuller copy of a: after its sync, it has everything, and the PC too after its own.
  const fuller = match('a', { games: [{ n: 1, log: [['x'], ['y'], ['z']] }] });
  const phone = device({ 'match:a': fuller, 'match:c': match('c'), deckMerges: { d3: { id: 'd4', name: 'Gates' } } });
  await signIn(phone, 'Safari · iPhone');
  await phone.sync.run();
  assert.deepStrictEqual(matchKeys(phone.storage), ['match:a', 'match:b', 'match:c']);
  assert.strictEqual(phone.storage.data['match:a'].games[0].log.length, 3, 'the fuller copy stays');
  assert.deepStrictEqual(phone.storage.data['note:a'], { notes: 'pc' });
  assert.deepStrictEqual(Object.keys(phone.storage.data.deckMerges).sort(), ['d1', 'd3']);
  await pc.sync.run();
  assert.deepStrictEqual(matchKeys(pc.storage), ['match:a', 'match:b', 'match:c', 'match:live']);
  assert.strictEqual(pc.storage.data['match:a'].games[0].log.length, 3);
  assert.deepStrictEqual(Object.keys(pc.storage.data.deckMerges).sort(), ['d1', 'd3']);

  // Nothing changed: one request, nothing written.
  requests = 0;
  const before = JSON.stringify(pc.storage.data['match:a']);
  await pc.sync.run();
  assert.strictEqual(requests, 1);
  assert.strictEqual(JSON.stringify(pc.storage.data['match:a']), before);
  assert.deepStrictEqual(await pc.sync.run({ within: 60e3 }), { skipped: 'recent' });

  // A match deleted on the PC goes from the phone; the match in play goes up once over.
  delete pc.storage.data['match:b'];
  pc.storage.data['match:live'] = { ...live, status: 'complete', result: 'L' };
  await pc.sync.run();
  await phone.sync.run();
  assert.deepStrictEqual(matchKeys(phone.storage), ['match:a', 'match:c', 'match:live']);
  assert.strictEqual(phone.storage.data['match:live'].result, 'L');

  // Both change the same note before syncing: the last to sync wins, and both end up with it.
  pc.storage.data['note:a'] = { notes: 'from the pc' };
  phone.storage.data['note:a'] = { notes: 'from the phone' };
  await pc.sync.run();
  await phone.sync.run();
  await pc.sync.run();
  assert.deepStrictEqual(pc.storage.data['note:a'], { notes: 'from the phone' });
  assert.deepStrictEqual(phone.storage.data['note:a'], { notes: 'from the phone' });

  // Many matches: in several requests up, in several pages down (the server sends 250 at most).
  for (let i = 0; i < 450; i++) pc.storage.data['match:n' + i] = match('n' + i);
  requests = 0;
  await pc.sync.run();
  assert.ok(requests >= 3, `${requests} requests for 450 records, 200 at most each`);
  await phone.sync.run();
  assert.strictEqual(matchKeys(phone.storage).length, 453);

  // A record over the server's limit stays here, counted.
  pc.storage.data['match:huge'] = match('huge', { games: [{ n: 1, log: Array.from({ length: 30000 }, (_, i) => ['event', i]) }] });
  const r = await pc.sync.run();
  assert.strictEqual(r.tooBig, 1);
  assert.strictEqual(pc.storage.data.sync.tooBig, 1);
  assert.ok(pc.storage.data['match:huge'], 'kept here');

  // The devices: the PC signs the phone out; the phone's next sync finds itself signed out, its matches still there.
  const list = await pc.sync.devices();
  assert.deepStrictEqual(list.map((d) => [d.name, d.current]).sort(), [['Chrome · Windows', true], ['Safari · iPhone', false]]);
  await pc.sync.removeDevice(list.find((d) => !d.current).id);
  assert.deepStrictEqual(await phone.sync.run(), { error: 'signed_out' });
  assert.deepStrictEqual(phone.storage.data.sync, { email: 'me@example.com', error: 'signed_out' });
  assert.ok(!phone.storage.data.syncKnown);
  assert.strictEqual(matchKeys(phone.storage).length, 453);

  // Signed in again, nothing doubles; the network down is an error, not a sign-out.
  await signIn(phone, 'Safari · iPhone');
  await phone.sync.run();
  assert.strictEqual(matchKeys(phone.storage).length, 453);
  const offline = Sync.create({ storage: phone.storage, fetch: async () => { throw new TypeError('Failed to fetch'); }, S });
  assert.deepStrictEqual(await offline.run(), { error: 'network' });
  assert.strictEqual(phone.storage.data.sync.error, 'network');
  assert.ok(phone.storage.data.sync.token);
  // Firefox's data permission taken back: nothing is sent, the dashboard says why; allowed again, it syncs.
  requests = 0;
  const refused = Sync.create({ storage: phone.storage, fetch: counted, S, allowed: async () => false });
  assert.deepStrictEqual(await refused.run(), { error: 'consent' });
  assert.strictEqual(requests, 0);
  assert.strictEqual(phone.storage.data.sync.error, 'consent');
  assert.ok(!(await phone.sync.run()).error);
  assert.strictEqual(phone.storage.data.sync.error, null);

  // Signing out keeps the matches; deleting the account leaves nothing on the server.
  await phone.sync.signOut();
  assert.ok(!phone.storage.data.sync && matchKeys(phone.storage).length === 453);
  assert.strictEqual((await pc.sync.devices()).length, 1);
  const token = pc.storage.data.sync.token;
  await pc.sync.deleteAccount();
  assert.ok(!pc.storage.data.sync);
  await assert.rejects(pc.sync.api('GET', '/v1/account', undefined, token), (e) => e.code === 'signed_out');

  app.close();
  console.log('sync: ok');
})().catch((e) => { console.error(e); process.exit(1); });
