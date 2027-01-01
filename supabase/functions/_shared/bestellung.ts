// Bestellbestätigung mit Vertragsdaten, AGB und Widerrufsbelehrung (§ 312f BGB: auf einem
// dauerhaften Datenträger, ein Link reicht dafür nicht). link = Login-Link bei Kauf ohne Konto.
// deno-lint-ignore-file no-explicit-any
import { extractPlan } from './abo.ts';
import { AGB, alsText, ANBIETER, STAND_AGB, WIDERRUF, type Abschnitt } from './rechtstexte.ts';

const APP_URL = 'https://www.renditly.de/app';
const NAMEN: Record<string, string> = { starter: 'Starter (1 Immobilie)', standard: 'Standard (bis 10 Immobilien)', pro: 'Pro (unbegrenzt viele Immobilien)' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const datum = (sek: number) => new Date(sek * 1000).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' });

export function bestellbestaetigung(abo: any, link: string | null) {
  const preis = abo.items?.data?.[0]?.price;
  const jaehrlich = preis?.recurring?.interval === 'year';
  const betrag = preis?.unit_amount != null
    ? `${(preis.unit_amount / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € inkl. MwSt. ${jaehrlich ? 'pro Jahr' : 'pro Monat'}, vor etwaigen Rabatten` : null;
  const daten: [string, string][] = [
    ['Tarif', `renditly ${NAMEN[extractPlan(abo)] ?? extractPlan(abo)}`],
    ...(betrag ? [['Preis', betrag] as [string, string]] : []),
    ['Vertragsbeginn', datum(abo.start_date ?? abo.created ?? abo.current_period_start)],
    ['Laufzeit', jaehrlich
      ? 'ein Jahr, danach unbefristet. Kündbar zum Ende des ersten Jahres, später jederzeit mit einem Monat Frist.'
      : 'unbefristet, jederzeit zum Ende des bezahlten Monats kündbar.'],
    ['Nächste Abbuchung', datum(abo.current_period_end)],
    ['Vertragspartner', ANBIETER],
    ['Vertragsnummer', abo.id],
  ];
  const zugang = link
    ? `Der Link gilt nur einmal und nur kurze Zeit. Ist er abgelaufen, klicke auf ${APP_URL} auf „Passwort vergessen?“ und vergib ein eigenes Passwort. Damit meldest du dich auch künftig an.`
    : 'Dein Tarif ist freigeschaltet.';
  const rechte = 'Kündigen: https://www.renditly.de/kuendigen · Widerrufen: https://www.renditly.de/widerruf';
  const abschnitte = (l: Abschnitt[]) => l.map((a) => `<p style="margin:14px 0 4px;"><strong>${esc(a.titel)}</strong></p>${a.absaetze.map((t) => `<p style="margin:0 0 6px;">${esc(t)}</p>`).join('')}`).join('');
  return {
    subject: 'Deine Bestellung bei renditly',
    content: `Hallo,\n\ndanke für deine Bestellung. Hiermit bestätigen wir deinen Vertrag.\n\n${daten.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${link ? 'Bei renditly einloggen' : 'Zu renditly'}:\n${link ?? APP_URL}\n\n${zugang}\n\n${rechte}\n\nViele Grüße\nDein renditly-Team\n\n\nWIDERRUFSBELEHRUNG\n\n${alsText(WIDERRUF)}\n\n\nALLGEMEINE GESCHÄFTSBEDINGUNGEN (Stand: ${STAND_AGB})\n\n${alsText(AGB)}`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;color:#1e293b;font-size:15px;line-height:1.6;">
<p>Hallo,</p><p>danke für deine Bestellung. Hiermit bestätigen wir deinen Vertrag.</p>
<table style="font-size:14px;line-height:1.5;margin:16px 0;">${daten.map(([k, v]) => `<tr><td style="color:#64748b;padding:3px 14px 3px 0;vertical-align:top;">${k}</td><td style="padding:3px 0;">${esc(v)}</td></tr>`).join('')}</table>
<a href="${esc(link ?? APP_URL)}" style="display:inline-block;margin:8px 0 16px;padding:12px 24px;background:#5a41e0;color:#ffffff;text-decoration:none;font-weight:700;border-radius:12px;font-size:14px;">${link ? 'Bei renditly einloggen' : 'Zu renditly'}</a>
<p style="font-size:13px;color:#475569;">${esc(zugang)}</p>
<p style="font-size:13px;"><a href="https://www.renditly.de/kuendigen">Vertrag kündigen</a> · <a href="https://www.renditly.de/widerruf">Vertrag widerrufen</a></p>
<p>Viele Grüße<br/>Dein renditly-Team</p>
<div style="font-size:12px;line-height:1.5;color:#475569;border-top:1px solid #e2e8f0;margin-top:28px;padding-top:16px;"><h2 style="font-size:15px;color:#1e293b;">Widerrufsbelehrung</h2>${abschnitte(WIDERRUF)}<h2 style="font-size:15px;color:#1e293b;margin-top:28px;">Allgemeine Geschäftsbedingungen</h2><p>Stand: ${STAND_AGB}</p>${abschnitte(AGB)}</div></div>`,
  };
}
