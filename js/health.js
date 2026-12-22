/* Garmin and other wearables, via Android Health Connect. Only works inside the Block III Android app
   (this same web app bundled in a thin wrapper), because browsers can't reach Health Connect.
   Reads steps, sleep, resting heart rate, weight and recorded activities. Never writes anything to Health Connect.
   Manual entries win: if you typed your sleep or weight for a day, the device value doesn't replace it. */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition;
  const B = () => window.B3;
  const S = () => B().state;
  const live = k => N.live(S()[k], S().deleted);
  const RELEASES = 'https://github.com/13luka12/block-iii/releases/latest';
  const READ = ['steps', 'sleep', 'weight', 'restingHeartRate', 'workouts'];
  // Recorded activities that count as aerobic. true = vigorous. Strength, yoga and the like are left out.
  const AEROBIC = { walking: false, hiking: false, cycling: false, bikingStationary: false, swimming: false, swimmingPool: false, swimmingOpenWater: false, elliptical: false, rowing: false, rowingMachine: false,
    dancing: false, dance: false, stairClimbing: false, stairClimbingMachine: false, soccer: false, basketball: false, tennis: false, skating: false, running: true, runningTreadmill: true, highIntensityIntervalTraining: true };
  const LABEL = { bikingStationary: 'Indoor bike', runningTreadmill: 'Treadmill run', highIntensityIntervalTraining: 'HIIT', swimmingPool: 'Swimming', swimmingOpenWater: 'Swimming', rowingMachine: 'Rowing', stairClimbing: 'Stairs', stairClimbingMachine: 'Stairs', walking: 'Walk', running: 'Run', cycling: 'Ride', hiking: 'Hike' };
  const plugin = () => {
    const c = window.Capacitor;
    return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Health ? c.Plugins.Health : null;
  };
  const touch = o => { o.updatedAt = Date.now(); return o; };
  let busy = false, lastErr = null;

  // Pure merge of device data into state (unit-tested without a phone).
  function ingest(st, data, now) {
    const byDay = {};
    (st.daily || []).forEach(d => { byDay[d.day] = d; });
    const put = (day, k, v) => {
      let d = byDay[day];
      if (!d) { d = byDay[day] = { id: 'hc-' + day, day }; st.daily.push(d); }
      if (d[k] !== v) { d[k] = v; touch(d); }
    };
    (data.steps || []).forEach(s => { if (s.value >= 0) put(N.dayKey(Date.parse(s.startDate)), 'steps', Math.round(s.value)); });
    (data.rhr || []).forEach(s => { if (s.value > 25 && s.value < 140) put(N.dayKey(Date.parse(s.startDate)), 'rhr', Math.round(s.value)); });
    // Sleep: sum asleep stages, credited to the morning you woke up.
    const sleepByDay = {};
    (data.sleep || []).forEach(s => {
      const st0 = Date.parse(s.startDate), en = Date.parse(s.endDate);
      if (!(en > st0)) return;
      const stages = Array.isArray(s.stages) && s.stages.length ? s.stages : [{ startDate: s.startDate, endDate: s.endDate, stage: s.sleepState || 'asleep' }];
      const mins = stages.reduce((t, g) => {
        const kind = g.stage || g.sleepState || 'asleep';
        if (kind === 'awake' || kind === 'inBed' || kind === 'outOfBed') return t;
        return t + Math.max(0, (Date.parse(g.endDate) - Date.parse(g.startDate)) / 6e4);
      }, 0);
      const day = N.dayKey(en);
      sleepByDay[day] = (sleepByDay[day] || 0) + mins;
    });
    const manualSleep = {};
    N.live(st.sleep, st.deleted).forEach(x => { if (x.src !== 'hc') manualSleep[x.day] = 1; });
    Object.keys(sleepByDay).forEach(day => {
      if (manualSleep[day] || sleepByDay[day] < 60) return;
      const hours = Math.round(sleepByDay[day] / 60 * 4) / 4;
      const id = 'hc-sl-' + day, ex = st.sleep.find(x => x.id === id);
      if (ex) { if (ex.hours !== hours) { ex.hours = hours; touch(ex); } } else st.sleep.push(touch({ id, day, hours, q: null, src: 'hc' }));
    });
    const manualW = {};
    N.live(st.weighIns, st.deleted).forEach(w => { if (!String(w.id).startsWith('hc-')) manualW[N.dayKey(w.at)] = 1; });
    (data.weight || []).forEach(s => {
      const at = Date.parse(s.startDate), day = N.dayKey(at);
      if (!(s.value > 20 && s.value < 400) || manualW[day]) return;
      const id = 'hc-w-' + (s.platformId || at);
      if (!st.weighIns.some(w => w.id === id)) st.weighIns.push({ id, at, kg: Math.round(s.value * 100) / 100, src: 'hc' });
    });
    // A session you typed in for the same activity and day wins over the watch's copy.
    st.cardio = st.cardio || [];
    (data.workouts || []).forEach(x => {
      const at = Date.parse(x.startDate), min = Math.round((x.duration > 0 ? x.duration : (Date.parse(x.endDate) - at) / 1000) / 60);
      if (!(x.workoutType in AEROBIC) || !(min >= 5 && min < 1000)) return;
      const day = N.dayKey(at), name = LABEL[x.workoutType] || x.workoutType.charAt(0).toUpperCase() + x.workoutType.slice(1), id = 'hc-c-' + (x.platformId || at);
      if (st.cardio.some(c => c.id === id) || N.live(st.cardio, st.deleted).some(c => c.src !== 'hc' && c.day === day && c.name === name)) return;
      st.cardio.push(touch({ id, at, day, min, name, vig: AEROBIC[x.workoutType], src: 'hc' }));
    });
    st.weighIns.sort((a, b) => a.at - b.at);
    st.healthSync = touch(Object.assign({}, st.healthSync || {}, { connected: true, lastSync: now }));
    return st;
  }

  function sync(interactive) {
    const h = plugin();
    if (!h || busy) return Promise.resolve(false);
    busy = true; lastErr = null;
    const end = new Date(), start = new Date(end.getTime() - 21 * 864e5);
    const range = { startDate: start.toISOString(), endDate: end.toISOString() };
    return h.isAvailable().then(av => {
      if (!av || !av.available) throw new Error('Health Connect isn\'t available on this phone' + (av && av.reason ? ' (' + av.reason + ')' : ''));
      return interactive ? h.requestAuthorization({ read: READ }) : null;
    }).then(() => Promise.all([
      h.queryAggregated(Object.assign({ dataType: 'steps', bucket: 'day', aggregation: 'sum' }, range)).then(r => r.samples).catch(() => []),
      h.queryAggregated(Object.assign({ dataType: 'restingHeartRate', bucket: 'day', aggregation: 'average' }, range)).then(r => r.samples).catch(() => []),
      h.readSamples(Object.assign({ dataType: 'sleep', limit: 200 }, range)).then(r => r.samples).catch(() => []),
      h.readSamples(Object.assign({ dataType: 'weight', limit: 200 }, range)).then(r => r.samples).catch(() => []),
      h.queryWorkouts ? h.queryWorkouts(Object.assign({ limit: 100 }, range)).then(r => r.workouts).catch(() => []) : []
    ])).then(([steps, rhr, sleep, weight, workouts]) => {
      ingest(S(), { steps, rhr, sleep, weight, workouts }, Date.now());
      B().save(); B().render();
      if (interactive) B().toast('Synced from Health Connect');
      return true;
    }).catch(err => {
      lastErr = String(err && err.message || err);
      if (interactive) B().toast(lastErr);
      B().render();
      return false;
    }).then(r => { busy = false; return r; });
  }

  function card() {
    const b = B(), st = S(), hs = st.healthSync || {};
    let h = '<section class="card"><div class="eyebrow">Garmin · Health Connect</div>';
    if (!plugin()) {
      return h + '<p class="muted small">Steps, sleep, resting heart rate and weight from your Garmin can come in automatically, but only in the Block III Android app: browsers can\'t read Android\'s Health Connect. The Android app is this same app in a thin wrapper, and works fully offline.</p>' +
        '<a class="btn ghost" href="' + RELEASES + '" target="_blank" rel="noopener">Get the Android app</a>' +
        '<p class="muted small">Moving over: tap Back up / share here first, then Restore in the Android app. They keep separate copies of your data.</p></section>';
    }
    h += hs.connected ? '<div class="li"><span>Last sync</span><b>' + (hs.lastSync ? b.fmtDate(hs.lastSync) + ' ' + new Date(hs.lastSync).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) : 'Never') + '</b></div>' : '';
    if (lastErr) h += '<div class="insight warn"><p>' + b.esc(lastErr) + '</p></div>';
    h += '<button class="btn" data-act="hc-sync">' + (hs.connected ? 'Sync now' : 'Connect Health Connect') + '</button>' +
      '<p class="muted small">In Garmin Connect, switch on Health Connect (Settings → Connected Apps) so your Vívosmart data reaches it. Garmin sometimes writes steps late: if a day looks low, sync again later. Walks, runs and rides you record on the watch count toward your weekly cardio; tap Sync now once to allow that. Calories burned from the watch are not used for food targets: wrist-worn calorie estimates are much less accurate than your logging plus weight trend.</p></section>';
    return h;
  }

  // Android app only: tell the user when a newer build is out (the app is bundled, so it doesn't self-update).
  X.homeCards.unshift(() => {
    const N2 = window.B3Native, u = N2 && N2.update;
    if (!u) return '';
    return '<section class="card accent"><div class="eyebrow">Update available</div><b>Block III ' + B().esc(u.version) + ' for Android</b>' +
      (u.notes ? '<p class="muted small">' + B().esc(u.notes) + '</p>' : '') +
      '<p class="muted small">Back up first (More → Back up / share), then install the new APK over this one. Your data stays.</p>' +
      '<a class="btn" href="' + N2.RELEASES + '" target="_blank" rel="noopener">Download update</a></section>';
  });
  if (window.B3Native) setTimeout(() => window.B3Native.checkUpdate().then(u => { if (u && B() && B().state) B().render(); }), 3000);
  X.moreCards.push(card);
  X.actions['hc-sync'] = () => sync(true);
  // Quiet sync when the app opens or comes back to the front, at most every 30 minutes.
  const maybe = () => {
    const st = B() && B().state; if (!st || !plugin() || !(st.healthSync && st.healthSync.connected)) return;
    if (Date.now() - (st.healthSync.lastSync || 0) > 30 * 6e4) sync(false);
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(maybe, 800); });
  setTimeout(maybe, 2500);
  window.B3Health = { ingest, sync, plugin };
})();
