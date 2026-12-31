// Steuer-Export: EINE Rechnung für Excel, PDF und Zusammenfassung.
//
// Jede Zahl wird monatsgenau für die Monate gerechnet, in denen das Objekt im Jahr im Bestand war
// (Kauf/Mietbeginn bis Verkauf/Mietende), mit dem im jeweiligen Monat gültigen Wert
// (Mieterhöhungen, Kostenanpassungen, Wer-zahlt-Wechsel). Detailzeilen summieren sich damit
// exakt zur Zusammenfassung. Keine NaN: ungültige Werte zählen 0 und erzeugen einen Hinweis.
// AfA ist bewusst NICHT enthalten — die rechnet der Steuerberater.

import { zahl } from './zahlen.js';
import { zahltIchAm } from './miete.js';
import { mietZeilen } from './mietverlauf.js';
import { weMieteImMonat, weVermietetImMonat, mfhAlsKostenObjekt } from './mfh.js';
import { berechneJahresZinsenFuerSteuer } from './berechnung.js';
import { hausgeldSteuerJahr, erhaltungsaufwandJahr } from './sonderumlage.js';
import { nachforderungSteuerJahr } from './nachforderung.js';

const r2 = (x) => Math.round((Number.isFinite(x) ? x : 0) * 100) / 100;
const mitte = (y, m) => new Date(y, m, 15, 12); // m: 0–11
const mm = (y, m) => `${String(m + 1).padStart(2, '0')}/${y}`;
const leer = (v) => v === null || v === undefined || v === '' || (typeof v === 'string' && !v.trim());

// Monate (0–11) im Jahr zwischen Start und Ende (je inklusive)
export function monateImJahr(start, ende, jahr) {
  let von = 0, bis = 11;
  if (start) { const d = new Date(start); if (!Number.isNaN(d.getTime())) { if (d.getFullYear() > jahr) return []; if (d.getFullYear() === jahr) von = d.getMonth(); } }
  if (ende) { const d = new Date(ende); if (!Number.isNaN(d.getTime())) { if (d.getFullYear() < jahr) return []; if (d.getFullYear() === jahr) bis = d.getMonth(); } }
  const out = [];
  for (let m = von; m <= bis; m++) out.push(m);
  return out;
}
export const zeitraumText = (monate, jahr) => (!monate.length ? '—' : monate.length === 12 ? `01/${jahr}–12/${jahr}` : `${mm(jahr, monate[0])}–${mm(jahr, monate[monate.length - 1])}`);

// Wert eines datierbaren Felds in einem Monat (gleiche Regel wie Cashflow/Steuer-Reiter:
// alter Jahreswert hat Vorrang, sonst Basiswert + letzte Anpassung bis Monatsmitte)
export function wertImMonat(immo, feld, jahr, m, standard = 0) {
  const hist = (immo?.mietHistorie || {})[String(jahr)]?.[feld];
  if (!leer(hist)) return zahl(hist);
  let w = leer(immo?.[feld]) ? standard : zahl(immo[feld]);
  const d = mitte(jahr, m);
  [...(immo?.mietAnpassungen || [])].filter(a => a && a.datum && !leer(a[feld]))
    .sort((a, b) => new Date(a.datum) - new Date(b.datum))
    .forEach(a => { if (new Date(a.datum) <= d) w = zahl(a[feld]); });
  return w;
}

// Kaltmiete (bzw. Pauschalmiete) im Monat — nur echte Miet-Einträge, nie Kosten-Einträge
// (vorher: Kosten-Anpassung ohne „kaltmiete“ → undefined → NaN im ganzen Export)
export function mieteImMonat(immo, jahr, m) {
  if (immo?.immobilienTyp === 'mehrfamilienhaus') {
    return (immo.wohnungen || []).reduce((s, w) => s + (weVermietetImMonat(w, jahr, m + 1) ? weMieteImMonat(w, jahr, m + 1) : 0), 0);
  }
  const d = mitte(jahr, m);
  const z = mietZeilen(immo);
  const vorher = z.filter(r => r.d <= d);
  if (vorher.length) return zahl(vorher[vorher.length - 1].neu);
  return z.length ? zahl(z[0].alt) : zahl(immo?.kaltmiete);
}

