"use strict";
/**
 * src/storage/cycleRepository.ts — IndexedDB storage layer (ES5 twin).
 *
 * Native IndexedDB wrapper (no external dependency, fully offline).
 * One database `phecFro` v1 with three stores:
 *   - `state`   : key "app"      -> the whole app state object
 *   - `cycles`  : key startDate  -> one period record each
 *   - `logs`    : key date (ISO) -> one daily log each
 * Cycles/logs are ALSO indexed per record so future per-item queries and a
 * native (Capacitor) storage adapter can reuse them without touching the UI.
 *
 * Public surface (window.cycleRepository):
 *   - loadState(fallback) / saveState(state)      async whole-state access
 *   - listCycles() / putCycle(cycle) / deleteCycle(start)
 *   - listLogs()   / putLog(date, log) / deleteLog(date)
 *   - exportBackup() -> Promise<string>           validated JSON text
 *   - importBackup(text, {mode}) -> Promise<summary>
 *       mode "merge" (default): upsert by key, never duplicates;
 *       mode "replace": clear cycles/logs first, then upsert.
 *   - validateBackup(text) -> {ok, errors}        schema check without writes
 *
 * Backward compatibility: the UI still keeps an in-memory `state`; this
 * repository is the persistence layer behind save()/load(), with a one-time
 * migration from the legacy localStorage key `flo-rebuild-v1`.
 */
