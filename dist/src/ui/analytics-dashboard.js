/* ---------- ANALYTICS ENGINE (local-first, client-side only) ---------- */
var SYMPTOM_META = {
  "Cramps": { id: "cramps", category: "pain" },
  "Mal di testa": { id: "headache", category: "pain" },
  "Mal di schiena": { id: "backache", category: "pain" },
  "Gonfiore": { id: "bloating", category: "gi" },
  "Acne": { id: "acne", category: "skin" },
  "Stanchezza": { id: "fatigue", category: "energy" },
  "Nausea": { id: "nausea", category: "gi" },
  "Sensibilita seno": { id: "breast_tenderness", category: "pain" }
};
var FLOW_MAP = { "Assente": 0, "Flusso leggero": 1, "Flusso medio": 2, "Flusso abbondante": 3 };
var MUCUS_MAP = { "Assente": "dry", "Scarsa": "sticky", "Cremosa": "creamy", "Acquosa": "watery", "Chiara elastica": "eggwhite" };
function analyticsInput() {
  var periods = sortedPeriods();
  var cycles = periods.map(function (p, i) {
    var rec = {
      id: "p" + i + "-" + p.start,
      startDate: p.start,
      endDate: p.end
    };
    if (cycleAnalyticsEngine.isISODate(p.start) && cycleAnalyticsEngine.isISODate(p.end)) {
      rec.periodLength = diffDays(p.start, p.end) + 1;
    }
    if (i + 1 < periods.length && cycleAnalyticsEngine.isISODate(p.start)
        && cycleAnalyticsEngine.isISODate(periods[i + 1].start)) {
      rec.length = diffDays(p.start, periods[i + 1].start);
    }
    return rec;
  });
  var logs = Object.keys(state.logs).map(function (date) {
    var l = state.logs[date] || {};
    var out = {
      date: date,
      symptoms: (l.symptoms || []).map(function (name) {
        var meta = SYMPTOM_META[name] || { id: name.toLowerCase().replace(/\s+/g, "_"), category: "pain" };
        var intensity = 3;
        if (l.symptomIntensities && typeof l.symptomIntensities === "object") {
          var v = Number(l.symptomIntensities[name]);
          if (isFinite(v)) intensity = Math.min(5, Math.max(1, Math.round(v)));
        }
        return { id: meta.id, name: name, category: meta.category, intensity: intensity };
      })
    };
    if (typeof l.bbt === "number") out.basalBodyTemp = l.bbt;
    if (l.discharge && MUCUS_MAP[l.discharge]) out.cervicalMucus = MUCUS_MAP[l.discharge];
    if (l.periodFlow && FLOW_MAP[l.periodFlow] !== undefined) out.flowIntensity = FLOW_MAP[l.periodFlow];
    if (typeof l.mood === "number") out.mood = l.mood;
    if (l.notes) out.notes = l.notes;
    return out;
  });
  return {
    cycles: cycles,
    logs: logs,
    today: todayISO(),
    cycleLength: state.profile && state.profile.cycleLen
  };
}
function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}
function renderAnalyticsDashboard() {
  var host = $("#insightsDashboard");
  if (!host || typeof cycleAnalyticsEngine === "undefined") return;
  var input = analyticsInput();
  if (!input.cycles.length && !input.logs.length) {
    host.innerHTML = '<section class="card analytics-card"><h3>Motore di analisi del ciclo</h3>'
      + '<p class="muted">Nessun dato registrato: aggiungi i cicli dal diario e i sintomi dal Log.</p>'
      + '<p class="muted">Servono almeno 2 inizi registrati per calcolare media, regolarità e previsioni personalizzate.</p></section>';
    return;
  }
  if (!input.cycles.length) {
    host.innerHTML = '<section class="card analytics-card"><h3>Motore di analisi del ciclo</h3>'
      + '<p class="muted">Hai registrato dei log, ma nessun inizio di ciclo.</p>'
      + '<p class="muted">Servono almeno 2 inizi registrati per calcolare media, regolarità e previsioni personalizzate.</p></section>';
    return;
  }
  var a = cycleAnalyticsEngine.analyse(input);
  var html = "";
  // 1) Regularity badge + prediction interval
  var cldTxt = a.variability.cld === null ? "da completare" : a.variability.cld.toFixed(1) + " giorni";
  var lvlTxt = a.variability.level === "low" ? "Bassa variabilità"
    : a.variability.level === "moderate" ? "Variabilità moderata"
    : a.variability.level === "high" ? "Alta variabilità" : "Da completare";
  html += '<section class="card analytics-card"><h3>Motore di analisi del ciclo</h3>'
    + '<p class="muted">Analisi locale sui tuoi dati registrati in questo browser. Stime personali, non consigli medici.</p>'
    + '<div class="analytics-badge"><strong>' + lvlTxt + '</strong><span>CLD ' + cldTxt
    + ' · media pesata ' + Math.round(a.baseline.muC) + ' gg (σ ' + a.baseline.sigmaC.toFixed(1) + ')</span></div>';
  if (a.prediction) {
    var p = a.prediction;
    html += a.predictionNeedsRange
      ? '<p>Prossimo ciclo: <strong>' + fmtRange(p.earliest80, p.latest80) + '</strong> (intervallo stimato all’80%)'
      : '<p>Prossimo ciclo atteso: <strong>' + fmt(p.nextStartMedian) + '</strong>';
    html += '<br><span class="muted">Intervallo al 50%: ' + fmtRange(p.earliest50, p.latest50)
      + ' · all’80%: ' + fmtRange(p.earliest80, p.latest80) + '</span></p>';
  } else {
    html += '<p class="muted">Registra almeno un ciclo: useremo una previsione prudente (28 ± 2,5 giorni) finché hai pochi dati.</p>';
  }
  html += "</section>";
  // 2) Personal calendar-based ovulation estimate (SVG bars)
  var curve = a.ovulation.curve;
  var maxP = 0;
  curve.forEach(function (pt) { if (pt.probability > maxP) maxP = pt.probability; });
  var bars = curve.map(function (pt) {
    var h = maxP > 0 ? Math.round((pt.probability / maxP) * 44) : 0;
    var hot = pt.day === a.ovulation.expectedOvulationDay ? ' class="ov-hot"' : "";
    return '<rect x="' + (pt.day * 10 - 9) + '" y="' + (48 - h) + '" width="7" height="' + h + '"' + hot + '/>';
  }).join("");
  html += '<section class="card analytics-card"><h3>Andamento dell’ovulazione stimata</h3>'
    + '<p class="muted">Picco statistico stimato al giorno ' + a.ovulation.expectedOvulationDay + ' del ciclo; non è una misurazione né una conferma.'
    + (a.personalLutealLength !== 14 ? ' · calcolo personalizzato della fase luteale: ' + a.personalLutealLength + ' giorni' : '') + '</p>'
    + '<svg class="ov-curve" viewBox="0 0 ' + (curve.length * 10 + 4) + ' 56" role="img" aria-label="Andamento statistico dell’ovulazione stimata">'
    + bars + '</svg>'
    + '<div class="ov-axis"><span>Giorno 1</span><span>Giorno ' + curve.length + '</span></div></section>';
  // 3) Top pain & symptom pattern cards
  html += '<section class="card analytics-card"><h3>Pattern ricorrenti</h3>';
  if (a.patterns.length) {
    html += a.patterns.map(function (pat) {
      return '<div class="pattern-card"><strong>' + escHtml(pat.symptomName) + '</strong>'
        + '<span>' + pat.recurrencePct + '% dei cicli · ' + pat.occurrences + ' registrazioni · intensità media ' + pat.avgIntensity + '/5</span>'
        + '<p>' + escHtml(pat.message || "") + '</p></div>';
    }).join("");
  } else {
    html += '<p class="muted">Nessun pattern abbastanza ricorrente ancora. Registra sintomi per almeno 3–5 cicli per vedere eventuali schemi pre-ciclo.</p>';
  }
  if (a.burdenMood) {
    html += '<p class="muted">Nei giorni ad alto carico fisico (indice ≥40) l’umore medio è ' + a.burdenMood.highBurdenMoodAvg + '/5, contro ' + a.burdenMood.lowBurdenMoodAvg + '/5 nei giorni leggeri.</p>';
  }
  if (a.cooccurrence.length) {
    var co = a.cooccurrence[0];
    html += '<p class="muted">Co-occorrenza più forte: ' + escHtml(co.aName) + ' → ' + escHtml(co.bName) + ' (lift ' + co.lift + ', supporto ' + co.support + ').</p>';
  }
  html += "</section>";
  // 4) Anomalies (subtle, non-alarmist)
  if (a.anomalies.length) {
    html += '<section class="card analytics-card"><h3>Da tenere d’occhio</h3>'
      + a.anomalies.map(function (nlt) {
          return '<div class="anomaly-note"><span>Nota personale</span><p>' + escHtml(nlt.message) + ' ' + fmtShort(nlt.date) + '.</p></div>';
        }).join("")
      + '<p class="muted small-note">Sono confronti con la tua storia personale, non diagnosi. Per dubbi o sintomi insoliti, rivolgiti a un professionista sanitario.</p></section>';
  }
  host.innerHTML = html;
}

