// ─── Kündigung (§ 312k BGB) und Widerruf (§ 356a BGB) entgegennehmen ─────────
// Reihenfolge ist Absicht: erst festhalten, dann bearbeiten, dann bestätigen. Eine Erklärung
// geht nie verloren, nur weil Stripe oder der Mailserver gerade nicht antwortet.
//
// Ohne Login nutzbar, das verlangt das Gesetz. Deshalb verrät die Antwort an den Browser
// nie, ob es zu einer E-Mail-Adresse einen Vertrag gibt; Details stehen nur in der Mail.
// Automatisch passiert nur das Umkehrbare (Kündigung zum Laufzeitende). Widerrufe mit
// Rückzahlung und fristlose Kündigungen bearbeitet das Team.

// deno-lint-ignore-file no-explicit-any
import { istLaufend } from './abo.ts';

const MAILS_PRO_TAG = 5; // je Adresse: Schutz vor Missbrauch als Mail-Schleuder
const text = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
const zeile = (v: unknown, max: number) => text(v, max).replace(/\s+/g, ' ');
const datum = (d: Date) => d.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' });
const datumUhr = (d: Date) => `${datum(d)}, ${d.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' })} Uhr`;

export type Erklaerung = {
  art: 'kuendigung' | 'widerruf'; name: string; email: string; vertrag: string;
  kuendigungsart: 'ordentlich' | 'ausserordentlich' | null; grund: string; zeitpunkt: string | null;
};

export function pruefeEingabe(b: any): { fehler: string } | { daten: Erklaerung } {
  const art = b?.art;
  if (art !== 'kuendigung' && art !== 'widerruf') return { fehler: 'Unbekannte Erklärung.' };
  const name = zeile(b.name, 120), email = zeile(b.email, 200).toLowerCase();
  if (!name) return { fehler: 'Bitte gib deinen Namen an.' };
  if (!/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(email)) return { fehler: 'Bitte gib eine gültige E-Mail-Adresse an.' };
  const kuendigungsart = art === 'widerruf' ? null : b.kuendigungsart === 'ausserordentlich' ? 'ausserordentlich' : 'ordentlich';
  const grund = kuendigungsart === 'ausserordentlich' ? text(b.grund, 1500) : '';
  if (kuendigungsart === 'ausserordentlich' && !grund) return { fehler: 'Bitte nenne den Grund der fristlosen Kündigung.' };
  const zeitpunkt = art === 'kuendigung' && /^\d{4}-\d{2}-\d{2}$/.test(b.zeitpunkt ?? '') ? b.zeitpunkt : null;
  return { daten: { art, name, email, vertrag: zeile(b.vertrag, 200) || 'renditly-Abo', kuendigungsart, grund, zeitpunkt } };
}

const plusEinMonat = (d: Date) => {
  const x = new Date(d); const tag = x.getUTCDate();
  x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(Math.min(tag, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()));
  return x;
};

// Frühestes Ende (AGB Ziffer 6): Ende des bezahlten Zeitraums; bei Jahreszahlung nach dem
// ersten Jahr höchstens ein Monat Frist (§ 309 Nr. 9 BGB).
export function fruehestesEnde(abo: any, jetzt: Date): { ende: Date; vorPeriodenende: boolean } {
  const periodenende = new Date(abo.current_period_end * 1000);
  const jaehrlich = abo.items?.data?.[0]?.price?.recurring?.interval === 'year';
  const verlaengert = abo.current_period_start - (abo.start_date ?? abo.created) > 300 * 86400;
  const mitFrist = plusEinMonat(jetzt);
  return jaehrlich && verlaengert && mitFrist < periodenende
    ? { ende: mitFrist, vorPeriodenende: true } : { ende: periodenende, vorPeriodenende: false };
}

async function laufendeAbosZu(stripe: any, email: string) {
  const kunden = await stripe.customers.list({ email, limit: 100 });
  const gefunden: any[] = [];
  for (const k of kunden.data) gefunden.push(...(await stripe.subscriptions.list({ customer: k.id, limit: 100 })).data.filter(istLaufend));
  return gefunden;
}

