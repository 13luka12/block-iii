/* Form check: film a set side-on, and the phone measures reps, range of motion and tempo.
   MediaPipe Pose runs on the phone (WebAssembly); the video never leaves it. Only a small summary is
   saved. Key frames can be shared to Claude for a written critique, if you choose. */
(function () {
  'use strict';
  const X = window.B3EXT, P = window.Pose, EX = window.EX, EXERCISES = window.EXERCISES;
  const B = () => window.B3;
  const S = () => B().state;
  const ui = () => B().ui;
  const live = k => window.Nutrition.live(S()[k], S().deleted);
  const FPS = 12, MAX_SEC = 60;
  const BASE = 'vendor/mediapipe/';
  let job = null;          // current analysis: { status, progress, res, fb, frames, shots, url, cancel }
  let landmarker = null;   // cached PoseLandmarker
  const supported = d => !!P.signalFor(d);

  function exOptions(sel) {
    const st = S(), recent = {};
    (st.sessions || []).slice(-30).forEach(s => (s.exercises || []).forEach(e => { recent[e.exId] = 1; }));
    const list = EXERCISES.filter(supported);
    const mine = list.filter(d => recent[d.id]), rest = list.filter(d => !recent[d.id]);
    const opt = d => '<option value="' + d.id + '"' + (d.id === sel ? ' selected' : '') + '>' + B().esc(d.name) + '</option>';
    return (mine.length ? '<optgroup label="Recent">' + mine.map(opt).join('') + '</optgroup>' : '') + '<optgroup label="All supported">' + rest.map(opt).join('') + '</optgroup>';
  }

  function viewForm() {
    const b = B(), exId = ui().formEx || 'back_squat', d = EX[exId];
    let h = '<button class="back" data-act="nav" data-v="progress">' + b.ICON.left + ' Progress</button>' +
      '<section class="card"><div class="eyebrow">Form check</div><h2>Film a set, get the numbers</h2>' +
      '<label class="field"><span class="small muted">Exercise</span><select id="form-ex">' + exOptions(exId) + '</select></label>';
    if (!job || job.status === 'idle') {
      h += '<ol class="steps small"><li>Prop the phone at about hip height, 2–3 m away, <b>side-on</b> to you.</li><li>Get your whole body in frame, then start recording a second before the first rep.</li><li>Keep the clip under a minute. Good light helps.</li></ol>' +
        '<div class="btn-row"><label class="btn file">Record a set<input type="file" accept="video/*" capture="environment" data-form-file="1"></label>' +
        '<label class="btn ghost file">Choose a video<input type="file" accept="video/*" data-form-file="1"></label></div>' +
        '<p class="muted small">Runs on your phone: the video isn\'t uploaded or saved. The first check downloads the pose model (about 25 MB, then cached for offline use).</p>';
    } else if (job.status === 'loading' || job.status === 'running') {
      h += '<div class="prog"><i style="width:' + Math.round((job.progress || 0) * 100) + '%"></i></div><p class="muted small" id="form-status">' + b.esc(job.msg || 'Working…') + '</p>' +
        '<button class="btn ghost" data-act="form-cancel">Cancel</button>';
    } else if (job.status === 'error') {
      h += '<div class="insight warn"><p>' + b.esc(job.msg) + '</p></div><button class="btn" data-act="form-reset">Try another clip</button>';
    } else if (job.status === 'done') {
      h += resultHtml(job, d);
    }
    h += '</section>';
    h += historyHtml(exId);
    h += '<section class="card"><div class="eyebrow">What this can and can\'t tell you</div><p class="muted small">Phone pose tracking measured squat knee angles within about 7° of lab motion capture, but only from a side view. It\'s good for rep count, depth and range consistency, half reps and tempo across sessions. It can\'t judge subtle technique, joint loading or injury risk: for that, the Claude review or a coach watching in person is better.</p></section>';
    return h;
  }

  function chart(res) {
    const ys = res.series, ts = res.times, W = 320, H = 110;
    const vals = ys.filter(v => v != null);
    if (vals.length < 2) return '';
    const lo = Math.min(...vals) - 5, hi = Math.max(...vals) + 5, t0 = ts[0], t1 = ts[ts.length - 1] || 1;
    const X = t => ((t - t0) / Math.max(0.01, t1 - t0)) * (W - 10) + 5, Y = v => H - 8 - ((v - lo) / (hi - lo)) * (H - 16);
    let path = '', pen = false;
    ys.forEach((v, i) => { if (v == null) { pen = false; return; } path += (pen ? 'L' : 'M') + X(ts[i]).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; });
    const dots = res.reps.map(r => '<circle cx="' + X(r.at).toFixed(1) + '" cy="' + Y(r.end).toFixed(1) + '" r="4" class="' + (r.short ? 'short' : '') + '"/>').join('');
    return '<svg class="chart fchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Joint angle over time"><path d="' + path + '"/>' + dots + '</svg>';
  }
  function resultHtml(j, d) {
    const b = B(), r = j.res;
    let h = '';
    if (r.ok) {
      h += '<div class="stats4">' + b.stat(r.count, 'Reps') + b.stat(r.endMedian + '°', r.endKind === 'depth' ? 'Depth' : r.endKind === 'lockout' ? 'Lockout' : 'Peak') +
        b.stat('±' + r.endSd + '°', 'Rep to rep', r.endSd > 12 ? 'warn' : '') + b.stat(r.lowering + '/' + r.lifting + 's', 'Down/up') + '</div>' + chart(r) +
        '<p class="muted small">' + b.esc(r.label) + ' for each rep (dots). Red dots are short reps.</p>';
      h += '<table class="reps"><tr><th>Rep</th><th>' + (r.endKind === 'depth' ? 'Depth' : 'End') + '</th><th>ROM</th><th>Down</th><th>Up</th></tr>' +
        r.reps.map((x, i) => '<tr class="' + (x.short ? 'short' : '') + '"><td>' + (i + 1) + '</td><td>' + x.end + '°' + (x.belowParallel ? ' ✓' : '') + '</td><td>' + x.rom + '°</td><td>' + x.lowering + 's</td><td>' + x.lifting + 's</td></tr>').join('') + '</table>';
    }
    h += j.fb.map(f => '<div class="insight ' + (f.tone === 'good' ? 'good' : f.tone === 'warn' ? 'warn' : '') + '"><p>' + b.esc(f.text) + '</p></div>').join('');
    if (j.shots && j.shots.length) h += '<div class="shots">' + j.shots.map(s => '<figure><img src="' + s.url + '" alt="' + b.esc(s.label) + '"><figcaption>' + b.esc(s.label) + '</figcaption></figure>').join('') + '</div>';
    h += '<div class="btn-row">' + (j.shots && j.shots.length ? '<button class="btn" data-act="form-claude">Ask Claude about my form</button>' : '') + '<button class="btn ghost" data-act="form-reset">Check another set</button></div>';
    if (j.shots && j.shots.length) h += '<p class="muted small">Shares these still frames and the numbers to the Claude app through your share menu. Nothing is sent unless you pick Claude there.</p>';
    return h;
  }
  function historyHtml(exId) {
    const b = B(), list = live('formChecks').filter(x => x.exId === exId).sort((a, c) => c.at - a.at);
    if (!list.length) return '';
    return '<section class="card"><div class="eyebrow">Earlier checks · ' + b.esc(b.exName(exId)) + '</div>' +
      list.slice(0, 8).map(x => '<div class="li"><span>' + b.fmtDate(x.at) + '<br><small class="muted">' + x.count + ' reps' + (x.viewOk ? '' : ' · not side-on') + '</small></span><span class="num small">' + b.esc(x.summary) + '<br><small class="muted">±' + x.endSd + '° · ' + x.lowering + '/' + x.lifting + ' s</small></span></div>').join('') + '</section>';
  }

  // ---------------------------------------------------------- running the model
  function setStatus(msg, progress) {
    if (!job) return;
    job.msg = msg; if (progress != null) job.progress = progress;
    const el = document.getElementById('form-status'), bar = document.querySelector('.prog i');
    if (el) el.textContent = msg;
    if (bar) bar.style.width = Math.round((job.progress || 0) * 100) + '%';
  }
  function loadModel() {
    if (landmarker) return Promise.resolve(landmarker);
    return import(new URL(BASE + 'vision_bundle.mjs', location.href).href).then(mp => {
      return mp.FilesetResolver.forVisionTasks(new URL(BASE + 'wasm', location.href).href).then(fs => {
        const make = delegate => mp.PoseLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: new URL(BASE + 'pose_landmarker_full.task', location.href).href, delegate },
          runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5
        });
        return make('GPU').catch(() => make('CPU'));
      });
    }).then(l => { landmarker = l; return l; });
  }
  const seek = (v, t) => new Promise((res, rej) => {
    const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); };
    const to = setTimeout(() => { v.removeEventListener('seeked', done); rej(new Error('seek timeout')); }, 4000);
    v.addEventListener('seeked', done); v.currentTime = t;
  });
  function run(file) {
    const exId = ui().formEx || 'back_squat', d = EX[exId];
    if (!supported(d)) { job = { status: 'error', msg: 'That exercise isn\'t supported for form check yet.' }; return B().render(); }
    const my = job = { status: 'loading', progress: 0, msg: 'Loading the pose model…', exId };
    B().render();
    const url = URL.createObjectURL(file);
    my.url = url;
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const meta = new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('This video format couldn\'t be opened. Try recording with the phone\'s camera app.')); });
    Promise.all([loadModel(), meta]).then(([lm]) => {
      if (job !== my) return;
      my.status = 'running'; B().render();
      const dur = Math.min(v.duration || 0, MAX_SEC), aspect = (v.videoWidth || 16) / (v.videoHeight || 9);
      if (!(dur > 1)) throw new Error('The clip is too short. Record the whole set.');
      const frames = [];
      let t = 0, lastTs = -1;
      const step = () => {
        if (job !== my) return Promise.resolve(null);
        if (t > dur) return Promise.resolve(frames);
        return seek(v, t).then(() => {
          const ts = Math.max(lastTs + 1, Math.round(t * 1000)); lastTs = ts;
          const r = lm.detectForVideo(v, ts);
          if (r && r.landmarks && r.landmarks[0]) frames.push({ t, lm: r.landmarks[0].map(p => ({ x: p.x, y: p.y, visibility: p.visibility == null ? 1 : p.visibility })) });
          setStatus('Analysing ' + Math.round(t) + ' of ' + Math.round(dur) + ' s…', t / dur);
          t += 1 / FPS;
          return step();
        });
      };
      return step().then(fr => {
        if (!fr || job !== my) return;
        const res = P.analyse(fr, d, { aspect });
        const prev = live('formChecks').filter(x => x.exId === exId && x.endMedian != null).sort((a, c) => c.at - a.at)[0];
        my.res = res; my.frames = fr;
        my.fb = P.feedback(res, d, prev ? { ok: true, endMedian: prev.endMedian } : null);
        return (res.ok ? captureShots(v, fr, res, aspect) : Promise.resolve([])).then(shots => {
          my.shots = shots; my.status = 'done';
          if (res.ok) {
            S().formChecks.push({ id: 'fc-' + B().uid(), at: Date.now(), updatedAt: Date.now(), exId, count: res.count, endMedian: res.endMedian, endSd: res.endSd,
              romMedian: res.romMedian, lowering: res.lowering, lifting: res.lifting, shortReps: res.shortReps, belowParallel: res.belowParallel,
              viewOk: res.view.ok, summary: res.summary, reps: res.reps.map(r => ({ end: r.end, rom: r.rom, lowering: r.lowering, lifting: r.lifting, short: r.short })) });
            B().save();
          }
          B().render();
        });
      });
    }).catch(err => {
      if (job !== my) return;
      my.status = 'error';
      my.msg = (err && err.message && !/^\w+Error:/.test(err.message) ? err.message : 'Couldn\'t analyse the video.') + (landmarker ? '' : ' If this is the first check, make sure you have signal so the model can download.');
      B().render();
    });
  }
  // Still frames at the deepest and shallowest reps, with the tracked joints drawn on.
  function captureShots(v, frames, res, aspect) {
    const picks = [];
    const sorted = res.reps.slice().sort((a, b) => (res.endKind === 'lockout' ? b.end - a.end : a.end - b.end));
    if (sorted[0]) picks.push({ rep: sorted[0], label: 'Fullest rep (' + sorted[0].end + '°)' });
    const worst = sorted[sorted.length - 1];
    if (worst && worst !== sorted[0]) picks.push({ rep: worst, label: 'Shortest rep (' + worst.end + '°)' });
    const W = 480, H = Math.round(W / aspect);
    const out = [];
    let p = Promise.resolve();
    picks.forEach(pk => {
      p = p.then(() => seek(v, frames[pk.rep.frame].t)).then(() => {
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d');
        g.drawImage(v, 0, 0, W, H);
        const lm = frames[pk.rep.frame].lm;
        const L = P.L, side = res.side === 'l' ? 'l' : 'r';
        const chain = [[side + 's', side + 'e', side + 'w'], [side + 's', side + 'h', side + 'k', side + 'a']].map(ch => ch.map(k => lm[L[k]]));
        g.lineWidth = 4; g.strokeStyle = '#9B7BFF'; g.fillStyle = '#F2F0EB';
        chain.forEach(ch => { g.beginPath(); ch.forEach((pt, i) => { if (!pt) return; const x = pt.x * W, y = pt.y * H; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); ch.forEach(pt => { if (pt) { g.beginPath(); g.arc(pt.x * W, pt.y * H, 5, 0, 6.3); g.fill(); } }); });
        return new Promise(res2 => c.toBlob(bl => { if (bl) out.push({ blob: bl, url: URL.createObjectURL(bl), label: pk.label }); res2(); }, 'image/jpeg', 0.85));
      }).catch(() => {});
    });
    return p.then(() => out);
  }
  function shareToClaude() {
    const j = job, b = B(); if (!j || !j.res) return;
    const d = EX[j.exId], r = j.res;
    const text = 'Form check from my training app (single phone camera, side-on, MediaPipe pose). Exercise: ' + d.name + '. ' +
      (r.ok ? r.count + ' reps; ' + r.label.toLowerCase() + ' median ' + r.endMedian + '° (±' + r.endSd + '° between reps), ROM ' + r.romMedian + '°, lowering ' + r.lowering + ' s, lifting ' + r.lifting + ' s' + (r.shortReps ? ', ' + r.shortReps + ' short reps' : '') + (r.belowParallel != null ? ', hip below knee on ' + r.belowParallel + '/' + r.count + ' reps' : '') + '. Camera ' + (r.view.ok ? 'side-on' : 'not fully side-on') + '. ' : '') +
      'Attached: still frames at my fullest and shortest reps. Please critique my technique from the frames, say what the numbers suggest, and give me one or two cues to try next session. Be honest about what can\'t be judged from stills.';
    const files = (j.shots || []).map((s, i) => new File([s.blob], 'form-' + d.id + '-' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
    if (navigator.canShare && files.length && navigator.canShare({ files })) {
      return navigator.share({ files, text, title: 'Form check: ' + d.name }).catch(() => {});
    }
    if (navigator.share) return navigator.share({ text, title: 'Form check: ' + d.name }).catch(() => {});
    b.toast('Sharing isn\'t available in this browser');
  }
  function reset() { if (job && job.url) URL.revokeObjectURL(job.url); if (job && job.shots) job.shots.forEach(s => URL.revokeObjectURL(s.url)); job = null; }

  // ---------------------------------------------------------- wiring
  X.views.form = viewForm;
  X.navOn.form = 'progress';
  X.progressCards.push(() => '<section class="card"><div class="row-between"><div><div class="eyebrow">Form check</div><b>Film a set, measure your reps</b><p class="muted small">Depth, range of motion and tempo, measured on your phone.</p></div><button class="btn-sm" data-act="form-open">Open</button></div></section>');
  X.infoExtras.push(id => (supported(EX[id]) ? '<button class="btn ghost" data-act="form-open" data-ex="' + id + '">Check my form from a video</button>' : ''));
  Object.assign(X.actions, {
    'form-open': ds => { if (ds.ex) ui().formEx = ds.ex; if (job && job.status !== 'running' && job.status !== 'loading') reset(); B().setView('form'); },
    'form-cancel': () => { reset(); B().render(); },
    'form-reset': () => { reset(); B().render(); },
    'form-claude': shareToClaude
  });
  X.changes.push(t => {
    if (t.id === 'form-ex') { ui().formEx = t.value; if (job && job.status === 'done') reset(); B().render(); return true; }
    if (t.dataset.formFile && t.files && t.files[0]) { run(t.files[0]); return true; }
    return false;
  });
  window.B3Form = { run, get job() { return job; }, loadModel };
})();
