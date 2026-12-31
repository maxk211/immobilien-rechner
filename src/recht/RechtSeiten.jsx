import { useState } from 'react';
import { Shell } from '../trust/TrustPages.jsx';
import { AGB, WIDERRUF, STAND_AGB } from '../../supabase/functions/_shared/rechtstexte.ts';

// /agb, /widerruf und /kuendigen. Kündigen (§ 312k BGB) und Widerrufen (§ 356a BGB) müssen
// ohne Login, ständig und mit den gesetzlich vorgegebenen Beschriftungen erreichbar sein —
// Schaltflächentexte hier nicht umformulieren.

const EMAIL = 'hallo@renditly.de';
const Abschnitte = ({ liste }) => liste.map(a => (
  <section key={a.titel} className="mb-7">
    <h2 className="text-lg font-bold text-slate-900 mb-2">{a.titel}</h2>
    {a.absaetze.map((t, i) => <p key={i} className="text-slate-600 leading-relaxed mb-2">{t}</p>)}
  </section>
));

export function AgbPage() {
  return (
    <Shell eyebrow="Rechtliches" title="Allgemeine Geschäftsbedingungen" intro={`Stand: ${STAND_AGB}`}>
      <Abschnitte liste={AGB} />
    </Shell>
  );
}

const feld = 'w-full px-3 py-2.5 border border-gray-300 rounded-xl text-base text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500';
const knopf = 'px-6 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 disabled:opacity-60 transition-colors';
const Feld = ({ label, hinweis, children }) => (
  <label className="block">
    <span className="block text-sm font-semibold text-slate-800 mb-1">{label}</span>
    {children}
    {hinweis && <span className="block text-xs text-slate-500 mt-1">{hinweis}</span>}
  </label>
);