export async function verarbeiteErklaerung(
  { stripe, supabase, sendeMail, team, jetzt = new Date() }:
  { stripe: any; supabase: any; sendeMail: (m: any) => Promise<void>; team: string[]; jetzt?: Date },
  d: Erklaerung,
) {
  const eingang = jetzt;
  // 1. Festhalten
  const { count } = await supabase.from('vertragserklaerungen').select('id', { count: 'exact', head: true })
    .eq('email', d.email).gte('eingegangen_am', new Date(eingang.getTime() - 86400000).toISOString());
  const { data: satz, error } = await supabase.from('vertragserklaerungen').insert({
    art: d.art, name: d.name, email: d.email, vertrag: d.vertrag, kuendigungsart: d.kuendigungsart,
    grund: d.grund || null, gewuenscht_zum: d.zeitpunkt, eingegangen_am: eingang.toISOString(),
  }).select('id').single();
  if (error) console.error('Erklärung nicht gespeichert:', error.message);

  // 2. Bearbeiten
  let ergebnis = '', intern = '', erledigt = false;
  try {
    const abos = await laufendeAbosZu(stripe, d.email);
    intern = abos.length ? `Laufende Abos zur Adresse: ${abos.map((a) => `https://dashboard.stripe.com/subscriptions/${a.id}`).join(' , ')}` : 'Zu dieser Adresse wurde kein laufendes Abo gefunden. Bitte von Hand suchen.';
    if (d.art === 'kuendigung' && d.kuendigungsart === 'ordentlich' && abos.length === 1) {
      const abo = abos[0];
      const { ende, vorPeriodenende } = fruehestesEnde(abo, eingang);
      const wunschSpaeter = d.zeitpunkt && d.zeitpunkt > ende.toISOString().slice(0, 10);
      if (!wunschSpaeter) {
        await stripe.subscriptions.update(abo.id, vorPeriodenende
          ? { cancel_at: Math.floor(ende.getTime() / 1000), proration_behavior: 'none' }
          : { cancel_at_period_end: true });
        erledigt = !vorPeriodenende;
        ergebnis = `Dein Vertrag endet am ${datum(ende)}. Bis dahin kannst du deinen Tarif weiter nutzen, danach wird nichts mehr abgebucht.`
          + (vorPeriodenende ? ' Den zu viel gezahlten Betrag erstatten wir dir anteilig.' : '')
          + ' Du hast das nicht veranlasst? Dann antworte einfach auf diese E-Mail, wir machen es rückgängig.';
        intern += `\nAutomatisch gekündigt zum ${datum(ende)}.` + (vorPeriodenende ? ' ACHTUNG: anteilige Erstattung in Stripe auslösen.' : '');
      }
    }
  } catch (err) {
    console.error('Erklärung nicht automatisch bearbeitet:', err);
    intern += '\nAutomatische Bearbeitung fehlgeschlagen, bitte von Hand erledigen.';
  }
  if (!ergebnis) {
    ergebnis = d.art === 'widerruf'
      ? 'Wir prüfen deinen Widerruf und melden uns. Ist er fristgerecht, erstatten wir dir alle Zahlungen spätestens 14 Tage nach Eingang auf demselben Weg, auf dem du bezahlt hast.'
      : `Dein Vertrag soll ${d.zeitpunkt ? `zum ${datum(new Date(d.zeitpunkt + 'T12:00:00Z'))}` : d.kuendigungsart === 'ausserordentlich' ? 'fristlos' : 'zum frühestmöglichen Zeitpunkt'} enden. Wir bearbeiten deine Kündigung und melden uns.`;
  }

  // 3. Bestätigen — Inhalt, Datum und Uhrzeit des Eingangs
  const titel = d.art === 'widerruf' ? 'Widerruf' : 'Kündigung';
  const inhalt = [
    `Erklärung: ${d.art === 'widerruf' ? 'Hiermit widerrufe ich meinen Vertrag.' : d.kuendigungsart === 'ausserordentlich' ? 'Hiermit kündige ich meinen Vertrag außerordentlich (fristlos).' : 'Hiermit kündige ich meinen Vertrag ordentlich.'}`,
    `Vertrag: ${d.vertrag}`, `Name: ${d.name}`, `E-Mail: ${d.email}`,
    ...(d.art === 'kuendigung' ? [`Gewünschtes Vertragsende: ${d.zeitpunkt ? datum(new Date(d.zeitpunkt + 'T12:00:00Z')) : d.kuendigungsart === 'ausserordentlich' ? 'sofort' : 'zum frühestmöglichen Zeitpunkt'}`] : []),
    ...(d.grund ? [`Grund: ${d.grund}`] : []),
    `Eingegangen am: ${datumUhr(eingang)}`,
    ...(satz?.id ? [`Vorgangsnummer: ${satz.id}`] : []),
  ].join('\n');

  let mailOk = false;
  if ((count ?? 0) < MAILS_PRO_TAG) {
    try {
      await sendeMail({ to: d.email, subject: `Eingangsbestätigung: ${titel} deines renditly-Vertrags`,
        content: `Hallo,\n\nwir haben deine Erklärung erhalten.\n\n${inhalt}\n\n${ergebnis}\n\nViele Grüße\nDein renditly-Team\nImmoBros GbR, An der Hülling 6, 93047 Regensburg` });
      mailOk = true;
    } catch (err) { console.error('Eingangsbestätigung nicht verschickt:', err); }
    try {
      await sendeMail({ to: team, subject: `${erledigt ? '' : 'ZU ERLEDIGEN: '}${titel} von ${d.email}`,
        content: `${inhalt}\n\n${intern}\n\nEingangsbestätigung an den Kunden: ${mailOk ? 'verschickt' : 'NICHT verschickt, bitte von Hand senden'}` });
    } catch (err) {
      console.error('Team nicht benachrichtigt:', err);
      // Weder gespeichert noch jemand informiert: dann darf der Kunde keinen Erfolg sehen
      if (error && !mailOk) throw new Error('Erklärung konnte nicht entgegengenommen werden');
    }
  } else if (error) throw new Error('Erklärung konnte nicht entgegengenommen werden');
  if (satz?.id) await supabase.from('vertragserklaerungen').update({ erledigt, bestaetigung_verschickt: mailOk }).eq('id', satz.id);
  return { titel, inhalt, mailOk };
}
