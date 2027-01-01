# renditly — Projekt-Übersicht

SaaS-Tool zur Immobilienportfolio-Verwaltung (Mietrendite, Cashflow, Steuer,
Mieterverwaltung) für deutsche Vermieter/Investoren.

## Stack

- **Frontend**: React 18 + Vite 8 (Node 22), Tailwind CSS, lucide-react (Icons),
  recharts (Charts), react-hot-toast. Kein React Router — Multi-Page-Setup
  über Vite `rollupOptions.input` (siehe `vite.config.js`), jede Marketing-/
  SEO-Seite (Rechner, Städte, Vergleiche, Ratgeber) ist eine eigene
  HTML-Entry-Datei mit eigenem JS-Bundle. Nur `/app` (Dashboard) ist eine
  echte SPA (`src/main.jsx` liest `window.location.pathname` und rendert
  passend, kein clientseitiges Routing zwischen Seiten).

- **Hosting**: **Vercel** — NICHT Netlify. `vercel.json` enthält alle
  Rewrites (dedizierte Seiten-URLs → jeweilige `.html`-Datei + `/app` →
  `index.html`). Kein `netlify.toml` mehr im Repo (wurde entfernt, nachdem
  eine frühere Session fälschlicherweise davon ausging, die Seite liefe auf
  Netlify, und Wochen an SEO/Routing-Arbeit in die falsche Config-Datei
  steckte — die war nie live). **Wichtig: Bei neuen Seiten/Routen IMMER
  `vercel.json` aktualisieren, sonst landet die neue URL nur im
  client-seitigen SPA-Fallback (main.jsx `ROUTES`), nie in der dedizierten
  HTML-Datei mit korrektem Title/Description/JSON-LD für Crawler.**
  Auto-Deploy bei Push nach `main` über Vercels GitHub-Integration.

- **Backend**: Supabase (Postgres, Auth, Edge Functions/Deno, pg_cron +
  pg_net für geplante Jobs, Vault für Secrets in Migrationen). Deploy via
  GitHub Actions (`.github/workflows/supabase-deploy.yml`) bei Push auf
  `supabase/**`.

- **Payments**: Stripe (Checkout, Webhooks). Plan-Zuordnung serverseitig via
  `PRICE_PLAN_MAP`/Preis-Metadata — Client-Metadata wird nie vertraut
  (Sicherheitsfix, siehe Git-Historie `stripe-webhook`).

- **E-Mail**: Transaktionale Mails (Trial-Reminder etc.) über bestehende
  all-inkl.com/neue Medien Münnich SMTP-Infrastruktur via denomailer aus
  Supabase Edge Functions — kein separater E-Mail-Anbieter.

- **Analytics**: GA4 (`G-K3VNNVZPS7`) wird ausschließlich von
  `public/consent-banner.js` nach "Akzeptieren" geladen. Kein gtag-Snippet in
  HTML-Dateien und keine externen Schriften/Bilder einbauen: ohne Zustimmung
  darf keine Verbindung zu Dritten entstehen. Widerruf über
  `window.renditlyCookieEinstellungen()` (Footer-Link).
  Zusätzlich Minilytics (selbst gehostet, `minilytics.hs24.workers.dev`,
  Website-ID `6i07223c6m6y331y`): wird von `consent-banner.js` erst nach
  "Akzeptieren" geladen. Besucher-IDs gehen über den Request-Body an
  `create-checkout(-anon)` und landen als `ml_visitor_id`/`ml_session_id` in
  den Stripe-Metadaten. Ziele per `data-ml-goal` an CTAs.

## Design

Ein Erscheinungsbild für alles: Plus Jakarta Sans, Violett (`indigo-*`, Werte in
`src/index.css`), dunkler Kopf (`kopf` bzw. `bg-ink`), Logo „r“.
- Öffentliche Seiten: `SiteNav`, `SiteFooter`, `Logo` aus `src/components/SiteChrome.jsx`,
  keine eigenen Kopien.
- PDFs: Farben aus `src/utils/pdfFarben.js`. Rot/Grün nur für Ergebnisse.
- `blue`, `violet`, `purple` zeigen auf dasselbe Violett; echtes Blau ist `sky`.

## Rechtliches

- **Datenschutz** steht nur auf `/privacy` (`src/trust/TrustPages.jsx`), dazu die
  Kurzfassungen in `privacy.html` und `scripts/generate-markdown.js`. Neuer
  Dienstleister → alle drei plus Stand-Datum anpassen.
- **AGB/Widerrufsbelehrung**: eine Quelle, `supabase/functions/_shared/rechtstexte.ts`
  (Seiten `/agb`, `/widerruf` und Bestellbestätigung per Mail).
