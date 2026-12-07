import { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X, Check, Ban, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Undo2, Search, Lock } from 'lucide-react';
import { kontoauszugLesen, textAusBytes, parseMitZuordnung, ZUORDNUNG_FELDER, unterkonten } from '../utils/kontoimport.js';
import { abgleich, anwenden, merke, kategorienFuer, regelMuster, regelKey, KATEGORIEN, strassen } from '../utils/kontoabgleich.js';
import { hatJahreswerte } from '../utils/mietverlauf.js';

// Kontoabgleich: Kontoauszug (CSV) hochladen → renditly vergleicht mit dem Objekt und schlägt vor.
// NICHTS wird automatisch übernommen: jeder Vorschlag wird einzeln bestätigt oder abgelehnt,
// offene Vorschläge bleiben einfach offen. Übernommene Änderungen lassen sich rückgängig machen.

const eur = (x) => `${(Math.round(x * 100) / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const datumDe = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
const monatKurz = (k) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, 1).toLocaleDateString('de-DE', { month: 'short', year: 'numeric' });

const FARBE = { gray: 'text-gray-700', amber: 'text-amber-700', emerald: 'text-emerald-700' };
const Klapp = ({ titel, anzahl, farbe = 'gray', offen, setOffen, children }) => (
  <div className="border border-gray-200 rounded-2xl overflow-hidden">
    <button type="button" onClick={() => setOffen(!offen)} className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 text-left">
      <span className={`text-sm font-bold ${FARBE[farbe]}`}>{titel} <span className="text-gray-400 font-medium">({anzahl})</span></span>
      {offen ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
    </button>
    {offen && <div className="p-3 space-y-2">{children}</div>}
  </div>
);

export default function KontoAbgleich({ immo, mieter = [], mehrereObjekte = false, objekte = [], ungespeichert = false, onUebernehmen, onClose }) {
  const [schritt, setSchritt] = useState('datei');
  const [dateiName, setDateiName] = useState('');
  const [lesen, setLesen] = useState(null); // Ergebnis von kontoauszugLesen
  const [fehler, setFehler] = useState('');
  const [zuordnung, setZuordnung] = useState({});
  const [kopfIdx, setKopfIdx] = useState(0);
  const [jahr, setJahr] = useState(null);
  const [entscheidung, setEntscheidung] = useState({}); // key → 'ja' | 'nein'
  const [regelImmo, setRegelImmo] = useState(null); // Objekt mit lokal geänderten Regeln/Wieder-Vorschlägen
  const [offen, setOffen] = useState({ hinweise: true, passt: false, abgelehnt: false, weitere: false });
  const [gruppeOffen, setGruppeOffen] = useState({});
  const [suche, setSuche] = useState('');
  const [fertig, setFertig] = useState(null); // { anzahl, vorher }
  const [ziehen, setZiehen] = useState(false);
  const [hinweisWahl, setHinweisWahl] = useState({}); // Prüffall-Schlüssel → Aktions-ID | 'ausblenden'
  const [konten, setKonten] = useState([]); // gewählte Unterkonten (z. B. N26 Spaces) für dieses Objekt
  const inputRef = useRef(null);

  const arbeitsImmo = regelImmo ? { ...immo, kontoAbgleich: regelImmo.kontoAbgleich } : immo;
  const alleBuchungen = lesen?.buchungen || [];
  const alleKonten = useMemo(() => unterkonten(alleBuchungen), [alleBuchungen]);
  const kontoNamen = alleKonten.map(k => k.name);
  const kontoWahlFehlt = alleKonten.length > 0 && konten.length === 0;
  const buchungen = useMemo(() => (alleKonten.length ? alleBuchungen.filter(b => konten.includes(b.konto)) : alleBuchungen), [alleBuchungen, alleKonten, konten]);
  const jahre = useMemo(() => [...new Set(alleBuchungen.map(b => +b.datum.slice(0, 4)))].sort(), [alleBuchungen]);

  const ergebnis = useMemo(
    () => (buchungen.length && !kontoWahlFehlt ? abgleich(arbeitsImmo, buchungen, { mieter, jahr, mehrereObjekte, objekte, kontoNamen, kontoGewaehlt: alleKonten.length > 0 }) : null),
    [arbeitsImmo, buchungen, mieter, jahr, objekte, kontoWahlFehlt] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const datei = async (f) => {
    if (!f) return;
    setFehler(''); setDateiName(f.name);
    try {
      const text = textAusBytes(await f.arrayBuffer());
      const r = kontoauszugLesen(text);
      setLesen(r);
      if (r.fehler) {
        if (!r.rows?.length) { setFehler(r.fehler); return; }
        setKopfIdx(r.kopfIdx || 0); setZuordnung(r.zuordnung || {}); setFehler(r.fehler); setSchritt('zuordnen'); return;
      }
      // Standard: Jahr mit den meisten Buchungen (für die Steuer meist das Vorjahr)
      const zaehl = {};
      r.buchungen.forEach(b => { const y = +b.datum.slice(0, 4); zaehl[y] = (zaehl[y] || 0) + 1; });
      const ys = Object.keys(zaehl).map(Number);
      setJahr(ys.length > 1 ? ys.sort((a, b) => zaehl[b] - zaehl[a] || b - a)[0] : null);
      // Unterkonten: gemerkte Auswahl für dieses Objekt, sonst das Konto, dessen Name zur Adresse passt
      const uk = unterkonten(r.buchungen).map(k => k.name);
      if (uk.length) {
        const gemerkt = (immo.kontoAbgleich?.konten || []).filter(k => uk.includes(k));
        const eigene = strassen(`${immo.adresse || ''} ${immo.name || ''}`);
        const passend = uk.filter(k => [...strassen(k)].some(x => eigene.has(x)) || (immo.name && k.toLowerCase().includes(String(immo.name).toLowerCase().slice(0, 6))));
        setKonten(gemerkt.length ? gemerkt : passend);
      } else setKonten([]);
      setEntscheidung({}); setHinweisWahl({}); setSchritt('ergebnis');
    } catch (e) {
      setFehler('Die Datei konnte nicht gelesen werden. Bitte als CSV exportieren.');
    }
  };

  const zuordnungUebernehmen = () => {
    if (zuordnung.datum == null || zuordnung.betrag == null) { setFehler('Bitte mindestens Datum und Betrag zuordnen.'); return; }
    const { buchungen: b } = parseMitZuordnung(lesen.rows, kopfIdx, zuordnung);
    if (!b.length) { setFehler('Mit dieser Zuordnung wurden keine Buchungen erkannt.'); return; }
    setLesen({ ...lesen, buchungen: b, bank: 'Eigene Zuordnung', fehler: null, von: b[0].datum, bis: b[b.length - 1].datum });
    setFehler(''); setJahr(null); setSchritt('ergebnis');
  };

  // Zuordnung: für alle Zahlungen an diesen Empfänger, nur diese eine oder einen Zeitraum
  const [offeneZuordnung, setOffeneZuordnung] = useState(null); // { b, kategorie, umfang, von, bis }
  const regelSetzen = (b, kategorie, { umfang = 'alle', von = '', bis = '' } = {}) => {
    const basis = regelImmo || immo;
    const regel = { muster: regelMuster(b), kategorie, name: b.name || b.zweck || '',
      ...(umfang === 'eine' ? { buchung: b.id, datum: b.datum } : {}),
      ...(umfang === 'zeitraum' ? { von: von || null, bis: bis || null } : {}) };
    setRegelImmo(merke(basis, { regel }));
    setOffeneZuordnung(null);
  };
  const regelEntfernen = (r) => setRegelImmo(merke(regelImmo || immo, { regelWeg: regelKey(r) }));
  const wiederVorschlagen = (key) => setRegelImmo(merke(regelImmo || immo, { wieder: [key] }));
  const setze = (key, wert) => setEntscheidung(e => ({ ...e, [key]: e[key] === wert ? undefined : wert }));

  const vorschlaege = ergebnis?.vorschlaege || [];
  const ja = vorschlaege.filter(v => entscheidung[v.key] === 'ja');
  const nein = vorschlaege.filter(v => entscheidung[v.key] === 'nein');
  const regelnGeaendert = !!regelImmo && JSON.stringify(regelImmo.kontoAbgleich) !== JSON.stringify(immo.kontoAbgleich || {});
  const hinweise = ergebnis?.hinweise || [];
  const hinweisAktionen = hinweise.flatMap(h => { const a = h.aktionen.find(x => x.id === hinweisWahl[h.key]); return a && a.art !== 'erledigt' ? [{ ...a, key: h.key }] : []; });
  const hinweisErledigt = hinweise.filter(h => hinweisWahl[h.key]).map(h => h.key);
  const kontenGeaendert = alleKonten.length > 0 && JSON.stringify([...konten].sort()) !== JSON.stringify([...(immo.kontoAbgleich?.konten || [])].sort());

  const speichern = () => {
    const vorher = immo;
    let neu = anwenden(arbeitsImmo, [...ja, ...hinweisAktionen]);
    neu = merke(neu, {
      abgelehnt: [...nein.map(v => v.key), ...hinweisErledigt],
      ...(alleKonten.length ? { konten } : {}),
      importInfo: { am: new Date().toISOString().slice(0, 10), bank: lesen.bank, von: lesen.von, bis: lesen.bis, anzahl: buchungen.length, uebernommen: ja.length },
    });
    onUebernehmen(neu);
    setFertig({ anzahl: ja.length + hinweisAktionen.length, abgelehnt: nein.length, vorher });
    setEntscheidung({}); setHinweisWahl({}); setRegelImmo(null);
  };
  const rueckgaengig = () => { onUebernehmen(fertig.vorher); setFertig(null); };

  const weitere = [...(ergebnis?.unzugeordnet || [])].sort((a, b) => (b.vermutet ? 1 : 0) - (a.vermutet ? 1 : 0)).filter(b => {
    if (!suche.trim()) return true;
    const s = suche.toLowerCase();
    return `${b.name} ${b.zweck} ${b.betrag}`.toLowerCase().includes(s);
  });
  const kategorien = kategorienFuer(immo);

  // Mieteingänge je Mieter/Wohnung und Jahr bündeln — eine Karte statt zwölf
  const mietVorschlaege = vorschlaege.filter(v => v.art === 'mieteingang' || v.art === 'mieteingangWE');
  const andere = vorschlaege.filter(v => !mietVorschlaege.includes(v));
  const gruppen = [];
  mietVorschlaege.forEach(v => {
    const name = v.art === 'mieteingangWE' ? (immo.wohnungen?.[v.daten.wohnung]?.name || `WE ${v.daten.wohnung + 1}`) : 'Miete';
    const key = `${v.daten.wohnung ?? 'x'}|${v.daten.monat.slice(0, 4)}`;
    let g = gruppen.find(x => x.key === key);
    if (!g) { g = { key, titel: `${name} ${v.daten.monat.slice(0, 4)}`, liste: [] }; gruppen.push(g); }
    g.liste.push(v);
  });
  const setzeAlle = (liste, wert) => setEntscheidung(e => ({ ...e, ...Object.fromEntries(liste.map(v => [v.key, wert])) }));

  const MietGruppe = ({ g }) => {
    const anzJa = g.liste.filter(v => entscheidung[v.key] === 'ja').length;
    const anzNein = g.liste.filter(v => entscheidung[v.key] === 'nein').length;
    const summe = g.liste.reduce((s, v) => s + v.daten.betrag, 0);
    const auf = gruppeOffen[g.key];
    return (
      <div className="rounded-2xl border border-indigo-100 bg-white p-3 sm:p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-500">Mieteingänge</p>
        <p className="text-sm font-bold text-gray-900">{g.titel}: {g.liste.length} Zahlung{g.liste.length === 1 ? '' : 'en'} · {eur(summe)}</p>
        <p className="text-xs text-gray-500 mt-0.5">Im Konto eingegangen, in renditly noch nicht als eingegangen erfasst. {anzJa ? `${anzJa} übernehmen` : ''}{anzJa && anzNein ? ' · ' : ''}{anzNein ? `${anzNein} nicht` : ''}</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" onClick={() => setzeAlle(g.liste, 'ja')} className="px-3 py-2 rounded-xl text-xs font-bold border bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 flex items-center gap-1"><Check size={14} /> Alle {g.liste.length} übernehmen</button>
          <button type="button" onClick={() => setzeAlle(g.liste, 'nein')} className="px-3 py-2 rounded-xl text-xs font-bold border bg-white text-gray-600 border-gray-200 hover:bg-gray-50 flex items-center gap-1"><Ban size={14} /> Keine</button>
          <button type="button" onClick={() => setGruppeOffen(o => ({ ...o, [g.key]: !auf }))} className="px-3 py-2 rounded-xl text-xs font-semibold text-indigo-600 hover:bg-indigo-50 flex items-center gap-1">{auf ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Einzeln entscheiden</button>
        </div>
        {auf && (
          <div className="mt-3 divide-y divide-gray-100 border-t border-gray-100">
            {g.liste.map(v => {
              const e = entscheidung[v.key];
              return (
                <div key={v.key} className="py-2 flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-gray-800">{monatKurz(v.daten.monat)} · {eur(v.daten.betrag)}</p>
                    <p className="text-[11px] text-gray-400 truncate">{v.text}</p>
                  </div>
                  <button type="button" aria-label="Übernehmen" aria-pressed={e === 'ja'} onClick={() => setze(v.key, 'ja')} className={`w-8 h-8 rounded-lg border flex items-center justify-center ${e === 'ja' ? 'bg-emerald-600 text-white border-emerald-600' : 'text-emerald-700 border-emerald-200'}`}><Check size={14} /></button>
                  <button type="button" aria-label="Nicht übernehmen" aria-pressed={e === 'nein'} onClick={() => setze(v.key, 'nein')} className={`w-8 h-8 rounded-lg border flex items-center justify-center ${e === 'nein' ? 'bg-gray-700 text-white border-gray-700' : 'text-gray-500 border-gray-200'}`}><Ban size={14} /></button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const VorschlagKarte = ({ v }) => {
    const e = entscheidung[v.key];
    return (
      <div className={`rounded-2xl border p-3 sm:p-4 transition-colors ${e === 'ja' ? 'border-emerald-300 bg-emerald-50/60' : e === 'nein' ? 'border-gray-200 bg-gray-50 opacity-70' : 'border-indigo-100 bg-white'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-500">{KATEGORIEN[v.kategorie]?.label || v.kategorie}</p>
            <p className="text-sm font-bold text-gray-900">{v.titel}</p>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">{v.text}</p>
            {v.ohneVerlauf && <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg px-2 py-1 mt-1.5 flex items-start gap-1"><AlertTriangle size={12} className="mt-0.5 shrink-0" /> Ändert auch Cashflow und Steuer früherer Jahre.</p>}
            {v.buchung && (
              <button type="button" onClick={() => regelSetzen(v.buchung, 'ignorieren')} className="text-[11px] text-gray-400 hover:text-red-600 underline mt-1.5">
                „{v.buchung.name || 'Diese Zahlung'}“ gehört nicht zu diesem Objekt
              </button>
            )}
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <button type="button" onClick={() => setze(v.key, 'ja')} aria-pressed={e === 'ja'}
            className={`flex-1 sm:flex-none px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border ${e === 'ja' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'}`}>
            <Check size={14} /> Übernehmen
          </button>
          <button type="button" onClick={() => setze(v.key, 'nein')} aria-pressed={e === 'nein'}
            className={`flex-1 sm:flex-none px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border ${e === 'nein' ? 'bg-gray-700 text-white border-gray-700' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}>
            <Ban size={14} /> Nicht übernehmen
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Kontoauszug abgleichen">
      <div className="bg-white w-full sm:max-w-3xl max-h-[95vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col">
        <div className="flex items-start justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <p className="text-lg font-black text-gray-900 flex items-center gap-2"><FileSpreadsheet size={20} className="text-indigo-600" /> Kontoauszug abgleichen</p>
            <p className="text-xs text-gray-500 mt-0.5">{immo.name} · renditly schlägt vor, du entscheidest. Nichts wird ohne deine Bestätigung geändert.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Schließen" className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700"><X size={20} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {schritt === 'datei' && (
            <>
              <div
                onDragOver={(e) => { e.preventDefault(); setZiehen(true); }} onDragLeave={() => setZiehen(false)}
                onDrop={(e) => { e.preventDefault(); setZiehen(false); datei(e.dataTransfer.files?.[0]); }}
                onClick={() => inputRef.current?.click()}
                className={`cursor-pointer border-2 border-dashed rounded-3xl p-8 text-center transition-colors ${ziehen ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:border-indigo-300 hover:bg-indigo-50/40'}`}>
                <Upload size={28} className="mx-auto text-indigo-500 mb-2" />
                <p className="text-sm font-bold text-gray-800">CSV-Datei hier ablegen oder auswählen</p>
                <p className="text-xs text-gray-500 mt-1">N26, Sparkasse, ING, DKB, comdirect, Volks- und Raiffeisenbanken, Postbank, Commerzbank, Deutsche Bank, Revolut und weitere</p>
                <input ref={inputRef} type="file" accept=".csv,.txt,text/csv" className="hidden" data-testid="konto-datei" onChange={(e) => datei(e.target.files?.[0])} />
              </div>
              {fehler && <p className="text-sm text-red-600">{fehler}</p>}
              <div className="bg-gray-50 rounded-2xl p-4 text-xs text-gray-600 space-y-1.5">
                <p className="font-bold text-gray-800">So bekommst du die Datei</p>
                <p>Im Online-Banking unter Umsätze den Zeitraum wählen (für die Steuer z. B. 01.01.–31.12. des Vorjahres) und als <strong>CSV</strong> exportieren. Bei N26: in der Web-App unter Kontoauszüge → „CSV herunterladen“.</p>
                <p className="flex items-center gap-1.5 text-gray-500"><Lock size={12} /> Die Datei wird nur in deinem Browser gelesen und nicht hochgeladen. Gespeichert wird nur, was du übernimmst.</p>
              </div>
            </>
          )}

          {schritt === 'zuordnen' && lesen?.rows && (
            <>
              <p className="text-sm text-gray-700">Das Format von <strong>{dateiName}</strong> kenne ich noch nicht. Ordne bitte einmal die Spalten zu.</p>
              <label className="block text-xs font-medium text-gray-600">Kopfzeile
                <select value={kopfIdx} onChange={(e) => { const i = +e.target.value; setKopfIdx(i); }} className="mt-1 w-full border border-gray-200 rounded-xl px-2 py-2 text-sm">
                  {lesen.rows.slice(0, 15).map((r, i) => <option key={i} value={i}>Zeile {i + 1}: {r.slice(0, 4).join(' · ').slice(0, 70)}</option>)}
                </select>
              </label>
              <div className="grid sm:grid-cols-2 gap-3">
                {ZUORDNUNG_FELDER.map(([feld, label, pflicht]) => (
                  <label key={feld} className="block text-xs font-medium text-gray-600">{label}{pflicht ? ' *' : ''}
                    <select value={zuordnung[feld] ?? ''} onChange={(e) => setZuordnung(z => ({ ...z, [feld]: e.target.value === '' ? undefined : +e.target.value }))}
                      className="mt-1 w-full border border-gray-200 rounded-xl px-2 py-2 text-sm">
                      <option value="">— keine —</option>
                      {(lesen.rows[kopfIdx] || []).map((k, i) => <option key={i} value={i}>{k || `Spalte ${i + 1}`}{lesen.rows[kopfIdx + 1]?.[i] ? ` (z. B. ${String(lesen.rows[kopfIdx + 1][i]).slice(0, 20)})` : ''}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {fehler && <p className="text-xs text-amber-700">{fehler}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => { setSchritt('datei'); setFehler(''); }} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl">Andere Datei</button>
                <button type="button" onClick={zuordnungUebernehmen} className="px-4 py-2 text-sm font-bold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700">Weiter</button>
              </div>
            </>
          )}

          {schritt === 'ergebnis' && lesen?.buchungen && (
            <>
              {ungespeichert && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">Im Objekt sind noch ungespeicherte Änderungen. Beim Übernehmen werden sie mitgespeichert.</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <span className="px-2 py-1 bg-indigo-50 text-indigo-700 rounded-lg font-bold">{lesen.bank}</span>
                <span>{buchungen.length} Buchungen · {datumDe(lesen.von)} – {datumDe(lesen.bis)}</span>
                <label className="ml-auto flex items-center gap-1.5">Zeitraum
                  <select value={jahr ?? ''} onChange={(e) => setJahr(e.target.value ? +e.target.value : null)} className="border border-gray-200 rounded-lg px-2 py-1 text-xs text-gray-700" data-testid="konto-jahr">
                    <option value="">ganzer Auszug</option>
                    {jahre.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </label>
              </div>

              {alleKonten.length > 0 && (
                <div className={`rounded-2xl border p-3 sm:p-4 ${kontoWahlFehlt ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200 bg-white'}`}>
                  <p className="text-sm font-bold text-gray-900">Welche Konten gehören zu {immo.name}?</p>
                  <p className="text-xs text-gray-500 mt-0.5">Die Datei enthält {alleKonten.length} Unterkonten (z. B. N26 Spaces). renditly prüft nur die gewählten und merkt sich die Auswahl für dieses Objekt.</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {alleKonten.map(k => {
                      const an = konten.includes(k.name);
                      return (
                        <button key={k.name} type="button" aria-pressed={an} onClick={() => setKonten(l => (an ? l.filter(x => x !== k.name) : [...l, k.name]))}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${an ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-700 border-gray-200 hover:border-indigo-300'}`}>
                          {an && <Check size={12} className="inline -mt-0.5 mr-1" />}{k.name} <span className={an ? 'text-indigo-200' : 'text-gray-400'}>({k.anzahl})</span>
                        </button>
                      );
                    })}
                  </div>
                  {kontoWahlFehlt && <p className="text-xs text-indigo-700 mt-2 font-semibold">Bitte mindestens ein Konto wählen.</p>}
                </div>
              )}
              {ergebnis && (ergebnis.umbuchungen > 0 || ergebnis.rueckbuchungen > 0) && (
                <p className="text-[11px] text-gray-400">
                  {ergebnis.umbuchungen > 0 ? `${ergebnis.umbuchungen} Umbuchung${ergebnis.umbuchungen === 1 ? '' : 'en'} zwischen deinen Konten ausgeblendet. ` : ''}
                  {ergebnis.rueckbuchungen > 0 ? `${ergebnis.rueckbuchungen} Rückbuchung${ergebnis.rueckbuchungen === 1 ? '' : 'en'} (Lastschrift + Gutschrift) verrechnet.` : ''}
                </p>
              )}

              {fertig && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between gap-3">
                  <p className="text-sm text-emerald-800"><CheckCircle2 size={16} className="inline -mt-0.5 mr-1" />
                    {fertig.anzahl ? `${fertig.anzahl} Änderung${fertig.anzahl === 1 ? '' : 'en'} übernommen und gespeichert.` : 'Entscheidungen gespeichert.'}
                    {fertig.abgelehnt ? ` ${fertig.abgelehnt} abgelehnt — die schlage ich nicht mehr vor.` : ''}
                  </p>
                  <button type="button" onClick={rueckgaengig} className="shrink-0 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-white border border-emerald-200 rounded-xl flex items-center gap-1"><Undo2 size={13} /> Rückgängig</button>
                </div>
              )}

              {ergebnis && (<>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-black text-gray-900">Vorschläge <span className="text-gray-400 font-medium">({vorschlaege.length})</span></p>
                  {vorschlaege.length > 1 && (
                    <div className="flex gap-3 text-xs">
                      {mietVorschlaege.length > 1 && <button type="button" onClick={() => setzeAlle(mietVorschlaege, 'ja')} className="text-emerald-700 font-semibold hover:underline">Alle Mieteingänge übernehmen</button>}
                      <button type="button" onClick={() => setEntscheidung({})} className="text-gray-500 hover:underline">Auswahl zurücksetzen</button>
                    </div>
                  )}
                </div>
                {vorschlaege.length === 0
                  ? <p className="text-sm text-gray-500 bg-gray-50 rounded-2xl p-4">{ergebnis.passt.length ? 'Alles, was ich zuordnen konnte, stimmt mit renditly überein.' : 'Keine Vorschläge. Ordne unten unter „Weitere Buchungen“ zu, was zu diesem Objekt gehört.'}</p>
                  : <div className="space-y-2">
                      {gruppen.map(g => <MietGruppe key={g.key} g={g} />)}
                      {andere.map(v => <VorschlagKarte key={v.key} v={v} />)}
                    </div>}
              </div>

              {ergebnis.hinweise.length > 0 && (
                <Klapp titel="Zum Prüfen" anzahl={ergebnis.hinweise.length} farbe="amber" offen={offen.hinweise} setOffen={(x) => setOffen(o => ({ ...o, hinweise: x }))}>
                  {ergebnis.hinweise.map((h) => {
                    const wahl = hinweisWahl[h.key];
                    const knopf = (id, label) => (
                      <button key={id} type="button" aria-pressed={wahl === id} onClick={() => setHinweisWahl(w => ({ ...w, [h.key]: w[h.key] === id ? undefined : id }))}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${wahl === id ? (id === 'ausblenden' ? 'bg-gray-700 text-white border-gray-700' : 'bg-emerald-600 text-white border-emerald-600') : 'bg-white text-gray-700 border-amber-200 hover:bg-amber-100'}`}>
                        {wahl === id && <Check size={11} className="inline -mt-0.5 mr-1" />}{label}
                      </button>
                    );
                    return (
                      <div key={h.key} className={`rounded-xl border p-3 ${wahl ? 'bg-white border-gray-200' : 'bg-amber-50 border-amber-100'}`}>
                        <p className="text-sm font-bold text-amber-900 flex items-center gap-1.5"><AlertTriangle size={14} /> {h.titel}</p>
                        <p className="text-xs text-amber-800 mt-0.5">{h.text}</p>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {h.aktionen.map(a => knopf(a.id, a.label))}
                          {knopf('ausblenden', h.aktionen.length ? 'Nichts tun, ausblenden' : 'Erledigt, ausblenden')}
                        </div>
                      </div>
                    );
                  })}
                </Klapp>
              )}

              {ergebnis.passt.length > 0 && (
                <Klapp titel="Stimmt schon" anzahl={ergebnis.passt.length} farbe="emerald" offen={offen.passt} setOffen={(x) => setOffen(o => ({ ...o, passt: x }))}>
                  {ergebnis.passt.map((p, i) => (
                    <p key={i} className="text-xs text-gray-600"><CheckCircle2 size={12} className="inline text-emerald-500 -mt-0.5 mr-1" /><strong>{p.titel}:</strong> {p.text}</p>
                  ))}
                </Klapp>
              )}

              {ergebnis.abgelehnt.length > 0 && (
                <Klapp titel="Früher abgelehnt" anzahl={ergebnis.abgelehnt.length} offen={offen.abgelehnt} setOffen={(x) => setOffen(o => ({ ...o, abgelehnt: x }))}>
                  {ergebnis.abgelehnt.map(v => (
                    <div key={v.key} className="flex items-center justify-between gap-2 text-xs text-gray-500">
                      <span className="min-w-0 truncate">{v.titel}</span>
                      <button type="button" onClick={() => wiederVorschlagen(v.key)} className="shrink-0 text-indigo-600 font-semibold hover:underline">wieder vorschlagen</button>
                    </div>
                  ))}
                </Klapp>
              )}

              <Klapp titel="Weitere Buchungen" anzahl={ergebnis.unzugeordnet.length} offen={offen.weitere} setOffen={(x) => setOffen(o => ({ ...o, weitere: x }))}>
                <p className="text-xs text-gray-500">Gehört eine Zahlung zu diesem Objekt? Ordne sie zu — renditly merkt sich das für den nächsten Import. GEZ, Internet und Strom zahlt man meist privat; ordne sie nur zu, wenn du sie für dieses Objekt trägst (z. B. möbliert vermietet).</p>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400" />
                  <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Suchen (Name, Zweck, Betrag)" className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm" />
                </div>
                <div className="divide-y divide-gray-100">
                  {weitere.slice(0, 150).map(b => (
                    <div key={b.id} className="py-2 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-gray-800 truncate">{b.name || '—'} {b.vermutet && <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded" title={b.vermutet === 'miete' ? 'Sieht nach Miete aus — Mieter nicht erkannt oder mehrere Objekte' : 'Oft eine private Zahlung — nur zuordnen, wenn sie dieses Objekt betrifft'}>{b.vermutet === 'miete' ? 'Miete?' : b.vermutet === 'anderesObjekt' ? (b.objektName ? `gehört zu ${b.objektName}?` : 'anderes Objekt?') : `${KATEGORIEN[b.vermutet]?.label || b.vermutet}? privat oder Objekt`}</span>}</p>
                        <p className="text-[11px] text-gray-400 truncate">{datumDe(b.datum)} · {b.zweck}</p>
                      </div>
                      <span className={`text-sm font-bold tabular-nums ${b.betrag > 0 ? 'text-emerald-600' : 'text-gray-700'}`}>{eur(b.betrag)}</span>
                      <select value={offeneZuordnung?.b.id === b.id ? offeneZuordnung.kategorie : ''} onChange={(e) => setOffeneZuordnung(e.target.value ? { b, kategorie: e.target.value, umfang: 'alle', von: b.datum, bis: b.datum } : null)} className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-gray-700 sm:w-44" aria-label={`${b.name} zuordnen`}>
                        <option value="">Zuordnen …</option>
                        {kategorien.filter(([k]) => (b.betrag > 0 ? k.startsWith('miete') || k === 'ignorieren' : !k.startsWith('miete'))).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                      {offeneZuordnung?.b.id === b.id && (
                        <div className="w-full sm:basis-full bg-indigo-50 border border-indigo-100 rounded-xl p-3 text-xs space-y-2" data-testid="zuordnung-umfang">
                          <p className="font-bold text-gray-800">„{kategorien.find(([k]) => k === offeneZuordnung.kategorie)?.[1]}“ gilt für …</p>
                          {[['alle', `alle Zahlungen an ${b.name || 'diesen Empfänger'}`], ['eine', `nur diese Zahlung (${datumDe(b.datum)}, ${eur(b.betrag)})`], ['zeitraum', 'Zahlungen in einem Zeitraum']].map(([u, l]) => (
                            <label key={u} className="flex items-center gap-2 cursor-pointer">
                              <input type="radio" name={`umfang-${b.id}`} checked={offeneZuordnung.umfang === u} onChange={() => setOffeneZuordnung(o => ({ ...o, umfang: u }))} /> {l}
                            </label>
                          ))}
                          {offeneZuordnung.umfang === 'zeitraum' && (
                            <div className="flex flex-wrap items-center gap-2 pl-5">
                              von <input type="date" value={offeneZuordnung.von} onChange={(e) => setOffeneZuordnung(o => ({ ...o, von: e.target.value }))} className="border border-gray-200 rounded-lg px-2 py-1" />
                              bis <input type="date" value={offeneZuordnung.bis} onChange={(e) => setOffeneZuordnung(o => ({ ...o, bis: e.target.value }))} className="border border-gray-200 rounded-lg px-2 py-1" />
                            </div>
                          )}
                          <div className="flex gap-2 pt-1">
                            <button type="button" onClick={() => regelSetzen(b, offeneZuordnung.kategorie, offeneZuordnung)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">Zuordnen</button>
                            <button type="button" onClick={() => setOffeneZuordnung(null)} className="px-3 py-1.5 rounded-lg text-gray-600 hover:bg-white">Abbrechen</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                  {weitere.length > 150 && <p className="text-xs text-gray-400 py-2">… und {weitere.length - 150} weitere — nutze die Suche.</p>}
                </div>
              </Klapp>

              </>)}
              {(arbeitsImmo.kontoAbgleich?.regeln || []).length > 0 && (
                <div className="rounded-2xl border border-gray-200 p-3">
                  <p className="text-xs font-bold text-gray-700 mb-1.5">Deine Zuordnungen <span className="font-normal text-gray-400">— werden beim nächsten Import wieder angewendet</span></p>
                  <div className="space-y-1">
                    {(arbeitsImmo.kontoAbgleich?.regeln || []).map(r => (
                      <div key={regelKey(r)} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-gray-700"><strong>{r.name || r.muster}</strong> → {kategorien.find(([k]) => k === r.kategorie)?.[1] || KATEGORIEN[r.kategorie?.split(':')[0]]?.label || r.kategorie}
                          <span className="text-gray-400"> · {r.buchung ? `nur Zahlung vom ${datumDe(r.datum || '')}` : (r.von || r.bis) ? `${r.von ? datumDe(r.von) : '…'} – ${r.bis ? datumDe(r.bis) : '…'}` : 'alle Zahlungen'}</span></span>
                        <button type="button" onClick={() => regelEntfernen(r)} className="shrink-0 text-gray-400 hover:text-red-600 underline">entfernen</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {schritt === 'ergebnis' && lesen?.buchungen && (
          <div className="border-t border-gray-100 px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between bg-white rounded-b-3xl">
            <p className="text-xs text-gray-500">
              <strong className="text-emerald-700">{ja.length + hinweisAktionen.length} übernehmen</strong> · {nein.length} nicht übernehmen · {vorschlaege.length - ja.length - nein.length} offen{hinweisErledigt.length ? ` · ${hinweisErledigt.length} Prüffall${hinweisErledigt.length === 1 ? '' : 'fälle'} entschieden` : ''}
              {regelnGeaendert && ' · Zuordnungen geändert'}
              <span className="block text-[11px] text-gray-400 mt-0.5">
                {ja.some(v => v.art === 'kostenanpassung') && hatJahreswerte(immo) ? 'Alte Jahreswerte werden dabei in den datierten Verlauf übernommen. ' : ''}
                Hilfe zur Datenpflege, keine Steuerberatung.
              </span>
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setSchritt('datei'); setLesen(null); setFertig(null); }} className="px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl">Andere Datei</button>
              <button type="button" onClick={speichern} disabled={!ja.length && !nein.length && !regelnGeaendert && !hinweisErledigt.length && !kontenGeaendert}
                className="px-4 py-2 text-sm font-bold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed">
                {ja.length + hinweisAktionen.length ? `${ja.length + hinweisAktionen.length} Änderung${ja.length + hinweisAktionen.length === 1 ? '' : 'en'} übernehmen` : 'Entscheidungen speichern'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function KontoAbgleichKnopf({ onClick }) {
  return (
    <button type="button" onClick={onClick} title="Kontoauszug abgleichen"
      className="h-8 px-2.5 flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-xl text-xs font-semibold transition-colors">
      <FileSpreadsheet size={15} /> <span className="hidden sm:inline">Kontoabgleich</span>
    </button>
  );
}
