"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const engine = require("./cycleAnalyticsEngine.js");

globalThis.cycleAnalyticsEngine = engine;
const repository = require("../storage/cycleRepository.js");

function makeCycles(starts) {
  return starts.map(function (start, index) {
    const next = starts[index + 1];
    const record = {
      id: "cycle-" + index,
      startDate: start,
      endDate: engine.helpers.addDaysISO(start, 4),
      periodLength: 5
    };
    if (next) record.length = engine.helpers.diffDaysISO(start, next);
    return record;
  });
}

test("ISO dates reject impossible month days and accept leap day", function () {
  assert.equal(engine.isISODate("2024-02-29"), true);
  assert.equal(engine.isISODate("2025-02-29"), false);
  assert.equal(engine.isISODate("2024-04-31"), false);
  assert.equal(engine.isISODate("2024-13-01"), false);
});

test("cycle validation treats end dates as inclusive and reports overlaps", function () {
  const adjacent = engine.validateCycles([
    { start: "2024-01-01", end: "2024-01-05" },
    { start: "2024-01-06", end: "2024-01-10" }
  ]);
  assert.equal(adjacent.valid, true);
  const overlapping = engine.validateCycles([
    { start: "2024-01-01", end: "2024-01-06" },
    { start: "2024-01-06", end: "2024-01-10" }
  ]);
  assert.equal(overlapping.valid, false);
  assert.deepEqual(Object.keys(overlapping.invalidIndices), ["0", "1"]);
});

test("optional basal temperature is validated while backups without it remain compatible", function () {
  function backupWith(logs) {
    return {
      app: "PhecFro",
      schemaVersion: 2,
      state: { periods: [], logs: logs, settings: {}, profile: {} }
    };
  }
  assert.equal(repository.validateBackup(JSON.stringify(backupWith({ "2025-01-01": { symptoms: [] } }))).ok, true);
  assert.equal(repository.validateBackup(JSON.stringify(backupWith({ "2025-01-01": { bbt: 36.55 } }))).ok, true);
  const invalid = repository.validateBackup(JSON.stringify(backupWith({ "2025-01-01": { bbt: 80 } })));
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some(function (message) { return message.includes("bbt"); }));
});

test("basal temperatures refine ovulation estimates after a sustained thermal shift", function () {
  const logs = [];
  for (let day = 0; day < 24; day++) {
    logs.push({
      date: engine.helpers.addDaysISO("2025-01-01", day),
      basalBodyTemp: day < 14 ? 36.3 : 36.6
    });
  }
  const cycles = makeCycles(["2025-01-01", "2025-01-30", "2025-03-01"]);
  const withTemperature = engine.analyse({ cycles: cycles, logs: logs, today: "2025-03-05" });
  const withoutTemperature = engine.analyse({ cycles: cycles, logs: [], today: "2025-03-05" });
  assert.equal(withTemperature.personalLutealLength, 16);
  assert.ok(withTemperature.ovulation.expectedOvulationDay < withoutTemperature.ovulation.expectedOvulationDay);
});

test("analysis reports invalid historical dates and overlaps without mutating saved records", function () {
  const cycles = [
    { startDate: "2025-02-31", endDate: "2025-03-02" },
    { startDate: "2025-03-01", endDate: "2025-03-05" },
    { startDate: "2025-03-05", endDate: "2025-03-08" }
  ];
  const savedRecords = JSON.parse(JSON.stringify(cycles));
  const result = engine.analyse({ cycles: cycles, logs: [], today: "2025-03-10" });
  assert.ok(result.dataIssues.some(function (message) { return message.includes("non valida"); }));
  assert.ok(result.dataIssues.some(function (message) { return message.includes("sovrappongono"); }));
  assert.deepEqual(cycles, savedRecords);
});

