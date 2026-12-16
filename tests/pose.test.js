// Form-check analysis on synthetic landmark data: known angles in, measured reps out.
const { t, done } = require('./h');
const P = require('../js/pose.js');
const EX = require('../js/exercises.js').EX;

// Build a side-on skeleton whose knee (or hip/elbow) angle follows `angleAt(t)`.
function body(opts) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  const set = (i, x, y, v) => { lm[i] = { x, y, visibility: v == null ? 0.95 : v }; };
  const hip = { x: 0.5, y: 0.5 }, knee = { x: 0.6, y: 0.65 };
  const kAng = (opts.knee || 170) * Math.PI / 180;
  // knee->hip direction, rotate by knee angle to get knee->ankle direction
  const hx = hip.x - knee.x, hy = hip.y - knee.y, hl = Math.hypot(hx, hy);
  const ux = hx / hl, uy = hy / hl;
  const ax = knee.x + 0.18 * (ux * Math.cos(kAng) - uy * Math.sin(kAng)), ay = knee.y + 0.18 * (ux * Math.sin(kAng) + uy * Math.cos(kAng));
  const sh = { x: 0.48, y: 0.25 };
  const eAng = (opts.elbow || 170) * Math.PI / 180;
  const el = { x: 0.5, y: 0.38 };
  const sx = sh.x - el.x, sy = sh.y - el.y, sl = Math.hypot(sx, sy);
  const wx = el.x + 0.12 * ((sx / sl) * Math.cos(eAng) - (sy / sl) * Math.sin(eAng)), wy = el.y + 0.12 * ((sx / sl) * Math.sin(eAng) + (sy / sl) * Math.cos(eAng));
  const dx = opts.front ? 0.15 : 0.01;   // shoulder/hip spread: tiny side-on, wide front-on
  [['l', 0], ['r', dx]].forEach(([s, off]) => {
    const v = opts.vis == null ? 0.95 : opts.vis;
    set(P.L[s + 's'], sh.x + off, sh.y, v); set(P.L[s + 'e'], el.x + off, el.y, v); set(P.L[s + 'w'], wx + off, wy, v);
    set(P.L[s + 'h'], hip.x + off, hip.y, v); set(P.L[s + 'k'], knee.x + off, knee.y, v); set(P.L[s + 'a'], ax + off, ay, v);
  });
  return lm;
}
// reps: list of { bottom, down, up } (degrees, seconds), with pauses at the top.
function clip(reps, joint, extra) {
  const frames = []; let t = 0; const fps = 12, top = (extra && extra.top) || 170;
  const push = a => { frames.push({ t: Math.round(t * 1000) / 1000, lm: body(Object.assign({ [joint]: a }, extra)) }); t += 1 / fps; };
  for (let i = 0; i < 8; i++) push(top);
  reps.forEach(r => {
    const nd = Math.round(r.down * fps), nu = Math.round(r.up * fps);
    for (let i = 1; i <= nd; i++) push(top - (top - r.bottom) * (i / nd));
    for (let i = 1; i <= nu; i++) push(r.bottom + (top - r.bottom) * (i / nu));
    for (let i = 0; i < 6; i++) push(top);
  });
  return frames;
}

t('angle maths', Math.round(P.angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 })) === 90);
t('our synthetic body has the angle we asked for', Math.round(P.angle(...[25, 23].map(i => body({ knee: 95 })[i]).concat([]).slice(0, 0), body({ knee: 95 })[P.L.lh], body({ knee: 95 })[P.L.lk], body({ knee: 95 })[P.L.la])) === 95);

// squat: 4 reps to ~80°, 2 s down / 1 s up
let reps = [{ bottom: 80, down: 2, up: 1 }, { bottom: 82, down: 2, up: 1 }, { bottom: 78, down: 2, up: 1 }, { bottom: 80, down: 2, up: 1 }];
let r = P.analyse(clip(reps, 'knee'), EX.back_squat, { aspect: 1 });
t('squat: 4 reps counted', r.ok && r.count === 4, r.count);
t('squat: depth median ≈ 80°', Math.abs(r.endMedian - 80) <= 4, r.endMedian);
t('squat: ROM ≈ 90°', Math.abs(r.romMedian - 90) <= 6, r.romMedian);
t('squat: tempo ≈ 2 s down, 1 s up', Math.abs(r.lowering - 2) <= 0.35 && Math.abs(r.lifting - 1) <= 0.35, [r.lowering, r.lifting]);
t('squat: side-on view accepted', r.view.ok === true, r.view);
t('squat: below-parallel check runs', r.belowParallel != null);
let fb = P.feedback(r, EX.back_squat, null);
t('feedback: rep count and error margin stated', fb.some(f => /4 reps/.test(f.text) && /±7°/.test(f.text)));

