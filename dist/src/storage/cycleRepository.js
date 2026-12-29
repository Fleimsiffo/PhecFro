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
 *   - importBackup(text) -> Promise<summary>
 *       Replaces the archived state atomically after validation.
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
  var cycleValidator = (typeof globalThis !== "undefined") ? globalThis.cycleAnalyticsEngine : null;
  var _db = null;
  var _lastLoadedState = null;

  function cloneState(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }
  function sameValue(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  function mergeMapChanges(base, local, latest) {
    var merged = latest && typeof latest === "object" ? cloneState(latest) : {};
    var keys = {};
    Object.keys(base || {}).concat(Object.keys(local || {})).forEach(function (key) { keys[key] = true; });
    Object.keys(keys).forEach(function (key) {
      if (sameValue(base && base[key], local && local[key])) return;
      if (local && Object.prototype.hasOwnProperty.call(local, key)) merged[key] = cloneState(local[key]);
      else delete merged[key];
    });
    return merged;
  }
  function mergePeriodChanges(base, local, latest) {
    function indexed(records) {
      var result = {};
      var unique = true;
      (records || []).forEach(function (record) {
        if (!record || typeof record.start !== "string" || Object.prototype.hasOwnProperty.call(result, record.start)) unique = false;
        else result[record.start] = record;
      });
      return unique ? result : null;
    }
    var baseByStart = indexed(base), localByStart = indexed(local), latestByStart = indexed(latest);
    if (!baseByStart || !localByStart || !latestByStart) return sameValue(base, local) ? cloneState(latest || []) : cloneState(local || []);
    var merged = cloneState(latest || []);
    var keys = {};
    Object.keys(baseByStart).concat(Object.keys(localByStart)).forEach(function (key) { keys[key] = true; });
    Object.keys(keys).forEach(function (key) {
      if (sameValue(baseByStart[key], localByStart[key])) return;
      var index = merged.findIndex(function (record) { return record && record.start === key; });
      if (localByStart[key]) {
        if (index >= 0) merged[index] = cloneState(localByStart[key]);
        else merged.push(cloneState(localByStart[key]));
      } else if (index >= 0) merged.splice(index, 1);
    });
    return merged;
  }
  function mergeStateChanges(base, local, latest) {
    if (!base || !latest) return cloneState(local);
    var merged = cloneState(latest);
    var keys = {};
    Object.keys(base).concat(Object.keys(local)).forEach(function (key) { keys[key] = true; });
    Object.keys(keys).forEach(function (key) {
      if (key === "periods") merged.periods = mergePeriodChanges(base.periods, local.periods, latest.periods);
      else if (key === "logs" || key === "settings" || key === "profile") merged[key] = mergeMapChanges(base[key], local[key], latest[key]);
      else if (!sameValue(base[key], local[key])) {
        if (Object.prototype.hasOwnProperty.call(local, key)) merged[key] = cloneState(local[key]);
        else delete merged[key];
      }
    });
    return merged;
  }
  function replaceObjectContents(target, value) {
    if (!target || typeof target !== "object" || !value || typeof value !== "object") return;
    Object.keys(target).forEach(function (key) { delete target[key]; });
    Object.keys(value).forEach(function (key) { target[key] = cloneState(value[key]); });
  }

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
      if (saved && typeof saved === "object") {
        _lastLoadedState = cloneState(saved);
        return saved;
      }
      // One-time migration from the legacy localStorage snapshot.
      try {
        var raw = (typeof localStorage !== "undefined") ? localStorage.getItem(LEGACY_KEY) : null;
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return saveState(parsed, { replace: true }).then(function () { return cloneState(parsed); });
          }
        }
      } catch (e) { /* legacy data unreadable: use the current fallback */ }
      var initial = (typeof fallback === "function") ? fallback() : fallback;
      _lastLoadedState = cloneState(initial);
      return initial;
    });
  }

  function saveState(state, options) {
    var localState = cloneState(state);
    var baseState = cloneState(_lastLoadedState);
    var replace = !!(options && options.replace);
    var mergedState;
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(["state", "cycles", "logs"], "readwrite");
        t.oncomplete = function () { resolve(mergedState); };
        t.onerror = function (e) { reject(e.target.error || new Error("Scrittura IndexedDB non riuscita")); };
        t.onabort = function (e) { reject(e.target.error || new Error("Scrittura IndexedDB interrotta")); };
        var ss = t.objectStore("state"), cs = t.objectStore("cycles"), ls = t.objectStore("logs");
        var readLatest = ss.get("app");
        readLatest.onerror = function (e) { reject(e.target.error || new Error("Lettura dello stato IndexedDB non riuscita")); };
        readLatest.onsuccess = function (e) {
          var latest = e.target.result;
          mergedState = !replace && baseState && latest ? mergeStateChanges(baseState, localState, latest) : localState;
          var cycles = (mergedState && mergedState.periods) || [];
          var logsMap = (mergedState && mergedState.logs) || {};
          ss.put(mergedState, "app");
          cs.clear();
          ls.clear();
          cycles.forEach(function (cycle) { if (cycle && cycle.start) cs.put(cycle); });
          Object.keys(logsMap).forEach(function (date) {
            var record = Object.assign({}, logsMap[date]); record.date = date; ls.put(record);
          });
        };
      });
    }).then(function (saved) {
      _lastLoadedState = cloneState(saved);
      replaceObjectContents(state, saved);
      return saved;
    });
  }

  function clearAll() {
    try {
      if (typeof localStorage !== "undefined") {
        var removable = [];
        for (var i = 0; i < localStorage.length; i++) {
          var key = localStorage.key(i);
          if (key === LEGACY_KEY || String(key).indexOf("phecFro.") === 0 || String(key).indexOf("phecFro") === 0) removable.push(key);
        }
        removable.forEach(function (key) { localStorage.removeItem(key); });
      }
    } catch (e) { /* storage access failure is reported by the caller */ }
    return Promise.all([storeClear("state"), storeClear("cycles"), storeClear("logs")]).then(function () {
      _lastLoadedState = null;
    });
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
  function isISODate(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var parts = s.split("-").map(Number);
    var date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(parts[0], parts[1] - 1, parts[2]);
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() + 1 === parts[1] && date.getUTCDate() === parts[2];
  }

  function validateBackupObject(obj) {
    var errors = [];
    function inValues(value, values) { return values.indexOf(value) >= 0; }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, errors: ["Il backup non è un oggetto JSON valido."] };
    if (obj.schemaVersion !== 1 && obj.schemaVersion !== 2) errors.push("Versione schema non supportata (attese 1 o 2, trovata " + obj.schemaVersion + ").");
    if (obj.app !== BACKUP_APP) errors.push("Origine non riconosciuta (attesa «" + BACKUP_APP + "»).");
    var st = obj.state;
    if (!st || typeof st !== "object" || Array.isArray(st)) { errors.push("Sezione «state» mancante."); return { ok: false, errors: errors }; }
    if (!Array.isArray(st.periods)) errors.push("«state.periods» deve essere un elenco.");
    else {
      var seen = {};
      st.periods.forEach(function (p, i) {
        if (!p || !isISODate(p.start) || !isISODate(p.end)) errors.push("Ciclo #" + (i + 1) + " senza date valide (YYYY-MM-DD).");
        else if (p.end < p.start) errors.push("Ciclo #" + (i + 1) + " termina prima della data di inizio.");
        else if (seen[p.start]) errors.push("Ciclo duplicato con inizio " + p.start + ".");
        else seen[p.start] = true;
      });
      if (cycleValidator && typeof cycleValidator.validateCycles === "function") {
        cycleValidator.validateCycles(st.periods).errors.forEach(function (message) { errors.push(message); });
      }
    }
    if (!st.logs || typeof st.logs !== "object" || Array.isArray(st.logs)) errors.push("«state.logs» deve essere un oggetto data → log.");
    else {
      var allowedSymptoms = ["Cramps", "Mal di testa", "Mal di schiena", "Gonfiore", "Acne", "Stanchezza", "Nausea", "Sensibilita seno"];
      var activityValues = ["Nessuna", "Passeggiata", "Corsa", "Palestra", "Yoga", "Sport"];
      var sexValues = ["Nessuno", "Solo", "Con partner"];
      var driveValues = ["Basso", "Medio", "Alto"];
      var dischargeValues = ["Assente", "Scarsa", "Cremosa", "Acquosa", "Chiara elastica", "Spotting"];
      var flowValues = ["Assente", "Flusso leggero", "Flusso medio", "Flusso abbondante"];
      var legacySchema = obj.schemaVersion === 1;
      function finiteInRange(value, min, max) {
        return typeof value === "number" && isFinite(value) && value >= min && value <= max;
      }
      Object.keys(st.logs).forEach(function (d) {
        if (!isISODate(d)) errors.push("Log con data non valida: " + d);
        var lg = st.logs[d];
        if (!lg || typeof lg !== "object" || Array.isArray(lg)) {
          errors.push("Log del " + d + " non è un oggetto.");
          return;
        }
        ["weight", "sleep", "water", "mood", "bbt"].forEach(function (key) {
          if (!Object.prototype.hasOwnProperty.call(lg, key)) return;
          var value = lg[key];
          var valid = key === "weight" ? finiteInRange(value, 30, 200)
            : key === "sleep" ? finiteInRange(value, 0, 16)
            : key === "water" ? (Number.isInteger(value) && value >= 0 && value <= 16)
            : key === "mood" ? (Number.isInteger(value) && value >= 1 && value <= 5)
            : finiteInRange(value, 30, 45);
          if (!valid) errors.push("Valore non valido per «" + key + "» nel log del " + d + ".");
        });
        if (Object.prototype.hasOwnProperty.call(lg, "activity") && !inValues(lg.activity, activityValues)) errors.push("Attività non valida nel log del " + d + ".");
        if (Object.prototype.hasOwnProperty.call(lg, "sex") && !inValues(lg.sex, sexValues)) errors.push("Valore «sex» non valido nel log del " + d + ".");
        if (Object.prototype.hasOwnProperty.call(lg, "drive") && !inValues(lg.drive, driveValues)) errors.push("Valore «drive» non valido nel log del " + d + ".");
        if (Object.prototype.hasOwnProperty.call(lg, "discharge")) {
          var validDischarge = inValues(lg.discharge, dischargeValues) || (legacySchema && inValues(lg.discharge, ["eggwhite", "watery"]));
          if (!validDischarge) errors.push("Valore «discharge» non valido nel log del " + d + ".");
        }
        if (Object.prototype.hasOwnProperty.call(lg, "periodFlow")) {
          var validFlow = inValues(lg.periodFlow, flowValues) || (legacySchema && inValues(lg.periodFlow, ["abbondante", "medio", "scarso"]));
          if (!validFlow) errors.push("Valore «periodFlow» non valido nel log del " + d + ".");
        }
        if (Object.prototype.hasOwnProperty.call(lg, "symptoms")) {
          if (!Array.isArray(lg.symptoms) || !lg.symptoms.every(function (s) { return typeof s === "string" && inValues(s, allowedSymptoms); })) {
            errors.push("Sintomi non validi nel log del " + d + ".");
          }
        }
        if (Object.prototype.hasOwnProperty.call(lg, "symptomIntensities")) {
          var intensities = lg.symptomIntensities;
          var plainObject = !!intensities && typeof intensities === "object" && !Array.isArray(intensities)
            && (Object.getPrototypeOf(intensities) === Object.prototype || Object.getPrototypeOf(intensities) === null);
          if (!plainObject) errors.push("Intensità dei sintomi non valide nel log del " + d + ".");
          else Object.keys(intensities).forEach(function (name) {
            if (!inValues(name, allowedSymptoms) || !Number.isInteger(intensities[name]) || intensities[name] < 1 || intensities[name] > 5) {
              errors.push("Intensità del sintomo non valida nel log del " + d + ".");
            }
          });
        }
        if (Object.prototype.hasOwnProperty.call(lg, "notes") && typeof lg.notes !== "string") errors.push("Note non valide nel log del " + d + ".");
      });
    }
    if (!st.settings || typeof st.settings !== "object" || Array.isArray(st.settings)) errors.push("«state.settings» deve essere un oggetto.");
    else {
      ["daily", "preCycle", "symptom", "fertile"].forEach(function (key) {
        if (Object.prototype.hasOwnProperty.call(st.settings, key) && typeof st.settings[key] !== "boolean") errors.push("Impostazione «" + key + "» non valida.");
      });
      if (Object.prototype.hasOwnProperty.call(st.settings, "dailyTime") && (typeof st.settings.dailyTime !== "string" || !/^\d{1,2}:\d{2}$/.test(st.settings.dailyTime))) errors.push("Orario giornaliero non valido.");
      if (Object.prototype.hasOwnProperty.call(st.settings, "theme") && !inValues(st.settings.theme, ["light", "fuchsia", "dark"])) errors.push("Tema non valido.");
    }
    if (!st.profile || typeof st.profile !== "object" || Array.isArray(st.profile)) errors.push("«state.profile» deve essere un oggetto.");
    else {
      if (Object.prototype.hasOwnProperty.call(st.profile, "name") && typeof st.profile.name !== "string") errors.push("Nome profilo non valido.");
      if (Object.prototype.hasOwnProperty.call(st.profile, "cycleLen") && st.profile.cycleLen != null && (!Number.isInteger(st.profile.cycleLen) || st.profile.cycleLen < 21 || st.profile.cycleLen > 45)) errors.push("Durata del ciclo non valida.");
    }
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

  function importBackup(text) {
    var check = validateBackupText(text);
    if (!check.ok) return Promise.reject(new Error("Backup non valido: " + check.errors.join(" ")));
    var backup = JSON.parse(text);
    var st = backup.state;
    return saveState(st, { replace: true }).then(function () {
      return {
        mode: "replace",
        cycles: st.periods.length,
        logs: Object.keys(st.logs).length,
        exportedAt: backup.exportedAt || null
      };
    });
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
