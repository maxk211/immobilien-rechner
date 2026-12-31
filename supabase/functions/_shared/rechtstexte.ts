// ─── AGB und Widerrufsbelehrung — EINE Quelle ────────────────────────────────
// Genutzt von den Seiten /agb und /widerruf (src/recht/) UND von der Bestellbestätigung
// per E-Mail (stripe-webhook), damit Kunden genau den Text bekommen, der online steht.
// Bei jeder inhaltlichen Änderung STAND_AGB anpassen. Entwurf: anwaltlich prüfen lassen.

export type Abschnitt = { titel: string; absaetze: string[] };

export const STAND_AGB = '31. Dezember 2026';
export const ANBIETER = 'ImmoBros GbR, An der Hülling 6, 93047 Regensburg, E-Mail: hallo@renditly.de';
const URL = 'https://www.renditly.de';

export const AGB: Abschnitt[] = [
  { titel: '1. Anbieter und Geltung', absaetze: [
    'Diese Bedingungen gelten für die Nutzung von renditly (www.renditly.de). Anbieter und Vertragspartner ist die ImmoBros GbR, An der Hülling 6, 93047 Regensburg, vertreten durch die Gesellschafter David Schmidbauer und Maximilian Kammel, E-Mail: hallo@renditly.de.',
    'Verbraucher ist, wer den Vertrag überwiegend zu privaten Zwecken schließt (§ 13 BGB).',
  ] },
  { titel: '2. Leistung', absaetze: [
    'renditly ist eine Webanwendung zur Verwaltung und Auswertung eigener Immobilien. Du nutzt sie im Browser, eine Installation ist nicht nötig. Voraussetzung sind ein Internetzugang und ein aktueller Browser.',
    'Alle Tarife enthalten dieselben Funktionen. Sie unterscheiden sich in der Zahl der Immobilien, die du anlegen kannst. Umfang und Preise stehen auf der Preisübersicht unter ' + URL + '.',
    'renditly liefert Berechnungen und Vorlagen auf Grundlage deiner Eingaben. Das ersetzt keine Steuer-, Rechts- oder Finanzberatung.',
  ] },
  { titel: '3. Konto und kostenlose Testphase', absaetze: [
    'Nach der Registrierung kannst du renditly 90 Tage kostenlos mit einer Immobilie testen. Zahlungsdaten brauchst du dafür nicht. Die Testphase endet von selbst und geht nicht in ein kostenpflichtiges Abo über.',
    'Halte deine Zugangsdaten geheim und gib uns Bescheid, wenn du einen Missbrauch deines Kontos vermutest.',
  ] },
  { titel: '4. Vertragsschluss', absaetze: [
    'Die Darstellung der Tarife ist noch kein bindendes Angebot. Du wählst einen Tarif und wirst zur Bezahlseite unseres Zahlungsdienstleisters Stripe geleitet. Dort kannst du deine Angaben prüfen und korrigieren. Mit dem Klick auf die Bestellschaltfläche gibst du eine verbindliche Bestellung ab.',
    'Der Vertrag kommt zustande, wenn wir deine Bestellung per E-Mail bestätigen oder deinen Tarif freischalten. Die Bestätigung enthält die Vertragsdaten, diese Bedingungen und die Widerrufsbelehrung. Vertragssprache ist Deutsch.',
  ] },
  { titel: '5. Preise und Zahlung', absaetze: [
    'Es gelten die bei der Bestellung angezeigten Preise einschließlich Umsatzsteuer. Der Betrag wird je nach Wahl monatlich oder jährlich im Voraus über Stripe eingezogen.',
    'Wechselst du während der Laufzeit den Tarif, zeigt Stripe dir vor der Bestätigung, welcher Betrag verrechnet wird.',
  ] },
  { titel: '6. Laufzeit und Kündigung', absaetze: [
    'Monatliche Zahlung: Der Vertrag läuft auf unbestimmte Zeit. Du kannst jederzeit zum Ende des bezahlten Monats kündigen.',
    'Jährliche Zahlung: Der Vertrag läuft zunächst ein Jahr. Du kannst jederzeit zum Ende dieses Jahres kündigen. Ohne Kündigung läuft er danach auf unbestimmte Zeit weiter. Ab dann kannst du jederzeit mit einer Frist von einem Monat kündigen. Bereits gezahlte Beträge für die Zeit danach erstatten wir anteilig.',
    'Kündigen kannst du online über „Verträge hier kündigen“ (' + URL + '/kuendigen) oder in Textform, zum Beispiel per E-Mail. Das Recht, aus wichtigem Grund fristlos zu kündigen, bleibt für beide Seiten bestehen.',
    'Wir können den Vertrag mit einer Frist von einem Monat zum Ende des bezahlten Zeitraums kündigen.',
    'Nach dem Ende eines kostenpflichtigen Vertrags bleibt dein Konto bestehen. Du kannst deine Daten weiter ansehen und exportieren. Auf Wunsch löschen wir dein Konto mit allen Daten.',
  ] },
  { titel: '7. Widerrufsrecht', absaetze: [
    'Als Verbraucher hast du ein 14-tägiges Widerrufsrecht. Einzelheiten stehen in der Widerrufsbelehrung (' + URL + '/widerruf). Du kannst renditly während der Widerrufsfrist schon nutzen. Widerrufst du rechtzeitig, bekommst du den vollen Betrag zurück, Wertersatz verlangen wir nicht.',
  ] },
  { titel: '8. Deine Pflichten', absaetze: [
    'Gib nur Daten ein, die du verarbeiten darfst. Für die Daten deiner Mieterinnen und Mieter bist du datenschutzrechtlich verantwortlich.',
    'Du darfst renditly nicht missbräuchlich nutzen, insbesondere keine Sicherheitsfunktionen umgehen und den Betrieb nicht stören.',
  ] },
  { titel: '9. Mängel und Aktualisierungen', absaetze: [
    'Für digitale Produkte gilt das gesetzliche Mängelhaftungsrecht. Während der Vertragslaufzeit stellen wir die Aktualisierungen bereit, die für den vertragsgemäßen Zustand nötig sind.',
  ] },
  { titel: '10. Haftung', absaetze: [
    'Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Verletzung von Leben, Körper oder Gesundheit, nach dem Produkthaftungsgesetz und soweit wir eine Garantie übernommen haben.',
    'Bei leichter Fahrlässigkeit haften wir nur, wenn wir eine wesentliche Vertragspflicht verletzen, also eine Pflicht, deren Erfüllung den Vertrag erst möglich macht und auf deren Einhaltung du vertrauen darfst. Die Haftung ist dann auf den vertragstypischen, vorhersehbaren Schaden begrenzt. Im Übrigen ist die Haftung bei leichter Fahrlässigkeit ausgeschlossen.',
  ] },
  { titel: '11. Änderungen', absaetze: [
    'Wollen wir diese Bedingungen oder die Preise für einen laufenden Vertrag ändern, fragen wir dich vorher nach deiner Zustimmung. Dein Schweigen gilt nicht als Zustimmung. Ohne deine Zustimmung gelten die bisherigen Bedingungen weiter, das Kündigungsrecht nach Ziffer 6 bleibt beiden Seiten.',
  ] },
  { titel: '12. Schlussbestimmungen', absaetze: [
    'Es gilt deutsches Recht. Bist du Verbraucher mit gewöhnlichem Aufenthalt in einem anderen Staat, bleiben die zwingenden Schutzvorschriften dieses Staates unberührt.',
    'Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.',
  ] },
];

