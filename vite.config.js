import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { readdirSync } from 'fs';

// Städte-Seiten (programmatic SEO) automatisch einsammeln, damit neue Städte
// nur in staedteDaten.js + generate-staedte-pages.js ergänzt werden müssen.
const staedteInputs = {};
for (const file of readdirSync(resolve(import.meta.dirname, 'staedte'))) {
  if (file.endsWith('.html')) {
    const key = 'staedte-' + file.replace('.html', '');
    staedteInputs[key] = resolve(import.meta.dirname, 'staedte', file);
  }
}

// Städte-Vergleichsseiten (programmatic SEO Stufe 2) automatisch einsammeln —
// neue Paare nur in vergleichDaten.js + generate-vergleich-pages.js ergänzen.
const vergleichInputs = {};
for (const file of readdirSync(resolve(import.meta.dirname, 'vergleich'))) {
  if (file.endsWith('.html')) {
    const key = 'vergleich-' + file.replace('.html', '');
    vergleichInputs[key] = resolve(import.meta.dirname, 'vergleich', file);
  }
}

// Ratgeber-Artikel automatisch einsammeln — neue Artikel nur als HTML-Entry
// in ratgeber/ ablegen, kein manueller Eintrag hier mehr nötig (Quelle für
// den früheren Vercel-Rewrite-Drift-Bug: manuell gepflegte Listen werden
// vergessen).
const ratgeberInputs = {};
for (const file of readdirSync(resolve(import.meta.dirname, 'ratgeber'))) {
  if (file.endsWith('.html')) {
    const key = 'ratgeber-' + file.replace('.html', '');
    ratgeberInputs[key] = resolve(import.meta.dirname, 'ratgeber', file);
  }
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        mietrenditeRechner: resolve(import.meta.dirname, 'mietrendite-rechner.html'),
        afaRechner: resolve(import.meta.dirname, 'afa-rechner.html'),
        grunderwerbsteuerRechner: resolve(import.meta.dirname, 'grunderwerbsteuer-rechner.html'),
        kaufnebenkostenRechner: resolve(import.meta.dirname, 'kaufnebenkosten-rechner.html'),
        tilgungsplanRechner: resolve(import.meta.dirname, 'tilgungsplan-rechner.html'),
        spekulationsfristRechner: resolve(import.meta.dirname, 'spekulationsfrist-rechner.html'),
        immobilienLexikon: resolve(import.meta.dirname, 'immobilien-lexikon.html'),
        mietrenditeReport: resolve(import.meta.dirname, 'mietrendite-report-2026.html'),
        vermieterSoftware: resolve(import.meta.dirname, 'vermieter-software.html'),
        partner: resolve(import.meta.dirname, 'partner.html'),
        renditlyVsImmoAnalyse: resolve(import.meta.dirname, 'renditly-vs-immoanalyse.html'),
        hilfe: resolve(import.meta.dirname, 'hilfe.html'),
        mietrenditeStaedte: resolve(import.meta.dirname, 'mietrendite-staedte.html'),
        about: resolve(import.meta.dirname, 'about.html'),
        contact: resolve(import.meta.dirname, 'contact.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        agb: resolve(import.meta.dirname, 'agb.html'),
        kuendigen: resolve(import.meta.dirname, 'kuendigen.html'),
        widerruf: resolve(import.meta.dirname, 'widerruf.html'),
        ...staedteInputs,
        ...vergleichInputs,
        ...ratgeberInputs,
      },
    },
  },
});
