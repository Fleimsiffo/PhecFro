"use strict";

var capacitorBridge = (function () {
  function cap() {
    try { return (typeof window !== "undefined" && window.Capacitor) || null; }
    catch (e) { return null; }
  }
  function isNativePlatform() {
    var c = cap();
    if (!c) return false;
    try { if (typeof c.isNativePlatform === "function") return !!c.isNativePlatform(); }
    catch (e) { return false; }
    return !!c.Plugins;
  }
  function platform() {
    var c = cap();
    if (!c) return null;
    try { if (typeof c.getPlatform === "function") return c.getPlatform() || null; }
    catch (e) { /* use native fallback */ }
    return isNativePlatform() ? "native" : null;
  }
  function plugin(name) {
    var c = cap();
    var plugins = c && c.Plugins;
    var item = plugins && plugins[name];
    return item && typeof item === "object" ? item : null;
  }
  function call(name, method, args) {
    var target = plugin(name);
    if (!target || typeof target[method] !== "function") {
      return Promise.reject(new Error("Plugin Capacitor non disponibile: " + name + "." + method));
    }
    try { return Promise.resolve(target[method](args)); }
    catch (e) { return Promise.reject(e); }
  }
  return { cap: cap, isNativePlatform: isNativePlatform, platform: platform, plugin: plugin, call: call };
})();

function nativePlugin(name) { return capacitorBridge.plugin(name); }
function isNativePlatform() { return capacitorBridge.isNativePlatform(); }

var fileShare = (function () {
  function anchorDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Lettura del file non riuscita.")); };
      reader.onload = function () {
        var result = String(reader.result || "");
        var comma = result.indexOf(",");
        resolve(comma < 0 ? result : result.slice(comma + 1));
      };
      reader.readAsDataURL(blob);
    });
  }
  function nativeSaveOrShare(blob, filename, title) {
    var fs = nativePlugin("Filesystem"), share = nativePlugin("Share");
    if (!isNativePlatform() || !fs || !share || typeof fs.writeFile !== "function" || typeof share.share !== "function") {
      return Promise.resolve(false);
    }
    var directory = (fs.Directory && fs.Directory.Cache) || "CACHE";
    return blobToBase64(blob).then(function (data) {
      return fs.writeFile({ path: filename, data: data, directory: directory, recursive: true });
    }).then(function (written) {
      var target = written && written.uri ? written.uri : filename;
      if (written && !written.uri && Array.isArray(written.path) && written.path.length) {
        target = "file://" + written.path.join("/");
      }
      return Promise.resolve(share.share({ title: title, url: target, dialogTitle: title })).then(function () {
        return true;
      }, function (error) {
        return !!(error && /cancel|abort/i.test(String(error.message || error)));
      }).then(function (handled) {
        if (typeof fs.deleteFile !== "function") return handled;
        var removal;
        try { removal = fs.deleteFile({ path: filename, directory: directory }); }
        catch (e) { return handled; }
        return Promise.resolve(removal).then(function () { return handled; }, function () { return handled; });
      });
    }).catch(function () { return false; });
  }
  function saveOrShareFile(blob, filename, options) {
    var title = (options && options.title) || "Report Clinico Ciclo Mestruale";
    return nativeSaveOrShare(blob, filename, title).then(function (handled) {
      if (handled) return "shared";
      try {
        var file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: title }).then(function () {
            return "shared";
          }, function (error) {
            if (error && error.name === "AbortError") return "downloaded";
            anchorDownload(blob, filename);
            return "downloaded";
          });
        }
      } catch (e) { /* File sharing unavailable: use a download. */ }
      anchorDownload(blob, filename);
      return "downloaded";
    });
  }
  function saveOrSharePdf(blob, filename, options) {
    return saveOrShareFile(blob, filename, options);
  }
  function downloadBlob(blob, filename) {
    if (isNativePlatform()) {
      return nativeSaveOrShare(blob, filename, filename).then(function (handled) {
        if (handled) return "shared";
        anchorDownload(blob, filename);
        return "downloaded";
      });
    }
    anchorDownload(blob, filename);
    return Promise.resolve("downloaded");
  }
  return { saveOrShareFile: saveOrShareFile, saveOrSharePdf: saveOrSharePdf, downloadBlob: downloadBlob };
})();

