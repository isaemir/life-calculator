/* Life Calculator - ders hesapları (ekrandan bağımsız) */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;

  const TASK_TYPES = [
    { id: 'odev', name: 'Ödev' },
    { id: 'sunum', name: 'Sunum' },
    { id: 'sinav', name: 'Sınav' },
    { id: 'diger', name: 'Diğer' },
  ];
  const TASK = Object.fromEntries(TASK_TYPES.map(t => [t.id, t]));
  const TOPIC_ST = ['yok', 'calisildi', 'tekrar'];
  const WEEKDAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
  const WEEKDAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const BOX_DAYS = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 }; // kart kutusu -> kaç gün sonra tekrar
  const MODES = ['focus', 'short', 'long'];

  /* ---------- Yardımcılar ---------- */
  const arr = v => (Array.isArray(v) ? v : []);
  const num = v => (Number.isFinite(v) ? v : 0);
  function clean(s, max) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  }
  function cleanMulti(s, max) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '';
  }
  const isHHMM = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function score(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
  }
  function parseScore(input) {
    const s = String(input == null ? '' : input).trim().replace(',', '.');
    if (!s) return null;
    if (!/^\d{1,3}(\.\d)?$/.test(s)) return NaN;
    const n = parseFloat(s);
    return n >= 0 && n <= 100 ? n : NaN;
  }
  function dayOfWeek(date) { // 1 = Pazartesi ... 7 = Pazar
    const [y, m, d] = date.split('-').map(Number);
    const js = new Date(y, m - 1, d, 12).getDay();
    return js === 0 ? 7 : js;
  }
  const weekStart = date => C.addDays(date, -(dayOfWeek(date) - 1));
  function fmtDur(min) {
    const m = Math.max(0, Math.round(min));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (!h) return `${r} dk`;
    return r ? `${h} sa ${r} dk` : `${h} sa`;
  }
  const NF1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const NF2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt1 = n => NF1.format(n);
  const fmt2 = n => NF2.format(n);
  function initials(name) {
    const words = name.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
    const pick = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
    return pick.toLocaleUpperCase('tr-TR');
  }

  /* ---------- Veri ---------- */
  function defaultSettings() {
    return { weeklyGoalMin: 480, focusMin: 25, shortMin: 5, longMin: 15 };
  }
  const defaultComps = () => [{ name: 'Vize', pct: 40, score: null }, { name: 'Final', pct: 60, score: null }];

  function attach(raw, d) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const st = src.settings && src.settings.study && typeof src.settings.study === 'object' ? src.settings.study : {};
    const s = defaultSettings();
    const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    if (intIn(st.weeklyGoalMin, 30, 6000)) s.weeklyGoalMin = st.weeklyGoalMin;
    if (intIn(st.focusMin, 5, 120)) s.focusMin = st.focusMin;
    if (intIn(st.shortMin, 1, 60)) s.shortMin = st.shortMin;
    if (intIn(st.longMin, 5, 90)) s.longMin = st.longMin;
    d.settings.study = s;

    const ids = new Set();
    for (const list of [d.expenses, d.incomes, d.weights || [], d.foods || []]) for (const x of list) ids.add(x.id);
    const take = id => {
      let v = typeof id === 'string' && id && id.length <= 64 && !ids.has(id) ? id : C.newId();
      while (ids.has(v)) v = C.newId();
      ids.add(v);
      return v;
    };

    d.courses = [];
    for (const c of arr(src.courses)) {
      if (!c || typeof c !== 'object') continue;
      const name = clean(c.name, 60);
      if (!name) continue;
      const comps = [];
      for (const k of arr(c.comps)) {
        if (!k || typeof k !== 'object') continue;
        const nm = clean(k.name, 24);
        if (!nm || !intIn(k.pct, 1, 100)) continue;
        comps.push({ id: take(k.id), name: nm, pct: k.pct, score: score(k.score) });
      }
      const topics = [];
      for (const t of arr(c.topics)) {
        const title = clean(t && t.title, 100);
        if (title) topics.push({ id: take(t.id), title, st: TOPIC_ST.includes(t.st) ? t.st : 'yok' });
      }
      const slots = [];
      for (const sl of arr(c.slots)) {
        if (!sl || !intIn(sl.day, 1, 7) || !isHHMM(sl.start)) continue;
        slots.push({ id: take(sl.id), day: sl.day, start: sl.start, end: isHHMM(sl.end) ? sl.end : '', place: clean(sl.place, 30) });
      }
      const akts = Number(c.akts);
      d.courses.push({
        id: take(c.id), name, teacher: clean(c.teacher, 60),
        akts: Number.isFinite(akts) && akts >= 0 && akts <= 60 ? Math.round(akts * 10) / 10 : 0,
        comps, topics, slots,
        absences: intIn(c.absences, 0, 500) ? c.absences : 0,
        absLimit: intIn(c.absLimit, 1, 500) ? c.absLimit : null,
        createdAt: num(c.createdAt),
      });
    }
    const courseIds = new Set(d.courses.map(c => c.id));
    const cid = v => (typeof v === 'string' && courseIds.has(v) ? v : null);

    d.tasks = [];
    for (const t of arr(src.tasks)) {
      if (!t || typeof t !== 'object' || !TASK[t.type] || !C.isYmd(t.date)) continue;
      const title = clean(t.title, 80);
      if (!title) continue;
      d.tasks.push({ id: take(t.id), courseId: cid(t.courseId), type: t.type, title, date: t.date, time: isHHMM(t.time) ? t.time : null, done: t.done === true, note: cleanMulti(t.note, 300), createdAt: num(t.createdAt) });
    }
    d.sessions = [];
    for (const x of arr(src.sessions)) {
      if (!x || typeof x !== 'object' || !C.isYmd(x.date) || !intIn(x.minutes, 1, 1440)) continue;
      d.sessions.push({ id: take(x.id), courseId: cid(x.courseId), date: x.date, minutes: x.minutes, createdAt: num(x.createdAt) });
    }
    d.cards = [];
    for (const k of arr(src.cards)) {
      if (!k || typeof k !== 'object') continue;
      const front = clean(k.front, 200);
      const back = clean(k.back, 200);
      if (!front || !back) continue;
      d.cards.push({ id: take(k.id), courseId: cid(k.courseId), front, back, box: intIn(k.box, 1, 5) ? k.box : 1, due: C.isYmd(k.due) ? k.due : C.todayStr(), createdAt: num(k.createdAt) });
    }
    const tm = src.timer;
    d.timer = null;
    if (tm && typeof tm === 'object' && MODES.includes(tm.mode) && intIn(tm.durationMin, 1, 180)) {
      const paused = Number.isFinite(tm.pausedLeftMs) && tm.pausedLeftMs >= 0 ? tm.pausedLeftMs : null;
      if (paused !== null || Number.isFinite(tm.startedAt)) {
        d.timer = { mode: tm.mode, courseId: cid(tm.courseId), startedAt: Number.isFinite(tm.startedAt) ? tm.startedAt : null, durationMin: tm.durationMin, pausedLeftMs: paused };
      }
    }
    return d;
  }

  /* ---------- Notlar: yüzdelere göre basit ortalama ---------- */
  function weightedAverage(course) {
    const parts = course.comps.map(k => ({ name: k.name, pct: k.pct, score: k.score, pts: k.score === null ? null : k.score * k.pct / 100 }));
    const known = parts.filter(x => x.score !== null);
    const knownPts = known.reduce((t, x) => t + x.pts, 0);
    const knownPct = known.reduce((t, x) => t + x.pct, 0);
    const total = parts.reduce((t, x) => t + x.pct, 0);
    const complete = parts.length > 0 && known.length === parts.length;
    return { parts, knownPts, knownPct, total, complete, avg: complete && total ? knownPts * 100 / total : null };
  }

  /* ---------- Konular ve devamsızlık ---------- */
  function topicProgress(course) {
    const total = course.topics.length;
    const studied = course.topics.filter(t => t.st === 'calisildi').length;
    const review = course.topics.filter(t => t.st === 'tekrar').length;
    return { total, studied, review, pct: total ? Math.round((studied + review) / total * 100) : 0 };
  }
  const nextTopicState = st => TOPIC_ST[(TOPIC_ST.indexOf(st) + 1) % TOPIC_ST.length];
  function parseLines(text, max) {
    return String(text || '').split(/\r?\n/).map(l => clean(l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, ''), max)).filter(Boolean);
  }
  function absence(course) {
    if (!course.absLimit) return { count: course.absences, limit: null, left: null, level: 'ok' };
    const r = course.absences / course.absLimit;
    return { count: course.absences, limit: course.absLimit, left: course.absLimit - course.absences, level: r >= 1 ? 'over' : r >= 0.8 ? 'warn' : 'ok' };
  }

  /* ---------- Ödev, sunum, sınav ---------- */
  function upcoming(data, today, opts) {
    const o = opts || {};
    return data.tasks
      .filter(t => (!o.courseId || t.courseId === o.courseId) && (o.includeDone || !t.done))
      .map(t => Object.assign({ daysLeft: C.daysBetween(today, t.date) }, t))
      .sort((a, b) => (a.done - b.done) || a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
  }
  function countdown(daysLeft) {
    if (daysLeft === 0) return 'Bugün';
    if (daysLeft === 1) return 'Yarın';
    if (daysLeft > 1) return `${daysLeft} gün kaldı`;
    return `${-daysLeft} gün geçti`;
  }
  function urgency(t) {
    if (t.done) return 'done';
    if (t.daysLeft < 0) return 'over';
    if (t.daysLeft <= 1) return 'soon';
    if (t.daysLeft <= 3) return 'near';
    return 'later';
  }

  /* ---------- Takvim (.ics) ---------- */
  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function icsFold(line) {
    const parts = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0);
      const b = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      if (bytes + b > 73) { parts.push(cur); cur = ' '; bytes = 1; }
      cur += ch;
      bytes += b;
    }
    parts.push(cur);
    return parts.join('\r\n');
  }
  const icsStamp = dt => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function localDate(date, time) {
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm);
  }
  function taskEvent(task, course) {
    const summary = `${TASK[task.type].name}: ${task.title}${course ? ` (${course.name})` : ''}`;
    return { id: task.id, date: task.date, time: task.time, summary, description: task.note || '' };
  }
  function buildIcs(events, now) {
    const stamp = icsStamp(now || new Date());
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Duzenim//Ders//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    for (const e of events) {
      lines.push('BEGIN:VEVENT', `UID:${e.id}@duzenim`, `DTSTAMP:${stamp}`);
      if (e.time) {
        const start = localDate(e.date, e.time);
        lines.push(`DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(new Date(start.getTime() + 3600000))}`);
      } else {
        lines.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${C.addDays(e.date, 1).replace(/-/g, '')}`);
      }
      lines.push(`SUMMARY:${icsEscape(e.summary)}`);
      if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
      // Saatliyse 1 gün ve 2 saat önce; tüm günse bir gün önce 09:00 ve o gün 09:00 hatırlat
      for (const tr of e.time ? ['-P1D', '-PT2H'] : ['-PT15H', 'PT9H']) {
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(e.summary)}`, `TRIGGER:${tr}`, 'END:VALARM');
      }
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  /* ---------- Çalışma süresi ---------- */
  function stats(data, today) {
    const ws = weekStart(today);
    const we = C.addDays(ws, 6);
    let todayMin = 0;
    let weekMin = 0;
    const perCourse = {};
    const byDate = {};
    for (const s of data.sessions) {
      byDate[s.date] = (byDate[s.date] || 0) + s.minutes;
      if (s.date === today) todayMin += s.minutes;
      if (s.date >= ws && s.date <= we) {
        weekMin += s.minutes;
        const k = s.courseId || '';
        perCourse[k] = (perCourse[k] || 0) + s.minutes;
      }
    }
    let streak = 0;
    let d = byDate[today] ? today : C.addDays(today, -1);
    while (byDate[d] > 0 && streak < 3650) { streak++; d = C.addDays(d, -1); }
    const week = [];
    for (let i = 0; i < 7; i++) { const dd = C.addDays(ws, i); week.push({ date: dd, min: byDate[dd] || 0, isToday: dd === today, isFuture: dd > today }); }
    return { todayMin, weekMin, perCourse, streak, week, weekStart: ws, weekEnd: we, goal: data.settings.study.weeklyGoalMin };
  }
  function courseMinutes(data, courseId) { return data.sessions.filter(s => s.courseId === courseId).reduce((t, s) => t + s.minutes, 0); }
  function timerLeft(timer, now) {
    if (!timer) return 0;
    if (timer.pausedLeftMs !== null && timer.pausedLeftMs !== undefined) return timer.pausedLeftMs;
    return Math.max(0, timer.startedAt + timer.durationMin * 60000 - now);
  }
  function fmtClock(ms) {
    const total = Math.ceil(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  /* ---------- Program ---------- */
  function classesOn(data, date) {
    const dow = dayOfWeek(date);
    const out = [];
    for (const c of data.courses) for (const s of c.slots) if (s.day === dow) out.push({ course: c, slot: s });
    return out.sort((a, b) => a.slot.start.localeCompare(b.slot.start));
  }
  function weekProgram(data) {
    const days = [];
    for (let d = 1; d <= 7; d++) {
      const items = [];
      for (const c of data.courses) for (const s of c.slots) if (s.day === d) items.push({ course: c, slot: s });
      items.sort((a, b) => a.slot.start.localeCompare(b.slot.start));
      days.push({ day: d, name: WEEKDAYS[d - 1], items });
    }
    return days;
  }
  const slotTime = s => (s.end ? `${s.start}–${s.end}` : s.start);

  /* ---------- Kartlar ---------- */
  function dueCards(data, today, courseId) {
    return data.cards
      .filter(k => k.due <= today && (!courseId || k.courseId === courseId))
      .sort((a, b) => a.box - b.box || a.due.localeCompare(b.due) || (a.createdAt || 0) - (b.createdAt || 0));
  }
  function reviewCard(card, knew, today) {
    if (knew) { card.box = Math.min(5, card.box + 1); card.due = C.addDays(today, BOX_DAYS[card.box]); }
    else { card.box = 1; card.due = C.addDays(today, 1); }
    return card;
  }
  function parseCardLines(text) {
    const out = [];
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const m = line.match(/\s*=\s*|\t+|\s+[-–—:]\s+/);
      if (!m) continue;
      const front = clean(line.slice(0, m.index), 200);
      const back = clean(line.slice(m.index + m[0].length), 200);
      if (front && back) out.push({ front, back });
    }
    return out;
  }

  /* ---------- Yapay zekâ ---------- */
  function aiPrompt(kind, courseName, topic) {
    const pre = courseName ? `"${courseName}" dersindeki ` : '';
    const t = `"${topic}"`;
    if (kind === 'test') return `${pre}${t} konusundan 10 soruluk çoktan seçmeli bir test hazırla. Soruları tek tek sor ve her cevabımdan sonra doğru mu yanlış mı olduğunu kısaca açıkla. En sonda puanımı ve tekrar etmem gereken noktaları yaz.`;
    if (kind === 'sunum') return `${pre}${t} konulu bir sunumun taslağını çıkar: slayt başlıkları, her slayt için kısa maddeler ve konuşma notları. Sonuna faydalı kaynak önerileri ekle.`;
    return `${pre}${t} konusunu bir üniversite öğrencisine anlatır gibi açıkla. Önce kısa bir özet ver, sonra önemli kavramları örneklerle anlat. En sonda bilgimi ölçmek için 3 kısa soru sor.`;
  }

  const Study = {
    TASK_TYPES, TASK, TOPIC_ST, WEEKDAYS, WEEKDAYS_SHORT, BOX_DAYS, MODES,
    clean, cleanMulti, isHHMM, parseScore, dayOfWeek, weekStart, fmtDur, fmt1, fmt2, initials,
    defaultSettings, defaultComps, attach,
    weightedAverage,
    topicProgress, nextTopicState, parseLines, absence,
    upcoming, countdown, urgency, taskEvent, buildIcs,
    stats, courseMinutes, timerLeft, fmtClock,
    classesOn, weekProgram, slotTime,
    dueCards, reviewCard, parseCardLines, aiPrompt,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Study;
  else root.Study = Study;
})(typeof window !== 'undefined' ? window : globalThis);
