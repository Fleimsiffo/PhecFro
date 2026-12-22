"use strict";
/**
 * src/platform/fileShare.js — piattaforma per salvataggio/condivisione file.
 *
 * Comportamento invariato in web: share sheet nativa con `navigator.share`
 * quando supportata, altrimenti download ancorato; una condivisione annullata
 * dall'utente non innesca mai un download a sorpresa.
 *
 * Sotto Capacitor (WebView nativo) il Blob viene scritto nella Cache tramite
 * @capacitor/filesystem e il foglio di condivisione viene aperto con
 * @capacitor/share, usando il percorso `file://` restituito dal plugin.
 * Se un plugin manca o fallisce, si ricade sulle Web APIs: la preview web
 * e il browser standard non vedono mai errori da bridge assente.
 */
var fileShare = (function () {
  function bridge() {
    if (typeof capacitorBridge !== "undefined") return capacitorBridge;
    try { return (typeof window !== "undefined" && window.capacitorBridge) || null; }
    catch (e) { return null; }
  }

  function anchorDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("Lettura del file non riuscita.")); };
      reader.onload = function () {
        var s = String((reader.result || ""));
        var i = s.indexOf(",");
        resolve(i >= 0 ? s.slice(i + 1) : s);
      };
      reader.readAsDataURL(blob);
    });
  }

  /** Percorso condivisibile: preferisce l'URI file:// di Filesystem. */
  function shareTargetFromWrite(writeResult, filename) {
    if (writeResult && typeof writeResult.uri === "string" && writeResult.uri) return writeResult.uri;
    if (writeResult && Array.isArray(writeResult.path) && writeResult.path.length) {
      return "file://" + writeResult.path.join("/");
    }
    return filename;
  }

  /**
   * Salva/condivide un file su piattaforma nativa Capacitor.
   * @returns {Promise<boolean>} true se il percorso nativo è stato gestito.
   */
  function nativeSaveOrShare(blob, filename, options, title) {
    var b = bridge();
    if (!b || !b.isNativePlatform()) return Promise.resolve(false);
    var fs = b.plugin("Filesystem");
    var share = b.plugin("Share");
    if (!fs || !share || typeof fs.writeFile !== "function" || typeof share.share !== "function") {
      return Promise.resolve(false);
    }
    return blobToBase64(blob).then(function (data) {
      return fs.writeFile({
        path: filename,
        data: data,
        directory: (fs.Directory && fs.Directory.Cache) || "CACHE",
        recursive: true
      });
    }).then(function (written) {
      var target = shareTargetFromWrite(written, filename);
      return share.share({ title: title, url: target, dialogTitle: title });
    }).then(function () { return true; }, function (err) {
      // Condivisione annullata dal sistema: percorso gestito, nessun fallback rumoroso.
      if (err && /cancel|abort/i.test(String(err.message || err))) return true;
      return false;
    }).catch(function () { return false; });
  }

  /**
   * Save or share a file (PDF, JSON, .tex) by Blob.
   * @param {Blob} blob
   * @param {string} filename
   * @param {{title?: string}} [options]
   * @returns {Promise<"shared"|"downloaded">}
   */
  function saveOrShareFile(blob, filename, options) {
    var title = (options && options.title) || "Report Clinico Ciclo Mestruale";
    return nativeSaveOrShare(blob, filename, options || {}, title).then(function (handled) {
      if (handled) return "shared";
      try {
        var file = new File([blob], filename, { type: blob.type || "application/octet-stream" });
        if (typeof navigator !== "undefined" && navigator.share && navigator.canShare &&
            navigator.canShare({ files: [file] })) {
          return navigator.share({ files: [file], title: title }).then(
            function () { return "shared"; },
            function (err) {
              if (err && err.name === "AbortError") return "downloaded";
              anchorDownload(blob, filename);
              return "downloaded";
            }
          );
        }
      } catch (e) { /* File/canShare unsupported: classic download below */ }
      anchorDownload(blob, filename);
      return "downloaded";
    });
  }

  /** PDF: comportamento storico, ora delegato al percorso generico. */
  function saveOrSharePdf(blob, filename, options) {
    var opts = options || {};
    if (!opts.type) opts = { title: opts.title, type: blob.type || "application/pdf" };
    return saveOrShareFile(blob, filename, opts);
  }

  /** Classic anchor download for any Blob (used for .tex and JSON backup). */
  function downloadBlob(blob, filename) {
    var b = bridge();
    if (b && b.isNativePlatform()) {
      return nativeSaveOrShare(blob, filename, {}, filename).then(function (handled) {
        if (handled) return "shared";
        anchorDownload(blob, filename);
        return "downloaded";
      });
    }
    anchorDownload(blob, filename);
    return Promise.resolve("downloaded");
  }

  return {
    saveOrShareFile: saveOrShareFile,
    saveOrSharePdf: saveOrSharePdf,
    downloadBlob: downloadBlob
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = fileShare;
}
