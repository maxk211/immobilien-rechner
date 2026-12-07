// Kontoauszug-Import (CSV) — liest die Exporte aller gängigen Banken.
//
// Statt starrer Bank-Profile werden Kopfzeile und Spalten über Synonyme erkannt
// (N26, Sparkasse, ING, DKB, comdirect, Volks-/Raiffeisenbank, Postbank, Commerzbank,
// Deutsche Bank, Consorsbank, Revolut, Targobank, HypoVereinsbank …). Klappt das nicht,
// ordnet der Nutzer die Spalten einmal von Hand zu (parseMitZuordnung).
//
// Alles läuft im Browser — die Datei verlässt das Gerät nicht.

const norm = (s) => String(s ?? '')
  .toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]/g, '');

// Synonyme je Feld (normalisiert). Reihenfolge = Priorität.
const SYNONYME = {
  datum: ['buchungstag', 'buchungsdatum', 'bookingdate', 'datum', 'buchung', 'date', 'starteddate', 'completeddate', 'transaktionsdatum', 'valutadatum', 'wertstellung', 'wertstellungvaluta', 'valuedate', 'valuta'],
  betrag: ['amounteur', 'betrageur', 'betrag', 'umsatzineur', 'umsatz', 'amount', 'betragineur', 'betragin', 'betragumsatz'],
  soll: ['soll', 'sollbetrag', 'belastung', 'ausgang', 'debit', 'lastschrift'],
  haben: ['haben', 'habenbetrag', 'gutschrift', 'eingang', 'credit'],
  sollHaben: ['sollhaben', 'sh', 'kennzeichen'],
  name: ['partnername', 'empfaenger', 'auftraggeberempfaenger', 'beguenstigterzahlungspflichtiger', 'namezahlungsbeteiligter', 'zahlungsbeteiligter', 'beguenstigterauftraggeber', 'auftraggeberbeguenstigter', 'auftraggeber', 'name', 'payee', 'counterparty', 'gegenkonto', 'beguenstigter', 'zahlungspflichtiger'],
  nameEmpfaenger: ['zahlungsempfaengerin', 'zahlungsempfaenger'],
  nameZahler: ['zahlungspflichtiger', 'zahlungspflichtigein'],
  iban: ['partneriban', 'kontonummeriban', 'ibanzahlungsbeteiligter', 'iban', 'kontonummer', 'gegenkontoiban', 'ibanbic'],
  zweck: ['verwendungszweck', 'paymentreference', 'reference', 'description', 'beschreibung', 'buchungsdetails', 'text', 'umsatzdetails'],
  konto: ['accountname', 'kontoname', 'unterkonto', 'space'],
  status: ['status', 'buchungsstatus', 'umsatzstatus', 'state'],
  typ: ['buchungstext', 'transaktionstyp', 'type', 'umsatztyp', 'vorgang', 'umsatzart', 'buchungsart'],
};

// Welche Bank? Nur für die Anzeige („Erkannt: N26“).
const BANK_SIGNATUREN = [
  ['N26', (k) => k.includes('partnername') || (k.includes('empfaenger') && k.includes('betrageur') && k.includes('transaktionstyp'))],
  ['DKB', (k) => k.includes('zahlungsempfaengerin') || k.includes('zahlungspflichtiger')],
  ['Sparkasse', (k) => k.includes('beguenstigterzahlungspflichtiger') || k.includes('auftragskonto')],
  ['Volks-/Raiffeisenbank', (k) => k.includes('namezahlungsbeteiligter')],
  ['ING', (k) => k.includes('auftraggeberempfaenger')],
  ['comdirect', (k) => k.includes('umsatzineur')],
  ['Revolut', (k) => k.includes('starteddate')],
  ['Deutsche Bank', (k) => k.includes('beguenstigterauftraggeber')],
  ['Postbank', (k) => k.includes('buchungsdetails')],
  ['Commerzbank', (k) => k.includes('ibanauftraggeberkonto')],
];

// ── Bytes → Text (UTF-8, sonst Windows-1252 — Sparkasse/VR exportieren oft so) ──
export function textAusBytes(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ── CSV zerlegen (Anführungszeichen, Zeilenumbrüche im Feld) ──
function trennzeichenErkennen(text) {
  const zeilen = text.split(/\r?\n/).slice(0, 40).filter(z => z.trim());
  const kandidaten = [';', ',', '\t', '|'];
  let best = ';', bestWert = -1;
  for (const t of kandidaten) {
    const anz = zeilen.map(z => zaehleAusserhalbQuotes(z, t));
    // häufigster Wert ≥ 2 über viele Zeilen = Spaltentrenner
    const haeufig = {};
    anz.forEach(a => { if (a >= 2) haeufig[a] = (haeufig[a] || 0) + 1; });
    const wert = Math.max(0, ...Object.values(haeufig));
    if (wert > bestWert) { best = t; bestWert = wert; }
  }
  return best;
}
function zaehleAusserhalbQuotes(zeile, t) {
  let n = 0, q = false;
  for (const c of zeile) { if (c === '"') q = !q; else if (c === t && !q) n++; }
  return n;
}
export function csvZeilen(text, trenn = trennzeichenErkennen(text)) {
  const rows = [];
  let row = [], feld = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { feld += '"'; i++; } else q = false; }
      else feld += c;
    } else if (c === '"') q = true;
    else if (c === trenn) { row.push(feld); feld = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(feld); rows.push(row); row = []; feld = '';
    } else feld += c;
  }
  if (feld !== '' || row.length) { row.push(feld); rows.push(row); }
  return rows.map(r => r.map(f => f.trim())).filter(r => r.some(f => f !== ''));
}

