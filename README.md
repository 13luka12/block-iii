# Block III

Training, food and form check in one phone app. A separate app from Block II (`13luka12/block-ii`), which it never changes.
Your data stays on your phone (IndexedDB plus a localStorage mirror and rolling snapshots), with backup files you control.

**Install (Android, Chrome):** open https://13luka12.github.io/block-iii/ → ⋮ menu → *Add to Home screen* / *Install app*.

## What's in it

| Feature | What it does | Evidence it rests on |
|---|---|---|
| Training engine (from Block II) | Double progression, RIR logging, rest timer, deloads, quick home workouts, bands | Proximity to failure and hypertrophy (Robinson et al., 2024); volume dose-response (Pelland et al., 2024) |
| Block III program | 3 days/week, ~45 min, stable variations taken close to failure, long-muscle-length bias | As above; overhead triceps (Maeo et al., 2023); exercise rotation (Kassiano et al., 2022) |
| Food | Calories, protein, carbs, fat, fibre; Australian food database offline; barcode scan and online search (Open Food Facts); own foods, meals, quick add | Protein ≥1.6 g/kg (Morton et al., 2018) |
| Dishes | 99 common takeaway and home dishes (stir fries, curries, burritos, kebabs, HSP, parma, pho, pizza…) as typical single serves, built from AFCD ingredients by `tools/build_dishes.py`; ½ to 2 serves in one tap | Portions are estimates: takeaway serves vary by about a third |
| Added sugar | Tracks added (free) sugar and total sugar; daily limit of 10% or 5% of calories, or your own; limit bar and 7-day strip | WHO guideline on free sugars (2015) |
| Recomp scorecard | Weight trend, waist and median strength change over 8 weeks, read together, with a fortnightly waist prompt. |
| Movement | Weekly cardio minutes (vigorous counts double) and daily steps against goals; Garmin activities in the Android app. |
| Automatic backup | Android app: weekly copy to Documents/Block III, last 4 kept (`js/autobackup.js`). |
| Background rest timer | Android app: exact notification when the phone is locked or another app is open. |
| Meal builder | Build a meal from AFCD, packaged, own or online foods with grams, serves and optional cooked weight. Saved as one food (`src: 'recipe'`), so it can be searched, portioned and edited. The unfinished draft is kept in `mealDraft`. |
| Submitting days | Food entries are a draft until the day is submitted. Submitting stores the day's totals (`foodDays`); only those feed averages, learned maintenance, the sugar record and the check-in. Editing a submitted day needs a resubmit. |
| Evening reminder | Android app: local notifications (`js/remind.js`), skipped once the day is submitted. Web: a daily calendar event. |
| Adaptive maintenance | Learns your maintenance from intake on fully logged days + weight trend; blends with Mifflin-St Jeor until 3 weeks of data | Energy balance; deficits >500 kcal/day blunt lean-mass gain (Murphy & Koehler, 2022) |
| Today | Planned training day, sleep in one tap, creatine tick (optional), steps from Garmin (Android app) | Self-monitoring and goals (mHealth meta-regressions) |
| Plan + calendar | Days, time, place; Google Calendar repeating events or .ics file | Implementation intentions |
| Weekly check-in | Last 7 days, barriers with specific fixes, one focus; *Review with Claude* shares a text summary | Goal review, problem solving |
| Form check | On-phone MediaPipe Pose from a side-on clip: reps, depth/ROM, rep-to-rep consistency, tempo, half reps; still frames can be shared to Claude | Single-camera 2D knee angle ~7° error vs motion capture, side view only |
| Garmin | Steps, sleep, resting HR, weight via Health Connect: Android app only (Releases) | Steps and mortality are observational associations |

Deliberately left out: AI photo calorie counting (inaccurate), readiness/HRV scores, camera bar-speed, social features.

## Files
- `js/engine.js` training engine and state merge · `js/store.js` storage (`b3:state`, IndexedDB `block-iii`; read-only Block II import)
- `js/nutrition.js` food maths, search, maintenance learning, sugar limit · `js/foods-db.js` AFCD subset (`tools/afcd.py`) · `js/dishes.js` dishes (`tools/build_dishes.py`)
- `js/pose.js` form-check analysis · `js/ui*.js` screens · `js/health.js` Health Connect (Android app)
- `vendor/mediapipe/` MediaPipe Tasks Vision 1.4.0 + pose model (Apache-2.0), loaded only when you open form check
- `android-app/` Capacitor wrapper (Health Connect, native sharing). GitHub Actions builds the APK into Releases on every change; it loads this site, so web updates arrive without reinstalling

## Tests
`cd tests && npm install && npm test` (Node + jsdom + fake-indexeddb). Suites cover the engine, storage, the whole UI,
two open copies merging, a simulated 6-week block, nutrition maths, pose analysis on synthetic motion, and Block III flows.

## Data sources and licences
- Australian Food Composition Database, Release 3. © Food Standards Australia New Zealand. Used under the FSANZ data licence
  (based on CC BY-SA 3.0 AU); `js/foods-db.js` is a derived subset under the same licence.
- Open Food Facts (ODbL), queried live for barcodes and packaged foods.
- MediaPipe (Apache-2.0), © Google.
