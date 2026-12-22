/* PhecFro — rebuilt personal cycle tracker.
   Cycle calculations follow the classic calendar/statistical approach used by
   open-source menstrual-cycle trackers (e.g. iurteaga/menstrual_cycle_analysis,
   ovumcy): average/median cycle length from logged period starts, luteal phase
   ~14 days, fertile window = 5 days before to 1 day after estimated ovulation,
   next period = last start + average cycle. Estimates only — not medical advice. */

var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
var DOW = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
var KEY = "flo-rebuild-v1";
var bootHadStored = false;
var dataWiped = false;
/* Versione dell'app: UNICO punto di verita' nel codice. A ogni rilascio
   aggiorna qui, in version.json ({"version": "..."}) e nel commento in
   cima a sw.js (la cache diventa "app-v" + APP_VERSION). */
var APP_VERSION = "1.0.1";
var SCHEMA_VERSION = 2;

var ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  cycle: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 3v4h-4"/>',
  heart: '<path d="M12 20.5C7.2 16.6 3 13.4 3 9.4A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 9 3.3c0 4-4.2 7.2-9 11.1z"/>',
  venus: '<circle cx="12" cy="9" r="5"/><path d="M12 14v7M9.5 18h5"/>',
  scale: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M7.5 14.5a4.5 4.5 0 0 1 9 0"/><path d="M12 14.5l1.8-1.8"/>',
  moon: '<path d="M20.5 13A8.5 8.5 0 1 1 11 3.5a7 7 0 0 0 9.5 9.5z"/>',
  droplet: '<path d="M12 3s6 6.6 6 10.8A6 6 0 0 1 6 13.8C6 9.6 12 3 12 3z"/>',
  pulse: '<path d="M3 12h4l3 8 4-16 3 8h4"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  cross: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  waves: '<path d="M3 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  book: '<path d="M12 6c-1.5-1.6-4-2-8-2v16c4 0 6.5.4 8 2 1.5-1.6 4-2 8-2V4c-4 0-6.5.4-8 2z"/><path d="M12 6v16"/>'
};
function ico(n) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || "") + "</svg>";
}

/* ---------- date helpers ---------- */
function pad(n) { return String(n).padStart(2, "0"); }
function isoOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function parseISO(s) { var p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
function diffDays(a, b) {
  function toDate(v) {
    if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
    return parseISO(String(v).slice(0, 10));
  }
  return Math.round((toDate(b) - toDate(a)) / 86400000);
}
function fmt(iso) { var d = parseISO(iso); return d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear(); }
function fmtShort(iso) { var d = parseISO(iso); return d.getDate() + " " + MONTHS[d.getMonth()]; }
function todayISO() { return isoOf(new Date()); }

/* ---------- PWA / install banner ---------- */
var installBannerShown = false;
/* ---------- PWA: installazione, rete, storage persistente ---------- */
var deferredInstallPrompt = null;
function pwaStandalone() {
  try {
    return !!((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
      || (window.matchMedia && window.matchMedia("(display-mode: window-controls-overlay)").matches)
      || navigator.standalone === true);
  } catch (e) { return false; }
}
function pwaIsNative() {
  try {
    var bridge = (typeof capacitorBridge !== "undefined") ? capacitorBridge : null;
    return !!(bridge && bridge.isNativePlatform && bridge.isNativePlatform());
  } catch (e) { return false; }
}
function pwaRefreshInstallUI() {
  var ab = $("#pwaInstallBtn"), ai = $("#pwaIosHint");
  var showBtn = !!deferredInstallPrompt && !pwaStandalone() && !pwaIsNative();
  var showIos = false;
  if (ai) {
    var ua = (navigator.userAgent || "").toLowerCase();
    var ios = /iphone|ipad|ipod/.test(ua)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var dismissed = false;
    try { dismissed = localStorage.getItem("phecFro.iosHint.dismissed") === "1"; } catch (e) { /* private mode */ }
    showIos = ios && !pwaStandalone() && !pwaIsNative() && !dismissed;
    ai.hidden = !showIos;
  }
  if (ab) ab.hidden = !showBtn;
}
function initPwa() {
  if (!$("#pwaInstallBtn") && !$("#pwaIosHint") && !$("#netStatus")) return;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    pwaRefreshInstallUI();
  });
  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = null;
    pwaRefreshInstallUI();
  });
  var installBtn = $("#pwaInstallBtn");
  if (installBtn) installBtn.addEventListener("click", function () {
    if (!deferredInstallPrompt) return;
    var promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    pwaRefreshInstallUI();
    try {
      var result = promptEvent.prompt();
      if (result && result.then) result.catch(function () { /* noop */ });
    } catch (e) { /* browser non supporta: il pulsante resta per il prossimo avvio */ }
  });
  var iosClose = $("#pwaIosHintClose");
  if (iosClose) iosClose.addEventListener("click", function () {
    var hint = $("#pwaIosHint");
    if (hint) hint.hidden = true;
    try { localStorage.setItem("phecFro.iosHint.dismissed", "1"); } catch (e) { /* ignore */ }
  });
  var net = $("#netStatus");
  function setNet(ev) {
    if (!net) return;
    var on;
    if (ev && ev.type === "offline") on = false;
    else if (ev && ev.type === "online") on = true;
    else on = (typeof navigator.onLine === "boolean") ? navigator.onLine : true;
    net.hidden = on;
    net.textContent = on ? "" : "Offline — i dati restano sul dispositivo";
    net.setAttribute("aria-hidden", on ? "true" : "false");
  }
  window.addEventListener("online", setNet);
  window.addEventListener("offline", setNet);
  setNet();
  /* Archiviazione persistente: se negata, avvisa una sola volta in modo
     discreto. Chrome richiede interazione utente: il rifiuto non viene
     chiamato di nuovo a ogni avvio grazie al flag locale. */
  try {
    if (navigator.storage && navigator.storage.persist) {
      var finish = function (ok) {
        if (ok) return;
        var refused = false;
        try { refused = localStorage.getItem("phecFro.storageDenied") === "1"; } catch (e) { /* ignore */ }
        if (!refused) {
          try { localStorage.setItem("phecFro.storageDenied", "1"); } catch (e) { /* ignore */ }
          setTimeout(function () { toast("Archiviazione persistente non concessa: fai backup regolari."); }, 1200);
        }
      };
      var p = navigator.storage.persist();
      if (p && p.then) p.then(finish, function () { finish(false); });
    }
  } catch (e) { /* storage API assente: le notifiche native non sono bloccate */ }
  pwaRefreshInstallUI();
}

function isStandalone() { return pwaStandalone(); }
function initInstallBanner() {
  if (installBannerShown) return;
  var banner = $("#installBanner");
  if (!banner) return;
  try {
    var dismissed = false;
    try { dismissed = localStorage.getItem("phecFro.installBanner.dismissed") === "1"; } catch (e) { /* private mode */ }
    if (dismissed) return;
    var ua = (navigator.userAgent || "").toLowerCase();
    var isMobileUA = /iphone|ipad|ipod|android/.test(ua);
    var standalone = false;
    try {
      standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
        || (navigator.standalone === true);
    } catch (e) { /* noop */ }
    var native = false;
    try {
      var bridge = (typeof capacitorBridge !== "undefined") ? capacitorBridge : null;
      native = !!(bridge && bridge.isNativePlatform && bridge.isNativePlatform());
    } catch (e) { /* noop */ }
    if (native || standalone || !isMobileUA) return;
    installBannerShown = true;
    banner.hidden = false;
    var closeBtn = $("#installBannerClose");
    if (closeBtn) closeBtn.addEventListener("click", function () {
      banner.hidden = true;
      try { localStorage.setItem("phecFro.installBanner.dismissed", "1"); } catch (e) { /* ignore */ }
    });
  } catch (e) { /* banner mai bloccante */ }
}

/* ---------- state ---------- */
function legacyDemoSample(anchorDate) {
  var t = anchorDate;
  function mk(startOffset, len) { return { start: isoOf(addDays(t, startOffset)), end: isoOf(addDays(t, startOffset + len - 1)) }; }
  var periods = [mk(-114, 6), mk(-85, 4), mk(-57, 5), mk(-29, 5), mk(-4, 5)];
  var logs = {};
  var moods = [4, 3, 2, 3, 4, 5, 4, 3, 2, 4, 3, 5, 4];
  var symps = [["Cramps", "Stanchezza"], ["Mal di testa"], [], ["Gonfiore", "Acne"], ["Cramps"], ["Mal di schiena"], ["Stanchezza"], ["Sensibilita seno"], ["Cramps", "Nausea"], [], ["Mal di testa", "Gonfiore"], ["Acne"], ["Stanchezza"]];
  var symInts = [{"Cramps": 3, "Stanchezza": 3}, {"Mal di testa": 3}, {}, {"Gonfiore": 3, "Acne": 2}, {"Cramps": 4}, {"Mal di schiena": 3}, {"Stanchezza": 2}, {"Sensibilita seno": 3}, {"Cramps": 3, "Nausea": 2}, {}, {"Mal di testa": 2, "Gonfiore": 3}, {"Acne": 2}, {"Stanchezza": 3}];
  var waters = [5, 6, 4, 7, 6, 8, 5, 6, 4, 7, 6, 5, 7];
  var sleeps = [7, 6.5, 6, 7.5, 8, 7, 6.5, 7, 6, 8, 7.5, 6.5, 7];
  for (var i = 1; i <= 13; i++) {
    logs[isoOf(addDays(t, -i))] = { mood: moods[i - 1], symptoms: symps[i - 1], symptomIntensities: symInts[i - 1], water: waters[i - 1], sleep: sleeps[i - 1] };
  }
  logs[isoOf(addDays(t, -4))] = { periodFlow: "abbondante", symptoms: ["Cramps", "Mal di testa"], symptomIntensities: {"Cramps": 4, "Mal di testa": 2}, mood: 2, discharge: "eggwhite", notes: "" };
  logs[isoOf(addDays(t, -3))] = { periodFlow: "medio", symptoms: ["Cramps"], symptomIntensities: {"Cramps": 3}, mood: 3, discharge: "watery", notes: "" };
  logs[isoOf(addDays(t, -2))] = { periodFlow: "scarso", symptoms: [], symptomIntensities: {}, mood: 2, notes: "" };
  logs[isoOf(addDays(t, -1))] = { periodFlow: "medio", symptoms: [], symptomIntensities: {}, mood: 4, notes: "" };
  logs[isoOf(t)] = { symptoms: ["Cramps"], symptomIntensities: {"Cramps": 3}, mood: 3, water: 4 };
  return {
    periods: periods, logs: logs,
    settings: { daily: true, preCycle: true, symptom: false, fertile: false, dailyTime: "20:30", theme: "light" },
    profile: { name: "", cycleLen: null }
  };
}
function emptyState() {
  return {
    schemaVersion: 2,
    periods: [], logs: {},
    settings: { daily: true, preCycle: true, symptom: false, fertile: false, dailyTime: "20:30", theme: "light" },
    profile: { name: "", cycleLen: null }
  };
}
function isEmptySkeleton(s) {
  return !!(s && s.schemaVersion === 2 && (!s.periods || !s.periods.length) && (!s.logs || !Object.keys(s.logs).length)
    && !(s.profile && s.profile.name) && !(s.profile && s.profile.cycleLen != null) && !s.legacyDemoNotice);
}
function load() {
  try { var raw = localStorage.getItem(KEY); if (raw) { var parsed = JSON.parse(raw); if (!isEmptySkeleton(parsed)) { if (parsed && typeof parsed === "object") bootHadStored = true; } return parsed; } } catch (e) { /* private mode */ }
  return emptyState();
}
var state = load();
var demoMigrationVersion = (state && state.schemaVersion === 2) ? 2 : 1;
var demoNoticePending = false;
var demoMatches = [];
function demoMatchKey(period) { return period.start + "|" + period.end; }
function demoLogKey(date, log) {
  var pick = {};
  ["mood", "symptoms", "symptomIntensities", "water", "sleep", "periodFlow", "discharge"].forEach(function (field) {
    if (log && Object.prototype.hasOwnProperty.call(log, field)) pick[field] = log[field];
  });
  return date + "|" + JSON.stringify(pick);
}
function demoEntriesForSample(sample) {
  var periods = {};
  sample.periods.forEach(function (p) { periods[demoMatchKey(p)] = true; });
  var logs = {};
  Object.keys(sample.logs).forEach(function (d) { logs[demoLogKey(d, sample.logs[d])] = true; });
  return { periods: periods, logs: logs };
}
function sameArrayValue(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function sameDemoLog(log, other) {
  if (!log || !other) return false;
  var fields = ["mood", "symptoms", "symptomIntensities", "water", "sleep", "periodFlow", "discharge", "notes"];
  for (var i = 0; i < fields.length; i++) {
    var f = fields[i];
    var a = log[f];
    var b = other[f];
    if (a === undefined && b === undefined) continue;
    if (a === undefined || b === undefined) return false;
    if (Array.isArray(a) || Array.isArray(b)) { if (!sameArrayValue(a, b)) return false; }
    else if (typeof a === "object" && typeof b === "object") {
      var ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) { if (a[ka[j]] !== b[ka[j]]) return false; }
    }
    else if (a !== b) return false;
  }
  return true;
}
function demoMatchesIn(sourceState) {
  var matches = { periods: [], logs: [], exact: false, sample: null };
  var sorted = [];
  if (sourceState && Array.isArray(sourceState.periods) && sourceState.periods.length) {
    sorted = sourceState.periods.slice().sort(function (a, b) { return a.start.localeCompare(b.start); });
    var periodsByKey = {};
    sorted.forEach(function (p) { periodsByKey[demoMatchKey(p)] = p; });
    var bestScore = -1;
    for (var ci = 0; ci < sorted.length; ci++) {
      var candidate = sorted[ci];
      var anchored = legacyDemoSample(addDays(parseISO(candidate.start), 4));
      var curPeriods = [];
      var curLogs = [];
      anchored.periods.forEach(function (p) { if (periodsByKey[demoMatchKey(p)]) curPeriods.push(periodsByKey[demoMatchKey(p)]); });
      Object.keys(anchored.logs).forEach(function (date) {
        if (sourceState.logs && sourceState.logs[date] && sameDemoLog(sourceState.logs[date], anchored.logs[date])) curLogs.push(date);
      });
      var exact = sorted.length === anchored.periods.length && curPeriods.length === anchored.periods.length
        && Object.keys(sourceState.logs || {}).length === Object.keys(anchored.logs).length && curLogs.length === Object.keys(anchored.logs).length;
      if (exact) {
        matches = { periods: curPeriods, logs: curLogs, exact: true, sample: anchored };
        break;
      }
      var score = curPeriods.length * 100 + curLogs.length;
      if (score > bestScore) {
        bestScore = score;
        matches = { periods: curPeriods, logs: curLogs, exact: false, sample: anchored };
      }
    }
  }
  return matches;
}
function clearLegacyDemoFlags(candidate) {
  delete candidate.legacyDemoNotice;
  delete candidate.legacyDemoPeriods;
  delete candidate.legacyDemoLogs;
}
function migrateLegacyDemoState(candidate, opts) {
  var fromImport = !!(opts && opts.fromImport);
  if (!candidate || typeof candidate !== "object") return candidate;
  var changed = false;
  if (!Array.isArray(candidate.periods)) { candidate.periods = []; changed = true; }
  if (!candidate.logs || typeof candidate.logs !== "object" || Array.isArray(candidate.logs)) { candidate.logs = {}; changed = true; }
  if (!candidate.settings || typeof candidate.settings !== "object") { candidate.settings = emptyState().settings; changed = true; }
  if (!candidate.profile || typeof candidate.profile !== "object") { candidate.profile = emptyState().profile; changed = true; }
  if (fromImport) clearLegacyDemoFlags(candidate);
  if (candidate.schemaVersion === 2) {
    /* Schema corrente: nessuna migrazione dati necessaria. */
    if (!fromImport && candidate.legacyDemoNotice) {
      demoNoticePending = true;
      demoMatches = {
        periods: (Array.isArray(candidate.legacyDemoPeriods) ? candidate.legacyDemoPeriods : []).map(function (k) {
          var parts = String(k).split("|");
          return { start: parts[0], end: parts[1] };
        }),
        logs: (Array.isArray(candidate.legacyDemoLogs) ? candidate.legacyDemoLogs.slice() : []),
        exact: false
      };
      if (demoMigrationVersion === 1) demoMigrationVersion = 2;
    }
    return candidate;
  }
  var matches = demoMatchesIn(candidate);
  if (matches.exact && !fromImport) {
    candidate.periods = [];
    candidate.logs = {};
    clearLegacyDemoFlags(candidate);
    candidate.schemaVersion = 2;
    if (demoMigrationVersion === 1) demoMigrationVersion = 2;
    return candidate;
  }
  if ((matches.periods.length > 0 || matches.logs.length > 0) && !fromImport) {
    demoMatches = matches;
    demoNoticePending = true;
    candidate.legacyDemoNotice = true;
    candidate.legacyDemoPeriods = matches.periods.map(function (p) { return demoMatchKey(p); });
    candidate.legacyDemoLogs = matches.logs.slice();
  }
  if (candidate.schemaVersion !== 2) { candidate.schemaVersion = 2; changed = true; }
  return candidate;
}
/* ---------- Migrazione dati (schemaVersion) ----------
   Struttura pronta per evoluzioni future del formato: migrate(from, to)
   crea prima una copia di sicurezza interna dei dati esistenti sul
   dispositivo (IndexedDB/localStorage del browser, mai inviata) e poi
   applica i passaggi necessari conservando i dati. Oggi lo schema e' 2
   e non serve alcuna migrazione oltre alla pulizia legacy esistente. */