- **Kündigen/Widerrufen** (§ 312k, § 356a BGB): `/kuendigen`, `/widerruf` ohne Login,
  Function `vertrag-erklaerung`, Tabelle `vertragserklaerungen`. Beschriftungen der
  Schaltflächen sind gesetzlich vorgegeben, nicht umformulieren. Jede Seite braucht
  `SiteFooter` (enthält `ImpressumDatenschutzLinks`).

## SEO-Infrastruktur

- `public/sitemap.xml` wird per `scripts/generate-sitemap.js` (läuft als
  `prebuild`) aus Content-Hashes generiert — `lastmod` ändert sich nur, wenn
  sich der tatsächliche Seiteninhalt ändert, nicht bei jedem Deploy.
  Zustand liegt in `scripts/sitemap-lastmod-state.json` (git-getrackt).
- `public/404.html` — eigene 404-Seite, wird von Vercel automatisch für
  nicht gematchte Pfade mit echtem 404-Status ausgeliefert (kein Rewrite
  dafür nötig/gewünscht).
- Neue programmatic-SEO-Seiten (Städte, Vergleiche o.ä.) brauchen: HTML-Entry
  + Route in `vite.config.js` + Eintrag in `vercel.json` + Eintrag in
  `scripts/generate-sitemap.js` + Route in `src/main.jsx` `ROUTES` (SPA-
  Fallback) + interner Link von einer bestehenden Seite aus (Startseite hat
  eine "Kostenlose Tools & Ratgeber"-Sektion dafür).

## Lokale Umgebung (Max' Mac)

- Projektordner liegt immer unter `/Users/maximiliankammel/immobilien-rechner`.
  Bei Git-Bundle-Handoffs (wenn die Sandbox keinen Netzwerkzugriff auf GitHub
  hat) diesen Pfad direkt in die `cd`-Anweisung einsetzen, nicht raten oder
  Platzhalter wie `~/pfad/zu/...` verwenden.

## Founder-Zugang & Signup-Benachrichtigung

- `src/config/payments.js` → `FOUNDER_EMAILS`: diese E-Mails bekommen in
  `useSubscription.js` automatisch `plan='pro'` ohne Trial/Stripe. Bei neuen
  Team-Mitgliedern dort ergänzen.
- `supabase/functions/new-user-notification` + Migration 010: Trigger auf
  `auth.users` (AFTER INSERT) schickt bei jeder neuen Registrierung eine Mail
  an dieselben Adressen (dort separat als `NOTIFY_EMAILS` gepflegt, da Edge
  Functions in Deno laufen und nicht aus `src/` importieren können — beide
  Listen bei Änderung synchron halten). Nutzt denselben SMTP/Vault-Mechanismus
  wie `trial-reminder-emails` (Migration 008) — keine zusätzliche Einrichtung
  nötig, wenn Migration 008 bereits läuft.

## Deploy-Log
- 2026-08-09: Manueller Redeploy getriggert, um Vercel Edge-Cache für
  `/mietrendite-rechner` und `/ratgeber/afa-und-steuern-vermietung` zu
  invalidieren (lieferten trotz korrektem Build noch alten Cache-Inhalt aus).

## Partner-Programm (Makler-QR-Code)

- QR-Code auf Makler-Visitenkarten → `renditly.de/partner` (`partner.html`,
  `src/partner/PartnerLanding.jsx`, noindex, nicht in der Sitemap). 3 Schritte:
  Makler per Tippsuche wählen → Vorteil → Konto anlegen. `?m=CODE` wählt einen
  Makler vor (persönlicher QR).
- Daten: Migration `013_partner_makler.sql` — Tabellen `makler`,
  `partner_zuordnungen`; öffentliche Suche nur über RPC `partner_makler_suche`
  (nur Status 'aufgenommen'). Zuordnung per Signup-Trigger aus user_metadata
  (`partner_makler_id`/`partner_freitext`) oder RPC `partner_zuordnen` (App-Start,
  gemerkte Wahl in localStorage `renditly_partner`).
- Admin: `src/components/PartnerAdmin.jsx`, im Avatar-Menü nur für Founder.
  Admin-Liste steht doppelt: `FOUNDER_EMAILS` (payments.js) UND
  `partner_ist_admin()` (SQL) — beide pflegen.
- Rabatt: noch nicht festgelegt. Stripe-Coupon-ID als Secret
  `PARTNER_STRIPE_COUPON` → `create-checkout` zieht ihn für zugeordnete Nutzer
  ab; Text in `src/config/partner.js` (`PARTNER_ANGEBOT.rabatt`).