test("repository persistence retains malformed and overlapping historic periods", async function () {
  const previousIndexedDB = global.indexedDB;
  const stores = { state: new Map(), cycles: new Map(), logs: new Map() };
  const db = {
    objectStoreNames: { contains: function () { return false; } },
    createObjectStore: function () {},
    transaction: function () {
      const transaction = {
        oncomplete: null,
        objectStore: function (name) {
          return {
            put: function (value, key) {
              const storeKey = key == null ? value.start || value.date : key;
              stores[name].set(storeKey, value);
              queueMicrotask(function () { if (transaction.oncomplete) transaction.oncomplete(); });
            },
            clear: function () {
              stores[name].clear();
              queueMicrotask(function () { if (transaction.oncomplete) transaction.oncomplete(); });
            },
            get: function (key) {
              const request = {};
              queueMicrotask(function () {
                if (request.onsuccess) request.onsuccess({ target: { result: stores[name].get(key) } });
              });
              return request;
            }
          };
        }
      };
      return transaction;
    }
  };
  global.indexedDB = {
    open: function () {
      const request = {};
      queueMicrotask(function () {
        request.result = db;
        if (request.onupgradeneeded) request.onupgradeneeded({ target: { result: db } });
        if (request.onsuccess) request.onsuccess({ target: { result: db } });
      });
      return request;
    }
  };
  const periods = [
    { start: "2025-02-31", end: "2025-03-02" },
    { start: "2025-03-01", end: "2025-03-05" },
    { start: "2025-03-05", end: "2025-03-08" }
  ];
  try {
    await repository.saveState({
      schemaVersion: 2,
      periods: periods,
      logs: { "2025-03-01": { bbt: 36.55 } },
      settings: {},
      profile: {}
    });
    assert.deepEqual(stores.state.get("app").periods, periods);
    assert.deepEqual(stores.cycles.get("2025-02-31"), periods[0]);
    const exported = JSON.parse(await repository.exportBackup());
    assert.equal(exported.state.logs["2025-03-01"].bbt, 36.55);
  } finally {
    global.indexedDB = previousIndexedDB;
  }
});

test("legacy and daily symptom reminder settings schedule one daily notification", function () {
  const service = require("../platform/platform.js").notificationService;
  const now = new Date(2025, 0, 1, 12, 0, 0).getTime();
  const reminders = service.buildNotifications({
    now: now,
    settings: { daily: true, symptom: true, dailyTime: "20:30" }
  });
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].id, service.ids.daily);
  assert.equal(reminders[0].title, "Promemoria giornaliero sintomi");
  assert.equal(reminders[0].schedule.repeats, true);
  assert.equal(reminders[0].schedule.every, "day");
  assert.equal(reminders[0].schedule.at.getHours(), 20);
  assert.equal(reminders[0].schedule.at.getMinutes(), 30);
  const legacySymptomOnly = service.buildNotifications({
    now: now,
    settings: { daily: false, symptom: true, dailyTime: "20:30" }
  });
  assert.equal(legacySymptomOnly.length, 1);
  assert.equal(legacySymptomOnly[0].id, service.ids.daily);
  assert.equal(legacySymptomOnly[0].title, "Promemoria giornaliero sintomi");
});

test("backup validation rejects impossible dates and overlapping periods", function () {
  function backupWith(periods) {
    return {
      app: "PhecFro",
      schemaVersion: 2,
      state: { periods: periods, logs: {}, settings: {}, profile: {} }
    };
  }
  const invalidDate = repository.validateBackup(JSON.stringify(backupWith([
    { start: "2025-02-29", end: "2025-03-02" }
  ])));
  assert.equal(invalidDate.ok, false);
  assert.ok(invalidDate.errors.some(function (message) { return message.includes("date valide"); }));

  const overlap = repository.validateBackup(JSON.stringify(backupWith([
    { start: "2025-03-01", end: "2025-03-05" },
    { start: "2025-03-05", end: "2025-03-08" }
  ])));
  assert.equal(overlap.ok, false);
  assert.ok(overlap.errors.some(function (message) { return message.includes("sovrappongono"); }));
});

test("one isolated long gap is excluded from the prediction baseline", function () {
  const cycles = makeCycles([
    "2025-01-01", "2025-01-29", "2025-02-27", "2025-03-28",
    "2025-06-06", "2025-07-05", "2025-08-02", "2025-08-30"
  ]);
  const before = JSON.parse(JSON.stringify(cycles));
  const result = engine.analyse({ cycles: cycles, logs: [], today: "2025-09-10" });
  assert.ok(result.baseline.muC < 31);
  assert.ok(result.records.some(function (cycle) { return cycle.isExcludedOutlier; }));
  assert.deepEqual(cycles, before);
});

test("one isolated short cycle is excluded from the prediction baseline", function () {
  const cycles = makeCycles([
    "2025-01-01", "2025-01-29", "2025-02-27", "2025-03-27",
    "2025-04-10", "2025-05-08", "2025-06-05", "2025-07-03"
  ]);
  const result = engine.analyse({ cycles: cycles, logs: [], today: "2025-07-10" });
  assert.ok(result.baseline.muC >= 27 && result.baseline.muC <= 30);
  assert.ok(result.records.some(function (cycle) {
    return cycle.length === 14 && cycle.isExcludedOutlier;
  }));
});

test("variable histories return a date interval, while stable histories do not", function () {
  const variable = engine.analyse({
    cycles: makeCycles(["2025-01-01", "2025-01-25", "2025-02-28", "2025-03-25", "2025-04-30", "2025-05-24"]),
    logs: [],
    today: "2025-06-01"
  });
  assert.equal(variable.predictionNeedsRange, true);
  assert.ok(variable.prediction.earliest80 < variable.prediction.latest80);

  const stable = engine.analyse({
    cycles: makeCycles(["2025-01-01", "2025-01-29", "2025-02-27", "2025-03-27", "2025-04-26", "2025-05-24"]),
    logs: [],
    today: "2025-06-01"
  });
  assert.equal(stable.predictionNeedsRange, false);
});

