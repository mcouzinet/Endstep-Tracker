// Starts the sync server. Environment: PORT, DB_PATH, RESEND_API_KEY and MAIL_FROM (the sign-in codes go out through
// Resend). DEV_MAIL=1 prints the codes instead of sending them: local tests only, never in production.
import { createApp } from './app.mjs'

const { PORT = 3000, DB_PATH = 'sync.db', RESEND_API_KEY, MAIL_FROM, DEV_MAIL } = process.env

const TEXT = {
  en: (code) => ({ subject: `${code} is your Endstep Tracker code`,
    text: `Your Endstep Tracker sign-in code: ${code}\n\nIt expires in 15 minutes. If you did not ask for it, ignore this e-mail.` }),
  fr: (code) => ({ subject: `${code} est ton code Endstep Tracker`,
    text: `Ton code de connexion Endstep Tracker : ${code}\n\nIl expire dans 15 minutes. Si tu ne l'as pas demandé, ignore cet e-mail.` }),
}

async function sendCode(email, code, lang) {
  if (DEV_MAIL === '1') return console.log(`code for ${email}: ${code}`)
  if (!RESEND_API_KEY || !MAIL_FROM) throw new Error('RESEND_API_KEY and MAIL_FROM are needed to send codes')
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: MAIL_FROM, to: email, ...TEXT[lang](code) }),
  })
  if (!r.ok) throw new Error(`Resend: ${r.status}`)
}

createApp({ dbPath: DB_PATH, sendCode }).listen(PORT, () => console.log(`sync server on port ${PORT}`))
