// Mieteingänge landen im richtigen Monat — in deutscher Zeit, nicht in UTC
process.env.TZ = 'Europe/Berlin';
import { isoTagLokal, mieteingangFuerMonat, mieterhoehungsFristen } from '../src/utils/datum.js';
import { berechneMietStatusFuerMonat } from '../src/utils/miete.js';
import { afaBasisKauf, afaZeitanteil } from '../src/utils/afa.js';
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
// § 558b BGB: Zugang → Zustimmung bis Ende des 2., wirksam ab dem 3. Kalendermonat danach
for (const [zugang, bis, ab] of [['2026-11-30', '2027-01-31', '2027-02-01'], ['2026-12-01', '2027-02-28', '2027-03-01'], ['2027-01-31', '2027-03-31', '2027-04-01'], ['2027-12-31', '2028-02-29', '2028-03-01'], ['2027-05-15', '2027-07-31', '2027-08-01']]) {
  const f = mieterhoehungsFristen(zugang);
  gleich(f.zustimmungBis, bis, `Zustimmungsfrist bei Zugang ${zugang}`);
  gleich(f.wirksamAb, ab, `wirksam bei Zugang ${zugang}`);
}
// AfA-Basis und Kaufjahr
const kauf = { kaufpreis: 200000, kaufnebenkosten: 10 };
gleich(afaBasisKauf(kauf, 80).basis, 176000, 'AfA-Basis mit anteiligen Kaufnebenkosten');
gleich(afaBasisKauf(kauf, 80, 20000).basis, 160000, 'einzeln erfasste Nebenkosten nicht doppelt');
gleich(afaBasisKauf({ ...kauf, geschenkt: true }, 80).basis, 160000, 'Erbe/Schenkung ohne Nebenkosten');
gleich(afaBasisKauf({ kaufpreis: 200000, kaufnebenkosten: 0 }, 80).basis, 160000, '0 % Nebenkosten bleiben 0');
gleich(afaZeitanteil('2022-03-01', 2022), 10 / 12, 'Kaufjahr ab Kaufmonat');
gleich(afaZeitanteil('2022-03-01', 2023), 1, 'danach volles Jahr');
console.log(fehler ? `Datum: ${fehler} Fehler` : `Datum: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
