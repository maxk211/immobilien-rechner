// Zusammenführen beim Speichern: Ist ein Objekt auf zwei Geräten offen, darf das zweite
// Speichern die Änderungen des ersten nicht zurückdrehen.
//   basis  = Stand, den diese Ansicht zuletzt kannte
//   meins  = was jetzt gespeichert werden soll
//   fremd  = was gerade in der Datenbank steht
// Geändert wird nur, was in dieser Ansicht wirklich geändert wurde. Haben beide dasselbe
// Feld geändert, gilt die letzte Eingabe (meins).

const istObjekt = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// null, undefined und "" bedeuten hier alle „leer“; Schlüsselreihenfolge egal (Postgres sortiert um)
const kanon = (v) => {
  if (v === undefined || v === '' || v === null) return null;
  if (Array.isArray(v)) return v.map(kanon);
  if (istObjekt(v)) return Object.fromEntries(Object.keys(v).sort().map(k => [k, kanon(v[k])]).filter(([, x]) => x !== null));
  return v;
};
export const gleich = (a, b) => JSON.stringify(kanon(a)) === JSON.stringify(kanon(b));

// Listeneinträge über id, sonst Datum wiedererkennen; null, wenn das nicht eindeutig geht
const nachSchluessel = (liste) => {
  const m = new Map();
  for (const e of liste) {
    const k = istObjekt(e) ? (e.id ?? e.datum) : null;
    if (k === null || k === undefined || k === '' || m.has(String(k))) return null;
    m.set(String(k), e);
  }
  return m;
};

export function zusammenfuehren(basis, meins, fremd) {
  if (gleich(meins, fremd) || gleich(basis, fremd)) return meins;
  if (gleich(basis, meins)) return fremd;
  if (Array.isArray(meins) && Array.isArray(fremd)) {
    const [b, m, f] = [Array.isArray(basis) ? basis : [], meins, fremd].map(nachSchluessel);
    if (!b || !m || !f) return meins;
    const aus = [];
    for (const [k, e] of m) {
      if (!b.has(k)) aus.push(f.has(k) ? zusammenfuehren(undefined, e, f.get(k)) : e);   // von mir neu
      else if (f.has(k)) aus.push(zusammenfuehren(b.get(k), e, f.get(k)));
      else if (!gleich(b.get(k), e)) aus.push(e);                                          // dort gelöscht, hier geändert
    }
    for (const [k, e] of f) {
      if (m.has(k)) continue;
      if (!b.has(k) || !gleich(b.get(k), e)) aus.push(e);                                  // dort neu oder geändert
    }
    return aus;
  }
  if (istObjekt(meins) && istObjekt(fremd)) {
    const b = istObjekt(basis) ? basis : {};
    const aus = {};
    for (const k of new Set([...Object.keys(fremd), ...Object.keys(meins)])) {
      const v = zusammenfuehren(b[k], meins[k], fremd[k]);
      if (v !== undefined) aus[k] = v;
    }
    return aus;
  }
  return meins;
}