function migrate(from, to) {
  if (!state || typeof state !== "object") return state;
  var fromV = (typeof from === "number" && isFinite(from)) ? from : (state.schemaVersion || 1);
  var toV = (typeof to === "number" && isFinite(to)) ? to : SCHEMA_VERSION;
  if (fromV >= toV) { state.schemaVersion = toV; return state; }
  /* Copia di sicurezza PRIMA di toccare qualsiasi cosa: solo sulla chiave
     dedicata phecFro.preMigrationBackup, mai nello stato canonico, mai
     inviata. Se IndexedDB e' gia' la memoria, il salvataggio periodico
     (save()/repoLoad) resta l'unica scrittura dello stato corrente. */
  try {
    var backup = {
      app: "PhecFro",
      schemaVersion: fromV,
      exportedAt: new Date().toISOString(),
      state: JSON.parse(JSON.stringify(state))
    };
    try { localStorage.setItem("phecFro.preMigrationBackup", JSON.stringify(backup)); } catch (e) { /* ignore */ }
  } catch (e) { /* backup interno best-effort: la migrazione continua con i dati in memoria */ }
  if (toV >= 2 && fromV < 2) {
    /* Nessun cambio di formato tra schema 1 e 2 oltre alla pulizia legacy
       gia' gestita da migrateLegacyDemoState: qui si aggiorna solo il
       numero, conservando periodi, log, impostazioni e profilo. */
  }
  state.schemaVersion = toV;
  return state;
}
function removeDemoEntriesNow() {
  var matches = demoMatches && demoMatches.periods ? demoMatches : demoMatchesIn(state);
  if ((!matches.periods || !matches.periods.length) && (!matches.logs || !matches.logs.length) && Array.isArray(state.legacyDemoPeriods) && state.legacyDemoPeriods.length) {
    matches = {
      periods: state.legacyDemoPeriods.map(function (k) { var parts = String(k).split("|"); return { start: parts[0], end: parts[1] }; }),
      logs: (Array.isArray(state.legacyDemoLogs) ? state.legacyDemoLogs.slice() : [])
    };
  }
  var periodKeys = {};
  matches.periods.forEach(function (p) { periodKeys[demoMatchKey(p)] = true; });
  var logDates = {};
  matches.logs.forEach(function (d) { logDates[d] = true; });
  state.periods = state.periods.filter(function (p) { return !periodKeys[demoMatchKey(p)]; });
  Object.keys(logDates).forEach(function (d) { delete state.logs[d]; });
  delete state.legacyDemoNotice;
  delete state.legacyDemoPeriods;
  delete state.legacyDemoLogs;
  state.schemaVersion = 2;
  if (demoMigrationVersion === 1) demoMigrationVersion = 2;
  demoNoticePending = false;
  demoMatches = [];
  save();
  syncSettingsControls(); rerenderAll(); renderPeriodList(); renderBackupMeta(); renderDailyBanner();
  toast("Dati di esempio eliminati. I tuoi dati restano invariati.");
  var notice = $("#legacyDemoNotice");
  if (notice) notice.hidden = true;
}
/* Impostazioni promemoria Capacitor: normalizzazione difensiva per stati
   legacy/backup senza i nuovi campi (non rompe il formato backup). */
function normalizeSettings() {
  if (!state.settings || typeof state.settings !== "object") state.settings = {};
  var s = state.settings;
  if (typeof s.fertile !== "boolean") s.fertile = false;
  if (typeof s.dailyTime !== "string" || !/^\d{1,2}:\d{2}$/.test(s.dailyTime)) s.dailyTime = "20:30";
  if (s.theme !== "light" && s.theme !== "fuchsia" && s.theme !== "dark") s.theme = "light";
}
state = migrateLegacyDemoState(state);
migrate((state && typeof state.schemaVersion === "number") ? state.schemaVersion : 1, SCHEMA_VERSION);
normalizeSettings();
/* IndexedDB e' la memoria canonica (src/storage/cycleRepository.js);
   localStorage resta solo come migrazione una tantum e come riserva.
   Al caricamento, se IndexedDB ha uno stato, sostituisce quello in memoria
   e aggiorna le schermate gia' disegnate. */
var repo = (typeof cycleRepository !== "undefined") ? cycleRepository : null;
function repoReady() { return !!(repo && typeof repo.loadState === "function"); }
function isLegacyState(s) { return !!(s && s.periods && s.settings && s.profile); }
function repoLoad() {
  if (!repoReady()) return Promise.resolve(state);
  var usedFallback = false;
  var lsHasRealState = false;
  try {
    var rawLs = localStorage.getItem(KEY);
    if (rawLs) {
      var parsedLs = JSON.parse(rawLs);
      if (parsedLs && typeof parsedLs === "object" && !isEmptySkeleton(parsedLs)) lsHasRealState = true;
    }
  } catch (e) { /* ignore */ }
  return repo.loadState(function () { usedFallback = true; return state; }).then(function (loaded) {
    if (!isLegacyState(loaded)) loaded = state;
    else if (!usedFallback && !isEmptySkeleton(loaded)) bootHadStored = true;
    /* A real legacy localStorage state (e.g. an older install not yet migrated,
       or a hand-restored snapshot) must win over a mere empty skeleton left in
       IndexedDB by a previous first-run boot: only then can the demo
       migration actually see and clean the legacy data. A skeleton never
       overrides anything. */
    if (lsHasRealState && isEmptySkeleton(loaded) && !isEmptySkeleton(state)) loaded = state;
    state = migrateLegacyDemoState(loaded);
    migrate((state && typeof state.schemaVersion === "number") ? state.schemaVersion : 1, SCHEMA_VERSION);
    return save().then(function () { return state; });
  }).catch(function () { return state; });
}
function rerenderAll() {
  try { if (typeof renderToday === "function") renderToday(); } catch (e) { /* noop */ }
  try { if (typeof renderProfile === "function") renderProfile(); } catch (e) { /* noop */ }
  try { if (typeof renderCalendar === "function") renderCalendar(); } catch (e) { /* noop */ }
  try { if (typeof renderDiary === "function") renderDiary(); } catch (e) { /* noop */ }
}
function syncSettingsControls() {
  var d = $("#setDailyReminder"), p = $("#setPreCycle"), s = $("#setSymptomReminder"), f = $("#setFertileReminder"), t = $("#setDailyTime");
  if (d) d.checked = !!state.settings.daily;
  if (p) p.checked = !!state.settings.preCycle;
  if (s) s.checked = !!state.settings.symptom;
  if (f) f.checked = !!state.settings.fertile;
  if (t) t.value = state.settings.dailyTime || "20:30";
  var icsT = $("#icsTime");
  if (icsT) icsT.value = state.settings.dailyTime || "20:30";
  if (typeof applyTheme === "function") applyTheme(currentTheme());
}
var viewDate = todayISO();
var logDate = todayISO();
var draft = {};
var draftDirty = false;
var draftDate = null;
var selectedCalDay = todayISO();
var calCenter = todayISO().slice(0, 7) + "-01";
var saveInFlight = null;
function save() {
  if (dataWiped) return Promise.resolve();
  var snapshot = state;
  function toIDB() {
    if (!repoReady()) return Promise.resolve();
    return repo.saveState(snapshot).then(function () { return null; }, function () {
      try {
        if (!save._warned) {
          save._warned = true;
          toast("Salvataggio sul dispositivo non riuscito: controlla lo spazio e fai un backup.");
        }
      } catch (e) { /* noop */ }
      return null;
    });
  }
  if (saveInFlight) {
    // Coalesce rapid saves: run once more with the latest snapshot.
    saveInFlight = saveInFlight.then(toIDB, toIDB);
    return saveInFlight;
  }
  saveInFlight = toIDB().then(function () {
    saveInFlight = null;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  });
  return saveInFlight;
}