function speichern(titel, inhalt) {
  const url = URL.createObjectURL(new Blob([`${titel} an renditly (ImmoBros GbR)\n\n${inhalt}\n`], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `renditly-${titel === 'Widerruf' ? 'Widerruf' : 'Kuendigung'}.txt` });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

function useErklaerung() {
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState(null);
  const [ergebnis, setErgebnis] = useState(null);
  const senden = async (daten) => {
    setLaedt(true); setFehler(null);
    try {
      const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/vertrag-erklaerung`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
        body: JSON.stringify(daten),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.inhalt) throw new Error(j.error || 'keine Antwort');
      setErgebnis(j);
      window.scrollTo({ top: 0 });
    } catch (e) {
      const text = e instanceof TypeError || e.message === 'keine Antwort' ? 'Deine Erklärung konnte gerade nicht übermittelt werden.' : e.message;
      setFehler(text);
    } finally { setLaedt(false); }
  };
  return { laedt, fehler, ergebnis, senden };
}

const Fehler = ({ text }) => text && (
  <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
    {text} Du kannst uns auch jederzeit an <a className="underline" href={`mailto:${EMAIL}`}>{EMAIL}</a> schreiben.
  </p>
);

const Eingegangen = ({ e }) => (
  <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6">
    <h2 className="text-xl font-bold text-slate-900 mb-2">{e.titel === 'Widerruf' ? 'Dein Widerruf ist eingegangen' : 'Deine Kündigung ist eingegangen'}</h2>
    <p className="text-slate-600 mb-4">
      {e.mailOk
        ? 'Wir haben dir eine Bestätigung mit den Details per E-Mail geschickt. Schau auch im Spam-Ordner nach.'
        : 'Die Bestätigung per E-Mail konnte gerade nicht verschickt werden. Bitte speichere deine Erklärung hier ab.'}
    </p>
    <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-800 bg-slate-50 border border-gray-200 rounded-xl p-4 mb-4">{e.inhalt}</pre>
    <button type="button" onClick={() => speichern(e.titel, e.inhalt)} className={knopf}>Erklärung speichern</button>
  </div>
);

export function KuendigenPage() {
  const [f, setF] = useState({ name: '', email: '', vertrag: 'renditly-Abo', kuendigungsart: 'ordentlich', grund: '', wann: 'frueh', zeitpunkt: '' });
  const setze = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const { laedt, fehler, ergebnis, senden } = useErklaerung();
  const fristlos = f.kuendigungsart === 'ausserordentlich';
  return (
    <Shell eyebrow="Vertrag" title="Verträge hier kündigen" intro="Du brauchst dafür kein Login. Die Bestätigung kommt sofort per Mail.">
      {ergebnis ? <Eingegangen e={ergebnis} /> : (
        <form className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 space-y-5"
          onSubmit={(e) => { e.preventDefault(); senden({ art: 'kuendigung', ...f, zeitpunkt: f.wann === 'datum' ? f.zeitpunkt : null }); }}>
          <Feld label="Dein Name"><input className={feld} required maxLength={120} autoComplete="name" value={f.name} onChange={setze('name')} /></Feld>
          <Feld label="E-Mail-Adresse" hinweis="Am besten die Adresse, mit der du bestellt hast. Dorthin schicken wir die Bestätigung.">
            <input className={feld} type="email" required maxLength={200} autoComplete="email" value={f.email} onChange={setze('email')} />
          </Feld>
          <Feld label="Vertrag" hinweis="Zum Beispiel der Tarif oder die Vertragsnummer aus deiner Bestellbestätigung.">
            <input className={feld} required maxLength={200} value={f.vertrag} onChange={setze('vertrag')} />
          </Feld>
          <Feld label="Art der Kündigung">
            <select className={feld} value={f.kuendigungsart} onChange={(e) => setF({ ...f, kuendigungsart: e.target.value, wann: 'frueh' })}>
              <option value="ordentlich">Ordentliche Kündigung</option>
              <option value="ausserordentlich">Außerordentliche (fristlose) Kündigung aus wichtigem Grund</option>
            </select>
          </Feld>
          {fristlos && <Feld label="Grund der fristlosen Kündigung"><textarea className={feld} rows={3} required maxLength={1500} value={f.grund} onChange={setze('grund')} /></Feld>}
          {!fristlos && (
            <Feld label="Der Vertrag soll enden">
              <select className={feld} value={f.wann} onChange={setze('wann')}>
                <option value="frueh">zum frühestmöglichen Zeitpunkt</option>
                <option value="datum">zu einem bestimmten Datum</option>
              </select>
            </Feld>
          )}
          {!fristlos && f.wann === 'datum' && <Feld label="Datum" hinweis="Liegt es vor dem frühestmöglichen Ende, endet der Vertrag zum frühestmöglichen Zeitpunkt."><input className={feld} type="date" required value={f.zeitpunkt} onChange={setze('zeitpunkt')} /></Feld>}
          <Fehler text={fehler} />
          <button type="submit" disabled={laedt} className={knopf}>{laedt ? 'Wird gesendet …' : 'Jetzt kündigen'}</button>
        </form>
      )}
      <p className="text-sm text-slate-500 mt-6">
        Du hast erst in den letzten 14 Tagen bestellt? Dann kannst du den Vertrag stattdessen <a className="text-indigo-600 underline" href="/widerruf">widerrufen</a> und bekommst dein Geld zurück.
        Nach der Kündigung bleiben dein Konto und deine Daten erhalten.
      </p>
    </Shell>
  );
}

export function WiderrufPage() {
  const [f, setF] = useState({ name: '', email: '', vertrag: 'renditly-Abo' });
  const [schritt, setSchritt] = useState(1);
  const setze = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const { laedt, fehler, ergebnis, senden } = useErklaerung();
  return (
    <Shell eyebrow="Vertrag" title="Vertrag widerrufen" intro="Innerhalb von 14 Tagen nach der Bestellung, ohne Angabe von Gründen und ohne Login.">
      {ergebnis ? <Eingegangen e={ergebnis} /> : schritt === 1 ? (
        <form className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 space-y-5" onSubmit={(e) => { e.preventDefault(); setSchritt(2); }}>
          <Feld label="Dein Name"><input className={feld} required maxLength={120} autoComplete="name" value={f.name} onChange={setze('name')} /></Feld>
          <Feld label="Vertrag" hinweis="Zum Beispiel der Tarif oder die Vertragsnummer aus deiner Bestellbestätigung.">
            <input className={feld} required maxLength={200} value={f.vertrag} onChange={setze('vertrag')} />
          </Feld>
          <Feld label="E-Mail-Adresse" hinweis="Am besten die Adresse, mit der du bestellt hast. Dorthin schicken wir die Eingangsbestätigung.">
            <input className={feld} type="email" required maxLength={200} autoComplete="email" value={f.email} onChange={setze('email')} />
          </Feld>
          <button type="submit" className={knopf}>Vertrag widerrufen</button>
        </form>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-xl font-bold text-slate-900">Bitte prüfen und bestätigen</h2>
          <p className="text-slate-700">Hiermit widerrufe ich meinen Vertrag.</p>
          <dl className="text-sm text-slate-700 space-y-1">
            {[['Vertrag', f.vertrag], ['Name', f.name], ['Eingangsbestätigung an', f.email]].map(([k, v]) => (
              <div key={k}><dt className="inline font-semibold">{k}: </dt><dd className="inline break-words">{v}</dd></div>
            ))}
          </dl>
          <Fehler text={fehler} />
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={laedt} onClick={() => senden({ art: 'widerruf', ...f })} className={knopf}>{laedt ? 'Wird gesendet …' : 'Widerruf bestätigen'}</button>
            <button type="button" disabled={laedt} onClick={() => setSchritt(1)} className="px-6 py-3 border border-gray-300 text-slate-700 font-semibold rounded-xl hover:bg-gray-50">Angaben ändern</button>
          </div>
        </div>
      )}
      <div className="mt-10">
        <h2 className="text-2xl font-bold text-slate-900 mb-4">Widerrufsbelehrung</h2>
        <Abschnitte liste={WIDERRUF} />
      </div>
    </Shell>
  );
}
