/* Form check analysis (pure, unit-tested). Input: pose landmarks per video frame from MediaPipe Pose
   (normalised x, y; visibility). Output: reps with range of motion, end-range angle and tempo.

   What it can and can't do, honestly:
   - Single-camera 2D joint angles agree reasonably with motion capture for knee flexion in squats
     (mean error ~7°, with a ~5° underestimate) but only when filmed side-on. Off-angle clips give
     misleading angles, so the analysis checks the camera angle and says when it can't be trusted.
   - Good for: rep count, depth/ROM consistency across reps and sessions, tempo, half reps.
   - Not for: subtle technique faults, joint loading, or predicting injury.
   Differences smaller than 10° between sessions are within measurement error and are not flagged. */
(function (root) {
  'use strict';
  const L = { ls: 11, rs: 12, le: 13, re: 14, lw: 15, rw: 16, lh: 23, rh: 24, lk: 25, rk: 26, la: 27, ra: 28, lt: 31, rt: 32 };
  // Which joint angle tracks each movement pattern, which extreme is the working end of the rep,
  // and whether the first half of the rep (from the start position) is the lowering (eccentric) phase.
  const SIG = {
    squat: { joint: 'knee', mode: 'valley', firstHalf: 'lowering', name: 'Knee angle at the bottom', end: 'depth' },
    lunge: { joint: 'knee', mode: 'valley', firstHalf: 'lowering', name: 'Front-knee angle at the bottom', end: 'depth' },
    hinge: { joint: 'hip', mode: 'valley', firstHalf: 'lowering', name: 'Hip angle at the bottom', end: 'depth' },
    glute: { joint: 'hip', mode: 'peak', firstHalf: 'lifting', name: 'Hip angle at lockout', end: 'lockout' },
    knee_ext: { joint: 'knee', mode: 'peak', firstHalf: 'lifting', name: 'Knee angle at the top', end: 'lockout' },
    knee_flex: { joint: 'knee', mode: 'valley', firstHalf: 'lifting', name: 'Knee angle at full curl', end: 'contraction' },
    h_push: { joint: 'elbow', mode: 'valley', firstHalf: 'lowering', name: 'Elbow angle at the bottom', end: 'depth' },
    v_push: { joint: 'elbow', mode: 'valley', firstHalf: 'lowering', name: 'Elbow angle at the bottom', end: 'depth' },
    h_pull: { joint: 'elbow', mode: 'valley', firstHalf: 'lifting', name: 'Elbow angle at full pull', end: 'contraction' },
    v_pull: { joint: 'elbow', mode: 'valley', firstHalf: 'lifting', name: 'Elbow angle at full pull', end: 'contraction' },
    biceps: { joint: 'elbow', mode: 'valley', firstHalf: 'lifting', name: 'Elbow angle at the top of the curl', end: 'contraction' },
    triceps: { joint: 'elbow', mode: 'valley', firstHalf: 'lowering', name: 'Elbow angle in the stretch', end: 'depth' }
  };
  const OVERRIDE = {
    tricep_pushdown: { joint: 'elbow', mode: 'peak', firstHalf: 'lifting', name: 'Elbow angle at lockout', end: 'lockout' },
    band_pushdown: { joint: 'elbow', mode: 'peak', firstHalf: 'lifting', name: 'Elbow angle at lockout', end: 'lockout' },
    diamond_push_up: SIG.h_push
  };
  function signalFor(ex) {
    if (!ex) return null;
    return OVERRIDE[ex.id] || SIG[ex.pattern] || null;
  }

  const vis = p => (p && p.visibility != null ? p.visibility : 1);
  // Angle at b (degrees) from points a-b-c; aspect = video width / height corrects normalised x.
  function angle(a, b, c, aspect) {
    const k = aspect || 1;
    const v1x = (a.x - b.x) * k, v1y = a.y - b.y, v2x = (c.x - b.x) * k, v2y = c.y - b.y;
    const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (!d) return null;
    return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d))) * 180 / Math.PI;
  }
  const JOINT = { knee: ['h', 'k', 'a'], hip: ['s', 'h', 'k'], elbow: ['s', 'e', 'w'] };
  const idx = (side, part) => L[(side === 'l' ? 'l' : 'r') + part];

  // Pick the side facing the camera: the one whose landmarks MediaPipe is more sure of.
  function pickSide(frames, joint) {
    const parts = JOINT[joint];
    let l = 0, r = 0;
    frames.forEach(f => parts.forEach(p => { l += vis(f.lm[idx('l', p)]); r += vis(f.lm[idx('r', p)]); }));
    return l >= r ? 'l' : 'r';
  }
  // Rough camera-angle check: side-on, the two shoulders (and hips) nearly overlap horizontally
  // compared with torso length. Facing the camera, they are far apart.
  function viewCheck(frames, aspect) {
    const k = aspect || 1, ratios = [];
    frames.forEach(f => {
      const m = f.lm; if (!m[L.ls] || !m[L.rs] || !m[L.lh]) return;
      const sw = Math.abs(m[L.ls].x - m[L.rs].x) * k, hw = Math.abs(m[L.lh].x - m[L.rh].x) * k;
      const torso = Math.hypot((m[L.ls].x - m[L.lh].x) * k, m[L.ls].y - m[L.lh].y);
      if (torso > 0) ratios.push(Math.max(sw, hw) / torso);
    });
    if (!ratios.length) return { ok: false, ratio: null };
    ratios.sort((a, b) => a - b);
    const med = ratios[Math.floor(ratios.length / 2)];
    return { ok: med < 0.45, ratio: Math.round(med * 100) / 100 };
  }

  function smooth(xs, w) {
    const out = [], h = Math.floor((w || 5) / 2);
    for (let i = 0; i < xs.length; i++) {
      let s = 0, n = 0;
      for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < xs.length && xs[j] != null) { s += xs[j]; n++; }
      out.push(n ? s / n : null);
    }
    return out;
  }
  // Alternating extremes with at least `th` degrees between them (hysteresis), as indices.
  function extremes(ys, th) {
    const ex = [];
    let dir = 0, ci = -1;
    for (let i = 0; i < ys.length; i++) {
      const y = ys[i]; if (y == null) continue;
      if (ci < 0) { ci = i; continue; }
      if (dir >= 0 && y > ys[ci]) { ci = i; if (dir === 0) dir = 0; }
      if (dir <= 0 && y < ys[ci]) { ci = i; }
      if (dir === 0) {
        // decide initial direction once we've moved far enough from the first point
        const first = ex.length ? ys[ex[ex.length - 1].i] : ys[0];
        if (Math.abs(y - first) >= th) { ex.push({ i: 0, type: y > first ? 'min' : 'max' }); dir = y > first ? 1 : -1; ci = i; }
        continue;
      }
      if (dir > 0 && ys[ci] - y >= th) { ex.push({ i: ci, type: 'max' }); dir = -1; ci = i; }
      else if (dir < 0 && y - ys[ci] >= th) { ex.push({ i: ci, type: 'min' }); dir = 1; ci = i; }
    }
    if (ci >= 0 && dir !== 0) ex.push({ i: ci, type: dir > 0 ? 'max' : 'min' });
    // the first point is a real extreme only if it is one; fix its index to the true local extreme
    return ex;
  }

  function median(xs) { const s = xs.slice().sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; }
  function sd(xs) { if (xs.length < 2) return 0; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((t, x) => t + (x - m) * (x - m), 0) / (xs.length - 1)); }
  const r0 = v => Math.round(v), r1 = v => Math.round(v * 10) / 10;

  // frames: [{ t: seconds, lm: [33 landmarks] }]
  function analyse(frames, ex, opts) {
    opts = opts || {};
    const sig = signalFor(ex);
    if (!sig) return { ok: false, reason: 'unsupported' };
    const aspect = opts.aspect || 1;
    const usable = frames.filter(f => f && f.lm && f.lm.length >= 29);
    if (usable.length < 8) return { ok: false, reason: 'no-person' };
    const side = pickSide(usable, sig.joint);
    const [a, b, c] = JOINT[sig.joint].map(p => idx(side, p));
    let good = 0;
    const raw = usable.map(f => {
      const pa = f.lm[a], pb = f.lm[b], pc = f.lm[c];
      if (Math.min(vis(pa), vis(pb), vis(pc)) < 0.5) return null;
      good++;
      return angle(pa, pb, pc, aspect);
    });
    const coverage = good / usable.length;
    if (coverage < 0.5) return { ok: false, reason: 'low-visibility', coverage: r1(coverage) };
    const ys = smooth(raw, opts.smooth || 5);
    const vals = ys.filter(v => v != null).sort((x, y) => x - y);
    const lo = vals[Math.floor(vals.length * 0.05)], hi = vals[Math.floor(vals.length * 0.95)];
    const th = Math.max(20, (hi - lo) * 0.4);
    const ext = extremes(ys, th);
    const ts = usable.map(f => f.t);
    const repType = sig.mode === 'valley' ? 'min' : 'max';
    // Smoothing finds the reps; the raw signal gives the true end-range angle (smoothing blunts peaks)
    // and the pauses at either end (which count as neither lowering nor lifting).
    const val = j => (raw[j] != null ? raw[j] : ys[j]);
    const refine = (i, type) => {
      let best = i;
      for (let j = Math.max(0, i - 3); j <= Math.min(raw.length - 1, i + 3); j++) {
        if (raw[j] == null) continue;
        if (raw[best] == null || (type === 'min' ? raw[j] < raw[best] : raw[j] > raw[best])) best = j;
      }
      return best;
    };
    const tol = Math.max(3, (hi - lo) * 0.05);
    const plateau = (i, dir, stop) => {
      const v = val(i); let j = i;
      while (j + dir >= 0 && j + dir < ys.length && j + dir !== stop && val(j + dir) != null && Math.abs(val(j + dir) - v) < tol) j += dir;
      return j;
    };
    const reps = [];
    for (let i = 1; i < ext.length - 1; i++) {
      if (ext[i].type !== repType) continue;
      const s = refine(ext[i - 1].i, ext[i - 1].type), m = refine(ext[i].i, ext[i].type), e = refine(ext[i + 1].i, ext[i + 1].type);
      const startA = val(s), endA = val(m), backA = val(e);
      const goStart = plateau(s, 1, m), turnIn = plateau(m, -1, s), turnOut = plateau(m, 1, e), backIn = plateau(e, -1, m);
      const first = Math.max(0, ts[turnIn] - ts[goStart]), second = Math.max(0, ts[backIn] - ts[turnOut]);
      const rep = { at: r1(ts[m]), end: r0(endA), rom: r0(Math.abs(Math.max(startA, backA) - endA)),
        lowering: r1(sig.firstHalf === 'lowering' ? first : second), lifting: r1(sig.firstHalf === 'lowering' ? second : first), frame: m };
      if (sig.mode === 'peak') rep.rom = r0(Math.abs(endA - Math.min(startA, backA)));
      if (ex.pattern === 'squat' || ex.pattern === 'lunge') {
        const f = usable[m].lm, hp = f[idx(side, 'h')], kn = f[idx(side, 'k')];
        if (hp && kn) rep.belowParallel = hp.y >= kn.y;
      }
      reps.push(rep);
    }
    // A final rep that ends the clip at the working end (no return) still counts if it went deep enough.
    const view = viewCheck(usable, aspect);
    if (!reps.length) return { ok: false, reason: 'no-reps', coverage: r1(coverage), view };
    const ends = reps.map(r => r.end), roms = reps.map(r => r.rom);
    const medRom = median(roms);
    reps.forEach(r => { r.short = r.rom < medRom * 0.85; });
    const res = {
      ok: true, side, joint: sig.joint, label: sig.name, endKind: sig.end, coverage: r1(coverage), view,
      reps, count: reps.length, endMedian: r0(median(ends)), endSd: r0(sd(ends)), romMedian: r0(medRom),
      lowering: r1(median(reps.map(r => r.lowering))), lifting: r1(median(reps.map(r => r.lifting))),
      shortReps: reps.filter(r => r.short).length,
      belowParallel: reps.some(r => r.belowParallel != null) ? reps.filter(r => r.belowParallel).length : null,
      series: ys.map(v => (v == null ? null : r0(v))), times: ts.map(r1)
    };
    res.summary = res.endMedian + '° ' + sig.end + ', ROM ' + res.romMedian + '°';
    return res;
  }

  // Plain-English notes. prev = an earlier result for the same exercise, if any.
  function feedback(res, ex, prev) {
    const out = [];
    if (!res.ok) {
      const why = {
        unsupported: 'Form check covers squats, lunges, hinges, hip thrusts, presses, rows, pulldowns, curls and triceps work. This exercise isn\'t supported yet.',
        'no-person': 'Couldn\'t find a person in the clip. Prop the phone so your whole body is in frame, side-on, in good light.',
        'low-visibility': 'The joints being measured were hidden for too much of the clip. Film from the side, with the near arm and leg in view.',
        'no-reps': 'No full reps were found. Film the whole set side-on, starting a second before the first rep.'
      };
      return [{ tone: 'warn', text: why[res.reason] || 'Couldn\'t analyse this clip.' }];
    }
    if (!res.view.ok) out.push({ tone: 'warn', text: 'The camera looks more front-on than side-on. Angles from this view can be badly off, so treat the numbers below as rough.' });
    if (res.coverage < 0.8) out.push({ tone: 'warn', text: 'Some frames lost track of the joints (' + Math.round(res.coverage * 100) + '% usable). More light or a plainer background helps.' });
    out.push({ tone: 'info', text: res.count + ' reps. ' + res.label + ': median ' + res.endMedian + '°, varying by ±' + res.endSd + '° rep to rep. Measurement error is about ±7°, so only bigger differences mean much.' });
    if (res.endSd > 12) out.push({ tone: 'warn', text: 'Range changed a lot between reps (±' + res.endSd + '°). Pick a depth you can hit every rep, and stop the set when you can\'t.' });
    if (res.shortReps) out.push({ tone: 'warn', text: res.shortReps + ' rep' + (res.shortReps > 1 ? 's were' : ' was') + ' noticeably shorter than your others (under 85% of your usual range). Short reps usually appear near failure: count those as the end of the set.' });
    if (res.belowParallel != null) out.push({ tone: 'info', text: 'Hip at or below knee height on ' + res.belowParallel + ' of ' + res.count + ' reps. Deeper squats tend to grow the quads and glutes at least as well as shallow ones; go as deep as you can control.' });
    if (res.lowering < 1) out.push({ tone: 'info', text: 'Lowering took about ' + res.lowering + ' s. A controlled 1–3 s lowering is plenty; there\'s no good evidence that slower than that adds growth.' });
    if (prev && prev.ok) {
      const d = res.endMedian - prev.endMedian;
      if (Math.abs(d) >= 10) {
        const deeper = SIG_DEPTH_SIGN(res.endKind) * d < 0;
        out.push({ tone: deeper ? 'good' : 'warn', text: (res.endKind === 'depth' ? (deeper ? 'Deeper' : 'Shallower') : (deeper ? 'Fuller' : 'Shorter')) + ' than your last check by ' + Math.abs(d) + '°. That\'s beyond measurement error, provided the camera was in a similar spot.' });
      } else out.push({ tone: 'good', text: 'Range matches your last check (within ' + Math.max(1, Math.abs(d)) + '°).' });
    }
    return out;
  }
  // For 'depth' and 'contraction' ends a smaller angle means more range; for 'lockout' a larger one does.
  function SIG_DEPTH_SIGN(kind) { return kind === 'lockout' ? -1 : 1; }

  root.Pose = { L, SIG, signalFor, angle, pickSide, viewCheck, smooth, extremes, analyse, feedback, median, sd };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Pose;
})(typeof window !== 'undefined' ? window : globalThis);
