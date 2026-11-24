# Sync server

The optional account of Endstep Tracker 2.0 (plan: `docs/PLAN-CLOUD.md`, kept out of git). Node 22, no dependency, SQLite through `node:sqlite`. Nothing here ships in the extension: `release.sh` copies a fixed list of files.

## What it does

An account is an e-mail address: the server mails a 6-digit code (15 minutes, 5 tries), the device sends it back and gets a token (stored hashed). Every device of an account then shares one set of records, one per storage key of the extension, each with a revision number. The server never reads the values.

| Call | Body | Answer |
|---|---|---|
| `POST /v1/auth/start` | `{ email, lang }` | 204, the code is mailed |
| `POST /v1/auth/verify` | `{ email, code, device }` (device: a name to show in the list) | `{ token, device, email }` |
| `POST /v1/sync` | `{ since, push: [{ key, value, base }] }` | `{ written, conflicts, changes, cursor, more }` |
| `GET /v1/account` | | `{ email, created, bytes, records, device }` |
| `DELETE /v1/account` | | 204, everything on the server is gone |
| `GET /v1/devices` | | `[{ id, name, created, seen, current }]` |
| `DELETE /v1/devices/<id or current>` | | 204, that device is signed out |

Every call but the first two takes `Authorization: Bearer <token>`. Errors come back as `{ error }` with a status: 400 (`email`, `code_wrong`, `code_expired`, `bad_record`…), 401 `signed_out`, 413 (`too_many`, `record_too_big`, `account_full`), 429 `slow_down`, 502 `mail`.

**Sync**: `value` null deletes the key, `base` is the revision the device last saw (0 for a key it never synced). Each pushed key comes back in `written` with its new revision, or in `conflicts` with the server's copy when `base` is stale: the device merges (`S.mergeMatch` for a match) and pushes again from that revision. `changes` holds what changed elsewhere since `since`, 500 at most: while `more` is true, call again from `cursor`. A request that breaks a limit writes nothing.

**Limits**: 256 KB per record, 50 MB per account, 500 records per request, 5 codes an hour per address, 600 requests an hour per IP.

## Run

- Test: `node test/sync-server.test.js` (with the other unit tests).
- Locally: `cd server && DEV_MAIL=1 node main.mjs` prints the codes instead of mailing them.
- Production: the `Dockerfile` here (port 3000, database in `/data`, a volume), with `RESEND_API_KEY` and `MAIL_FROM` (a sender on a domain verified in Resend). Deployed with `deploy-app.mjs` (skill `publier`), build path `server`, redeployed only when `server/` changes.