/* ---------- cycle maths ---------- */
function sortedPeriods() { return state.periods.slice().sort(function (a, b) { return a.start.localeCompare(b.start); }); }
function intervals() {
  var p = sortedPeriods(), out = [], i;
  for (i = 1; i < p.length; i++) out.push(diffDays(p[i - 1].start, p[i].start));
  return out;
}
function stats() {
  var iv = intervals();
  var durations = sortedPeriods().map(function (p) { return diffDays(p.start, p.end) + 1; });
  function avg(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  var cycleLen = state.profile.cycleLen;
  var source = "personalizzato";
  if (!cycleLen) {
    var v = iv.length >= 3 ? median(iv) : avg(iv);
    cycleLen = v ? Math.round(v) : 28;
    source = iv.length ? "dai tuoi cicli registrati" : "valore standard 28 giorni";
  }
  var medDur = median(durations);
  var periodLen = medDur ? Math.round(medDur) : 5;
  var regularity = "Da completare";
  if (iv.length >= 2) {
    var range = Math.max.apply(null, iv) - Math.min.apply(null, iv);
    regularity = range <= 4 ? "Regolare" : (range <= 8 ? "Abbastanza regolare" : "Variabile");
  }
  return { intervals: iv, durations: durations, avgCycle: iv.length ? avg(iv) : null, cycleLen: cycleLen, periodLen: periodLen, regularity: regularity, source: source, count: sortedPeriods().length };
}
function lastStart() { var p = sortedPeriods(); return p.length ? p[p.length - 1].start : null; }
function nextStart() { var ls = lastStart(), st = stats(); return ls ? isoOf(addDays(parseISO(ls), st.cycleLen)) : null; }
function predictedStarts(upToISO) {
  var out = [], s = nextStart(), st = stats(), guard = 0;
  while (s && s <= upToISO && guard++ < 36) { out.push(s); s = isoOf(addDays(parseISO(s), st.cycleLen)); }
  return out;
}
/* Date per i promemoria locali (solo lettura delle stime già calcolate):
   prossimo inizio previsto >= oggi; finestra fertile = ovulazione stimata
   (prossimo inizio -14) meno 5 giorni, come dayInfo(). */
function reminderForecast() {
  var today = todayISO();
  var ns = nextStart();
  if (ns && ns < today) {
    var preds = predictedStarts(isoOf(addDays(parseISO(today), 60)));
    ns = preds.length ? preds[0] : null;
    if (ns && ns < today) ns = null;
  }
  if (!ns) return { nextPeriodStart: null, fertileStart: null };
  var ov = isoOf(addDays(parseISO(ns), -14));
  return { nextPeriodStart: ns, fertileStart: isoOf(addDays(parseISO(ov), -5)) };
}
function refreshReminders() {
  try {
    var ns = (typeof notificationService !== "undefined") ? notificationService : null;
    if (!ns || typeof ns.scheduleReminders !== "function" || !ns.isNative()) return;
    var f = reminderForecast();
    ns.scheduleReminders({
      settings: state.settings,
      nextPeriodStart: f.nextPeriodStart,
      fertileStart: f.fertileStart
    });
  } catch (e) { /* promemoria mai bloccanti per l'UI */ }
}
function inRange(iso, a, b) { return iso >= a && iso <= b; }
function dayInfo(iso) {
  var st = stats();
  var actual = null;
  sortedPeriods().forEach(function (p) { if (inRange(iso, p.start, p.end)) actual = p; });
  var preds = predictedStarts(isoOf(addDays(parseISO(iso), st.cycleLen + 40)));
  var predPeriod = null;
  preds.forEach(function (s) { if (inRange(iso, s, isoOf(addDays(parseISO(s), st.periodLen - 1)))) predPeriod = s; });
  var info = { isPeriod: !!actual, isPredicted: !!predPeriod, isFertile: false, isOvulation: false, cycleDay: null, phase: "—" };
  var starts = sortedPeriods().map(function (p) { return p.start; }).concat(preds).sort();
  var cStart = null, nStart = null;
  starts.forEach(function (s) { if (s <= iso) cStart = s; if (s > iso && !nStart) nStart = s; });
  if (cStart) info.cycleDay = diffDays(cStart, iso) + 1;
  if (nStart) {
    var ov = isoOf(addDays(parseISO(nStart), -14));
    info.isOvulation = iso === ov;
    info.isFertile = inRange(iso, isoOf(addDays(parseISO(ov), -5)), isoOf(addDays(parseISO(ov), 1)));
    info.ovulation = ov;
  }
  if (actual) info.phase = "Periodo";
  else if (predPeriod) info.phase = "Ciclo previsto";
  else if (info.isOvulation) info.phase = "Ovulazione (stima)";
  else if (info.isFertile) info.phase = "Finestra fertile";
  else if (info.ovulation && iso < info.ovulation) info.phase = "Fase follicolare";
  else if (info.ovulation) info.phase = "Fase luteale";
  return info;
}
var PHASE_TEXT = {
  "Periodo": "Giorni di ciclo: riposo, calore e idratazione possono aiutare. Se il dolore e' forte o insolito, parlane con un professionista sanitario.",
  "Ciclo previsto": "Il prossimo ciclo e' previsto in questa finestra in base alla tua media personale.",
  "Ovulazione (stima)": "L'ovulazione e' stimata per oggi: e' il picco della finestra fertile. La stima puo' spostarsi di qualche giorno.",
  "Finestra fertile": "Sei nella finestra fertile stimata: la probabilita' di concepimento e' piu' alta in questi giorni.",
  "Fase follicolare": "Dopo il ciclo gli estrogeni salgono: energia e concentrazione tendono a crescere. Buon momento per iniziare nuove abitudini.",
  "Fase luteale": "Dopo l'ovulazione il progesterone sale: possono comparire gonfiore, fame e sensibilita'. La stima del prossimo ciclo si avvicina."
};

/* ---------- content ---------- */
var ARTICLES = [
  { id: "a1", title: "Capire le fasi del tuo ciclo in 28 giorni (e oltre)", kind: "article", mins: 6, grad: "linear-gradient(150deg,#ff5a8a,#ff8f5a)", tags: ["Periodo", "Fase follicolare", "Fase luteale"], body: ["Ogni ciclo ha quattro fasi: mestruale, follicolare, ovulatoria e luteale. Le durate variano da persona a persona: per questo le stime di PhecFro usano la media dei tuoi cicli registrati, non un numero fisso.", "In breve: il ciclo inizia il primo giorno di flusso. L'ovulazione arriva circa 14 giorni prima del ciclo successivo (fase luteale), e la finestra fertile comprende i 5 giorni precedenti e il giorno dell'ovulazione."], callout: "PhecFro stima l'ovulazione sottraendo 14 giorni dall'inizio previsto del prossimo ciclo." },
  { id: "a2", title: "Crampi: cosa sono e quando preoccuparsi", kind: "article", mins: 5, grad: "linear-gradient(150deg,#8b6fe8,#4aa8e0)", body: ["I crampi sono contrazioni dell'utero che aiutano a espellere il rivestimento uterino. Calore locale, movimento dolce e riposo aiutano molte persone.", "Se il dolore e' improvviso, molto intenso, o diverso dal solito, e' meglio rivolgersi a un professionista sanitario."], callout: "Registra i crampi nel log: nei report vedrai quanto spesso ricorrono." },
  { id: "a3", title: "La finestra fertile, spiegata bene", kind: "video", mins: 4, grad: "linear-gradient(150deg,#4aa8e0,#2f9e6e)", body: ["Video dimostrativo: come si costruisce la finestra fertile a partire dalla durata media del ciclo e dalla fase luteale di circa 14 giorni.", "Gli spermatozoi possono sopravvivere fino a 5 giorni, l'ovulo circa 24 ore: per questo la finestra fertile stimata va da 5 giorni prima dell'ovulazione a 1 giorno dopo."], callout: "E' una stima statistica, non un metodo contraccettivo ne' diagnostico." },
  { id: "a4", title: "Guida: personalizzare le tue previsioni", kind: "guide", mins: 3, grad: "linear-gradient(150deg,#ff8f5a,#e8436f)", body: ["Aggiungi ogni ciclo da Edit period dates: bastano inizio e fine. Dopo almeno 2-3 cicli, PhecFro usa la mediana delle durate registrate, piu' robusta della media quando un ciclo e' fuori linea.", "Puoi anche impostare a mano la durata media nel Profilo: varra' finche' non registrerai nuovi cicli."], callout: "Modifica le date passate in qualsiasi momento: le previsioni si ricalcolano subito." },
  { id: "a5", title: "Sonno e ciclo: perche' dormiamo peggio in fase luteale", kind: "article", mins: 7, grad: "linear-gradient(150deg,#5b43b8,#ff5a8a)", tags: ["Fase luteale"], body: ["Il progesterone della fase luteale alza la temperatura corporea e puo' frammentare il sonno. Tenere regolare l'orario di sveglia aiuta piu' di lunghi dormi nel weekend.", "Nel log trovi Sleep: confronta le ore registrate con la fase del ciclo nei report."], callout: "Obiettivo pratico: stessa ora di sveglia anche nel weekend." },
  { id: "a6", title: "Idratazione e gonfiore: i rimedi semplici", kind: "video", mins: 3, grad: "linear-gradient(150deg,#4aa8e0,#8b6fe8)", tags: ["Fase luteale", "Periodo"], body: ["Bere regolarmente durante la giornata, ridurre il sale e muoversi qualche minuto dopo i pasti aiuta a gestire la sensazione di gonfiore.", "Registra Water nel log per vedere se il gonfiore cala nei giorni in cui bevi di piu'."], callout: "Segno pratico: urina di colore giallo pallido." },
  { id: "a7", title: "Umore e ormoni: cosa succede nel cervello", kind: "article", mins: 8, grad: "linear-gradient(150deg,#ff8f5a,#8b6fe8)", tags: ["Fase follicolare", "Fase luteale"], body: ["Estrogeni e progesterone modulano serotonina e sonno: molte persone notano cali di umore in fase luteale tardiva. Non e' solo nella tua testa: e' misurabile nei dati che registri.", "Il report Umore negli ultimi 14 giorni ti aiuta a vedere il pattern."], callout: "Se i cali sono persistenti e invalidanti, parlane con un professionista." },
  { id: "a8", title: "Video corso lampo: leggere il tuo calendario", kind: "video", mins: 5, grad: "linear-gradient(150deg,#2f9e6e,#4aa8e0)", body: ["Cerchio rosa pieno: giorni di ciclo registrati. Azzurro: finestra fertile stimata. Cerchio tratteggiato azzurro: giorno stimato dell'ovulazione. Rosa chiaro tratteggiato: prossimo ciclo previsto.", "Tocca un giorno per vedere fase, stime e il tuo log di quel giorno."], callout: "Il pulsante flottante Edit period dates modifica le date da ovunque tu sia." },
  { id: "a9", title: "Perdite vaginali: guida alle variazioni normali", kind: "guide", mins: 6, grad: "linear-gradient(150deg,#e8436f,#4aa8e0)", body: ["Le perdite cambiano consistenza durante il ciclo: piu' acquose e trasparenti vicino all'ovulazione, piu' cremose in fase luteale. E' un segnale utile, non un problema.", "Cambiamenti improvvisi di colore, odore o quantita' meritano una visita di controllo."], callout: "Registra le perdite nel log per seguire il tuo pattern." }
];
var KIND_LABEL = { article: "Articolo", video: "Video", guide: "Guida" };

/* ---------- log schema ---------- */
var LOG_ROWS = [
  { id: "weight", title: "Weight", sub: "Peso in kg", color: "#4aa8e0", icon: "scale", type: "stepper", unit: "kg", min: 30, max: 200, step: 0.5, def: 58 },
  { id: "sleep", title: "Sleep", sub: "Ore di sonno", color: "#5b43b8", icon: "moon", type: "stepper", unit: "ore", min: 0, max: 16, step: 0.5, def: 7 },
  { id: "water", title: "Water", sub: "Bicchieri di acqua", color: "#2f9e6e", icon: "droplet", type: "stepper", unit: "bicchieri", min: 0, max: 16, step: 1, def: 6 },
  { id: "activity", title: "Physical Activity", sub: "Movimento di oggi", color: "#ff8f5a", icon: "pulse", type: "chips", options: ["Nessuna", "Passeggiata", "Corsa", "Palestra", "Yoga", "Sport"] },
  { id: "sex", title: "Sex and Sex Drive", sub: "Sfera sessuale", color: "#ff5a8a", icon: "venus", type: "double", options: ["Nessuno", "Solo", "Con partner"], drive: ["Basso", "Medio", "Alto"] },
  { id: "mood", title: "Mood", sub: "Come ti senti", color: "#ff8f5a", icon: "smile", type: "mood", options: [{ v: 1, t: "Pessimo" }, { v: 2, t: "Basso" }, { v: 3, t: "Neutro" }, { v: 4, t: "Buono" }, { v: 5, t: "Ottimo" }] },
  { id: "symptoms", title: "Symptoms", sub: "Tocca tutti quelli presenti", color: "#8b6fe8", icon: "cross", type: "multi", options: ["Cramps", "Mal di testa", "Mal di schiena", "Gonfiore", "Acne", "Stanchezza", "Nausea", "Sensibilita seno"] },
  { id: "discharge", title: "Vaginal Discharge", sub: "Perdite di oggi", color: "#4aa8e0", icon: "waves", type: "chips", options: ["Assente", "Scarsa", "Cremosa", "Acquosa", "Chiara elastica", "Spotting"] },
  { id: "periodFlow", title: "Flusso mestruale", sub: "Solo nei giorni di ciclo", color: "#e8436f", icon: "heart", type: "chips", options: ["Assente", "Flusso leggero", "Flusso medio", "Flusso abbondante"] }
];
function emptyLog() { return { symptoms: [] }; }
function moodLabel(v) {
  var row = LOG_ROWS.filter(function (r) { return r.id === "mood"; })[0];
  var found = row.options.filter(function (o) { return o.v === v; })[0];
  return found ? found.t : "";
}

/* ---------- navigation ---------- */
var SCREENS = ["today", "calendar", "log", "diary", "profile"];
function go(name) {
  SCREENS.forEach(function (s) { $("#screen-" + s).classList.toggle("active", s === name); });
  $$(".nav-item").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-go") === name); });
  var titles = { today: "Today", calendar: "Calendar", log: "Log symptoms", diary: "Diary", profile: "Profilo & Report" };
  document.title = "PhecFro — " + (titles[name] || name);
  window.scrollTo(0, 0);
  if (name === "calendar") renderCalendar();
  if (name === "log") renderLog();
  if (name === "diary") renderDiary();
  if (name === "profile") renderProfile();
  if (name === "today") renderToday();
}
var toastTimer = null;
function toast(msg) {
  var t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
}

function hasAnyLogValue(log) {
  if (!log || typeof log !== "object") return false;
  if (Object.keys(log).length === 0) return false;
  return LOG_ROWS.some(function (r) { return !!diaryValueFor(r, log); }) || !!log.notes;
}
var DAILY_BANNER_KEY = "phecFro.dailyBannerDismissed";
function renderDailyBanner() {
  var b = $("#dailyBanner");
  if (!b) return;
  var today = todayISO();
  var dismissed = null;
  try { dismissed = localStorage.getItem(DAILY_BANNER_KEY); } catch (e) { /* ignore */ }
  var show = !hasAnyLogValue(state.logs[today]) && dismissed !== today;
  b.hidden = !show;
}

/* ---------- backup: ultimo export, promemoria periodico ---------- */
var BACKUP_LAST_KEY = "phecFro.lastBackupAt";
var BACKUP_REMIND_DAYS = 30;
function backupLastAt() {
  try {
    var raw = localStorage.getItem(BACKUP_LAST_KEY);
    if (!raw) return null;
    var d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  } catch (e) { return null; }
}
function renderBackupMeta() {
  var meta = $("#backupMeta"), rem = $("#backupReminder");
  var last = backupLastAt();
  if (meta) meta.textContent = last
    ? "Ultimo backup: " + last.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" })
      + " — " + last.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
    : "Nessun backup ancora: esporta una copia dei dati.";
  if (rem) {
    var stale = !last || (Date.now() - last.getTime() > BACKUP_REMIND_DAYS * 86400000);
    rem.hidden = !stale;
    rem.textContent = last
      ? "Promemoria: fai un backup — sono passati più di " + BACKUP_REMIND_DAYS + " giorni dall'ultimo."
      : "Promemoria: fai il primo backup per proteggere i tuoi dati.";
  }
}

/* ---------- TODAY ---------- */
var diaryDate = todayISO();
function symIntensityMap(log) {
  var out = {};
  if (log && log.symptomIntensities && typeof log.symptomIntensities === "object") {
    Object.keys(log.symptomIntensities).forEach(function (k) {
      var v = Number(log.symptomIntensities[k]);
      if (isFinite(v)) out[k] = Math.min(5, Math.max(1, Math.round(v)));
    });
  }
  return out;
}
function symIntensityLabel(name, log) {
  var m = symIntensityMap(log);
  return m[name] != null ? " · intensità " + m[name] + "/5" : "";
}
function diaryValueFor(row, log) {
  var v = log[row.id];
  if (v == null || v === "") return "";
  if (row.type === "stepper") return v + " " + row.unit;
  if (row.type === "mood") return moodLabel(v);
  if (row.type === "multi") return v.length ? v.map(function (s) { return s + symIntensityLabel(s, log); }).join(", ") : "";
  if (row.type === "double") return [v, log.drive].filter(Boolean).join(" · ");
  return String(v);
}
function renderDiary() {
  var info = dayInfo(diaryDate);
  var isToday = diaryDate === todayISO();
  var d = parseISO(diaryDate);
  $("#diaryDate").textContent = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }) + (isToday ? " · Oggi" : "");
  $("#diarySub").textContent = fmt(diaryDate);
  $("#diaryNextBtn").disabled = isToday;
  var ns = nextStart();
  if (!lastStart()) {
    $("#diaryPhase").innerHTML = "<h2>Nessun ciclo registrato</h2><p>Registra il primo inizio: servono almeno 2 inizi per media e regolarità.</p>";
  } else {
  $("#diaryPhase").innerHTML = "<h2>" + info.phase + (info.cycleDay ? " · Giorno " + info.cycleDay : "") + "</h2>"
    + "<p>" + (PHASE_TEXT[info.phase] || "Registra un ciclo per personalizzare la review.") + "</p>"
    + (ns ? '<p style="margin-top:6px"><strong>Prossimo ciclo previsto:</strong> ' + fmt(ns) + "</p>" : "");
  }
  var log = state.logs[diaryDate] || {};
  var hasLog = Object.keys(log).length > 0 && LOG_ROWS.some(function (r) { return diaryValueFor(r, log); });
  $("#diaryEmpty").hidden = hasLog;
  $("#diaryRows").innerHTML = hasLog
    ? LOG_ROWS.filter(function (r) { return diaryValueFor(r, log); }).map(function (r) {
        return '<div class="log-row"><div style="display:flex;gap:12px;align-items:center">'
          + '<span class="log-ico" style="background:' + r.color + '">' + ico(r.icon) + "</span>"
          + '<span class="meta"><strong>' + r.title + '</strong><small>' + r.sub + '</small></span>'
          + '<span class="diary-val">' + diaryValueFor(r, log) + "</span></div></div>";
      }).join("")
    : "";
  var hasNotes = !!log.notes;
  $("#diaryNotesCard").hidden = !hasNotes;
  if (hasNotes) $("#diaryNotes").textContent = log.notes;
  $("#diaryMeta").textContent = hasLog ? "Diary — review del log salvato." : "Diary — giorno vuoto, ma puoi aprire il Log.";
}
function renderToday() {
  var st = stats();
  renderWeekStrip();
  var info = dayInfo(viewDate);
  var ns = nextStart(), ls = lastStart();
  var eyebrow = $("#heroEyebrow"), main = $("#heroMain"), sub = $("#heroSub"), phase = $("#heroPhase");
  var progress = 0;
  if (!ls) {
    eyebrow.textContent = "Benvenuta";
    main.textContent = "Ciao!";
    sub.textContent = "Registra il tuo primo ciclo per attivare le previsioni.";
    phase.textContent = "Tocca Log period e aggiungi inizio e fine dell'ultimo ciclo: da li' calcoleremo durata media, finestra fertile e prossimo ciclo.";
  } else if (info.isPeriod) {
    eyebrow.textContent = "Periodo";
    main.textContent = "Day " + info.cycleDay;
    var per = null;
    sortedPeriods().forEach(function (p) { if (inRange(viewDate, p.start, p.end)) per = p; });
    sub.textContent = "di ~" + st.periodLen + " giorni · " + fmt(per.start) + " – " + fmt(per.end);
    phase.textContent = PHASE_TEXT["Periodo"];
    progress = (info.cycleDay - 1) / Math.max(1, st.cycleLen);
  } else {
    var daysUntil = diffDays(viewDate, ns);
    eyebrow.textContent = info.phase;
    if (daysUntil > 0) {
      main.textContent = daysUntil === 1 ? "Domani" : String(daysUntil);
      sub.textContent = (daysUntil === 1 ? "" : "giorni ") + "al prossimo ciclo · " + fmt(ns);
    } else if (daysUntil === 0) {
      main.textContent = "Oggi";
      sub.textContent = "inizio ciclo previsto oggi (" + fmt(ns) + ")";
    } else {
      main.textContent = "+" + Math.abs(daysUntil);
      sub.textContent = "giorni di ritardo · previsto " + fmt(ns);
    }
    if (info.cycleDay && daysUntil >= 0) sub.textContent += " · giorno " + info.cycleDay;
    phase.textContent = PHASE_TEXT[info.phase] || "";
    progress = info.cycleDay ? (info.cycleDay - 1) / st.cycleLen : 0;
    if (info.ovulation) phase.textContent += " Ovulazione stimata: " + fmt(info.ovulation) + ".";
  }
  progress = Math.min(1, Math.max(0, progress));
  var C = 540.4;
  $("#ringFg").style.strokeDashoffset = String(C * (1 - progress));
  $("#ringFg").style.stroke = info.isPeriod ? "var(--pink)" : "var(--blue)";
  $("#todayLabel").textContent = fmt(viewDate);
  var log = state.logs[viewDate] || {};
  var bits = [];
  if (log.mood) bits.push("Mood: " + moodLabel(log.mood));
  if (log.symptoms && log.symptoms.length) bits.push(log.symptoms.map(function (s) { return s + symIntensityLabel(s, log); }).join(", "));
  if (log.activity) bits.push(log.activity);
  $("#todayLogSummary").textContent = bits.length ? bits.join(" · ") : "Come ti senti oggi? Aggiungi sintomi, umore e altro.";
  $("#expectText").textContent = PHASE_TEXT[info.phase] || "Registra un ciclo per vedere cosa aspettarti.";
  $("#cycleDayText").textContent = info.cycleDay
    ? "Giorno " + info.cycleDay + " · ciclo medio " + st.cycleLen + " giorni · prossimo ciclo " + fmt(ns)
    : (lastStart() ? "Registra un altro inizio per calcolare media e regolarità." : "Registra il primo ciclo per iniziare.");
  $("#moodCardText").textContent = log.mood
    ? "Oggi hai registrato: " + moodLabel(log.mood) + ". Continua cosi'."
    : "Prenditi un secondo per annotare come stai: aiuta a vedere i pattern.";
  renderHomeReports();
  renderDailyBanner();
}
function mondayOf(iso) { var d = parseISO(iso); var off = (d.getDay() + 6) % 7; return isoOf(addDays(d, -off)); }
function renderWeekStrip() {
  var mon = mondayOf(viewDate);
  var html = "";
  for (var i = 0; i < 7; i++) {
    var d = addDays(parseISO(mon), i), iso = isoOf(d), info = dayInfo(iso);
    var cls = ["day-cell", iso === todayISO() ? "today" : "", info.isPeriod ? "in-period" : "", iso === viewDate ? "selected" : ""].join(" ");
    html += '<button class="' + cls + '" data-day="' + iso + '" aria-label="' + DOW[i] + " " + fmt(iso) + '"><span class="dow">' + DOW[i] + '</span><span class="dom">' + d.getDate() + "</span></button>";
  }
  $("#weekStrip").innerHTML = html;
  $$("#weekStrip [data-day]").forEach(function (b) { b.addEventListener("click", function () { viewDate = b.getAttribute("data-day"); renderToday(); }); });
}

