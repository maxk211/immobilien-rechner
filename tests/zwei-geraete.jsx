// Zwei Fenster/Geräte: Änderungen werden zusammengeführt statt überschrieben. npm run test:geraete
import { zusammenfuehren } from '../src/utils/zusammenfuehren.js';
import { mitFremdenAenderungen, _testRundlauf } from '../src/supabaseClient.js';
import { eigenerDauerauftrag } from '../src/utils/miete.js';
let ok = 0, fehler = 0;
const gleich = (a, b, t) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { fehler++; console.log('✗', t, JSON.stringify(a), '≠', JSON.stringify(b)); } };
const z = zusammenfuehren;
gleich(z(1, 2, 1), 2, 'nur ich'); gleich(z(1, 1, 3), 3, 'nur dort'); gleich(z(1, 2, 3), 2, 'beide: letzte Eingabe');
gleich(z([{ id: 1 }], [{ id: 1 }, { id: 2 }], [{ id: 1 }, { id: 3 }]), [{ id: 1 }, { id: 2 }, { id: 3 }], 'zwei neue Mieteingänge bleiben beide');
gleich(z([{ id: 1 }, { id: 2 }], [{ id: 2 }], [{ id: 1 }, { id: 2 }, { id: 3 }]), [{ id: 2 }, { id: 3 }], 'meine Löschung und dortiger Zugang');
gleich(z([{ id: 1 }, { id: 2 }], [{ id: 1, n: 1 }, { id: 2 }], [{ id: 1 }]), [{ id: 1, n: 1 }], 'dortige Löschung bleibt');
gleich(z([{ datum: 'a', k: 1 }], [{ datum: 'a', k: 1 }, { datum: 'b', k: 2 }], [{ datum: 'a', k: 1 }, { datum: 'c', k: 3 }]).length, 3, 'Mietanpassungen über das Datum');
gleich(z({ a: 1, b: 1 }, { a: 2, b: 1 }, { b: 5, a: 1 }), { b: 5, a: 2 }, 'Objekte feldweise');
gleich(z([{ id: 'w1', kosten: { a: 1, b: 1 } }], [{ id: 'w1', kosten: { a: 2, b: 1 } }], [{ id: 'w1', kosten: { a: 1, b: 9 } }]), [{ id: 'w1', kosten: { a: 2, b: 9 } }], 'Wohnung im MFH feldweise');

const { appToDb, dbToApp } = _testRundlauf;
const json = (x) => JSON.parse(JSON.stringify(x));
for (const typ of ['kaufimmobilie', 'mietimmobilie', 'mehrfamilienhaus']) {
  const zeile = { ...json(appToDb({ name: 'T', immobilienTyp: typ, kaltmiete: 750, hausgeld: 220, kaufpreis: 200000, mietEingaenge: [{ id: 1, betrag: 750 }], sonderumlagen: [], wohnungen: typ === 'mehrfamilienhaus' ? [{ id: 'a', name: 'EG', kaltmiete: 600 }, { id: 'b', name: 'OG', kaltmiete: 650 }] : [] })), id: 'x-1' };
  const basis = dbToApp(zeile);
  let r = mitFremdenAenderungen(basis, basis, zeile);
  gleich(r.fremd, false, `${typ}: unverändert ist keine fremde Änderung`);
  const meins = { ...basis, hausgeld: 300 };
  r = mitFremdenAenderungen(meins, basis, zeile);
  gleich([r.fremd, JSON.stringify(r.daten) === JSON.stringify(appToDb(meins))], [false, true], `${typ}: ohne zweites Gerät wird exakt wie bisher gespeichert`);
  const dort = { ...zeile, kaufpreis: 210000, zusatzdaten: { ...zeile.zusatzdaten, mieteFaelligkeitstag: 5 } };
  r = mitFremdenAenderungen({ ...meins, etage: '3' }, basis, dort);
  gleich([r.fremd, r.daten.hausgeld, Number(r.daten.kaufpreis), r.daten.zusatzdaten.mieteFaelligkeitstag, r.daten.zusatzdaten.etage], [true, 300, 210000, 5, '3'], `${typ}: beide Änderungen bleiben`);
}
gleich(eigenerDauerauftrag({ kaltmiete: 750, dauerauftragBetrag: 750 }), null, 'Dauerauftrag folgt der Miete');
gleich(eigenerDauerauftrag({ kaltmiete: 750, dauerauftragBetrag: 900 }), 900, 'abweichender Dauerauftrag bleibt');
console.log(fehler ? `Zwei Geräte: ${fehler} Fehler` : `Zwei Geräte: alle ${ok} Prüfungen grün`);
process.exit(fehler ? 1 : 0);
