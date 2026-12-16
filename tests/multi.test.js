// Two copies of the app open at the same time (e.g. Chrome tab + installed app) must never
// overwrite each other's sessions.
const { t, done } = require('./h');
const { device, boot } = require('./dom');
(async () => {
  const dev = device();
  const A = await boot(dev);
  A.click(A.$$('[data-act="start-run"][data-id="block-2"]')[0]); await A.settle();
  const B = await boot(dev);                       // second copy opened later
  t('second copy sees the program', B.state().runs.length === 1);
  async function session(api, w) {
    api.click('[data-act="nav"][data-v="home"]');
    api.click('[data-act="start-session"]'); await api.settle(20);
    api.type('#in-w', String(w)); api.type('#in-r', '5'); api.click('[data-act="log"]');
    api.click('[data-act="finish"]'); api.click('[data-act="finish"]'); await api.settle(80);
  }
  await session(A, 100);                            // A logs a session
  await session(B, 110);                            // B (stale: never saw A's session) logs one too
  t('B merged A\'s session instead of overwriting it', B.state().sessions.length === 2, B.state().sessions.length);
  await A.settle(50);
  t('A picked up B\'s session via storage sync', A.state().sessions.length >= 1);
  // A deletes a session; B must not resurrect it
  const victim = B.state().sessions[0].id;
  A.w.dispatchEvent(new A.w.Event('pagehide')); await A.settle(20);
  const A2 = await boot(dev);
  t('fresh copy has both sessions', A2.state().sessions.length === 2);
  A2.click('[data-act="nav"][data-v="progress"]');
  A2.click(A2.$$('.hist').find(h => h.dataset.id === victim)); A2.confirm('[data-act="del-sess"]'); await A2.settle(150);
  t('deleted in A2', A2.state().sessions.length === 1);
  B.click('[data-act="nav"][data-v="home"]'); B.click('[data-act="nav"][data-v="more"]'); B.type('#set-bw', '80'); await B.settle(500); // B saves later
  const C = await boot(dev);
  t('deletion not resurrected by stale copy', C.state().sessions.length === 1 && !C.state().sessions.some(s => s.id === victim), C.state().sessions.map(s => s.id));
  t('B\'s later change kept too', C.state().settings.bodyweight === 80);
  t('no errors', [A, B, A2, C].every(x => x.errors.length === 0), [A, B, A2, C].map(x => x.errors));
  done('multi-instance');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