// Tatsächlich erfasste Mieteingänge eines Jahres (Ist), falls gepflegt
function istEingaenge(immo, jahr) {
  const liste = immo?.immobilienTyp === 'mehrfamilienhaus'
    ? (immo.wohnungen || []).flatMap(w => w.mietEingaenge || [])
    : (immo?.mietEingaenge || []);
  const imJahr = liste.filter(e => e && e.typ !== 'ausnahme' && String(e.monat || e.datum || '').startsWith(String(jahr)));
  return imJahr.length ? r2(imJahr.reduce((s, e) => s + zahl(e.betrag), 0)) : null;
}

const adresseText = (immo) => `${String(immo?.plz || '').trim()} ${String(immo?.adresse || '').trim()}`.replace(/\s+/g, ' ').trim();

// ── Kaufimmobilien (Eigentumswohnung + Mehrfamilienhaus) ──────────────────────
// Vermietete Stellplätze: eigene Einnahme neben der Wohnungsmiete (wie im Cashflow)
export const stellplatzMonat = (immo) => {
  const sp = immo?.stellplatz;
  return sp?.vorhanden && sp?.istVermietet ? zahl(sp.monatlicheMiete) * (zahl(sp.anzahl) || 1) : 0;
};

// Eigener Anteil (0…1): bei GbR/Gemeinschaft der eingetragene Anteil, sonst alles
export const eigentumsAnteil = (immo) => (immo?.eigentumsform === 'gbr' && !leer(immo.userAnteil)
  ? Math.min(100, Math.max(0, zahl(immo.userAnteil))) / 100 : 1);

