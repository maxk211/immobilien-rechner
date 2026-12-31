// Kalendertag als 'JJJJ-MM-TT' in der Zeitzone des Nutzers.
// NICHT date.toISOString(): das rechnet in UTC um, und Mitternacht in Deutschland ist dort
// noch der Vortag — aus dem 1. November wurde so der 31. Oktober.
export const isoTagLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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
