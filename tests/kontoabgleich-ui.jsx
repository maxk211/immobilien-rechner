// Kontoabgleich in der Oberfläche: Datei laden → Vorschläge → einzeln entscheiden → gespeichert → Rückgängig
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://www.renditly.de/app', pretendToBeVisual: true });
const w = dom.window;
for (const k of ['window','document','HTMLElement','Node','Element','MutationObserver','Event','KeyboardEvent','MouseEvent','FocusEvent','CustomEvent','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','HTMLInputElement','HTMLSelectElement']) { try { globalThis[k] = w[k]; } catch {} }
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
w.matchMedia = () => ({ matches:false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} }); globalThis.matchMedia = w.matchMedia;
w.HTMLElement.prototype.scrollTo = function () {}; w.HTMLElement.prototype.scrollIntoView = function () {};
w.confirm = () => true; globalThis.confirm = w.confirm;
globalThis.localStorage = { getItem:()=>null, setItem(){}, removeItem(){} };
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
setTimeout(() => { console.log('TIMEOUT'); process.exit(2); }, 60000);
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = React;
const { default: ImmobilienDetail } = await import('../src/components/ImmobilienDetail.jsx');
const { _testRundlauf } = await import('../src/supabaseClient.js');

let fehler = 0;
const ok = (b, t) => { if (!b) fehler++; console.log(`${b ? '✓' : '✗'} ${t}`); };
const knopf = (root, re) => [...root.querySelectorAll('button')].find(b => re.test(b.textContent.trim()));
const knoepfe = (root, re) => [...root.querySelectorAll('button')].filter(b => re.test(b.textContent.trim()));
const warte = () => new Promise(r => setTimeout(r, 0));

const p2 = (n) => String(n).padStart(2, '0');
const csv = 'Buchungstag;Empfänger;Verwendungszweck;Betrag\n' + Array.from({ length: 6 }, (_, i) => i + 1).map(m =>
  `01.${p2(m)}.2025;Max Mieter;Miete;850,00\n02.${p2(m)}.2025;Hausverwaltung Müller;Hausgeld;${m >= 3 ? '-312,00' : '-290,00'}\n05.${p2(m)}.2025;REWE;Einkauf;-20,00`).join('\n');

const ladeDatei = async (text) => {
  const input = document.querySelector('[data-testid="konto-datei"]');
  const bytes = new TextEncoder().encode(text);
  const datei = { name: 'umsaetze.csv', arrayBuffer: async () => bytes.buffer };
  Object.defineProperty(input, 'files', { value: [datei], configurable: true });
  await act(async () => { input.dispatchEvent(new w.Event('change', { bubbles: true })); await warte(); await warte(); });
};

