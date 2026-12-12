const assert = require('assert');
const C = require('../src/core.js');
const K = require('../src/cal.js');
const S = require('../src/study.js');

let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; } }
const fresh = raw => S.attach(raw || null, K.attach(raw || null, C.sanitize(raw || null)));
const course = (extra) => Object.assign({ id: C.newId(), name: 'ELT Methods', teacher: 'Dr. Yılmaz', akts: 5, comps: [{ id: 'v', name: 'Vize', pct: 40, score: null }, { id: 'f', name: 'Final', pct: 60, score: null }], topics: [], slots: [], absences: 0, absLimit: null, createdAt: 0 }, extra || {});

t('varsayılanlar', () => {
  const d = fresh();
  assert.strictEqual(d.settings.study.weeklyGoalMin, 480);
  assert.ok(!('passLetter' in d.settings.study));
  assert.deepStrictEqual(d.courses, []);
  assert.strictEqual(d.timer, null);
});

t('yüzdelere göre ortalama', () => {
  const c = course();
  let g = S.weightedAverage(c);
  assert.ok(!g.complete);
  assert.strictEqual(g.avg, null);
  c.comps[0].score = 78;
  g = S.weightedAverage(c);
  assert.strictEqual(Math.round(g.knownPts * 10) / 10, 31.2);
  assert.strictEqual(g.knownPct, 40);
  assert.ok(!g.complete);
  c.comps[1].score = 80;
  g = S.weightedAverage(c);
  assert.ok(g.complete);
  assert.strictEqual(Math.round(g.avg * 10) / 10, 79.2, '78 × %40 + 80 × %60 = 79,2');
  assert.deepStrictEqual(g.parts.map(x => Math.round(x.pts * 10) / 10), [31.2, 48]);
  assert.strictEqual(S.weightedAverage(course({ comps: [] })).complete, false);
});

t('konular ve devamsızlık', () => {
  const c = course({ topics: [{ id: 'a', title: 'CLT', st: 'calisildi' }, { id: 'b', title: 'TPR', st: 'tekrar' }, { id: 'c', title: 'Audio-lingual', st: 'yok' }, { id: 'e', title: 'Silent Way', st: 'yok' }] });
  assert.deepStrictEqual(S.topicProgress(c), { total: 4, studied: 1, review: 1, pct: 50 });
  assert.strictEqual(S.nextTopicState('yok'), 'calisildi');
  assert.strictEqual(S.nextTopicState('calisildi'), 'tekrar');
  assert.strictEqual(S.nextTopicState('tekrar'), 'yok');
  assert.deepStrictEqual(S.parseLines('1. Grammar Translation\n- Direct Method\n\n• CLT'), ['Grammar Translation', 'Direct Method', 'CLT']);
  c.absLimit = 10; c.absences = 8;
  assert.strictEqual(S.absence(c).level, 'warn');
  c.absences = 10;
  assert.strictEqual(S.absence(c).level, 'over');
});

t('ödev takvimi', () => {
  const d = fresh();
  d.tasks.push(
    { id: '1', courseId: null, type: 'sinav', title: 'Vize', date: '2026-12-10', time: '10:00', done: false, note: '', createdAt: 0 },
    { id: '2', courseId: null, type: 'odev', title: 'Rapor', date: '2026-12-02', time: null, done: false, note: '', createdAt: 0 },
    { id: '3', courseId: null, type: 'sunum', title: 'Sunum', date: '2026-12-05', time: null, done: true, note: '', createdAt: 0 },
  );
  const up = S.upcoming(d, '2026-12-04');
  assert.deepStrictEqual(up.map(x => x.id), ['2', '1']);
  assert.strictEqual(S.countdown(up[0].daysLeft), '2 gün geçti');
  assert.strictEqual(S.countdown(up[1].daysLeft), '6 gün kaldı');
  assert.strictEqual(S.countdown(0), 'Bugün');
  assert.strictEqual(S.countdown(1), 'Yarın');
  assert.strictEqual(S.urgency(up[0]), 'over');
  assert.strictEqual(S.upcoming(d, '2026-12-04', { includeDone: true }).length, 3);
});