// a half rep at the end gets flagged
reps = [{ bottom: 80, down: 2, up: 1 }, { bottom: 80, down: 2, up: 1 }, { bottom: 82, down: 2, up: 1 }, { bottom: 120, down: 1.5, up: 1 }];
r = P.analyse(clip(reps, 'knee'), EX.back_squat, { aspect: 1 });
t('half rep flagged as short', r.ok && r.count === 4 && r.shortReps === 1 && r.reps[3].short, r.reps && r.reps.map(x => x.rom));
fb = P.feedback(r, EX.back_squat, null);
t('feedback mentions the short rep', fb.some(f => /shorter than your others/.test(f.text)));

// comparison with last time: only flag ≥10°
r = P.analyse(clip([{ bottom: 80, down: 2, up: 1 }, { bottom: 80, down: 2, up: 1 }, { bottom: 80, down: 2, up: 1 }], 'knee'), EX.back_squat, { aspect: 1 });
t('same depth as last time: no alarm', P.feedback(r, EX.back_squat, { ok: true, endMedian: r.endMedian + 6 }).some(f => /matches your last check/.test(f.text)));
t('15° shallower than last time: flagged', P.feedback(r, EX.back_squat, { ok: true, endMedian: r.endMedian - 15 }).some(f => /Shallower than your last check by 15°/.test(f.text)));
t('15° deeper than last time: good', P.feedback(r, EX.back_squat, { ok: true, endMedian: r.endMedian + 15 }).some(f => f.tone === 'good' && /Deeper/.test(f.text)));

// front-on camera warns
r = P.analyse(clip(reps, 'knee', { front: true }), EX.back_squat, { aspect: 1 });
t('front-on view flagged', r.ok && r.view.ok === false && P.feedback(r, EX.back_squat).some(f => /front-on/.test(f.text)), r.view);

// hidden joints
r = P.analyse(clip(reps, 'knee', { vis: 0.2 }), EX.back_squat, { aspect: 1 });
t('hidden joints: refuses to guess', !r.ok && r.reason === 'low-visibility');
t('no person: refuses', P.analyse([], EX.back_squat).reason === 'no-person');
t('standing still: no reps', P.analyse(clip([], 'knee'), EX.back_squat, { aspect: 1 }).reason === 'no-reps');
t('unsupported exercise', P.analyse(clip(reps, 'knee'), EX.plank).reason === 'unsupported');

// curls: elbow closing is the lifting phase
r = P.analyse(clip([{ bottom: 45, down: 1, up: 2.5 }, { bottom: 45, down: 1, up: 2.5 }, { bottom: 50, down: 1, up: 2.5 }], 'elbow'), EX.db_curl, { aspect: 1 });
t('curl: 3 reps, lifting 1 s, lowering 2.5 s', r.ok && r.count === 3 && Math.abs(r.lifting - 1) <= 0.35 && Math.abs(r.lowering - 2.5) <= 0.35, r.ok && [r.count, r.lifting, r.lowering]);

// pushdown: a peak-mode exercise (start bent, extend)
r = P.analyse(clip([{ bottom: 170, down: 1, up: 1 }, { bottom: 168, down: 1, up: 1 }, { bottom: 172, down: 1, up: 1 }].map(x => x), 'elbow', { top: 80 }), EX.tricep_pushdown, { aspect: 1 });
t('pushdown: lockout reps counted', r.ok && r.count === 3 && Math.abs(r.endMedian - 170) <= 5, r.ok && [r.count, r.endMedian]);

// realistic jitter: landmarks wobble a few pixels frame to frame
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const noisy = clip([{ bottom: 85, down: 1.8, up: 1.1 }, { bottom: 88, down: 1.6, up: 1.0 }, { bottom: 84, down: 2.0, up: 1.2 }, { bottom: 86, down: 1.7, up: 1.1 }, { bottom: 90, down: 1.5, up: 1.3 }], 'knee')
  .map(f => ({ t: f.t, lm: f.lm.map(p => ({ x: p.x + rnd() * 0.006, y: p.y + rnd() * 0.006, visibility: p.visibility })) }));
r = P.analyse(noisy, EX.back_squat, { aspect: 1 });
t('noisy squat: 5 reps, depth within 6°', r.ok && r.count === 5 && Math.abs(r.endMedian - 86) <= 6, r.ok && [r.count, r.endMedian, r.endSd]);
t('noisy squat: no false short reps', r.ok && r.shortReps === 0, r.ok && r.reps.map(x => x.rom));

// every exercise in the library resolves to a signal or is cleanly unsupported
const all = Object.values(EX);
const sup = all.filter(d => P.signalFor(d));
t('most of the library is supported', sup.length / all.length > 0.7, sup.length + '/' + all.length);
done('pose');