/* ---------- CALENDAR ---------- */
function monthStartOf(iso) { return iso.slice(0, 7) + "-01"; }
function shiftCalendarMonths(n) {
  var d = parseISO(calCenter);
  d.setMonth(d.getMonth() + n);
  calCenter = isoOf(d);
  var t = todayISO();
  var selected = parseISO(selectedCalDay);
  var viewMonth = new Date(selected.getFullYear(), selected.getMonth(), 1);
  var start = parseISO(calCenter).getTime();
  var end = new Date(parseISO(calCenter).getFullYear(), parseISO(calCenter).getMonth() + 1, 0).getTime();
  if (selected.getTime() < start || selected.getTime() > end) {
    selectedCalDay = isoOf(new Date(parseISO(calCenter).getFullYear(), parseISO(calCenter).getMonth(), Math.min(selected.getDate(), 28)));
  }
  renderCalendar();
}
function renderCalendar() {
  if (!/^\d{4}-\d{2}-01$/.test(calCenter)) calCenter = monthStartOf(todayISO());
  var center = parseISO(calCenter);
  var focus = parseISO(selectedCalDay);
  var focusMonthStart = new Date(focus.getFullYear(), focus.getMonth(), 1).getTime();
  var minDiff = 999;
  for (var off = -1; off <= 1; off++) {
    var cand = new Date(center.getFullYear(), center.getMonth() + off, 1).getTime();
    var diff = Math.abs(cand - focusMonthStart);
    if (diff < minDiff) minDiff = diff;
  }
  if (minDiff > 86400000 * 32) {
    calCenter = monthStartOf(selectedCalDay);
    center = parseISO(calCenter);
  }
  $("#calCenterLabel").textContent = center.toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  var from = new Date(center.getFullYear(), center.getMonth() - 1, 1);
  var to = new Date(center.getFullYear(), center.getMonth() + 2, 0);
  var html = "";
  var cur = new Date(from);
  while (cur <= to) {
    var y = cur.getFullYear(), m = cur.getMonth();
    var first = new Date(y, m, 1);
    var isCenter = y === center.getFullYear() && m === center.getMonth();
    var offset = (first.getDay() + 6) % 7;
    var daysIn = new Date(y, m + 1, 0).getDate();
    html += '<div class="month-block' + (isCenter ? " is-current-month" : "") + '"><div class="month-title">' + first.toLocaleDateString("it-IT", { month: "long", year: "numeric" }) + "</div>";
    html += '<div class="dow-row">' + DOW.map(function (d) { return "<span>" + d + "</span>"; }).join("") + '</div><div class="cal-grid">';
    for (var i = 0; i < offset; i++) html += '<div class="cal-day empty"><span class="num"></span></div>';
    for (var dnum = 1; dnum <= daysIn; dnum++) {
      var iso = isoOf(new Date(y, m, dnum));
      var info = dayInfo(iso);
      var hasLog = state.logs[iso] && Object.keys(state.logs[iso]).length > 0;
      var cls = ["cal-day",
        info.isPeriod ? "is-period" : "",
        (!info.isPeriod && info.isPredicted) ? "is-predicted" : "",
        (!info.isPeriod && info.isFertile && !info.isOvulation) ? "is-fertile" : "",
        info.isOvulation ? "is-ovulation" : "",
        iso === todayISO() ? "today" : "",
        iso === selectedCalDay ? "selected" : ""].join(" ");
      html += '<button class="' + cls + '" data-day="' + iso + '" aria-label="' + fmt(iso) + '"><span class="num">' + dnum + "</span>" + (hasLog ? '<span class="dot"></span>' : "") + "</button>";
    }
    html += "</div></div>";
    cur.setMonth(cur.getMonth() + 1);
  }
  $("#calendarMonths").innerHTML = html;
  $$("#calendarMonths [data-day]").forEach(function (b) { b.addEventListener("click", function () { selectedCalDay = b.getAttribute("data-day"); renderCalendar(); }); });
  renderDayDetail(selectedCalDay);
}
function logSummaryFor(iso) {
  var l = state.logs[iso]; if (!l) return [];
  var out = [];
  if (l.periodFlow) out.push(l.periodFlow);
  if (l.symptoms && l.symptoms.length) out.push("Sintomi: " + l.symptoms.map(function (s) { return s + symIntensityLabel(s, l); }).join(", "));
  if (l.mood) out.push("Mood: " + moodLabel(l.mood));
  if (l.activity && l.activity !== "Nessuna") out.push(l.activity);
  if (l.sleep != null) out.push("Sonno " + l.sleep + "h");
  if (l.water != null) out.push("Acqua " + l.water + " bicchieri");
  if (l.weight != null) out.push("Peso " + l.weight + " kg");
  if (l.sex) out.push("Sex: " + l.sex);
  if (l.discharge && l.discharge !== "Assente") out.push("Perdite: " + l.discharge);
  return out;
}
function renderDayDetail(iso) {
  var info = dayInfo(iso);
  var tags = [];
  if (info.isPeriod) tags.push('<span class="tag">Periodo registrato</span>');
  if (info.isPredicted) tags.push('<span class="tag">Ciclo previsto</span>');
  if (info.isFertile) tags.push('<span class="tag blue">Finestra fertile</span>');
  if (info.isOvulation) tags.push('<span class="tag blue">Ovulazione stimata</span>');
  logSummaryFor(iso).forEach(function (s) { tags.push('<span class="tag violet">' + s + "</span>"); });
  if (info.ovulation && !info.isPeriod) tags.push('<span class="tag peach">Ovulazione: ' + fmt(info.ovulation) + "</span>");
  var phaseLine = lastStart() ? "<p><strong>" + info.phase + "</strong>" + (info.cycleDay ? " · Giorno " + info.cycleDay + " del ciclo" : "") + "</p>" : "<p><strong>Nessun ciclo registrato</strong></p>";
  var phaseTextLine = lastStart() ? "<p>" + (PHASE_TEXT[info.phase] || "") + "</p>" : "<p>Registra almeno un inizio; per media e regolarità servono almeno 2 inizi registrati.</p>";
  $("#dayDetail").innerHTML =
    "<h3>" + fmt(iso) + (iso === todayISO() ? " · Oggi" : "") + "</h3>"
    + phaseLine
    + phaseTextLine
    + (tags.length ? '<div class="tags">' + tags.join("") + "</div>" : "")
    + '<button class="link-btn" id="detailOpenLog" style="margin-top:6px">Apri il log di questo giorno →</button><br>'
    + '<button class="link-btn" id="detailOpenDiary" style="margin-top:2px">Vedi nel Diary →</button>';
  $("#detailOpenLog").addEventListener("click", function () { logDate = iso; viewDate = iso; go("log"); });
  $("#detailOpenDiary").addEventListener("click", function () { diaryDate = iso; go("diary"); });
}