t('takvim dosyası', () => {
  const ics = S.buildIcs([
    S.taskEvent({ id: 'a1', type: 'sinav', title: 'ELT Methods vize, 2. kısım; deneme', date: '2026-12-10', time: '10:00', note: 'Salon B204' }, { name: 'ELT Methods' }),
    S.taskEvent({ id: 'b2', type: 'odev', title: 'Ders planı', date: '2026-12-15', time: null, note: '' }, null),
  ], new Date(Date.UTC(2026, 11, 4, 12, 0, 0)));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  // Saat, cihazın yerel saatinden UTC'ye çevrilir (İstanbul'da 10:00 = 07:00Z); test her saat diliminde çalışır.
  const utc = new Date(2026, 11, 10, 10, 0, 0).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  assert.ok(ics.includes('DTSTART:' + utc), 'yerel 10:00 UTC\'ye çevrilir');
  if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Europe/Istanbul') assert.strictEqual(utc, '20261210T070000Z');
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261215'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20261216'));
  assert.ok(ics.includes('SUMMARY:Sınav: ELT Methods vize\\, 2. kısım\\; deneme (ELT Methods)'));
  assert.ok(ics.includes('TRIGGER:-PT15H') && ics.includes('TRIGGER:PT9H') && ics.includes('TRIGGER:-PT2H'));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'satır 75 baytı geçmiyor');
  assert.strictEqual((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
});

t('çalışma istatistikleri', () => {
  const d = fresh();
  const add = (date, minutes, courseId) => d.sessions.push({ id: C.newId(), courseId: courseId || null, date, minutes, createdAt: 0 });
  add('2026-12-04', 25, 'x'); add('2026-12-04', 50, 'x'); add('2026-12-03', 30); add('2026-12-02', 60, 'y'); add('2026-11-29', 90);
  const s = S.stats(d, '2026-12-04');
  assert.strictEqual(s.weekStart, '2026-11-30');
  assert.strictEqual(s.todayMin, 75);
  assert.strictEqual(s.weekMin, 165);
  assert.strictEqual(s.perCourse.x, 75);
  assert.strictEqual(s.streak, 3);
  assert.strictEqual(s.week.length, 7);
  assert.strictEqual(S.stats(d, '2026-12-05').streak, 3, 'bugün çalışmadıysa dünden sayar');
  assert.strictEqual(S.fmtDur(165), '2 sa 45 dk');
  assert.strictEqual(S.fmtDur(60), '1 sa');
  assert.strictEqual(S.fmtDur(25), '25 dk');
  const timer = { startedAt: 1000, durationMin: 25, pausedLeftMs: null };
  assert.strictEqual(S.timerLeft(timer, 1000 + 60000), 24 * 60000);
  assert.strictEqual(S.fmtClock(24 * 60000), '24:00');
  assert.strictEqual(S.fmtClock(59500), '01:00');
  assert.strictEqual(S.timerLeft({ startedAt: null, durationMin: 25, pausedLeftMs: 5000 }, 99999), 5000);
});

t('program', () => {
  const d = fresh();
  d.courses.push(course({ name: 'ELT Methods', slots: [{ id: 's1', day: 5, start: '10:00', end: '11:50', place: 'B204' }, { id: 's2', day: 1, start: '13:00', end: '', place: '' }] }));
  d.courses.push(course({ name: 'Linguistics', slots: [{ id: 's3', day: 5, start: '09:00', end: '09:50', place: '' }] }));
  assert.strictEqual(S.dayOfWeek('2026-12-04'), 5);
  assert.strictEqual(S.dayOfWeek('2026-12-06'), 7);
  const today = S.classesOn(d, '2026-12-04');
  assert.deepStrictEqual(today.map(x => x.course.name), ['Linguistics', 'ELT Methods']);
  assert.strictEqual(S.weekProgram(d)[0].items.length, 1);
  assert.strictEqual(S.slotTime({ start: '10:00', end: '11:50' }), '10:00–11:50');
});