var notificationService = (function () {
  var ids = { preCycle: 1001, fertile: 1002, daily: 1003, symptom: 1004 };
  function nativeNotifications() { return nativePlugin("LocalNotifications"); }
  function isNative() { return !!(isNativePlatform() && nativeNotifications()); }
  function nextAtTime(time, now) {
    var match = /^(\d{1,2}):(\d{2})$/.exec(String(time || "20:30"));
    var date = new Date(now || Date.now());
    date.setHours(match ? Number(match[1]) : 20, match ? Number(match[2]) : 30, 0, 0);
    if (date.getTime() <= (now || Date.now())) date.setDate(date.getDate() + 1);
    return date;
  }
  function atDate(iso, hour) {
    var parts = String(iso || "").slice(0, 10).split("-").map(Number);
    return parts.length === 3 && parts[0] ? new Date(parts[0], parts[1] - 1, parts[2], hour || 9, 0, 0, 0) : null;
  }
  function buildNotifications(input) {
    var data = input || {}, settings = data.settings || {}, now = data.now || Date.now(), list = [];
    function add(id, title, body, date, repeats) {
      if (date && date.getTime() > now) {
        var schedule = { at: date, allowWhileIdle: true };
        if (repeats) { schedule.repeats = true; schedule.every = "day"; }
        list.push({ id: id, title: title, body: body, schedule: schedule });
      }
    }
    if (settings.preCycle && data.nextPeriodStart) {
      var parts = String(data.nextPeriodStart).split("-").map(Number);
      if (parts.length === 3) {
        var preCycle = new Date(parts[0], parts[1] - 1, parts[2], 9, 0, 0, 0);
        preCycle.setDate(preCycle.getDate() - 2);
        add(ids.preCycle, "Promemoria inizio ciclo", "Il prossimo ciclo è previsto tra 2 giorni. Prepara assorbenti e farmaci, se servono.", preCycle);
      }
    }
    if (settings.fertile && data.fertileStart) {
      add(ids.fertile, "Finestra fertile", "Inizia oggi la finestra fertile stimata. Le stime sono personali, non consigli medici.", atDate(data.fertileStart, 9));
    }
    if (settings.daily) {
      add(ids.daily, "Log giornaliero", "Completa il log di oggi: sintomi, umore e note restano sul dispositivo.",
        nextAtTime(settings.dailyTime || data.dailyTime || "20:30", now), true);
    }
    if (settings.symptom) {
      add(ids.symptom, "Promemoria sintomi", "Registra come ti senti oggi in PhecFro.",
        nextAtTime(settings.dailyTime || data.dailyTime || "20:30", now), true);
    }
    return list;
  }
  function ensurePermission() {
    var plugin = nativeNotifications();
    if (!isNative() || !plugin) return Promise.resolve(false);
    if (typeof plugin.requestPermissions !== "function") return Promise.resolve(true);
    return Promise.resolve(plugin.requestPermissions()).then(function (result) {
      return !!(result && (result.display === "granted" || result.granted === true));
    }, function () { return false; });
  }
  function scheduleReminders(input) {
    var plugin = nativeNotifications();
    if (!isNative() || !plugin || typeof plugin.schedule !== "function") {
      return Promise.resolve({ scheduled: 0, native: false });
    }
    var list = buildNotifications(input);
    var notifications = [ids.preCycle, ids.fertile, ids.daily, ids.symptom].map(function (id) { return { id: id }; });
    var cancel = typeof plugin.cancel === "function"
      ? Promise.resolve(plugin.cancel({ notifications: notifications }))
      : Promise.resolve(null);
    return cancel.then(function () {
      if (!list.length) return { scheduled: 0, native: true };
      return Promise.resolve(plugin.schedule({ notifications: list })).then(function () {
        return { scheduled: list.length, native: true };
      });
    });
  }
  function cancelAll() {
    var plugin = nativeNotifications();
    if (!isNative() || !plugin || typeof plugin.cancel !== "function") return Promise.resolve(false);
    var notifications = [ids.preCycle, ids.fertile, ids.daily, ids.symptom].map(function (id) { return { id: id }; });
    return Promise.resolve(plugin.cancel({ notifications: notifications })).then(function () { return true; }, function () { return false; });
  }
  return { ids: ids, isNative: isNative, buildNotifications: buildNotifications, ensurePermission: ensurePermission,
    scheduleReminders: scheduleReminders, cancelAll: cancelAll };
})();

if (typeof module !== "undefined" && module.exports) module.exports = { notificationService: notificationService };

var nativeShell = (function () {
  var started = false;
  var colors = { light: "#ff5a8a", fuchsia: "#fef1fa", dark: "#1d081c" };
  function requestPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        return Promise.resolve(navigator.storage.persist()).then(function (granted) { return !!granted; }, function () { return false; });
      }
    } catch (e) { /* storage unavailable */ }
    return Promise.resolve(false);
  }
  function setStatusBarTheme(theme) {
    var bar = nativePlugin("StatusBar"), color = colors[theme] || colors.light;
    if (!isNativePlatform() || !bar) return Promise.resolve(false);
    var operations = [];
    if (typeof bar.setBackgroundColor === "function") {
      operations.push(Promise.resolve(bar.setBackgroundColor({ color: color })).catch(function () { return null; }));
    }
    if (typeof bar.setStyle === "function") {
      var match = /^#([0-9a-f]{6})$/i.exec(color), value = match ? parseInt(match[1], 16) : 0;
      var luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
      operations.push(Promise.resolve(bar.setStyle({ style: luminance > 150 ? "DARK" : "LIGHT" })).catch(function () { return null; }));
    }
    return Promise.all(operations).then(function () { return true; });
  }
  function bindBackButton(handlers) {
    if (started || !handlers || !isNativePlatform()) return false;
    var app = nativePlugin("App"), platform = capacitorBridge.platform();
    if (!app || typeof app.addListener !== "function" || (platform && platform !== "android")) return false;
    started = true;
    try {
      app.addListener("backButton", function () {
        try {
          if (handlers.hasOpenSheet && handlers.hasOpenSheet()) { handlers.closeSheets(); return; }
          if (handlers.currentScreen && handlers.currentScreen() !== "today") handlers.goToday();
        } catch (e) { /* leave system handling intact */ }
      });
      return true;
    } catch (e) { return false; }
  }
  return { isNative: isNativePlatform, requestPersistentStorage: requestPersistentStorage,
    setStatusBarTheme: setStatusBarTheme, bindBackButton: bindBackButton };
})();