var cycleRepository = (function () {
  var DB_NAME = "phecFro";
  var DB_VERSION = 1;
  var LEGACY_KEY = "flo-rebuild-v1";
  var BACKUP_APP = "PhecFro";
  var BACKUP_SCHEMA = 2;
  var _db = null;

  function openDb() {
    if (_db) return Promise.resolve(_db);
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("IndexedDB non disponibile in questo browser")); return; }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
        if (!db.objectStoreNames.contains("cycles")) db.createObjectStore("cycles", { keyPath: "start" });
        if (!db.objectStoreNames.contains("logs")) db.createObjectStore("logs", { keyPath: "date" });
      };
      req.onsuccess = function (e) { _db = e.target.result; resolve(_db); };
      req.onerror = function (e) { reject(e.target.error || new Error("Apertura IndexedDB non riuscita")); };
    });
  }

  function tx(storeNames, mode) {
    return openDb().then(function (db) {
      var t = db.transaction(storeNames, mode);
      return { t: t, stores: storeNames.map(function (n) { return t.objectStore(n); }) };
    });
  }
  function done(p) {
    return new Promise(function (resolve, reject) {
      p.onsuccess = function (e) { resolve(e.target.result); };
      p.onerror = function (e) { reject(e.target.error || new Error("Operazione IndexedDB non riuscita")); };
    });
  }
  function storeGet(store, key) { return tx([store], "readonly").then(function (x) { return done(x.stores[0].get(key)); }); }
  function storePut(store, value) { return tx([store], "readwrite").then(function (x) { return done(x.stores[0].put(value)); }); }
  function storeDelete(store, key) { return tx([store], "readwrite").then(function (x) { return done(x.stores[0].delete(key)); }); }
  function storeAll(store) { return tx([store], "readonly").then(function (x) { return done(x.stores[0].getAll()); }); }
  function storeClear(store) { return tx([store], "readwrite").then(function (x) { return done(x.stores[0].clear()); }); }

  /* ---------------- whole-state access (used by the UI) ---------------- */
  function loadState(fallback) {
    return storeGet("state", "app").then(function (saved) {
      if (saved && typeof saved === "object") return saved;
      // One-time migration from the legacy localStorage snapshot.
      try {
        var raw = (typeof localStorage !== "undefined") ? localStorage.getItem(LEGACY_KEY) : null;
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return saveState(parsed).then(function () { return parsed; });
          }
        }
      } catch (e) { /* legacy data unreadable: use the current fallback */ }
      return (typeof fallback === "function") ? fallback() : fallback;
    });
  }

  function saveState(state) {
    var cycles = (state && state.periods) || [];
    var logsMap = (state && state.logs) || {};
    var logDates = Object.keys(logsMap);
    return openDb().then(function (db) {
      // ONE transaction over all three stores: state is canonical, and the
      // per-record stores are rewritten from scratch so deleted cycles/logs
      // never linger as stale rows (replace semantics => no duplicates).
      return new Promise(function (resolve, reject) {
        var t = db.transaction(["state", "cycles", "logs"], "readwrite");
        t.oncomplete = resolve;
        t.onerror = function (e) { reject(e.target.error || new Error("Scrittura IndexedDB non riuscita")); };
        t.onabort = function (e) { reject(e.target.error || new Error("Scrittura IndexedDB interrotta")); };
        var ss = t.objectStore("state"), cs = t.objectStore("cycles"), ls = t.objectStore("logs");
        ss.put(state, "app");
        cs.clear();
        ls.clear();
        cycles.forEach(function (c) { if (c && c.start) cs.put(c); });
        logDates.forEach(function (d) {
          var rec = Object.assign({}, logsMap[d]); rec.date = d; ls.put(rec);
        });
      });
    });
  }

  function clearAll() {
    return Promise.all([storeClear("state"), storeClear("cycles"), storeClear("logs")]);
  }

  /* ---------------- per-record repository ---------------- */
  function listCycles() {
    return storeAll("cycles").then(function (rows) {
      return (rows || []).slice().sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });
    });
  }
  function putCycle(cycle) { return storePut("cycles", cycle); }
  function deleteCycle(start) { return storeDelete("cycles", start); }
  function listLogs() {
    return storeAll("logs").then(function (rows) {
      var out = {};
      (rows || []).forEach(function (r) { var copy = Object.assign({}, r); var d = copy.date; delete copy.date; out[d] = copy; });
      return out;
    });
  }
  function putLog(date, log) {
    var rec = Object.assign({}, log); rec.date = date;
    return storePut("logs", rec);
  }
  function deleteLog(date) { return storeDelete("logs", date); }

  /* ---------------- backup export / import (validated, no duplicates) ---------------- */
  function isISODate(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  function validateBackupObject(obj) {
    var errors = [];
    if (!obj || typeof obj !== "object") return { ok: false, errors: ["Il backup non è un oggetto JSON valido."] };
    if (obj.schemaVersion !== 1 && obj.schemaVersion !== 2) errors.push("Versione schema non supportata (attese 1 o 2, trovata " + obj.schemaVersion + ").");
    if (obj.app !== BACKUP_APP) errors.push("Origine non riconosciuta (attesa «" + BACKUP_APP + "»).");
    var st = obj.state;
    if (!st || typeof st !== "object") { errors.push("Sezione «state» mancante."); return { ok: false, errors: errors }; }
    if (!Array.isArray(st.periods)) errors.push("«state.periods» deve essere un elenco.");
    else {
      var seen = {};
      st.periods.forEach(function (p, i) {
        if (!p || !isISODate(p.start) || !isISODate(p.end)) errors.push("Ciclo #" + (i + 1) + " senza date valide (YYYY-MM-DD).");
        else if (seen[p.start]) errors.push("Ciclo duplicato con inizio " + p.start + ".");
        else seen[p.start] = true;
      });
    }
    if (!st.logs || typeof st.logs !== "object" || Array.isArray(st.logs)) errors.push("«state.logs» deve essere un oggetto data → log.");
    else {
      Object.keys(st.logs).forEach(function (d) {
        if (!isISODate(d)) errors.push("Log con data non valida: " + d);
        var lg = st.logs[d];
        if (!lg || typeof lg !== "object" || Array.isArray(lg)) errors.push("Log del " + d + " non è un oggetto.");
      });
    }
    if (!st.settings || typeof st.settings !== "object") errors.push("«state.settings» mancante.");
    if (!st.profile || typeof st.profile !== "object") errors.push("«state.profile» mancante.");
    if (errors.length === 0 && obj.schemaVersion === 1) obj.schemaVersion = 2;
    return { ok: errors.length === 0, errors: errors };
  }

  function validateBackupText(text) {
    var obj;
    try { obj = JSON.parse(text); }
    catch (e) { return { ok: false, errors: ["JSON non valido: " + e.message] }; }
    return validateBackupObject(obj);
  }

  function exportBackup() {
    return storeGet("state", "app").then(function (state) {
      var backup = {
        app: BACKUP_APP,
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        state: state || null
      };
      return JSON.stringify(backup, null, 2);
    });
  }

  function importBackup(text, options) {
    var mode = (options && options.mode === "replace") ? "replace" : "merge";
    var check = validateBackupText(text);
    if (!check.ok) return Promise.reject(new Error("Backup non valido: " + check.errors.join(" ")));
    var backup = JSON.parse(text);
    var st = backup.state;
    var apply = function () {
      return saveState(st).then(function () {
        return {
          mode: mode,
          cycles: st.periods.length,
          logs: Object.keys(st.logs).length,
          exportedAt: backup.exportedAt || null
        };
      });
    };
    if (mode === "replace") {
      return Promise.all([storeClear("cycles"), storeClear("logs")]).then(apply);
    }
    return apply();
  }

  return {
    loadState: loadState,
    saveState: saveState,
    clearAll: clearAll,
    listCycles: listCycles,
    putCycle: putCycle,
    deleteCycle: deleteCycle,
    listLogs: listLogs,
    putLog: putLog,
    deleteLog: deleteLog,
    exportBackup: exportBackup,
    importBackup: importBackup,
    validateBackup: validateBackupText,
    validateBackupObject: validateBackupObject,
    BACKUP_SCHEMA: BACKUP_SCHEMA
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = cycleRepository;
}
