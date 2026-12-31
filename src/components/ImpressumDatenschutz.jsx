import { useState } from 'react';
import { X } from 'lucide-react';

// ─── Impressum-Modal + Rechtslinks ─────────────────────────────────────────
// § 5 DDG. Die Datenschutzerklärung steht auf /privacy (src/trust/TrustPages.jsx)
// Gesellschaft: ImmoBros GbR

const FIRMA = 'ImmoBros GbR';
const ADRESSE = 'An der Hülling 6, 93047 Regensburg';
const GESELLSCHAFTER = 'David Schmidbauer, Maximilian Kammel';
const EMAIL = 'hallo@renditly.de';

const Modal = ({ onClose, children }) => (
  <div className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center p-4 overflow-y-auto">
    <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full my-8">
      <div className="sticky top-0 bg-white rounded-t-2xl border-b border-gray-100 px-6 py-4 flex items-center justify-between">
        <div />
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 text-lg font-bold transition-colors"
        >
          <X size={16}/>
        </button>
      </div>
      <div className="px-6 pb-8 pt-4 prose prose-sm max-w-none text-gray-700 leading-relaxed">
        {children}
      </div>
    </div>
  </div>
);

const Section = ({ title, children }) => (
  <div className="mb-6">
    <h3 className="text-base font-bold text-gray-900 mb-2">{title}</h3>
    <div className="text-sm text-gray-600 space-y-1">{children}</div>
  </div>
);

export const ImpressumModal = ({ onClose }) => (
  <Modal onClose={onClose}>
    <h2 className="text-xl font-black text-gray-900 mb-6">Impressum</h2>

    <Section title="Angaben gemäß § 5 DDG">
      <p className="font-semibold text-gray-800">{FIRMA}</p>
      <p>{ADRESSE}</p>
      <p className="mt-1">Vertretungsberechtigte Gesellschafter: {GESELLSCHAFTER}</p>
    </Section>

    <Section title="Kontakt">
      <p>E-Mail: <a href={`mailto:${EMAIL}`} className="text-indigo-600 hover:underline">{EMAIL}</a></p>
    </Section>

    <Section title="Umsatzsteuer">
      <p>Die ImmoBros GbR erbringt umsatzsteuerpflichtige Leistungen. Eine Umsatzsteuer-Identifikationsnummer wird nach Erteilung durch das Finanzamt an dieser Stelle ergänzt.</p>
    </Section>

    <Section title="Haftung für Inhalte">
      <p>Die Inhalte dieser Anwendung wurden mit größter Sorgfalt erstellt. Für die Richtigkeit, Vollständigkeit und Aktualität der Inhalte können wir jedoch keine Gewähr übernehmen. Die Berechnungen und Auswertungen in dieser App dienen ausschließlich der persönlichen Orientierung und stellen keine steuerliche, rechtliche oder finanzielle Beratung dar. Bitte konsultieren Sie für verbindliche Auskünfte einen Steuerberater, Rechtsanwalt oder Finanzberater.</p>
    </Section>

    <Section title="Haftung für Links">
      <p>Unser Angebot enthält Links zu externen Websites Dritter, auf deren Inhalte wir keinen Einfluss haben. Deshalb können wir für diese fremden Inhalte auch keine Gewähr übernehmen.</p>
    </Section>

    <Section title="Urheberrecht">
      <p>Die durch die Seitenbetreiber erstellten Inhalte und Werke auf diesen Seiten unterliegen dem deutschen Urheberrecht. Die Vervielfältigung, Bearbeitung, Verbreitung und jede Art der Verwertung außerhalb der Grenzen des Urheberrechtes bedürfen der schriftlichen Zustimmung des jeweiligen Autors bzw. Erstellers.</p>
    </Section>

    <Section title="Verbraucherstreitbeilegung (§ 36 VSBG)">
      <p>Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>
    </Section>
  </Modal>
);

// ─── Link-Gruppe für jeden Footer ────────────────────────────────────────────
// Kündigen und Widerrufen müssen ständig verfügbar, hervorgehoben und klar von den
// übrigen Rechtslinks getrennt sein (§ 312k, § 356a BGB) — deshalb eigene Schaltflächen.
export const ImpressumDatenschutzLinks = ({ className = '' }) => {
  const [showImpressum, setShowImpressum] = useState(false);
  const link = 'hover:underline transition-colors';
  const knopf = 'px-3 py-1.5 rounded-lg border border-current font-semibold hover:underline';
  return (
    <>
      <div className={`flex flex-col items-center gap-3 text-xs ${className}`}>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => setShowImpressum(true)} className={link}>Impressum</button>
          <a href="/privacy" className={link}>Datenschutz</a>
          <a href="/agb" className={link}>AGB</a>
          <button type="button" onClick={() => window.renditlyCookieEinstellungen?.()} className={link}>Cookie-Einstellungen</button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <a href="/kuendigen" className={knopf}>Verträge hier kündigen</a>
          <a href="/widerruf" className={knopf}>Vertrag widerrufen</a>
        </div>
      </div>
      {showImpressum && <ImpressumModal onClose={() => setShowImpressum(false)} />}
    </>
  );
};
