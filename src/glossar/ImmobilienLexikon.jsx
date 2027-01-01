import { SiteFooter, SiteNav } from '../components/SiteChrome';
import { useState, useMemo } from 'react';
import { GLOSSAR } from './glossarDaten';

const sortiert = [...GLOSSAR].sort((a, b) => a.begriff.localeCompare(b.begriff, 'de'));

export default function ImmobilienLexikon() {
  const [suche, setSuche] = useState('');

  const gefiltert = useMemo(() => {
    const q = suche.trim().toLowerCase();
    if (!q) return sortiert;
    return sortiert.filter(
      (e) => e.begriff.toLowerCase().includes(q) || e.definition.toLowerCase().includes(q)
    );
  }, [suche]);

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {/* Nav */}
      <SiteNav />

      {/* Hero */}
      <header className="kopf text-white py-10 sm:py-14">
        <div className="max-w-4xl mx-auto px-4">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-3 py-1 text-xs text-indigo-200 mb-4">
            {GLOSSAR.length} Begriffe · Rendite, Steuern, Recht & Finanzierung
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight mb-3 leading-tight">
            Immobilien-Lexikon für Vermieter
          </h1>
          <p className="text-white/70 text-base sm:text-lg max-w-2xl">
            Die wichtigsten Begriffe rund um Mietrendite, Steuern, Mietrecht und Finanzierung — kurz erklärt, mit Verweis auf ausführliche Ratgeber und Rechner.
          </p>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
        <div className="mb-8">
          <input
            type="text"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            placeholder="Begriff suchen, z. B. Mietrendite, AfA, Kaution…"
            className="w-full border border-gray-200 rounded-xl py-3 px-4 text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 transition-all bg-white shadow-sm"
          />
        </div>

        {gefiltert.length === 0 && (
          <p className="text-slate-500 text-sm">Kein Begriff gefunden für „{suche}“.</p>
        )}

        <div className="space-y-3">
          {gefiltert.map((eintrag) => (
            <div key={eintrag.begriff} id={eintrag.begriff.toLowerCase().replace(/[^a-z0-9]+/g, '-')} className="bg-white rounded-2xl border border-gray-100 p-5 sm:p-6 scroll-mt-20">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 mb-2">{eintrag.begriff}</h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-3">{eintrag.definition}</p>
              {eintrag.verweisHref && (
                <a href={eintrag.verweisHref} className="text-sm text-indigo-600 font-semibold hover:underline">
                  {eintrag.verweisText} →
                </a>
              )}
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="kopf rounded-2xl p-6 sm:p-8 text-white text-center mt-12">
          <h2 className="text-xl sm:text-2xl font-black mb-2">Portfolio verwalten — nicht nur nachschlagen</h2>
          <p className="text-indigo-200 text-sm sm:text-base mb-6 max-w-lg mx-auto">
            renditly wendet all diese Begriffe automatisch auf dein echtes Portfolio an — Rendite, Steuern und Cashflow in einer App.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a href="/" className="px-6 py-3 bg-white text-indigo-700 font-bold rounded-xl hover:bg-indigo-50 transition-all text-sm sm:text-base">90 Tage kostenlos testen →</a>
            <a href="/ratgeber" className="px-6 py-3 bg-white/10 border border-white/20 text-white font-semibold rounded-xl hover:bg-white/20 transition-all text-sm sm:text-base">Alle Ratgeber-Artikel</a>
          </div>
          <p className="text-indigo-300 text-xs mt-4">Keine Kreditkarte · Keine Mindestlaufzeit · 1 Immobilie kostenlos</p>
        </div>
      </main>

      {/* Footer */}
      <SiteFooter className="mt-12" />
    </div>
  );
}
