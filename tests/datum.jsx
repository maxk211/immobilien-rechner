// Mieteingänge landen im richtigen Monat — in deutscher Zeit, nicht in UTC
process.env.TZ = 'Europe/Berlin';
import { isoTagLokal, mieteingangFuerMonat } from '../src/utils/datum.js';
import { berechneMietStatusFuerMonat } from '../src/utils/miete.js';
let ok = 0, fehler = 0;
const gleich = (a, b, t) => { if (a === b) ok++; else { fehler++; console.log('✗', t, a, '≠', b); } };
gleich(new Date(2026, 6, 1).getTimezoneOffset(), -120, 'Test läuft in deutscher Zeit');
gleich(isoTagLokal(new Date(2026, 10, 1)), '2026-11-01', 'Monatserster bleibt Monatserster');
const heute = new Date(2026, 11, 31, 10);
for (let monat = 1; monat <= 12; monat++) {
  const e = [mieteingangFuerMonat(2026, monat, 750, heute)];
  for (let m = 1; m <= 12; m++) gleich(berechneMietStatusFuerMonat(e, 2026, m, 750, false).status, m === monat ? 'bezahlt' : 'offen', `Nachtrag ${monat}, geprüft ${m}`);
  gleich(e[0].datum, monat === 12 ? '2026-12-31' : `2026-${String(monat).padStart(2, '0')}-01`, `Datum Nachtrag ${monat}`);
}
gleich(mieteingangFuerMonat(2027, 1, 1, new Date(2027, 0, 1, 0, 30)).datum, '2027-01-01', 'Neujahr kurz nach Mitternacht');
console.log(fehler ? `Datum: ${fehler} Fehler` : `Datum: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
