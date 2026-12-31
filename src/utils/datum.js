// Kalendertag als 'JJJJ-MM-TT' in der Zeitzone des Nutzers.
// NICHT date.toISOString(): das rechnet in UTC um, und Mitternacht in Deutschland ist dort
// noch der Vortag — aus dem 1. November wurde so der 31. Oktober.
export const isoTagLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Fristen einer Mieterhöhung nach § 558b BGB. Maßgeblich ist der Tag, an dem das Schreiben beim
// Mieter ankommt (Zugang), nicht der Tag, an dem es geschrieben wird.
//   zustimmungBis: Ende des zweiten Kalendermonats nach dem Zugang
//   wirksamAb:     Beginn des dritten Kalendermonats nach dem Zugang
export function mieterhoehungsFristen(zugangISO) {
  const [jahr, monat] = String(zugangISO).split('-').map(Number);
  return {
    zustimmungBis: isoTagLokal(new Date(jahr, monat + 2, 0)),
    wirksamAb: isoTagLokal(new Date(jahr, monat + 2, 1)),
  };
}

// Mieteingang für einen Monat abhaken. `monat` legt die Zuordnung ausdrücklich fest;
// Buchungstag ist heute (laufender Monat) oder der Monatserste (Nachtrag).
export function mieteingangFuerMonat(jahr, monatNr, betrag, heute = new Date()) {
  const laufend = jahr === heute.getFullYear() && monatNr === heute.getMonth() + 1;
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    monat: `${jahr}-${String(monatNr).padStart(2, '0')}`,
    datum: isoTagLokal(new Date(jahr, monatNr - 1, laufend ? heute.getDate() : 1)),
    betrag, typ: 'kaltmiete', notiz: '',
  };
}
