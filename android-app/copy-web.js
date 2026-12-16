// Copies the web app (repo root) into www/ as the offline fallback bundled in the APK.
// The app itself loads from GitHub Pages (server.url) so web updates arrive without a new APK.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'www');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const skip = new Set(['android-app', 'tests', '.git', '.github', 'node_modules']);
(function copy(src, dst) {
  for (const n of fs.readdirSync(src)) {
    if (skip.has(n)) continue;
    const s = path.join(src, n), d = path.join(dst, n);
    if (fs.statSync(s).isDirectory()) { fs.mkdirSync(d); copy(s, d); } else fs.copyFileSync(s, d);
  }
})(root, out);
console.log('web app copied to www/');