test("block 2 keeps app-only deletion and removes merge behavior", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const appSource = fs.readFileSync(path.join(__dirname, "..", "ui", "app.js"), "utf8");
  const repositorySource = fs.readFileSync(path.join(__dirname, "..", "storage", "cycleRepository.js"), "utf8");
  assert.equal(appSource.includes("localStorage.clear()"), false);
  assert.equal(appSource.includes("mode: \"merge\""), false);
  assert.equal(repositorySource.includes("removeItem(key)"), true);
  assert.equal(repositorySource.includes('mode: "replace"'), true);
});

test("empty history uses a safe default and UTC date math crosses calendar boundaries", function () {
  const empty = engine.analyse({ cycles: [], logs: [], today: "2024-02-28" });
  assert.equal(empty.prediction, null);
  assert.equal(empty.baseline.muC, 28);
  assert.equal(engine.helpers.addDaysISO("2024-02-28", 1), "2024-02-29");
  assert.equal(engine.helpers.addDaysISO("2024-12-31", 1), "2025-01-01");
  assert.equal(engine.helpers.diffDaysISO("2024-03-09", "2024-03-11"), 2);
});

test("calendar prediction and fertile days use the median instead of the uncertainty interval", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "..", "ui", "app.js"), "utf8");
  const start = source.indexOf("function dayInfo(iso) {");
  const end = source.indexOf("\nvar PHASE_TEXT =", start);
  const dayInfo = vm.runInNewContext(source.slice(start, end) + "\ndayInfo", {
    stats: function () { return { cycleLen: 28, periodLen: 5, predictionNeedsRange: true }; },
    cycleAnalysis: function () { return { records: [{ startDate: "2024-12-01", endDate: "2024-12-05" }] }; },
    predictionWindows: function () { return [{ start: "2025-01-20", end: "2025-02-20", median: "2025-02-05" }]; },
    parseISO: function (value) { return new Date(value + "T00:00:00Z"); },
    addDays: function (date, days) { const result = new Date(date); result.setUTCDate(result.getUTCDate() + days); return result; },
    isoOf: function (date) { return date.toISOString().slice(0, 10); },
    diffDays: function (first, second) { return Math.round((Date.parse(second + "T00:00:00Z") - Date.parse(first + "T00:00:00Z")) / 86400000); },
    inRange: function (date, first, last) { return date >= first && date <= last; }
  });

  assert.equal(dayInfo("2025-01-25").isPredicted, false);
  assert.equal(dayInfo("2025-02-05").isPredicted, true);
  assert.equal(dayInfo("2025-01-22").isOvulation, true);
  assert.equal(dayInfo("2025-01-16").isFertile, false);
  assert.equal(dayInfo("2025-01-17").isFertile, true);
  assert.equal(dayInfo("2025-01-23").isFertile, true);
  assert.equal(dayInfo("2025-01-24").isFertile, false);
});

test("calendar only draws a partner heart or a log dot and keeps descriptive aria labels", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const source = fs.readFileSync(path.join(__dirname, "..", "ui", "app.js"), "utf8");
  const start = source.indexOf("function calendarLogMarker(log) {");
  const end = source.indexOf("\nfunction renderCalendar()", start);
  const marker = vm.runInNewContext(source.slice(start, end) + "\ncalendarLogMarker", {});

  assert.equal(marker(null), "");
  assert.equal(marker({}), "");
  assert.equal(marker({ sex: "Con partner" }), '<span class="sex-heart" aria-hidden="true">♥</span>');
  assert.equal(marker({ mood: 3 }), '<span class="dot" aria-hidden="true"></span>');
  assert.equal(source.includes("cal-markers"), false);
  assert.match(source, /aria-label=\"' \+ fmt\(iso\)/);
  assert.match(source, /labels\.push\("ciclo registrato"\)/);
  assert.match(source, /labels\.push\("finestra fertile stimata"\)/);
});

test("bottom navigation uses one safe-area offset and matches the screen inset", function () {
  const fs = require("node:fs");
  const path = require("node:path");
  const css = fs.readFileSync(path.join(__dirname, "..", "..", "styles.css"), "utf8");
  assert.match(css, /bottom:max\(env\(safe-area-inset-bottom,0px\), 14px\)/);
  assert.match(css, /padding:8px 6px;/);
  assert.equal((css.match(/\.bottom-nav\{width:calc\(100% - 40px\)\}/g) || []).length, 2);
});
