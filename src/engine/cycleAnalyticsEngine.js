// cycleAnalyticsEngine — modular, local-first menstrual cycle analytics.
//
// Everything in this file runs entirely client-side: no network calls, no
// external APIs, no tracking. Inputs are the user's own logged cycles and
// daily logs; outputs are descriptive statistics and personal patterns.
// Nothing here is a medical diagnosis or recommendation.
//
// The TypeScript source (types + typed implementations) lives in
// `cycleAnalyticsEngine.ts`. This `.js` file is the plain-JavaScript twin
// that ships to the browser (classic script, no module loader required):
// identical logic, with types documented in the JSDoc comments.

"use strict";

/**
 * @typedef {Object} CycleRecord
 * @property {string} id
 * @property {string} startDate ISO date (yyyy-mm-dd)
 * @property {string} [endDate] ISO date, inclusive
 * @property {number} [length] cycle length to next start (derived when absent)
 * @property {number} [periodLength] bleeding duration in days
 * @property {boolean} [isExcludedOutlier]
 */

/**
 * @typedef {"pain"|"gi"|"mood"|"sleep"|"skin"|"energy"} SymptomCategory
 * @typedef {Object} SymptomEntry
 * @property {string} id
 * @property {string} name
 * @property {SymptomCategory} category
 * @property {1|2|3|4|5} intensity
 * @typedef {"dry"|"sticky"|"creamy"|"eggwhite"|"watery"} CervicalMucus
 * @typedef {Object} DailyLog
 * @property {string} date ISO date (yyyy-mm-dd)
 * @property {0|1|2|3|4} [flowIntensity]
 * @property {number} [basalBodyTemp]
 * @property {CervicalMucus} [cervicalMucus]
 * @property {SymptomEntry[]} symptoms
 * @property {number} [mood] 1..5, app extension (used for burden correlation)
 * @property {string} [notes] app extension, ignored by the engine math
 */