t('kartlar ve aralıklı tekrar', () => {
  const d = fresh();
  d.cards.push({ id: 'k1', courseId: null, front: 'scaffolding', back: 'iskele kurma', box: 1, due: '2026-12-04', createdAt: 0 });
  d.cards.push({ id: 'k2', courseId: null, front: 'realia', back: 'gerçek nesneler', box: 3, due: '2026-12-10', createdAt: 0 });
  assert.deepStrictEqual(S.dueCards(d, '2026-12-04').map(k => k.id), ['k1']);
  S.reviewCard(d.cards[0], true, '2026-12-04');
  assert.strictEqual(d.cards[0].box, 2);
  assert.strictEqual(d.cards[0].due, '2026-12-06');
  S.reviewCard(d.cards[0], false, '2026-12-06');
  assert.strictEqual(d.cards[0].box, 1);
  assert.strictEqual(d.cards[0].due, '2026-12-07');
  const parsed = S.parseCardLines('scaffolding = iskele kurma\nrealia - gerçek nesneler\nL1\tana dil\nyanlış satır\nwait-time: bekleme süresi');
  assert.deepStrictEqual(parsed.map(p => p.front), ['scaffolding', 'realia', 'L1']);
  assert.strictEqual(parsed[1].back, 'gerçek nesneler');
});

t('yapay zekâ soruları', () => {
  assert.ok(S.aiPrompt('anlat', 'ELT Methods', 'CLT').startsWith('"ELT Methods" dersindeki "CLT" konusunu'));
  assert.ok(S.aiPrompt('test', null, 'CLT').includes('10 soruluk'));
  assert.ok(S.aiPrompt('sunum', 'ELT Methods', 'TPR').includes('sunumun taslağını'));
  assert.strictEqual(S.initials('ELT Methods'), 'EM');
  assert.strictEqual(S.initials('İngilizce'), 'İN');
});

t('ders verisini temizleme', () => {
  const raw = {
    courses: [
      { id: 'c1', name: '  ELT   Methods ', akts: '5', comps: [{ id: 'k', name: 'Vize', pct: 40, score: 101 }, { name: 'Final', pct: 60, score: '72.5' }, { name: '', pct: 10 }], topics: [{ title: 'CLT', st: 'garip' }], slots: [{ day: 5, start: '10:00', end: '25:00' }, { day: 9, start: '10:00' }], absences: 3, absLimit: 0 },
      { name: '' },
    ],
    tasks: [{ id: 't', courseId: 'c1', type: 'sinav', title: 'Vize', date: '2026-12-10', time: '9:00' }, { type: 'yok', title: 'x', date: '2026-12-10' }],
    sessions: [{ courseId: 'zzz', date: '2026-12-04', minutes: 25 }, { date: '2026-12-04', minutes: 0 }],
    cards: [{ front: 'a', back: 'b', box: 9 }],
    timer: { mode: 'focus', durationMin: 25, startedAt: 123 },
    settings: { study: { weeklyGoalMin: 600, passLetter: 'FF', scale: [{ l: 'AA', min: 50 }] } },
  };
  const d = fresh(raw);
  assert.strictEqual(d.courses.length, 1);
  const c = d.courses[0];
  assert.strictEqual(c.name, 'ELT Methods');
  assert.strictEqual(c.akts, 5);
  assert.deepStrictEqual(c.comps.map(k => [k.name, k.score]), [['Vize', null], ['Final', 72.5]]);
  assert.strictEqual(c.topics[0].st, 'yok');
  assert.strictEqual(c.slots.length, 1);
  assert.strictEqual(c.slots[0].end, '');
  assert.strictEqual(c.absLimit, null);
  assert.strictEqual(d.tasks.length, 1);
  assert.strictEqual(d.tasks[0].courseId, c.id);
  assert.strictEqual(d.tasks[0].time, null);
  assert.strictEqual(d.sessions.length, 1);
  assert.strictEqual(d.sessions[0].courseId, null);
  assert.strictEqual(d.cards[0].box, 1);
  assert.strictEqual(d.timer.mode, 'focus');
  assert.strictEqual(d.settings.study.weeklyGoalMin, 600);
  assert.ok(!('scale' in d.settings.study), 'eski not ayarları atılır');
  assert.strictEqual(S.parseScore('72,5'), 72.5);
  assert.strictEqual(S.parseScore(''), null);
  assert.ok(isNaN(S.parseScore('101')));
});

console.log(`Ders testleri geçti (${passed})`);
