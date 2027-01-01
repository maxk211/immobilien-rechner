// Steuer-Export: baut Excel-Mappe und PDF aus steuerJahresDaten (dieselben Zahlen überall).
import { MARKE } from './pdfFarben.js';
import { steuerJahresDaten, zahlenFormatieren } from './steuerExport.js';
import { formatCurrency } from './format.js';

export function erstelleSteuerDateien(portfolio, jahr, { XLSX, jsPDF }) {
    const D = steuerJahresDaten(portfolio, jahr);
    const { kauf, arbitrage, kaufSummen: KS, arbSummen: AS } = D;
    const neg = (x) => (x ? -x : 0);
    const blatt = (aoa, breiten) => {
      const ws = zahlenFormatieren(XLSX.utils.aoa_to_sheet(aoa), XLSX);
      if (breiten) ws['!cols'] = breiten.map(wch => ({ wch }));
      return ws;
    };
    const wb = XLSX.utils.book_new();
    const alleHinweise = [
      ...D.allgemein.map(h => ['Allgemein', h]),
      ...kauf.flatMap(z => z.hinweise.map(h => [z.name, h])),
      ...arbitrage.flatMap(z => z.hinweise.map(h => [z.name, h])),
    ];

    // ── Übersicht ──
    const ue = [
      ['STEUERLICHE ÜBERSICHT ' + jahr],
      ['Erstellt am:', new Date().toLocaleDateString('de-DE')],
      ['Alle Beträge monatsgenau für die Monate im Bestand.'],
      [],
      ['Position', 'Betrag', 'Hinweis'],
    ];
    const gbr = kauf.filter(z => z.anteil !== 1);
    if (kauf.length) {
      if (gbr.length) ue.splice(3, 0, [`GbR/Gemeinschaft: nur dein Anteil enthalten (${gbr.map(z => `${z.name} ${(z.anteil * 100).toLocaleString('de-DE')} %`).join(', ')})`]);
      ue.push(
        ['── KAUFIMMOBILIEN ──'],
        [KS.warmmiete ? 'Mieteinnahmen (Kaltmiete bzw. inkl. Nebenkosten bei Pauschalmiete)' : 'Mieteinnahmen (Kaltmiete)', KS.miete, 'Summe aller Kaufimmobilien'],
        ['Umlagen (NK-Vorauszahlungen)', KS.umlagen, 'Einnahme — Hausgeld steht in den Werbungskosten'],
        ...(KS.stellplatz ? [['Stellplatzmieten', KS.stellplatz, 'heute eingetragene Miete × Monate im Bestand']] : []),
        ...(KS.rueckzahlungen || KS.kosten.nachforderung ? [['Rückzahlungen der Mieter (Nachforderungen)', KS.rueckzahlungen, 'tatsächlich eingegangen']] : []),
        ['  Schuldzinsen', neg(KS.kosten.schuldzinsen), ''],
        ['  Grundsteuer', neg(KS.kosten.grundsteuer), kauf.some(z => z.nichtErfasst.includes('grundsteuer')) ? `nicht erfasst bei: ${kauf.filter(z => z.nichtErfasst.includes('grundsteuer')).map(z => z.name).join(', ')}` : ''],
        ['  Versicherungen', neg(KS.kosten.versicherung), kauf.some(z => z.nichtErfasst.includes('versicherung')) ? `nicht erfasst bei: ${kauf.filter(z => z.nichtErfasst.includes('versicherung')).map(z => z.name).join(', ')}` : ''],
        ['  Verwaltung', neg(KS.kosten.verwaltung), ''],
        ['  Hausgeld / WEG', neg(KS.kosten.hausgeld), 'ohne Zuführung zur Erhaltungsrücklage, inkl. deren Verwendung'],
        ['  Strom', neg(KS.kosten.strom), 'nur selbst getragen'],
        ['  Internet', neg(KS.kosten.internet), 'nur selbst getragen'],
        ['  Heizung', neg(KS.kosten.heizung), 'nur selbst getragen'],
        ['  Rundfunk', neg(KS.kosten.rundfunk), 'nur selbst getragen'],
        ['  Weitere Kosten', neg(KS.kosten.weitere), 'eigene Positionen, Kontoführung'],
        ['  Fahrtkosten', neg(KS.kosten.fahrtkosten), 'Km-Pauschale'],
        ['  Erhaltungsaufwand', neg(KS.kosten.erhaltung), 'Reparaturen + Sonderumlagen (Jahr der Verwendung)'],
        ...(KS.kosten.nachforderung ? [['  Nachforderungen (z. B. Strom-Nachzahlung)', neg(KS.kosten.nachforderung), 'im Jahr an den Anbieter gezahlt']] : []),
        ['Werbungskosten gesamt', neg(KS.summeKosten), ''],
        ['Ergebnis Kaufimmobilien', KS.ergebnis, ''],
        [],
      );
    }
    if (arbitrage.length) {
      ue.push(
        ['── MIETIMMOBILIEN (ARBITRAGE) ──'],
        ['Einnahmen Untervermietung', AS.einnahmen, AS.rueckzahlungen ? `inkl. ${AS.rueckzahlungen.toLocaleString('de-DE', { minimumFractionDigits: 2 })} € Rückzahlungen der Mieter (Nachforderungen)` : ''],
        ['  Miete an Vermieter', neg(AS.kosten.miete), ''],
        ['  Strom', neg(AS.kosten.strom), ''],
        ['  Internet', neg(AS.kosten.internet), ''],
        ['  Rundfunkbeitrag', neg(AS.kosten.rundfunk), ''],
        ...(AS.kosten.nachforderung ? [['  Nachforderungen (z. B. Strom-Nachzahlung)', neg(AS.kosten.nachforderung), 'im Jahr an den Anbieter gezahlt']] : []),
        ['  Weitere Kosten', neg(AS.kosten.weitere), arbitrage.some(z => z.nichtErfasst.includes('weitere')) ? `nicht erfasst bei: ${arbitrage.filter(z => z.nichtErfasst.includes('weitere')).map(z => z.name).join(', ')}` : ''],
        ['Ausgaben gesamt', neg(AS.summeKosten), ''],
        ['Ergebnis Arbitrage', AS.ergebnis, ''],
        [],
      );
    }
    ue.push(['STEUERLICHES ERGEBNIS GESAMT', D.ergebnis, D.ergebnis < 0 ? 'Verlust' : 'Überschuss']);
    if (alleHinweise.length) ue.push([], [`${alleHinweise.length} Hinweis(e) — siehe Blatt „Hinweise“`]);
    XLSX.utils.book_append_sheet(wb, blatt(ue, [48, 16, 60]), 'Übersicht');

    // ── Kaufimmobilien ──
    if (kauf.length) {
      const ne = (z, f, wert) => (z.nichtErfasst.includes(f) ? 'nicht erfasst' : wert);
      const rows = [['Immobilie', 'Adresse', 'Zeitraum', 'Monate', 'Mietmodell', 'Mieteinnahmen', 'Umlagen', 'Stellplatz', 'Rückzahlungen Mieter', 'Einnahmen gesamt',
        'Schuldzinsen', 'Grundsteuer', 'Versicherung', 'Verwaltung', 'Hausgeld (abziehbar)', 'Strom', 'Internet', 'Heizung', 'Rundfunk', 'Weitere', 'Fahrtkosten', 'Erhaltungsaufwand', 'Nachforderungen',
        'Werbungskosten gesamt', 'Ergebnis', 'Laut Mieteingängen (Ist)', 'Hinweise']];
      kauf.forEach(z => rows.push([z.name, z.adresse, z.zeitraum, { v: z.monate, t: 'n', keinEuro: true },
        z.mietmodell === 'warmmiete' ? 'Pauschalmiete (inkl. NK)' : z.mietmodell === 'kaltmiete_nk' ? 'Kaltmiete + NK' : 'Kaltmiete',
        z.miete, z.umlagen, z.stellplatz, z.rueckzahlungen, z.einnahmen, z.kosten.schuldzinsen, ne(z, 'grundsteuer', z.kosten.grundsteuer), ne(z, 'versicherung', z.kosten.versicherung), z.kosten.verwaltung, z.kosten.hausgeld,
        z.kosten.strom, z.kosten.internet, z.kosten.heizung, z.kosten.rundfunk, z.kosten.weitere, z.kosten.fahrtkosten, z.kosten.erhaltung, z.kosten.nachforderung,
        z.summeKosten, z.ergebnis, z.ist ?? '', z.hinweise.join(' · ')]));
      rows.push(['Summe', '', '', '', '', KS.miete, KS.umlagen, KS.stellplatz, KS.rueckzahlungen, KS.einnahmen, KS.kosten.schuldzinsen, KS.kosten.grundsteuer, KS.kosten.versicherung, KS.kosten.verwaltung, KS.kosten.hausgeld,
        KS.kosten.strom, KS.kosten.internet, KS.kosten.heizung, KS.kosten.rundfunk, KS.kosten.weitere, KS.kosten.fahrtkosten, KS.kosten.erhaltung, KS.kosten.nachforderung, KS.summeKosten, KS.ergebnis, '', '']);
      // Monate als Zahl ohne €-Format
      const aoa = rows.map(r => r.map(c => (c && typeof c === 'object' ? c.v : c)));
      const ws = blatt(aoa, [22, 28, 16, 8, 20, ...Array(20).fill(14), 16, 60]);
      for (let r = 1; r < aoa.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 3 })]; if (c && c.t === 'n') c.z = '0'; }
      XLSX.utils.book_append_sheet(wb, ws, 'Kaufimmobilien');
    }

    // ── Mietimmobilien ──
    if (arbitrage.length) {
      const ne = (z, f, wert) => (z.nichtErfasst.includes(f) ? 'nicht erfasst' : wert);
      const rows = [['Immobilie', 'Adresse', 'Zeitraum', 'Monate', 'Untervermietung', 'Einnahmen', 'Miete an Vermieter', 'Strom', 'Internet', 'Rundfunk', 'Weitere Kosten', 'Nachforderungen', 'Ausgaben gesamt', 'Ergebnis', 'Laut Mieteingängen (Ist)', 'Hinweise']];
      arbitrage.forEach(z => rows.push([z.name, z.adresse, z.zeitraum, z.monate, z.untermieteText, z.einnahmen, z.kosten.miete, ne(z, 'strom', z.kosten.strom), ne(z, 'internet', z.kosten.internet), z.kosten.rundfunk, ne(z, 'weitere', z.kosten.weitere), z.kosten.nachforderung, z.summeKosten, z.ergebnis, z.ist ?? '', z.hinweise.join(' · ')]));
      rows.push(['Summe', '', '', '', '', AS.einnahmen, AS.kosten.miete, AS.kosten.strom, AS.kosten.internet, AS.kosten.rundfunk, AS.kosten.weitere, AS.kosten.nachforderung, AS.summeKosten, AS.ergebnis, '', '']);
      const ws = blatt(rows, [22, 28, 16, 8, 22, 14, 16, 12, 12, 12, 14, 14, 14, 14, 16, 70]);
      for (let r = 1; r < rows.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 3 })]; if (c && c.t === 'n') c.z = '0'; }
      XLSX.utils.book_append_sheet(wb, ws, 'Mietimmobilien');
    }

    // ── Investitionen ──
    const inv = portfolio.filter(i => i.immobilienTyp !== 'mietimmobilie').flatMap(immo => (immo.investitionen || [])
      .filter(x => new Date(x.datum).getFullYear() === jahr).map(x => ({ immobilie: immo.name || 'Unbenannt', ...x })));
    if (inv.length) {
      const lab = { erhaltung: 'Erhaltungsaufwand', herstellung: 'Herstellungskosten', anschaffung: 'Anschaffungsnebenkosten', modernisierung: 'Modernisierung', nicht_relevant: 'Nicht steuerlich relevant' };
      const beh = { erhaltung: 'Sofort absetzbar', herstellung: 'Nicht sofort absetzbar (Steuerberater)', anschaffung: 'Nicht sofort absetzbar (Steuerberater)', modernisierung: 'Nicht sofort absetzbar (Steuerberater)', nicht_relevant: 'Keine Steuerwirkung' };
      const rows = [['Immobilie', 'Datum', 'Beschreibung', 'Kategorie', 'Betrag', 'Steuerliche Behandlung'],
        ...inv.map(x => [x.immobilie, new Date(x.datum).toLocaleDateString('de-DE'), x.beschreibung || '', lab[x.kategorie] || x.kategorie || '', Number(x.betrag) || 0, beh[x.kategorie] || ''])];
      XLSX.utils.book_append_sheet(wb, blatt(rows, [22, 12, 30, 22, 14, 36]), 'Investitionen');
    }

    // ── Hinweise ──
    if (alleHinweise.length) XLSX.utils.book_append_sheet(wb, blatt([['Objekt', 'Hinweis'], ...alleHinweise], [24, 110]), 'Hinweise');

    // ==================== PDF (dieselben Zahlen) ====================
    const pdf = new jsPDF('p', 'mm', 'a4');
    const eu = (x) => formatCurrency(x || 0);
    pdf.setFontSize(20);
    pdf.text(`Steuerliche Übersicht ${jahr}`, 105, 20, { align: 'center' });
    pdf.setFontSize(10);
    pdf.text(`Erstellt am: ${new Date().toLocaleDateString('de-DE')} · monatsgenau für die Monate im Bestand`, 105, 28, { align: 'center' });
    pdf.setFontSize(14);
    pdf.text('Zusammenfassung', 14, 42);
    pdf.autoTable({
      startY: 46,
      head: [['Position', 'Betrag', 'Hinweis']],
      body: [
        ...(kauf.length ? [
          ['Einnahmen Kaufimmobilien', eu(KS.einnahmen), (KS.warmmiete ? 'Miete + Umlagen (Pauschalmiete inkl. NK)' : 'Kaltmiete + Umlagen') + (KS.stellplatz ? ' + Stellplatz' : '')],
          ['Werbungskosten Kaufimmobilien', eu(-KS.summeKosten), 'Zinsen, laufende Kosten, Fahrtkosten, Erhaltung'],
          ['Ergebnis Kaufimmobilien', eu(KS.ergebnis), ''],
        ] : []),
        ...(arbitrage.length ? [
          ['Einnahmen Untervermietung', eu(AS.einnahmen), ''],
          ['Ausgaben Arbitrage', eu(-AS.summeKosten), 'Miete an Vermieter + Nebenkosten'],
          ['Ergebnis Arbitrage', eu(AS.ergebnis), ''],
        ] : []),
        ['STEUERLICHES ERGEBNIS', eu(D.ergebnis), D.ergebnis < 0 ? 'Verlust' : 'Überschuss'],
      ],
      styles: { fontSize: 9 }, headStyles: { fillColor: MARKE }, columnStyles: { 1: { halign: 'right' } },
    });
    if (kauf.length) {
      pdf.addPage();
      pdf.setFontSize(14);
      pdf.text('Kaufimmobilien – Details', 14, 20);
      const sonst = (z) => z.summeKosten - z.kosten.schuldzinsen;
      pdf.autoTable({
        startY: 25,
        head: [['Immobilie', 'Zeitraum', 'Einnahmen', 'Schuldzinsen', 'Sonst. Kosten*', 'Ergebnis']],
        body: [
          ...kauf.map(z => [z.name + (z.mietmodell === 'warmmiete' ? ' (Pauschalmiete)' : '') + (z.anteil !== 1 ? ` (Anteil ${(z.anteil * 100).toLocaleString('de-DE')} %)` : ''), z.zeitraum, eu(z.einnahmen), eu(-z.kosten.schuldzinsen), eu(-sonst(z)), eu(z.ergebnis)]),
          ['Summe', '', eu(KS.einnahmen), eu(-KS.kosten.schuldzinsen), eu(-(KS.summeKosten - KS.kosten.schuldzinsen)), eu(KS.ergebnis)],
        ],
        styles: { fontSize: 8 }, headStyles: { fillColor: MARKE },
        columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
        didParseCell: (d) => { if (d.section === 'body' && d.row.index === kauf.length) d.cell.styles.fontStyle = 'bold'; },
      });
      pdf.setFontSize(7);
      pdf.text('* Grundsteuer, Versicherung, Verwaltung, Hausgeld, Strom, Internet, Heizung, Rundfunk, weitere Kosten, Fahrtkosten, Erhaltungsaufwand, Nachforderungen', 14, pdf.lastAutoTable.finalY + 5);
    }
    if (arbitrage.length) {
      let y = pdf.lastAutoTable ? pdf.lastAutoTable.finalY + 16 : 25;
      if (y > 240) { pdf.addPage(); y = 20; }
      pdf.setFontSize(14);
      pdf.text('Mietimmobilien (Arbitrage) – Details', 14, y);
      pdf.autoTable({
        startY: y + 5,
        head: [['Immobilie', 'Zeitraum', 'Einnahmen', 'Ausgaben', 'Ergebnis']],
        body: [
          ...arbitrage.map(z => [z.name, z.zeitraum, eu(z.einnahmen), eu(-z.summeKosten), eu(z.ergebnis)]),
          ['Summe', '', eu(AS.einnahmen), eu(-AS.summeKosten), eu(AS.ergebnis)],
        ],
        styles: { fontSize: 8 }, headStyles: { fillColor: MARKE },
        columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
        didParseCell: (d) => { if (d.section === 'body' && d.row.index === arbitrage.length) d.cell.styles.fontStyle = 'bold'; },
      });
    }
    if (alleHinweise.length) {
      let y = pdf.lastAutoTable ? pdf.lastAutoTable.finalY + 16 : 25;
      if (y > 240) { pdf.addPage(); y = 20; }
      pdf.setFontSize(12);
      pdf.text('Hinweise – bitte prüfen', 14, y);
      pdf.autoTable({ startY: y + 4, head: [['Objekt', 'Hinweis']], body: alleHinweise, styles: { fontSize: 7.5 }, headStyles: { fillColor: [217, 119, 6] }, columnStyles: { 0: { cellWidth: 35 } } });
    }
    pdf.setFontSize(8);
    pdf.setTextColor(128);
    const fy = pdf.lastAutoTable ? pdf.lastAutoTable.finalY + 12 : 280;
    if (fy > 285) pdf.addPage();
    pdf.text('Grundlage für die Steuererklärung — keine Steuerberatung. Bitte vom Steuerberater prüfen lassen.', 14, fy > 285 ? 20 : fy);

  return { wb, pdf, daten: D, hinweise: alleHinweise };
}
