// Steuer-Export: eine Rechnung für Excel + PDF, monatsgenau, keine NaN, keine AfA
import { steuerJahresDaten, kaufZeile, arbitrageZeile } from '../src/utils/steuerExport.js';
import { erstelleSteuerDateien } from '../src/utils/steuerExportDateien.js';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { applyPlugin } from 'jspdf-autotable';
applyPlugin(jsPDF);

let fehler = 0, ok = 0;
const pruefe = (b, t) => { if (b) ok++; else { fehler++; console.log('✗', t); } };
const gleich = (a, b, t) => pruefe(JSON.stringify(a) === JSON.stringify(b), `${t}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 60000);

// 1 · NaN: Kosten-Anpassung ohne Kaltmiete + Pauschalmiete
const fichten = {
  id: 'f', name: 'Fichten', plz: '93413', adresse: 'Fichtenstr.  9', immobilienTyp: 'kaufimmobilie', kaufdatum: '2020-01-01', kaufpreis: 150000,
  kaltmiete: 900, vermietungsmodell: 'warmmiete', hausgeld: 200, grundsteuerMonat: '', versicherungMonat: 0,
  mietAnpassungen: [{ datum: '2025-03-01', hausgeld: 220 }, { datum: '2025-07-01', kaltmiete: 950, grund: 'Mieterhöhung' }],
  fahrtenProMonat: 1, entfernungKm: 30, kmPauschale: 0.3, finanzierungsphasen: [],
};
const zf = kaufZeile(fichten, 2025);
gleich(zf.miete, 900 * 6 + 950 * 6, 'Miete monatsgenau mit Erhöhung, keine NaN trotz Kosten-Anpassung');
pruefe(Number.isFinite(zf.ergebnis), 'Ergebnis ist eine Zahl');
gleich(zf.mieteLabel, 'Mieteinnahmen inkl. Nebenkosten (Pauschalmiete)', 'Pauschalmiete richtig benannt');
gleich(zf.kosten.hausgeld, 200 * 2 + 220 * 10, 'Hausgeld monatsgenau');
gleich(zf.kosten.fahrtkosten, 1 * 12 * 30 * 2 * 0.3, 'Fahrtkosten enthalten');
gleich(zf.nichtErfasst, ['grundsteuer', 'versicherung'], 'Grundsteuer/Versicherung „nicht erfasst“');
gleich(zf.adresse, '93413 Fichtenstr. 9', 'Adresse ohne doppelte Leerzeichen');
gleich(zf.zeitraum, '01/2025–12/2025', 'Zeitraum ganzes Jahr');

// 2/3 · Arbitrage ab November, Wert ändert sich im Jahr
const wuerm = {
  id: 'w', name: 'Würm 7', plz: '93059', adresse: 'Würmstr. 7', immobilienTyp: 'mietimmobilie', mietvertragStart: '2025-11-01',
  anzahlZimmerVermietet: 4, untermieteProZimmer: 475, eigeneWarmmiete: 1100, arbitrageGEZ: null, arbitrageStrom: 60,
  mietAnpassungen: [{ datum: '2025-12-01', untermieteProZimmer: 500 }, { datum: '2025-10-01', hausgeld: 1 }],
};
const zw = arbitrageZeile(wuerm, 2025);
gleich([zw.monate, zw.zeitraum], [2, '11/2025–12/2025'], 'Arbitrage nur ab Mietbeginn');
gleich(zw.einnahmen, 4 * 475 + 4 * 500, 'Einnahmen mit Erhöhung im Dezember');
gleich(zw.kosten.rundfunk, 2 * 18.36, 'Rundfunk leer = 18,36 € wie im Cashflow');
pruefe(zw.hinweise.some(h => /11\/2025: 1\.900 € · 12\/2025: 2\.000 €/.test(h)), 'Monatswerte als Hinweis (nachvollziehbar)');
pruefe(zw.nichtErfasst.includes('weitere') && zw.nichtErfasst.includes('internet'), 'Weitere Kosten/Internet „nicht erfasst“');

// 7 · Rundfunk 0,01 € → Warnung
const amper = { id: 'a', name: 'Amper7.1', plz: '93057', adresse: 'Amperstrasse 7', immobilienTyp: 'mietimmobilie', mietvertragStart: '2024-01-01', anzahlZimmerVermietet: 2, untermieteProZimmer: 400, eigeneWarmmiete: 500, arbitrageGEZ: 0.01, mietAnpassungen: [] };
const za = arbitrageZeile(amper, 2025);
gleich(za.kosten.rundfunk, 0.12, 'Eingetragener Wert wird nicht still überschrieben');
pruefe(za.hinweise.some(h => /Rundfunkbeitrag 0,01 €\/Monat unplausibel/.test(h)), 'Rundfunk 0,01 € → Warnung');

// 8 · gleiche Straße, verschiedene PLZ
const amper2 = { ...amper, id: 'a2', name: 'Amper7.2', plz: '93059', adresse: 'Amperstraße 7.2' };
const D = steuerJahresDaten([fichten, wuerm, amper, amper2], 2025);
pruefe(D.allgemein.some(h => /verschiedenen PLZ \(93057, 93059\)/.test(h)), 'Adresse: gleiche Straße mit zwei PLZ gemeldet');

// 9 · Stellplatzmiete ist Einnahme (wie im Cashflow)
const einfach = { id: 's', name: 'Park', immobilienTyp: 'kaufimmobilie', kaufdatum: '2025-07-01', kaufpreis: 200000, kaltmiete: 1000, grundsteuerMonat: 20, versicherungMonat: 10, mietAnpassungen: [], finanzierungsphasen: [], vollEigenfinanziert: true };
const sp = { vorhanden: true, istVermietet: true, monatlicheMiete: 50, anzahl: 2 };
const zs = kaufZeile({ ...einfach, stellplatz: sp }, 2025);
gleich([zs.miete, zs.stellplatz, zs.einnahmen, zs.ergebnis], [6000, 600, 6600, 6600 - 180], 'Stellplatz nur für die Monate im Bestand');
gleich(kaufZeile({ ...einfach, stellplatz: { ...sp, istVermietet: false } }, 2025).einnahmen, 6000, 'nicht vermieteter Stellplatz zählt nicht');
gleich(kaufZeile({ ...einfach, stellplatz: { ...sp, vorhanden: false } }, 2025).einnahmen, 6000, 'ausgeschalteter Stellplatz zählt nicht');

// 10 · GbR: eigener Anteil, mit Hinweis auf das ganze Objekt
const zg = kaufZeile({ ...einfach, stellplatz: sp, eigentumsform: 'gbr', userAnteil: 50 }, 2025);
gleich([zg.miete, zg.stellplatz, zg.einnahmen, zg.summeKosten, zg.ergebnis], [3000, 300, 3300, 90, 3210], 'GbR: halbe Beträge');
pruefe(zg.hinweise.some(h => /Anteil von 50 %.*Einnahmen 6\.600,00 €.*Werbungskosten 180,00 €/.test(h)), 'GbR: Hinweis mit Werten des ganzen Objekts');
gleich(kaufZeile({ ...einfach, eigentumsform: 'allein', userAnteil: 50 }, 2025).einnahmen, 6000, 'Alleineigentum ignoriert alten Anteil');
const dg = erstelleSteuerDateien([{ ...einfach, stellplatz: sp, eigentumsform: 'gbr', userAnteil: 50 }], 2025, { XLSX, jsPDF });
const blattK = XLSX.utils.sheet_to_json(dg.wb.Sheets.Kaufimmobilien);
gleich([blattK[0].Stellplatz, blattK[0]['Einnahmen gesamt'], blattK[0].Ergebnis, blattK[1].Ergebnis], [300, 3300, 3210, 3210], 'Excel: Spalten passen zu den Überschriften');
pruefe(XLSX.utils.sheet_to_json(dg.wb.Sheets['Übersicht'], { header: 1 }).some(r => /nur dein Anteil enthalten \(Park 50 %\)/.test(r[0] || '')), 'Excel-Übersicht nennt den Anteil');

// Summen = Detailzeilen
const s = (l, f) => Math.round(l.reduce((a, z) => a + f(z), 0) * 100) / 100;
gleich(D.kaufSummen.einnahmen, s(D.kauf, z => z.einnahmen), 'Kauf: Summe Einnahmen = Details');
gleich(D.kaufSummen.summeKosten, s(D.kauf, z => z.summeKosten), 'Kauf: Summe Kosten = Details (inkl. Fahrtkosten)');
gleich(D.arbSummen.einnahmen, s(D.arbitrage, z => z.einnahmen), 'Arbitrage: Summe = Details');
gleich(D.ergebnis, Math.round((D.kaufSummen.ergebnis + D.arbSummen.ergebnis) * 100) / 100, 'Gesamtergebnis');
pruefe(!JSON.stringify(D).match(/afa/i), 'Keine AfA in den Daten');

// Objekte außerhalb des Jahres
gleich(steuerJahresDaten([{ ...wuerm, mietvertragStart: '2026-02-01' }], 2025).arbitrage.length, 0, 'Mietbeginn nach dem Jahr → nicht im Export');
gleich(steuerJahresDaten([{ ...fichten, aktiv: false, aufgabedatum: '2024-06-30' }], 2025).kauf.length, 0, 'Verkauft vor dem Jahr → nicht im Export');
gleich(kaufZeile({ ...fichten, kaufdatum: '2025-05-15', mietAnpassungen: [] }, 2025).miete, 900 * 8, 'Kauf im Mai → 8 Monate');

// MFH
const mfh = { id: 'm', name: 'MFH', immobilienTyp: 'mehrfamilienhaus', kaufdatum: '2019-01-01', wohnungen: [
  { name: 'WE 1', kaltmiete: 600, mieterName: 'A', mietbeginn: '2018-01-01' },
  { name: 'WE 2', kaltmiete: 500, mieterName: 'B', mietbeginn: '2025-07-01' }], hauskosten: { grundsteuer: 30, versicherung: 40 } };
const zm = kaufZeile(mfh, 2025);
gleich(zm.miete, 600 * 12 + 500 * 6, 'MFH: Miete je Wohnung ab Mietbeginn');
pruefe(Number.isFinite(zm.ergebnis) && zm.kosten.grundsteuer === 360, 'MFH: Hauskosten im Export');

// Ist laut Mieteingängen
const mitIst = { ...fichten, mietEingaenge: [{ monat: '2025-01', betrag: 900, typ: 'kaltmiete' }] };
pruefe(kaufZeile(mitIst, 2025).hinweise.some(h => /Laut Mieteingängen eingegangen: 900,00 €/.test(h)), 'Ist-Mieteingänge werden gegenübergestellt');

// Nachforderung (Strom-Nachzahlung 2025): Raten an den Anbieter = Kosten, Rückzahlungen der Mieter = Einnahmen
const mitNf = { ...fichten, nachforderungen: [{ id: 'n1', titel: 'Stromnachzahlung 2025', gesamt: 600, eigenanteil: 0,
  anbieter: { betragMonat: 600, ab: '2025-04', monate: 1 },
  mieter: [{ id: 'm1', name: 'Mieter', anteil: 600, zuschlag: 100, ab: '2025-05', zahlungen: [{ id: 'z1', monat: '2025-05', betrag: 100 }, { id: 'z2', monat: '2025-06', betrag: 100 }] }] }] };
const zn = kaufZeile(mitNf, 2025);
gleich([zn.kosten.nachforderung, zn.rueckzahlungen, zn.einnahmen - zf.einnahmen, zn.ergebnis - zf.ergebnis], [600, 200, 200, -400], 'Nachforderung: 600 € Kosten, 200 € Rückzahlungen im Export');
const Dn = steuerJahresDaten([mitNf], 2025);
gleich([Dn.kaufSummen.kosten.nachforderung, Dn.kaufSummen.rueckzahlungen], [600, 200], 'Nachforderung in den Summen');

// Fahrtkosten „Einzeln“ (Fahrtenliste)
const einzeln = { ...fichten, fahrtkostenModus: 'manuell', fahrtenListe: [{ datum: '2025-03-01', km: 30, grund: 'Übergabe' }, { datum: '2025-08-10', km: 30 }, { datum: '2024-12-01', km: 30 }] };
gleich(kaufZeile(einzeln, 2025).kosten.fahrtkosten, 2 * 30 * 2 * 0.3, 'Fahrtkosten aus Fahrtenliste (nur Fahrten 2025)');

// 6 · Excel: Zahlen als Zahlen mit €-Format, keine AfA; PDF erzeugt
const { wb, pdf, hinweise } = erstelleSteuerDateien([fichten, wuerm, amper, amper2, mfh], 2025, { XLSX, jsPDF });
const ue = wb.Sheets['Übersicht'];
const zellen = Object.entries(ue).filter(([k]) => !k.startsWith('!'));
const ergebnisZeile = zellen.find(([, c]) => c.v === 'STEUERLICHES ERGEBNIS GESAMT');
const betrag = ue[ergebnisZeile[0].replace('A', 'B')];
pruefe(betrag.t === 'n' && betrag.z === '#,##0.00 "€"', 'Excel: Betrag ist Zahl mit €-Format');
const alleTexte = wb.SheetNames.flatMap(n => Object.entries(wb.Sheets[n]).filter(([k]) => !k.startsWith('!')).map(([, c]) => String(c.v)));
pruefe(!alleTexte.some(t => /\bAfA\b/.test(t)), 'Excel: keine AfA');
pruefe(!alleTexte.some(t => /NaN/.test(t)), 'Excel: kein NaN');
pruefe(alleTexte.includes('nicht erfasst'), 'Excel: „nicht erfasst“ statt 0');
pruefe(wb.SheetNames.includes('Hinweise') && hinweise.length > 0, 'Excel: Blatt „Hinweise“');
const kaufBlatt = XLSX.utils.sheet_to_json(wb.Sheets.Kaufimmobilien, { header: 1 });
pruefe(kaufBlatt[0].includes('Zeitraum') && kaufBlatt[0].includes('Fahrtkosten'), 'Excel: Spalten Zeitraum + Fahrtkosten');
const pdfText = pdf.output();
pruefe(pdfText.length > 1000 && !/NaN/.test(pdfText), 'PDF erzeugt, ohne NaN');

console.log(fehler ? `Steuer-Export: ${fehler} Fehler, ${ok} ok` : `Steuer-Export: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