var cycleAnalyticsEngine = (function () {
  var PRIOR_MU = 28;
  var PRIOR_SIGMA = 2.5;
  var MAX_WINDOW = 12;
  var MIN_WINDOW = 6;

  /* ---------------- date helpers (UTC, ISO yyyy-mm-dd) ---------------- */

  function parseISODate(iso) {
    var p = String(iso).split("-");
    var date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return date.getTime();
  }
  function isoFromMs(ms) {
    var d = new Date(ms);
    var m = String(d.getUTCMonth() + 1);
    if (m.length < 2) m = "0" + m;
    var day = String(d.getUTCDate());
    if (day.length < 2) day = "0" + day;
    return d.getUTCFullYear() + "-" + m + "-" + day;
  }
  function addDaysISO(iso, n) {
    return isoFromMs(parseISODate(iso) + n * 86400000);
  }
  function diffDaysISO(a, b) {
    return Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
  }
  function isISODate(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split("-").map(Number);
    var date = new Date(parseISODate(s));
    return date.getUTCFullYear() === p[0] && date.getUTCMonth() + 1 === p[1] && date.getUTCDate() === p[2];
  }

  function validateCycles(cycles) {
    var errors = [], invalid = {}, rows = [];
    (cycles || []).forEach(function (cycle, index) {
      var start = cycle && (cycle.startDate || cycle.start);
      var end = cycle && (cycle.endDate || cycle.end);
      var label = "Ciclo #" + (index + 1);
      if (!isISODate(start)) {
        errors.push(label + ": data di inizio inesistente o non valida.");
        invalid[index] = true;
        return;
      }
      if (end != null && !isISODate(end)) {
        errors.push(label + ": data di fine inesistente o non valida.");
        invalid[index] = true;
        return;
      }
      if (end != null && end < start) {
        errors.push(label + ": la fine precede l'inizio.");
        invalid[index] = true;
        return;
      }
      if (end != null && diffDaysISO(start, end) + 1 > 12) {
        errors.push(label + ": il periodo supera 12 giorni.");
        invalid[index] = true;
        return;
      }
      rows.push({ index: index, start: start, end: end });
    });
    rows.sort(function (a, b) { return a.start.localeCompare(b.start); });
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].end == null) continue;
      for (var j = i + 1; j < rows.length && rows[j].start <= rows[i].end; j++) {
        if (rows[j].end == null || rows[j].end >= rows[i].start) {
          invalid[rows[i].index] = true;
          invalid[rows[j].index] = true;
          errors.push("I cicli #" + (rows[i].index + 1) + " e #" + (rows[j].index + 1) + " si sovrappongono.");
        }
      }
    }
    return { valid: errors.length === 0, errors: errors, invalidIndices: invalid };
  }

  /* ---------------- small numeric helpers ---------------- */

  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  function mean(xs) {
    if (!xs.length) return 0;
    var s = 0;
    xs.forEach(function (x) { s += x; });
    return s / xs.length;
  }
  function median(xs) {
    if (!xs.length) return 0;
    var s = xs.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }
  function stddev(xs, mu) {
    if (xs.length < 2) return 0;
    var m = typeof mu === "number" ? mu : mean(xs);
    var s = 0;
    xs.forEach(function (x) { s += (x - m) * (x - m); });
    return Math.sqrt(s / xs.length);
  }
  function percentile(xs, p) {
    if (!xs.length) return 0;
    var s = xs.slice().sort(function (a, b) { return a - b; });
    var k = (s.length - 1) * p;
    var f = Math.floor(k), c = Math.ceil(k);
    return k === f ? s[f] : s[f] + (s[c] - s[f]) * (k - f);
  }
  function round1(x) { return Math.round(x * 10) / 10; }

  /* ---------------- A1 · isolated cycle outlier detection ----------------
     A single unusually short or long interval is excluded from prediction
     only when the rest of the history is regular; all source records remain. */
  function detectMissedLogs(records) {
    var sorted = records.slice().sort(function (a, b) {
      return parseISODate(a.startDate) - parseISODate(b.startDate);
    });
    var intervals = [];
    sorted.forEach(function (r, i) {
      var len = typeof r.length === "number" && r.length > 0
        ? r.length
        : i + 1 < sorted.length ? diffDaysISO(r.startDate, sorted[i + 1].startDate) : null;
      if (len) intervals.push({ index: i, length: len });
    });
    return sorted.map(function (r, i) {
      var len = typeof r.length === "number" && r.length > 0
        ? r.length
        : i + 1 < sorted.length ? diffDaysISO(r.startDate, sorted[i + 1].startDate) : null;
      var otherIntervals = intervals.filter(function (item) {
        return item.index !== i && !sorted[item.index].isExcludedOutlier;
      });
      var otherLengths = otherIntervals.map(function (item) { return item.length; });
      var med = otherLengths.length ? median(otherLengths) : 0;
      var regularHistory = otherLengths.length >= 3 && otherLengths.every(function (x) {
        return x >= 21 && x <= 35;
      });
      var isolatedOutlier = len !== null && regularHistory &&
        ((len < 21 && len < med * 0.8) || (len > 35 && len > med * 1.25));
      var flagged = !r.isExcludedOutlier && isolatedOutlier;
      var out = {
        id: r.id, startDate: r.startDate, endDate: r.endDate,
        periodLength: r.periodLength
      };
      if (len !== null) out.length = len;
      if (r.isExcludedOutlier || flagged) out.isExcludedOutlier = true;
      return out;
    });
  }

  /* ---------------- A3 · cycle length difference (CLD) ---------------- */
  function cycleLengthDifference(lengths) {
    if (lengths.length < 2) return null;
    var s = 0;
    for (var i = 1; i < lengths.length; i++) s += Math.abs(lengths[i] - lengths[i - 1]);
    return s / (lengths.length - 1);
  }
  function classifyVariability(cld) {
    if (cld === null || cld === undefined) return "unknown";
    return cld < 3 ? "low" : cld <= 7 ? "moderate" : "high";
  }

  /* ---------------- A2 · exponentially weighted baseline ---------------- */
  function weightedBaseline(lengths, priorMu) {
    var valid = lengths.filter(function (x) { return typeof x === "number" && isFinite(x) && x > 0; });
    if (valid.length < 2) {
      var fallback = (typeof priorMu === "number" && isFinite(priorMu) && priorMu >= 21 && priorMu <= 45) ? priorMu : PRIOR_MU;
      return { muC: fallback, sigmaC: PRIOR_SIGMA, weights: [], used: valid.length, prior: true };
    }
    var win = valid.slice(-MAX_WINDOW);
    var halfLife = 4; // recent cycles weigh about twice a 4-cycles-ago one
    var weights = win.map(function (_, i) {
      return Math.pow(0.5, (win.length - 1 - i) / halfLife);
    });
    var wsum = weights.reduce(function (a, b) { return a + b; }, 0);
    var mu = 0;
    win.forEach(function (x, i) { mu += weights[i] * x; });
    mu = mu / wsum;
    var varSum = 0;
    win.forEach(function (x, i) { varSum += weights[i] * (x - mu) * (x - mu); });
    var sigma = Math.sqrt(varSum / wsum);
    if (!(sigma > 0)) sigma = PRIOR_SIGMA;
    sigma = clamp(sigma, 0.8, 9);
    return { muC: mu, sigmaC: sigma, weights: weights, used: win.length, prior: false };
  }

  /* ---------------- normal CDF / quantiles ---------------- */
  function normCdf(z) {
    var t = 1 / (1 + 0.2316419 * Math.abs(z));
    var d = 0.3989423 * Math.exp(-z * z / 2);
    var p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }
  function normQuantile(p) {
    // Acklam's approximation, good to ~1e-9 relative for our ranges.
    var a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285984469534e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
    var b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    var c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
    var d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
    var plow = 0.02425, phigh = 1 - plow, q, r;
    if (p < plow) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
        ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p <= phigh) {
      q = p - 0.5; r = q * q;
      return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
        (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }

  /* ---------------- A4 · dynamic (conditional) prediction ----------------
     P(L = d | L >= dCurrent): as the cycle runs long, the remaining
     probability mass renormalises instead of a static "X days late". */
  function predictionInterval(lastStartISO, baseline, elapsedDays) {
    var mu = baseline.muC, sigma = baseline.sigmaC;
    var dCur = Math.max(1, Math.floor(elapsedDays || 0) + 1);
    var tail = 1 - normCdf((dCur - 0.5 - mu) / sigma);
    function quantileOf(conditionalP) {
      var target = (1 - tail) + conditionalP * Math.max(tail, 1e-9);
      var z = normQuantile(clamp(target, 1e-9, 1 - 1e-9));
      return Math.max(dCur, Math.round(mu + z * sigma));
    }
    var lo50 = quantileOf(0.25), hi50 = quantileOf(0.75);
    var lo80 = quantileOf(0.10), hi80 = quantileOf(0.90);
    var medianDay = quantileOf(0.50);
    return {
      earliest50: addDaysISO(lastStartISO, lo50),
      latest50: addDaysISO(lastStartISO, hi50),
      earliest80: addDaysISO(lastStartISO, lo80),
      latest80: addDaysISO(lastStartISO, hi80),
      nextStartMedian: addDaysISO(lastStartISO, medianDay),
      probabilityStartedByNow: clamp(1 - tail, 0, 1)
    };
  }

  /* ---------------- B1 · ovulation probability curve ---------------- */
  function ovulationCurve(baseline, lutealLength, cycleDayMax) {
    var luteal = typeof lutealLength === "number" && lutealLength > 0 ? lutealLength : 14;
    var dOv = Math.max(1, baseline.muC - luteal);
    var sd = baseline.sigmaC + 1.0; // delta = 1 day of biological slack
    var maxDay = Math.max(10, Math.ceil(cycleDayMax || baseline.muC));
    var curve = [];
    for (var d = 1; d <= maxDay; d++) {
      var p = Math.exp(-((d - dOv) * (d - dOv)) / (2 * sd * sd));
      curve.push({ day: d, probability: round1(p * 1000) / 1000 });
    }
    return { expectedOvulationDay: Math.round(dOv), curve: curve };
  }

  /* ---------------- B2 · symptothermal refinement ----------------
     3-over-6 thermal shift + preceding peak fertile mucus confirms
     ovulation retroactively; the confirmed luteal length then calibrates
     future estimates. */
  function confirmOvulation(logs, cycleStartISO) {
    var byDate = {};
    logs.forEach(function (l) { byDate[l.date] = l; });
    var temps = logs.filter(function (l) {
      return typeof l.basalBodyTemp === "number" && isFinite(l.basalBodyTemp)
        && l.basalBodyTemp >= 30 && l.basalBodyTemp <= 45;
    })
      .map(function (l) { return { date: l.date, temp: l.basalBodyTemp }; })
      .sort(function (a, b) { return parseISODate(a.date) - parseISODate(b.date); });
    if (temps.length < 9) return null;
    var peakMucusDay = null;
    for (var i = 5; i < temps.length; i++) {
      var prev6 = temps.slice(Math.max(0, i - 6), i).map(function (t) { return t.temp; });
      var cover = Math.max.apply(null, prev6);
    // a cycle is only "confirmed" when the shift is followed by a
    // sufficiently long sustained plateau (>= 8 high temps, including
    // the 3-over-6 window) — a single 3-day bump mid-follicular phase
    // with flat temps afterwards is not a confirmed luteal phase
    var plateau = 0;
    for (var q = i; q < temps.length && temps[q].temp >= cover + 0.2; q++) plateau++;
    if (plateau < 8) continue;
    var three = temps.slice(i, Math.min(temps.length, i + 3));
    if (three.length < 3) break;
    var consecutive = diffDaysISO(three[0].date, three[1].date) === 1 &&
      diffDaysISO(three[1].date, three[2].date) === 1;
    if (consecutive && three.every(function (t) { return t.temp >= cover + 0.2; })) {
        var shiftStart = three[0].date;
        // last fertile-mucus day before the shift (peak day)
        var mlog = logs.filter(function (l) {
          return parseISODate(l.date) < parseISODate(shiftStart) &&
            (l.cervicalMucus === "eggwhite" || l.cervicalMucus === "watery");
        }).sort(function (a, b) { return parseISODate(a.date) - parseISODate(b.date); });
        if (mlog.length) peakMucusDay = mlog[mlog.length - 1].date;
        var ovDate = peakMucusDay || addDaysISO(shiftStart, -1);
        var dayNum = cycleStartISO ? diffDaysISO(cycleStartISO, ovDate) + 1 : null;
        return {
          ovulationDate: ovDate,
          shiftStartDate: shiftStart,
          peakMucusDate: peakMucusDay,
          ovulationDayOfCycle: dayNum,
          lutealLength: cycleStartISO && dayNum ? null : null // filled by caller with next start
        };
      }
    }
    return null;
  }
  function lutealLengthFromConfirmation(confirmation, nextCycleStartISO) {
    if (!confirmation || !nextCycleStartISO) return null;
    var len = diffDaysISO(confirmation.ovulationDate, nextCycleStartISO);
    return len > 0 ? len : null;
  }

  /* ---------------- C · backward-aligned symptom profiling ---------------- */
  function phaseOf(dayOfCycle, cycleLength, ovDay) {
    if (dayOfCycle < 1) return "luteal"; // belongs to previous cycle tail
    if (dayOfCycle <= 5) return "menstrual";
    var ov = typeof ovDay === "number" ? ovDay : Math.round(cycleLength - 14);
    if (dayOfCycle >= ov - 2 && dayOfCycle <= ov + 2) return "ovulatory";
    if (dayOfCycle < ov - 2) return "follicular";
    return "luteal";
  }
  function alignLogs(records, logs) {
    var sorted = records.slice().sort(function (a, b) {
      return parseISODate(a.startDate) - parseISODate(b.startDate);
    });
    var byDate = {};
    logs.forEach(function (l) { byDate[l.date] = l; });
    var aligned = [];
    sorted.forEach(function (rec, i) {
      var next = sorted[i + 1];
      var len = typeof rec.length === "number" && rec.length > 0 ? rec.length
        : next ? diffDaysISO(rec.startDate, next.startDate) : null;
      if (!len) return;
      for (var d = 0; d < len; d++) {
        var date = addDaysISO(rec.startDate, d);
        var log = byDate[date];
        aligned.push({
          cycleIndex: i,
          cycleStart: rec.startDate,
          cycleLength: len,
          dayOfCycle: d + 1,
          relToNext: next ? diffDaysISO(date, next.startDate) : null,
          phase: phaseOf(d + 1, len, null),
          log: log || null
        });
      }
    });
    return aligned;
  }
  function backwardSymptomPatterns(records, logs, opts) {
    opts = opts || {};
    var minOccurrences = opts.minOccurrences || 3;
    var minCycles = opts.minCycles || 5;
    var lastN = opts.lastNCycles || 5;
    var aligned = alignLogs(records.filter(function (r) { return !r.isExcludedOutlier; }), logs);
    if (!aligned.length) return [];
    var cycleCount = 0;
    aligned.forEach(function (a) { if (a.cycleIndex + 1 > cycleCount) cycleCount = a.cycleIndex + 1; });
    var windowStart = Math.max(0, cycleCount - lastN);
    // cycles that actually have a "next start" are the ones that can be
    // backward-aligned; the final, still-running cycle cannot contribute
    var alignedCycles = 0;
    var seenCycle = {};
    aligned.forEach(function (a) {
      if (a.relToNext !== null && !seenCycle[a.cycleIndex]) {
        seenCycle[a.cycleIndex] = true;
        alignedCycles++;
        if (a.cycleIndex + 1 > windowStart) windowStart = a.cycleIndex + 1;
      }
    });
    windowStart = Math.max(0, alignedCycles - lastN);
    var denomCycles = Math.min(lastN, alignedCycles);
    var names = {};
    var buckets = {}; // key: rel + "|" + symptomId
    aligned.forEach(function (a) {
      if (a.cycleIndex < windowStart) return;
      if (!a.log || !a.log.symptoms) return;
      a.log.symptoms.forEach(function (s) {
        names[s.id] = s.name;
        var key = String(a.relToNext) + "|" + s.id;
        if (!buckets[key]) buckets[key] = { rel: a.relToNext, id: s.id, cycles: {}, intensities: [] };
        buckets[key].cycles[a.cycleIndex] = true;
        buckets[key].intensities.push(s.intensity);
      });
    });
    var patterns = [];
    Object.keys(buckets).forEach(function (k) {
      var b = buckets[k];
      var occ = b.intensities.length;
      var cyc = Object.keys(b.cycles).length;
      var denom = Math.min(lastN, cycleCount);
      var pct = denom ? (cyc / denom) * 100 : 0;
      if (!b.rel && b.rel !== 0) return; // skip rows without a "next start"
      if (occ >= minOccurrences && (cyc >= Math.ceil(denom * 0.6) || cyc >= 3) && pct >= 60) {
        patterns.push({
          symptomId: b.id,
          symptomName: names[b.id] || b.id,
          relDay: -b.rel,
          occurrences: occ,
          cyclesCovered: cyc,
          recurrencePct: Math.round(pct),
          avgIntensity: round1(mean(b.intensities))
        });
      }
    });
    patterns.sort(function (a, b) {
      return b.recurrencePct - a.recurrencePct || b.occurrences - a.occurrences;
    });
    return patterns.slice(0, 6);
  }
  function patternMessage(p, cyclesConsidered) {
    var when = p.relDay === 0 ? "il giorno dell'inizio del flusso"
      : p.relDay === -1 ? "1 giorno prima del flusso"
      : Math.abs(p.relDay) + " giorni prima del flusso";
    return "Nell'" + p.recurrencePct + "% degli ultimi " + cyclesConsidered +
      " cicli hai registrato " + p.symptomName + " " + when +
      " (intensità media " + p.avgIntensity + "/5).";
  }

  /* ---------------- D · burden score + co-occurrence/lift ---------------- */
  var PHYSICAL = { pain: 1, gi: 1, skin: 0.5 };
  function dailyBurden(log) {
    if (!log || !log.symptoms || !log.symptoms.length) return 0;
    var sum = 0;
    log.symptoms.forEach(function (s) {
      var w = PHYSICAL[s.category];
      if (w) sum += s.intensity * w;
    });
    return Math.round(clamp((sum / 15) * 100, 0, 100));
  }
  function moodBurdenCorrelation(logs) {
    var rows = logs.filter(function (l) { return typeof l.mood === "number"; })
      .map(function (l) { return { date: l.date, burden: dailyBurden(l), mood: l.mood }; });
    if (rows.length < 5) return null;
    var hi = rows.filter(function (r) { return r.burden >= 40; });
    var lo = rows.filter(function (r) { return r.burden < 40; });
    if (!hi.length || !lo.length) return null;
    var mHi = mean(hi.map(function (r) { return r.mood; }));
    var mLo = mean(lo.map(function (r) { return r.mood; }));
    var byDate = {};
    logs.forEach(function (l) { byDate[l.date] = l; });
    var lagged = [];
    rows.forEach(function (r) {
      var nx = byDate[addDaysISO(r.date, 1)];
      if (nx && typeof nx.mood === "number" && r.burden >= 40) lagged.push(nx.mood);
      var nx2 = byDate[addDaysISO(r.date, 2)];
      if (nx2 && typeof nx2.mood === "number" && r.burden >= 40) lagged.push(nx2.mood);
    });
    return {
      highBurdenMoodAvg: round1(mHi),
      lowBurdenMoodAvg: round1(mLo),
      dip: round1(mLo - mHi),
      moodWithin48hAvg: lagged.length ? round1(mean(lagged)) : null,
      samples: rows.length
    };
  }
  function symptomCooccurrence(records, logs, opts) {
    opts = opts || {};
    var aligned = alignLogs(records.filter(function (r) { return !r.isExcludedOutlier; }), logs);
    var byDate = {};
    logs.forEach(function (l) { byDate[l.date] = l; });
    function present(log, id) {
      return !!(log && log.symptoms && log.symptoms.some(function (s) { return s.id === id; }));
    }
    var ids = {};
    logs.forEach(function (l) {
      (l.symptoms || []).forEach(function (s) { ids[s.id] = s.name; });
    });
    var idList = Object.keys(ids);
    var out = [];
    var phases = ["menstrual", "follicular", "ovulatory", "luteal", "all"];
    phases.forEach(function (phase) {
      var base = aligned.filter(function (a) { return phase === "all" || a.phase === phase; });
      var total = base.length || 1;
      idList.forEach(function (aId) {
        idList.forEach(function (bId) {
          if (aId === bId) return;
          [0, 1].forEach(function (lag) {
            var countAB = 0, countA = 0, countB = 0;
            base.forEach(function (row) {
              var targetDate = addDaysISO(row.log ? row.log.date : addDaysISO(row.cycleStart, row.dayOfCycle - 1), lag);
              var logB = byDate[targetDate];
              var hasA = present(row.log, aId);
              var hasB = present(logB, bId);
              if (hasA) countA++;
              if (hasB) countB++;
              if (hasA && hasB) countAB++;
            });
            if (countAB < 3 || countA === 0) return;
            var pB = countB / total;
            if (pB <= 0) return;
            var lift = (countAB / countA) / pB;
            if (lift < 1.5) return;
            out.push({
              a: aId, aName: ids[aId], b: bId, bName: ids[bId],
              lagDays: lag, phase: phase,
              support: countAB,
              pBA: round1((countAB / countA) * 1000) / 10,
              lift: round1(lift * 100) / 100
            });
          });
        });
      });
    });
    out.sort(function (x, y) { return y.lift - x.lift || y.support - x.support; });
    return out.slice(0, 12);
  }

  /* ---------------- E · personal-baseline anomalies ---------------- */
  function detectAnomalies(records, logs, baseline) {
    var notes = [];
    var valid = records.filter(function (r) { return !r.isExcludedOutlier; });
    var mu = baseline.muC, sigma = baseline.sigmaC;
    var personalised = !baseline.prior;
    valid.forEach(function (r, i) {
      var len = typeof r.length === "number" ? r.length : null;
      if (len === null) return;
      var outBand = personalised && (len < mu - 2 * sigma || len > mu + 2 * sigma);
      if (len < 21 || len > 35 || outBand) {
        notes.push({
          kind: "cycle-length",
          severity: "info",
          message: "Un ciclo risulta di " + len + " giorni, fuori dal tuo intervallo abituale (" +
            Math.round(mu - 2 * sigma) + "–" + Math.round(mu + 2 * sigma) + " giorni).",
          date: r.startDate
        });
      }
      if (typeof r.periodLength === "number" && r.periodLength > 8) {
        notes.push({
          kind: "period-length",
          severity: "info",
          message: "Un flusso risulta più lungo del solito (" + r.periodLength + " giorni).",
          date: r.startDate
        });
      }
    });
    // luteal length from confirmed cycles
    var sorted = valid.slice().sort(function (a, b) {
      return parseISODate(a.startDate) - parseISODate(b.startDate);
    });
    for (var i = 0; i + 1 < sorted.length; i++) {
      var cycleLogs = logs.filter(function (log) {
        return log.date >= sorted[i].startDate && log.date < sorted[i + 1].startDate;
      });
      var conf = confirmOvulation(cycleLogs, sorted[i].startDate);
      var luteal = lutealLengthFromConfirmation(conf, sorted[i + 1].startDate);
      if (luteal !== null && luteal < 10) {
        notes.push({
          kind: "luteal-phase",
          severity: "info",
          message: "La fase luteale stimata di un ciclo è di " + luteal + " giorni (sotto i 10).",
          date: sorted[i].startDate
        });
      }
    }
    // pain spikes vs personal history
    var painByPhase = {};
    var allPain = [];
    var aligned = alignLogs(valid, logs);
    aligned.forEach(function (row) {
      if (!row.log || !row.log.symptoms) return;
      row.log.symptoms.filter(function (s) { return s.category === "pain"; }).forEach(function (s) {
        (painByPhase[row.phase] = painByPhase[row.phase] || []).push(s.intensity);
        allPain.push(s.intensity);
      });
    });
    if (allPain.length >= 8) {
      var p90 = percentile(allPain, 0.9);
      aligned.forEach(function (row) {
        if (!row.log || !row.log.symptoms) return;
        row.log.symptoms.filter(function (s) { return s.category === "pain"; }).forEach(function (s) {
          var phaseAvg = painByPhase[row.phase].length ? mean(painByPhase[row.phase]) : 0;
          if (s.intensity >= p90 && s.intensity - phaseAvg >= 2 && s.intensity >= 4) {
            notes.push({
              kind: "pain-spike",
              severity: "info",
              message: "Dolore intenso (" + s.intensity + "/5) registrato: è sopra il tuo 90° percentile personale.",
              date: row.log.date
            });
          }
        });
      });
    }
    return notes.slice(0, 5);
  }

  /* ---------------- orchestration ---------------- */
  function analyse(input) {
    var recordsIn = (input && input.cycles) || [];
    var validation = validateCycles(recordsIn);
    var recordsForMath = recordsIn.filter(function (_, index) { return !validation.invalidIndices[index]; });
    var logs = ((input && input.logs) || []).filter(function (log) { return log && isISODate(log.date); });
    var today = (input && isISODate(input.today)) ? input.today : isoFromMs(Date.now());
    var records = detectMissedLogs(recordsForMath);
    var valid = records.filter(function (r) { return !r.isExcludedOutlier; });
    var lengths = valid.map(function (r) { return r.length; })
      .filter(function (x) { return typeof x === "number" && isFinite(x) && x > 0; });
    var baseline = weightedBaseline(lastN(lengths, MAX_WINDOW), input && input.cycleLength);
    var cld = cycleLengthDifference(lengths);
    var variability = classifyVariability(cld);
    var periodLengths = valid.map(function (r) { return r.periodLength; })
      .filter(function (x) { return typeof x === "number" && isFinite(x) && x > 0; });

    var sorted = valid.slice().sort(function (a, b) {
      return parseISODate(a.startDate) - parseISODate(b.startDate);
    });
    var last = sorted.length ? sorted[sorted.length - 1] : null;
    var elapsed = last ? diffDaysISO(last.startDate, today) : 0;
    var prediction = last ? predictionInterval(last.startDate, baseline, elapsed) : null;

    // personal luteal length: median of confirmed cycles, else 14
    var luteals = [];
    for (var i = 0; i + 1 < sorted.length; i++) {
      var cycleLogs = logs.filter(function (log) {
        return log.date >= sorted[i].startDate && log.date < sorted[i + 1].startDate;
      });
      var conf = confirmOvulation(cycleLogs, sorted[i].startDate);
      var ll = lutealLengthFromConfirmation(conf, sorted[i + 1].startDate);
      if (ll !== null) luteals.push(ll);
    }
    var personalLuteal = luteals.length ? Math.round(median(luteals)) : 14;
    var ov = ovulationCurve(baseline, personalLuteal, Math.ceil(baseline.muC) + 7);

    var patterns = backwardSymptomPatterns(records, logs, {});
    var cyclesConsidered = Math.min(5, sorted.length);
    patterns.forEach(function (p) { p.message = patternMessage(p, cyclesConsidered); });

    var anomalies = detectAnomalies(records, logs, baseline);
    var burdenMood = moodBurdenCorrelation(logs);
    var cooccurrence = symptomCooccurrence(records, logs, {});

    return {
      baseline: baseline,
      averageCycleLength: lengths.length ? mean(lengths) : null,
      periodLength: periodLengths.length ? median(periodLengths) : 5,
      variability: { cld: cld, level: variability },
      records: records,
      validCycles: valid.length,
      prediction: prediction,
      predictionNeedsRange: variability !== "low",
      dataIssues: validation.errors,
      ovulation: ov,
      personalLutealLength: personalLuteal,
      patterns: patterns,
      anomalies: anomalies,
      burdenMood: burdenMood,
      cooccurrence: cooccurrence,
      cycleDayNow: last ? elapsed + 1 : null
    };
  }
  function lastN(xs, n) { return xs.length > n ? xs.slice(xs.length - n) : xs.slice(); }

  return {
    detectMissedLogs: detectMissedLogs,
    weightedBaseline: weightedBaseline,
    cycleLengthDifference: cycleLengthDifference,
    classifyVariability: classifyVariability,
    predictionInterval: predictionInterval,
    ovulationCurve: ovulationCurve,
    confirmOvulation: confirmOvulation,
    backwardSymptomPatterns: backwardSymptomPatterns,
    dailyBurden: dailyBurden,
    moodBurdenCorrelation: moodBurdenCorrelation,
    symptomCooccurrence: symptomCooccurrence,
    detectAnomalies: detectAnomalies,
    analyse: analyse,
    validateCycles: validateCycles,
    isISODate: isISODate,
    helpers: {
      parseISODate: parseISODate, addDaysISO: addDaysISO, diffDaysISO: diffDaysISO, isISODate: isISODate,
      median: median, mean: mean, stddev: stddev, percentile: percentile, normCdf: normCdf
    }
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = cycleAnalyticsEngine;
}
