/* clinicalReport — Report Clinico Ciclo Mestruale (PDF) 100% client-side.
   Generazione locale dai dati gia' presenti nel browser: nessun invio a
   server esterni, nessuna libreria esterna. Il PDF e' costruito da un
   writer minimale autonomo (testo + linee + rettangoli + immagini raster
   generate da <canvas>), quindi funziona del tutto offline.
   API pubbliche: prepareClinicalReportData(cycles, dailyLogs, options),
   generateGynecologicalReportPDF(reportData), renderBbtMucusChart(canvas, rows),
   clinicalReportHelpers. Nessuna modifica al motore di analisi.
*/
"use strict";

var clinicalReport = (function () {
  var H = null; // helpers del motore (assegnati in init)
  function init() {
    if (H) return H;
    var E = (typeof cycleAnalyticsEngine !== "undefined") ? cycleAnalyticsEngine : null;
    H = E ? E.helpers : null;
    return H;
  }
  function eng() { return (typeof cycleAnalyticsEngine !== "undefined") ? cycleAnalyticsEngine : null; }

  /* ---------------- costanti cliniche / editoriali ---------------- */
  var CATEGORY_IT = {
    pain: "Dolore", gi: "Gastrointestinale", mood: "Umore",
    sleep: "Sonno", skin: "Pelle", energy: "Energia"
  };
  var MUCUS_IT = {
    dry: "Asciutto / assente", sticky: "Appiccicoso", creamy: "Cremoso",
    eggwhite: "Chiara elastica (a chiara d'uovo)", watery: "Acquoso"
  };
  var FLOW_LABELS = ["Assente", "Leggero", "Medio", "Abbondante", "Molto abbondante"];
  var DISCLAIMER = "Documento generato automaticamente dai dati registrati dall'utente a supporto del colloquio medico. Non sostituisce il parere o la diagnosi dello specialista.";
  var NO_ANOMALY = "Nessuna anomalia significativa rilevata rispetto alla baseline personale nel periodo selezionato.";
  var NO_PATTERNS = "Nessun sintomo ricorrente abbastanza frequente da figurare in tabella (>= 50% dei cicli analizzati).";
  var NO_BBT = "Temperatura basale e/o muco cervicale non registrati nel periodo selezionato: sezione sintotermica non disponibile.";
  var EMPTY_FALLBACK = "Dati insufficienti per statistiche affidabili: registra almeno 2 cicli completi per ottenere sintesi e grafici.";
  var REL_DAYS = [-7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5];

  function r1(x) { return Math.round(x * 10) / 10; }
  function fmtIT(x, dec) {
    if (typeof x !== "number" || !isFinite(x)) return "—";
    var s = x.toFixed((typeof dec === "number") ? dec : 1);
    return s.replace(".", ",");
  }
  function fmtDateIT(iso) {
    if (!iso) return "—";
    var p = String(iso).split("-");
    return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(iso);
  }
  function monthWindow(months, todayISO) {
    var h = init(); if (!h) return null;
    var end = todayISO || new Date().toISOString().slice(0, 10);
    var start = h.addDaysISO(end, -Math.round(months * 30.44) + 1);
    return { start: start, end: end };
  }
  function inWindow(dateISO, w) { return dateISO >= w.start && dateISO <= w.end; }

  /* ---------------- 1) prepareClinicalReportData (PURO) ----------------
     Query cycleAnalyticsEngine.analyse + confirmOvulation sulle sole API
     esistenti; struttura KPI, tabelle, serie per i grafici e anomalie in
     italiano per un dato intervallo (3/6/12 mesi). */
  function prepareClinicalReportData(cycles, dailyLogs, options) {
    options = options || {};
    var h = init(), E = eng();
    if (!h || !E) throw new Error("Motore di analisi non disponibile.");
    var months = [3, 6, 12].indexOf(options.months) >= 0 ? options.months : 6;
    var today = options.today || new Date().toISOString().slice(0, 10);
    var win = monthWindow(months, today);
    var includeBbt = options.includeBbt !== false;
    var includeAnomalies = options.includeAnomalies !== false;
    var patientNotes = (typeof options.patientNotes === "string") ? options.patientNotes : "";

    var cyclesIn = (cycles || []).slice().sort(function (a, b) {
      return h.parseISODate(a.startDate) - h.parseISODate(b.startDate);
    }).filter(function (c) { return inWindow(c.startDate, win); });
    var logsIn = (dailyLogs || []).filter(function (l) { return inWindow(l.date, win); })
      .slice().sort(function (a, b) { return h.parseISODate(a.date) - h.parseISODate(b.date); });

    var a = E.analyse({ cycles: cyclesIn, logs: logsIn, today: today });
    var records = a.records; // gia' ordinati, con length e isExcludedOutlier
    var valid = records.filter(function (r) { return !r.isExcludedOutlier; });
    var excluded = records.filter(function (r) { return r.isExcludedOutlier; });

    // baseline su finestra mobile: ultimi 12 cicli validi (come il motore)
    var winLengths = valid.map(function (r) { return r.length; })
      .filter(function (x) { return typeof x === "number" && x > 0; }).slice(-12);
    var baseFull = E.weightedBaseline(winLengths);
    var base = { muC: r1(baseFull.muC), sigmaC: r1(baseFull.sigmaC), prior: !!baseFull.prior, used: baseFull.used };
    var cld = E.cycleLengthDifference(winLengths);
    var level = E.classifyVariability(cld);
    var levelIT = level === "low" ? "Variabilità Bassa (< 3 gg)"
      : level === "moderate" ? "Variabilità Moderata (3–7 gg)"
      : level === "high" ? "Variabilità Alta (> 7 gg)" : "Non calcolabile (dati insufficienti)";

    // durate ciclo
    var lens = valid.map(function (r) { return r.length; })
      .filter(function (x) { return typeof x === "number" && x > 0; });
    var minLen = lens.length ? Math.min.apply(null, lens) : null;
    var maxLen = lens.length ? Math.max.apply(null, lens) : null;
    var periodLens = valid.map(function (r) { return r.periodLength; })
      .filter(function (x) { return typeof x === "number" && x > 0; });
    var avgPeriod = periodLens.length ? r1(h.mean(periodLens)) : null;
    // distribuzione intensita' del flusso (dall'istogramma dei log di periodo)
    var flowCounts = [0, 0, 0, 0, 0];
    logsIn.forEach(function (l) {
      if (typeof l.flowIntensity === "number" && l.flowIntensity >= 0 && l.flowIntensity <= 4) flowCounts[l.flowIntensity]++;
    });
    var flowTotal = flowCounts.reduce(function (s, x) { return s + x; }, 0);
    var flowDistIT = flowTotal ? FLOW_LABELS.map(function (lab, i) {
      return lab + " " + Math.round(flowCounts[i] / flowTotal * 100) + "%";
    }).join(", ") : "non registrato";

    // fase luteale: confermata (sintotermica) o stimata (14 gg di default del motore)
    var luteals = [], lutealPerCycle = [];
    for (var i = 0; i + 1 < valid.length; i++) {
      // confirmOvulation searches the whole log history for the first
      // sustained shift; restrict it to this cycle so a confirmation
      // belonging to an earlier cycle cannot leak into later ones.
      var cycleLogs = logsIn.filter(function (l) {
        return l.date >= valid[i].startDate && l.date < valid[i + 1].startDate;
      });
      var conf = E.confirmOvulation(cycleLogs, valid[i].startDate);
      var ll = (conf && conf.ovulationDate >= valid[i].startDate && conf.ovulationDate < valid[i + 1].startDate)
        ? h.diffDaysISO(conf.ovulationDate, valid[i + 1].startDate) : null;
      lutealPerCycle.push(ll);
      if (ll !== null && ll > 0) luteals.push(ll);
    }
    var lutealConfirmed = luteals.length > 0;
    var lutealDays = lutealConfirmed ? r1(h.median(luteals)) : (typeof a.personalLutealLength === "number" ? a.personalLutealLength : 14);

    // storico cicli numerato (solo validi, in ordine cronologico)
    var byDate = {}; logsIn.forEach(function (l) { byDate[l.date] = l; });
    var rows = valid.map(function (r, idx) {
      var cldDif = (idx > 0 && typeof r.length === "number" && typeof valid[idx - 1].length === "number")
        ? Math.abs(r.length - valid[idx - 1].length) : null;
      var notes = [];
      if (typeof r.length === "number") {
        if (r.length < 21) notes.push("ciclo breve (< 21 gg)");
        else if (r.length > 35) notes.push("ciclo prolungato (> 35 gg)");
        else if (!base.prior && (r.length < base.muC - 2 * base.sigmaC || r.length > base.muC + 2 * base.sigmaC)) notes.push("fuori da μ ± 2σ personale");
      }
      if (typeof r.periodLength === "number" && r.periodLength > 8) notes.push("flusso prolungato (> 8 gg)");
      if (lutealPerCycle[idx] !== null && lutealPerCycle[idx] !== undefined && lutealPerCycle[idx] < 10) notes.push("fase luteale breve (< 10 gg)");
      return {
        n: idx + 1,
        startDate: r.startDate,
        cycleLength: (typeof r.length === "number") ? r.length : null,
        periodLength: (typeof r.periodLength === "number") ? r.periodLength : null,
        cldDiff: cldDif,
        note: notes.length ? notes.join("; ") : "—"
      };
    });
    var cycleSeries = rows.filter(function (r) { return r.cycleLength !== null; })
      .map(function (r) { return { label: fmtDateIT(r.startDate), length: r.cycleLength, cldDiff: r.cldDiff }; });

    // pattern sintomatici ricorrenti (>= 50% dei cicli analizzati)
    var denom = Math.max(1, Math.min(5, valid.length));
    var patternsIT = (a.patterns || []).filter(function (p) { return p.recurrencePct >= 50; }).map(function (p) {
      var cat = "Dolore";
      var found = null;
      logsIn.forEach(function (l) { (l.symptoms || []).forEach(function (s) { if (s.id === p.symptomId) found = s; }); });
      if (found && CATEGORY_IT[found.category]) cat = CATEGORY_IT[found.category];
      var rel = p.relDay;
      var when = rel === 0 ? "il giorno dell'inizio del flusso"
        : rel === -1 ? "-1 gg dal flusso"
        : (rel < 0 ? rel + " gg dal flusso" : "+" + rel + " gg dal flusso");
      return {
        name: p.symptomName, category: cat, windowText: when,
        frequencyPct: p.recurrencePct, avgIntensity: r1(p.avgIntensity)
      };
    });

    // andamento dolore allineato all'indietro (d -7..-1 e 1..5) sugli ultimi 5 cicli con prossimo inizio
    var relSums = {}, relCounts = {};
    REL_DAYS.forEach(function (d) { relSums[d] = 0; relCounts[d] = 0; });
    var alignedCycles = valid.filter(function (r, idx) { return idx + 1 < valid.length; }).slice(-5);
    alignedCycles.forEach(function (r) {
      var next = valid[valid.indexOf(r) + 1];
      if (!next) return;
      REL_DAYS.forEach(function (d) {
        var date = (d < 0) ? h.addDaysISO(next.startDate, d) : h.addDaysISO(r.startDate, d - 1);
        var log = byDate[date];
        if (!log || !log.symptoms) return;
        var pain = log.symptoms.filter(function (s) { return s.category === "pain"; });
        if (!pain.length) return;
        var mx = Math.max.apply(null, pain.map(function (s) { return s.intensity; }));
        relSums[d] += mx; relCounts[d]++;
      });
    });
    var painSeries = REL_DAYS.map(function (d) {
      return { relDay: d, avg: relCounts[d] ? r1(relSums[d] / relCounts[d]) : null, n: relCounts[d] };
    });
    var hasPainSeries = painSeries.some(function (p) { return p.avg !== null; });

    // burden: giorni ad alto carico fisico (>= 40) del motore
    var highBurdenDays = 0, burdenDaysScored = 0;
    logsIn.forEach(function (l) {
      if (!l.symptoms || !l.symptoms.length) return;
      burdenDaysScored++;
      if (E.dailyBurden(l) >= 40) highBurdenDays++;
    });
    var burdenMood = a.burdenMood;
    var cooccurrenceIT = (a.cooccurrence || []).slice(0, 3).map(function (c) {
      return c.aName + " associato a " + c.bName + " (Lift " + fmtIT(c.lift, 2) + ", supporto " + c.support +
        (c.lagDays ? ", ritardo " + c.lagDays + " gg" : ", stessa giornata") + ")";
    });
    var moodLine = burdenMood
      ? "Nei giorni ad alto carico fisico (indice ≥ 40) l'umore medio è " + fmtIT(burdenMood.highBurdenMoodAvg) +
        "/5 contro " + fmtIT(burdenMood.lowBurdenMoodAvg) + "/5 nei giorni leggeri (campioni: " + burdenMood.samples + ")."
      : "Dati insufficienti per il confronto carico fisico/umore.";
    var burdenLine = burdenDaysScored
      ? highBurdenDays + " giorni su " + burdenDaysScored + " con sintomi registrati hanno un carico fisico elevato (indice ≥ 40)."
      : "Nessun giorno con sintomi registrati nel periodo.";

    // anomalie (motore) + sospetti cicli saltati; ordinate per data
    var anomaliesIT = [];
    if (includeAnomalies) {
      (a.anomalies || []).forEach(function (n) {
        anomaliesIT.push({ date: n.date, text: n.message });
      });
      excluded.forEach(function (r) {
        anomaliesIT.push({
          date: r.startDate,
          text: "Possibile ciclo non registrato: intervallo di " + (r.length || "?") +
            " giorni prima del " + fmtDateIT(r.startDate) + ", escluso dalle medie."
        });
      });
      anomaliesIT = anomaliesIT.filter(function (n) { return n.date && inWindow(n.date, win); })
        .sort(function (x, y) { return h.parseISODate(x.date) - h.parseISODate(y.date); });
    }

    // sezione sintotermica opzionale (BBT + muco) — solo se richiesta e disponibile
    var bbtMucus = null;
    if (includeBbt) {
      var keys = Object.keys(byDate).sort();
      var started = false;
      var bbtRows = [];
      keys.forEach(function (d) {
        var l = byDate[d];
        var hasB = typeof l.basalBodyTemp === "number";
        var hasM = !!l.cervicalMucus;
        if (!started && (hasB || hasM)) started = true;
        if (started && (hasB || hasM)) {
          bbtRows.push({
            date: d,
            bbt: hasB ? l.basalBodyTemp : null,
            mucus: hasM ? (MUCUS_IT[l.cervicalMucus] || l.cervicalMucus) : null
          });
        }
      });
      var hasAnyBbt = bbtRows.some(function (r) { return r.bbt !== null; });
      var hasAnyMucus = bbtRows.some(function (r) { return r.mucus !== null; });
      bbtMucus = { rows: bbtRows, hasAnyBbt: hasAnyBbt, hasAnyMucus: hasAnyMucus };
    }

    var insufficient = valid.length < 2;
    return {
      generatedAt: today,
      periodStart: win.start, periodEnd: win.end, months: months,
      includeBbt: includeBbt, includeAnomalies: includeAnomalies,
      patientNotes: patientNotes,
      disclaimer: DISCLAIMER,
      summary: {
        validCycles: valid.length,
        excludedCount: excluded.length,
        insufficientData: insufficient,
        muC: base.muC, sigmaC: base.sigmaC, prior: base.prior,
        minLen: minLen, maxLen: maxLen,
        cld: (cld === null ? null : r1(cld)), levelIT: levelIT,
        avgPeriod: avgPeriod, flowDistribution: flowDistIT,
        lutealDays: lutealDays, lutealConfirmed: lutealConfirmed
      },
      cycleRows: rows,
      cycleSeries: cycleSeries,
      painSeries: painSeries, hasPainSeries: hasPainSeries,
      patterns: patternsIT,
      burdenLine: burdenLine, moodLine: moodLine, cooccurrence: cooccurrenceIT,
      anomalies: anomaliesIT,
      bbtMucus: bbtMucus,
      forecast: a.prediction ? {
        nextMedian: a.prediction.nextStartMedian,
        range50: fmtDateIT(a.prediction.earliest50) + " – " + fmtDateIT(a.prediction.latest50),
        range80: fmtDateIT(a.prediction.earliest80) + " – " + fmtDateIT(a.prediction.latest80)
      } : null
    };
  }

  /* ---------------- 2) grafici su <canvas> (snapshot PNG) ---------------- */
  function setupCanvas(w, hgt) {
    var c = document.createElement("canvas");
    c.width = w; c.height = hgt;
    var ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, hgt);
    return { c: c, ctx: ctx };
  }
  function axes(ctx, W, H, pad) {
    ctx.strokeStyle = "#9aa3ad"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, H - pad.bottom);
    ctx.lineTo(W - pad.right, H - pad.bottom); ctx.stroke();
  }
  function chartS(canvas) { return (canvas.width || 1480) / CW; }
  function renderCycleChart(canvas, data) {
    var ctx = canvas.getContext("2d");
    var W = canvas.width, Hh = canvas.height, S = chartS(canvas);
    var pad = { left: 62 * S, right: 18 * S, top: 58 * S, bottom: 66 * S };
    var pts = data.cycleSeries || [];
    if (!pts.length) return;
    var mu = data.summary.muC, sg = data.summary.sigmaC;
    var vals = pts.map(function (p) { return p.length; });
    var lo = Math.min.apply(null, vals.concat([mu - 2 * sg])) - 2;
    var hi = Math.max.apply(null, vals.concat([mu + 2 * sg])) + 2;
    if (!(hi > lo)) hi = lo + 4;
    function X(i) { return pad.left + (W - pad.left - pad.right) * (pts.length < 2 ? 0.5 : i / (pts.length - 1)); }
    function Y(v) { return pad.top + (Hh - pad.top - pad.bottom) * (1 - (v - lo) / (hi - lo)); }
    function tx(txt, x, y, font, color, align) {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || "left";
      ctx.fillText(txt, x, y);
    }
    // banda personale mu_C ± 2 sigma_C
    ctx.fillStyle = "#EEF2F7";
    ctx.fillRect(pad.left, Y(mu + 2 * sg), W - pad.left - pad.right, Y(mu - 2 * sg) - Y(mu + 2 * sg));
    ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 1.1 * S; ctx.setLineDash([5 * S, 4 * S]);
    [mu - 2 * sg, mu + 2 * sg].forEach(function (v) {
      ctx.beginPath(); ctx.moveTo(pad.left, Y(v)); ctx.lineTo(W - pad.right, Y(v)); ctx.stroke();
    });
    ctx.setLineDash([]); ctx.strokeStyle = "#64748B"; ctx.lineWidth = 1.3 * S;
    ctx.beginPath(); ctx.moveTo(pad.left, Y(mu)); ctx.lineTo(W - pad.right, Y(mu)); ctx.stroke();
    // griglia + tick asse Y
    var step = (hi - lo) > 26 ? 5 : 2;
    for (var tv = Math.ceil(lo / step) * step; tv <= hi; tv += step) {
      ctx.strokeStyle = "#E2E8F0"; ctx.lineWidth = 1 * S;
      ctx.beginPath(); ctx.moveTo(pad.left, Y(tv)); ctx.lineTo(W - pad.right, Y(tv)); ctx.stroke();
      tx(String(Math.round(tv)), pad.left - 8 * S, Y(tv) + 3.5 * S, "600 " + (10 * S) + "px Helvetica, sans-serif", "#64748B", "right");
    }
    // linea durate + marker + etichette
    ctx.strokeStyle = "#B81E92"; ctx.lineWidth = 2.4 * S; ctx.lineJoin = "round"; ctx.beginPath();
    pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(X(i), Y(p.length)); else ctx.lineTo(X(i), Y(p.length)); });
    ctx.stroke();
    pts.forEach(function (p, i) {
      ctx.beginPath(); ctx.arc(X(i), Y(p.length), 4.6 * S, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.strokeStyle = "#B81E92"; ctx.lineWidth = 2 * S; ctx.stroke();
      tx(String(p.length), X(i), Y(p.length) - 10 * S, "700 " + (11 * S) + "px Helvetica, sans-serif", "#1E293B", "center");
      if (i > 0 && p.cldDiff !== null && p.cldDiff !== undefined) {
        tx("Δ" + p.cldDiff, (X(i) + X(i - 1)) / 2, (Y(p.length) + Y(pts[i - 1].length)) / 2 - 9 * S,
          "700 " + (10 * S) + "px Helvetica, sans-serif", "#2563EB", "center");
      }
      var lab = (p.label && p.label.length > 5) ? p.label.slice(0, 5) : p.label;
      tx(lab, X(i), Hh - pad.bottom + 20 * S, (10 * S) + "px Helvetica, sans-serif", "#64748B", "center");
    });
    // titoli assi
    tx("Cicli (data di inizio)", pad.left + (W - pad.left - pad.right) / 2, Hh - 10 * S,
      "600 " + (11 * S) + "px Helvetica, sans-serif", "#475569", "center");
    ctx.save(); ctx.translate(18 * S, pad.top + (Hh - pad.top - pad.bottom) / 2); ctx.rotate(-Math.PI / 2);
    tx("Durata del ciclo (giorni)", 0, 0, "600 " + (11 * S) + "px Helvetica, sans-serif", "#475569", "center");
    ctx.restore();
    // legenda in alto a sinistra
    var ly = 20 * S;
    ctx.fillStyle = "#EEF2F7"; ctx.fillRect(pad.left, ly - 9 * S, 26 * S, 12 * S);
    ctx.strokeStyle = "#94A3B8"; ctx.setLineDash([5 * S, 4 * S]); ctx.lineWidth = 1.1 * S;
    ctx.strokeRect(pad.left, ly - 9 * S, 26 * S, 12 * S); ctx.setLineDash([]);
    tx("Banda personale μ ± 2σ", pad.left + 34 * S, ly + 1 * S, (11 * S) + "px Helvetica, sans-serif", "#334155", "left");
    ctx.strokeStyle = "#B81E92"; ctx.lineWidth = 2.4 * S;
    ctx.beginPath(); ctx.moveTo(pad.left, ly + 20 * S); ctx.lineTo(pad.left + 26 * S, ly + 20 * S); ctx.stroke();
    tx("Durata ciclo (giorni) · Δ = variazione CLD", pad.left + 34 * S, ly + 24 * S, (11 * S) + "px Helvetica, sans-serif", "#334155", "left");
    // assi
    ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 1.2 * S; ctx.beginPath();
    ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, Hh - pad.bottom);
    ctx.lineTo(W - pad.right, Hh - pad.bottom); ctx.stroke();
  }
  function renderPainChart(canvas, data) {
    var ctx = canvas.getContext("2d");
    var W = canvas.width, Hh = canvas.height, S = chartS(canvas);
    var pad = { left: 58 * S, right: 18 * S, top: 58 * S, bottom: 66 * S };
    var pts = data.painSeries || [];
    if (pts.length < 2) return;
    function X(i) { return pad.left + (W - pad.left - pad.right) * (i / (pts.length - 1)); }
    function Y(v) { return pad.top + (Hh - pad.top - pad.bottom) * (1 - v / 5); }
    function tx(txt, x, y, font, color, align) {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || "left";
      ctx.fillText(txt, x, y);
    }
    // griglia 0..5
    for (var g = 0; g <= 5; g++) {
      ctx.strokeStyle = "#E2E8F0"; ctx.lineWidth = 1 * S;
      ctx.beginPath(); ctx.moveTo(pad.left, Y(g)); ctx.lineTo(W - pad.right, Y(g)); ctx.stroke();
      tx(String(g), pad.left - 8 * S, Y(g) + 3.5 * S, "600 " + (10 * S) + "px Helvetica, sans-serif", "#64748B", "right");
    }
    // divisore pre / durante il flusso (giorno 0 assente di proposito)
    var midX = (X(6) + X(7)) / 2;
    ctx.strokeStyle = "#B81E92"; ctx.setLineDash([4 * S, 4 * S]); ctx.lineWidth = 1.2 * S;
    ctx.beginPath(); ctx.moveTo(midX, pad.top + 14 * S); ctx.lineTo(midX, Hh - pad.bottom); ctx.stroke();
    ctx.setLineDash([]);
    tx("PRIMA DEL FLUSSO", (pad.left + midX) / 2, pad.top + 10 * S, "700 " + (10 * S) + "px Helvetica, sans-serif", "#64748B", "center");
    tx("DURANTE IL FLUSSO", (midX + W - pad.right) / 2, pad.top + 10 * S, "700 " + (10 * S) + "px Helvetica, sans-serif", "#64748B", "center");
    // linea (si interrompe ai punti mancanti)
    ctx.strokeStyle = "#B81E92"; ctx.lineWidth = 2.4 * S; ctx.lineJoin = "round"; ctx.beginPath();
    var started = false;
    pts.forEach(function (p, i) {
      if (p.avg === null) { started = false; return; }
      if (!started) { ctx.moveTo(X(i), Y(p.avg)); started = true; } else ctx.lineTo(X(i), Y(p.avg));
    });
    ctx.stroke();
    pts.forEach(function (p, i) {
      tx(p.relDay > 0 ? "+" + p.relDay : String(p.relDay), X(i), Hh - pad.bottom + 20 * S,
        (10 * S) + "px Helvetica, sans-serif", "#64748B", "center");
      if (p.avg !== null) {
        ctx.beginPath(); ctx.arc(X(i), Y(p.avg), 4.6 * S, 0, Math.PI * 2);
        ctx.fillStyle = "#B81E92"; ctx.fill();
        tx(fmtIT(p.avg), X(i), Y(p.avg) - 10 * S, "700 " + (11 * S) + "px Helvetica, sans-serif", "#1E293B", "center");
      }
    });
    tx("Giorni relativi all'inizio del flusso (d_rel)", pad.left + (W - pad.left - pad.right) / 2, Hh - 10 * S,
      "600 " + (11 * S) + "px Helvetica, sans-serif", "#475569", "center");
    ctx.save(); ctx.translate(16 * S, pad.top + (Hh - pad.top - pad.bottom) / 2); ctx.rotate(-Math.PI / 2);
    tx("Intensità media del dolore (1–5)", 0, 0, "600 " + (11 * S) + "px Helvetica, sans-serif", "#475569", "center");
    ctx.restore();
    tx("Intensità media del dolore per giorno relativo (ultimi 5 cicli)", pad.left, 20 * S,
      "600 " + (11.5 * S) + "px Helvetica, sans-serif", "#1E293B", "left");
    ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 1.2 * S; ctx.beginPath();
    ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, Hh - pad.bottom);
    ctx.lineTo(W - pad.right, Hh - pad.bottom); ctx.stroke();
  }
  /* Chart BBT+muco (solo se l'opzione e' attiva e i dati esistono) */
  function renderBbtMucusChart(canvas, rows) {
    var ctx = canvas.getContext("2d");
    if (!rows || !rows.length) return;
    var W = canvas.width, Hh = canvas.height, S = chartS(canvas);
    var pad = { left: 62 * S, right: 18 * S, top: 52 * S, bottom: 62 * S };
    var temps = rows.filter(function (r) { return r.bbt !== null; });
    if (!temps.length) return;
    var lo = Math.min.apply(null, temps.map(function (r) { return r.bbt; })) - 0.3;
    var hi = Math.max.apply(null, temps.map(function (r) { return r.bbt; })) + 0.3;
    if (!(hi > lo)) hi = lo + 0.6;
    function X(i) { return pad.left + (W - pad.left - pad.right) * (rows.length < 2 ? 0.5 : i / (rows.length - 1)); }
    function Y(v) { return pad.top + (Hh - pad.top - pad.bottom) * (1 - (v - lo) / (hi - lo)); }
    function tx(txt, x, y, font, color, align) {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || "left";
      ctx.fillText(txt, x, y);
    }
    // griglia + tick °C
    for (var gi = 0; gi <= 4; gi++) {
      var tv = lo + (hi - lo) * gi / 4;
      ctx.strokeStyle = "#E2E8F0"; ctx.lineWidth = 1 * S;
      ctx.beginPath(); ctx.moveTo(pad.left, Y(tv)); ctx.lineTo(W - pad.right, Y(tv)); ctx.stroke();
      tx(tv.toFixed(1).replace(".", ","), pad.left - 8 * S, Y(tv) + 3.5 * S,
        "600 " + (10 * S) + "px Helvetica, sans-serif", "#64748B", "right");
    }
    ctx.strokeStyle = "#0E7C86"; ctx.lineWidth = 2.2 * S; ctx.lineJoin = "round"; ctx.beginPath();
    var started = false;
    rows.forEach(function (r, i) {
      if (r.bbt === null) { started = false; return; }
      if (!started) { ctx.moveTo(X(i), Y(r.bbt)); started = true; } else ctx.lineTo(X(i), Y(r.bbt));
    });
    ctx.stroke();
    var labelEvery = temps.length <= 34 ? 1 : Math.ceil(temps.length / 24);
    var seen = 0;
    rows.forEach(function (r, i) {
      if (r.bbt !== null) {
        ctx.beginPath(); ctx.arc(X(i), Y(r.bbt), 3.6 * S, 0, Math.PI * 2);
        ctx.fillStyle = "#0B6E99"; ctx.fill();
        if (seen % labelEvery === 0) {
          tx(r.bbt.toFixed(2).replace(".", ","), X(i), Y(r.bbt) - 8 * S,
            "600 " + (9.5 * S) + "px Helvetica, sans-serif", "#1E293B", "center");
        }
        seen++;
      }
      if (r.mucus) {
        ctx.beginPath(); ctx.arc(X(i), Hh - pad.bottom + 10 * S, 3.6 * S, 0, Math.PI * 2);
        ctx.fillStyle = "#B81E92"; ctx.fill();
      }
    });
    var xEvery = Math.max(1, Math.ceil(rows.length / 12));
    rows.forEach(function (r, i) {
      if (i % xEvery === 0) {
        tx(r.date.slice(8) + "/" + r.date.slice(5, 7), X(i), Hh - pad.bottom + 22 * S,
          (9.5 * S) + "px Helvetica, sans-serif", "#64748B", "center");
      }
    });
    ctx.save(); ctx.translate(16 * S, pad.top + (Hh - pad.top - pad.bottom) / 2); ctx.rotate(-Math.PI / 2);
    tx("Temperatura basale (°C)", 0, 0, "600 " + (11 * S) + "px Helvetica, sans-serif", "#475569", "center");
    ctx.restore();
    tx("Temperatura basale (°C) · ● = giorno con muco registrato", pad.left, 20 * S,
      "600 " + (11.5 * S) + "px Helvetica, sans-serif", "#1E293B", "left");
    ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 1.2 * S; ctx.beginPath();
    ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, Hh - pad.bottom);
    ctx.lineTo(W - pad.right, Hh - pad.bottom); ctx.stroke();
  }

  /* ---------------- 3) writer PDF minimo (solo use/immagini) ----------------
     Oggetti: catalogo, pagine, font Helvetica/Helvetica-Bold, contenuti e
     una XObject image per canvas. Testo codificato in WinAnsi (àèéìòù). */
  function pdfEscape(s) {
    // Codifica WinAnsi/CP1252 (latin-1): à è é ì ò ù ± ° µ · × restano
    // byte nativi. I glifi assenti da WinAnsi (σ Δ ≥ ≤ — …) vengono resi
    // con equivalenti stampabili; il canvas rasterizzato non e' toccato.
    var t = String(s)
      .replace(/μ/g, "µ").replace(/σ/g, "sigma")
      .replace(/Δ/g, "Delta").replace(/•/g, "·")
      .replace(/≥/g, ">=").replace(/≤/g, "<=")
      .replace(/[–—]/g, "-").replace(/…/g, "...")
      .replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"')
      .replace(/−/g, "-");
    return t.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  }
  function buildPdf(pages, meta) {
    // Header corrente (pagine 2+) e footer con numerazione: qui, a documento
    // completo, cosi' il totale "Pagina X di Y" e' esatto su ogni pagina.
    var totalPages = pages.length;
    pages.forEach(function (pg, idx) {
      if (idx > 0 && meta) {
        opTxt(pg, MX, PAGE_H - 34, "F3", 8.5, C_SLATE[0], C_SLATE[1], C_SLATE[2],
          "Report Clinico Ciclo Mestruale");
        opTxt(pg, MX + CW - textWidth(meta.periodText, 8.5, "F3"), PAGE_H - 34, "F3", 8.5,
          C_SLATE[0], C_SLATE[1], C_SLATE[2], meta.periodText);
        opLine(pg, MX, PAGE_H - 42, MX + CW, PAGE_H - 42, C_BOX, 0.4);
      }
      opLine(pg, MX, 48, MX + CW, 48, C_BOX, 0.4);
      opTxt(pg, MX, 36, "F3", 8.5, C_SLATE[0], C_SLATE[1], C_SLATE[2],
        "Documento ad uso informativo per colloquio medico");
      var rp = (meta ? meta.generatedText : "") + "  ·  Pagina " + (idx + 1) + " di " + totalPages;
      opTxt(pg, MX + CW - textWidth(rp, 8.5, "F3"), 36, "F3", 8.5,
        C_SLATE[0], C_SLATE[1], C_SLATE[2], rp);
    });
    var objects = []; // corpi oggetto (stringhe o Uint8Array), num = indice+1
    function addObj(body) { objects.push(body); return objects.length; }
    var imageNums = {};
    // 1) immagini XObject (deduplicate per nome)
    pages.forEach(function (pg) {
      (pg.images || []).forEach(function (im) {
        if (imageNums[im.name]) return;
        var head = "<< /Type /XObject /Subtype /Image /Width " + im.w + " /Height " + im.h +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length " + im.rgb.length + " >>\nstream\n";
        var tail = "\nendstream";
        var bytes = new Uint8Array(head.length + im.rgb.length + tail.length);
        for (var i = 0; i < head.length; i++) bytes[i] = head.charCodeAt(i);
        bytes.set(im.rgb, head.length);
        for (var j = 0; j < tail.length; j++) bytes[head.length + im.rgb.length + j] = tail.charCodeAt(j);
        imageNums[im.name] = addObj(bytes);
      });
    });
    // 2) font (numeri assegnati PRIMA di costruire le Resources):
    // F1 Times-Roman, F2 Times-Bold (titoli serif), F3 Helvetica, F4 Helvetica-Bold (corpo sans).
    var fontSerif = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>");
    var fontSerifBold = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>");
    var fontSans = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    var fontSansBold = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    // 3) contenuti + risorse
    var contentNums = pages.map(function (pg) {
      var s = ""; pg.ops.forEach(function (op) { s += op + "\n"; });
      var res = "<< /Font << /F1 " + fontSerif + " 0 R /F2 " + fontSerifBold + " 0 R /F3 " + fontSans + " 0 R /F4 " + fontSansBold + " 0 R >>";
      var names = (pg.images || []).map(function (im) { return im.name; });
      if (names.length) {
        res += " /XObject <<";
        names.forEach(function (n) { res += " /" + n + " " + imageNums[n] + " 0 R"; });
        res += " >>";
      }
      res += " >>";
      pg._res = res;
      return addObj("<< /Length " + s.length + " >>\nstream\n" + s + "endstream");
    });
    // 4) nodo Pages (placeholder col Parent corretto dopo), poi le pagine
    var pagesObjNum = addObj("<< /Type /Pages /Kids [] /Count " + pages.length + " >>");
    var pageNums = pages.map(function (pg, i) {
      return addObj("<< /Type /Page /Parent " + pagesObjNum + " 0 R /MediaBox [0 0 " + pg.w + " " + pg.h +
        "] /Contents " + contentNums[i] + " 0 R /Resources " + pg._res + " >>");
    });
    objects[pagesObjNum - 1] = "<< /Type /Pages /Kids [" +
      pageNums.map(function (n) { return n + " 0 R"; }).join(" ") + "] /Count " + pages.length + " >>";
    var catalogNum = addObj("<< /Type /Catalog /Pages " + pagesObjNum + " 0 R >>");
    return serializePdf(objects, catalogNum);
  }
  function serializePdf(objects, catalogRootNum) {
    var out = "%PDF-1.4\n";
    var offsets = [];
    objects.forEach(function (body, i) {
      offsets[i] = out.length;
      out += (i + 1) + " 0 obj\n";
      if (typeof body === "string") { out += body + "\nendobj\n"; }
      else {
        // binario: espandi in stringa latin1 (i byte >=128 diventano charcode)
        var s = "";
        for (var j = 0; j < body.length; j++) s += String.fromCharCode(body[j]);
        out += s + "\nendobj\n";
      }
    });
    var xrefPos = out.length;
    out += "xref\n0 " + (objects.length + 1) + "\n";
    out += "0000000000 65535 f \n";
    offsets.forEach(function (off) {
      var p = String(off); while (p.length < 10) p = "0" + p;
      out += p + " 00000 n \n";
    });
    out += "trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalogRootNum + " 0 R >>\n";
    out += "startxref\n" + xrefPos + "\n%%EOF";
    var bytes = new Uint8Array(out.length);
    for (var i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }

  /* ---------------- 3b) layout A4: motore tipografico ----------------
     A4 210x297 mm; margini L/R 18 mm, T/B 22 mm (contenuto 174 mm).
     Flusso continuo: ogni altezza e' misurata dai contenuti (wrapLines)
     e il cursore avanza dinamicamente; ensureSpace e' l'unico punto di
     salto pagina (niente y hardcoded fuori dalle costanti di pagina).
     buildPdf aggiunge header corrente (pagine 2+) e footer a tutte. */
  var PAGE_W = 595.28, PAGE_H = 841.89;
  var MX = 51.02;                      // 18 mm in pt
  var MY_TOP = 62.36, MY_BOT = 62.36;  // 22 mm in pt
  var CW = PAGE_W - 2 * MX;            // 493.24 pt = 174 mm
  var TOP_Y = PAGE_H - MY_TOP;         // prima baseline utile
  var LIFT = 0.82;                     // baseline = top - padTop - size*LIFT
  var C_INK = [0.118, 0.161, 0.235];        // #1E293B
  var C_SLATE = [0.392, 0.455, 0.545];      // #64748B
  var C_FAINT = [0.290, 0.349, 0.439];      // #4A596F (disclaimer)
  var C_NAVY = [0.059, 0.078, 0.165];       // #0F172A
  var C_HEADSEP = [0.200, 0.255, 0.337];    // #334155
  var C_LINE = [0.886, 0.941, 0.941];       // #E2E8F0
  var C_TINT = [0.973, 0.980, 0.988];       // #F8FAFC
  var C_BOX = [0.796, 0.831, 0.882];        // #CBD5E1
  var C_AMBER = [0.612, 0.322, 0.125];      // #9C5220 (nota prior)
  var CHART_W = 1480, CHART_H = 620;        // canvas 3x: 174mm utili a ~216 DPI
  var HELV_W = { " ": 278, ".": 278, ",": 278, ":": 278, ";": 278, "'": 180, "-": 333,
    "(": 333, ")": 333, "/": 278, "%": 889, "i": 222, "l": 222, "j": 222, "f": 278,
    "t": 278, "r": 333, "I": 278, "à": 556, "è": 556, "é": 556, "ì": 556, "ò": 556,
    "ù": 556, "°": 400, "±": 556, "µ": 556, "·": 278, "€": 556 };
  var TIMES_W = { " ": 250, ".": 250, ",": 250, ":": 250, ";": 250, "'": 180, "-": 333,
    "(": 333, ")": 333, "/": 278, "%": 889, "i": 278, "l": 278, "j": 278, "f": 333,
    "t": 278, "r": 333, "I": 333, "à": 444, "è": 444, "é": 444, "ì": 444, "ò": 444,
    "ù": 444, "°": 400, "±": 500, "µ": 500, "·": 250 };
  function n2(v) { return Math.round(v * 100) / 100; }
  function newPage() { return { w: PAGE_W, h: PAGE_H, ops: [], images: [], y: TOP_Y }; }
  function opTxt(pg, x, y, font, size, r, g, b, text) {
    pg.ops.push("BT /" + font + " " + size + " Tf " + r + " " + g + " " + b + " rg " +
      n2(x) + " " + n2(y) + " Td (" + pdfEscape(text) + ") Tj ET");
  }
  function opFillRect(pg, x, y, w, h, c) {
    pg.ops.push(c[0] + " " + c[1] + " " + c[2] + " rg " + n2(x) + " " + n2(y) + " " + n2(w) + " " + n2(h) + " re f");
  }
  function opStrokeRect(pg, x, y, w, h, wd, c) {
    pg.ops.push(wd + " w " + c[0] + " " + c[1] + " " + c[2] + " RG " + n2(x) + " " + n2(y) + " " + n2(w) + " " + n2(h) + " re S");
  }
  function opRect(pg, x, y, w, h, r, g, b, fill) {
    if (fill) opFillRect(pg, x, y, w, h, [r, g, b]); else opStrokeRect(pg, x, y, w, h, 1, [r, g, b]);
  }
  function opLine(pg, x1, y1, x2, y2, c, wd) {
    pg.ops.push(wd + " w " + c[0] + " " + c[1] + " " + c[2] + " RG " + n2(x1) + " " + n2(y1) +
      " m " + n2(x2) + " " + n2(y2) + " l S");
  }
  function textWidth(str, size, font) {
    var table = (font === "F1" || font === "F2") ? TIMES_W : HELV_W;
    var bold = (font === "F2" || font === "F4" || font === true);
    var k = bold ? 1.03 : 1;
    var w = 0, s = String(str);
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      var cw = table.hasOwnProperty(ch) ? table[ch] : (ch >= "0" && ch <= "9" ? 556 : 540);
      w += cw * size / 1000 * k;
    }
    return w;
  }
  function wrapLines(text, size, font, maxW) {
    var out = [];
    String(text).split("\n").forEach(function (seg) {
      var words = seg.split(/\s+/).filter(function (x) { return x.length > 0; });
      if (!words.length) { out.push(""); return; }
      var cur = "";
      words.forEach(function (word) {
        while (textWidth(word, size, font) > maxW) {
          var cut = 1;
          while (cut < word.length && textWidth(word.slice(0, cut + 1), size, font) <= maxW) cut++;
          if (cur) { out.push(cur); cur = ""; }
          out.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        if (!word) return;
        var trial = cur ? cur + " " + word : word;
        if (textWidth(trial, size, font) <= maxW || !cur) cur = trial;
        else { out.push(cur); cur = word; }
      });
      if (cur) out.push(cur);
    });
    return out;
  }
  function ensureSpace(pages, pg, need) {
    if (pg.y - need < MY_BOT) { var np = newPage(); pages.push(np); return np; }
    return pg;
  }
  function para(pages, pg, text, o) {
    o = o || {};
    var size = o.size || 10, lh = o.lh || size * 1.35;
    var font = o.font || "F3", col = o.color || C_INK, indent = o.indent || 0;
    if (o.spaceBefore) { pg = ensureSpace(pages, pg, o.spaceBefore + lh * 2); pg.y -= o.spaceBefore; }
    var lines = wrapLines(text, size, font, CW - indent);
    for (var i = 0; i < lines.length; i++) {
      pg = ensureSpace(pages, pg, lh + 1);
      pg.y -= lh;
      opTxt(pg, MX + indent, pg.y, font, size, col[0], col[1], col[2], lines[i]);
    }
    if (o.spaceAfter) pg.y -= o.spaceAfter;
    return pg;
  }
  var HEADING_H = 34; // baseline 12pt + regola 0.75pt + respiro
  function heading(pages, pg, title) {
    pg = ensureSpace(pages, pg, HEADING_H + 14);
    pg.y -= 14;
    opTxt(pg, MX, pg.y, "F2", 12, C_INK[0], C_INK[1], C_INK[2], title);
    pg.y -= 5;
    opLine(pg, MX, pg.y, MX + CW, pg.y, C_NAVY, 0.75);
    pg.y -= 11;
    return pg;
  }
  function subhead(pages, pg, text) {
    return para(pages, pg, text, { font: "F4", size: 10.5, lh: 13.5, color: C_HEADSEP, spaceBefore: 8, spaceAfter: 3 });
  }
  /* Tabella booktabs: zero bordi verticali, regola superiore 1.2pt navy,
     separatore intestazione 0.6pt, divisori riga 0.2pt #E2E8F0 su tinta
     alternata #F8FAFC, regola inferiore 1.2pt. L'intestazione si ripete
     a ogni salto pagina; le righe non vengono mai tagliate. */
  function booktabsTable(pages, pg, spec) {
    var heads = spec.headers, rows = spec.rows, colL = spec.colLeft, align = spec.align || [];
    var fs = spec.fontSize || 9.5, hs = spec.headerSize || fs;
    var padT = 3.5, padB = 3.5, padX = 5;
    var lhB = fs * 1.25, lhH = hs * 1.25;
    function rightEdge(ci) { return (ci + 1 < colL.length ? colL[ci + 1] : MX + CW) - padX; }
    function cellLines(vals, size, font) {
      return vals.map(function (v, ci) {
        return wrapLines(String(v), size, font, rightEdge(ci) - colL[ci]);
      });
    }
    function rowH(lines, lh, size) {
      var m = 1;
      lines.forEach(function (l) { if (l.length > m) m = l.length; });
      return padT + padB + (m - 1) * lh + size * 1.15;
    }
    function drawCells(top, lines, size, font, lh, col) {
      lines.forEach(function (cl, ci) {
        cl.forEach(function (ln, li) {
          var x = (align[ci] === "r") ? rightEdge(ci) - textWidth(ln, size, font) : colL[ci] + padX;
          opTxt(pg, x, top - padT - size * LIFT - li * lh, font, size, col[0], col[1], col[2], ln);
        });
      });
    }
    var headLines = cellLines(heads, hs, "F4");
    var headH = rowH(headLines, lhH, hs);
    function drawHead() {
      opLine(pg, MX, pg.y, MX + CW, pg.y, C_NAVY, 1.2);
      drawCells(pg.y, headLines, hs, "F4", lhH, C_INK);
      pg.y -= headH;
      opLine(pg, MX, pg.y, MX + CW, pg.y, C_HEADSEP, 0.6);
    }
    pg = ensureSpace(pages, pg, headH + 16);
    drawHead();
    for (var i = 0; i < rows.length; i++) {
      var lines = cellLines(rows[i], fs, "F3");
      var rh = rowH(lines, lhB, fs);
      if (pg.y - rh < MY_BOT) { pg = newPage(); pages.push(pg); drawHead(); }
      if (i % 2 === 1) opFillRect(pg, MX, pg.y - rh, CW, rh, C_TINT);
      drawCells(pg.y, lines, fs, "F3", lhB, C_INK);
      pg.y -= rh;
      opLine(pg, MX, pg.y, MX + CW, pg.y, C_LINE, 0.2);
    }
    opLine(pg, MX, pg.y, MX + CW, pg.y, C_NAVY, 1.2);
    pg.y -= 10;
    return pg;
  }
  /* Figura atomica: immagine + didascalia non si separano mai (wrap={false}). */
  function figure(pages, pg, img, name, caption) {
    var iw = CW, ih = CW * img.h / img.w;
    var capLines = caption ? wrapLines(caption, 9, "F3", CW - 24) : [];
    var capH = capLines.length ? 6 + capLines.length * 12 : 0;
    pg = ensureSpace(pages, pg, ih + capH + 8);
    pg.images.push({ name: name, w: img.w, h: img.h, rgb: img.rgb });
    pg.ops.push("q " + n2(iw) + " 0 0 " + n2(ih) + " " + n2(MX) + " " + n2(pg.y - ih) + " cm /" + name + " Do Q");
    pg.y -= ih;
    capLines.forEach(function (ln) {
      pg.y -= 12;
      opTxt(pg, MX + (CW - textWidth(ln, 9, "F3")) / 2, pg.y, "F3", 9,
        C_SLATE[0], C_SLATE[1], C_SLATE[2], ln);
    });
    pg.y -= capH ? 8 : 10;
    return pg;
  }

  function canvasToPngBytes(canvas) {
    // fallback headless (niente toDataURL): lettura pixel via getImageData
    var ctx = canvas.getContext("2d");
    var W = canvas.width, Hh = canvas.height;
    var img = ctx.getImageData(0, 0, W, Hh);
    var rgb = new Uint8Array(W * Hh * 3);
    for (var i = 0, o = 0; i < img.data.length; i += 4, o += 3) {
      rgb[o] = img.data[i]; rgb[o + 1] = img.data[i + 1]; rgb[o + 2] = img.data[i + 2];
    }
    return { w: W, h: Hh, rgb: rgb };
  }

  /* ---------------- 3c) LaTeX source export ----------------
     String-builder puro: produce un documento compilabile (article 11pt
     a4paper, booktabs/geometry/tabularx/pgfplots) con le stesse metriche
     e tabelle del PDF. Nessuna libreria, nessun peso a runtime. */
  function texEscape(s) {
    return String(s)
      .replace(/\\/g, "\\textbackslash{}")
      .replace(/([&%$#_{}])/g, "\\$1")
      .replace(/~/g, "\\textasciitilde{}")
      .replace(/μ/g, "\\textmu{}")
      .replace(/σ/g, "$\\sigma$")
      .replace(/Δ/g, "$\\Delta$")
      .replace(/≥/g, "$\\geq$")
      .replace(/≤/g, "$\\leq$")
      .replace(/±/g, "$\\pm$")
      .replace(/×/g, "$\\times$")
      .replace(/°/g, "$^{\\circ}$")
      .replace(/—/g, "---").replace(/–/g, "--");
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
    g("Indice di variabilità CLD & " + (s.cld === null ? "Non calcolabile" : texNum(s.cld) + " gg") +
      " --- " + texEscape(s.levelIT) + " \\\\");
    g("Durata media del flusso & " + (s.avgPeriod === null ? "Non registrata" : texNum(s.avgPeriod) + " giorni") + " \\\\");
    g("Fase luteale (" + (s.lutealConfirmed ? "confermata sintotermicamente" : "stimata") + ") & " + texNum(s.lutealDays, 0) + " giorni \\\\");
    g("Distribuzione intensità del flusso & " + texEscape(s.flowDistribution) + " \\\\");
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
        " · intervallo 50\\%: " + texEscape(data.forecast.range50) +
        " · intervallo 80\\%: " + texEscape(data.forecast.range80) + ".");
    }
    g("");
    g("\\section{Storico Cicli e Variabilità (CLD)}");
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
      g("N° Ciclo & Data Inizio & Durata Ciclo (gg) & Durata Flusso (gg) & Variazione CLD (gg) & Stato / Note \\\\");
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
      g("  xlabel={$d_{\\mathrm{rel}}$ (giorni)},ylabel={Intensità media (1--5)},ymin=0,ymax=5,grid=major]");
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
      g("Sintomo & Categoria & Finestra tipica & Frequenza (\\% cicli) & Intensità media (1--5) \\\\");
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
  function downloadLaTeXSource(reportData) {
    var gen = (typeof latexGenerator !== "undefined" && latexGenerator && typeof latexGenerator.generateLaTeXSource === "function")
      ? latexGenerator.generateLaTeXSource : generateLaTeXSource;
    var tex = gen(reportData);
    var blob = new Blob([tex], { type: "text/x-tex;charset=utf-8" });
    var name = "Report_Ciclo_" + reportData.generatedAt + ".tex";
    var fs = (typeof fileShare !== "undefined") ? fileShare : null;
    if (fs && typeof fs.downloadBlob === "function") return fs.downloadBlob(blob, name);
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return Promise.resolve("downloaded");
  }

  /* ---------------- 4) documento PDF (flusso tipografico) ----------------
     Nessuna y hardcoded: ogni blocco misura i suoi contenuti (wrapLines),
     le tabelle non si tagliano mai (header ripetuto a ogni pagina) e le
     figure sono atomiche con la didascalia. Header/footer correnti sono
     aggiunti da buildPdf a documento completo (Pagina X di Y esatto). */
  function generateGynecologicalReportPDF(data, imagesReady) {
    var s = data.summary;
    var pages = [];
    var pg = newPage(); pages.push(pg);

    /* --- intestazione documento (pagina 1) --- */
    opTxt(pg, MX, pg.y, "F2", 19, C_INK[0], C_INK[1], C_INK[2], "Report Clinico Ciclo Mestruale");
    pg.y -= 22;
    opLine(pg, MX, pg.y, MX + CW, pg.y, C_NAVY, 1.2);
    pg.y -= 19;
    pg = para(pages, pg, "Data di generazione: " + fmtDateIT(data.generatedAt), { font: "F3", size: 10, lh: 13.5, color: C_SLATE });
    pg = para(pages, pg, "Periodo analizzato: " + fmtDateIT(data.periodStart) + " \u2013 " +
      fmtDateIT(data.periodEnd) + " (" + data.months + " mesi)", { font: "F3", size: 10, lh: 13.5, color: C_SLATE, spaceAfter: 10 });
    // banner disclaimer (altezza misurata dalle righe avvolte)
    var dLines = wrapLines(data.disclaimer, 9, "F3", CW - 20);
    var bh = dLines.length * 12.2 + 16;
    pg = ensureSpace(pages, pg, bh);
    opFillRect(pg, MX, pg.y - bh, CW, bh, C_TINT);
    opStrokeRect(pg, MX, pg.y - bh, CW, bh, 0.6, C_BOX);
    var yy = pg.y - 8;
    dLines.forEach(function (ln) {
      opTxt(pg, MX + 10, yy - 9 * LIFT, "F3", 9, C_FAINT[0], C_FAINT[1], C_FAINT[2], ln);
      yy -= 12.2;
    });
    pg.y -= bh + 14;

    /* --- Sezione 1: sintesi --- */
    pg = heading(pages, pg, "1. Sintesi Parametri del Ciclo");
    // riquadro KPI a 2 colonne (bordo #CBD5E1, fondo #F8FAFC): etichette
    // avvolte e valori avvolti misurati, nessuna posizione fissa.
    var labX = MX + 12, valX = MX + 12 + 168;
    var labW = 152, valW = CW - 180 - 12;
    var exclNote = s.excludedCount > 0 ? " (" + s.excludedCount + " escluso/i: possibile ciclo non registrato)" : "";
    var kvRows = [
      ["Cicli analizzati", String(s.validCycles || 0) + exclNote],
      ["Durata media ciclo (\u00B5_C) \u00B1 deviazione (\u03C3_C)",
       fmtIT(s.muC) + " giorni (\u00B1 " + fmtIT(s.sigmaC) + " gg)" +
       (s.minLen !== null && s.maxLen !== null ? " - Min-Max " + s.minLen + "-" + s.maxLen + " gg" : "")],
      ["Indice di variabilit\\u00E0 CLD", (s.cld === null ? "Non calcolabile" : fmtIT(s.cld) + " gg") + " - " + s.levelIT],
      ["Durata media del flusso", s.avgPeriod === null ? "Non registrata" : fmtIT(s.avgPeriod) + " giorni"],
      ["Fase luteale (" + (s.lutealConfirmed ? "confermata sintotermicamente" : "stimata") + ")", fmtIT(s.lutealDays, 0) + " giorni"],
      ["Distribuzione intensit\\u00E0 del flusso", s.flowDistribution]
    ];
    var kv = kvRows.map(function (r) {
      var lab = wrapLines(r[0], 9.5, "F4", labW), val = wrapLines(r[1], 10, "F3", valW);
      var h = 7 + Math.max(lab.length * 13, val.length * 13.5) + 7;
      return { lab: lab, val: val, h: h };
    });
    var boxH = 12;
    kv.forEach(function (r) { boxH += r.h; });
    if (s.prior) boxH += 26;
    if (pg.y - boxH < MY_BOT) { pg = newPage(); pages.push(pg); }
    opFillRect(pg, MX, pg.y - boxH, CW, boxH, C_TINT);
    opStrokeRect(pg, MX, pg.y - boxH, CW, boxH, 0.5, C_BOX);
    var ry = pg.y - 12;
    kv.forEach(function (r) {
      r.lab.forEach(function (ln, li) { opTxt(pg, labX, ry - 7 - 9.5 * LIFT - li * 13, "F4", 9.5, C_INK[0], C_INK[1], C_INK[2], ln); });
      r.val.forEach(function (ln, li) { opTxt(pg, valX, ry - 7 - 10 * LIFT - li * 13.5, "F3", 10, C_INK[0], C_INK[1], C_INK[2], ln); });
      ry -= r.h;
    });
    if (s.prior) {
      var priorText = "Pochi cicli registrati: \u00B5 e \u03C3 sono valori prudenziali (prior 28 \u00B1 2,5 gg), non statistiche personali.";
      wrapLines(priorText, 9, "F3", CW - 24).forEach(function (ln, li) {
        opTxt(pg, labX, ry - 6 - 9 * LIFT - li * 12.2, "F3", 9, C_AMBER[0], C_AMBER[1], C_AMBER[2], ln);
      });
    }
    pg.y -= boxH + 12;
    if (s.insufficientData) {
      pg = para(pages, pg, EMPTY_FALLBACK, { font: "F3", size: 10, lh: 13.5, color: C_AMBER, spaceBefore: 2, spaceAfter: 6 });
    }
    if (data.forecast) {
      pg = para(pages, pg, "Prossimo ciclo (stima del motore): mediana " + fmtDateIT(data.forecast.nextMedian) +
        " \u00B7 intervallo 50%: " + data.forecast.range50 + " \u00B7 intervallo 80%: " + data.forecast.range80 + ".",
        { size: 10, lh: 13.5, spaceBefore: 2, spaceAfter: 6 });
    }

    /* --- Sezione 2: storico cicli + grafico --- */
    pg = heading(pages, pg, "2. Storico Cicli e Variabilit\u00E0 (CLD)");
    if (imagesReady && imagesReady.cycleChart) {
      pg = figure(pages, pg, imagesReady.cycleChart, "Im1",
        "Figura 1 \u2014 Durata dei cicli con banda personale \u03BC \u00B1 2\u03C3 e variazioni CLD tra cicli consecutivi.");
    }
    var cycleRows = data.cycleRows.map(function (r) {
      return [String(r.n), fmtDateIT(r.startDate),
        r.cycleLength === null ? "\u2014" : String(r.cycleLength),
        r.periodLength === null ? "\u2014" : String(r.periodLength),
        r.cldDiff === null ? "\u2014" : String(r.cldDiff),
        r.note];
    });
    if (!cycleRows.length) {
      pg = para(pages, pg, "Nessun ciclo valido registrato nel periodo selezionato.", { size: 10, lh: 13.5, spaceAfter: 6 });
    } else {
      pg = booktabsTable(pages, pg, {
        headers: ["N\u00B0 Ciclo", "Data Inizio", "Durata Ciclo (gg)", "Durata Flusso (gg)", "Variazione CLD (gg)", "Stato / Note"],
        rows: cycleRows,
        colLeft: [MX, MX + 58, MX + 142, MX + 236, MX + 326, MX + 416],
        align: ["l", "l", "r", "r", "r", "l"]
      });
    }

    /* --- Sezione 3: dolori premestruali e sintomi --- */
    pg = heading(pages, pg, "3. Andamento Dolori Premestruali e Sintomi");
    if (data.hasPainSeries && imagesReady && imagesReady.painChart) {
      pg = figure(pages, pg, imagesReady.painChart, "Im2",
        "Figura 2 \u2014 Profilo del dolore allineato all'indietro (d_rel = -7..-1 prima del flusso; +1..+5 durante il flusso), ultimi 5 cicli.");
    } else {
      pg = para(pages, pg, "Dolore premestruale/mestruale non registrato in modo sufficiente nel periodo: grafico non disponibile.", { size: 10, lh: 13.5, spaceAfter: 6 });
    }
    pg = subhead(pages, pg, "Sintomi ricorrenti (\u2265 50% dei cicli analizzati):");
    if (data.patterns.length) {
      pg = booktabsTable(pages, pg, {
        headers: ["Sintomo", "Categoria", "Finestra tipica", "Frequenza (% cicli)", "Intensit\u00E0 media (1\u20135)"],
        rows: data.patterns.map(function (p) {
          return [p.name, p.category, p.windowText, String(p.frequencyPct) + "%", fmtIT(p.avgIntensity)];
        }),
        colLeft: [MX, MX + 150, MX + 240, MX + 356, MX + 422],
        align: ["l", "l", "l", "r", "r"]
      });
    } else {
      pg = para(pages, pg, NO_PATTERNS, { size: 10, lh: 13.5, spaceAfter: 6 });
    }
    pg = subhead(pages, pg, "Carico sintomatico (Symptom Burden Score):");
    pg = para(pages, pg, "\u2022 " + data.burdenLine, { size: 10, lh: 13.5, indent: 12 });
    pg = para(pages, pg, "\u2022 " + data.moodLine, { size: 10, lh: 13.5, indent: 12 });
    if (data.cooccurrence.length) {
      data.cooccurrence.forEach(function (c) {
        pg = para(pages, pg, "\u2022 Co-occorrenza (Lift \u2265 1,5): " + c + ".", { size: 10, lh: 13.5, indent: 12 });
      });
    } else {
      pg = para(pages, pg, "\u2022 Nessuna co-occorrenza statisticamente significativa (Lift \u2265 1,5) nel periodo.", { size: 10, lh: 13.5, indent: 12 });
    }
    pg.y -= 8;

    /* --- Sezione sintotermica (opzionale) --- */
    if (data.includeBbt) {
      pg = heading(pages, pg, "Temperatura basale e muco cervicale");
      var bm = data.bbtMucus;
      if (bm && bm.rows.length && (bm.hasAnyBbt || bm.hasAnyMucus)) {
        var cc = setupCanvas(CHART_W, CHART_H);
        renderBbtMucusChart(cc.c, bm.rows);
        var imb = canvasToPngBytes(cc.c);
        pg = figure(pages, pg, imb, "Im3",
          "Figura 3 \u2014 Temperatura basale giornaliera (\\u00B0C); i punti viola sull'asse segnalano i giorni con muco cervicale registrato.");
      } else {
        pg = para(pages, pg, NO_BBT, { size: 10, lh: 13.5, spaceAfter: 6 });
      }
    }

    /* --- Sezione 4: anomalie + note --- */
    if (data.includeAnomalies) {
      pg = heading(pages, pg, "4. Anomalie Rilevate e Note Cliniche");
      if (data.anomalies.length) {
        pg = booktabsTable(pages, pg, {
          headers: ["Data", "Segnalazione"],
          rows: data.anomalies.map(function (n) { return [fmtDateIT(n.date), n.text]; }),
          colLeft: [MX, MX + 96],
          align: ["l", "l"],
          fontSize: 9.5
        });
      } else {
        pg = para(pages, pg, NO_ANOMALY, { size: 10, lh: 13.5, spaceAfter: 6 });
      }
    }
    // riquadro note per il ginecologo (altezza misurata dalle righe)
    pg = heading(pages, pg, "Note e domande per il ginecologo");
    var notesLines = (data.patientNotes || "").trim()
      ? wrapLines(data.patientNotes, 10, "F3", CW - 20) : [];
    var needH = Math.max(72, notesLines.length * 13.5 + 20);
    if (pg.y - needH < MY_BOT) { pg = newPage(); pages.push(pg); }
    opFillRect(pg, MX, pg.y - needH, CW, needH, C_TINT);
    opStrokeRect(pg, MX, pg.y - needH, CW, needH, 0.5, C_BOX);
    var ny = pg.y - 10;
    if (notesLines.length) {
      notesLines.forEach(function (ln) {
        opTxt(pg, MX + 10, ny - 10 * LIFT, "F3", 10, C_INK[0], C_INK[1], C_INK[2], ln);
        ny -= 13.5;
      });
    } else {
      for (var ly = 0; ly < 4; ly++) {
        opLine(pg, MX + 10, ny - 10 - ly * 13.5, MX + CW - 10, ny - 10 - ly * 13.5, C_LINE, 0.2);
      }
    }
    pg.y -= needH + 12;
    pg = para(pages, pg, "Report generato in locale dall'app (nessun dato inviato a server). Le soglie cliniche richiamate (21\u201335 gg, flusso > 8 gg, luteale < 10 gg) sono confronti descrittivi con la storia personale, non diagnosi.",
      { font: "F3", size: 9, lh: 12.2, color: C_FAINT, spaceBefore: 4 });

    var meta = {
      periodText: "Periodo: " + fmtDateIT(data.periodStart) + " \u2013 " + fmtDateIT(data.periodEnd),
      generatedText: "Generato il " + fmtDateIT(data.generatedAt)
    };
    return buildPdf(pages, meta);
  }

  /* ---------------- esportazione per le pagine ---------------- */
  function downloadReport(reportData, imagesReady) {
    var bytes = generateGynecologicalReportPDF(reportData, imagesReady);
    var blob = new Blob([bytes], { type: "application/pdf" });
    var name = "Report_Ciclo_" + reportData.generatedAt + ".pdf";
    var fs = (typeof fileShare !== "undefined") ? fileShare : null;
    if (fs && typeof fs.saveOrSharePdf === "function") {
      return fs.saveOrSharePdf(blob, name, { title: "Report Clinico Ciclo Mestruale" });
    }
    var url = URL.createObjectURL(blob);
    var done = function () { setTimeout(function () { URL.revokeObjectURL(url); }, 4000); };
    function fallback() {
      var a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      done();
    }
    try {
      var file = new File([blob], name, { type: "application/pdf" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ files: [file], title: "Report Clinico Ciclo Mestruale" })
          .then(done).catch(function () { fallback(); });
      }
    } catch (e) { /* File/canShare non supportati: download classico */ }
    fallback();
    return Promise.resolve();
  }

  return {
    prepareClinicalReportData: prepareClinicalReportData,
    generateGynecologicalReportPDF: generateGynecologicalReportPDF,
    generateLaTeXSource: generateLaTeXSource,
    downloadLaTeXSource: downloadLaTeXSource,
    renderCycleChart: renderCycleChart,
    renderPainChart: renderPainChart,
    renderBbtMucusChart: renderBbtMucusChart,
    setupCanvas: setupCanvas,
    canvasToPngBytes: canvasToPngBytes,
    downloadReport: downloadReport,
    helpers: {
      fmtIT: fmtIT, fmtDateIT: fmtDateIT, monthWindow: monthWindow,
      wrapLines: function (t, s, b, w) { return wrapLines(t, s, b ? "F4" : "F3", w); }
    }
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = clinicalReport;
  var _ce = (typeof cycleAnalyticsEngine !== "undefined") ? cycleAnalyticsEngine : null;
  if (!_ce) { try { module.exports = module.exports; } catch (e) { /* noop */ } }
}
