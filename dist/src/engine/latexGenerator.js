"use strict";
/******************************************************************************
 * src/engine/latexGenerator — generatore LaTeX PURO (dato -> stringa).
 *
 * Zero dipendenze da browser/DOM/rete: prende l'oggetto reportData gi\u00e0
 * preparato da clinicalReport.prepareClinicalReportData e restituisce il
 * sorgente .tex completo (article 11pt a4paper, booktabs, tabularx,
 * geometry 18/22mm, pgfplots). Il download del file resta responsabilit\u00e0
 * dello strato platform (fileShare.downloadBlob).
 *
 * Stessa logica e stesse stringhe gi\u00e0 verificate nel modulo report:
 * qui vive come funzione pura autonoma, riusabile anche in Node/test.
 ******************************************************************************/
var latexGenerator = (function () {
  var EMPTY_FALLBACK = "Dati insufficienti per statistiche affidabili: registra almeno 2 cicli completi per ottenere sintesi e grafici.";
  var NO_ANOMALY = "Nessuna anomalia significativa rilevata rispetto alla baseline personale nel periodo selezionato.";
  var NO_PATTERNS = "Nessun sintomo ricorrente abbastanza frequente da figurare in tabella (>= 50% dei cicli analizzati).";
  var NO_BBT = "Temperatura basale e/o muco cervicale non registrati nel periodo selezionato: sezione sintotermica non disponibile.";

  function fmtDateIT(iso) {
    if (!iso) return "\u2014";
    var p = String(iso).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(iso);
  }
  function texEscape(s) {
    return String(s)
      .replace(/\\/g, "\\textbackslash{}")
      .replace(/([&%$#_{}])/g, "\\$1")
      .replace(/~/g, "\\textasciitilde{}")
      .replace(/\^/g, "\\textasciicircum{}")
      .replace(/\u03bc/g, "\\textmu{}")
      .replace(/\u03c3/g, "$\\sigma$")
      .replace(/\u0394/g, "$\\Delta$")
      .replace(/\u2265/g, "$\\geq$")
      .replace(/\u2264/g, "$\\leq$")
      .replace(/\u00b1/g, "$\\pm$")
      .replace(/\u00d7/g, "$\\times$")
      .replace(/\u00b0/g, "$^{\\circ}$")
      .replace(/\u2014/g, "---").replace(/\u2013/g, "--");
  }
  function texNum(x, dec) {
    if (typeof x !== "number" || !isFinite(x)) return "--";
    return x.toFixed((typeof dec === "number") ? dec : 1).replace(".", ",");
  }

  function generateLaTeXSource(data) {
    var s = data.summary;
    var L = [];
    var g = function (t) { L.push(t); };
    g("\\documentclass[11pt,a4paper]{article}");
    g("\\usepackage[utf8]{inputenc}");
    g("\\usepackage[T1]{fontenc}");
    g("\\usepackage{lmodern}");
    g("\\usepackage{booktabs}");
    g("\\usepackage{tabularx}");
    g("\\usepackage[margin=18mm,top=22mm,bottom=22mm]{geometry}");
    g("\\usepackage{pgfplots}");
    g("\\usepackage{siunitx}");
    g("\\pgfplotsset{compat=1.18}");
    g("\\title{Report Clinico Ciclo Mestruale}");
    g("\\author{}");
    g("\\date{}");
    g("\\begin{document}");
    g("\\maketitle");
    g("");
    g("\\noindent Generato il " + fmtDateIT(data.generatedAt) + "\\quad|\\quad Periodo analizzato: " +
      fmtDateIT(data.periodStart) + " -- " + fmtDateIT(data.periodEnd) + " (" + data.months + " mesi).");
    g("");
    g("\\vspace{0.5em}");
    g("\\noindent\\textit{" + texEscape(data.disclaimer) + "}");
    g("");
    g("\\section{Sintesi Parametri del Ciclo}");
    var exclNote = s.excludedCount > 0 ? " (" + s.excludedCount + " escluso/i: possibile ciclo non registrato)" : "";
    g("\\begin{tabularx}{\\textwidth}{@{}lX@{}}");
    g("\\toprule");
    g("Cicli analizzati & " + (s.validCycles || 0) + texEscape(exclNote) + " \\\\");
    g("Durata media ciclo ($\\mu_C \\pm \\sigma_C$) & " + texNum(s.muC) + " giorni (" + texNum(s.sigmaC) + " gg)" +
      (s.minLen !== null && s.maxLen !== null ? " --- Min--Max " + s.minLen + "--" + s.maxLen + " gg" : "") + " \\\\");
    g("Indice di variabilit\u00e0 CLD & " + (s.cld === null ? "Non calcolabile" : texNum(s.cld) + " gg") +
      " --- " + texEscape(s.levelIT) + " \\\\");
    g("Durata media del flusso & " + (s.avgPeriod === null ? "Non registrata" : texNum(s.avgPeriod) + " giorni") + " \\\\");
    g("Fase luteale (" + (s.lutealConfirmed ? "confermata sintotermicamente" : "stimata") + ") & " + texNum(s.lutealDays, 0) + " giorni \\\\");
    g("Distribuzione intensit\u00e0 del flusso & " + texEscape(s.flowDistribution) + " \\\\");
    g("\\bottomrule");
    g("\\end{tabularx}");
    if (s.prior) {
      g("");
      g("\\noindent\\textit{Pochi cicli registrati: $\\mu$ e $\\sigma$ sono valori prudenziali (prior 28 $\\pm$ 2,5 gg), non statistiche personali.}");
    }
    if (s.insufficientData) {
      g("");
      g("\\noindent\\textit{" + texEscape(EMPTY_FALLBACK) + "}");
    }
    if (data.forecast) {
      g("");
      g("\\noindent Prossimo ciclo (stima del motore): mediana " + fmtDateIT(data.forecast.nextMedian) +
        " \u00b7 intervallo 50\\%: " + texEscape(data.forecast.range50) +
        " \u00b7 intervallo 80\\%: " + texEscape(data.forecast.range80) + ".");
    }
    g("");
    g("\\section{Storico Cicli e Variabilit\u00e0 (CLD)}");
    if (data.cycleSeries && data.cycleSeries.length) {
      g("\\begin{tikzpicture}");
      g("\\begin{axis}[width=\\textwidth,height=6.2cm,title={Durata del ciclo e variazione CLD},");
      g("  xlabel={Ciclo},ylabel={Durata (giorni)},grid=major,legend pos=north west]");
      var n = data.cycleSeries.length;
      var coords = data.cycleSeries.map(function (p, i) { return "(" + i + "," + p.length + ")"; }).join(" ");
      g("\\addplot[thick,mark=*] coordinates { " + coords + " };");
      g("\\addlegendentry{Durata ciclo}");
      var muLine = data.cycleSeries.map(function (p, i) { return "(" + i + "," + s.muC + ")"; }).join(" ");
      g("\\addplot[dashed,thick] coordinates { " + muLine + " };");
      g("\\addlegendentry{$\\mu_C$}");
      var band = data.cycleSeries.map(function (p, i) { return "(" + i + "," + texNum(s.muC + 2 * s.sigmaC) + ")"; }).join(" ") + " " +
        data.cycleSeries.slice().reverse().map(function (p, i) { return "(" + (n - 1 - i) + "," + texNum(s.muC - 2 * s.sigmaC) + ")"; }).join(" ");
      g("\\addplot[fill=blue!10,draw=none] coordinates { " + band + " } \\closedcycle;");
      g("\\addlegendentry{Banda $\\mu_C \\pm 2\\sigma_C$}");
      g("\\end{axis}");
      g("\\end{tikzpicture}");
      g("");
    }
    if (data.cycleRows.length) {
      g("\\begin{tabularx}{\\textwidth}{@{}c l r r r X@{}}");
      g("\\toprule");
      g("N\u00b0 Ciclo & Data Inizio & Durata Ciclo (gg) & Durata Flusso (gg) & Variazione CLD (gg) & Stato / Note \\\\");
      g("\\midrule");
      data.cycleRows.forEach(function (r) {
        g(r.n + " & " + fmtDateIT(r.startDate) + " & " +
          (r.cycleLength === null ? "--" : r.cycleLength) + " & " +
          (r.periodLength === null ? "--" : r.periodLength) + " & " +
          (r.cldDiff === null ? "--" : r.cldDiff) + " & " + texEscape(r.note) + " \\\\");
      });
      g("\\bottomrule");
      g("\\end{tabularx}");
      g("");
    } else {
      g("\\noindent Nessun ciclo valido registrato nel periodo selezionato.");
    }
    g("\\section{Andamento Dolori Premestruali e Sintomi}");
    if (data.hasPainSeries && data.painSeries && data.painSeries.length) {
      g("\\begin{tikzpicture}");
      g("\\begin{axis}[width=\\textwidth,height=6.2cm,title={Profilo del dolore allineato all'indietro},");
      g("  xlabel={$d_{\\mathrm{rel}}$ (giorni)},ylabel={Intensit\u00e0 media (1--5)},ymin=0,ymax=5,grid=major]");
      var pcoords = data.painSeries.filter(function (p) { return p.avg !== null; })
        .map(function (p) { return "(" + p.relDay + "," + texNum(p.avg) + ")"; }).join(" ");
      if (pcoords) { g("\\addplot[thick,mark=*] coordinates { " + pcoords + " };"); }
      g("\\end{axis}");
      g("\\end{tikzpicture}");
      g("");
    } else {
      g("\\noindent Dolore premestruale/mestruale non registrato in modo sufficiente nel periodo: grafico non disponibile.");
    }
    if (data.patterns.length) {
      g("\\begin{tabularx}{\\textwidth}{@{}X l X r r@{}}");
      g("\\toprule");
      g("Sintomo & Categoria & Finestra tipica & Frequenza (\\% cicli) & Intensit\u00e0 media (1--5) \\\\");
      g("\\midrule");
      data.patterns.forEach(function (p) {
        g(texEscape(p.name) + " & " + texEscape(p.category) + " & " + texEscape(p.windowText) + " & " +
          p.frequencyPct + "\\% & " + texNum(p.avgIntensity) + " \\\\");
      });
      g("\\bottomrule");
      g("\\end{tabularx}");
      g("");
    } else {
      g("\\noindent " + texEscape(NO_PATTERNS));
    }
    g("\\noindent Carico sintomatico (Symptom Burden Score): " + texEscape(data.burdenLine) + "\\\\");
    g("\\noindent " + texEscape(data.moodLine) + "\\\\");
    if (data.cooccurrence.length) {
      data.cooccurrence.forEach(function (c) { g("\\noindent Co-occorrenza (Lift $\\geq$ 1,5): " + texEscape(c) + ".\\\\"); });
    } else {
      g("\\noindent Nessuna co-occorrenza statisticamente significativa (Lift $\\geq$ 1,5) nel periodo.\\\\");
    }
    if (data.includeBbt) {
      g("\\section{Temperatura basale e muco cervicale}");
      var bm = data.bbtMucus;
      if (bm && bm.rows.length && (bm.hasAnyBbt || bm.hasAnyMucus)) {
        g("\\begin{tikzpicture}");
        g("\\begin{axis}[width=\\textwidth,height=6cm,title={Temperatura basale},");
        g("  xlabel={Giorno},ylabel={Temperatura ($^{\\circ}$C)},grid=major]");
        var bcoords = bm.rows.filter(function (r) { return r.bbt !== null; })
          .map(function (r, i) { return "(" + i + "," + texNum(r.bbt, 2) + ")"; }).join(" ");
        if (bcoords) { g("\\addplot[thick,mark=*] coordinates { " + bcoords + " };"); }
        g("\\end{axis}");
        g("\\end{tikzpicture}");
      } else {
        g("\\noindent " + texEscape(NO_BBT));
      }
      g("");
    }
    if (data.includeAnomalies) {
      g("\\section{Anomalie Rilevate e Note Cliniche}");
      if (data.anomalies.length) {
        g("\\begin{tabularx}{\\textwidth}{@{}l X@{}}");
        g("\\toprule");
        g("Data & Segnalazione \\\\");
        g("\\midrule");
        data.anomalies.forEach(function (an) {
          g(fmtDateIT(an.date) + " & " + texEscape(an.text) + " \\\\");
        });
        g("\\bottomrule");
        g("\\end{tabularx}");
      } else {
        g("\\noindent " + texEscape(NO_ANOMALY));
      }
      g("");
    }
    g("\\section*{Note e domande per il ginecologo}");
    var notes = (data.patientNotes || "").trim();
    g("\\noindent " + (notes ? texEscape(notes) : "\\textit{(nessuna nota inserita)}"));
    g("");
    g("\\vspace{1em}");
    g("\\noindent\\small Report generato in locale dall'app (nessun dato inviato a server). Le soglie cliniche richiamate (21--35 gg, flusso $>$ 8 gg, luteale $<$ 10 gg) sono confronti descrittivi con la storia personale, non diagnosi.");
    g("");
    g("\\end{document}");
    return L.join("\n") + "\n";
  }

  return {
    generateLaTeXSource: generateLaTeXSource,
    texEscape: texEscape,
    texNum: texNum,
    fmtDateIT: fmtDateIT
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = latexGenerator;
}
if (typeof window !== "undefined") window.latexGenerator = latexGenerator;
