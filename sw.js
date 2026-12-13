/* PhecFro service worker — PWA offline (solo tecnologie web standard).
 * Strategia cache-first per l'intera app shell, con versione esplicita:
 * a ogni aggiornamento dei file pubblicati alza CACHE_VERSION e, alla
 * prossima attivazione, le cache delle versioni precedenti vengono
 * eliminate. Tutti i percorsi sono relativi alla posizione di questo
 * worker (BASE): l'app funziona anche in una sottocartella (es. GitHub
 * Pages), non solo alla radice del dominio. I dati dell'utente restano
 * in IndexedDB sul dispositivo: qui vengono memorizzati solo i file
 * statici dell'app, mai dati sanitari. */
var CACHE_VERSION = "phecFro-v7-pwa80";
var BASE = new URL("./", self.location.href).href;
var SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./manifest.json",
  "./cycleAnalyticsEngine.js",
  "./analytics-dashboard.js",
  "./clinicalReport.js",
  "./app.js",
  "./src/engine/latexGenerator.js",
  "./src/storage/cycleRepository.js",
  "./src/platform/capacitorBridge.js",
  "./src/platform/fileShare.js",
  "./src/platform/notificationService.js",
  "./src/platform/nativeShell.js",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./screenshots/wide.png",
  "./screenshots/narrow.png",
  "./screenshots/screenshot-wide.png",
  "./screenshots/screenshot-mobile.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      var urls = SHELL.map(function (p) { return new URL(p, BASE).href; });
      return cache.addAll(urls);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE_VERSION ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("probe") >= 0) return;

  if (req.mode === "navigate") {
    // Cache-first anche per la pagina: in aereo si avvia dalla copia locale.
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return caches.match(new URL("./index.html", BASE).href).then(function (shell) {
          return shell || fetch(req);
        });
      })
    );
    return;
  }

  // Asset statici: prima la cache, poi la rete (aggiornando la copia).
  // Le pagine diagnostiche non vengono mai servite dalla cache: un file
  // test (es. probe_arch.html) deve sempre riflettere il disco corrente.
  if (url.pathname.indexOf("probe") >= 0) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      if (cached) return cached;
      // Route profonda (es. /features/copilot): i percorsi relativi si
      // risolvono sotto la route e darebbero 404. Serviamo il file con lo
      // stesso nome dalla shell precache, e la sua prova di rete non deve
      // registrare errori in console.
      return network.then(function (res) {
        if (res && res.ok) return res;
        var name = url.pathname.split("/").filter(Boolean).pop() || "";
        return caches.match(new URL("./" + name, BASE).href)
          .then(function (shell) { return shell || res; });
      });
    })
  );
});