// ── Eigentumswohnung ──
{
  const immo = { id: 'e1', name: 'ETW Test', immobilienTyp: 'kaufimmobilie', aktiv: true, kaufpreis: 200000, kaufdatum: '2020-01-01', kaltmiete: 850, vermietungsmodell: 'kaltmiete', hausgeld: 290, finanzierungsphasen: [], mietAnpassungen: [], mietEingaenge: [] };
  const gespeichert = [];
  const root = createRoot(document.getElementById('root'));
  const render = (i) => root.render(<ImmobilienDetail immobilie={i} onClose={()=>{}} onSave={(p) => { gespeichert.push(p); }} portfolio={[i]} mieterListe={[{ id: 'm1', immobilie_id: 'e1', name: 'Max Mieter', aktiv: true }]} aufgaben={[]} />);
  await act(async () => { render(immo); });
  await act(async () => { knopf(document, /Kontoabgleich/).click(); });
  ok(!!document.querySelector('[role="dialog"][aria-label="Kontoauszug abgleichen"]'), 'Kontoabgleich öffnet sich');
  await ladeDatei(csv);
  const text = document.body.textContent;
  ok(/6 Vorschläge|Vorschläge \(7\)/.test(text) || /Vorschläge/.test(text), 'Vorschläge sichtbar');
  ok(/Miete 2025: 6 Zahlungen/.test(document.body.textContent), 'Mieteingänge gebündelt: eine Karte mit 6 Zahlungen');
  ok(knoepfe(document, /^Übernehmen$/).length === 1 && /Hausgeld ab März 2025/.test(document.body.textContent), 'Hausgeld-Vorschlag ab März einzeln');
  ok(!knopf(document, /^Alle übernehmen$/), 'Kein pauschales „Alle übernehmen“ über alle Vorschläge');
  ok(gespeichert.length === 0, 'Ohne Bestätigung wird nichts gespeichert');
  const speichernKnopf = () => knopf(document, /Änderung.*übernehmen|Entscheidungen speichern/);
  ok(speichernKnopf().disabled, 'Speichern gesperrt, solange nichts entschieden ist');
  // Miete Januar übernehmen, Miete Februar NICHT, Hausgeld übernehmen, Rest offen lassen
  await act(async () => { knopf(document, /Einzeln entscheiden/).click(); });
  const zeile = (re) => [...document.querySelectorAll('div.py-2')].find(d => re.test(d.textContent));
  await act(async () => { zeile(/^Jan/).querySelector('button[aria-label="Übernehmen"]').click(); });
  await act(async () => { zeile(/^Feb/).querySelector('button[aria-label="Nicht übernehmen"]').click(); });
  const hgKarte = [...document.querySelectorAll('div.rounded-2xl.border')].find(d => /Hausgeld ab März/.test(d.textContent) && d.querySelector('button[aria-pressed]'));
  await act(async () => { knopf(hgKarte, /^Übernehmen$/).click(); });
  ok(/2 übernehmen · 1 nicht übernehmen · 4 offen/.test(document.body.textContent), 'Zähler: 2 übernehmen, 1 abgelehnt, 4 offen');
  await act(async () => { speichernKnopf().click(); });
  ok(gespeichert.length === 1, 'Sofort gespeichert');
  const s = gespeichert[0];
  ok((s.mietEingaenge || []).length === 1 && s.mietEingaenge[0].monat === '2025-01' && s.mietEingaenge[0].betrag === 850, 'Nur Januar als Mieteingang');
  ok((s.mietAnpassungen || []).some(a => a.datum === '2025-03-01' && a.hausgeld === 312), 'Hausgeld ab 01.03.2025 = 312 (rückwirkend)');
  ok(s.hausgeld === 290, 'Basis-Hausgeld unverändert');
  ok((s.kontoAbgleich?.abgelehnt || []).length === 1, 'Abgelehnter Vorschlag gemerkt');
  // Speicher-Rundlauf (DB-Format)
  const zurueck = _testRundlauf.dbToApp({ ..._testRundlauf.appToDb(s), id: 'e1' });
  ok(JSON.stringify(zurueck.kontoAbgleich) === JSON.stringify(s.kontoAbgleich) && zurueck.mietEingaenge[0].konto === s.mietEingaenge[0].konto, 'Kontoabgleich + konto-ID überstehen Speichern/Laden');
  await act(async () => { render({ ...immo, ...s }); });
  ok(/1 Änderung|2 Änderungen/.test(document.body.textContent) && !!knopf(document, /Rückgängig/), 'Erfolgsmeldung mit Rückgängig');
  ok(/Miete 2025: 4 Zahlungen/.test(document.body.textContent) && !/Hausgeld ab März 2025:/.test(document.body.textContent.replace(/Stimmt schon[\s\S]*/, '')), 'Danach nur noch 4 offene Mieten, Hausgeld erledigt');
  ok(/Früher abgelehnt/.test(document.body.textContent), 'Abgelehnte separat aufgeführt');
  await act(async () => { knopf(document, /Rückgängig/).click(); });
  const r = gespeichert[gespeichert.length - 1];
  ok((r.mietEingaenge || []).length === 0 && !(r.mietAnpassungen || []).some(a => a.hausgeld === 312), 'Rückgängig stellt den alten Stand wieder her');
  await act(async () => { root.unmount(); });
}

