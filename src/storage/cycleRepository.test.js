"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const repositoryPath = path.join(__dirname, "cycleRepository.js");
const stores = { state: new Map(), cycles: new Map(), logs: new Map() };

function copy(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
function makeDb() {
  return {
    objectStoreNames: { contains: function () { return true; } },
    transaction: function () {
      const transaction = { pending: 0, completeScheduled: false, completed: false };
      function request(result) {
        const req = {};
        transaction.pending += 1;
        queueMicrotask(function () {
          if (req.onsuccess) req.onsuccess({ target: { result: typeof result === "function" ? result() : result } });
          transaction.pending -= 1;
          if (transaction.pending === 0 && !transaction.completeScheduled) {
            transaction.completeScheduled = true;
            queueMicrotask(function () {
              transaction.completeScheduled = false;
              if (transaction.pending === 0 && !transaction.completed) {
                transaction.completed = true;
                if (transaction.oncomplete) transaction.oncomplete();
              }
            });
          }
        });
        return req;
      }
      transaction.objectStore = function (name) {
        return {
          put: function (value, key) {
            const storeKey = key == null ? value.start || value.date : key;
            stores[name].set(storeKey, copy(value));
            return request(storeKey);
          },
          get: function (key) { return request(function () { return copy(stores[name].get(key)); }); },
          getAll: function () { return request(function () { return Array.from(stores[name].values()).map(copy); }); },
          clear: function () { stores[name].clear(); return request(undefined); },
          delete: function (key) { stores[name].delete(key); return request(key); }
        };
      };
      return transaction;
    }
  };
}
function installStorage(t, localStorageData) {
  Object.values(stores).forEach(function (store) { store.clear(); });
  const previousIndexedDB = global.indexedDB;
  const previousLocalStorage = global.localStorage;
  const db = makeDb();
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
  const local = new Map(Object.entries(localStorageData || {}));
  global.localStorage = {
    getItem: function (key) { return local.has(key) ? local.get(key) : null; },
    setItem: function (key, value) { local.set(key, String(value)); },
    removeItem: function (key) { local.delete(key); },
    key: function (index) { return Array.from(local.keys())[index] || null; },
    get length() { return local.size; }
  };
  delete require.cache[repositoryPath];
  t.after(function () {
    delete require.cache[repositoryPath];
    if (previousIndexedDB === undefined) delete global.indexedDB;
    else global.indexedDB = previousIndexedDB;
    if (previousLocalStorage === undefined) delete global.localStorage;
    else global.localStorage = previousLocalStorage;
  });
}
function newRepository() {
  delete require.cache[repositoryPath];
  return require(repositoryPath);
}
function emptyState() {
  return { schemaVersion: 2, periods: [], logs: {}, settings: { daily: false, preCycle: false, symptom: false, fertile: false, dailyTime: "20:30", theme: "dark" }, profile: { name: "", cycleLen: null } };
}

 test("legacy localStorage state migrates to IndexedDB without losing records or settings", async function (t) {
  const legacy = {
    schemaVersion: 1,
    periods: [{ start: "2024-01-01", end: "2024-01-05" }],
    logs: { "2024-01-02": { symptoms: ["Cramps"], bbt: 36.57, mood: 4 } },
    settings: { daily: true, dailyTime: "21:15", theme: "dark" },
    profile: { name: "Ada", cycleLen: 29 }
  };
  installStorage(t, { "flo-rebuild-v1": JSON.stringify(legacy) });
  const repository = newRepository();
  const migrated = await repository.loadState(emptyState);
  assert.deepEqual(migrated, legacy);
  assert.deepEqual(stores.state.get("app"), legacy);
  assert.equal((await repository.loadState(emptyState)).logs["2024-01-02"].bbt, 36.57);
});

test("current backup round trip restores cycles, logs, basal temperature, profile and settings", async function (t) {
  installStorage(t);
  const repository = newRepository();
  const original = {
    schemaVersion: 2,
    periods: [{ start: "2025-01-01", end: "2025-01-05" }, { start: "2025-01-30", end: "2025-02-03" }],
    logs: { "2025-01-02": { symptoms: ["Cramps"], bbt: 36.62, notes: "nota", mood: 4 } },
    settings: { daily: true, dailyTime: "19:45", preCycle: true, symptom: false, fertile: true, theme: "dark" },
    profile: { name: "Ada", cycleLen: 29 }
  };
  await repository.saveState(original);
  const backup = await repository.exportBackup();
  await repository.clearAll();
  await repository.importBackup(backup);
  assert.deepEqual(await repository.loadState(emptyState), original);
});

test("schema 1 backups with legacy flow and discharge values remain importable", async function (t) {
  installStorage(t);
  const repository = newRepository();
  const legacyBackup = JSON.stringify({
    app: "PhecFro",
    schemaVersion: 1,
    exportedAt: "2024-06-01T00:00:00.000Z",
    state: {
      schemaVersion: 1,
      periods: [{ start: "2024-01-01", end: "2024-01-05" }],
      logs: { "2024-01-02": { symptoms: [], periodFlow: "medio", discharge: "eggwhite", bbt: 36.4 } },
      settings: { daily: true, dailyTime: "20:30", theme: "light" },
      profile: { name: "Ada", cycleLen: null }
    }
  });
  assert.equal(repository.validateBackup(legacyBackup).ok, true);
  await repository.importBackup(legacyBackup);
  const imported = await repository.loadState(emptyState);
  assert.deepEqual(imported.periods, [{ start: "2024-01-01", end: "2024-01-05" }]);
  assert.deepEqual(imported.logs["2024-01-02"], { symptoms: [], periodFlow: "medio", discharge: "eggwhite", bbt: 36.4 });
});

test("two tabs saving independent edits preserve both changes", async function (t) {
  installStorage(t);
  const firstTab = newRepository();
  const secondTab = newRepository();
  const startingState = emptyState();
  await firstTab.saveState(startingState);
  const firstView = await firstTab.loadState(emptyState);
  const secondView = await secondTab.loadState(emptyState);
  firstView.periods.push({ start: "2025-01-01", end: "2025-01-05" });
  secondView.logs["2025-01-02"] = { symptoms: ["Cramps"], bbt: 36.55 };
  await firstTab.saveState(firstView);
  await secondTab.saveState(secondView);
  assert.deepEqual(secondView.periods, [{ start: "2025-01-01", end: "2025-01-05" }]);
  secondView.settings.dailyTime = "22:00";
  await secondTab.saveState(secondView);
  const persisted = await firstTab.loadState(emptyState);
  assert.deepEqual(persisted.periods, [{ start: "2025-01-01", end: "2025-01-05" }]);
  assert.deepEqual(persisted.logs["2025-01-02"], { symptoms: ["Cramps"], bbt: 36.55 });
  assert.equal(persisted.settings.dailyTime, "22:00");
});

test("frequent saves keep the last full state and do not drop basal temperature", async function (t) {
  installStorage(t);
  const repository = newRepository();
  const first = emptyState();
  const second = emptyState();
  second.periods = [{ start: "2025-02-01", end: "2025-02-04" }];
  second.logs["2025-02-02"] = { symptoms: ["Nausea"], bbt: 36.71 };
  second.settings.dailyTime = "22:10";
  await Promise.all([repository.saveState(first), repository.saveState(second)]);
  assert.deepEqual(await repository.loadState(emptyState), second);
});

test("backup import replaces the current state instead of merging old records", async function (t) {
  installStorage(t);
  const repository = newRepository();
  const previousState = emptyState();
  previousState.periods = [{ start: "2025-01-01", end: "2025-01-05" }];
  await repository.saveState(previousState);
  await repository.loadState(emptyState);
  const imported = emptyState();
  imported.logs["2025-02-02"] = { symptoms: ["Nausea"], bbt: 36.71 };
  const backup = JSON.stringify({ app: "PhecFro", schemaVersion: 2, state: imported });
  await repository.importBackup(backup);
  assert.deepEqual(await repository.loadState(emptyState()), imported);
});
