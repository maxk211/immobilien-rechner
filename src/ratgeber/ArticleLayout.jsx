import { SiteFooter, SiteNav } from '../components/SiteChrome';
import FloatingCTA from '../components/FloatingCTA';

export default function ArticleLayout({ kategorie, titel, untertitel, lesezeit, children, ctaText, related = [] }) {
  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <FloatingCTA />

      {/* Nav */}
      <SiteNav />

      {/* Breadcrumb */}
      <div className="max-w-3xl mx-auto px-4 pt-4">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400 flex items-center gap-1.5">
          <a href="/" className="hover:text-indigo-600 transition-colors">renditly</a>
          <span>/</span>
          <a href="/ratgeber" className="hover:text-indigo-600 transition-colors">Ratgeber</a>
          <span>/</span>
          <span className="text-slate-600">{titel}</span>
        </nav>
      </div>

      {/* Hero */}
      <header className="kopf text-white py-10 sm:py-14 mt-4">
        <div className="max-w-3xl mx-auto px-4">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-3 py-1 text-xs text-indigo-200 mb-4">
            {kategorie} · {lesezeit} Min. Lesezeit
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight mb-3 leading-tight">
            {titel}
          </h1>
          <p className="text-white/70 text-base sm:text-lg max-w-xl">
            {untertitel}
          </p>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
        <article className="prose-sm max-w-none space-y-8">
          {children}
        </article>

        {/* Weiterlesen */}
        {related.length > 0 && (
          <div className="mt-12">
            <h2 className="text-base font-bold text-slate-900 mb-3">Weiterlesen</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {related.map((r) => (
                <a key={r.href} href={r.href} className="bg-white rounded-2xl border border-gray-100 p-4 hover:border-indigo-200 hover:shadow-sm transition-all">
                  <div className="text-xs text-indigo-600 font-semibold mb-1">{r.kategorie || 'Ratgeber'}</div>
                  <div className="text-sm font-bold text-slate-900">{r.titel} →</div>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="kopf rounded-2xl p-6 sm:p-8 text-white text-center mt-12">
          <h2 className="text-xl sm:text-2xl font-black mb-2">Portfolio verwalten — nicht nur berechnen</h2>
          <p className="text-indigo-200 text-sm sm:text-base mb-6 max-w-lg mx-auto">
            {ctaText || 'renditly trackt Cashflow, Mieter, Steuern und Wertsteigerung für alle deine Immobilien — dauerhaft, automatisch und sicher.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a
              href="/"
              className="px-6 py-3 bg-white text-indigo-700 font-bold rounded-xl hover:bg-indigo-50 transition-all text-sm sm:text-base"
            >
              90 Tage kostenlos testen →
            </a>
            <a
              href="/#pricing"
              className="px-6 py-3 bg-white/10 border border-white/20 text-white font-semibold rounded-xl hover:bg-white/20 transition-all text-sm sm:text-base"
            >
              Preise ansehen
            </a>
          </div>
          <p className="text-indigo-300 text-xs mt-4">Keine Kreditkarte · Keine Mindestlaufzeit · 1 Immobilie kostenlos</p>
        </div>
      </main>

      {/* Footer */}
      <SiteFooter className="mt-12" />
    </div>
  );
}
