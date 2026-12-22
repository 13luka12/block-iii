/* Weekly automatic backup, Android app only: a dated copy in the phone's Documents/Block III folder, which
   stays there if the app is uninstalled. Browsers can't write files without a tap, so the web version keeps
   the backup reminder instead. The last 4 copies are kept. */
(function () {
  'use strict';
  const X = window.B3EXT, B = () => window.B3, S = () => B().state;
  const WEEK = 7 * 864e5, KEEP = 4, DIR = 'DOCUMENTS', FOLDER = 'Block III';
  const plugin = () => { const c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins ? c.Plugins.Filesystem || null : null; };
  const cfg = () => S().settings.autoBackup || {};
  let busy = false;
  const hasData = () => S().sessions.length || S().foodLog.length || S().weighIns.length;
  function run(force) {
    const p = plugin();
    if (!p || busy || !B() || !S() || cfg().off || !hasData()) return Promise.resolve(false);
    if (!force && Date.now() - (cfg().at || 0) < WEEK) return Promise.resolve(false);
    busy = true;
    const d = new Date(), z = n => (n < 10 ? '0' : '') + n;
    // The time in the name avoids clashing with a file left by an earlier install, which Android won't let us replace.
    const path = FOLDER + '/block-iii-auto-' + d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.json';
    return p.writeFile({ path, data: B().backupPayload(), directory: DIR, encoding: 'utf8', recursive: true }).then(() => {
      const files = (cfg().files || []).concat(path), old = files.splice(0, Math.max(0, files.length - KEEP));
      S().settings.autoBackup = { at: Date.now(), files, err: null };
      B().save();
      return Promise.all(old.map(f => p.deleteFile({ path: f, directory: DIR }).catch(() => {}))).then(() => true);
    }).catch(e => { S().settings.autoBackup = Object.assign({}, cfg(), { err: String((e && e.message) || e) }); B().save(); return false; })
      .then(ok => { busy = false; return ok; });
  }
  const healthy = () => !!plugin() && !cfg().off && !cfg().err && Date.now() - (cfg().at || 0) < 2 * WEEK;
  X.moreCards.unshift(() => {
    const b = B(), c = cfg();
    if (!plugin()) return '';
    return '<section class="card"><div class="eyebrow">Automatic backup</div>' +
      '<label class="chk"><input type="checkbox" id="ab-on"' + (c.off ? '' : ' checked') + '> Save a copy every week</label>' +
      '<div class="li"><span>Last copy</span><b>' + (c.at ? b.fmtDate(c.at) : 'None yet') + '</b></div>' +
      (c.err ? '<div class="insight warn"><p>The last try failed: ' + b.esc(c.err) + '</p></div>' : '') +
      (c.off ? '' : '<button class="btn ghost" data-act="ab-now">Save a copy now</button>') +
      '<p class="muted small">Goes to Documents → Block III on this phone and survives uninstalling the app. It won\'t help if you lose the phone, so share a backup to Google Drive about once a month too.</p></section>';
  });
  X.actions['ab-now'] = () => run(true).then(ok => { B().render(); B().toast(ok ? 'Copy saved to Documents → Block III' : 'Couldn\'t save the copy'); });
  X.changes.push(t => {
    if (t.id !== 'ab-on') return false;
    S().settings.autoBackup = Object.assign({}, cfg(), { off: !t.checked }); B().save(); B().render(); return true;
  });
  setTimeout(() => run(), 4000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => run(), 1500); });
  window.B3Backup = { run, healthy };
})();
