/* Built-in programs. Read-only in the app: users duplicate them to customise.
   New built-ins can be added here and ship with an update; IDs must never change,
   because logged sessions reference them. */
(function (root) {
  'use strict';
  function s(exId, sets, low, high, rest, extra) {
    var o = { exId: exId, sets: sets, low: low, high: high, rest: rest };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }

  var PROGRAMS = [
    {
      id: 'block-3', builtin: true,
      name: 'Block III: Stable & Close',
      subtitle: 'Full body · stable variations taken close to failure',
      weeks: 6, deloadFinal: true,
      desc: 'Third rotation of the same 3-day full-body skeleton. Most lifts move to stable machine, cable and dumbbell variations, which make it safe to take sets within 0–2 reps of failure. Long-muscle-length positions stay in (overhead triceps, seated leg curls, deep presses and flyes). About 20–21 working sets per session, using supersets to keep sessions near 45 minutes.',
      notes: [
        'Effort: muscle growth rose as sets ended closer to failure in a 2024 dose-response meta-regression; strength depended on it less (Robinson et al., 2024). Stable machines and cables make 0–1 reps in reserve safe on the last set of each exercise.',
        'Volume: more weekly sets per muscle keep adding growth, with diminishing returns (Pelland et al., 2024). Updated 22 Dec 2026: two sets per session added, mostly for quads and hamstrings, which had dropped too far below Block II.',
        'Long muscle lengths: seated leg curls grew the hamstrings more than lying ones (14% vs 9% over 12 weeks; Maeo et al., 2021); overhead triceps work grew the triceps more than pushdowns (Maeo et al., 2023); flyes and deep dumbbell presses keep the chest loaded in the stretch.',
        'Rotation: changing exercise variations every block maintains or slightly improves growth and spreads joint stress (Kassiano et al., 2022). Back squat returns after two blocks away to check strength carried over.'
      ],
      days: [
        { id: 'A', name: 'Quads & Push', focus: 'Hack squat · DB bench · single-arm pulldown', slots: [
          s('hack_squat', 4, 6, 10, 150), s('db_bench', 3, 8, 12, 120), s('single_arm_pulldown', 3, 10, 12, 75),
          s('seated_leg_curl', 4, 10, 15, 75, { ss: true }), s('cable_lateral_raise', 3, 12, 20, 60, { ss: true }),
          s('standing_calf_raise', 2, 10, 15, 60, { ss: true }), s('bayesian_curl', 2, 10, 15, 60, { ss: true })
        ] },
        { id: 'B', name: 'Hinge & Pull', focus: 'DB RDL · cable row · incline bench', slots: [
          s('db_rdl', 3, 8, 12, 120), s('seated_cable_row', 3, 10, 12, 90), s('incline_bench', 3, 6, 10, 150),
          s('leg_extension', 4, 10, 15, 75, { ss: true }), s('reverse_pec_deck', 2, 12, 20, 60, { ss: true }),
          s('overhead_cable_ext', 4, 10, 15, 60, { ss: true }), s('preacher_curl', 2, 10, 15, 60, { ss: true })
        ] },
        { id: 'C', name: 'Squat & Press', focus: 'Back squat · machine press · pull-up', slots: [
          s('back_squat', 3, 6, 10, 150), s('machine_shoulder_press', 3, 8, 12, 120), s('pull_up', 3, 6, 10, 120),
          s('hip_thrust', 3, 8, 12, 90), s('cable_fly', 2, 12, 15, 60, { ss: true }), s('leg_press_calf', 2, 10, 15, 60, { ss: true }),
          s('hammer_curl', 2, 10, 15, 60, { ss: true }), s('seated_leg_curl', 2, 10, 15, 75, { ss: true })
        ] }
      ]
    },
    {
      id: 'block-1', builtin: true,
      name: 'Block I: Foundations',
      subtitle: 'Full body · classic barbell lifts',
      weeks: 6, deloadFinal: true,
      desc: 'Three full-body days built on the competition lifts: back squat, bench and deadlift. Each muscle is trained three times a week, with one heavy compound first and accessories after.',
      notes: [
        'Frequency: training each muscle at least twice a week tends to beat once a week when weekly volume is equal (Schoenfeld et al., 2016).',
        'Effort: stop sets with 1–2 reps in reserve. Going all the way to failure adds fatigue for little extra growth (Refalo et al., 2023).',
        'Double progression: add reps across the range, then add load.'
      ],
      days: [
        { id: 'A', name: 'Squat & Pull', focus: 'Back squat · RDL · row', slots: [
          s('back_squat', 4, 4, 6, 180), s('rdl', 3, 8, 10, 120), s('leg_press', 3, 10, 12, 90),
          s('db_row', 3, 10, 12, 90), s('seated_calf_raise', 3, 12, 15, 60), s('ab_wheel', 3, 8, 10, 60)
        ] },
        { id: 'B', name: 'Bench & Row', focus: 'Bench · barbell row · incline', slots: [
          s('bench_press', 4, 4, 6, 180), s('barbell_row', 4, 6, 8, 120), s('incline_db_press', 3, 10, 12, 90),
          s('seated_cable_row', 3, 10, 12, 90), s('db_lateral_raise', 3, 15, 20, 60), s('tricep_pushdown', 3, 12, 15, 60)
        ] },
        { id: 'C', name: 'Deadlift & Press', focus: 'Deadlift · overhead press · pulldown', slots: [
          s('deadlift', 4, 3, 5, 180), s('ohp', 3, 6, 8, 120), s('lat_pulldown', 3, 8, 10, 90),
          s('hack_squat', 3, 12, 15, 90), s('db_curl', 3, 10, 12, 60), s('face_pull', 3, 15, 20, 60)
        ] }
      ]
    },
    {
      id: 'block-2', builtin: true,
      name: 'Block II: Rotate & Lengthen',
      subtitle: 'Full body · variations + stretch bias',
      weeks: 6, deloadFinal: true,
      desc: 'Same skeleton as Block I, with the main lifts rotated to variations (trap bar, front squat, strict press) and accessories chosen to load muscles at long lengths.',
      notes: [
        'Rotating exercise variations every few weeks appears to maintain or slightly improve growth and helps spread joint stress (Kassiano et al., 2022).',
        'Training muscles at long lengths: seated leg curls and overhead triceps work produced more growth than their shortened-position equivalents (Maeo et al., 2021; 2023).',
        'Unilateral work (split squats) brings out left/right differences.'
      ],
      days: [
        { id: 'A', name: 'Hinge & Horizontal', focus: 'Trap bar · incline DB · row', slots: [
          s('trap_bar_deadlift', 4, 4, 6, 180), s('incline_db_press', 3, 8, 10, 120), s('chest_supported_row', 3, 8, 10, 120),
          s('bulgarian_split_squat', 3, 8, 10, 90), s('seated_leg_curl', 3, 12, 15, 75, { ss: true }), s('cable_lateral_raise', 2, 15, 20, 60, { ss: true })
        ] },
        { id: 'B', name: 'Squat & Vertical Pull', focus: 'Front squat · chin-up · close-grip', slots: [
          s('front_squat', 4, 5, 7, 180), s('weighted_chin_up', 3, 6, 8, 120), s('close_grip_bench', 3, 8, 10, 120),
          s('leg_press', 3, 10, 12, 90), s('overhead_cable_ext', 3, 12, 15, 75, { ss: true }), s('incline_db_curl', 2, 10, 12, 60, { ss: true })
        ] },
        { id: 'C', name: 'Press & Posterior', focus: 'OHP · paused bench · RDL', slots: [
          s('ohp', 4, 5, 7, 180), s('paused_bench', 3, 6, 8, 150), s('rdl', 3, 8, 10, 120),
          s('lat_pulldown', 3, 10, 12, 90), s('back_extension_45', 3, 12, 15, 75, { ss: true }), s('face_pull', 2, 15, 20, 60, { ss: true })
        ] }
      ]
    }
  ];

  // One-off workout starting points. Nothing here touches program progress.
  var QUICK = [
    {
      id: 'q-home-bands', name: 'Home: bar + bands',
      desc: 'Full body with a pull-up bar, push-ups and resistance bands. About 45 minutes.',
      slots: [
        s('pull_up', 3, 6, 10, 120),
        s('push_up', 3, 8, 20, 90),
        s('bw_bulgarian', 3, 10, 20, 75),
        s('band_row', 3, 12, 20, 75),
        s('band_lateral_raise', 2, 15, 25, 60),
        s('band_curl', 2, 12, 20, 60, { ss: true }),
        s('band_pushdown', 2, 12, 20, 60, { ss: true }),
        s('hanging_leg_raise', 2, 8, 15, 60)
      ]
    },
    {
      id: 'q-bodyweight', name: 'Bodyweight only',
      desc: 'Pull-up bar and floor, no bands. About 40 minutes.',
      slots: [
        s('pull_up', 3, 6, 10, 120),
        s('decline_push_up', 3, 8, 20, 90),
        s('bw_bulgarian', 3, 10, 20, 75),
        s('weighted_chin_up', 2, 6, 10, 120),
        s('pike_push_up', 2, 6, 15, 90),
        s('single_leg_hip_thrust', 2, 10, 20, 60),
        s('hanging_leg_raise', 2, 8, 15, 60)
      ]
    }
  ];

  root.PROGRAMS = PROGRAMS;
  root.QUICK_TEMPLATES = QUICK;
  if (typeof module !== 'undefined' && module.exports) module.exports = { PROGRAMS: PROGRAMS, QUICK_TEMPLATES: QUICK };
})(typeof window !== 'undefined' ? window : globalThis);