// ── Mehrfamilienhaus + Arbitrage: Knopf da, Abgleich läuft ──
for (const [name, immo] of [
  ['MFH', { id: 'h1', name: 'MFH', immobilienTyp: 'mehrfamilienhaus', aktiv: true, kaufpreis: 600000, kaufdatum: '2019-01-01', finanzierungsphasen: [], wohnungen: [{ name: 'WE 1', kaltmiete: 850, wohnflaeche: 60, mieterName: 'Max Mieter', mietbeginn: '2020-01-01', mietEingaenge: [] }] }],
  ['Arbitrage', { id: 'a1', name: 'Arbitrage', immobilienTyp: 'mietimmobilie', aktiv: true, eigeneWarmmiete: 1100, untermieteProZimmer: 425, anzahlZimmerVermietet: 2, mietvertragStart: '2023-01-01', mietAnpassungen: [], mietEingaenge: [] }],
]) {
  const gespeichert = [];
  const root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(<ImmobilienDetail immobilie={immo} onClose={()=>{}} onSave={(p) => { gespeichert.push(p); }} portfolio={[immo]} mieterListe={[]} aufgaben={[]} />); });
  const k = knopf(document, /Kontoabgleich/);
  ok(!!k, `${name}: Knopf Kontoabgleich vorhanden`);
  await act(async () => { k.click(); });
  await ladeDatei(csv);
  ok(/Miete.* 2025: 6 Zahlungen/.test(document.body.textContent), `${name}: Mieten gebündelt`);
  await act(async () => { knopf(document, /Alle Mieteingänge übernehmen|Alle 6 übernehmen/).click(); });
  await act(async () => { knopf(document, /Änderung.*übernehmen/).click(); });
  ok(gespeichert.length === 1, `${name}: gespeichert`);
  if (name === 'MFH') ok((gespeichert[0].wohnungen[0].mietEingaenge || []).length === 6, 'MFH: 6 Mieteingänge an WE 1');
  await act(async () => { root.unmount(); });
}

// ── N26 mit mehreren Spaces + Prüffall mit Aktion ──
{
  const kopf = '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n';
  const z = (d, name, zweck, konto, betrag) => `${d},${d},"${name}",,"Direct Debit","${zweck}","${konto}",${betrag},,,`;
  const rows = [];
  for (let m = 1; m <= 6; m++) rows.push(z(`2025-0${m}-02`, 'WEG Goethestr. 10', m === 1 ? 'mtl. Wohngeld' : 'mtl. Wohngeld', 'Goethestrasse, Cham', '-145.04'));
  rows.push(z('2025-06-03', 'WEG Goethestr. 10', 'Rucklage WEG', 'Goethestrasse, Cham', '-260.74'));
  for (let m = 1; m <= 6; m++) rows.push(z(`2025-0${m}-05`, 'Stadtwerke', 'Strom Fichtenstr', 'Fichtenstrasse', '-43.00'));
  rows.push(z('2025-03-01', 'Hauptkonto', '', 'Goethestrasse, Cham', '-100.00'));
  const immo = { id: 'g1', name: 'Goethestraße', adresse: 'Goethestr. 14, Cham', immobilienTyp: 'kaufimmobilie', aktiv: true, kaufpreis: 200000, kaufdatum: '2020-01-01', kaltmiete: 0, hausgeld: 145.04, finanzierungsphasen: [], mietAnpassungen: [], mietEingaenge: [], sonderumlagen: [] };
  const gespeichert = [];
  const root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(<ImmobilienDetail immobilie={immo} onClose={()=>{}} onSave={(p) => { gespeichert.push(p); }} portfolio={[immo]} mieterListe={[]} aufgaben={[]} />); });
  await act(async () => { knopf(document, /Kontoabgleich/).click(); });
  await ladeDatei(kopf + rows.join('\n'));
  ok(/Welche Konten gehören zu Goethestraße/.test(document.body.textContent), 'Spaces: Auswahl wird angezeigt');
  const chip = (re) => [...document.querySelectorAll('button[aria-pressed]')].find(b => re.test(b.textContent));
  ok(chip(/^.*Goethestrasse, Cham/)?.getAttribute('aria-pressed') === 'true' && chip(/Fichtenstrasse/)?.getAttribute('aria-pressed') === 'false', 'Passender Space vorausgewählt');
  ok(/1 Umbuchung zwischen deinen Konten ausgeblendet/.test(document.body.textContent), 'Umbuchung ans Hauptkonto ausgeblendet');
  ok(!/Strom/.test([...document.querySelectorAll('div.rounded-2xl.border')].filter(d => d.querySelector('button[aria-pressed]') && /Übernehmen/.test(d.textContent)).map(d => d.textContent).join(' ')), 'Strom aus anderem Space nicht vorgeschlagen');
  const ruecklageKnopf = knopf(document, /Als Rücklage-Zahlung erfassen/);
  ok(!!ruecklageKnopf, 'Prüffall Einmalzahlung hat Aktionen');
  await act(async () => { ruecklageKnopf.click(); });
  await act(async () => { knopf(document, /1 Änderung übernehmen/).click(); });
  const s1 = gespeichert[gespeichert.length - 1];
  ok(s1 && s1.sonderumlagen?.length === 1 && s1.sonderumlagen[0].zweck === 'ruecklage', 'Rücklage-Zahlung als Sonderumlage gespeichert');
  ok(JSON.stringify(s1.kontoAbgleich.konten) === JSON.stringify(['Goethestrasse, Cham']), 'Space-Auswahl am Objekt gemerkt');
  await act(async () => { root.unmount(); });
}

