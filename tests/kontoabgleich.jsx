// Kontoabgleich: CSV-Formate verschiedener Banken + Vorschläge + Übernehmen
import { kontoauszugLesen, betragLesen, datumLesen, textAusBytes } from '../src/utils/kontoimport.js';
import { abgleich, anwenden, merke, mietMonat, kategorienFuer, einmalzahlungenTrennen, regelMuster } from '../src/utils/kontoabgleich.js';
import { cashflowMonat } from '../src/utils/berechnung.js';
import { getJahresDurchschnittFuerFeld } from '../src/utils/miete.js';

let fehler = 0, ok = 0;
const pruefe = (bed, name) => { if (bed) { ok++; } else { fehler++; console.log('✗', name); } };
const gleich = (a, b, name) => pruefe(JSON.stringify(a) === JSON.stringify(b), `${name}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

// ── Zahlen/Daten ──
gleich(betragLesen('-1.234,56'), -1234.56, 'DE Tausender');
gleich(betragLesen('1,234.56'), 1234.56, 'EN Tausender');
gleich(betragLesen('-290.00'), -290, 'EN Punkt');
gleich(betragLesen('290,00-'), -290, 'nachgestelltes Minus');
gleich(betragLesen('18,36 €'), 18.36, 'Euro-Zeichen');
gleich(betragLesen('1.500', { deutsch: true }), 1500, 'DE 1.500');
gleich(datumLesen('03.02.2025'), '2025-02-03', 'Datum DE');
gleich(datumLesen('03.02.25'), '2025-02-03', 'Datum DE kurz');
gleich(datumLesen('2025-02-03'), '2025-02-03', 'Datum ISO');
gleich(datumLesen('2025-02-03 10:11:12'), '2025-02-03', 'Datum Revolut');

// ── Bankformate ──
const monate = (f) => Array.from({ length: 12 }, (_, i) => f(i + 1));
const p2 = (n) => String(n).padStart(2, '0');

const n26 = '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n'
  + monate(m => [
    `2025-${p2(m)}-01,2025-${p2(m)}-01,"Max Mieter",DE11111111111111111111,Credit Transfer,"Miete ${p2(m)}/2025",Hauptkonto,850.00,,,`,
    `2025-${p2(m)}-02,2025-${p2(m)}-02,"Hausverwaltung Müller GmbH",DE22222222222222222222,Direct Debit,"Hausgeld WE 3",Hauptkonto,${m >= 3 ? '-312.00' : '-290.00'},,,`,
    `2025-${p2(m)}-05,2025-${p2(m)}-05,"REWE",,Presentment,"",Hauptkonto,-54.20,,,`,
    `2025-${p2(m)}-10,2025-${p2(m)}-10,"Telekom Deutschland GmbH",,Direct Debit,"Rechnung ${m}",Hauptkonto,-39.95,,,`,
    ...(m % 3 === 1 ? [`2025-${p2(m)}-15,2025-${p2(m)}-15,"Rundfunk ARD ZDF DRadio",,Direct Debit,"Beitragsnummer 123",Hauptkonto,-55.08,,,`] : []),
    ...(m % 3 === 2 ? [`2025-${p2(m)}-15,2025-${p2(m)}-15,"Stadtkasse Erfurt",,Direct Debit,"Grundsteuer B",Hauptkonto,-60.00,,,`] : []),
    `2025-${p2(m)}-30,2025-${p2(m)}-30,"Sparkasse",,Direct Debit,"Darlehen 4711 Rate",Hauptkonto,-820.00,,,`,
  ].join('\n')).join('\n');
const r1 = kontoauszugLesen(n26);
pruefe(!r1.fehler, 'N26 gelesen ' + r1.fehler);
gleich(r1.bank, 'N26', 'N26 erkannt');
pruefe(r1.buchungen.length === 68, 'N26 Buchungen ' + r1.buchungen.length);

const sparkasse = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"\n'
  + '"DE00";"03.02.25";"03.02.25";"GUTSCHR. UEBERWEISUNG";"Miete Februar";"Max Mieter";"DE11111111111111111111";"XXX";"850,00";"EUR";"Umsatz gebucht"\n'
  + '"DE00";"04.02.25";"04.02.25";"FOLGELASTSCHRIFT";"Hausgeld";"WEG Lindenstr. 5";"DE22";"XXX";"-1.290,00";"EUR";"Umsatz gebucht"\n';
const r2 = kontoauszugLesen(textAusBytes(new TextEncoder().encode(sparkasse)));
gleich(r2.bank, 'Sparkasse', 'Sparkasse erkannt');
gleich(r2.buchungen.map(b => b.betrag), [850, -1290], 'Sparkasse Beträge');
gleich(r2.buchungen[0].name, 'Max Mieter', 'Sparkasse Name');

const ing = 'Umsatzanzeige;Datei erstellt am: 10.01.2026\n\nIBAN;DE12 3456\nKontoname;Girokonto\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n'
  + '01.03.2025;01.03.2025;Max Mieter;Gutschrift;Miete 03/2025;5.000,00;EUR;850,00;EUR\n'
  + '02.03.2025;02.03.2025;Vodafone GmbH;Lastschrift;Kabel Internet;4.150,00;EUR;-34,99;EUR\n';
const r3 = kontoauszugLesen(ing);
gleich(r3.bank, 'ING', 'ING erkannt (mit Vorspann)');
gleich(r3.buchungen.map(b => [b.datum, b.betrag, b.name]), [['2025-03-01', 850, 'Max Mieter'], ['2025-03-02', -34.99, 'Vodafone GmbH']], 'ING Buchungen');

const dkb = '"Girokonto";"DE00"\n""\n"Kontostand vom 31.12.2025:";"1.000 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID";"Mandatsreferenz";"Kundenreferenz"\n'
  + '"01.04.25";"01.04.25";"Gebucht";"Max Mieter";"Ich";"Miete April";"Eingang";"DE11111111111111111111";"850";"";"";""\n'
  + '"02.04.25";"02.04.25";"Gebucht";"Ich";"ARD ZDF Deutschlandradio Beitragsservice";"Rundfunk 04.2025 - 06.2025";"Ausgang";"DE33";"-55,08";"";"";""\n';
const r4 = kontoauszugLesen(dkb);
gleich(r4.bank, 'DKB', 'DKB erkannt');
gleich(r4.buchungen.map(b => b.name), ['Max Mieter', 'ARD ZDF Deutschlandradio Beitragsservice'], 'DKB Name je Richtung');

const vr = 'Bezeichnung Auftragskonto;IBAN Auftragskonto;BIC Auftragskonto;Bankname Auftragskonto;Buchungstag;Valutadatum;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;BIC (SWIFT-Code) Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag;Waehrung;Saldo nach Buchung;Bemerkung;Kategorie;Steuerrelevant;Glaeubiger ID;Mandatsreferenz\n'
  + 'Giro;DE99;GENO;VR Bank;05.05.2025;05.05.2025;Max Mieter;DE11111111111111111111;X;Gutschrift;Miete Mai;850,00;EUR;100,00;;;;;\n';
const r5 = kontoauszugLesen(vr);
gleich(r5.bank, 'Volks-/Raiffeisenbank', 'VR erkannt');
gleich(r5.buchungen[0].iban, 'DE11111111111111111111', 'VR richtige IBAN-Spalte');

const comdirect = '"Umsätze Girokonto";"Zeitraum: 365 Tage";\n\n"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";\n'
  + '"06.06.2025";"06.06.2025";"Lastschrift / Belastung";"Auftraggeber: Stadtwerke Erfurt Buchungstext: Strom Abschlag";"-45,00";\n';
const r6 = kontoauszugLesen(comdirect);
gleich(r6.bank, 'comdirect', 'comdirect erkannt');
gleich(r6.buchungen[0].betrag, -45, 'comdirect Betrag');
pruefe(/Stadtwerke/.test(r6.buchungen[0].zweck), 'comdirect Text im Zweck');

const db = 'Umsätze Girokonto;Zeitraum: 01.01.2025 - 31.12.2025\n\nBuchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN;BIC;Kundenreferenz;Mandatsreferenz ;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung\n'
  + '07.07.2025;07.07.2025;SEPA-Lastschrift;Provinzial Versicherung;Wohngebäude;DE44;X;;;;;;;;;-480,00;;EUR\nKontostand;31.12.2025;;;1.000,00;EUR\n';
const r7 = kontoauszugLesen(db);
gleich(r7.bank, 'Deutsche Bank', 'Deutsche Bank erkannt');
gleich(r7.buchungen.map(b => b.betrag), [-480], 'Deutsche Bank Soll-Spalte, Fußzeile ignoriert');

const revolut = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nTRANSFER,Current,2025-08-01 09:00:00,2025-08-01 09:01:00,Miete von Max Mieter,850.00,0.00,EUR,COMPLETED,900.00\n';
const r8 = kontoauszugLesen(revolut);
gleich(r8.bank, 'Revolut', 'Revolut erkannt');
gleich(r8.buchungen[0].betrag, 850, 'Revolut Betrag');

const unbekannt = 'Spalte A;Spalte B;Spalte C\nx;y;z\n';
pruefe(!!kontoauszugLesen(unbekannt).fehler, 'Unbekanntes Format → Zuordnung von Hand');

// ── Mietmonat ──
gleich(mietMonat({ datum: '2025-02-27', zweck: '' }), '2025-03', 'Ende Monat → Folgemonat');
gleich(mietMonat({ datum: '2025-03-02', zweck: 'Miete Februar' }), '2025-02', 'Monat im Zweck');
gleich(mietMonat({ datum: '2025-03-02', zweck: 'Miete 01/2025' }), '2025-01', 'MM/JJJJ im Zweck');
gleich(mietMonat({ datum: '2024-12-28', zweck: 'Miete Januar' }), '2025-01', 'Januar im Dezember gezahlt');

// ── Abgleich ETW ──
const etw = {
  id: 1, immobilienTyp: 'kaufimmobilie', name: 'ETW Erfurt', kaufdatum: '2020-01-01', kaltmiete: 700, vermietungsmodell: 'kaltmiete_nk', nebenkostenVomMieter: 150,
  hausgeld: 290, internet: 0, rundfunk: 0, grundsteuerMonat: 25, versicherungMonat: 0,
  mietAnpassungen: [], mietEingaenge: [{ id: 5, datum: '2025-01-03', monat: '2025-01', betrag: 850, typ: 'kaltmiete' }],
  finanzierungsphasen: [{ kreditinstitut: 'Sparkasse', betrag: 200000, zinssatz: 3, tilgung: 2, startdatum: '2020-01-01', laufzeitJahre: 10 }],
  finanzierungsbetrag: 200000, zinssatz: 3, tilgung: 2,
};
const heute = new Date(2026, 0, 10);
const e = abgleich(etw, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
const arten = (art) => e.vorschlaege.filter(v => v.art === art);
gleich(arten('mieteingang').length, 11, 'Miete: 11 Vorschläge (Januar schon erfasst)');
pruefe(e.passt.some(p => /Januar 2025/.test(p.titel)), 'Januar als passt');
const hg = arten('kostenanpassung').filter(v => v.daten.ziel.feld === 'hausgeld');
gleich(hg.map(v => [v.daten.datum, v.daten.wert]), [['2025-03-01', 312]], 'Hausgeld ab März 312 (Jan/Feb passen)');
// Vermietete ETW ohne hinterlegte GEZ/Internet: private Zahlungen NICHT als Objektkosten vorschlagen
pruefe(!e.vorschlaege.some(v => ['internet', 'rundfunk'].includes(v.daten?.ziel?.feld)), 'GEZ/Internet nicht vorgeschlagen (wahrscheinlich privat)');
pruefe(e.unzugeordnet.some(b => b.vermutet === 'rundfunk') && e.unzugeordnet.some(b => b.vermutet === 'internet'), 'GEZ/Internet unter Weitere Buchungen mit Vermutung');
// Möblierte ETW, bei der GEZ und Internet hinterlegt sind → wird verglichen
const etwM = { ...etw, rundfunk: 15, internet: 30 };
const eM = abgleich(etwM, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
const inet = eM.vorschlaege.filter(v => v.art === 'kostenanpassung' && v.daten.ziel.feld === 'internet');
gleich(inet.map(v => [v.daten.datum, v.daten.wert]), [['2025-01-01', 39.95]], 'Internet hinterlegt 30 → ab Januar 39,95');
const gez = eM.vorschlaege.filter(v => v.art === 'kostenanpassung' && v.daten.ziel.feld === 'rundfunk');
gleich(gez.map(v => v.daten.wert), [18.36], 'GEZ vierteljährlich → 18,36/Monat');
const gs = arten('feldSetzen').filter(v => v.daten.ziel.feld === 'grundsteuerMonat');
gleich(gs.map(v => v.daten.wert), [20], 'Grundsteuer 240/Jahr → 20/Monat');
pruefe(e.hinweise.some(h => h.kategorie === 'kredit') || e.passt.some(p => p.kategorie === 'kredit'), 'Kreditrate geprüft');
pruefe(e.unzugeordnet.some(b => b.name === 'REWE'), 'REWE unzugeordnet');
pruefe(!e.vorschlaege.some(v => v.art === 'mietanpassung'), 'Keine Mietanpassung, wenn Miete stimmt');

// Übernehmen: nur bestätigte
const gewaehlt = [...arten('mieteingang').slice(0, 2), ...hg, ...gs];
const neu = anwenden(etw, gewaehlt);
gleich(neu.mietEingaenge.length, 3, 'Zwei Mieteingänge übernommen');
pruefe(neu.mietEingaenge.every((x, i) => i === 0 || x.konto), 'konto-ID gesetzt');
gleich(neu.grundsteuerMonat, 20, 'Grundsteuer gesetzt');
gleich(neu.internet, 0, 'Internet nicht übernommen → unverändert');
gleich(getJahresDurchschnittFuerFeld(neu, 2025, 'hausgeld'), (290 * 2 + 312 * 10) / 12, 'Hausgeld-Jahresschnitt rückwirkend richtig');
gleich(getJahresDurchschnittFuerFeld(neu, 2024, 'hausgeld'), 290, 'Vorjahr unverändert');
pruefe(Number.isFinite(cashflowMonat(neu, new Date(2025, 5, 15)).nach), 'Cashflow rechnet');

// Zweiter Abgleich: übernommene sind „passt“, nichts doppelt
const e2 = abgleich(neu, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
gleich(e2.vorschlaege.filter(v => v.art === 'mieteingang').length, 9, 'Nach Übernahme: 9 offen');
pruefe(!e2.vorschlaege.some(v => v.daten?.ziel?.feld === 'hausgeld'), 'Hausgeld jetzt passend');
pruefe(!e2.vorschlaege.some(v => v.daten?.ziel?.feld === 'grundsteuerMonat'), 'Grundsteuer jetzt passend');
const eM2 = abgleich(anwenden(etwM, gez), r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(!eM2.vorschlaege.some(v => v.daten?.ziel?.feld === 'rundfunk'), 'GEZ nach Übernahme passend');

// Ablehnen merken
const abgel = merke(etwM, { abgelehnt: [inet[0].key] });
const e3 = abgleich(abgel, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(!e3.vorschlaege.some(v => v.key === inet[0].key) && e3.abgelehnt.some(v => v.key === inet[0].key), 'Abgelehnt bleibt abgelehnt');

// Regel: REWE von Hand → ignorieren, Telekom → ignorieren (eigener Anschluss)
const mitRegel = merke(etwM, { regel: { muster: 'telekom deutschland gmbh', kategorie: 'ignorieren' } });
const e4 = abgleich(mitRegel, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(!e4.vorschlaege.some(v => v.daten?.ziel?.feld === 'internet'), 'Regel ignorieren wirkt');

// Miete dauerhaft anders → Vorschlag Mietanpassung
const etwAlt = { ...etw, kaltmiete: 650, mietEingaenge: [] };
const e5 = abgleich(etwAlt, r1.buchungen, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(!e5.vorschlaege.some(v => v.art === 'mietanpassung'), 'Abweichende Miete: keine automatische Änderung');
pruefe(e5.hinweise.some(h => /Miete seit Januar 2025: 850,00 € statt 800,00 €/.test(h.titel)), 'Abweichende Miete: Hinweis');
// Mietminderung → Hinweis, keine Senkung
const minderung = r1.buchungen.map(b => (b.name === 'Max Mieter' && b.datum >= '2025-06' ? { ...b, betrag: 765 } : b));
const e5b = abgleich(etw, minderung, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(e5b.hinweise.some(h => /Minderung/.test(h.text)) && !e5b.vorschlaege.some(v => v.art === 'mietanpassung'), 'Minderung nur als Hinweis');

// Monate ohne Zahlung → Hinweis
const ohneMaerz = r1.buchungen.filter(b => !(b.name === 'Max Mieter' && b.datum.startsWith('2025-03')));
const e6 = abgleich(etw, ohneMaerz, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
pruefe(e6.hinweise.some(h => /März 2025/.test(h.titel)), 'Fehlende März-Miete gemeldet');

// ── MFH ──
const mfh = {
  id: 2, immobilienTyp: 'mehrfamilienhaus', kaufdatum: '2019-01-01',
  wohnungen: [{ name: 'WE 1', kaltmiete: 850, mieterName: 'Max Mieter', mietEingaenge: [] }, { name: 'WE 2', kaltmiete: 600, mieterName: 'Erika Muster', mietEingaenge: [] }],
  hauskosten: { hausverwaltung: 100, instandhaltung: 0, grundsteuer: 0, versicherung: 0, strom: 0, internet: 0, sonstige: 0 },
};
const e7 = abgleich(mfh, r1.buchungen, { jahr: 2025, heute });
pruefe(e7.vorschlaege.filter(v => v.art === 'mieteingangWE' && v.daten.wohnung === 0).length === 12, 'MFH: Miete WE 1 zugeordnet');
pruefe(e7.hinweise.some(h => /WE 2/.test(h.titel)), 'MFH: WE 2 ohne Zahlung gemeldet');
const mfhNeu = anwenden(mfh, e7.vorschlaege.filter(v => v.art === 'mieteingangWE').slice(0, 1).concat(e7.vorschlaege.filter(v => v.art === 'feldSetzen')));
gleich(mfhNeu.wohnungen[0].mietEingaenge.length, 1, 'MFH: Mieteingang an der Wohnung');
pruefe(kategorienFuer(mfh).some(([k]) => k === 'miete:1'), 'MFH: Zuordnung je Wohnung wählbar');

// ── Arbitrage ──
const arb = { id: 3, immobilienTyp: 'mietimmobilie', eigeneWarmmiete: 1100, untermieteProZimmer: 500, anzahlZimmerVermietet: 3, arbitrageInternet: 30, mietAnpassungen: [], mietEingaenge: [] };
const arbBuch = kontoauszugLesen('Buchungstag;Empfänger;Verwendungszweck;Betrag\n' + monate(m => `01.${p2(m)}.2025;Vermieter Schulz;Miete Wohnung;-1.150,00\n02.${p2(m)}.2025;Vodafone;Internet;-30,00`).join('\n')).buchungen;
const e8 = abgleich(arb, arbBuch, { jahr: 2025, heute });
const hm = e8.vorschlaege.filter(v => v.daten?.ziel?.feld === 'eigeneWarmmiete');
gleich(hm.map(v => [v.daten.datum, v.daten.wert]), [['2025-01-01', 1150]], 'Arbitrage: Warmmiete an Vermieter 1100 → 1150');
pruefe(e8.passt.some(p => /Internet/.test(p.titel)), 'Arbitrage: Internet passt');
const arbNeu = anwenden(arb, hm);
pruefe(arbNeu.mietAnpassungen.some(a => a.eigeneWarmmiete === 1150), 'Arbitrage: Anpassung eingetragen');

// ── Einmalzahlungen ──
const hgBuch = (betraege) => betraege.map((x, i) => ({ id: 'h' + i, datum: `2025-${p2(i + 1)}-02`, betrag: -x, name: 'Hausverwaltung Müller', iban: '', zweck: 'Hausgeld' }));
const eE = abgleich(etw, hgBuch([290, 290, 290, 290, 290, 890, 290, 290, 290, 290, 290, 290]), { jahr: 2025, heute });
pruefe(!eE.vorschlaege.some(v => v.daten?.ziel?.feld === 'hausgeld'), 'Nachzahlung im Juni: kein Hausgeld-Vorschlag');
pruefe(eE.hinweise.some(h => /Einmalzahlung 600,00 € im Juni 2025/.test(h.titel)), 'Nachzahlung 600 € als Einmalzahlung gemeldet');
const zweiImMonat = [...hgBuch(Array(12).fill(290)), { id: 'x', datum: '2025-07-20', betrag: -1500, name: 'Hausverwaltung Müller', iban: '', zweck: 'Sonderumlage Dach' }];
const eS = abgleich(etw, zweiImMonat, { jahr: 2025, heute });
pruefe(eS.hinweise.some(h => /Einmalzahlung 1.500,00 €/.test(h.titel) && /Sonderumlage/.test(h.text)) && !eS.vorschlaege.some(v => v.daten?.ziel?.feld === 'hausgeld'), 'Sonderumlage im selben Monat erkannt');
const eL = abgleich(etw, hgBuch([290, 290, 290, 290, 290, 290, 290, 290, 290, 290, 290, 312]), { jahr: 2025, heute });
pruefe(!eL.vorschlaege.some(v => v.daten?.ziel?.feld === 'hausgeld') && eL.hinweise.some(h => /Dezember 2025/.test(h.titel)), 'Nur letzter Monat anders: Hinweis statt Vorschlag');

// ── Suchmuster ──
const priv = [
  { id: 'p1', datum: '2025-03-01', betrag: -89, name: 'HUK-Coburg', iban: '', zweck: 'Kfz-Versicherung' },
  { id: 'p2', datum: '2025-03-02', betrag: -45, name: 'Stadtkasse Erfurt', iban: '', zweck: 'Hundesteuer' },
  { id: 'p3', datum: '2025-03-03', betrag: -30, name: 'Sparkasse', iban: '', zweck: 'Kontoführung' },
  { id: 'p4', datum: '2025-03-04', betrag: -20, name: 'Am Weg 5 Bäckerei', iban: '', zweck: '' },
];
const eP = abgleich(etw, priv, { jahr: 2025, heute });
pruefe(eP.unzugeordnet.length === 4 && !eP.vorschlaege.length, 'Kfz-Versicherung, Hundesteuer, Kontoführung der Hausbank, „Weg“ → nicht zugeordnet');

// ── Mehrere Objekte: Miete nur mit Namen/IBAN ──
const fremd = [{ id: 'f1', datum: '2025-03-01', betrag: 850, name: 'Erika Anders', iban: 'DE99', zweck: 'Miete März' }];
pruefe(abgleich(etw, fremd, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute, mehrereObjekte: true }).unzugeordnet[0]?.mieteVermutet, 'Mehrere Objekte: fremde Miete nicht zugeordnet');
pruefe(abgleich(etw, fremd, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute }).vorschlaege.length === 1, 'Ein Objekt + Betrag passt: zugeordnet');
pruefe(abgleich(etw, [{ ...fremd[0], betrag: 300 }], { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute }).vorschlaege.length === 0, 'Betrag passt nicht: nicht zugeordnet');

// ── Verspätete Zahlung: zwei im selben Monat → frühere in den Vormonat ──
const spaet = [
  { id: 's1', datum: '2025-02-27', betrag: 850, name: 'Max Mieter', iban: '', zweck: '' },
  { id: 's2', datum: '2025-03-01', betrag: 850, name: 'Max Mieter', iban: '', zweck: '' },
];
const eV = abgleich({ ...etw, mietEingaenge: [] }, spaet, { mieter: [{ name: 'Max Mieter' }], jahr: 2025, heute });
gleich(eV.vorschlaege.map(v => v.daten.monat).sort(), ['2025-02', '2025-03'], 'Ende Februar gezahlt + Anfang März → Februar und März');

// ── Leerstand: keine Fehlalarme nach Auszug ──
const eA = abgleich({ ...etw, mietEingaenge: [] }, r1.buchungen.filter(b => !(b.name === 'Max Mieter' && b.datum >= '2025-07')), { mieter: [{ name: 'Max Mieter', von: '2020-01-01', bis: '2025-06-30' }], jahr: 2025, heute });
pruefe(!eA.hinweise.some(h => /keine Zahlung/.test(h.titel)), 'Nach Auszug keine „keine Zahlung“-Hinweise');

// ── Kreditrate über Banknamen nur bei passendem Betrag ──
const eK = abgleich(etw, [{ id: 'k1', datum: '2025-03-30', betrag: -9.9, name: 'Sparkasse', iban: '', zweck: 'Entgelt' }], { jahr: 2025, heute });
pruefe(!eK.hinweise.some(h => h.kategorie === 'kredit') && eK.unzugeordnet.length === 1, 'Sparkassen-Entgelt ist keine Kreditrate');

// ── Vorgemerkte Umsätze ──
const dkbVor = dkb.replace('"Gebucht";"Ich"', '"Vorgemerkt";"Ich"');
gleich(kontoauszugLesen(dkbVor).buchungen.length, 1, 'Vorgemerkte Buchung übersprungen');

// ── Posten ohne Verlauf: Warnung ──
pruefe(gs[0].ohneVerlauf && /frühere Jahre/.test(gs[0].text), 'Grundsteuer: Warnung „gilt auch für frühere Jahre“');

// Fehlermeldung der Bank statt CSV (echter Fall: N26, Zeitraum vor Kontoeröffnung)
const n26Fehler = kontoauszugLesen('{"message":"Bad Request: from must be equal or after account open date: 2025-08-28T08:25:55.857057Z"}');
pruefe(/Kontoeröffnung am 28.08.2025/.test(n26Fehler.fehler) && !n26Fehler.rows.length, 'N26-Fehlermeldung verständlich, keine Spaltenzuordnung');
pruefe(/Meldung der Bank/.test(kontoauszugLesen('<html><body>Session abgelaufen</body></html>').fehler || ''), 'HTML statt CSV erkannt');

// ── Praxisfall: ein Konto für mehrere Objekte (N26-Unterkonto), Mieten über Arbeitgeber je Mieter-IBAN ──
{
  const B = (datum, betrag, name, iban, zweck) => ({ id: datum + name + betrag + zweck, datum, betrag, name, iban, zweck });
  const buch = [
    B('2025-09-15', 310, 'Firma GmbH', 'DE01', 'Miete  Mustermann, Anna 08.2025'),
    B('2025-10-15', 310, 'Firma GmbH', 'DE01', 'Miete  Mustermann, Anna 09.2025'),
    B('2025-10-15', 290, 'FIRMA GMBH', 'DE02', ''),
    B('2025-11-14', 290, 'FIRMA GMBH', 'DE02', 'Miete Beispiel Ben'),
    B('2025-10-06', -430, 'Vermieter Eins', 'DE10', 'Miete Pielmuhlerstrasse 36'),
    B('2025-11-04', -430, 'Vermieter Eins', 'DE10', 'Miete Pielmuhlerstrasse 36'),
    B('2025-10-30', -136, 'Versorger GmbH', 'DE20', 'Vertragskonto 204687860 / Wuermstr. 7 /Strom/'),
    B('2025-11-07', -71, 'Versorger GmbH', 'DE20', 'Vertragskonto 204712198 / Pielmuehler Str. 36 /Strom/'),
    B('2025-10-16', -485, 'Vermieterin Zwei', 'DE30', 'Miete 320 EUR - Nebenkosten 165 EUR'),
    B('2025-11-17', -485, 'Vermieterin Zwei', 'DE30', 'Miete 320 EUR - Nebenkosten 165 EUR'),
    B('2025-12-11', -485, 'Vermieterin Zwei', 'DE30', '320 EUR - Nebenkosten 165 EUR'),
  ];
  const amper = { id: 'a', name: 'Amper', adresse: 'Amperstraße 7', immobilienTyp: 'mietimmobilie', untermieteProZimmer: 300, anzahlZimmerVermietet: 2, mietAnpassungen: [], mietEingaenge: [] };
  const objekte = [{ id: 'a', name: 'Amper', adresse: 'Amperstraße 7' }, { id: 'p', name: 'Pielmühler', adresse: 'Pielmühler Str. 36' }, { id: 'w', name: 'Würm', adresse: 'Würmstraße 7' }];
  const e = abgleich(amper, buch, { jahr: 2025, heute, objekte, mieter: [{ name: 'Anna Mustermann' }, { name: 'Ben Beispiel' }] });
  const fremd = e.unzugeordnet.filter(b => b.vermutet === 'anderesObjekt');
  pruefe(fremd.length === 4 && fremd.some(b => b.objektName === 'Pielmühler') && fremd.some(b => b.objektName === 'Würm'), 'Zahlungen mit fremder Adresse → anderes Objekt (mit Namen)');
  pruefe(!e.vorschlaege.some(v => v.daten?.ziel?.feld === 'arbitrageStrom'), 'Strom anderer Objekte nicht vorgeschlagen');
  pruefe(e.vorschlaege.filter(v => v.art === 'mieteingang').length === 4, 'Miete ohne Zweck vom selben Mieterkonto (IBAN) mit erkannt');
  const hm = e.vorschlaege.filter(v => v.daten?.ziel?.feld === 'eigeneWarmmiete');
  gleich(hm.map(v => [v.daten.datum, v.daten.wert]), [['2025-10-01', 485]], 'Hauptmiete: auch Zahlung ohne „Miete“ an denselben Vermieter gezählt');
  pruefe(!e.hinweise.some(h => /Einmalzahlung -/.test(h.titel)), 'Keine negativen Einmalzahlungen');
  // Ohne Portfolio-Daten: zwei Vermieter → Hinweis statt Vorschlag
  const ohne = abgleich({ ...amper, adresse: '' , name: 'Objekt' }, buch.filter(b => !/str/i.test(b.zweck)).concat([B('2025-10-06', -430, 'Vermieter Eins', 'DE10', 'Miete'), B('2025-11-04', -430, 'Vermieter Eins', 'DE10', 'Miete')]), { jahr: 2025, heute });
  pruefe(ohne.hinweise.some(h => /2 verschiedene Empfänger/.test(h.titel)) && !ohne.vorschlaege.some(v => v.daten?.ziel?.feld === 'eigeneWarmmiete'), 'Zwei Vermieter: Hinweis, kein Vorschlag');
  // Strom: zwei Zähler beim selben Versorger → getrennte Serien
  const zwei = einmalzahlungenTrennen([B('2025-10-30', -136, 'V', '', 'Vertragskonto 111111 /Strom/'), B('2025-11-07', -71, 'V', '', 'Vertragskonto 222222 /Strom/'), B('2025-11-30', -136, 'V', '', 'Vertragskonto 111111 /Strom/'), B('2025-12-08', -71, 'V', '', 'Vertragskonto 222222 /Strom/')]);
  pruefe(zwei.einmal.length === 0, 'Zwei Verträge beim selben Versorger: keine falschen Einmalzahlungen');
}

// Namensteile nur als ganzes Wort („Anh“ ≠ „Anhang“)
pruefe(abgleich(etw, [{ id: 'w1', datum: '2025-03-01', betrag: 120, name: 'Anhang GmbH', iban: '', zweck: 'Erstattung' }], { mieter: [{ name: 'Cao Phuong Anh' }], jahr: 2025, heute, mehrereObjekte: true }).vorschlaege.length === 0, 'Mietername nur als ganzes Wort');
pruefe(abgleich(etw, [{ id: 'w2', datum: '2025-03-01', betrag: 310, name: 'Firma GmbH', iban: '', zweck: 'Miete  Cao, Thi 02.2025' }], { mieter: [{ name: 'Cao Phuong Anh' }], jahr: 2025, heute, mehrereObjekte: true }).vorschlaege.length === 1, 'Nachname im Zweck erkannt');

// ── Praxisfall Goethestraße: Hausgeld-Erhöhung, Rückbuchung, Rücklage, Nachzahlung, Verwalterwechsel, Miete nachträglich ──
{
  const B = (datum, betrag, name, zweck, konto = 'Goethe') => ({ id: `${datum}|${betrag}|${name}|${zweck}`, datum, betrag, name, iban: '', zweck, konto });
  const W = 'WEG Goethestr. 10+12+14';
  const buch = [
    ...[1, 2, 3, 4, 5].map(m => B(`2025-0${m}-02`, -120, W, 'mtl. Wohngeld')),
    B('2025-06-02', 120, W, 'Wohngeld'), B('2025-06-02', -120, W, 'mtl. Wohngeld'),
    B('2025-06-03', -260.74, W, 'Rucklage WEG'), B('2025-06-03', -145.04, W, 'Wohngeld'),
    B('2025-07-01', -223.29, W, '13 Nachzahlung WEG'), B('2025-07-01', -145.04, W, 'mtl. Wohngeld'),
    B('2025-08-01', -145.04, W, 'mtl. Wohngeld'), B('2025-09-01', -145.04, W, 'Lastschrift'),
    B('2025-10-01', -145.04, 'Altmann . Reiner Immo', 'Hausgeld 10.25'), B('2025-11-03', -145.04, 'Altmann . Reiner Immo', 'Hausgeld'),
    B('2025-12-01', -145.04, W, 'Hausgeld 12.25'),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => B(`2025-${p2(m)}-15`, 350, 'Firma GmbH', `Miete  ${p2(m === 1 ? 12 : m - 1)}.${m === 1 ? 2024 : 2025}`)),
    B('2025-04-30', -100, 'Hauptkonto', ''), B('2025-12-11', -500, 'Amperstrasse 7.2', ''),
  ];
  const goe = { id: 'g', name: 'Goethestraße', adresse: 'Goethestr. 14', immobilienTyp: 'kaufimmobilie', kaltmiete: 350, vermietungsmodell: 'kaltmiete', hausgeld: 145.04, mietAnpassungen: [], mietEingaenge: [], sonderumlagen: [] };
  const e = abgleich(goe, buch, { jahr: 2025, heute: new Date(2026, 0, 5), kontoNamen: ['Goethe', 'Hauptkonto', 'Amperstrasse 7.2'], kontoGewaehlt: true });
  gleich([e.umbuchungen, e.rueckbuchungen], [2, 1], 'Umbuchungen ausgeblendet, Rückbuchung verrechnet');
  const hg = e.vorschlaege.filter(v => v.art === 'kostenanpassung');
  gleich(hg.map(v => [v.daten.datum, v.daten.wert, v.daten.rueckDatum, v.daten.rueckWert]), [['2025-01-01', 120, '2025-06-01', 145.04]], 'Hausgeld 120 bis Mai, ab Juni 145,04 mit eingetragen');
  const einmal = e.hinweise.filter(h => /Einmalzahlung/.test(h.titel));
  gleich(einmal.map(h => h.titel), ['Hausgeld: Einmalzahlung 260,74 € im Juni 2025', 'Hausgeld: Einmalzahlung 223,29 € im Juli 2025'], 'Nur Rücklage und Nachzahlung als Einmalzahlung');
  gleich([einmal[0].aktionen[0].id, einmal[1].aktionen[0].id], ['ruecklage', 'nachzahlung'], 'Passende Aktion zuerst (Rücklage / Nachzahlung)');
  pruefe(!e.hinweise.some(h => /verschiedene Empfänger/.test(h.titel)), 'Verwalterwechsel ist kein Konflikt');
  pruefe(!e.hinweise.some(h => /Dezember 2025/.test(h.titel)), 'Dezember-Miete kommt erst im Januar → kein Hinweis');
  gleich(e.vorschlaege.filter(v => v.art === 'mieteingang').length, 12, 'Mieten auf dem gewählten Konto ohne Namen erkannt');
  const neu = anwenden(goe, [...hg, { ...einmal[0].aktionen[0] }]);
  gleich(getJahresDurchschnittFuerFeld(neu, 2025, 'hausgeld'), (120 * 5 + 145.04 * 7) / 12, 'Hausgeld 2025 richtig (Jan–Mai 120, ab Juni 145,04)');
  gleich(getJahresDurchschnittFuerFeld(neu, 2026, 'hausgeld'), 145.04, 'Ab Juni dauerhaft 145,04');
  pruefe(neu.sonderumlagen.length === 1 && neu.sonderumlagen[0].zweck === 'ruecklage' && neu.sonderumlagen[0].betrag === 260.74, 'Rücklage als Sonderumlage (Rücklage) erfasst');
  const nb = anwenden(goe, [{ art: 'nichtBezahlt', daten: { monat: '2025-03', wohnung: null } }]);
  pruefe(nb.mietEingaenge[0].ausnahmeTyp === 'nicht_bezahlt' && nb.mietEingaenge[0].monat === '2025-03', 'Prüffall „nicht bezahlt“ wird als Ausnahme vermerkt');
  const aus = abgleich(merke(goe, { abgelehnt: [einmal[1].key] }), buch, { jahr: 2025, heute: new Date(2026, 0, 5), kontoNamen: ['Goethe', 'Hauptkonto', 'Amperstrasse 7.2'], kontoGewaehlt: true });
  pruefe(!aus.hinweise.some(h => h.key === einmal[1].key) && aus.ausgeblendet === 1, 'Ausgeblendeter Prüffall kommt nicht wieder');
}
// Unterkonten erkennen
{
  const { unterkonten } = await import('../src/utils/kontoimport.js');
  const n26Spaces = '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2025-01-02,2025-01-02,"WEG",,"Direct Debit","Hausgeld","Goethestrasse, Cham",-120.00,,,\n2025-01-03,2025-01-03,"Hauptkonto",,"Debit Transfer",,"Fichtenstrasse",-50.00,,,\n2025-01-04,2025-01-04,"X",,"Debit Transfer",,"Fichtenstrasse",-10.00,,,\n';
  const r = kontoauszugLesen(n26Spaces);
  gleich(unterkonten(r.buchungen).map(k => k.name), ['Fichtenstrasse', 'Goethestrasse, Cham'], 'N26 Spaces aus „Account Name“');
}

// ── Zuordnung von Hand: Vermieter (auch bei mehreren Empfängern), nur eine Zahlung, Zeitraum ──
{
  const B = (datum, betrag, name, zweck) => ({ id: `${datum}|${betrag}|${name}`, datum, betrag, name, iban: '', zweck });
  const buch = [
    ...[1, 2, 3, 4, 5, 6].map(m => B(`2025-0${m}-04`, -2000, 'Evi Hamperl', 'Miete')),
    B('2025-04-29', -3051.52, 'Evi Hamperl', 'Nebenkostenabrechnung'),
    ...[2, 3, 4, 5].map(m => B(`2025-0${m}-10`, -1000, 'Anderer Vermieter', 'Miete')),
    B('2025-05-26', -50, 'Khatuna Chkhetia', 'Uberzahlung Miete 04.2025'),
    ...[1, 2, 3, 4, 5, 6].map(m => B(`2025-0${m}-20`, -40, 'Stadtwerke', 'Abschlag Strom')),
  ];
  const arb = { id: 'r', name: 'Rosengasse', immobilienTyp: 'mietimmobilie', eigeneWarmmiete: 0, untermieteProZimmer: 400, anzahlZimmerVermietet: 5, mietAnpassungen: [], mietEingaenge: [] };
  const ohne = abgleich(arb, buch, { jahr: 2025, heute });
  pruefe(ohne.hinweise.some(h => /verschiedene Empfänger/.test(h.titel)), 'Ohne Zuordnung: zwei Vermieter → Hinweis');
  pruefe(ohne.unzugeordnet.some(b => /Chkhetia/.test(b.name) && b.vermutet !== 'hauptmiete'), 'Rückzahlung an Mieter ist keine Miete an den Vermieter');
  const mit = merke(arb, { regel: { muster: regelMuster(buch[0]), kategorie: 'hauptmiete', name: 'Evi Hamperl' } });
  const e = abgleich(mit, buch, { jahr: 2025, heute });
  const hm = e.vorschlaege.filter(v => v.daten?.ziel?.feld === 'eigeneWarmmiete');
  gleich(hm.map(v => [v.daten.datum, v.daten.wert]), [['2025-01-01', 2000]], 'Nach Zuordnung „Evi Hamperl → Miete an Vermieter“: Vorschlag 2.000 € ab Januar');
  pruefe(e.hinweise.some(h => /Einmalzahlung 3.051,52 €/.test(h.titel)), 'Nebenkostenabrechnung des Vermieters als Einmalzahlung');
  pruefe(e.unzugeordnet.some(b => b.name === 'Anderer Vermieter'), 'Anderer Vermieter bleibt unter Weitere');
  // Strom nur für einen Zeitraum
  const strom = merke(arb, { regel: { muster: regelMuster(buch[buch.length - 1]), kategorie: 'strom', von: '2025-03-01', bis: '2025-05-31' } });
  const es = abgleich(strom, buch, { jahr: 2025, heute });
  gleich(es.unzugeordnet.filter(b => b.name === 'Stadtwerke').map(b => b.datum.slice(5, 7)), ['01', '02', '06'], 'Zeitraum-Zuordnung: nur März–Mai zählt als Strom');
  // Nur eine Zahlung
  const eine = merke(arb, { regel: { muster: regelMuster(buch[0]), kategorie: 'ignorieren', buchung: buch[0].id } });
  const ee = abgleich(eine, buch, { jahr: 2025, heute });
  pruefe(!ee.unzugeordnet.some(b => b.id === buch[0].id) && ee.unzugeordnet.some(b => b.id === buch[1].id), 'Zuordnung „nur diese Zahlung“ betrifft nur diese');
  // Entfernen
  const { regelKey } = await import('../src/utils/kontoabgleich.js');
  const weg = merke(strom, { regelWeg: regelKey(strom.kontoAbgleich.regeln[0]) });
  gleich(weg.kontoAbgleich.regeln.length, 0, 'Zuordnung entfernen');
}

// Leere Datei / anderes Jahr
gleich(abgleich(etw, r1.buchungen, { jahr: 2019, heute }).vorschlaege.length, 0, 'Jahr ohne Buchungen');

console.log(fehler ? `Kontoabgleich: ${fehler} Fehler, ${ok} ok` : `Kontoabgleich: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
