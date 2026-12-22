/* Evening reminder to submit the day's food.
   Android app: real notifications scheduled on the phone (no internet or server). Each evening gets its own
   notification for the next 30 days, so submitting a day cancels just that evening's. The list is refilled
   whenever the app is opened. Web version: browsers can't schedule notifications without a server, so it
   offers a repeating calendar event instead; both versions also list unsubmitted days on Today. */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition;
  const B = () => window.B3;
  const S = () => B().state;
  const DAYS = 30, SLOTS = 60, ID0 = 8100, DEFAULT = '20:30', CHANNEL = 'food';
  const plugin = () => {
    const c = window.Capacitor;
    return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.LocalNotifications ? c.Plugins.LocalNotifications : null;
  };
  const cfg = () => S().settings.foodReminder || null;
  const timeOf = c => (/^\d\d:\d\d$/.test((c && c.time) || '') ? c.time : DEFAULT);
  const nice = t => { const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' am' : ' pm'); };
  let blocked = false;

  // One fixed id per date, so a delivered notification is never confused with a later evening's.
  const idFor = day => ID0 + ((N.daysBetween('2026-01-01', day) % SLOTS) + SLOTS) % SLOTS;
  // Pure: which notifications should exist right now.
  function plan(st, now) {
    const c = st.settings && st.settings.foodReminder;
    if (!c || !c.on) return [];
    const [hh, mm] = timeOf(c).split(':').map(Number), out = [], today = N.dayKey(now);
    for (let i = 0; i < DAYS; i++) {
      const day = N.addDays(today, i), at = N.keyDate(day); at.setHours(hh, mm, 0, 0);
      if (at.getTime() <= now || (i === 0 && N.dayStatus(st, day).state === 'submitted')) continue;
      out.push({ id: idFor(day), title: 'Submit today\'s food', body: 'Check the list is complete, then submit it. It isn\'t on record until you do.',
        channelId: CHANNEL, isExactNotification: false, schedule: { at, allowWhileIdle: true }, extra: { day } });
    }
    return out;
  }
  let chain = Promise.resolve();
  function sync() {
    const p = plugin();
    if (!p || !B() || !S()) return Promise.resolve(false);
    chain = chain.then(() => {
      const ids = []; for (let i = 0; i < SLOTS; i++) ids.push({ id: ID0 + i });
      return p.checkPermissions().then(r => {
        blocked = !!(cfg() && cfg().on) && r.display !== 'granted';
        return p.cancel({ notifications: ids });
      }).then(() => {
        // Submitted already: clear tonight's reminder from the notification shade too.
        const t = N.dayKey(Date.now());
        if (p.removeDeliveredNotifications && N.dayStatus(S(), t).state === 'submitted') return Promise.resolve(p.removeDeliveredNotifications({ notifications: [{ id: idFor(t), title: '', body: '' }] })).catch(() => {});
      }).then(() => {
        const list = blocked ? [] : plan(S(), Date.now());
        if (!list.length) return false;
        return Promise.resolve(p.createChannel({ id: CHANNEL, name: 'Food log reminder', importance: 4 })).then(() => p.schedule({ notifications: list })).then(() => true);
      });
    }).catch(e => { console.warn(e); return false; });
    return chain;
  }
  function set(on, time) {
    S().settings.foodReminder = { on, time: time || timeOf(cfg()) };
    B().save();
    const p = plugin();
    if (!on || !p) { B().render(); return sync(); }
    return p.requestPermissions().then(sync).then(() => {
      B().render();
      B().toast(blocked ? 'Android is blocking notifications for Block III' : 'Reminder set for ' + nice(timeOf(cfg())));
    });
  }

  function calUrl(t) {
    const pad = n => (n < 10 ? '0' : '') + n, [h, m] = t.split(':').map(Number);
    const s = new Date(); s.setHours(h, m, 0, 0);
    const e = new Date(s.getTime() + 10 * 6e4);
    const f = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
    let tz = 'Australia/Melbourne'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (x) { /* keep default */ }
    return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: 'Submit today\'s food (Block III)', dates: f(s) + '/' + f(e), ctz: tz, recur: 'RRULE:FREQ=DAILY' }).toString();
  }
  function controls() {
    const b = B(), c = cfg(), t = timeOf(c), on = !!(c && c.on);
    const time = '<label class="field"><span class="small muted">Time</span><input id="rem-time" type="time" value="' + t + '"></label>';
    if (!plugin()) return time + '<a class="btn ghost" target="_blank" rel="noopener" href="' + b.esc(calUrl(t)) + '">Add a daily reminder to Google Calendar</a>' +
      '<p class="muted small">Browsers can\'t send a scheduled notification on their own, so the web version uses your calendar. The Android app sends its own and skips days you\'ve already submitted.</p>';
    return '<label class="chk"><input type="checkbox" id="rem-on"' + (on ? ' checked' : '') + '> Remind me each evening</label>' + time +
      (blocked ? '<div class="insight warn"><p>Android is blocking these. Open your phone\'s Settings → Apps → Block III → Notifications and allow them, then reopen the app.</p></div>'
        : '<p class="muted small">Skipped on days you\'ve already submitted. Android may deliver it a few minutes late to save battery.</p>');
  }
  X.moreCards.unshift(() => '<section class="card"><div class="eyebrow">Food reminder</div>' + controls() + '</section>');
  // Android app: ask once, on Today, until it's switched on or turned down.
  X.homeCards.unshift(() => (!plugin() || cfg() || !S().foodLog.length ? '' : '<section class="card"><b>Evening food reminder</b>' +
    '<p class="muted small">A notification at ' + nice(DEFAULT) + ' if the day\'s food isn\'t submitted. You can change the time under More.</p>' +
    '<div class="btn-row"><button class="btn" data-act="rem-on">Turn on</button><button class="btn ghost" data-act="rem-off">No thanks</button></div></section>'));
  X.actions['rem-on'] = () => set(true);
  X.actions['rem-off'] = () => set(false);
  X.changes.push(t => {
    if (t.id === 'rem-on') { set(t.checked); return true; }
    if (t.id === 'rem-time') { if (/^\d\d:\d\d$/.test(t.value)) set(!!(cfg() && cfg().on), t.value); return true; }
    return false;
  });

  // Tapping the notification opens that day's food, even if it's tapped the next morning.
  let listening = false;
  function start() {
    const p = plugin();
    if (!B() || !B().state) return setTimeout(start, 300);
    if (!p) return;
    if (!listening) {
      listening = true;
      p.addListener('localNotificationActionPerformed', ev => {
        const x = ev && ev.notification && ev.notification.extra;
        if (x && x.rest && S().active) return B().setView('workout');
        if (x && x.day && window.B3Food) window.B3Food.openDay(x.day);
      });
    }
    sync();
  }
  // ---------------------------------------------------------- rest timer
  // JavaScript timers are paused or slowed when the phone is locked or another app is open, so on leaving
  // the app the end of the rest is handed to Android as an exact notification, and taken back on return.
  const REST_ID = 8200;
  let armed = false, restChain = Promise.resolve();
  function rest() {
    const p = plugin(), st = B() && B().state;
    if (!p || !st) return Promise.resolve();
    const r = st.active && st.active.rest, hidden = document.visibilityState === 'hidden';
    if (!hidden) {
      if (!armed) return restChain;
      armed = false;
      restChain = restChain.then(() => p.cancel({ notifications: [{ id: REST_ID }] }))
        .then(() => p.removeDeliveredNotifications && p.removeDeliveredNotifications({ notifications: [{ id: REST_ID, title: '', body: '' }] })).catch(e => console.warn(e));
      return restChain;
    }
    if (!st.settings.sound || !r || r.done || r.endsAt - Date.now() < 1000) return restChain;
    const note = { id: REST_ID, title: 'Rest over', body: r.label.replace(/^Rest, then /, 'Next: '), channelId: 'rest', isExactNotification: true, schedule: { at: new Date(r.endsAt), allowWhileIdle: true }, extra: { rest: true } };
    armed = true;
    restChain = restChain.then(() => p.checkPermissions()).then(q => {
      if (q.display !== 'granted') { armed = false; return; }
      return Promise.resolve(p.createChannel({ id: 'rest', name: 'Rest timer', importance: 4, vibration: true })).then(() => p.schedule({ notifications: [note] }));
    }).catch(e => { armed = false; console.warn(e); });
    return restChain;
  }
  // Ask for notification permission once, the first time a rest starts.
  X.afterRender.push(() => {
    const p = plugin(), st = S();
    if (!p || !st.active || !st.active.rest || !st.settings.sound || st.settings.restAsked) return;
    st.settings.restAsked = true; B().save();
    p.requestPermissions().catch(() => {});
  });
  setTimeout(start, 300);
  document.addEventListener('visibilitychange', () => { if (plugin()) { sync(); rest(); } });
  window.B3Remind = { plan, sync, start, calUrl, rest, restArmed: () => armed };
})();
