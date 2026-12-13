"use strict";
/**
 * src/platform/capacitorBridge.js — runtime Capacitor bridge (browser twin).
 *
 * Nella preview web questo file non fa nulla di visibile: rileva la presenza
 * del bridge iniettato da Capacitor (`window.Capacitor`) e risolve i plugin
 * installati. Quando il bridge è assente (browser standard), ogni funzione
 * ritorna in modo sicuro e gli adapter usano le Web APIs esistenti.
 *
 * In un progetto creato con `npx cap add android|ios`, Capacitor espone:
 *   window.Capacitor.Plugins.Filesystem / .Share / .LocalNotifications /
 *   .StatusBar / .App   e   window.Capacitor.isNativePlatform()
 * Qui non si importano moduli npm: il file deve funzionare anche quando
 * `node_modules` non esiste (preview Craft Anything / serving statico).
 */
var capacitorBridge = (function () {
  function cap() {
    try {
      var c = (typeof window !== "undefined") ? window.Capacitor : null;
      return c || null;
    } catch (e) { return null; }
  }

  function isNativePlatform() {
    var c = cap();
    if (!c) return false;
    try {
      if (typeof c.isNativePlatform === "function") return !!c.isNativePlatform();
    } catch (e) { return false; }
    return !!c.Plugins;
  }

  function platform() {
    var c = cap();
    if (!c) return null;
    try {
      if (typeof c.getPlatform === "function") return c.getPlatform() || null;
    } catch (e) { /* fall through */ }
    return isNativePlatform() ? "native" : null;
  }

  function plugin(name) {
    var c = cap();
    if (!c || !c.Plugins) return null;
    var p = c.Plugins[name];
    return (p && typeof p === "object") ? p : null;
  }

  /** Richiama un metodo del plugin risolto dal bridge; rigetta se assente. */
  function call(name, method, args) {
    var p = plugin(name);
    if (!p || typeof p[method] !== "function") {
      return Promise.reject(new Error("Plugin Capacitor non disponibile: " + name + "." + method));
    }
    try {
      return Promise.resolve(p[method](args));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  return {
    cap: cap,
    isNativePlatform: isNativePlatform,
    platform: platform,
    plugin: plugin,
    call: call
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = capacitorBridge;
}
