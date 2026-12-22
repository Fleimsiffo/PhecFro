"use strict";
/**
 * src/platform/nativeShell.js — guscio nativo: storage persistente, status
 * bar e pulsante hardware Android. Tutto è no-op nel browser.
 *
 * - requestPersistentStorage(): `navigator.storage.persist()` una tantum,
 *   così il WebView mobile tratta IndexedDB come archiviazione persistente.
 * - setStatusBarTheme(theme): colora la status bar con la superficie del
 *   tema attivo (chiaro #ff5a8a, fucsia #fef1fa, scuro #1d081c) tramite
 *   @capacitor/status-bar; nel browser cambia solo il meta theme-color
 *   (già fatto da app.js, qui come integrazione difensiva).
 * - bindBackButton(handlers): su Android il tasto indietro chiude primo
 *   lo sheet aperto, altrimenti torna alla tab Oggi; su Oggi non fa nulla
 *   (lascia uscire dal WebView/interfaccia di sistema).
 */
var nativeShell = (function () {
  var started = false;

  function bridge() {
    if (typeof capacitorBridge !== "undefined") return capacitorBridge;
    try { return (typeof window !== "undefined" && window.capacitorBridge) || null; }
    catch (e) { return null; }
  }

  function plugin(name) {
    var b = bridge();
    return b ? b.plugin(name) : null;
  }

  function isNative() {
    var b = bridge();
    return !!(b && b.isNativePlatform());
  }

  function requestPersistentStorage() {
    try {
      if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.persist) {
        return Promise.resolve(navigator.storage.persist()).then(function (ok) { return !!ok; },
          function () { return false; });
      }
    } catch (e) { /* storage non disponibile */ }
    return Promise.resolve(false);
  }

  var THEME_COLORS = { light: "#ff5a8a", fuchsia: "#fef1fa", dark: "#1d081c" };

  function hexToRgb(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function setStatusBarTheme(theme) {
    var color = THEME_COLORS[theme] || THEME_COLORS.light;
    var sb = plugin("StatusBar");
    if (!isNative() || !sb) return Promise.resolve(false);
    var ops = [];
    if (typeof sb.setBackgroundColor === "function") {
      ops.push(Promise.resolve(sb.setBackgroundColor({ color: color })).catch(function () { return null; }));
    }
    if (typeof sb.setStyle === "function") {
      var rgb = hexToRgb(color);
      var darkText = rgb ? (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) > 150 : theme !== "dark";
      ops.push(Promise.resolve(sb.setStyle({ style: darkText ? "DARK" : "LIGHT" })).catch(function () { return null; }));
    }
    return Promise.all(ops).then(function () { return true; });
  }

  /**
   * Registra il gestore back Android.
   * @param {{hasOpenSheet: function(): boolean, closeSheets: function(),
   *          goToday: function(), currentScreen: function(): string}} handlers
   * @returns {boolean} true se registrato (solo nativo)
   */
  function bindBackButton(handlers) {
    if (started) return false;
    var app = plugin("App");
    var b = bridge();
    if (!isNative() || !app || typeof app.addListener !== "function" || !handlers) return false;
    var platform = (b && b.platform && b.platform()) || "";
    if (platform && platform !== "android") return false;
    started = true;
    try {
      app.addListener("backButton", function () {
        try {
          if (handlers.hasOpenSheet && handlers.hasOpenSheet()) { handlers.closeSheets(); return; }
          if (handlers.currentScreen && handlers.currentScreen() !== "today") { handlers.goToday(); return; }
          // Già su Oggi senza sheet: lascia la gestione predefinita (uscita app).
        } catch (e) { /* noop */ }
      });
      return true;
    } catch (e) { return false; }
  }

  return {
    isNative: isNative,
    requestPersistentStorage: requestPersistentStorage,
    setStatusBarTheme: setStatusBarTheme,
    bindBackButton: bindBackButton
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = nativeShell;
}
