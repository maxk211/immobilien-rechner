import { ImpressumDatenschutzLinks } from './ImpressumDatenschutz';

// Gemeinsame Kopf- und Fußzeile aller öffentlichen Seiten. Neue Seiten nutzen diese
// Bausteine statt eigener Kopien — dazu für den dunklen Seitenkopf die Klasse `kopf`
// (src/index.css).

export function Logo({ hell = false }) {
  return (
    <span className="flex items-center gap-2">
      <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white text-base font-black flex items-center justify-center" aria-hidden="true">r</span>
      <span className={`font-extrabold text-lg tracking-tight ${hell ? 'text-white' : 'text-gray-900'}`}>renditly</span>
    </span>
  );
}

const LINKS = [['/#funktionen', 'Funktionen'], ['/#pricing', 'Preise'], ['/mietrendite-rechner', 'Rechner'], ['/ratgeber', 'Ratgeber']];
const FUSS = [['/mietrendite-rechner', 'Rechner'], ['/mietrendite-staedte', 'Städte'], ['/ratgeber', 'Ratgeber'], ['/immobilien-lexikon', 'Lexikon'], ['/hilfe', 'Hilfe'], ['/#pricing', 'Preise'], ['/about', 'Über uns'], ['/contact', 'Kontakt']];

// Auf der Startseite übernehmen onLogin/onStart den Wechsel in die App, sonst normale Links
const Aktion = ({ onClick, children, ...rest }) => (onClick
  ? <button type="button" onClick={onClick} {...rest}>{children}</button>
  : <a href="/app" {...rest}>{children}</a>);

export function SiteNav({ onLogin, onStart }) {
  return (
    <nav aria-label="Hauptmenü" className="sticky top-0 z-50 bg-white/90 backdrop-blur border-b border-gray-200/70">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <a href="/" aria-label="renditly Startseite"><Logo /></a>
        <div className="hidden md:flex items-center gap-1 text-sm font-semibold text-gray-600">
          {LINKS.map(([href, text]) => (
            <a key={href} href={href} className="px-3 py-2 rounded-lg hover:bg-gray-100 hover:text-gray-900">{text}</a>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Aktion onClick={onLogin} className="text-sm font-semibold text-gray-700 px-3 py-2 rounded-lg hover:bg-gray-100">Einloggen</Aktion>
          <Aktion onClick={onStart} data-ml-goal="signup_click" data-ml-goal-position="nav" className="text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl whitespace-nowrap">
            <span className="hidden sm:inline">Kostenlos starten</span><span className="sm:hidden">Starten</span>
          </Aktion>
        </div>
      </div>
    </nav>
  );
}

export function SiteFooter({ className = '', children }) {
  return (
    <footer className={`bg-ink text-white/60 py-10 ${className}`}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row items-center justify-between gap-5 text-sm">
          <a href="/" aria-label="renditly Startseite"><Logo hell /></a>
          <div className="flex items-center gap-x-5 gap-y-2 flex-wrap justify-center">
            {FUSS.map(([href, text]) => <a key={href} href={href} className="hover:text-white">{text}</a>)}
          </div>
        </div>
        <div className="mt-7 pt-7 border-t border-white/10 flex flex-col md:flex-row items-center justify-between gap-5 text-xs">
          <span className="order-last md:order-first">© {new Date().getFullYear()} renditly</span>
          {children}
          <ImpressumDatenschutzLinks />
        </div>
      </div>
    </footer>
  );
}
