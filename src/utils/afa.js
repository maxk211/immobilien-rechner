import { zahl } from './zahlen.js';

// Bemessungsgrundlage der Gebäude-AfA aus dem Kauf: Gebäudeanteil am Kaufpreis UND an den
// Kaufnebenkosten (Grunderwerbsteuer, Notar für den Kauf, Makler; § 255 HGB, § 7 EStG).
// Bei Erbe/Schenkung ohne Nebenkosten. Wurden Nebenkosten zusätzlich als Investition
// „Anschaffungsnebenkosten“ erfasst, zählen sie dort — hier werden sie abgezogen, nie doppelt.
export function afaBasisKauf(immo, anteilProzent, einzelnErfasst = 0) {
  const kaufpreis = zahl(immo?.kaufpreis);
  const anteil = zahl(anteilProzent) / 100;
  const nebenkosten = immo?.geschenkt ? 0 : Math.max(0, kaufpreis * zahl(immo?.kaufnebenkosten, 10) / 100 - zahl(einzelnErfasst));
  return { gebaeude: kaufpreis * anteil, nebenkosten: nebenkosten * anteil, basis: (kaufpreis + nebenkosten) * anteil };
}

// Im Kaufjahr zählt die AfA nur ab dem Kaufmonat (§ 7 Abs. 1 Satz 4 EStG)
export function afaZeitanteil(kaufdatum, jahr) {
  const m = String(kaufdatum || '').match(/^(\d{4})-(\d{2})/);
  if (!m || Number(m[1]) !== jahr) return 1;
  return (13 - Number(m[2])) / 12;
}
