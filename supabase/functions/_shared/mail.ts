// ─── E-Mail-Versand über den vorhandenen SMTP-Zugang (all-inkl) ──────────────
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

// Wer im Team Kündigungen und Widerrufe bekommt (gleiche Liste wie new-user-notification)
export const TEAM_EMAILS = ['maxkammel21@gmail.com', 'kammelmax@icloud.com', 'david@davidschmidbauer.com'];

export async function sendeMail(m: { to: string | string[]; subject: string; content: string; html?: string }) {
  const host = Deno.env.get('SMTP_HOST');
  const port = Number(Deno.env.get('SMTP_PORT') || '587');
  const user = Deno.env.get('SMTP_USER');
  const pass = Deno.env.get('SMTP_PASS');
  if (!host || !user || !pass) throw new Error('SMTP nicht konfiguriert');
  const client = new SMTPClient({
    connection: { hostname: host, port, tls: port === 465, auth: { username: user, password: pass } },
  });
  try {
    await client.send({ from: Deno.env.get('SMTP_FROM') || user, ...m });
  } finally {
    try { await client.close(); } catch { /* Verbindung war schon zu */ }
  }
}