/* ---------- LOG ---------- */
function draftLoad() {
  if (draftDate !== logDate) {
    var saved = state.logs[logDate];
    draft = saved ? JSON.parse(JSON.stringify(saved)) : emptyLog();
    if (!Array.isArray(draft.symptoms)) draft.symptoms = [];
    if (draft.symptomIntensities && typeof draft.symptomIntensities === "object") {
      draft.symptomIntensities = symIntensityMap(draft);
    }
    draftDate = logDate;
  }
}
function rowValueLabel(row) {
  var v = draft[row.id];
  if (v == null || v === "") return "";
  if (row.type === "stepper") return v + " " + row.unit;
  if (row.type === "mood") return moodLabel(v);
  if (row.type === "multi") return v.length ? v.join(", ") : "";
  if (row.type === "double") return [v, draft.drive].filter(Boolean).join(" · ");
  return String(v);
}
function renderLogRow(row) {
  var control = "";
  if (row.type === "stepper") {
    control = '<div class="stepper"><button data-act="dec" data-row="' + row.id + '" aria-label="Diminuisci ' + row.title + '">−</button><span class="v">' + (rowValueLabel(row) || "—") + '</span><button data-act="inc" data-row="' + row.id + '" aria-label="Aumenta ' + row.title + '">+</button></div>';
  } else if (row.type === "chips" || row.type === "double") {
    control = '<div class="chips" style="margin-top:10px">' + row.options.map(function (o) {
      return '<button data-act="chip" data-row="' + row.id + '" data-val="' + o + '" class="' + (draft[row.id] === o ? "sel" : "") + '">' + o + "</button>";
    }).join("") + "</div>";
    if (row.type === "double") {
      control += '<div class="muted" style="font-size:12px;margin-top:8px">Desiderio (sex drive)</div><div class="chips" style="margin-top:4px">' + row.drive.map(function (o) {
        return '<button data-act="chip" data-row="drive" data-val="' + o + '" class="' + (draft.drive === o ? "sel" : "") + '">' + o + "</button>";
      }).join("") + "</div>";
    }
  } else if (row.type === "mood") {
    control = '<div class="chips" style="margin-top:10px">' + row.options.map(function (o) {
      return '<button data-act="chip" data-row="mood" data-val="' + o.v + '" class="' + (draft.mood === o.v ? "sel" : "") + '">' + o.t + "</button>";
    }).join("") + "</div>";
  } else if (row.type === "multi") {
    var ints = symIntensityMap(draft);
    control = '<div class="chips" style="margin-top:10px">' + row.options.map(function (o) {
      return '<button data-act="multi" data-row="symptoms" data-val="' + o + '" class="' + (((draft.symptoms || []).indexOf(o) >= 0) ? "sel" : "") + '">' + o + "</button>";
    }).join("") + "</div>";
    var picked = (draft.symptoms || []).map(function (s) {
      var v = ints[s] != null ? ints[s] : 3;
      return '<div class="sym-intensity"><span class="sym-intensity-name">' + s + '</span>'
        + '<input type="range" min="1" max="5" step="1" value="' + v + '" data-act="sym-intensity" data-row="symptoms" data-val="' + s + '" aria-label="Intensità di ' + s + '">'
        + '<span class="sym-intensity-val">' + v + "/5</span></div>";
    }).join("");
    if (picked) control += '<div class="sym-intensities">' + picked + "</div>";
  }
  var isStepper = row.type === "stepper";
  return '<div class="log-row"><div style="display:flex;gap:12px;align-items:center">'
    + '<span class="log-ico" style="background:' + row.color + '">' + ico(row.icon) + "</span>"
    + '<span class="meta"><strong>' + row.title + "</strong><small>" + row.sub + "</small></span>"
    + '<span class="val">' + (isStepper ? rowValueLabel(row) : "") + "</span>"
    + "</div>" + control + "</div>";
}
function renderLog() {
  draftLoad();
  $("#logDate").value = logDate;
  var d = parseISO(logDate);
  $("#logDateLabel").textContent = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })
    + (logDate === todayISO() ? " · Oggi" : (logDate > todayISO() ? " · Giorno futuro" : ""));
  $("#logNotes").value = draft.notes || "";
  $("#logRows").innerHTML = LOG_ROWS.map(renderLogRow).join("");
  $$("#logRows [data-act]").forEach(function (b) {
    b.addEventListener("click", function () {
      var rowId = b.getAttribute("data-row");
      var row = LOG_ROWS.filter(function (r) { return r.id === rowId; })[0] || { id: rowId };
      var act = b.getAttribute("data-act");
      if (act === "inc" || act === "dec") {
        var cur = draft[row.id] != null ? draft[row.id] : row.def;
        var v = cur + (act === "inc" ? row.step : -row.step);
        v = Math.round(Math.min(row.max, Math.max(row.min, v)) * 10) / 10;
        draft[row.id] = row.step < 1 ? v : Math.round(v);
      } else if (act === "chip") {
        var val = b.getAttribute("data-val");
        if (rowId === "mood") val = Number(val);
        if (draft[rowId] === val) delete draft[rowId]; else draft[rowId] = val;
      } else if (act === "multi") {
        var mv = b.getAttribute("data-val");
        var arr = draft.symptoms || [];
        if (!draft.symptomIntensities || typeof draft.symptomIntensities !== "object") draft.symptomIntensities = symIntensityMap(draft);
        if (arr.indexOf(mv) >= 0) {
          draft.symptoms = arr.filter(function (x) { return x !== mv; });
          delete draft.symptomIntensities[mv];
        } else {
          draft.symptoms = arr.concat([mv]);
          if (draft.symptomIntensities[mv] == null) draft.symptomIntensities[mv] = 3;
        }
      }
      renderLog();
      draftDirty = true;
    });
  });
  $$("#logRows [data-act=\"sym-intensity\"]").forEach(function (inp) {
    inp.addEventListener("input", function () {
      var name = inp.getAttribute("data-val");
      var v = Math.min(5, Math.max(1, Math.round(Number(inp.value) || 3)));
      if (!draft.symptomIntensities || typeof draft.symptomIntensities !== "object") draft.symptomIntensities = {};
      draft.symptomIntensities[name] = v;
      var val = inp.closest(".sym-intensity");
      if (val) {
        var badge = val.querySelector(".sym-intensity-val");
        if (badge) badge.textContent = v + "/5";
      }
      inp.setAttribute("value", String(v));
      draftDirty = true;
    });
  });
}
function saveLog() {
  var notes = $("#logNotes").value.replace(/^\s+|\s+$/g, "");
  draft.notes = notes || undefined;
  var picked = {};
  (draft.symptoms || []).forEach(function (s) { picked[s] = true; });
  var ints = symIntensityMap(draft);
  var cleanInts = {};
  (draft.symptoms || []).forEach(function (s) {
    cleanInts[s] = ints[s] != null ? ints[s] : 3;
  });
  if (Object.keys(cleanInts).length) draft.symptomIntensities = cleanInts; else delete draft.symptomIntensities;
  var clean = {};
  Object.keys(draft).forEach(function (k) {
    var v = draft[k];
    if (v === undefined || v === "" || v == null) return;
    if (k === "symptoms" && !v.length) return;
    clean[k] = v;
  });
  if (Object.keys(clean).length === 0) delete state.logs[logDate]; else state.logs[logDate] = clean;
  draftDirty = false;
  save();
  toast("Giornata salvata ✓");
  renderLog();
  renderDailyBanner();
}

/* ---------- ARTICLE READER (used from Today "For you") ---------- */
function openArticle(id) {
  var a = null;
  ARTICLES.forEach(function (x) { if (x.id === id) a = x; });
  if (!a) return;
  $("#articleKind").textContent = KIND_LABEL[a.kind] + " · " + a.mins + " min";
  $("#articleBody").innerHTML = "<h2>" + a.title + "</h2>"
    + '<div class="byline">Contenuto dimostrativo redatto a scopo di ricostruzione dell\u2019interfaccia. ' + (a.tags ? "Rilevante per: " + a.tags.join(", ") + "." : "") + "</div>"
    + a.body.map(function (p) { return "<p>" + p + "</p>"; }).join("")
    + '<div class="callout">' + a.callout + "</div>"
    + '<p style="font-size:13px;color:var(--muted)">Informazioni generali, non consigli medici. Per sintomi o dubbi rivolgiti a un professionista sanitario.</p>';
  openSheet("#articleSheet");
}

