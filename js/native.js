/* Sharing and saving files. In Chrome this uses the Web Share API and downloads; inside the Block III Android
   app (Capacitor WebView) neither works, so files go through the native Filesystem and Share plugins. */
(function (root) {
  'use strict';
  const cap = () => root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform() ? root.Capacitor : null;
  const plug = n => { const c = cap(); return c && c.Plugins ? c.Plugins[n] : null; };
  const isNative = () => !!cap();
  const toB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });

  // Share one or more files (Blob + name), with optional text. Returns a promise; rejects if nothing could share.
  function shareFiles(items, title, text) {
    const FS = plug('Filesystem'), SH = plug('Share');
    if (FS && SH) {
      return Promise.all(items.map(it => toB64(it.blob).then(data => FS.writeFile({ path: it.name, data, directory: 'CACHE' })).then(r => r.uri)))
        .then(files => SH.share({ title, text, files, dialogTitle: title }));
    }
    let files = null;
    try { files = items.map(it => new File([it.blob], it.name, { type: it.blob.type })); } catch (e) { files = null; }
    if (files && navigator.canShare && navigator.canShare({ files })) return navigator.share({ files, title, text });
    if (navigator.share && text) return navigator.share({ title, text });
    return Promise.reject(new Error('share-unavailable'));
  }
  function shareText(title, text) {
    const SH = plug('Share');
    if (SH) return SH.share({ title, text, dialogTitle: title });
    if (navigator.share) return navigator.share({ title, text });
    return Promise.reject(new Error('share-unavailable'));
  }
  // Save a file: a download in Chrome; in the Android app, the share sheet (save to Drive, Files, etc.).
  function saveFile(blob, name, title) {
    if (isNative()) return shareFiles([{ blob, name }], title || name);
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    return Promise.resolve();
  }
  root.B3Native = { isNative, shareFiles, shareText, saveFile };
})(typeof window !== 'undefined' ? window : globalThis);
