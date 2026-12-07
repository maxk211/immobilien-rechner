// Kontoabgleich — vergleicht Buchungen aus dem Kontoauszug mit dem, was im Objekt hinterlegt ist,
// und macht VORSCHLÄGE. Übernommen wird nur, was der Nutzer ausdrücklich bestätigt (anwenden()).
//
// Geschrieben wird ausschließlich über die bestehenden Quellen:
//   Mieteingänge      → immo.mietEingaenge / wohnungen[i].mietEingaenge (mit konto-ID gegen Doppelte)
//   Miete             → immo.mietAnpassungen (setzeMietanpassung)
//   Kosten mit Verlauf→ immo.mietAnpassungen (Eintrag { datum, [feld]: wert }, auch rückwirkend)
//   Kosten ohne Verlauf (Grundsteuer, Versicherung, Arbitrage-Nebenkosten, MFH-Hauskosten) → das Feld selbst
// So steht jede Zahl weiter nur an einer Stelle.

import { zahl } from './zahlen.js';
import { mietZeilen, setzeMietanpassung, hatJahreswerte, jahreswerteUebernehmen } from './mietverlauf.js';
import { berechneMietStatusFuerMonat } from './miete.js';
import { weMieteImMonat, weVermietetImMonat, hauskostenVon } from './mfh.js';
import { darlehensVerlauf, hatDarlehen } from './darlehen.js';
import { istUmbuchung } from './kontoimport.js';

// ── Kategorien ────────────────────────────────────────────────────────────────
export const KATEGORIEN = {
  miete:        { label: 'Mieteingang', ein: true },
  hauptmiete:   { label: 'Miete an Vermieter', muster: /\bmiete\b|warmmiete|kaltmiete|mietzahlung/ },
  hausgeld:     { label: 'Hausgeld', muster: /hausgeld|wohngeld|eigent(ue|ü)mergemeinschaft|\bweg\b.{0,40}(hausgeld|vorschuss|wirtschaftsplan)|hausverwaltung|wirtschaftsplan/ },
  verwaltung:   { label: 'Verwaltung (SEV)', muster: /sondereigentumsverwaltung|\bsev\b|mietverwaltung|mietsonderverwaltung/ },
  rundfunk:     { label: 'Rundfunkbeitrag (GEZ)', muster: /rundfunk|beitragsservice|ard\W*zdf|\bgez\b/ },
  internet:     { label: 'Internet / WLAN', muster: /telekom|vodafone|\bo2\b|telefonica|1\s?&\s?1|1und1|congstar|pyur|unitymedia|netcologne|m-net|glasfaser|kabel deutschland|\bdsl\b|internet|wlan/ },
  strom:        { label: 'Strom', muster: /strom|stadtwerke|vattenfall|e\.on|\beon energie|enbw|yello|lichtblick|tibber|octopus energy|ostrom|eprimo|naturstrom|rheinenergie|mainova|\bswm\b/ },
  heizung:      { label: 'Heizung / Gas', muster: /\bgas\b|erdgas|fernw(ae|ä)rme|heiz(oe|ö)l|heizung|w(ae|ä)rmelieferung/ },
  grundsteuer:  { label: 'Grundsteuer', muster: /grundsteuer|grundbesitzabgabe|grundabgabe|(stadt|gemeinde|kreis)kasse.{0,60}\bgrund|\bgrund.{0,60}(stadt|gemeinde|kreis)kasse/ },
  versicherung: { label: 'Gebäudeversicherung', muster: /geb(ae|ä)udeversicherung|wohngeb(ae|ä)ude|haus- und grund|grundbesitzer|haus- und grundbesitzerhaftpflicht|vermieterrechtsschutz|mietausfall/ },
  kredit:       { label: 'Kreditrate', muster: /darlehen|annuit|tilgung|baufinanz|immobilienkredit|kreditrate|\bkredit\b/ },
  ignorieren:   { label: 'Gehört nicht zum Objekt' },
};

// Welche Kategorie wohin schreibt — je Objektart
const ZIELE = {
  kaufimmobilie: {
    hausgeld: { feld: 'hausgeld', datiert: true },
    verwaltung: { feld: 'verwaltung', datiert: true },
    rundfunk: { feld: 'rundfunk', datiert: true },
    internet: { feld: 'internet', datiert: true },
    strom: { feld: 'strom', datiert: true },
    heizung: { feld: 'heizung', datiert: true },
    grundsteuer: { feld: 'grundsteuerMonat', jaehrlich: true },
    versicherung: { feld: 'versicherungMonat', jaehrlich: true },
  },
  mietimmobilie: {
    hauptmiete: { feld: 'eigeneWarmmiete', datiert: true },
    strom: { feld: 'arbitrageStrom' },
    internet: { feld: 'arbitrageInternet' },
    rundfunk: { feld: 'arbitrageGEZ', standard: 18.36 },
    heizung: { feld: 'arbitrageHeizung' },
  },
  mehrfamilienhaus: {
    verwaltung: { pfad: ['hauskosten', 'hausverwaltung'] },
    strom: { pfad: ['hauskosten', 'strom'] },
    internet: { pfad: ['hauskosten', 'internet'] },
    grundsteuer: { pfad: ['hauskosten', 'grundsteuer'], jaehrlich: true },
    versicherung: { pfad: ['hauskosten', 'versicherung'], jaehrlich: true },
  },
};
// Diese Zahlungen hat fast jeder privat (eigene Wohnung). Bei Eigentumswohnung und Mehrfamilienhaus
// nur vergleichen, wenn für das Objekt schon ein Wert hinterlegt ist — sonst entscheidet der Nutzer selbst.
const OFT_PRIVAT = ['rundfunk', 'internet', 'strom', 'heizung'];
const typVon = (immo) => (immo?.immobilienTyp === 'mehrfamilienhaus' ? 'mehrfamilienhaus' : immo?.immobilienTyp === 'mietimmobilie' ? 'mietimmobilie' : 'kaufimmobilie');

// Kategorien, die man bei dieser Objektart von Hand zuordnen kann
export function kategorienFuer(immo) {
  const typ = typVon(immo);
  const liste = [['miete', KATEGORIEN.miete.label]];
  if (typ === 'mehrfamilienhaus') {
    liste.length = 0;
    (immo.wohnungen || []).forEach((w, i) => liste.push([`miete:${i}`, `Miete ${w.name || `WE ${i + 1}`}${w.mieterName ? ` (${w.mieterName})` : ''}`]));
  }
  Object.keys(ZIELE[typ]).forEach(k => { if (!liste.some(([x]) => x === k)) liste.push([k, KATEGORIEN[k].label]); });
  if (typ !== 'mietimmobilie') liste.push(['kredit', KATEGORIEN.kredit.label]);
  liste.push(['ignorieren', KATEGORIEN.ignorieren.label]);
  return liste;
}