export function kaufZeile(roh, jahr) {
  const immo = mfhAlsKostenObjekt(roh);
  const hinweise = [];
  const ende = immo.aktiv === false && immo.aufgabedatum ? immo.aufgabedatum : null;
  const monate = monateImJahr(immo.kaufdatum, ende, jahr);
  const faktor = monate.length / 12;
  const modell = immo.vermietungsmodell || 'kaltmiete';
  const istMFH = roh?.immobilienTyp === 'mehrfamilienhaus';
  const summeMonate = (fn) => monate.reduce((s, m) => s + (Number.isFinite(fn(m)) ? fn(m) : 0), 0);
  const ichZahle = (feld) => (m) => (zahltIchAm(immo, feld, mitte(jahr, m)) ? 1 : 0);

  const miete = summeMonate(m => mieteImMonat(roh, jahr, m));
  const stellplatz = stellplatzMonat(roh) * monate.length;
  const anteil = eigentumsAnteil(roh);
  const nfK = nachforderungSteuerJahr(roh, jahr);
  const umlagen = !istMFH && modell === 'kaltmiete_nk' ? summeMonate(m => wertImMonat(immo, 'nebenkostenVomMieter', jahr, m)) : 0;
  const k = {
    schuldzinsen: zahl(berechneJahresZinsenFuerSteuer(immo, jahr)),
    grundsteuer: zahl(immo.grundsteuerMonat) * monate.length,
    versicherung: zahl(immo.versicherungMonat) * monate.length,
    verwaltung: summeMonate(m => wertImMonat(immo, 'verwaltung', jahr, m)),
    hausgeld: 0,
    strom: summeMonate(m => wertImMonat(immo, 'strom', jahr, m) * ichZahle('strom')(m)),
    internet: summeMonate(m => wertImMonat(immo, 'internet', jahr, m) * ichZahle('internet')(m)),
    heizung: istMFH ? 0 : summeMonate(m => wertImMonat(immo, 'heizung', jahr, m) * ichZahle('heizung')(m)),
    rundfunk: istMFH ? 0 : summeMonate(m => wertImMonat(immo, 'rundfunk', jahr, m) * ichZahle('rundfunk')(m)),
    weitere: summeMonate(m => wertImMonat(immo, 'nebenkosten', jahr, m) * ichZahle('nebenkosten')(m)) + (istMFH ? 0 : zahl(immo.kontofuehrung) * monate.length),
    // wie im Steuer-Reiter: „Pauschal“ (Fahrten pro Monat) oder „Einzeln“ (Fahrtenliste mit Datum)
    fahrtkosten: (immo.fahrtkostenModus && immo.fahrtkostenModus !== 'pauschal')
      ? (immo.fahrtenListe || []).filter(f => f && String(f.datum || '').startsWith(String(jahr))).reduce((s, f) => s + zahl(f.km) * 2 * (zahl(immo.kmPauschale) || 0.30), 0)
      : zahl(immo.fahrtenProMonat) * monate.length * zahl(immo.entfernungKm) * 2 * (zahl(immo.kmPauschale) || 0.30),
    erhaltung: zahl(erhaltungsaufwandJahr(immo, jahr)),
    // Nachforderungen (z. B. Strom-Nachzahlung): was im Jahr an den Anbieter gezahlt wurde (Ist)
    nachforderung: zahl(nfK.ausgabe),
  };
  if (!istMFH) {
    const hausgeldJahr = summeMonate(m => wertImMonat(immo, 'hausgeld', jahr, m));
    k.hausgeld = zahl(hausgeldSteuerJahr(immo, jahr, hausgeldJahr, faktor).abziehbar);
  }
  Object.keys(k).forEach(x => { if (!Number.isFinite(k[x])) { hinweise.push(`${x}: ungültiger Wert, mit 0 gerechnet`); k[x] = 0; } });
  // GbR/Gemeinschaft: alle Beträge mit dem eigenen Anteil, wie im Steuer-Reiter des Objekts
  const objekt = { einnahmen: r2(miete + umlagen + stellplatz + zahl(nfK.einnahmen)), kosten: r2(Object.values(k).reduce((a, b) => a + r2(b), 0)) };
  Object.keys(k).forEach(x => { k[x] = r2(k[x] * anteil); });
  const nichtErfasst = [];
  if (!(k.grundsteuer > 0)) nichtErfasst.push('grundsteuer');
  if (!(k.versicherung > 0)) nichtErfasst.push('versicherung');
  nichtErfasst.forEach(f => hinweise.push(`${f === 'grundsteuer' ? 'Grundsteuer' : 'Versicherung'} nicht erfasst`));
  if (monate.length && !(miete > 0) && !/leer|selbst|eigen/.test(String(immo.mietstatus || ''))) hinweise.push('Keine Miete hinterlegt');
  const istObjekt = istEingaenge(roh, jahr);
  const ist = istObjekt == null ? null : r2(istObjekt * anteil);
  const rueckzahlungen = r2(zahl(nfK.einnahmen) * anteil);
  const m = { miete: r2(miete * anteil), umlagen: r2(umlagen * anteil), stellplatz: r2(stellplatz * anteil) };
  const soll = r2(m.miete + m.umlagen);
  const einnahmen = r2(soll + m.stellplatz + rueckzahlungen);
  if (anteil !== 1) hinweise.push(`GbR/Gemeinschaft: Alle Beträge zeigen deinen Anteil von ${(anteil * 100).toLocaleString('de-DE')} %. Ganzes Objekt: Einnahmen ${objekt.einnahmen.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €, Werbungskosten ${objekt.kosten.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`);
  (nfK.ausfaelle || []).forEach(a => hinweise.push(`Nachforderung „${a.titel}“: ${a.name} zahlt ${a.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € nicht mehr (Ausfall)`));
  // Mieteingänge können die Stellplatzmiete enthalten oder nicht — beides ist in Ordnung
  if (ist != null && [soll, soll + m.stellplatz].every(x => Math.abs(ist - x) > Math.max(1, x * 0.01))) hinweise.push(`Laut Mieteingängen eingegangen: ${ist.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € (Soll ${soll.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €)`);
  const summeKosten = r2(Object.values(k).reduce((a, b) => a + b, 0));
  return {
    typ: 'kauf', name: immo.name || 'Unbenannt', adresse: adresseText(roh), monate: monate.length, zeitraum: zeitraumText(monate, jahr),
    mietmodell: modell, mieteLabel: modell === 'warmmiete' ? 'Mieteinnahmen inkl. Nebenkosten (Pauschalmiete)' : 'Kaltmiete',
    ...m, anteil, rueckzahlungen, einnahmen, ist,
    kosten: k, summeKosten, ergebnis: r2(einnahmen - summeKosten), nichtErfasst, hinweise,
  };
}