// ── Weitere Buchungen: Vermieter zuordnen, Umfang wählen, Vorschlag erscheint, speichern möglich ──
{
  const csv2 = 'Buchungstag;Empfänger;Verwendungszweck;Betrag\n' + [1, 2, 3, 4].map(m => `04.0${m}.2025;Evi Hamperl;Miete;-2.000,00\n10.0${m}.2025;Anderer Vermieter;Miete;-1.000,00`).join('\n');
  const immo = { id: 'r1', name: 'Rosengasse', immobilienTyp: 'mietimmobilie', aktiv: true, eigeneWarmmiete: 0, untermieteProZimmer: 400, anzahlZimmerVermietet: 5, mietvertragStart: '2024-01-01', mietAnpassungen: [], mietEingaenge: [] };
  const gespeichert = [];
  const root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(<ImmobilienDetail immobilie={immo} onClose={()=>{}} onSave={(p) => { gespeichert.push(p); }} portfolio={[immo]} mieterListe={[]} aufgaben={[]} />); });
  await act(async () => { knopf(document, /Kontoabgleich/).click(); });
  await ladeDatei(csv2);
  await act(async () => { knopf(document, /^Weitere Buchungen/).click(); });
  const sel = document.querySelector('select[aria-label="Evi Hamperl zuordnen"]');
  ok(!!sel, 'Weitere Buchungen: Zuordnen-Auswahl da');
  await act(async () => { Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set.call(sel, 'hauptmiete'); sel.dispatchEvent(new w.Event('change', { bubbles: true })); });
  ok(!!document.querySelector('[data-testid="zuordnung-umfang"]') && /alle Zahlungen an Evi Hamperl/.test(document.body.textContent), 'Umfang wählbar (alle / nur diese / Zeitraum)');
  await act(async () => { knopf(document.querySelector('[data-testid="zuordnung-umfang"]'), /^Zuordnen$/).click(); });
  ok(/Miete an Vermieter ab Januar 2025 mit 2.000,00/.test(document.body.textContent), 'Nach Zuordnung erscheint der Vorschlag');
  ok(/Deine Zuordnungen/.test(document.body.textContent) && /Evi Hamperl/.test(document.body.textContent), 'Zuordnung sichtbar, entfernbar');
  const speichernK = knopf(document, /Entscheidungen speichern|Änderung.*übernehmen/);
  ok(speichernK && !speichernK.disabled, 'Speichern möglich');
  await act(async () => { speichernK.click(); });
  ok(gespeichert.length === 1 && gespeichert[0].kontoAbgleich.regeln.some(r => r.kategorie === 'hauptmiete'), 'Zuordnung gespeichert');
  await act(async () => { root.unmount(); });
}

console.log(fehler ? `Kontoabgleich-UI: ${fehler} Fehler` : 'Kontoabgleich-UI: alles grün');
process.exit(fehler ? 1 : 0);