// ── Hilfen ────────────────────────────────────────────────────────────────────
const text = (b) => ` ${b.name || ''} ${b.zweck || ''} `.toLowerCase().replace(/\s+/g, ' ');
const nurBuchstaben = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export const regelMuster = (b) => (b.iban ? b.iban : nurBuchstaben(b.name || b.zweck).slice(0, 40));
const regelPasst = (r, b) => {
  if (r.buchung) return r.buchung === b.id;                       // nur diese eine Zahlung
  if (r.von && b.datum < r.von) return false;                     // Zeitraum
  if (r.bis && b.datum > r.bis) return false;
  return r.muster.length >= 15 && /^[A-Z]{2}\d/.test(r.muster) ? b.iban === r.muster : ` ${nurBuchstaben(b.name + ' ' + b.zweck)} `.includes(r.muster);
};
export const regelKey = (r) => `${r.muster}|${r.buchung || ''}|${r.von || ''}|${r.bis || ''}`;
const mk = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const mitte = (y, m) => new Date(y, m - 1, 15, 12);
const r2 = (x) => Math.round(x * 100) / 100;
const eur = (x) => `${(Math.round(x * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const monatName = (key) => { const [y, m] = key.split('-').map(Number); return `${MONATE[m - 1]} ${y}`; };
const STOPP = new Set(['herr', 'frau', 'und', 'gbr', 'mbh', 'gmbh', 'familie', 'eheleute', 'miete', 'dr']);
const namensTeile = (name) => nurBuchstaben(name).split(' ').filter(t => t.length >= 3 && !STOPP.has(t));
// Namensteil als ganzes Wort (sonst träfe „Anh“ auch „Anhang“)
const enthaeltWort = (b, teil) => ` ${nurBuchstaben(`${b.name} ${b.zweck}`)} `.includes(` ${teil} `);

// Monat, für den eine Mietzahlung gilt: im Verwendungszweck genannt, sonst Zahlungsdatum
// (ab dem 25. zählt sie für den Folgemonat — Miete wird im Voraus gezahlt).
export function mietMonat(b) {
  const z = ` ${nurBuchstaben(b.zweck)} `;
  const y0 = +b.datum.slice(0, 4);
  let m = z.match(/\b(0?[1-9]|1[0-2])\s(20\d\d)\b/) || String(b.zweck || '').match(/\b(0?[1-9]|1[0-2])[./-](20\d\d)\b/);
  if (m) return mk(+m[2], +m[1]);
  m = String(b.zweck || '').match(/\b(20\d\d)-(0[1-9]|1[0-2])\b/);
  if (m) return mk(+m[1], +m[2]);
  const mn = ['januar', 'februar', 'maerz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
  for (let i = 0; i < 12; i++) {
    const t = z.match(new RegExp(`\\b${mn[i]}\\s?(20\\d\\d)?\\b`));
    if (t) {
      let y = t[1] ? +t[1] : y0;
      if (!t[1] && i === 0 && +b.datum.slice(5, 7) === 12) y = y0 + 1;
      return mk(y, i + 1);
    }
  }
  const d = new Date(b.datum + 'T12:00:00');
  if (d.getDate() >= 25) d.setMonth(d.getMonth() + 1, 1);
  return mk(d.getFullYear(), d.getMonth() + 1);
}

// Hinterlegter Monatswert eines Felds zu einem Stichtag (gleiche Regel wie Cashflow/Steuer:
// alter Jahreswert hat Vorrang, sonst Basiswert + datierte Anpassungen)
export function hinterlegt(immo, ziel, datum) {
  if (ziel.pfad) return zahl(hauskostenVon(immo)[ziel.pfad[1]]);
  const feld = ziel.feld;
  if (ziel.datiert) {
    const hist = (immo.mietHistorie || {})[String(datum.getFullYear())]?.[feld];
    if (hist != null && hist !== '') return zahl(hist);
    let w = zahl(immo[feld]);
    [...(immo.mietAnpassungen || [])].filter(a => a && a.datum && a[feld] != null && a[feld] !== '')
      .sort((a, b) => new Date(a.datum) - new Date(b.datum))
      .forEach(a => { if (new Date(a.datum) <= datum) w = zahl(a[feld]); });
    return w;
  }
  return immo[feld] == null || immo[feld] === '' ? (ziel.standard ?? 0) : zahl(immo[feld]);
}

function sollMieteETW(immo, y, m) {
  const d = mitte(y, m);
  const z = mietZeilen(immo).filter(r => r.d <= d);
  const kalt = z.length ? z[z.length - 1].neu : (mietZeilen(immo)[0]?.alt ?? zahl(immo.kaltmiete));
  const nk = (immo.vermietungsmodell || 'kaltmiete') === 'kaltmiete_nk' ? zahl(immo.nebenkostenVomMieter) : 0;
  return { kalt, nk, soll: kalt + nk };
}
function sollMieteArbitrage(immo, y, m) {
  const d = mitte(y, m);
  let u = zahl(immo.untermieteProZimmer);
  [...(immo.mietAnpassungen || [])].filter(a => a && a.datum && a.untermieteProZimmer != null && a.untermieteProZimmer !== '')
    .sort((a, b) => new Date(a.datum) - new Date(b.datum)).forEach(a => { if (new Date(a.datum) <= d) u = zahl(a.untermieteProZimmer); });
  return { kalt: u * zahl(immo.anzahlZimmerVermietet), nk: 0, soll: u * zahl(immo.anzahlZimmerVermietet) };
}

// ── Adressen: Gehört eine Zahlung zu einem ANDEREN Objekt? ──────────────────
// „Miete Pielmühlerstraße 36“ oder „Strom / Würmstr. 7“ auf dem Konto von Objekt „Amperstraße“
// gehört nicht zu diesem Objekt. Verglichen wird der Wortstamm vor „straße/str./gasse/weg …“.
const ohneUmlaut = (s) => String(s || '').toLowerCase()
  .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
  .replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
export function strassen(s) {
  const t = ohneUmlaut(s);
  const out = new Set();
  const re = /([a-z]{3,})[\s-]?(strasse|strase|str\b|str\.|gasse|weg\b|platz|allee|ring\b|damm\b|ufer\b)/g;
  let m;
  while ((m = re.exec(t))) out.add(m[1]);
  return out;
}

// ── Kategorie einer Buchung ───────────────────────────────────────────────────
// Rückgabe: { kategorie } oder { kategorie: null, vermutet } (→ „Weitere Buchungen“, Nutzer entscheidet)
export function kategorisiere(b, ctx) {
  const rang = (r) => (r.buchung ? 0 : (r.von || r.bis) ? 1 : 2);
  const regel = [...(ctx.regeln || [])].sort((x, y) => rang(x) - rang(y)).find(r => regelPasst(r, b));
  if (regel) return { kategorie: regel.kategorie, perRegel: true };
  const t = text(b);
  // Nennt die Buchung eine Straße, die nicht zu diesem Objekt gehört → anderes Objekt
  if (ctx.eigeneStrassen?.size) {
    const genannt = [...strassen(`${b.name} ${b.zweck}`)];
    if (genannt.length && !genannt.some(x => ctx.eigeneStrassen.has(x))) {
      const fremd = (ctx.andereObjekte || []).find(o => genannt.some(x => o.strassen.has(x)));
      return { kategorie: null, vermutet: 'anderesObjekt', objektName: fremd?.name || null };
    }
  }
  if (b.betrag > 0) {
    const mietWort = /\bmiete\b|kaltmiete|warmmiete|mietzahlung|untermiete|nk[- ]?vorauszahlung/.test(t);
    if (ctx.typ === 'mehrfamilienhaus') {
      const idx = ctx.wohnungsMieter.findIndex(x => (x.iban && x.iban === b.iban) || x.teile.some(p => enthaeltWort(b, p)));
      if (idx >= 0) return { kategorie: `miete:${ctx.wohnungsMieter[idx].idx}` };
      return { kategorie: null, vermutet: mietWort ? 'miete' : null };
    }
    const namentlich = ctx.mieter.some(x => (x.iban && x.iban === b.iban) || x.teile.some(p => enthaeltWort(b, p)));
    if (namentlich) return { kategorie: 'miete' };
    // Nur „Miete“ im Zweck, ohne Name/IBAN: bei mehreren Objekten nicht raten — und nur, wenn der Betrag passt
    if (mietWort) {
      const soll = ctx.sollMiete ? ctx.sollMiete(b) : 0;
      const passt = soll > 0 && Math.abs(b.betrag - soll) <= Math.max(5, soll * 0.1);
      if (ctx.kontoGewaehlt || (!ctx.mehrereObjekte && passt)) return { kategorie: 'miete' };
      return { kategorie: null, vermutet: 'miete' };
    }
    return { kategorie: null };
  }
  // Kreditrate: Stichwort — oder Name der Bank UND Betrag ≈ hinterlegte Rate (sonst zählt jede Buchung bei der Hausbank)
  if (KATEGORIEN.kredit.muster.test(t)) return { kategorie: 'kredit' };
  if (ctx.kreditMuster && ctx.kreditMuster.test(t) && ctx.rateAm) {
    const rate = ctx.rateAm(b.datum);
    if (rate > 0 && Math.abs(Math.abs(b.betrag) - rate) <= Math.max(2, rate * 0.03)) return { kategorie: 'kredit' };
  }
  for (const k of ['rundfunk', 'hausgeld', 'verwaltung', 'grundsteuer', 'internet', 'heizung', 'strom', 'versicherung', 'hauptmiete']) {
    if (k === 'hauptmiete' && (ctx.typ !== 'mietimmobilie' || /(ue|ü|u)berzahlung|erstattung|r(ue|ü|u)ckzahlung|kaution|gutschrift/.test(t))) continue;
    if (!KATEGORIEN[k].muster.test(t)) continue;
    let kat = k;
    if (ctx.typ === 'mehrfamilienhaus' && k === 'hausgeld') kat = 'verwaltung';
    if (ctx.typ !== 'mietimmobilie' && OFT_PRIVAT.includes(kat) && !ctx.hinterlegtJemals(kat)) return { kategorie: null, vermutet: kat };
    if (!ZIELE[ctx.typ][kat] && kat !== 'kredit') return { kategorie: null, vermutet: kat };
    return { kategorie: kat };
  }
  return { kategorie: null };
}

// Monatswert aus Zahlungen (vierteljährlich gezahlter Rundfunkbeitrag → ÷ 3 usw.)
function monatswerte(liste, kategorie) {
  const proMonat = new Map();
  liste.forEach(b => { const k = b.datum.slice(0, 7); proMonat.set(k, (proMonat.get(k) || 0) + Math.abs(b.betrag)); });
  const monate = [...proMonat.keys()].sort();
  const idx = (k) => { const [y, m] = k.split('-').map(Number); return y * 12 + m - 1; };
  return monate.map((k, i) => {
    let luecke = i < monate.length - 1 ? idx(monate[i + 1]) - idx(k) : (i > 0 ? idx(k) - idx(monate[i - 1]) : (kategorie === 'rundfunk' ? 3 : 1));
    luecke = [1, 2, 3, 6, 12].reduce((best, x) => (Math.abs(x - luecke) < Math.abs(best - luecke) ? x : best), 1);
    return { monat: k, betrag: r2(proMonat.get(k)), luecke, monatlich: r2(proMonat.get(k) / luecke) };
  });
}

// Einmalzahlungen erkennen:
//  · mehrere Buchungen im selben Monat → die, die nicht zum üblichen Betrag passen
//  · ein einzelner Monat, der zwischen zwei gleich hohen Monaten deutlich abweicht
// Serie = gleicher Empfänger + gleiche Vertrags-/Kundennummer (z. B. zwei Stromzähler beim selben Versorger)
export function serieVon(b) {
  const nr = (String(b.zweck || '').match(/\b\d{6,}\b/) || [''])[0];
  return `${nurBuchstaben(b.name).slice(0, 30)}|${nr}`;
}
export function einmalzahlungenTrennen(liste) {
  const serien = {};
  (liste || []).forEach(b => { const k = serieVon(b); (serien[k] = serien[k] || []).push(b); });
  // Nacheinander statt gleichzeitig (z. B. Verwalterwechsel) → eine Serie
  const ks = Object.keys(serien);
  const mon = (k) => new Set(serien[k].map(b => b.datum.slice(0, 7)));
  const nrVon = (k) => k.split('|')[1];
  // Verschiedene Vertragsnummern = verschiedene Verträge; sonst nur parallel, wenn beide im selben Monat zahlen
  const ueberlappt = ks.some((a, i) => ks.some((c, j) => j > i && ((nrVon(a) && nrVon(c) && nrVon(a) !== nrVon(c)) || [...mon(a)].filter(x => mon(c).has(x)).length >= 1)));
  if (ks.length > 1 && ueberlappt) {
    const teile = Object.values(serien).map(einmalzahlungenEinzeln);
    return { regulaer: teile.flatMap(t => t.regulaer).sort((a, b) => (a.datum < b.datum ? -1 : 1)), einmal: teile.flatMap(t => t.einmal) };
  }
  return einmalzahlungenEinzeln(liste || []);
}
function einmalzahlungenEinzeln(liste) {
  const sortiert = [...liste].sort((a, b) => (a.datum < b.datum ? -1 : 1));
  const betraege = sortiert.map(b => r2(Math.abs(b.betrag)));
  const haeufig = {};
  betraege.forEach(x => { haeufig[x] = (haeufig[x] || 0) + 1; });
  const ueblich = Object.entries(haeufig).filter(([, n]) => n >= 2).map(([x]) => Number(x));
  const einmal = [];
  let regulaer = [];
  const proMonat = {};
  sortiert.forEach(b => { (proMonat[b.datum.slice(0, 7)] = proMonat[b.datum.slice(0, 7)] || []).push(b); });
  Object.values(proMonat).forEach(bs => {
    if (bs.length > 1 && ueblich.length) {
      const nah = (b) => Math.min(...ueblich.map(u => Math.abs(Math.abs(b.betrag) - u)));
      const behalte = [...bs].sort((a, b) => nah(a) - nah(b))[0];
      bs.forEach(b => (b === behalte ? regulaer.push(b) : einmal.push({ monat: b.datum.slice(0, 7), datum: b.datum, betrag: Math.abs(b.betrag), name: b.name, zweck: b.zweck })));
    } else regulaer.push(...bs);
  });
  regulaer.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  // Ausreißer zwischen zwei gleichen Monaten (z. B. 290 · 890 · 290): Differenz ist die Einmalzahlung
  const monate = [...new Set(regulaer.map(b => b.datum.slice(0, 7)))].sort();
  const summe = (k) => r2(regulaer.filter(b => b.datum.startsWith(k)).reduce((s, b) => s + Math.abs(b.betrag), 0));
  for (let i = 1; i + 1 < monate.length; i++) {
    const v = summe(monate[i - 1]), x = summe(monate[i]), n = summe(monate[i + 1]);
    if (Math.abs(v - n) <= 0.5 && x - v > Math.max(1, v * 0.02)) {
      const b = regulaer.find(r => r.datum.startsWith(monate[i]));
      einmal.push({ monat: monate[i], datum: b?.datum, betrag: r2(x - v), name: b?.name, zweck: b?.zweck });
      regulaer = regulaer.map(r => (r === b ? { ...r, betrag: -v } : r));
    }
  }
  return { regulaer, einmal: einmal.filter(e => Math.abs(e.betrag) > 0.5) };
}

// ── Abgleich ──────────────────────────────────────────────────────────────────
// optionen: { mieter: [{ name, iban }], jahr: 2025 | null, regeln, abgelehnt: [key], heute }
export function abgleich(immo, alleBuchungen, optionen = {}) {
  const typ = typVon(immo);
  const heute = optionen.heute || new Date();
  const regeln = optionen.regeln || immo.kontoAbgleich?.regeln || [];
  const abgelehnt = new Set(optionen.abgelehnt || immo.kontoAbgleich?.abgelehnt || []);
  const jahr = optionen.jahr || null;
  let buchungen = (alleBuchungen || []).filter(b => !jahr || b.datum.startsWith(String(jahr)));
  const ergebnis = { vorschlaege: [], abgelehnt: [], passt: [], hinweise: [], unzugeordnet: [], zuordnung: {}, umbuchungen: 0, rueckbuchungen: 0 };
  // Umbuchungen zwischen eigenen Unterkonten (z. B. N26 Spaces) sind weder Miete noch Kosten
  if ((optionen.kontoNamen || []).length) {
    const vorher = buchungen.length;
    buchungen = buchungen.filter(b => !istUmbuchung(b, optionen.kontoNamen));
    ergebnis.umbuchungen = vorher - buchungen.length;
  }
  // Rückbuchung: Lastschrift und Gutschrift gleicher Höhe an denselben Empfänger innerhalb von 10 Tagen heben sich auf
  {
    const weg = new Set();
    buchungen.forEach(a => {
      if (a.betrag >= 0 || weg.has(a.id)) return;
      const g = buchungen.find(b => !weg.has(b.id) && b.betrag === -a.betrag && nurBuchstaben(b.name) === nurBuchstaben(a.name)
        && Math.abs(new Date(b.datum) - new Date(a.datum)) <= 10 * 864e5);
      if (g) { weg.add(a.id); weg.add(g.id); }
    });
    if (weg.size) {
      ergebnis.rueckbuchungen = weg.size / 2;
      buchungen = buchungen.filter(b => !weg.has(b.id));
    }
  }
  if (!buchungen.length) return ergebnis;
  const von = buchungen[0].datum.slice(0, 7), bis = buchungen[buchungen.length - 1].datum.slice(0, 7);
  ergebnis.zeitraum = { von, bis };

  const institute = [
    ...(immo.finanzierungsphasen || []).map(p => p.kreditinstitut),
    ...(immo.weitereDarlehen || []).flatMap(d => [d.name, ...(d.phasen || []).map(p => p.kreditinstitut)]),
  ].map(nurBuchstaben).filter(s => s && s.length >= 3 && !/^darlehen/.test(s));
  const ctx = {
    typ, regeln,
    mieter: (optionen.mieter || []).map(m => ({ iban: String(m.iban || '').replace(/\s/g, '').toUpperCase(), teile: namensTeile(m.name) })).filter(m => m.iban || m.teile.length),
    wohnungsMieter: (immo.wohnungen || []).map((w, i) => ({ idx: i, iban: String(w.mieterIban || '').replace(/\s/g, '').toUpperCase(), teile: namensTeile(w.mieterName) })).filter(x => x.iban || x.teile.length),
    kreditMuster: institute.length ? new RegExp(institute.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')) : null,
    // Hat der Nutzer das Unterkonto (Space) dieses Objekts gewählt, gehört „Miete …“ darauf zu diesem Objekt
    kontoGewaehlt: !!optionen.kontoGewaehlt,
    mehrereObjekte: !optionen.kontoGewaehlt && (!!optionen.mehrereObjekte || (optionen.objekte || []).filter(o => o && o.id !== immo.id && o.aktiv !== false).length > 0),
    eigeneStrassen: strassen(`${immo.adresse || ''} ${immo.name || ''} ${(immo.wohnungen || []).map(w => w.name).join(' ')}`),
    andereObjekte: (optionen.objekte || []).filter(o => o && o.id !== immo.id).map(o => ({ name: o.name, strassen: strassen(`${o.adresse || ''} ${o.name || ''}`) })),
    rateAm: hatDarlehen(immo) ? (d) => { const [y, m] = d.split('-').map(Number); return r2(darlehensVerlauf(immo, mitte(y, m))?.rateHeute || 0); } : null,
    sollMiete: typ === 'mehrfamilienhaus' ? null : (b) => { const [y, m] = mietMonat(b).split('-').map(Number); return (typ === 'mietimmobilie' ? sollMieteArbitrage(immo, y, m) : sollMieteETW(immo, y, m)).soll; },
    hinterlegtJemals: (kat) => {
      const ziel = ZIELE[typ][kat];
      if (!ziel) return false;
      if (ziel.pfad) return zahl(hauskostenVon(immo)[ziel.pfad[1]]) > 0;
      if (zahl(immo[ziel.feld]) > 0) return true;
      if ((immo.mietAnpassungen || []).some(a => zahl(a?.[ziel.feld]) > 0)) return true;
      return Object.values(immo.mietHistorie || {}).some(e => zahl(e?.[ziel.feld]) > 0);
    },
  };

  const nachKat = {};
  buchungen.forEach(b => {
    const { kategorie, perRegel, vermutet, objektName } = kategorisiere(b, ctx);
    ergebnis.zuordnung[b.id] = kategorie;
    if (!kategorie) { ergebnis.unzugeordnet.push({ ...b, vermutet: vermutet || null, objektName: objektName || null, mieteVermutet: vermutet === 'miete' }); return; }
    if (kategorie === 'ignorieren') return;
    (nachKat[kategorie] = nachKat[kategorie] || []).push({ ...b, perRegel });
  });

  // Zweiter Durchgang: gleiche IBAN (bzw. bei Ausgaben gleicher Empfänger) wie eine schon erkannte
  // Buchung → gleiche Kategorie. So zählt z. B. die Miete ohne Verwendungszweck vom selben Konto mit.
  const proIban = {}, proEmpfaenger = {};
  Object.entries(nachKat).forEach(([k, l]) => l.forEach(b => {
    if (b.iban) proIban[`${b.betrag > 0}|${b.iban}`] = k;
    if (b.betrag < 0 && b.name) proEmpfaenger[nurBuchstaben(b.name)] = k;
  }));
  ergebnis.unzugeordnet = ergebnis.unzugeordnet.filter(b => {
    if (b.vermutet === 'anderesObjekt') return true;
    const k = (b.iban && proIban[`${b.betrag > 0}|${b.iban}`]) || (b.betrag < 0 && b.name && proEmpfaenger[nurBuchstaben(b.name)]);
    if (!k) return true;
    ergebnis.zuordnung[b.id] = k;
    nachKat[k].push({ ...b, perRegel: false, perKonto: true });
    return false;
  });

  const vorschlag = (v) => (abgelehnt.has(v.key) ? ergebnis.abgelehnt : ergebnis.vorschlaege).push(v);
  // Prüffall: mit festem Schlüssel (zum Ausblenden) und optionalen Aktionen, die der Nutzer wählen kann
  const hinweis = (h) => {
    const key = h.key || `hinweis|${h.kategorie}|${h.titel}`;
    if (abgelehnt.has(key)) { ergebnis.ausgeblendet = (ergebnis.ausgeblendet || 0) + 1; return; }
    ergebnis.hinweise.push({ ...h, key, aktionen: h.aktionen || [] });
  };
  const monateImAuszug = [];
  { let [y, m] = von.split('-').map(Number); const [by, bm] = bis.split('-').map(Number);
    while (y < by || (y === by && m <= bm)) { monateImAuszug.push([y, m]); m++; if (m > 12) { m = 1; y++; } } }

  // ── Mieteingänge ──
  const mieteVerarbeiten = (liste, { eingaenge, soll, dauerauftrag, wohnung = null, label, vermietet = () => true }) => {
    const proMonat = {};
    // Monat je Zahlung; landen zwei Zahlungen im selben Monat und der Vormonat ist leer,
    // gehört die frühere (Ende Vormonat gezahlte) in den Vormonat — verspätete Zahlung statt Vorauszahlung.
    const monatVon = new Map(liste.map(b => [b.id, mietMonat(b)]));
    const zaehle = () => { const z = {}; monatVon.forEach(k => { z[k] = (z[k] || 0) + 1; }); return z; };
    let z = zaehle();
    [...liste].sort((a, b) => (a.datum < b.datum ? -1 : 1)).forEach(b => {
      const k = monatVon.get(b.id);
      const [y, m] = k.split('-').map(Number);
      const vor = m === 1 ? mk(y - 1, 12) : mk(y, m - 1);
      if (z[k] > 1 && !z[vor] && b.datum.slice(0, 7) === vor) { monatVon.set(b.id, vor); z = zaehle(); }
    });
    // Typischer Zahlungsverzug in Monaten (Miete für Monat M kommt im Monat M+verzug)
    const abstaende = liste.map(b => { const [y1, m1] = b.datum.slice(0, 7).split('-').map(Number); const [y2, m2] = monatVon.get(b.id).split('-').map(Number); return (y1 * 12 + m1) - (y2 * 12 + m2); }).sort((a, b2) => a - b2);
    const verzug = abstaende.length ? Math.max(0, abstaende[Math.floor(abstaende.length / 2)]) : 0;
    liste.forEach(b => {
      const monat = monatVon.get(b.id);
      const [y, m] = monat.split('-').map(Number);
      (proMonat[monat] = proMonat[monat] || []).push(b);
      const schon = (eingaenge || []).find(e => e.konto === b.id);
      if (schon) { ergebnis.passt.push({ kategorie: 'miete', titel: `${label} ${monatName(monat)}`, text: `${eur(b.betrag)} am ${datumDe(b.datum)} — schon aus dem Kontoauszug übernommen` }); return; }
      const sollM = soll(y, m);
      const st = berechneMietStatusFuerMonat(eingaenge, y, m, sollM.soll, dauerauftrag);
      if (st.status === 'bezahlt' || st.status === 'dauerauftrag') {
        ergebnis.passt.push({ kategorie: 'miete', titel: `${label} ${monatName(monat)}`, text: `${eur(b.betrag)} am ${datumDe(b.datum)} — in renditly schon als eingegangen erfasst${st.status === 'dauerauftrag' ? ' (Dauerauftrag)' : ''}` });
        return;
      }
      vorschlag({
        key: `miete|${b.id}`, art: wohnung == null ? 'mieteingang' : 'mieteingangWE', kategorie: 'miete',
        titel: `${label} ${monatName(monat)} als eingegangen übernehmen?`,
        text: `${eur(b.betrag)} von ${b.name || 'unbekannt'} am ${datumDe(b.datum)}${st.status === 'teilweise' ? ` · bisher erfasst: ${eur(st.summe)}` : ''}${sollM.soll > 0 && Math.abs(b.betrag - sollM.soll) > 1 ? ` · erwartet: ${eur(sollM.soll)}` : ''}`,
        buchung: b, daten: { monat, datum: b.datum, betrag: b.betrag, konto: b.id, wohnung },
      });
    });
    // Monate ohne Zahlung
    monateImAuszug.forEach(([y, m]) => {
      const key = mk(y, m);
      if (proMonat[key] || mitte(y, m) > heute) return;
      const offeneMieten = ergebnis.unzugeordnet.filter(b => b.vermutet === 'miete' && mietMonat(b) === key);
      if (offeneMieten.length) {
        hinweis({ kategorie: 'miete', titel: `${label} ${monatName(key)}: ${offeneMieten.length} mögliche Mietzahlung${offeneMieten.length === 1 ? '' : 'en'} nicht zugeordnet`, text: 'Unter „Weitere Buchungen“ (markiert mit „Miete?“) zuordnen — oder den Mieter mit Namen in renditly hinterlegen, dann erkennt renditly die Zahlung selbst.' });
        return;
      }
      if (immo.kaufdatum && new Date(immo.kaufdatum) > mitte(y, m)) return;
      const sollM = soll(y, m);
      if (!(sollM.soll > 0) || !vermietet(y, m)) return;
      const st = berechneMietStatusFuerMonat(eingaenge, y, m, sollM.soll, dauerauftrag);
      if (st.status === 'bezahlt') return;
      // Wird die Miete nachträglich gezahlt (z. B. „Miete 11.2025“ am 15.12.), liegt die Zahlung für
      // die letzten Monate noch NACH dem Auszug — dann ist nichts zu prüfen.
      const idx = (k) => { const [a, b2] = k.split('-').map(Number); return a * 12 + b2 - 1; };
      if (idx(key) + verzug > idx(bis)) return;
      hinweis({ kategorie: 'miete', aktionen: [{ id: 'nichtBezahlt', label: 'Als „nicht bezahlt“ vermerken', art: 'nichtBezahlt', daten: { monat: key, wohnung } }], titel: `${label} ${monatName(key)}: keine Zahlung im Auszug`, text: st.status === 'dauerauftrag' ? 'In renditly ist ein Dauerauftrag hinterlegt, im Konto ist für diesen Monat aber nichts eingegangen. Bitte prüfen (ggf. im Mieteingänge-Reiter als „nicht bezahlt“ vermerken).' : `Erwartet: ${eur(sollM.soll)}. Vielleicht auf ein anderes Konto gezahlt — oder noch offen.` });
    });
    return proMonat;
  };

  if (typ === 'mehrfamilienhaus') {
    (immo.wohnungen || []).forEach((w, i) => {
      const liste = nachKat[`miete:${i}`] || [];
      if (!liste.length && !w.mieterName) return;
      mieteVerarbeiten(liste, {
        eingaenge: w.mietEingaenge || [], dauerauftrag: !!w.dauerauftrag, wohnung: i, label: `Miete ${w.name || `WE ${i + 1}`} ·`,
        soll: (y, m) => ({ soll: weVermietetImMonat(w, y, m) ? weMieteImMonat(w, y, m) : 0 }),
      });
    });
  } else {
    const soll = typ === 'mietimmobilie' ? (y, m) => sollMieteArbitrage(immo, y, m) : (y, m) => sollMieteETW(immo, y, m);
    const istVermietet = typ === 'mietimmobilie' || zahl(immo.kaltmiete) > 0 || (immo.mietAnpassungen || []).some(a => zahl(a.kaltmiete) > 0);
    const liste = nachKat.miete || [];
    if (istVermietet || liste.length) {
      // Vermietet im Monat? Mieterdaten (Einzug/Auszug) — sonst Mietstatus am Objekt
      const mz = (optionen.mieter || []).filter(m => m.von || m.bis || m.aktiv != null);
      const vermietet = (y, m) => {
        if (mz.length) return mz.some(x => (!x.von || new Date(x.von) <= new Date(y, m, 0)) && (!x.bis || new Date(x.bis) >= new Date(y, m - 1, 1)));
        return !/leer|selbst|eigen/.test(String(immo.mietstatus || ''));
      };
      const proMonat = mieteVerarbeiten(liste, { eingaenge: immo.mietEingaenge || [], dauerauftrag: !!immo.dauerauftrag, label: 'Miete', soll, vermietet });
      // Miete weicht dauerhaft ab → nur HINWEIS. Ob Mieterhöhung, Minderung oder Teilzahlung,
      // weiß nur der Vermieter — eine automatische Änderung wäre fachlich falsch.
      if (typ === 'kaufimmobilie') {
        const reihe = Object.keys(proMonat).sort().map(k => {
          const [y, m] = k.split('-').map(Number);
          return { k, summe: r2(proMonat[k].reduce((s, b) => s + b.betrag, 0)), ...soll(y, m) };
        });
        for (let i = 0; i + 1 < reihe.length; i++) {
          const a = reihe[i], b = reihe[i + 1];
          if (Math.abs(a.summe - a.soll) > 1 && Math.abs(a.summe - b.summe) < 0.5 && Math.abs(b.summe - b.soll) > 1 && (i === 0 || Math.abs(reihe[i - 1].summe - a.summe) > 0.5)) {
            const mehr = a.summe > a.soll;
            const neueKalt = r2(a.summe - a.nk);
            hinweis({
              kategorie: 'miete', titel: `Miete seit ${monatName(a.k)}: ${eur(a.summe)} statt ${eur(a.soll)}`,
              aktionen: mehr && neueKalt > 0 ? [{ id: 'erhoehung', label: `Als Mieterhöhung eintragen: Kaltmiete ${eur(neueKalt)} ab 01.${a.k.slice(5, 7)}.${a.k.slice(0, 4)}`, art: 'mietanpassung', daten: { datum: `${a.k}-01`, kaltmiete: neueKalt, grund: 'Mieterhöhung' } }] : [],
              text: mehr
                ? 'Mieterhöhung oder höhere NK-Vorauszahlung? Dann im Mietverlauf (mit Grund) bzw. beim Mieter eintragen — renditly ändert das nicht automatisch, damit die Kappungsgrenze stimmt.'
                : 'Mietminderung, Teilzahlung oder geänderte NK-Vorauszahlung? Eine Minderung ist keine neue Miete — offene Beträge im Reiter Mieteingänge vermerken, eine echte Änderung im Mietverlauf eintragen.',
            });
          }
        }
      }
    }
  }

  // ── Kosten ──
  const ziele = ZIELE[typ];
  const bereitsPfad = new Set();
  Object.entries(ziele).forEach(([kat, ziel]) => {
    let liste = nachKat[kat] || [];
    const zielKey = ziel.feld || ziel.pfad.join('.');
    const label = KATEGORIEN[kat].label;
    if (!liste.length) {
      if (bereitsPfad.has(zielKey)) return;
      const wert = hinterlegt(immo, ziel, heute);
      if (wert > 0 && ['hausgeld', 'hauptmiete'].includes(kat) && monateImAuszug.length >= 2) {
        hinweis({ kategorie: kat, titel: `${label}: keine Zahlung im Auszug gefunden`, text: `In renditly hinterlegt: ${eur(wert)}/Monat. Läuft die Zahlung über ein anderes Konto? Oder ordne die Buchung unten unter „Weitere Buchungen“ zu.` });
      }
      return;
    }
    bereitsPfad.add(zielKey);
    // Regelmäßige Zahlungen an mehrere verschiedene Empfänger (z. B. zwei Vermieter, zwei Stromverträge)
    // gehören meist zu verschiedenen Objekten → nicht raten, Nutzer ordnet zu.
    // Von dir zugeordnete Zahlungen haben Vorrang: gibt es welche, zählen nur sie (der Rest bleibt unter „Weitere“)
    if (liste.some(b => b.perRegel) && !liste.every(b => b.perRegel)) {
      liste.filter(b => !b.perRegel).forEach(b => ergebnis.unzugeordnet.push({ ...b, vermutet: kat }));
      liste = liste.filter(b => b.perRegel);
    }
    const serien = {};
    liste.forEach(b => { const k = serieVon(b); (serien[k] = serien[k] || []).push(b); });
    const regelmaessig = Object.values(serien).filter(x => x.length >= 2);
    const monateVon = (x) => new Set(x.map(b => b.datum.slice(0, 7)));
    const gleichzeitig = regelmaessig.length > 1 && regelmaessig.some((x, i) => regelmaessig.some((y, j) => j > i && [...monateVon(x)].filter(k => monateVon(y).has(k)).length >= 2));
    if (gleichzeitig && !liste.every(b => b.perRegel)) {
      hinweis({ kategorie: kat, titel: `${label}: regelmäßige Zahlungen an ${regelmaessig.length} verschiedene Empfänger`, text: `${regelmaessig.map(x => `${x[0].name || 'unbekannt'} (${eur(Math.abs(x[x.length - 1].betrag))})`).join(', ')}. Gehören vermutlich zu verschiedenen Objekten — unter „Weitere Buchungen“ zuordnen, was zu diesem Objekt gehört.` });
      liste.forEach(b => ergebnis.unzugeordnet.push({ ...b, vermutet: kat }));
      return;
    }
    if (ziel.jaehrlich) {
      if (monateImAuszug.length < 11) {
        hinweis({ kategorie: kat, titel: `${label}: ${liste.length} Zahlung(en) gefunden`, text: `Für einen sicheren Monatswert brauche ich einen Auszug über ein ganzes Jahr (wird oft vierteljährlich oder jährlich gezahlt). Gefunden: ${liste.map(b => `${eur(-b.betrag)} am ${datumDe(b.datum)}`).join(', ')}.` });
        return;
      }
      const letzte = monateImAuszug.slice(-12).map(([y, m]) => mk(y, m));
      const summe = r2(liste.filter(b => letzte.includes(b.datum.slice(0, 7))).reduce((s, b) => s + Math.abs(b.betrag), 0));
      const monatlich = r2(summe / 12);
      const ist = hinterlegt(immo, ziel, heute);
      if (Math.abs(ist - monatlich) <= Math.max(1, ist * 0.02)) ergebnis.passt.push({ kategorie: kat, titel: label, text: `${eur(summe)} im Jahr = ${eur(monatlich)}/Monat — stimmt mit renditly überein` });
      else vorschlag({ key: `feld|${zielKey}|${monatlich}`, art: 'feldSetzen', kategorie: kat, buchung: liste[liste.length - 1], titel: `${label} auf ${eur(monatlich)}/Monat setzen?`, text: `Im Auszug: ${eur(summe)} in 12 Monaten (${liste.length} Zahlung${liste.length === 1 ? '' : 'en'}). Hinterlegt: ${eur(ist)}/Monat. Für diese Position gibt es keinen Verlauf: der Wert gilt dann auch für frühere Jahre (Cashflow und Steuer).`, alt: ist, neu: monatlich, ohneVerlauf: true, daten: { ziel, wert: monatlich } });
      return;
    }
    // Einmalzahlungen (Nachzahlung, Sonderumlage, Jahresabrechnung) herausrechnen, bevor Monatswerte entstehen
    const { regulaer, einmal } = einmalzahlungenTrennen(liste);
    einmal.filter(e => Math.abs(e.betrag) >= 5).forEach(e => {
      const ruecklage = /r(ue|ü|u)cklage/i.test(e.zweck || '');
      const nachzahlung = /nachzahl|abrechnung/i.test(e.zweck || '');
      const datum = e.datum || `${e.monat}-01`;
      const su = (zweck, titel) => ({ art: 'sonderumlage', daten: { titel, zweck, betrag: e.betrag, faelligAm: datum, raten: 1, notiz: `Aus Kontoauszug${e.zweck ? `: ${e.zweck}` : ''}` } });
      hinweis({
        key: `einmal|${kat}|${e.monat}|${e.betrag}`,
        kategorie: kat, titel: `${label}: Einmalzahlung ${eur(e.betrag)} im ${monatName(e.monat)}`,
        text: `${e.name ? `An ${e.name}` : ''}${e.zweck ? ` („${e.zweck.slice(0, 60)}“)` : ''}. ${kat === 'hausgeld'
          ? (ruecklage ? 'Sieht nach einer Zahlung in die Erhaltungsrücklage aus — steuerlich erst absetzbar, wenn die WEG das Geld ausgibt.' : nachzahlung ? 'Sieht nach einer Nachzahlung aus der Hausgeld-Jahresabrechnung aus.' : 'Nachzahlung aus der Jahresabrechnung oder Sonderumlage?')
          : 'Nachzahlung aus der Jahresabrechnung? Sie ändert den Monatswert nicht.'}`,
        aktionen: kat === 'hausgeld' ? [
          { id: 'ruecklage', label: 'Als Rücklage-Zahlung erfassen', ...su('ruecklage', 'Zahlung in die Rücklage') },
          { id: 'erhaltung', label: 'Als Sonderumlage (Erhaltung) erfassen', ...su('erhaltung', 'Sonderumlage') },
          { id: 'nachzahlung', label: 'Hausgeld-Nachzahlung — nur vermerken', art: 'erledigt' },
        ].sort((x, y) => (ruecklage ? (x.id === 'ruecklage' ? -1 : 0) : nachzahlung ? (x.id === 'nachzahlung' ? -1 : 0) : 0)) : [],
      });
    });
    const werte = monatswerte(regulaer, kat);
    // Abschnitte gleicher Höhe
    const abschnitte = [];
    werte.forEach(w => {
      const letzter = abschnitte[abschnitte.length - 1];
      if (letzter && Math.abs(letzter.monatlich - w.monatlich) <= 0.5) letzter.monate.push(w);
      else abschnitte.push({ monatlich: w.monatlich, monate: [w], start: w.monat, luecke: w.luecke });
    });
    // Ein einzelner abweichender Monat am Anfang oder Ende ist unsicher (neue Höhe oder Einmalzahlung?) → nur Hinweis
    const unsicher = (a, i) => abschnitte.length > 1 && a.monate.length === 1 && a.luecke === 1;
    const rhythmus = (l) => (l === 1 ? '' : l === 3 ? ' (vierteljährlich gezahlt)' : l === 12 ? ' (jährlich gezahlt)' : ` (alle ${l} Monate gezahlt)`);
    if (!ziel.datiert) {
      let a = abschnitte[abschnitte.length - 1];
      if (unsicher(a, abschnitte.length - 1)) {
        hinweis({ kategorie: kat, titel: `${label}: letzte Zahlung weicht ab`, text: `${eur(a.monatlich)} im ${monatName(a.start)} statt bisher ${eur(abschnitte[abschnitte.length - 2].monatlich)}. Neue Höhe oder Einmalzahlung? Mit dem nächsten Auszug prüfen.` });
        a = abschnitte[abschnitte.length - 2];
      }
      const ist = hinterlegt(immo, ziel, heute);
      if (Math.abs(ist - a.monatlich) <= Math.max(1, ist * 0.02)) ergebnis.passt.push({ kategorie: kat, titel: label, text: `${a.monate.length} Zahlung(en), ${eur(a.monatlich)}/Monat${rhythmus(a.luecke)} — stimmt mit renditly überein` });
      else vorschlag({ key: `feld|${zielKey}|${a.monatlich}`, art: 'feldSetzen', kategorie: kat, buchung: liste[liste.length - 1], titel: `${label} auf ${eur(a.monatlich)}/Monat setzen?`, text: `Zuletzt ${eur(a.monate[a.monate.length - 1].betrag)} am ${monatName(a.monate[a.monate.length - 1].monat)}${rhythmus(a.luecke)}. Hinterlegt: ${eur(ist)}/Monat. Für diese Position gibt es keinen Verlauf: der Wert gilt dann auch für frühere Jahre (Cashflow und Steuer).`, alt: ist, neu: a.monatlich, ohneVerlauf: true, daten: { ziel, wert: a.monatlich } });
      return;
    }
    abschnitte.forEach((a, i) => {
      const [y, m] = a.start.split('-').map(Number);
      const ist = hinterlegt(immo, ziel, mitte(y, m));
      const anz = a.monate.length;
      if (unsicher(a, i) && Math.abs(ist - a.monatlich) > Math.max(1, ist * 0.02)) {
        hinweis({ kategorie: kat, aktionen: [{ id: 'doch', label: `Doch übernehmen: ${eur(a.monatlich)} ab ${monatName(a.start)}`, art: 'kostenanpassung', daten: { ziel, datum: `${a.start}-01`, wert: a.monatlich } }], titel: `${label} im ${monatName(a.start)}: ${eur(a.monatlich)}`, text: `Nur ein Monat mit diesem Betrag (hinterlegt: ${eur(ist)}). Neue Höhe oder Einmalzahlung? Wird nicht automatisch vorgeschlagen — bei Bedarf unter Kosten selbst eintragen.` });
        return;
      }
      if (Math.abs(ist - a.monatlich) <= Math.max(1, ist * 0.02)) {
        ergebnis.passt.push({ kategorie: kat, titel: label, text: `${anz} Zahlung${anz === 1 ? '' : 'en'} ab ${monatName(a.start)}: ${eur(a.monatlich)}/Monat${rhythmus(a.luecke)} — stimmt mit renditly überein` });
        return;
      }
      // Folgt im Auszug ein Abschnitt, der zum hinterlegten Wert passt (z. B. 120 € bis Mai, ab Juni wieder 145,04 €),
      // und gibt es für dessen Beginn noch keinen Eintrag → mit eintragen, damit die Änderung nicht „bis heute“ gilt.
      const naechster = abschnitte[i + 1];
      const rueck = naechster && !(immo.mietAnpassungen || []).some(x => x && x[ziel.feld] != null && x[ziel.feld] !== '' && String(x.datum).slice(0, 7) === naechster.start) ? naechster : null;
      vorschlag({
        key: `kosten|${zielKey}|${a.start}|${a.monatlich}`, art: 'kostenanpassung', kategorie: kat, buchung: liste.find(b => b.datum.slice(0, 7) === a.start),
        titel: ist > 0 ? `${label} ab ${monatName(a.start)}: ${eur(ist)} → ${eur(a.monatlich)}?` : `${label} ab ${monatName(a.start)} mit ${eur(a.monatlich)}/Monat eintragen?`,
        text: `${anz} Zahlung${anz === 1 ? '' : 'en'} an ${liste.find(b => b.datum.slice(0, 7) === a.start)?.name || label}${rhythmus(a.luecke)} (${monatName(a.start)}${anz > 1 ? ` – ${monatName(a.monate[anz - 1].monat)}` : ''}). ${ist > 0 ? `In renditly hinterlegt: ${eur(ist)}/Monat.` : 'In renditly ist dafür noch nichts hinterlegt.'} ${rueck ? `Gilt ab 01.${a.start.slice(5, 7)}.${a.start.slice(0, 4)} bis ${monatName(prevMonat(rueck.start))}; ab ${monatName(rueck.start)} zahlst du laut Auszug ${eur(rueck.monatlich)} — das wird mit eingetragen. Monate davor bleiben unverändert.` : geltung(immo, ziel.feld, `${a.start}-01`)}`,
        alt: ist, neu: a.monatlich, daten: { ziel, datum: `${a.start}-01`, wert: a.monatlich, ...(rueck ? { rueckDatum: `${rueck.start}-01`, rueckWert: rueck.monatlich } : {}) },
      });
    });
  });

  // ── Kreditrate (nur Hinweis — Darlehen werden im Finanzierungs-Reiter gepflegt) ──
  if (nachKat.kredit?.length) {
    const proMonat = {};
    nachKat.kredit.forEach(b => { const k = b.datum.slice(0, 7); proMonat[k] = r2((proMonat[k] || 0) + Math.abs(b.betrag)); });
    if (!hatDarlehen(immo)) {
      hinweis({ kategorie: 'kredit', titel: 'Kreditraten gefunden, aber kein Darlehen hinterlegt', text: `Z. B. ${Object.entries(proMonat).slice(-1).map(([k, v]) => `${eur(v)} im ${monatName(k)}`)[0]}. Trag das Darlehen im Reiter Finanzierung ein, damit Zinsen in Cashflow und Steuer zählen.` });
    } else {
      const abw = [];
      Object.entries(proMonat).forEach(([k, v]) => {
        const [y, m] = k.split('-').map(Number);
        const soll = r2(darlehensVerlauf(immo, mitte(y, m))?.rateHeute || 0);
        if (Math.abs(soll - v) > 1) abw.push(`${monatName(k)}: ${eur(v)} statt ${eur(soll)}`);
      });
      if (abw.length) hinweis({ kategorie: 'kredit', titel: 'Kreditrate weicht ab', text: `${abw.slice(0, 4).join(' · ')}${abw.length > 4 ? ` · und ${abw.length - 4} weitere` : ''}. Sondertilgung, neue Zinsbindung oder ein zweites Darlehen? Bitte im Reiter Finanzierung prüfen.` });
      else ergebnis.passt.push({ kategorie: 'kredit', titel: 'Kreditrate', text: `${Object.keys(proMonat).length} Raten — stimmen mit der hinterlegten Finanzierung überein` });
    }
  }
  return ergebnis;
}

const prevMonat = (k) => { const [y, m] = k.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
// Wie lange gilt ein neuer Wert ab Datum? Bis zur nächsten schon hinterlegten Änderung dieses Postens.
function geltung(immo, feld, datum) {
  const naechste = (immo.mietAnpassungen || []).filter(x => x && x.datum && x[feld] != null && x[feld] !== '' && String(x.datum).slice(0, 10) > datum)
    .sort((x, y) => (x.datum < y.datum ? -1 : 1))[0];
  const vorher = `Gilt ab ${datumDe(datum)}; Monate davor bleiben unverändert`;
  if (naechste) {
    const bis = new Date(naechste.datum); bis.setDate(0);
    return `${vorher}. Gilt bis ${datumDe(bis.toISOString().slice(0, 10))} — ab ${datumDe(String(naechste.datum).slice(0, 10))} bleibt deine hinterlegte Änderung (${eur(zahl(naechste[feld]))}).`;
  }
  return `${vorher}. Danach ist keine weitere Änderung hinterlegt — der Wert gilt dann bis heute weiter. Hat sich der Betrag später wieder geändert, trag das als eigene Änderung ein.`;
}

const datumDe = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;

// ── Übernehmen (nur die bestätigten Vorschläge) ───────────────────────────────
export function anwenden(immo, vorschlaege) {
  let p = { ...immo };
  if (vorschlaege.some(v => v.art === 'kostenanpassung') && hatJahreswerte(p)) p = { ...p, ...jahreswerteUebernehmen(p) };
  let n = 0;
  const neueId = () => Date.now() * 100 + (n++);
  vorschlaege.forEach(v => {
    const d = v.daten;
    if (v.art === 'mieteingang') {
      p.mietEingaenge = [...(p.mietEingaenge || []), { id: neueId(), datum: d.datum, monat: d.monat, betrag: d.betrag, typ: 'kaltmiete', notiz: 'Aus Kontoauszug', konto: d.konto }];
    } else if (v.art === 'mieteingangWE') {
      const ws = [...(p.wohnungen || [])];
      const w = ws[d.wohnung];
      if (!w) return;
      ws[d.wohnung] = { ...w, mietEingaenge: [...(w.mietEingaenge || []), { id: neueId(), datum: d.datum, monat: d.monat, betrag: d.betrag, typ: 'kaltmiete', notiz: 'Aus Kontoauszug', konto: d.konto }] };
      p.wohnungen = ws;
    } else if (v.art === 'mietanpassung') {
      p.mietAnpassungen = setzeMietanpassung(p.mietAnpassungen, { datum: d.datum, kaltmiete: d.kaltmiete, grund: d.grund || 'Korrektur (Kontoauszug)' });
    } else if (v.art === 'sonderumlage') {
      p.sonderumlagen = [...(p.sonderumlagen || []), { id: neueId(), ...d }];
    } else if (v.art === 'nichtBezahlt') {
      const eintrag = { id: neueId(), datum: `${d.monat}-05`, monat: d.monat, betrag: 0, typ: 'ausnahme', ausnahmeTyp: 'nicht_bezahlt', notiz: 'Nicht bezahlt (Kontoabgleich)' };
      if (d.wohnung != null) {
        const ws = [...(p.wohnungen || [])];
        if (ws[d.wohnung]) ws[d.wohnung] = { ...ws[d.wohnung], mietEingaenge: [...(ws[d.wohnung].mietEingaenge || []), eintrag] };
        p.wohnungen = ws;
      } else p.mietEingaenge = [...(p.mietEingaenge || []), eintrag];
    } else if (v.art === 'kostenanpassung') {
      const feld = d.ziel.feld;
      const liste = [...(p.mietAnpassungen || [])];
      const setze = (datum, wert) => {
        const i = liste.findIndex(a => String(a.datum).slice(0, 10) === datum && (a.kaltmiete == null || a.kaltmiete === ''));
        if (i >= 0) liste[i] = { ...liste[i], [feld]: wert }; else liste.push({ datum, [feld]: wert });
      };
      setze(d.datum, d.wert);
      if (d.rueckDatum) setze(d.rueckDatum, d.rueckWert);
      p.mietAnpassungen = liste.sort((a, b) => new Date(a.datum) - new Date(b.datum));
    } else if (v.art === 'feldSetzen') {
      if (d.ziel.pfad) {
        const [obj, key] = d.ziel.pfad;
        p[obj] = { ...(obj === 'hauskosten' ? hauskostenVon(p) : (p[obj] || {})), [key]: d.wert };
      } else p[d.ziel.feld] = d.wert;
    }
  });
  return p;
}

// Entscheidungen/Regeln am Objekt merken (zusatzdaten.kontoAbgleich)
export function merke(immo, { abgelehnt = [], wieder = [], regel = null, regelWeg = null, importInfo = null, konten = null } = {}) {
  const alt = immo.kontoAbgleich || {};
  const ab = new Set(alt.abgelehnt || []);
  abgelehnt.forEach(k => ab.add(k));
  wieder.forEach(k => ab.delete(k));
  let regeln = [...(alt.regeln || [])];
  if (regel) regeln = [...regeln.filter(r => regelKey(r) !== regelKey(regel)), regel];
  if (regelWeg) regeln = regeln.filter(r => regelKey(r) !== regelWeg && r.muster !== regelWeg);
  const importe = importInfo ? [...(alt.importe || []), importInfo].slice(-20) : (alt.importe || []);
  return { ...immo, kontoAbgleich: { abgelehnt: [...ab].slice(-500), regeln, importe, konten: konten || alt.konten || [] } };
}