// ── Mietimmobilien (Arbitrage) ────────────────────────────────────────────────
export function arbitrageZeile(immo, jahr) {
  const hinweise = [];
  const ende = immo.mietvertragEnde || (immo.aktiv === false && immo.aufgabedatum ? immo.aufgabedatum : null);
  const monate = monateImJahr(immo.mietvertragStart, ende, jahr);
  const summe = (fn) => r2(monate.reduce((s, m) => s + (Number.isFinite(fn(m)) ? fn(m) : 0), 0));
  const ich = (feld, m) => (zahltIchAm(immo, feld, mitte(jahr, m)) ? 1 : 0);
  const zimmer = zahl(immo.anzahlZimmerVermietet);
  const proMonat = monate.map(m => ({ monat: mm(jahr, m), einnahmen: r2(zimmer * wertImMonat(immo, 'untermieteProZimmer', jahr, m)), miete: r2(wertImMonat(immo, 'eigeneWarmmiete', jahr, m)) }));
  const nfA = nachforderungSteuerJahr(immo, jahr);
  const rueckzahlungen = r2(zahl(nfA.einnahmen));
  const einnahmen = r2(proMonat.reduce((s, x) => s + x.einnahmen, 0) + rueckzahlungen);
  const k = {
    miete: r2(proMonat.reduce((s, x) => s + x.miete, 0)),
    strom: summe(m => zahl(immo.arbitrageStrom) * ich('arbitrageStrom', m)),
    internet: summe(m => zahl(immo.arbitrageInternet) * ich('arbitrageInternet', m)),
    // gleiche Regel wie der Cashflow: leer = Standard 18,36 €
    rundfunk: summe(m => (leer(immo.arbitrageGEZ) ? 18.36 : zahl(immo.arbitrageGEZ)) * ich('arbitrageGEZ', m)),
    weitere: summe(m => zahl(immo.arbitrageSonstige) * ich('arbitrageSonstige', m) + zahl(immo.arbitrageHeizung) * ich('arbitrageHeizung', m)),
    nachforderung: r2(zahl(nfA.ausgabe)),
  };
  (nfA.ausfaelle || []).forEach(a => hinweise.push(`Nachforderung „${a.titel}“: ${a.name} zahlt ${a.betrag.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € nicht mehr (Ausfall)`));
  const gez = leer(immo.arbitrageGEZ) ? 18.36 : zahl(immo.arbitrageGEZ);
  if (gez > 0 && gez < 5) hinweise.push(`Rundfunkbeitrag ${gez.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €/Monat unplausibel — üblich sind 18,36 €/Monat (bitte im Objekt korrigieren)`);
  const nichtErfasst = [];
  if (!(k.weitere > 0)) nichtErfasst.push('weitere');
  if (!(k.strom > 0)) nichtErfasst.push('strom');
  if (!(k.internet > 0)) nichtErfasst.push('internet');
  if (nichtErfasst.length) hinweise.push(`Nicht erfasst: ${nichtErfasst.map(x => ({ weitere: 'weitere Kosten', strom: 'Strom', internet: 'Internet' })[x]).join(', ')}`);
  const werte = new Set(proMonat.map(x => x.einnahmen));
  if (werte.size > 1) hinweise.push(`Einnahmen je Monat: ${proMonat.map(x => `${x.monat}: ${x.einnahmen.toLocaleString('de-DE')} €`).join(' · ')}`);
  if (monate.length && !(einnahmen > 0)) hinweise.push('Keine Untervermietung hinterlegt');
  const ist = istEingaenge(immo, jahr);
  if (ist != null && Math.abs(ist - (einnahmen - rueckzahlungen)) > Math.max(1, einnahmen * 0.01)) hinweise.push(`Laut Mieteingängen eingegangen: ${ist.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € (Soll ${(einnahmen - rueckzahlungen).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €)`);
  const summeKosten = r2(Object.values(k).reduce((a, b) => a + b, 0));
  return {
    typ: 'arbitrage', name: immo.name || 'Unbenannt', adresse: adresseText(immo), monate: monate.length, zeitraum: zeitraumText(monate, jahr),
    zimmer, untermieteText: [...new Set(monate.map(m => wertImMonat(immo, 'untermieteProZimmer', jahr, m)))].map(x => `${zimmer} × ${x.toLocaleString('de-DE')} €`).join(' → '),
    einnahmen, rueckzahlungen, ist, kosten: k, summeKosten, ergebnis: r2(einnahmen - summeKosten), nichtErfasst, proMonat, hinweise,
  };
}