// Wortlaut nach dem gesetzlichen Muster (Anlage 1 zu Art. 246a § 1 Abs. 2 Satz 2 EGBGB) — deshalb „Sie“.
export const WIDERRUF: Abschnitt[] = [
  { titel: 'Widerrufsrecht', absaetze: [
    'Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag des Vertragsabschlusses.',
    'Um Ihr Widerrufsrecht auszuüben, müssen Sie uns (' + ANBIETER + ') mittels einer eindeutigen Erklärung (z. B. ein mit der Post versandter Brief oder E-Mail) über Ihren Entschluss, diesen Vertrag zu widerrufen, informieren. Sie können dafür das beigefügte Muster-Widerrufsformular verwenden, das jedoch nicht vorgeschrieben ist.',
    'Sie können Ihr Widerrufsrecht auch online unter ' + URL + '/widerruf ausüben. Wenn Sie diese Online-Funktion nutzen, übermitteln wir Ihnen auf einem dauerhaften Datenträger (z. B. per E-Mail) unverzüglich eine Eingangsbestätigung mit Informationen zum Inhalt der Widerrufserklärung sowie dem Datum und der Uhrzeit ihres Eingangs.',
    'Zur Wahrung der Widerrufsfrist reicht es aus, dass Sie die Mitteilung über die Ausübung des Widerrufsrechts vor Ablauf der Widerrufsfrist absenden.',
  ] },
  { titel: 'Folgen des Widerrufs', absaetze: [
    'Wenn Sie diesen Vertrag widerrufen, haben wir Ihnen alle Zahlungen, die wir von Ihnen erhalten haben, unverzüglich und spätestens binnen vierzehn Tagen ab dem Tag zurückzuzahlen, an dem die Mitteilung über Ihren Widerruf dieses Vertrags bei uns eingegangen ist. Für diese Rückzahlung verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben, es sei denn, mit Ihnen wurde ausdrücklich etwas anderes vereinbart; in keinem Fall werden Ihnen wegen dieser Rückzahlung Entgelte berechnet.',
  ] },
  { titel: 'Muster-Widerrufsformular', absaetze: [
    '(Wenn Sie den Vertrag widerrufen wollen, dann füllen Sie bitte dieses Formular aus und senden Sie es zurück.)',
    'An ' + ANBIETER + ':',
    'Hiermit widerrufe(n) ich/wir (*) den von mir/uns (*) abgeschlossenen Vertrag über die Erbringung der folgenden Dienstleistung (*)',
    'Bestellt am (*)/erhalten am (*)',
    'Name des/der Verbraucher(s)',
    'Anschrift des/der Verbraucher(s)',
    'Unterschrift des/der Verbraucher(s) (nur bei Mitteilung auf Papier)',
    'Datum',
    '(*) Unzutreffendes streichen.',
  ] },
];

export const alsText = (abschnitte: Abschnitt[]): string =>
  abschnitte.map((a) => `${a.titel}\n${a.absaetze.join('\n\n')}`).join('\n\n');
