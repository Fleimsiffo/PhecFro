"use strict";
/**
 * src/platform/notificationService.js — promemoria locali, 100% on-device.
 *
 * Nessun server push, nessuna rete: sotto Capacitor le notifiche vengono
 * programmate con @capacitor/local-notifications; nel browser il servizio
 * è un no-op sicuro (i toggle in Impostazioni restano preferenze locali).
 *
 * Gli ID sono stabili (1001/1002/1003) così un nuovo reschedule sostituisce
 * la notifica precedente invece di accumularla.
 */
var notificationService = (function () {
  var IDs = { preCycle: 1001, fertile: 1002, daily: 1003 };

  function bridge() {
    if (typeof capacitorBridge !== "undefined") return capacitorBridge;
    try { return (typeof window !== "undefined" && window.capacitorBridge) || null; }
    catch (e) { return null; }
  }

  function ln() {
    var b = bridge();
    return b ? b.plugin("LocalNotifications") : null;
  }

  function isNative() {
    var b = bridge();
    return !!(b && b.isNativePlatform() && ln());
  }

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function nextAtTime(timeStr, now) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || "20:30"));
    var hh = m ? parseInt(m[1], 10) : 20;
    var mm = m ? parseInt(m[2], 10) : 30;
    var d = new Date(now || Date.now());
    d.setHours(hh, mm, 0, 0);
    if (d.getTime() <= (now || Date.now())) d.setDate(d.getDate() + 1);
    return d;
  }

  function atDate(iso, hour) {
    var p = String(iso || "").slice(0, 10).split("-").map(Number);
    if (p.length !== 3 || !p[0]) return null;
    return new Date(p[0], p[1] - 1, p[2], hour || 9, 0, 0, 0);
  }

  function futureOnly(d, now) {
    return !!(d && d.getTime() > (now || Date.now()));
  }

  /**
   * Costruisce le notifiche dai toggle Impostazioni e dalle previsioni.
   * Input tollerante: il servizio non conosce il calcolo dei cicli.
   * @param {{settings?: object, nextPeriodStart?: string|null,
   *          fertileStart?: string|null, now?: number}} input
   * @returns {Array} notifiche pronte per il plugin (vuote se disattivate)
   */
  function buildNotifications(input) {
    var inp = input || {};
    var s = inp.settings || {};
    var out = [];
    var now = inp.now || Date.now();
    if (s.preCycle && inp.nextPeriodStart) {
      var p = String(inp.nextPeriodStart).split("-").map(Number);
      if (p.length === 3) {
        var d = new Date(p[0], p[1] - 1, p[2], 9, 0, 0, 0);
        d.setDate(d.getDate() - 2);
        if (futureOnly(d, now)) {
          out.push({
            id: IDs.preCycle,
            title: "Promemoria inizio ciclo",
            body: "Il prossimo ciclo è previsto tra 2 giorni. Prepara assorbenti e farmaci, se servono.",
            schedule: { at: d, allowWhileIdle: true }
          });
        }
      }
    }
    if (s.fertile && inp.fertileStart) {
      var f = atDate(inp.fertileStart, 9);
      if (futureOnly(f, now)) {
        out.push({
          id: IDs.fertile,
          title: "Finestra fertile",
          body: "Inizia oggi la finestra fertile stimata. Le stime sono personali, non consigli medici.",
          schedule: { at: f, allowWhileIdle: true }
        });
      }
    }
    if (s.daily) {
      out.push({
        id: IDs.daily,
        title: "Log giornaliero sintomi",
        body: "Completa il log di oggi: sintomi, umore e note restano sul dispositivo.",
        schedule: { at: nextAtTime(s.dailyTime || inp.dailyTime || "20:30", now), repeats: true, allowWhileIdle: true }
      });
    }
    return out;
  }

  function ensurePermission() {
    var p = ln();
    if (!isNative() || !p) return Promise.resolve(false);
    if (typeof p.requestPermissions !== "function") return Promise.resolve(true);
    return Promise.resolve(p.requestPermissions()).then(function (r) {
      return !!(r && (r.display === "granted" || r.granted === true));
    }, function () { return false; });
  }

  /**
   * (Ri)programma le notifiche desiderate. Nel browser è un no-op.
   * @returns {Promise<{scheduled: number, native: boolean}>}
   */
  function scheduleReminders(input) {
    var p = ln();
    if (!isNative() || !p || typeof p.schedule !== "function") {
      return Promise.resolve({ scheduled: 0, native: false });
    }
    var list = buildNotifications(input);
    var cancelIds = [IDs.preCycle, IDs.fertile, IDs.daily];
    var cancel = (typeof p.cancel === "function")
      ? Promise.resolve(p.cancel({ notifications: cancelIds.map(function (id) { return { id: id }; }) })).catch(function () { return null; })
      : Promise.resolve(null);
    return cancel.then(function () {
      if (!list.length) return { scheduled: 0, native: true };
      return Promise.resolve(p.schedule({ notifications: list })).then(function () {
        return { scheduled: list.length, native: true };
      });
    }).catch(function () { return { scheduled: 0, native: true }; });
  }

  function cancelAll() {
    var p = ln();
    if (!isNative() || !p || typeof p.cancel !== "function") return Promise.resolve(false);
    return Promise.resolve(p.cancel({
      notifications: [IDs.preCycle, IDs.fertile, IDs.daily].map(function (id) { return { id: id }; })
    })).then(function () { return true; }, function () { return false; });
  }

  return {
    ids: IDs,
    isNative: isNative,
    buildNotifications: buildNotifications,
    ensurePermission: ensurePermission,
    scheduleReminders: scheduleReminders,
    cancelAll: cancelAll
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = notificationService;
}
