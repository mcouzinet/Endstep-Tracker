// Endstep Tracker sync server: an optional account (a code sent by e-mail), then one record per storage key, shared by
// every device signed in to that account. The server knows nothing of what a match is: it stores JSON values under
// keys, each with a revision number, and refuses a write made from a stale revision (the client merges and tries again).
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const LIMITS = {
  body: 5_000_000, // bytes per request
  value: 256_000, // bytes per record (a match weighs 2 to 4 KB)
  account: 50_000_000, // bytes per account
  push: 500, // records written per request
  pull: 500, // records read per request
  codeMinutes: 15,
  codeTries: 5,
  startsPerEmail: 5, // codes asked per hour
  startsPerIp: 20,
  callsPerIp: 600, // any request, per hour
}
const KEY = /^[\x21-\x7e]{1,200}$/ // printable ASCII, no space
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const sha = (s) => createHash('sha256').update(s).digest()
const now = () => Date.now()

export function createApp({ dbPath = ':memory:', sendCode, limits = {} } = {}) {
  const L = { ...LIMITS, ...limits }
  const db = new DatabaseSync(dbPath)
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, bytes INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash BLOB NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
      token BLOB UNIQUE NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records (account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE, key TEXT NOT NULL,
      value TEXT, rev INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (account, key));
    CREATE INDEX IF NOT EXISTS records_rev ON records (account, rev);`)
  const q = {
    code: db.prepare('SELECT * FROM codes WHERE email = ?'),
    putCode: db.prepare('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, 0)'),
    tryCode: db.prepare('UPDATE codes SET tries = tries + 1 WHERE email = ?'),
    dropCode: db.prepare('DELETE FROM codes WHERE email = ?'),
    oldCodes: db.prepare('DELETE FROM codes WHERE expires < ?'),
    account: db.prepare('SELECT * FROM accounts WHERE email = ?'),
    newAccount: db.prepare('INSERT INTO accounts (email, created) VALUES (?, ?)'),
    dropAccount: db.prepare('DELETE FROM accounts WHERE id = ?'),
    addBytes: db.prepare('UPDATE accounts SET bytes = bytes + ? WHERE id = ?'),
    newDevice: db.prepare('INSERT INTO devices (account, token, name, created, seen) VALUES (?, ?, ?, ?, ?)'),
    session: db.prepare('SELECT d.id AS device, a.id AS account, a.email, a.bytes, a.created FROM devices d JOIN accounts a ON a.id = d.account WHERE d.token = ?'),
    seen: db.prepare('UPDATE devices SET seen = ? WHERE id = ?'),
    devices: db.prepare('SELECT id, name, created, seen FROM devices WHERE account = ? ORDER BY seen DESC'),
    dropDevice: db.prepare('DELETE FROM devices WHERE id = ? AND account = ?'),
    record: db.prepare('SELECT value, rev FROM records WHERE account = ? AND key = ?'),
    putRecord: db.prepare(`INSERT INTO records VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (account, key) DO UPDATE SET value = excluded.value, rev = excluded.rev, updated = excluded.updated`),
    lastRev: db.prepare('SELECT COALESCE(MAX(rev), 0) AS rev FROM records WHERE account = ?'),
    since: db.prepare('SELECT key, value, rev FROM records WHERE account = ? AND rev > ? ORDER BY rev LIMIT ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM records WHERE account = ? AND value IS NOT NULL'),
  }

  // Requests per hour, in memory only (one server, restarts forget them).
  const hits = new Map()
  const over = (bucket, max) => {
    const t = now(), h = hits.get(bucket)
    if (!h || h.until < t) { hits.set(bucket, { n: 1, until: t + 3600_000 }); return false }
    return ++h.n > max
  }
  const sweep = setInterval(() => {
    const t = now()
    for (const [k, h] of hits) if (h.until < t) hits.delete(k)
    q.oldCodes.run(t)
  }, 600_000)
  sweep.unref()

  class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code } }

  async function start({ email, lang } = {}, ip) {
    email = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (email.length > 254 || !EMAIL.test(email)) throw new Fail(400, 'email')
    if (over('start:' + ip, L.startsPerIp) || over('email:' + email, L.startsPerEmail)) throw new Fail(429, 'slow_down')
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    q.putCode.run(email, sha(email + ':' + code), now() + L.codeMinutes * 60_000)
    try { await sendCode(email, code, lang === 'fr' ? 'fr' : 'en') } catch (e) { q.dropCode.run(email); throw new Fail(502, 'mail') }
  }

  function verify({ email, code, device } = {}) {
    email = typeof email === 'string' ? email.trim().toLowerCase() : ''
    const row = q.code.get(email)
    if (!row || row.expires < now() || row.tries >= L.codeTries) { if (row) q.dropCode.run(email); throw new Fail(400, 'code_expired') }
    q.tryCode.run(email)
    const given = sha(email + ':' + String(code ?? '').trim())
    if (!timingSafeEqual(given, row.hash)) throw new Fail(400, 'code_wrong')
    q.dropCode.run(email)
    const t = now()
    const account = q.account.get(email)?.id ?? Number(q.newAccount.run(email, t).lastInsertRowid)
    const token = randomBytes(32).toString('base64url')
    const name = typeof device === 'string' && device.trim() ? device.trim().slice(0, 60) : '?'
    const id = Number(q.newDevice.run(account, sha(token), name, t, t).lastInsertRowid)
    return { token, device: id, email }
  }

  function session(req) {
    const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')
    const s = m && q.session.get(sha(m[1]))
    if (!s) throw new Fail(401, 'signed_out')
    q.seen.run(now(), s.device)
    return s
  }

  // One call writes what the device changed and returns what changed elsewhere since its cursor.
  // push: [{ key, value, base }], value null to delete, base the revision the device last saw (0 for a new key).
  // Each pushed key comes back in `written` (its new revision) or in `conflicts` (the server's copy, to merge and push again).
  function sync(s, { since = 0, push = [] } = {}) {
    if (!Number.isInteger(since) || since < 0 || !Array.isArray(push)) throw new Fail(400, 'bad_request')
    if (push.length > L.push) throw new Fail(413, 'too_many')
    const written = new Map(), conflicts = []
    db.exec('BEGIN')
    try {
      let rev = q.lastRev.get(s.account).rev, bytes = 0
      for (const item of push) {
        const { key, value, base } = item ?? {}
        if (typeof key !== 'string' || !KEY.test(key) || !Number.isInteger(base) || base < 0 || value === undefined) throw new Fail(400, 'bad_record')
        const text = value === null ? null : JSON.stringify(value)
        if (text && Buffer.byteLength(text) > L.value) throw new Fail(413, 'record_too_big')
        const cur = q.record.get(s.account, key)
        if ((cur?.rev ?? 0) !== base) { conflicts.push({ key, value: cur?.value == null ? null : JSON.parse(cur.value), rev: cur?.rev ?? 0 }); continue }
        if (!cur && text === null) { written.set(key, 0); continue } // deleting what was never there
        bytes += (text ? Buffer.byteLength(text) : 0) - (cur?.value ? Buffer.byteLength(cur.value) : 0)
        q.putRecord.run(s.account, key, text, ++rev, now())
        written.set(key, rev)
      }
      if (bytes > 0 && s.bytes + bytes > L.account) throw new Fail(413, 'account_full')
      q.addBytes.run(bytes, s.account)
      db.exec('COMMIT')
    } catch (e) { db.exec('ROLLBACK'); throw e }
    const rows = q.since.all(s.account, since, L.pull + 1)
    const more = rows.length > L.pull
    if (more) rows.length = L.pull
    const cursor = more ? rows.at(-1).rev : q.lastRev.get(s.account).rev
    const changes = rows.filter((r) => written.get(r.key) !== r.rev)
      .map((r) => ({ key: r.key, value: r.value === null ? null : JSON.parse(r.value), rev: r.rev }))
    return { written: Object.fromEntries(written), conflicts, changes, cursor, more }
  }

  const readBody = async (req) => {
    let text = ''
    for await (const chunk of req) { text += chunk; if (text.length > L.body) throw new Fail(413, 'too_big') }
    try { return text ? JSON.parse(text) : {} } catch { throw new Fail(400, 'bad_json') }
  }
  const clientIp = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0].trim()
  // Bearer tokens, no cookies: any origin may call (extension pages have one per install on Firefox and Safari).
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, DELETE',
    'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' }

  const server = createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    try {
      const { pathname } = new URL(req.url, 'http://x'), route = req.method + ' ' + pathname
      if (req.method === 'OPTIONS') return send(204)
      if (pathname === '/health') return send(200, { ok: true })
      if (over('ip:' + clientIp(req), L.callsPerIp)) throw new Fail(429, 'slow_down')
      if (route === 'POST /v1/auth/start') { await start(await readBody(req), clientIp(req)); return send(204) }
      if (route === 'POST /v1/auth/verify') return send(200, verify(await readBody(req)))
      const s = session(req)
      if (route === 'POST /v1/sync') return send(200, sync(s, await readBody(req)))
      if (route === 'GET /v1/account') return send(200, { email: s.email, created: s.created, bytes: s.bytes, records: q.count.get(s.account).n, device: s.device })
      if (route === 'DELETE /v1/account') { q.dropAccount.run(s.account); return send(204) }
      if (route === 'GET /v1/devices') return send(200, q.devices.all(s.account).map((d) => ({ ...d, current: d.id === s.device })))
      const d = /^DELETE \/v1\/devices\/(\d+|current)$/.exec(route)
      if (d) { q.dropDevice.run(d[1] === 'current' ? s.device : Number(d[1]), s.account); return send(204) }
      throw new Fail(404, 'not_found')
    } catch (e) {
      if (e instanceof Fail) return send(e.status, { error: e.code })
      console.error(e)
      send(500, { error: 'server' })
    }
  })
  server.on('close', () => { clearInterval(sweep); db.close() })
  return server
}
