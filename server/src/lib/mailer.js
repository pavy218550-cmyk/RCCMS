// Optional e-mail sender. Configured through SMTP_* in .env; if those are blank, e-mail is simply off
// (password-reset codes then go by Telegram only). Nothing here ever throws during normal server start.
import nodemailer from 'nodemailer';

let transporter;
let resolved = false;

function get() {
  if (resolved) return transporter;
  resolved = true;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  if (!host || !user) { transporter = null; return null; }
  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host, port, secure: port === 465,
    auth: { user, pass: process.env.SMTP_PASS || '' },
  });
  return transporter;
}

/** True when SMTP is configured and e-mail can be sent. */
export const mailerReady = () => !!get();

export async function sendMail({ to, subject, text, html }) {
  const t = get();
  if (!t) throw new Error('E-mail is not configured on this server');
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await t.sendMail({ from, to, subject, text, html });
}
