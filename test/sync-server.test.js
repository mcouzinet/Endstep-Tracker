// The sync server (server/app.mjs), end to end over HTTP on a random port, with an in-memory database and the
// sign-in codes caught instead of mailed.
const assert = require('assert');
const warn = process.emitWarning; // node:sqlite is still flagged experimental: keep the output to the result
process.emitWarning = (w, ...rest) => (/SQLite/.test(String(w)) ? undefined : warn.call(process, w, ...rest));

(async () => {
  const { createApp } = await import('../server/app.mjs');
  const codes = {};
  const app = createApp({ sendCode: async (email, code) => { codes[email] = code; }, limits: { push: 300, pull: 250, account: 40_000, startsPerEmail: 3 } });
  await new Promise((r) => app.listen(0, r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = async (method, path, body, token) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null, cors: r.headers.get('access-control-allow-origin') };
  };
  const signIn = async (email, device) => {
    assert.strictEqual((await call('POST', '/v1/auth/start', { email, lang: 'fr' })).status, 204);
    const r = await call('POST', '/v1/auth/verify', { email: email.toUpperCase(), code: codes[email], device });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    return r.body.token;
  };

  // Signing in
  assert.strictEqual((await call('POST', '/v1/auth/start', { email: 'not an e-mail' })).status, 400);
  assert.strictEqual((await call('POST', '/v1/auth/start', { email: 'a@b.cc' })).status, 204);
  const wrong = codes['a@b.cc'] === '000000' ? '111111' : '000000';
  assert.deepStrictEqual((await call('POST', '/v1/auth/verify', { email: 'a@b.cc', code: wrong })).body, { error: 'code_wrong' });
  const pc = await signIn('a@b.cc', 'Chrome, PC');
  assert.deepStrictEqual((await call('POST', '/v1/auth/verify', { email: 'a@b.cc', code: codes['a@b.cc'] })).body, { error: 'code_expired' }, 'a code works once');
  const phone = await signIn('a@b.cc', 'Safari, iPhone');
  assert.strictEqual((await call('POST', '/v1/auth/start', { email: 'a@b.cc' })).status, 429, 'three codes an hour at most');
  // Five wrong tries kill the code, even before the right one.
  await call('POST', '/v1/auth/start', { email: 'c@d.ee' });
  const good = codes['c@d.ee'], bad = good === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await call('POST', '/v1/auth/verify', { email: 'c@d.ee', code: bad });
  assert.deepStrictEqual((await call('POST', '/v1/auth/verify', { email: 'c@d.ee', code: good })).body, { error: 'code_expired' });

  // Access
  const anon = await call('POST', '/v1/sync', { since: 0 });
  assert.strictEqual(anon.status, 401);
  assert.strictEqual(anon.cors, '*');
  assert.strictEqual((await call('POST', '/v1/sync', { since: 0 }, 'made-up')).status, 401);

  // A match written on the PC reaches the phone.
  const m1 = { id: 'm1', games: [{ log: [1, 2] }] };
  let r = await call('POST', '/v1/sync', { since: 0, push: [{ key: 'match:m1', value: m1, base: 0 }, { key: 'note:m1', value: null, base: 0 }] }, pc);
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.body.written, { 'match:m1': 1, 'note:m1': 0 }, 'deleting a key never written writes nothing');
  assert.deepStrictEqual(r.body.changes, [], 'what the device just wrote does not come back to it');
  assert.strictEqual(r.body.cursor, 1);
  r = await call('POST', '/v1/sync', { since: 0 }, phone);
  assert.deepStrictEqual(r.body.changes, [{ key: 'match:m1', value: m1, rev: 1 }]);
  const phoneCursor = r.body.cursor;

  // Both change it: the second write, made from a stale revision, comes back as a conflict with the server's copy.
  const m1pc = { ...m1, myDeck: 'Burn' };
  assert.deepStrictEqual((await call('POST', '/v1/sync', { since: 1, push: [{ key: 'match:m1', value: m1pc, base: 1 }] }, pc)).body.written, { 'match:m1': 2 });
  r = await call('POST', '/v1/sync', { since: phoneCursor, push: [{ key: 'match:m1', value: { ...m1, result: 'W' }, base: 1 }] }, phone);
  assert.deepStrictEqual(r.body.written, {});
  assert.deepStrictEqual(r.body.conflicts, [{ key: 'match:m1', value: m1pc, rev: 2 }]);
  assert.deepStrictEqual(r.body.changes.map((c) => c.rev), [2], 'the newer copy also arrives as a change');
  // The phone merges and pushes again from revision 2.
  r = await call('POST', '/v1/sync', { since: r.body.cursor, push: [{ key: 'match:m1', value: { ...m1pc, result: 'W' }, base: 2 }] }, phone);
  assert.deepStrictEqual(r.body.written, { 'match:m1': 3 });

  // A deletion travels as a null value.
  await call('POST', '/v1/sync', { since: 3, push: [{ key: 'match:m1', value: null, base: 3 }] }, phone);
  r = await call('POST', '/v1/sync', { since: 2 }, pc);
  assert.deepStrictEqual(r.body.changes, [{ key: 'match:m1', value: null, rev: 4 }]);

  // Many records: written in batches, read back in pages.
  const batch = (from, n) => Array.from({ length: n }, (_, i) => ({ key: `dec:${from + i}`, value: { n: from + i }, base: 0 }));
  assert.strictEqual((await call('POST', '/v1/sync', { since: 4, push: batch(0, 301) }, pc)).body.error, 'too_many');
  await call('POST', '/v1/sync', { since: 4, push: batch(0, 300) }, pc);
  await call('POST', '/v1/sync', { since: 304, push: batch(300, 100) }, pc);
  let since = 0, seen = 0, pages = 0;
  for (;;) {
    r = (await call('POST', '/v1/sync', { since }, phone)).body;
    seen += r.changes.length; since = r.cursor; pages++;
    if (!r.more) break;
  }
  assert.strictEqual(pages, 2);
  assert.strictEqual(seen, 401, 'every record once: 400 decisions and the deleted match');
  assert.strictEqual(since, 404);

  // Bad records and quotas
  assert.strictEqual((await call('POST', '/v1/sync', { since, push: [{ key: 'has space', value: 1, base: 0 }] }, pc)).body.error, 'bad_record');
  assert.strictEqual((await call('POST', '/v1/sync', { since, push: [{ key: 'x', value: 1 }] }, pc)).body.error, 'bad_record');
  r = await call('POST', '/v1/sync', { since, push: [{ key: 'big:1', value: 'x'.repeat(30_000), base: 0 }, { key: 'big:2', value: 'x'.repeat(30_000), base: 0 }] }, pc);
  assert.deepStrictEqual([r.status, r.body.error], [413, 'account_full']);
  assert.deepStrictEqual((await call('POST', '/v1/sync', { since }, pc)).body.changes, [], 'a refused request writes nothing');

  // Account and devices
  r = await call('GET', '/v1/account', undefined, pc);
  assert.strictEqual(r.body.email, 'a@b.cc');
  assert.strictEqual(r.body.records, 400);
  r = await call('GET', '/v1/devices', undefined, pc);
  assert.deepStrictEqual(r.body.map((d) => [d.name, d.current]).sort(), [['Chrome, PC', true], ['Safari, iPhone', false]]);
  const phoneId = r.body.find((d) => !d.current).id;
  assert.strictEqual((await call('DELETE', `/v1/devices/${phoneId}`, undefined, pc)).status, 204);
  assert.strictEqual((await call('POST', '/v1/sync', { since: 0 }, phone)).status, 401, 'a removed device is signed out');
  const other = await signIn('z@y.xx', 'Firefox');
  assert.deepStrictEqual((await call('POST', '/v1/sync', { since: 0 }, other)).body.changes, [], 'accounts never see each other');
  assert.strictEqual((await call('DELETE', '/v1/devices/current', undefined, other)).status, 204);
  assert.strictEqual((await call('GET', '/v1/account', undefined, other)).status, 401);
  assert.strictEqual((await call('DELETE', '/v1/account', undefined, pc)).status, 204);
  assert.strictEqual((await call('GET', '/v1/account', undefined, pc)).status, 401);
  const again = await signIn('c@d.ee', 'Edge');
  assert.strictEqual((await call('GET', '/v1/account', undefined, again)).body.records, 0);

  app.close();
  console.log('sync-server: ok');
})().catch((e) => { console.error(e); process.exit(1); });
