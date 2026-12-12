/* Life Calculator - su, spor, araç, alışkanlık, yapılacaklar ve alışveriş hesapları (ekrandan bağımsız) */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;

  const REMINDER_TYPES = [
    { id: 'muayene', name: 'Araç muayenesi', months: 24 },
    { id: 'sigorta', name: 'Trafik sigortası', months: 12 },
    { id: 'kasko', name: 'Kasko', months: 12 },
    { id: 'bakim', name: 'Periyodik bakım', months: 12 },
    { id: 'diger', name: 'Diğer', months: 0 },
  ];
  const REMINDER = Object.fromEntries(REMINDER_TYPES.map(r => [r.id, r]));
  const HABIT_IDEAS = ['Su içmek', 'Spor yapmak', 'Kitap okumak', 'Erken kalkmak', 'Yürüyüş', 'İngilizce çalışmak'];
  const WEEKDAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

  /* ---------- Yardımcılar ---------- */
  const arr = v => (Array.isArray(v) ? v : []);
  const num = v => (Number.isFinite(v) ? v : 0);
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isHHMM = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function clean(s, max) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  }
  function cleanMulti(s, max) {
    return typeof s === 'string' ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '';
  }
  const key = s => String(s || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  function dow(date) { const [y, m, d] = date.split('-').map(Number); const js = new Date(y, m - 1, d, 12).getDay(); return js === 0 ? 7 : js; }
  const weekStart = date => C.addDays(date, -(dow(date) - 1));
  const monthStart = date => date.slice(0, 8) + '01';
  const monthEnd = date => C.addDays(C.addMonths(monthStart(date), 1), -1);
  const NF1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const NF2 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
  const fmt1 = n => NF1.format(n);
  const fmtLiters = ml => `${NF2.format(Math.round(ml / 10) / 100)} L`;
  function parseNum(v, min, max, step) {
    const s = String(v == null ? '' : v).trim().replace(',', '.');
    if (!s) return null;
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    const n = parseFloat(s);
    if (n < min || n > max) return NaN;
    return step ? Math.round(n / step) * step : n;
  }
  const parseInt0 = (v, min, max) => {
    const n = parseNum(v, min, max);
    if (n === null || Number.isNaN(n)) return n;
    return Number.isInteger(n) ? n : NaN;
  };

  /* ---------- Veri ---------- */
  function attach(raw, d) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const st = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const w = st.water && typeof st.water === 'object' ? st.water : {};
    d.settings.water = {
      goalMl: intIn(w.goalMl, 500, 6000) ? w.goalMl : 2500,
      glassMl: intIn(w.glassMl, 100, 1000) ? w.glassMl : 250,
    };

    const ids = new Set();
    for (const k of Object.keys(d)) for (const x of arr(d[k])) if (x && typeof x.id === 'string') ids.add(x.id);
    const take = id => {
      let v = typeof id === 'string' && id && id.length <= 64 && !ids.has(id) ? id : C.newId();
      while (ids.has(v)) v = C.newId();
      ids.add(v);
      return v;
    };
    const sets = v => (intIn(v, 1, 50) ? v : null);
    const reps = v => { const s = clean(typeof v === 'number' ? String(v) : v, 12); return s || null; };
    const kg = v => (Number.isFinite(v) && v >= 0 && v <= 1000 ? Math.round(v * 10) / 10 : null);

    d.water = [];
    const seenW = new Set();
    for (const x of arr(src.water)) {
      if (!x || !C.isYmd(x.date) || seenW.has(x.date) || !intIn(x.ml, 1, 20000)) continue;
      seenW.add(x.date);
      d.water.push({ date: x.date, ml: x.ml });
    }

    d.programs = [];
    for (const p of arr(src.programs)) {
      if (!p || typeof p !== 'object') continue;
      const name = clean(p.name, 40);
      if (!name) continue;
      const exercises = [];
      for (const e of arr(p.exercises)) {
        const en = clean(e && e.name, 60);
        if (en && exercises.length < 30) exercises.push({ id: take(e.id), name: en, sets: sets(e.sets), reps: reps(e.reps), weight: kg(e.weight) });
      }
      d.programs.push({ id: take(p.id), name, exercises, createdAt: num(p.createdAt) });
    }
    const progIds = new Set(d.programs.map(p => p.id));

    d.workouts = [];
    for (const x of arr(src.workouts)) {
      if (!x || typeof x !== 'object' || !C.isYmd(x.date)) continue;
      const items = [];
      for (const it of arr(x.items)) {
        const n = clean(it && it.name, 60);
        if (n && items.length < 30) items.push({ name: n, sets: sets(it.sets), reps: reps(it.reps), weight: kg(it.weight), done: it.done !== false });
      }
      const title = clean(x.title, 40) || 'Antrenman';
      d.workouts.push({
        id: take(x.id), date: x.date, programId: progIds.has(x.programId) ? x.programId : null, title, items,
        minutes: intIn(x.minutes, 1, 600) ? x.minutes : null, kcal: intIn(x.kcal, 1, 5000) ? x.kcal : null,
        note: cleanMulti(x.note, 300), createdAt: num(x.createdAt),
      });
    }

    d.carReminders = [];
    for (const r of arr(src.carReminders)) {
      if (!r || typeof r !== 'object' || !REMINDER[r.type] || !C.isYmd(r.date)) continue;
      d.carReminders.push({ id: take(r.id), type: r.type, title: clean(r.title, 40) || REMINDER[r.type].name, date: r.date, note: cleanMulti(r.note, 200), createdAt: num(r.createdAt) });
    }

    d.habits = [];
    for (const h of arr(src.habits)) {
      const name = clean(h && h.name, 40);
      if (name && d.habits.length < 30) d.habits.push({ id: take(h.id), name, createdAt: num(h.createdAt) });
    }
    const habitIds = new Set(d.habits.map(h => h.id));
    d.habitLog = [];
    const seenH = new Set();
    for (const x of arr(src.habitLog)) {
      if (!x || !habitIds.has(x.habitId) || !C.isYmd(x.date)) continue;
      const k = x.habitId + '|' + x.date;
      if (seenH.has(k)) continue;
      seenH.add(k);
      d.habitLog.push({ habitId: x.habitId, date: x.date });
    }

    d.todos = [];
    for (const t of arr(src.todos)) {
      const title = clean(t && t.title, 100);
      if (!title) continue;
      d.todos.push({
        id: take(t.id), title, date: C.isYmd(t.date) ? t.date : null, time: C.isYmd(t.date) && isHHMM(t.time) ? t.time : null,
        done: t.done === true, note: cleanMulti(t.note, 300), createdAt: num(t.createdAt), doneAt: t.done === true ? num(t.doneAt) : 0,
      });
    }
    d.notes = [];
    for (const n of arr(src.notes)) {
      const text = cleanMulti(n && n.text, 3000);
      if (text) d.notes.push({ id: take(n.id), text, createdAt: num(n.createdAt), updatedAt: num(n.updatedAt) || num(n.createdAt) });
    }

    d.shop = [];
    for (const it of arr(src.shop)) {
      const name = clean(it && it.name, 60);
      if (name && d.shop.length < 200) d.shop.push({ id: take(it.id), name, done: it.done === true, createdAt: num(it.createdAt) });
    }
    d.shopFreq = [];
    const seenF = new Set();
    for (const f of arr(src.shopFreq)) {
      const name = clean(f && f.name, 60);
      if (!name || seenF.has(key(name)) || !intIn(f.count, 1, 100000)) continue;
      seenF.add(key(name));
      d.shopFreq.push({ name, count: f.count, last: num(f.last) });
    }
    return d;
  }

  /* ---------- Su ---------- */
  function waterOn(d, date) { const x = d.water.find(w => w.date === date); return x ? x.ml : 0; }
  function addWater(d, date, delta) {
    const next = Math.max(0, Math.min(20000, waterOn(d, date) + delta));
    d.water = d.water.filter(w => w.date !== date);
    if (next > 0) d.water.push({ date, ml: next });
    return next;
  }
  function waterWeek(d, today) {
    const ws = weekStart(today);
    const out = [];
    for (let i = 0; i < 7; i++) { const date = C.addDays(ws, i); out.push({ date, ml: waterOn(d, date), isToday: date === today, isFuture: date > today, label: WEEKDAYS_SHORT[i] }); }
    return out;
  }

  /* ---------- Spor ---------- */
  const byCreated = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
  function workoutsOn(d, date) { return d.workouts.filter(w => w.date === date).sort(byCreated); }
  function workoutDays(d) { return new Set(d.workouts.map(w => w.date)); }
  function sportRange(d, start, end, today) {
    const days = [];
    let sessions = 0;
    let minutes = 0;
    let kcal = 0;
    for (let x = start, n = 0; x <= end && n < 40; x = C.addDays(x, 1), n++) {
      const list = workoutsOn(d, x);
      sessions += list.length;
      for (const w of list) { minutes += w.minutes || 0; kcal += w.kcal || 0; }
      days.push({ date: x, workouts: list, isToday: x === today, isFuture: x > today });
    }
    return { start, end, days, dayCount: days.filter(x => x.workouts.length).length, sessions, minutes, kcal };
  }
  function monthGrid(month, today, marks) {
    const first = monthStart(month);
    const last = monthEnd(month);
    const weeks = [];
    let cur = weekStart(first);
    while (cur <= last) {
      const week = [];
      for (let i = 0; i < 7; i++) {
        const date = C.addDays(cur, i);
        week.push({ date, day: Number(date.slice(8)), inMonth: date >= first && date <= last, isToday: date === today, isFuture: date > today, mark: marks ? marks.has(date) : false });
      }
      weeks.push(week);
      cur = C.addDays(cur, 7);
    }
    return weeks;
  }
  function lastWorkoutFor(d, programId, beforeDate) {
    return d.workouts.filter(w => w.programId === programId && (!beforeDate || w.date <= beforeDate))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
  }
  function programItems(d, program, date) {
    const last = lastWorkoutFor(d, program.id, date);
    return program.exercises.map(e => {
      const prev = last && last.items.find(it => key(it.name) === key(e.name));
      return { name: e.name, sets: e.sets, reps: e.reps, weight: prev && prev.weight !== null ? prev.weight : e.weight, done: true };
    });
  }
  function fmtItem(it) {
    const sr = it.sets && it.reps ? `${it.sets} × ${it.reps}` : it.sets ? `${it.sets} set` : it.reps ? `${it.reps} tekrar` : '';
    const w = it.weight !== null && it.weight !== undefined && it.weight > 0 ? `${fmt1(it.weight)} kg` : '';
    return [sr, w].filter(Boolean).join(' · ');
  }
  function sportStreakWeeks(d, today) {
    const days = workoutDays(d);
    let n = 0;
    let ws = weekStart(today);
    const has = start => { for (let i = 0; i < 7; i++) if (days.has(C.addDays(start, i))) return true; return false; };
    if (!has(ws)) ws = C.addDays(ws, -7);
    while (has(ws) && n < 520) { n++; ws = C.addDays(ws, -7); }
    return n;
  }

  /* ---------- Araç ---------- */
  function fuelEntries(d) {
    return d.expenses.filter(e => e.cat === 'yakit').slice().sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  }
  function fuelStats(d) {
    const all = fuelEntries(d);
    const withKm = all.filter(e => e.km).sort((a, b) => a.km - b.km || a.date.localeCompare(b.date));
    const out = { count: all.length, kmCount: withKm.length, distance: 0, avgL100: null, costPerKm: null, lastKm: null, pricePerL: null };
    if (withKm.length) out.lastKm = withKm[withKm.length - 1].km;
    if (withKm.length >= 2) {
      const dist = withKm[withKm.length - 1].km - withKm[0].km;
      if (dist > 0) {
        out.distance = dist;
        out.costPerKm = withKm.slice(1).reduce((t, e) => t + e.amount, 0) / dist;
      }
    }
    const withL = withKm.filter(e => e.liters);
    if (withL.length >= 2) {
      const dist = withL[withL.length - 1].km - withL[0].km;
      if (dist > 0) out.avgL100 = Math.round(withL.slice(1).reduce((t, e) => t + e.liters, 0) / dist * 1000) / 10;
    }
    const lastL = all.find(e => e.liters);
    if (lastL) out.pricePerL = Math.round(lastL.amount / lastL.liters);
    return out;
  }
  function reminders(d, today) {
    return d.carReminders.map(r => Object.assign({ daysLeft: C.daysBetween(today, r.date) }, r))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  }
  function renewDate(r) { const m = REMINDER[r.type] ? REMINDER[r.type].months : 0; return m ? C.addMonths(r.date, m) : null; }
  function reminderEvent(r) {
    return { id: r.id, date: r.date, time: null, summary: `Araç: ${r.title}`, description: r.note || '' };
  }

  /* ---------- Alışkanlıklar ---------- */
  function habitDone(d, habitId, date) { return d.habitLog.some(x => x.habitId === habitId && x.date === date); }
  function toggleHabit(d, habitId, date) {
    const i = d.habitLog.findIndex(x => x.habitId === habitId && x.date === date);
    if (i >= 0) { d.habitLog.splice(i, 1); return false; }
    d.habitLog.push({ habitId, date });
    return true;
  }
  function habitDates(d, habitId) { return new Set(d.habitLog.filter(x => x.habitId === habitId).map(x => x.date)); }
  function habitStreak(d, habitId, today) {
    const set = habitDates(d, habitId);
    let x = set.has(today) ? today : C.addDays(today, -1);
    let n = 0;
    while (set.has(x) && n < 3650) { n++; x = C.addDays(x, -1); }
    return n;
  }
  function habitBest(d, habitId) {
    const dates = Array.from(habitDates(d, habitId)).sort();
    let best = 0;
    let run = 0;
    let prev = null;
    for (const x of dates) {
      run = prev && C.addDays(prev, 1) === x ? run + 1 : 1;
      best = Math.max(best, run);
      prev = x;
    }
    return best;
  }
  function habitMonth(d, habitId, month, today) {
    const set = habitDates(d, habitId);
    const first = monthStart(month);
    const last = monthEnd(month);
    let done = 0;
    let days = 0;
    for (let x = first; x <= last; x = C.addDays(x, 1)) {
      if (x > today) break;
      days++;
      if (set.has(x)) done++;
    }
    return { done, days, pct: days ? Math.round(done / days * 100) : 0 };
  }
  function todayHabits(d, today) {
    return d.habits.map(h => ({ habit: h, done: habitDone(d, h.id, today), streak: habitStreak(d, h.id, today) }));
  }

  /* ---------- Yapılacaklar ve notlar ---------- */
  function sortedTodos(d, today, includeDone) {
    const open = d.todos.filter(t => !t.done).map(t => Object.assign({ daysLeft: t.date ? C.daysBetween(today, t.date) : null }, t));
    const dated = open.filter(t => t.date).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99') || a.createdAt - b.createdAt);
    const undated = open.filter(t => !t.date).sort((a, b) => b.createdAt - a.createdAt);
    const nearDated = dated.filter(t => t.daysLeft <= 0);
    const laterDated = dated.filter(t => t.daysLeft > 0);
    let list = nearDated.concat(laterDated.filter(t => t.daysLeft <= 7), undated, laterDated.filter(t => t.daysLeft > 7));
    if (includeDone) {
      list = list.concat(d.todos.filter(t => t.done).sort((a, b) => b.doneAt - a.doneAt).map(t => Object.assign({ daysLeft: t.date ? C.daysBetween(today, t.date) : null }, t)));
    }
    return list;
  }
  function todoEvent(t) { return { id: t.id, date: t.date, time: t.time, summary: t.title, description: t.note || '' }; }
  function noteTitle(text) { const line = text.split('\n').find(l => l.trim()) || ''; return line.trim().slice(0, 60); }
  function notePreview(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    return lines.slice(1).join(' · ').slice(0, 120);
  }

  /* ---------- Alışveriş ---------- */
  function parseShop(text) {
    const out = [];
    const seen = new Set();
    for (const part of String(text || '').split(/[\n,;]+/)) {
      const name = clean(part.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, ''), 60);
      if (!name || seen.has(key(name))) continue;
      seen.add(key(name));
      out.push(name);
    }
    return out;
  }
  function bumpFreq(d, names, now) {
    for (const name of names) {
      const f = d.shopFreq.find(x => key(x.name) === key(name));
      if (f) { f.count++; f.last = now; f.name = name; } else d.shopFreq.push({ name, count: 1, last: now });
    }
    d.shopFreq.sort((a, b) => b.count - a.count || b.last - a.last);
    if (d.shopFreq.length > 100) d.shopFreq.length = 100;
  }
  function frequentShop(d, limit) {
    const onList = new Set(d.shop.map(x => key(x.name)));
    return d.shopFreq.filter(f => !onList.has(key(f.name))).sort((a, b) => b.count - a.count || b.last - a.last).slice(0, limit || 8);
  }
  function shopNote(names) {
    let s = 'Market: ';
    for (let i = 0; i < names.length; i++) {
      const add = (i ? ', ' : '') + names[i];
      if ((s + add).length > 117) { s += '…'; break; }
      s += add;
    }
    return s;
  }

  const Life = {
    REMINDER_TYPES, REMINDER, HABIT_IDEAS, WEEKDAYS_SHORT,
    clean, cleanMulti, isHHMM, key, dow, weekStart, monthStart, monthEnd, fmt1, fmtLiters, parseNum, parseInt0, attach,
    waterOn, addWater, waterWeek,
    workoutsOn, workoutDays, sportRange, monthGrid, lastWorkoutFor, programItems, fmtItem, sportStreakWeeks,
    fuelEntries, fuelStats, reminders, renewDate, reminderEvent,
    habitDone, toggleHabit, habitStreak, habitBest, habitMonth, todayHabits,
    sortedTodos, todoEvent, noteTitle, notePreview,
    parseShop, bumpFreq, frequentShop, shopNote,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Life;
  else root.Life = Life;
})(typeof window !== 'undefined' ? window : globalThis);