// ── Gesamt ────────────────────────────────────────────────────────────────────
export function steuerJahresDaten(portfolio, jahr) {
  const alle = portfolio || [];
  const kauf = alle.filter(i => i && i.immobilienTyp !== 'mietimmobilie').map(i => kaufZeile(i, jahr)).filter(z => z.monate > 0);
  const arbitrage = alle.filter(i => i && i.immobilienTyp === 'mietimmobilie').map(i => arbitrageZeile(i, jahr)).filter(z => z.monate > 0);
  const summe = (liste, fn) => r2(liste.reduce((s, z) => s + fn(z), 0));
  const kostenSumme = (liste, key) => summe(liste, z => z.kosten[key] || 0);
  const kaufSummen = {
    miete: summe(kauf, z => z.miete), umlagen: summe(kauf, z => z.umlagen), stellplatz: summe(kauf, z => z.stellplatz), rueckzahlungen: summe(kauf, z => z.rueckzahlungen), einnahmen: summe(kauf, z => z.einnahmen),
    kosten: Object.fromEntries(['schuldzinsen', 'grundsteuer', 'versicherung', 'verwaltung', 'hausgeld', 'strom', 'internet', 'heizung', 'rundfunk', 'weitere', 'fahrtkosten', 'erhaltung', 'nachforderung'].map(k => [k, kostenSumme(kauf, k)])),
    summeKosten: summe(kauf, z => z.summeKosten), ergebnis: summe(kauf, z => z.ergebnis),
    warmmiete: kauf.some(z => z.mietmodell === 'warmmiete'),
  };
  const arbSummen = {
    einnahmen: summe(arbitrage, z => z.einnahmen), rueckzahlungen: summe(arbitrage, z => z.rueckzahlungen),
    kosten: Object.fromEntries(['miete', 'strom', 'internet', 'rundfunk', 'weitere', 'nachforderung'].map(k => [k, kostenSumme(arbitrage, k)])),
    summeKosten: summe(arbitrage, z => z.summeKosten), ergebnis: summe(arbitrage, z => z.ergebnis),
  };
  // Adressen: gleiche Straße mit verschiedenen PLZ
  const allgemein = [];
  const strasseZuPlz = {};
  alle.forEach(i => {
    const str = String(i?.adresse || '').toLowerCase().replace(/str(\.|asse|aße)/g, 'str').replace(/\s+/g, ' ').replace(/\s*\d.*$/, '').trim();
    if (!str || !i?.plz) return;
    (strasseZuPlz[str] = strasseZuPlz[str] || new Set()).add(String(i.plz).trim());
  });
  Object.entries(strasseZuPlz).forEach(([s, plz]) => { if (plz.size > 1) allgemein.push(`Adresse prüfen: „${s}“ mit verschiedenen PLZ (${[...plz].join(', ')})`); });
  return { jahr, kauf, arbitrage, kaufSummen, arbSummen, ergebnis: r2(kaufSummen.ergebnis + arbSummen.ergebnis), allgemein };
}

// Für die Excel-Datei: Zahlen als echte Zahlen mit Euro-Format
export const EURO_FORMAT = '#,##0.00 "€"';
export function zahlenFormatieren(ws, XLSX) {
  const bereich = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = bereich.s.r; r <= bereich.e.r; r++) {
    for (let c = bereich.s.c; c <= bereich.e.c; c++) {
      const zelle = ws[XLSX.utils.encode_cell({ r, c })];
      if (zelle && zelle.t === 'n' && !zelle.keinEuro) zelle.z = EURO_FORMAT;
    }
  }
  return ws;
}