/* ---------- PROFILE / REPORTS ---------- */
function barRow(label, val, max, cls, valText) {
  var pct = max > 0 ? Math.max(3, Math.round((val / max) * 100)) : 0;
  return '<div class="bar-row"><span class="lbl">' + label + '</span><span class="bar-track"><span class="bar-fill ' + cls + '" style="display:block;width:' + pct + '%"></span></span><span class="val">' + valText + "</span></div>";
}
function reportEl(prefix, name) {
  var el = $("#" + prefix + name);
  if (!el && prefix) el = $("#" + prefix + name.charAt(0).toLowerCase() + name.slice(1));
  if (!el && !prefix) el = $("#" + name.charAt(0).toLowerCase() + name.slice(1));
  return el;
}
function renderReports(prefix, includeRecurrence) {
  var st = stats();
  var periods = sortedPeriods();
  reportEl(prefix, "StatAvgCycle").textContent = st.avgCycle ? Math.round(st.avgCycle) + " gg" : "—";
  reportEl(prefix, "StatRegularity").textContent = st.regularity === "Da completare" ? "—" : st.regularity;
  reportEl(prefix, "StatCycles").textContent = st.count;
  var cycleHTML, tableHTML;
  if (st.intervals.length) {
    var max = Math.max.apply(null, st.intervals.concat([st.cycleLen, 30]));
    cycleHTML = st.intervals.map(function (v, i) {
      return barRow("Ciclo " + (i + 1), v, max, v === st.cycleLen ? "blue" : "", v + " gg");
    }).join("") + '<p class="muted" style="font-size:12.5px;margin-top:6px">Media: ' + st.avgCycle.toFixed(1) + " giorni · Valore usato per le previsioni: " + st.cycleLen + " giorni (" + st.source + ").</p>";
    tableHTML = '<table class="mini"><tr><th>Ciclo</th><th>Inizio</th><th>Fine</th><th>Durata</th><th>Lunghezza</th></tr>'
      + periods.map(function (p, i) {
          return "<tr><td>" + (i + 1) + "</td><td>" + fmtShort(p.start) + "</td><td>" + fmtShort(p.end) + "</td><td>" + (diffDays(p.start, p.end) + 1) + " gg</td><td>" + (st.intervals[i] ? st.intervals[i] + " gg" : "—") + "</td></tr>";
        }).join("") + "</table>";
  } else if (periods.length === 0) {
    cycleHTML = '<p class="muted">Nessun ciclo registrato: aggiungi il primo inizio per calcolare media e regolarità.</p>';
    tableHTML = "";
  } else {
    var needed = Math.max(0, 2 - periods.length);
    cycleHTML = '<p class="muted">Servono almeno 2 inizi registrati per calcolare media e regolarità' + (needed ? " (manca " + needed + " inizio dal secondo ciclo)" : "") + '. Per ora le previsioni usano ' + st.cycleLen + " giorni (" + st.source + ").</p>";
    tableHTML = periods.length
      ? '<table class="mini"><tr><th>Ciclo</th><th>Inizio</th><th>Fine</th><th>Durata</th></tr>' + periods.map(function (p, i) {
          return "<tr><td>" + (i + 1) + "</td><td>" + fmtShort(p.start) + "</td><td>" + fmtShort(p.end) + "</td><td>" + (diffDays(p.start, p.end) + 1) + " gg</td></tr>";
        }).join("") + "</table>"
      : "";
  }
  reportEl(prefix, "CycleChart").innerHTML = cycleHTML;
  reportEl(prefix, "CycleTable").innerHTML = tableHTML;
  if (!includeRecurrence) return;
  var counts = {};
  var intensitySums = {};
  Object.keys(state.logs).forEach(function (k) {
    var lg = state.logs[k];
    var im = symIntensityMap(lg);
    (lg.symptoms || []).forEach(function (s) {
      counts[s] = (counts[s] || 0) + 1;
      intensitySums[s] = (intensitySums[s] || 0) + (im[s] != null ? im[s] : 3);
    });
  });
  var entries = Object.keys(counts).map(function (k) { return [k, counts[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
  reportEl(prefix, "SymptomChart").innerHTML = entries.length
    ? entries.map(function (e) {
        var avg = counts[e[0]] ? (intensitySums[e[0]] / counts[e[0]]) : 0;
        var avgTxt = avg ? " · media " + (Math.round(avg * 10) / 10) + "/5" : "";
        return barRow(e[0], e[1], entries[0][1], "violet", e[1] + (e[1] === 1 ? " volta" : " volte") + avgTxt);
      }).join("")
    : '<p class="muted">Nessun sintomo registrato ancora. Aggiungili dal log giornaliero.</p>';
  var moodHtml = "";
  for (var i = 13; i >= 0; i--) {
    var iso = isoOf(addDays(new Date(), -i));
    var l = state.logs[iso];
    var d = parseISO(iso);
    if (l && l.mood) moodHtml += barRow(d.getDate() + " " + MONTHS[d.getMonth()], l.mood, 5, "orange", moodLabel(l.mood));
  }
  reportEl(prefix, "MoodChart").innerHTML = moodHtml || '<p class="muted">Nessun umore registrato negli ultimi 14 giorni.</p>';
}
function renderHomeReports() { renderReports("home", false); }
function renderProfile() {
  var st = stats();
  $("#profileName").value = state.profile.name || "";
  $("#profileCycleLen").value = state.profile.cycleLen != null ? state.profile.cycleLen : (st.avgCycle ? Math.round(st.avgCycle) : "");
  $("#profileCalcNote").textContent = st.avgCycle
    ? "Calcolo attuale (" + st.cycleLen + " giorni) " + st.source + ". Modifica il valore per correggerlo a mano."
    : (state.profile.cycleLen != null
      ? "Durata media personalizzata: " + st.cycleLen + " giorni. Registra almeno 2 inizi per calcolare media e regolarit\u00e0 dai tuoi dati."
      : "Nessuna media calcolata: servono almeno 2 inizi registrati; le previsioni usano provvisoriamente " + st.cycleLen + " giorni (" + st.source + ").");
  renderReports("", true);
  if (typeof renderAnalyticsDashboard === "function") renderAnalyticsDashboard();
  var srDaily = $("#setDailyReminder"), srPre = $("#setPreCycle"), srSym = $("#setSymptomReminder");
  if (srDaily) srDaily.checked = !!state.settings.daily;
  if (srPre) srPre.checked = !!state.settings.preCycle;
  if (srSym) srSym.checked = !!state.settings.symptom;
  var srFertile = $("#setFertileReminder");
  if (srFertile) srFertile.checked = !!state.settings.fertile;
  var srTime = $("#setDailyTime");
  if (srTime) srTime.value = state.settings.dailyTime || "20:30";
  var icsTimeEl = $("#icsTime");
  if (icsTimeEl) icsTimeEl.value = state.settings.dailyTime || "20:30";
  renderAvatar();
}
function renderAvatar() {
  var initial = ((state.profile.name || "F").replace(/^\s+/, "").charAt(0) || "F").toUpperCase();
  $("#avatarInitial").textContent = initial;
  $("#profileAvatar").textContent = initial;
}

/* ---------- PERIOD SHEET ---------- */
function renderPeriodList() {
  var periods = sortedPeriods().slice().sort(function (a, b) { return b.start.localeCompare(a.start); });
  $("#periodList").innerHTML = periods.length
    ? periods.map(function (p) {
        return '<div class="period-row"><span class="dates">' + fmt(p.start) + " – " + fmt(p.end) + '</span><span class="len">' + (diffDays(p.start, p.end) + 1) + ' giorni</span><button class="del" data-del="' + p.start + "|" + p.end + '">Elimina</button></div>';
      }).join("")
    : '<p class="muted">Nessun ciclo registrato.</p>';
  $$("#periodList [data-del]").forEach(function (b) {
    b.addEventListener("click", function () {
      var parts = b.getAttribute("data-del").split("|");
      state.periods = state.periods.filter(function (p) { return !(p.start === parts[0] && p.end === parts[1]); });
      save(); renderPeriodList(); renderToday(); toast("Ciclo eliminato");
    });
  });
}
function openSheet(sel) { $(sel).hidden = false; document.body.style.overflow = "hidden"; }
function closeSheets() {
  $$(".sheet-backdrop").forEach(function (s) { s.hidden = true; });
  document.body.style.overflow = "";
  renderToday();
}

/* ---------- REPORT PDF CLINICO (100% client-side) ---------- */
function generateClinicalPdf() {
  var CR = (typeof clinicalReport !== "undefined") ? clinicalReport : null;
  var statusEl = $("#pdfStatus");
  function done(msg) { var s = $("#pdfStatus"); if (s) s.textContent = msg; toast(msg); }
  if (!CR || typeof analyticsInput !== "function") { done("Modulo di export non disponibile in questa pagina."); return; }
  var input = analyticsInput();
  var months = parseInt(($("#pdfMonths") || {}).value || "6", 10);
  var data = CR.prepareClinicalReportData(input.cycles, input.logs, {
    months: months,
    today: input.today,
    includeBbt: !!($("#pdfBbt") || {}).checked,
    includeAnomalies: !!($("#pdfAnomalies") || {}).checked,
    patientNotes: (($("#pdfNotes") || {}).value || "")
  });
  // snapshot dei grafici a 3x (1480px = 174mm utili a ~216 DPI effettivi)
  var images = {};
  if (data.cycleSeries.length >= 2) {
    var cc = CR.setupCanvas(1480, 620);
    CR.renderCycleChart(cc.c, data);
    images.cycleChart = CR.canvasToPngBytes(cc.c);
  }
  if (data.hasPainSeries) {
    var pc = CR.setupCanvas(1480, 620);
    CR.renderPainChart(pc.c, data);
    images.painChart = CR.canvasToPngBytes(pc.c);
  }
  CR.downloadReport(data, images).then(function () {
    done("Report PDF generato: Report_Ciclo_" + data.generatedAt + ".pdf");
  }).catch(function () {
    done("Impossibile generare il PDF: riprova o verifica lo spazio disponibile.");
  });
}

/* ---------- wiring ---------- */
function openPeriodSheet() {
  var ls = lastStart();
  var st = stats();
  $("#pStart").value = ls ? isoOf(addDays(parseISO(ls), st.cycleLen)) : todayISO();
  $("#pEnd").value = ls ? isoOf(addDays(parseISO(ls), st.cycleLen + st.periodLen - 1)) : todayISO();
  renderPeriodList();
  openSheet("#periodSheet");
}
function init() {
  $$("[data-ico]").forEach(function (el) { el.innerHTML = ico(el.getAttribute("data-ico")); });
  renderAvatar();
  $$("[data-go]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-go")); if (typeof closeMenusAndDrawer === "function" && b.closest && b.closest(".drawer-section")) closeMenusAndDrawer(); }); });

  /* --- Menu reali (drawer mobile; popover bottom-nav rimossi, vedi commento in index.html). --- */
  var menuButtons = $$(".menu-btn[aria-controls]").filter(function (b) { return document.getElementById(b.getAttribute("aria-controls")); });
  function closeMenus(exceptBtn) {
    menuButtons.forEach(function (b) {
      if (b === exceptBtn) return;
      var p = document.getElementById(b.getAttribute("aria-controls"));
      if (p) p.hidden = true;
      b.setAttribute("aria-expanded", "false");
    });
  }
  function toggleMenu(btn) {
    var panel = document.getElementById(btn.getAttribute("aria-controls"));
    if (!panel) return;
    var willOpen = panel.hidden;
    closeMenus(btn);
    panel.hidden = !willOpen;
    btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }
  menuButtons.forEach(function (btn) {
    btn.addEventListener("click", function (e) { e.stopPropagation(); toggleMenu(btn); });
  });
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest(".drawer-section")) closeMenus(null);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenus(null); });
  function closeMenusAndDrawer() {
    closeMenus(null);
  }
  function bindMenuAction(id, fn) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("click", function () { closeMenusAndDrawer(); fn(); });
  }
  function openPdfSheet() {
    var sh = $("#pdfSheet");
    if (sh) { sh.hidden = false; }
  }
  bindMenuAction("drawerPeriod", openPeriodSheet);
  bindMenuAction("drawerLog", function () { logDate = viewDate; go("log"); });
  bindMenuAction("drawerReport", openPdfSheet);
  bindMenuAction("drawerBackup", exportBackupNow);
  bindMenuAction("drawerMasterToday", function () { go("today"); });
  bindMenuAction("drawerMasterCalendar", function () { go("calendar"); });
  bindMenuAction("drawerMasterProfile", function () { go("profile"); });
  /* Pulsante header + drawer mobile rimossi su richiesta dell'utente (2026-12-13). */
  $("#calBtn").addEventListener("click", function () { selectedCalDay = viewDate; calCenter = monthStartOf(viewDate); go("calendar"); });
  $("#avatarBtn").addEventListener("click", function () { go("profile"); });
  $("#navPlus").addEventListener("click", function () { logDate = viewDate; go("log"); });
  $("#openLogBtn").addEventListener("click", function () { logDate = viewDate; go("log"); });
  $("#moodLogBtn").addEventListener("click", function () { logDate = viewDate; go("log"); });
  $("#logPeriodBtn").addEventListener("click", openPeriodSheet);
  $("#editDatesBtn").addEventListener("click", openPeriodSheet);
  $("#fabEdit").addEventListener("click", openPeriodSheet);
  $("#calTodayBtn").addEventListener("click", function () { selectedCalDay = todayISO(); viewDate = todayISO(); calCenter = monthStartOf(todayISO()); renderCalendar(); });
  $("#calPrevMonth").addEventListener("click", function () { shiftCalendarMonths(-1); });
  $("#calNextMonth").addEventListener("click", function () { shiftCalendarMonths(1); });
  $("#logDate").addEventListener("change", function (e) { if (e.target.value) { logDate = e.target.value; viewDate = e.target.value; renderLog(); } });
  $("#logPrev").addEventListener("click", function () { logDate = isoOf(addDays(parseISO(logDate), -1)); renderLog(); });
  $("#logNext").addEventListener("click", function () { logDate = isoOf(addDays(parseISO(logDate), 1)); renderLog(); });
  $("#saveLogBtn").addEventListener("click", saveLog);
  $("#logNotes").addEventListener("input", function (e) { draft.notes = e.target.value; draftDirty = true; });

  $("#diaryPrevBtn").addEventListener("click", function () { diaryDate = isoOf(addDays(parseISO(diaryDate), -1)); renderDiary(); });
  $("#diaryNextBtn").addEventListener("click", function () { if (diaryDate < todayISO()) { diaryDate = isoOf(addDays(parseISO(diaryDate), 1)); renderDiary(); } });
  $("#diaryOpenLogBtn").addEventListener("click", function () { logDate = diaryDate; viewDate = diaryDate; go("log"); });
  $("#profileName").addEventListener("input", function (e) { state.profile.name = e.target.value; save(); renderAvatar(); });
  $("#profileCycleLen").addEventListener("change", function (e) {
    var v = parseInt(e.target.value, 10);
    if (v >= 21 && v <= 45) { state.profile.cycleLen = v; save(); renderProfile(); toast("Durata media aggiornata: " + v + " giorni"); }
    else { e.target.value = stats().cycleLen; toast("Inserisci un valore tra 21 e 45 giorni"); }
  });
  function bindToggle(sel, key, msg) {
    $(sel).addEventListener("change", function (e) {
      state.settings[key] = e.target.checked;
      save();
      refreshReminders();
      toast(msg + (e.target.checked ? " attivato" : " disattivato"));
    });
  }
  bindToggle("#setDailyReminder", "daily", "Promemoria giornaliero");
  bindToggle("#setPreCycle", "preCycle", "Avviso pre-ciclo");
  bindToggle("#setSymptomReminder", "symptom", "Promemoria sintomi");
  bindToggle("#setFertileReminder", "fertile", "Promemoria finestra fertile");
  var dailyTimeEl = $("#setDailyTime");
  if (dailyTimeEl) dailyTimeEl.addEventListener("change", function (e) {
    var v = e.target.value || "20:30";
    if (/^\d{2}:\d{2}$/.test(v)) {
      state.settings.dailyTime = v;
      save();
      refreshReminders();
      var icsEl = $("#icsTime");
      if (icsEl) icsEl.value = v;
      toast("Ora promemoria aggiornata: " + v);
    }
  });

  function currentTheme() {
    var t = state.settings.theme;
    if (t === "dark") return "fuchsia";
    return (t === "fuchsia" || t === "light") ? t : "light";
  }
  function applyTheme(theme) {
    if (theme !== "dark" && theme !== "fuchsia") theme = "light";
    state.settings.theme = theme;
    document.body.classList.toggle("fuchsia", theme === "fuchsia");
    document.documentElement.classList.toggle("fuchsia", theme === "fuchsia");
    document.body.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("dark", theme === "dark");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#1d081c" : (theme === "fuchsia" ? "#fef1fa" : "#ff5a8a"));
    $$(".theme-btn").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-theme") === theme); });
    try {
      var shell = (typeof nativeShell !== "undefined") ? nativeShell : null;
      if (shell && shell.isNative && shell.isNative()) shell.setStatusBarTheme(theme);
    } catch (e) { /* status bar solo nativa */ }
  }
  applyTheme(currentTheme());
  $$(".theme-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-theme");
      applyTheme(t);
      save();
      toast(t === "dark" ? "Tema scuro attivato" : (t === "fuchsia" ? "Tema fucsia attivato" : "Tema chiaro attivato"));
    });
  });
  function backupName() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return "PhecFro-backup-" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + ".json";
  }
  function backupStatus(msg) {
    var el = $("#backupStatus");
    if (el) el.textContent = msg;
    toast(msg);
  }
  function downloadJsonBlob(text, name) {
    var blob = new Blob([text], { type: "application/json" });
    var fs = (typeof fileShare !== "undefined") ? fileShare : null;
    if (fs && typeof fs.downloadBlob === "function") return fs.downloadBlob(blob, name);
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    return Promise.resolve("downloaded");
  }
  function exportBackupNow() {
    save().then(function () {
      if (!repoReady()) { backupStatus("Archivio non disponibile in questa pagina."); return; }
      return repo.exportBackup();
    }).then(function (text) {
      if (!text) return;
      return downloadJsonBlob(text, backupName()).then(function () {
        try { localStorage.setItem(BACKUP_LAST_KEY, new Date().toISOString()); } catch (e) { /* ignore */ }
        renderBackupMeta();
        backupStatus("Backup esportato: " + backupName());
      });
    }).catch(function (e) { backupStatus("Esportazione non riuscita: " + (e && e.message ? e.message : e)); });
  }
  $("#exportBtn").addEventListener("click", exportBackupNow);
  var backupExportBtn = $("#backupExportBtn");
  if (backupExportBtn) backupExportBtn.addEventListener("click", exportBackupNow);
  var backupImportBtn = $("#backupImportBtn"), backupFile = $("#backupFile");
  if (backupImportBtn && backupFile) backupImportBtn.addEventListener("click", function () { backupFile.click(); });
  if (backupFile) backupFile.addEventListener("change", function () {
    var f = backupFile.files && backupFile.files[0];
    backupFile.value = "";
    if (!f) return;
    if (!repoReady()) { backupStatus("Archivio non disponibile in questa pagina."); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      var check = repo.validateBackup(text);
      if (!check.ok) { backupStatus("Backup non valido: " + check.errors.join(" ")); return; }
      if (!window.confirm("Ripristinare questo backup? I dati attuali verranno sostituiti.")) {
        backupStatus("Ripristino annullato."); return;
      }
      repo.importBackup(text, { mode: "replace" }).then(function (sum) {
        return repo.loadState(function () { return state; });
      }).then(function (loaded) {
        if (isLegacyState(loaded)) state = migrateLegacyDemoState(loaded, { fromImport: true });
        state.schemaVersion = 2;
        try { localStorage.setItem(BACKUP_LAST_KEY, new Date().toISOString()); } catch (e) { /* ignore */ }
        renderBackupMeta();
        syncSettingsControls(); rerenderAll();
        backupStatus("Backup ripristinato: " + "cicli e log aggiornati senza duplicati.");
        return save();
      }).catch(function (e) { backupStatus("Ripristino non riuscito: " + (e && e.message ? e.message : e)); });
    };
    reader.onerror = function () { backupStatus("Lettura del file non riuscita."); };
    reader.readAsText(f);
  });
  var pdfBtn = $("#exportPdfBtn");
  if (pdfBtn) pdfBtn.addEventListener("click", function () { openSheet("#pdfSheet"); });
  var dailyClose = $("#dailyBannerClose");
  if (dailyClose) dailyClose.addEventListener("click", function () {
    var b = $("#dailyBanner");
    if (b) b.hidden = true;
    try { localStorage.setItem(DAILY_BANNER_KEY, todayISO()); } catch (e) { /* ignore */ }
  });
  var dailyLogBtn = $("#dailyBannerLogBtn");
  if (dailyLogBtn) dailyLogBtn.addEventListener("click", function () { logDate = todayISO(); viewDate = todayISO(); go("log"); });
  function icsEscape(v) { return String(v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function icsLocalStamp(d) {
    function p2(n) { return n < 10 ? "0" + n : String(n); }
    return d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "T" + p2(d.getHours()) + p2(d.getMinutes()) + "00";
  }
  function icsUtcStamp(d) {
    function p2(n) { return n < 10 ? "0" + n : String(n); }
    return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + "T" + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + p2(d.getUTCSeconds()) + "Z";
  }
  function downloadDailyReminderIcs(timeValue) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(timeValue || "");
    if (!m) return Promise.reject(new Error("Orario non valido"));
    var hh = Math.min(23, Math.max(0, parseInt(m[1], 10)));
    var mm = Math.min(59, Math.max(0, parseInt(m[2], 10)));
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
    if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
    var end = new Date(start.getTime() + 5 * 60000);
    var stamp = icsUtcStamp(now);
    var uid = "phecFro-daily-" + stamp + "@phecFro.local";
    var lines = [
      "BEGIN:VCALENDAR",
      "PRODID:-//PhecFro//Promemoria giornaliero//IT",
      "VERSION:2.0",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:" + uid,
      "DTSTAMP:" + stamp,
      "DTSTART:" + icsLocalStamp(start),
      "DTEND:" + icsLocalStamp(end),
      "RRULE:FREQ=DAILY",
      "SUMMARY:" + icsEscape("Apri l'app"),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + icsEscape("Apri l'app"),
      "TRIGGER:RELATED=START;VALUE=DATE-TIME:" + icsLocalStamp(start),
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
      ""
    ];
    var icsText = lines.join("\r\n");
    var blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    var name = "phecFro-promemoria-giornaliero-" + pad(hh) + pad(mm) + ".ics";
    var fs = (typeof fileShare !== "undefined") ? fileShare : null;
    if (fs && typeof fs.downloadBlob === "function") return fs.downloadBlob(blob, name).then(function () { return name; });
    if (fs && typeof fs.saveOrShareFile === "function") return fs.saveOrShareFile(blob, name, "Apri l'app").then(function () { return name; });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    return Promise.resolve(name);
  }
  function downloadIcsNow() {
    var st = $("#icsStatus");
    var tv = $("#icsTime") ? $("#icsTime").value : (state.settings.dailyTime || "20:30");
    if (!/^\d{1,2}:\d{2}$/.test(tv || "")) {
      if (st) st.textContent = "Scegli un orario valido (formato 24h).";
      toast("Scegli un orario valido (formato 24h).");
      return;
    }
    var parts = tv.split(":");
    state.settings.dailyTime = pad(Math.min(23, Math.max(0, parseInt(parts[0], 10) || 0))) + ":" + pad(Math.min(59, Math.max(0, parseInt(parts[1], 10) || 0)));
    save();
    var dtEl = $("#setDailyTime");
    if (dtEl) dtEl.value = state.settings.dailyTime;
    downloadDailyReminderIcs(state.settings.dailyTime).then(function (name) {
      var msg = "File scaricato: " + name + ". Aprilo/importalo nel calendario: l'avviso suonerà ogni giorno alle " + state.settings.dailyTime + ".";
      if (st) st.textContent = msg;
      toast(msg);
    }).catch(function (e) {
      var msg = "Download non riuscito: " + (e && e.message ? e.message : e);
      if (st) st.textContent = msg;
      toast(msg);
    });
  }
  var icsBtn = $("#icsDownloadBtn");
  if (icsBtn) icsBtn.addEventListener("click", downloadIcsNow);
  var icsTimeInput = $("#icsTime");
  if (icsTimeInput) icsTimeInput.addEventListener("change", function (e) {
    var v = e.target.value || "";
    if (/^\d{2}:\d{2}$/.test(v)) {
      state.settings.dailyTime = v;
      save();
      refreshReminders();
      var dtEl = $("#setDailyTime");
      if (dtEl) dtEl.value = v;
      var st2 = $("#icsStatus");
      if (st2) st2.textContent = "Orario promemoria impostato: " + v + ". Scarica il file per aggiornare il calendario.";
    }
  });
  var pdfForm = $("#pdfForm");
  if (pdfForm) pdfForm.addEventListener("submit", function (e) { e.preventDefault(); generateClinicalPdf(); });
  var texBtn = $("#texDownloadBtn");
  if (texBtn) texBtn.addEventListener("click", function () {
    var CR = (typeof clinicalReport !== "undefined") ? clinicalReport : null;
    var statusEl = $("#pdfStatus");
    function doneTex(msg) { var st = $("#pdfStatus"); if (st) st.textContent = msg; toast(msg); }
    if (!CR || typeof CR.downloadLaTeXSource !== "function" || typeof analyticsInput !== "function") {
      doneTex("Modulo di export non disponibile in questa pagina."); return;
    }
    var input = analyticsInput();
    var months = parseInt(($("#pdfMonths") || {}).value || "6", 10);
    var data = CR.prepareClinicalReportData(input.cycles, input.logs, {
      months: months,
      today: input.today,
      includeBbt: !!($("#pdfBbt") || {}).checked,
      includeAnomalies: !!($("#pdfAnomalies") || {}).checked,
      patientNotes: (($("#pdfNotes") || {}).value || "")
    });
    CR.downloadLaTeXSource(data);
    doneTex("Sorgente LaTeX generata: Report_Ciclo_" + data.generatedAt + ".tex");
  });
  var eraseInput = $("#eraseConfirmInput");
  var eraseBtn = $("#eraseConfirmBtn");
  var eraseExportBtn = $("#eraseExportBtn");
  function syncEraseButton() {
    if (eraseBtn) eraseBtn.disabled = !(eraseInput && eraseInput.value === "CANCELLA");
  }
  $("#resetBtn").addEventListener("click", function () {
    if (dataWiped) return;
    if (eraseInput) eraseInput.value = "";
    syncEraseButton();
    openSheet("#eraseSheet");
  });
  if (eraseInput) eraseInput.addEventListener("input", syncEraseButton);
  if (eraseExportBtn) eraseExportBtn.addEventListener("click", function () { exportBackupNow(); });
  if (eraseBtn) eraseBtn.addEventListener("click", function () {
    if (!eraseInput || eraseInput.value !== "CANCELLA") return;
    dataWiped = true;
    var wipe = Promise.resolve();
    function clearLocal() {
      try { localStorage.clear(); } catch (e) { /* ignore */ }
    }
    function reloadFresh() {
      clearLocal();
      try { window.location.reload(); } catch (e) { /* ignore */ }
    }
    function clearIdbStores() {
      return new Promise(function (resolve) {
        var settled = false;
        function done() { if (!settled) { settled = true; resolve(); } }
        try {
          var request = indexedDB.deleteDatabase("phecFro");
          request.onsuccess = done;
          request.onerror = done;
          request.onblocked = function () {
            if (repoReady() && typeof repo.clearAll === "function") repo.clearAll().then(done, done);
            else done();
          };
          setTimeout(done, 2500);
        } catch (e) { done(); }
      });
    }
    if (eraseBtn) eraseBtn.disabled = true;
    if (repoReady() && typeof repo.clearAll === "function") {
      wipe = wipe.then(function () { return repo.clearAll(); }).catch(function () { return null; }).then(clearIdbStores);
    } else {
      wipe = wipe.then(clearIdbStores);
    }
    wipe.then(reloadFresh, reloadFresh);
  });
  var removeDemoBtn = $("#removeDemoBtn");
  if (removeDemoBtn) removeDemoBtn.addEventListener("click", removeDemoEntriesNow);
  var onboardState = { step: 0, total: 4 };
  function onboardingDoneFlag() {
    try { return !!localStorage.getItem("phecFro.onboardingDone"); } catch (e) { return false; }
  }
  function markOnboardingDone() {
    try { localStorage.setItem("phecFro.onboardingDone", "1"); } catch (e) { /* ignore */ }
  }
  function hasExistingArchive() {
    if (bootHadStored) return true;
    if (state && state.legacyDemoNotice) return true;
    if (state.periods && state.periods.length > 0) return true;
    if (state.logs && Object.keys(state.logs).length > 0) return true;
    return !!((state.profile && state.profile.name) || (state.profile && state.profile.cycleLen != null));
  }
  function renderOnboardingStep() {
    var sheet = $("#onboardingSheet");
    if (!sheet) return;
    var steps = $$(".onboard-step");
    steps.forEach(function (el, i) { el.hidden = i !== onboardState.step; });
    var counter = $("#onboardCounter");
    if (counter) counter.textContent = "Passo " + (onboardState.step + 1) + " di " + onboardState.total;
    var dots = $$(".onboard-dot");
    dots.forEach(function (el, i) { el.classList.toggle("active", i === onboardState.step); });
    var next = $("#onboardNextBtn");
    if (next) next.textContent = onboardState.step === onboardState.total - 1 ? "Termina" : "Avanti";
    var skip = $("#onboardSkipBtn");
    if (skip) skip.hidden = onboardState.step === onboardState.total - 1;
  }
  function closeOnboarding(saveFlag) {
    var sheet = $("#onboardingSheet");
    if (sheet) sheet.hidden = true;
    if (saveFlag) markOnboardingDone();
  }
  function maybeShowOnboarding() {
    if (onboardingDoneFlag() || hasExistingArchive()) return;
    var sheet = $("#onboardingSheet");
    if (!sheet) return;
    onboardState.step = 0;
    var fert = $("#onboardFertile");
    if (fert) fert.checked = !!state.settings.fertile;
    var time = $("#onboardDailyTime");
    if (time) time.value = state.settings.dailyTime || "20:30";
    renderOnboardingStep();
    sheet.hidden = false;
  }
  var onboardNext = $("#onboardNextBtn");
  if (onboardNext) onboardNext.addEventListener("click", function () {
    var time = $("#onboardDailyTime");
    var fert = $("#onboardFertile");
    if (time && /^\d{2}:\d{2}$/.test(time.value || "")) {
      state.settings.dailyTime = time.value;
      var icsEl = $("#icsTime");
      if (icsEl) icsEl.value = time.value;
      var setTime = $("#setDailyTime");
      if (setTime) setTime.value = time.value;
    }
    if (fert) {
      state.settings.fertile = !!fert.checked;
      var setFertile = $("#setFertileReminder");
      if (setFertile) setFertile.checked = !!fert.checked;
    }
    save(); refreshReminders();
    if (onboardState.step < onboardState.total - 1) {
      onboardState.step++;
      renderOnboardingStep();
    } else {
      closeOnboarding(true);
      toast("Benvenuto in PhecFro. I punti di partenza sono nelle schermate vuote.");
    }
  });
  var onboardSkip = $("#onboardSkipBtn");
  if (onboardSkip) onboardSkip.addEventListener("click", function () { closeOnboarding(true); });
  var onboardFinish = $("#onboardFinishBtn");
  if (onboardFinish) onboardFinish.addEventListener("click", function () { closeOnboarding(true); });
  renderDailyBanner();
  $$(".sheet-backdrop").forEach(function (bd) {
    bd.addEventListener("click", function (e) { if (e.target === bd) closeSheets(); });
  });
  $$("[data-close]").forEach(function (b) { b.addEventListener("click", closeSheets); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheets(); });
  $("#periodForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var s = $("#pStart").value, en = $("#pEnd").value;
    if (!s || !en) return;
    if (en < s) { toast("La fine deve essere dopo l'inizio"); return; }
    if (diffDays(s, en) + 1 > 12) { toast("Un ciclo di piu' di 12 giorni? Controlla le date"); return; }
    var overlap = state.periods.some(function (p) { return !(en < p.start || s > p.end); });
    if (overlap) { toast("Date gia' presenti: elimina prima quel ciclo"); return; }
    state.periods.push({ start: s, end: en });
    save(); renderPeriodList(); renderToday(); toast("Ciclo aggiunto ✓");
    e.target.reset();
  });
  renderToday();
  renderProfile();
  /* Stato canonico in IndexedDB: sostituisce lo stato locale appena arriva
     e ridisegna le schermate; salva lo stato iniziale se IndexedDB e' vuoto. */
  repoLoad().then(function () {
    syncSettingsControls(); rerenderAll(); renderDailyBanner();
    if (demoNoticePending) {
      var notice = $("#legacyDemoNotice");
      if (notice) notice.hidden = false;
    }
    maybeShowOnboarding();
  }, function () { /* noop */ });
  /* PWA: aggiornamento in-app senza server (solo GitHub Pages statico).
     Il nuovo worker resta in attesa: l'utente conferma con "Aggiorna ora"
     e solo allora la pagina invia SKIP_WAITING. Nessun dato dell'utente
     viene inviato: le uniche richieste sono version.json e sw.js. */
  try {
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      var updateState = {
        status: "checking", /* checking | uptodate | available | offline */
        latestVersion: null,
        lastCheckAt: null,
        registration: null,
        waitingWorker: null,
        reloading: false,
        bound: false
      };
      try {
        var lc = localStorage.getItem("phecFro.lastUpdateCheckAt");
        if (lc) updateState.lastCheckAt = Number(lc) || null;
      } catch (e) { /* ignore */ }
      function updateStatusText() {
        if (updateState.status === "available") return "Aggiornamento disponibile (versione " + (updateState.latestVersion || "—") + ")";
        if (updateState.status === "checking") return "Controllo in corso…";
        if (updateState.status === "offline") return "Offline: impossibile verificare";
        return "Aggiornata";
      }
      function renderUpdateInfo() {
        var ver = $("#appVersionValue"), st = $("#appUpdateStatus"), when = $("#appLastCheckValue");
        var btnUpd = $("#appUpdateNowBtn"), btnCheck = $("#appCheckUpdateBtn");
        if (ver) ver.textContent = APP_VERSION;
        if (st) st.textContent = updateStatusText();
        if (when) when.textContent = updateState.lastCheckAt
          ? new Date(updateState.lastCheckAt).toLocaleString("it-IT")
          : "Mai";
        if (btnUpd) btnUpd.hidden = updateState.status !== "available";
        if (btnCheck) {
          btnCheck.disabled = updateState.status === "checking";
          btnCheck.textContent = updateState.status === "checking" ? "Controllo in corso…" : "Controlla aggiornamenti";
        }
      }
      function showUpdateBanner() {
        var b = $("#updateBanner");
        if (!b) return;
        b.hidden = false;
        var now = $("#updateNowBtn");
        if (now) now.focus();
      }
      function hideUpdateBanner() {
        var b = $("#updateBanner");
        if (b) b.hidden = true;
      }
      function markUpdateAvailable(worker) {
        if (worker) updateState.waitingWorker = worker;
        updateState.status = "available";
        renderUpdateInfo();
        showUpdateBanner();
      }
      function hasUnsavedField() {
        try {
          if (typeof draftDirty !== "undefined" && draftDirty) return true;
          var a = document.activeElement;
          if (a && a !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName || "")) {
            var t = (a.type || "").toLowerCase();
            if (t === "file" || t === "checkbox" || t === "radio") return false;
            var v = (typeof a.value === "string") ? a.value : "";
            var dflt = (typeof a.defaultValue === "string") ? a.defaultValue : "";
            if (v !== dflt) return true;
          }
          return false;
        } catch (e) { return false; }
      }
      function confirmAndApplyUpdate() {
        var target = updateState.waitingWorker
          || (updateState.registration && updateState.registration.waiting);
        if (!target) {
          toast("Nessun aggiornamento pronto: riprova tra poco.");
          return;
        }
        if (hasUnsavedField()) {
          var proceed = false;
          try { proceed = window.confirm("Stai modificando un campo non ancora salvato. Salvare prima di aggiornare?\n\nOK = aggiorna comunque (le modifiche non salvate andranno perse)\nAnnulla = resta qui e salva prima"); } catch (e) { proceed = false; }
          if (!proceed) return;
        }
        try { target.postMessage({ type: "SKIP_WAITING" }); } catch (e) { /* noop */ }
      }
      window.__phecFroApplyUpdate = confirmAndApplyUpdate;
      function bindUpdateUI() {
        if (updateState.bound) return;
        updateState.bound = true;
        var nowBtn = $("#updateNowBtn"), laterBtn = $("#updateLaterBtn"), closeBtn = $("#updateBannerClose");
        if (nowBtn) nowBtn.addEventListener("click", confirmAndApplyUpdate);
        if (laterBtn) laterBtn.addEventListener("click", hideUpdateBanner);
        if (closeBtn) closeBtn.addEventListener("click", hideUpdateBanner);
        var checkBtn = $("#appCheckUpdateBtn"), updBtn = $("#appUpdateNowBtn");
        if (checkBtn) checkBtn.addEventListener("click", function () { checkForUpdate(true); });
        if (updBtn) updBtn.addEventListener("click", confirmAndApplyUpdate);
      }
      function checkForUpdate(force) {
        var reg = updateState.registration;
        updateState.status = "checking";
        renderUpdateInfo();
        if (typeof navigator.onLine === "boolean" && !navigator.onLine) {
          updateState.status = "offline";
          renderUpdateInfo();
          return Promise.resolve("offline");
        }
        if (!force && updateState.lastCheckAt && (Date.now() - updateState.lastCheckAt) < 6 * 60 * 60 * 1000) {
          updateState.status = updateState.waitingWorker ? "available" : "uptodate";
          renderUpdateInfo();
          return Promise.resolve(updateState.status);
        }
        var fetchPromise;
        try {
          /* Resolve version.json against document.baseURI, NOT location.href:
             on deep routes (/features/...) location.href would give
             /features/version.json (404), while baseURI is the app root the
             same way CSS/JS/manifest/SW already resolve. */
          fetchPromise = fetch(new URL("./version.json", document.baseURI).href, { cache: "no-store" });
        } catch (e) {
          updateState.status = "offline";
          renderUpdateInfo();
          return Promise.resolve("offline");
        }
        return fetchPromise.then(function (res) {
          if (res && res.ok) return res.json();
          /* Fallback (deep routes / stray <base>): resolve version.json
             relative to this script's own URL, i.e. the app root. */
          try {
            var selfUrl = (document.currentScript && document.currentScript.src)
              || (function () {
                var ss = document.querySelectorAll('script[src$="/app.js"]');
                return ss.length ? ss[ss.length - 1].src : null;
              })();
            if (selfUrl) {
              return fetch(new URL("./version.json", selfUrl).href, { cache: "no-store" })
                .then(function (r2) {
                  if (!r2 || !r2.ok) throw new Error("version.json non disponibile");
                  return r2.json();
                });
            }
          } catch (e2) { /* fall through to error below */ }
          throw new Error("version.json non disponibile");
        }).then(function (data) {
          updateState.lastCheckAt = Date.now();
          try { localStorage.setItem("phecFro.lastUpdateCheckAt", String(updateState.lastCheckAt)); } catch (e) { /* ignore */ }
          var latest = (data && typeof data.version === "string") ? data.version : null;
          updateState.latestVersion = latest;
          if (reg) {
            try {
              var upd = reg.update();
              if (upd && upd.catch) upd.catch(function () { /* offline handled above */ });
            } catch (e) { /* noop */ }
          }
          if (latest && latest !== APP_VERSION) {
            updateState.status = "available";
            renderUpdateInfo();
            showUpdateBanner();
            return "available";
          }
          if (!updateState.waitingWorker) updateState.status = "uptodate";
          renderUpdateInfo();
          return updateState.status;
        }).catch(function () {
          updateState.status = (typeof navigator.onLine === "boolean" && !navigator.onLine) ? "offline" : "uptodate";
          renderUpdateInfo();
          return updateState.status;
        });
      }
      window.__phecFroCheckUpdate = checkForUpdate;
      bindUpdateUI();
      renderUpdateInfo();
      var justUpdated = false;
      try { justUpdated = sessionStorage.getItem("phecFro.justUpdated") === "1"; } catch (e) { /* ignore */ }
      if (justUpdated) {
        try { sessionStorage.removeItem("phecFro.justUpdated"); } catch (e) { /* ignore */ }
        setTimeout(function () { toast("App aggiornata alla versione " + APP_VERSION); }, 600);
      }
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (reg) {
        updateState.registration = reg;
        var hadControllerNow = !!navigator.serviceWorker.controller;
        if (reg.waiting && hadControllerNow) markUpdateAvailable(reg.waiting);
        reg.addEventListener("updatefound", function () {
          var w = reg.installing;
          if (!w) return;
          w.addEventListener("statechange", function () {
            if (w.state === "installed" && navigator.serviceWorker.controller) {
              markUpdateAvailable(w);
            }
          });
        });
        checkForUpdate(false);
      }).catch(function () {
        updateState.status = (typeof navigator.onLine === "boolean" && !navigator.onLine) ? "offline" : "uptodate";
        renderUpdateInfo();
      });
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (!updateState.reloading) {
          updateState.reloading = true;
          try { sessionStorage.setItem("phecFro.justUpdated", "1"); } catch (e) { /* ignore */ }
          location.reload();
        }
      });
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) checkForUpdate(false);
      });
      /* Ritorno della connessione (es. app aperta offline e poi online):
         ricontrolla subito, forzando — l'utente e' tornato online ora,
         quindi il throttle di 6 ore non deve nascondere l'aggiornamento. */
      window.addEventListener("online", function () {
        checkForUpdate(true);
      });
    }
  } catch (e) { /* noop */ }
  /* Capacitor nativo: storage persistente, promemoria, back button e banner.
     In browser ogni chiamata è protetta e non produce errori. */
  try {
    var shellInit = (typeof nativeShell !== "undefined") ? nativeShell : null;
    if (shellInit && shellInit.isNative && shellInit.isNative()) {
      shellInit.requestPersistentStorage();
      shellInit.setStatusBarTheme(state.settings.theme || "light");
      shellInit.bindBackButton({
        hasOpenSheet: function () {
          return $$(".sheet-backdrop").some(function (s) { return !s.hidden; });
        },
        closeSheets: closeSheets,
        goToday: function () { go("today"); },
        currentScreen: function () {
          var active = $(".screen.active");
          return active ? active.id.replace("screen-", "") : "today";
        }
      });
      /* Permesso notifiche e primo scheduling solo dopo il primo rendering. */
      var nsInit = (typeof notificationService !== "undefined") ? notificationService : null;
      if (nsInit && nsInit.isNative && nsInit.isNative()) {
        nsInit.ensurePermission().then(function () { refreshReminders(); }, function () { /* noop */ });
      }
    }
    if (!deferredInstallPrompt && !pwaStandalone()) initInstallBanner();
  initPwa();
  renderBackupMeta();
  } catch (e) { /* guscio nativo mai bloccante */ }
}
init();