// ── Zahlen und Daten ──
export function betragLesen(roh, { deutsch = null } = {}) {
  if (roh == null) return null;
  let s = String(roh).trim().replace(/\s|€|eur/gi, '').replace(/−/g, '-');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  if (!/^[\d.,']+$/.test(s)) return null;
  s = s.replace(/'/g, '');
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc >= 0) s = /,\d{3}$/.test(s) && deutsch === false ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  else if (ld >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s) && deutsch === true) s = s.replace(/\./g, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}

export function datumLesen(roh) {
  const s = String(roh || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
  return null;
}
const iso = (y, mo, d) => (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null);

// ── Kopfzeile + Spalten finden ──
function spalteFuer(kopfNorm, feld, belegt) {
  for (const syn of SYNONYME[feld]) {
    const i = kopfNorm.findIndex((k, idx) => !belegt.has(idx) && k === syn);
    if (i >= 0) return i;
  }
  // Präfix-Treffer (z. B. „betrageur“ ↔ „betrag(€)“ → „betrag“)
  for (const syn of SYNONYME[feld]) {
    if (syn.length < 4) continue;
    const i = kopfNorm.findIndex((k, idx) => !belegt.has(idx) && k.startsWith(syn));
    if (i >= 0) return i;
  }
  return -1;
}

export function spaltenErkennen(kopf) {
  const k = kopf.map(norm);
  const belegt = new Set();
  const z = {};
  const nimm = (feld) => { const i = spalteFuer(k, feld, belegt); if (i >= 0) { z[feld] = i; belegt.add(i); } };
  // DKB trennt Empfänger und Zahler in zwei Spalten — vor dem allgemeinen „Name“ suchen
  nimm('nameEmpfaenger'); nimm('nameZahler');
  ['datum', 'betrag', 'name', 'iban', 'zweck', 'typ', 'sollHaben', 'status', 'konto'].forEach(nimm);
  nimm('soll'); nimm('haben');
  return z;
}
const zuordnungGueltig = (z) => z.datum != null && (z.betrag != null || z.soll != null || z.haben != null);

function kopfzeileFinden(rows) {
  for (let i = 0; i < Math.min(rows.length, 60); i++) {
    if (rows[i].length < 3) continue;
    const z = spaltenErkennen(rows[i]);
    if (zuordnungGueltig(z) && (z.name != null || z.nameEmpfaenger != null || z.zweck != null || z.typ != null)) return { idx: i, zuordnung: z };
  }
  return null;
}

const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

// Zeilen mit bekannter Zuordnung in Buchungen umwandeln
export function parseMitZuordnung(rows, kopfIdx, z) {
  const daten = rows.slice(kopfIdx + 1);
  // Deutsches Zahlenformat? (Komma als Dezimaltrenner irgendwo in der Betragsspalte)
  const bSpalten = [z.betrag, z.soll, z.haben].filter(x => x != null);
  const deutsch = daten.some(r => bSpalten.some(s => /\d,\d{1,2}(\s|-|$)/.test(r[s] || '')));
  const gesehen = {};
  const buchungen = [];
  let uebersprungen = 0;
  for (const r of daten) {
    // Vorgemerkte/abgelehnte Umsätze überspringen — sie kommen später gebucht (mit anderem Datum) wieder
    if (z.status != null && /vorgemerkt|pending|reverted|declined|failed|abgelehnt|storniert|nicht gebucht/i.test(r[z.status] || '')) { uebersprungen++; continue; }
    const datum = datumLesen(r[z.datum]);
    let betrag = z.betrag != null ? betragLesen(r[z.betrag], { deutsch }) : null;
    if (betrag == null && (z.soll != null || z.haben != null)) {
      const s = z.soll != null ? betragLesen(r[z.soll], { deutsch }) : null;
      const h = z.haben != null ? betragLesen(r[z.haben], { deutsch }) : null;
      if (s || h) betrag = Math.round(((h ? Math.abs(h) : 0) - (s ? Math.abs(s) : 0)) * 100) / 100;
    }
    if (betrag != null && z.sollHaben != null && /^s/i.test(r[z.sollHaben] || '') && betrag > 0) betrag = -betrag;
    if (!datum || betrag == null || betrag === 0) { uebersprungen++; continue; }
    let name = z.name != null ? r[z.name] : '';
    if (z.nameEmpfaenger != null || z.nameZahler != null) {
      const emp = z.nameEmpfaenger != null ? r[z.nameEmpfaenger] : '';
      const zah = z.nameZahler != null ? r[z.nameZahler] : '';
      name = (betrag < 0 ? emp || zah : zah || emp) || name;
    }
    const zweck = [z.zweck != null ? r[z.zweck] : '', z.typ != null && z.zweck == null ? r[z.typ] : ''].filter(Boolean).join(' · ');
    const iban = z.iban != null ? String(r[z.iban] || '').replace(/\s/g, '').toUpperCase() : '';
    const schluessel = `${datum}|${betrag}|${norm(name)}|${norm(zweck).slice(0, 40)}`;
    gesehen[schluessel] = (gesehen[schluessel] || 0) + 1;
    buchungen.push({ id: 'k' + hash(schluessel + '#' + gesehen[schluessel]), datum, betrag, name: name || '', iban, zweck, typ: z.typ != null ? r[z.typ] || '' : '', ...(z.konto != null && r[z.konto] ? { konto: String(r[z.konto]).trim() } : {}) });
  }
  buchungen.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  return { buchungen, uebersprungen };
}

// Haupteinstieg: Text → { bank, kopf, zuordnung, buchungen, von, bis } oder { fehler }
export function kontoauszugLesen(text) {
  const roh = String(text || '').replace(/^\uFEFF/, '').trim();
  // Manche Banken liefern statt der CSV eine Fehlermeldung (JSON/HTML) in einer .csv-Datei — z. B. N26,
  // wenn der Zeitraum vor der Kontoeröffnung beginnt. Dann klar sagen, statt Spalten zuordnen zu lassen.
  if (/^[{[]/.test(roh) || /^<(!doctype|html)/i.test(roh)) {
    let meldung = '';
    try { const j = JSON.parse(roh); meldung = j.message || j.error || j.detail || ''; } catch { /* kein JSON */ }
    const eroeffnung = String(meldung).match(/account open date:\s*(\d{4})-(\d{2})-(\d{2})/i);
    return {
      fehler: eroeffnung
        ? `Die Datei enthält keine Umsätze, sondern eine Fehlermeldung der Bank: Der gewählte Zeitraum beginnt vor der Kontoeröffnung am ${eroeffnung[3]}.${eroeffnung[2]}.${eroeffnung[1]}. Bitte den Export ab diesem Datum erneut herunterladen.`
        : `Die Datei enthält keine Umsätze, sondern eine Meldung der Bank${meldung ? `: „${String(meldung).slice(0, 160)}“` : ''}. Bitte den Export im Online-Banking erneut herunterladen.`,
      rows: [],
    };
  }
  const rows = csvZeilen(roh);
  if (!rows.length) return { fehler: 'Die Datei ist leer.', rows };
  const kopf = kopfzeileFinden(rows);
  if (!kopf) return { fehler: 'Spalten nicht automatisch erkannt — bitte einmal zuordnen.', rows, kopfIdx: 0, kopf: rows[0], zuordnung: spaltenErkennen(rows[0]) };
  const k = rows[kopf.idx].map(norm);
  const bank = (BANK_SIGNATUREN.find(([, f]) => f(k)) || ['Bank (allgemeines Format)'])[0];
  const { buchungen, uebersprungen } = parseMitZuordnung(rows, kopf.idx, kopf.zuordnung);
  if (!buchungen.length) return { fehler: 'Keine Buchungen gefunden — stimmen die Spalten?', rows, kopfIdx: kopf.idx, kopf: rows[kopf.idx], zuordnung: kopf.zuordnung, bank };
  return {
    bank, rows, kopfIdx: kopf.idx, kopf: rows[kopf.idx], zuordnung: kopf.zuordnung, buchungen, uebersprungen,
    von: buchungen[0].datum, bis: buchungen[buchungen.length - 1].datum,
  };
}

export const ZUORDNUNG_FELDER = [
  ['datum', 'Datum', true], ['betrag', 'Betrag', true], ['name', 'Empfänger / Zahler', false],
  ['zweck', 'Verwendungszweck', false], ['iban', 'IBAN', false],
];

// Unterkonten (z. B. N26 Spaces) einer Datei — nur wenn es mehr als eines gibt
export function unterkonten(buchungen) {
  const z = {};
  (buchungen || []).forEach(b => { if (b.konto) z[b.konto] = (z[b.konto] || 0) + 1; });
  const liste = Object.entries(z).map(([name, anzahl]) => ({ name, anzahl })).sort((a, b) => b.anzahl - a.anzahl);
  return liste.length > 1 ? liste : [];
}

// Umbuchungen zwischen eigenen Unterkonten erkennen: Gegenpartei heißt wie eines deiner Konten
const nk = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
export function istUmbuchung(b, kontoNamen) {
  const n = nk(b.name);
  if (!n) return false;
  return kontoNamen.some(k => nk(k) === n) || n === 'hauptkonto';
}
