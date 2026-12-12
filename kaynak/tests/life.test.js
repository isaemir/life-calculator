const assert = require('assert');
const C = require('../src/core.js');
const K = require('../src/cal.js');
const S = require('../src/study.js');
const L = require('../src/life.js');

let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; } }
const fresh = raw => L.attach(raw || null, S.attach(raw || null, K.attach(raw || null, C.sanitize(raw || null))));

t('varsayılanlar', () => {
  const d = fresh();
  assert.deepStrictEqual(d.settings.water, { goalMl: 2500, glassMl: 250 });
  for (const k of ['water', 'programs', 'workouts', 'carReminders', 'habits', 'habitLog', 'todos', 'notes', 'shop', 'shopFreq', 'goals', 'goalMoves']) assert.deepStrictEqual(d[k], [], k);
});

t('birikim kasadan düşer, harcama sayılmaz', () => {
  const d = fresh({
    settings: { startDay: 10 },
    incomes: [{ id: 'i1', date: '2026-11-10', type: 'maas', amount: 3000000 }],
    expenses: [{ id: 'e1', date: '2026-11-12', cat: 'evyemek', amount: 500000 }],
    goals: [{ id: 'g1', name: 'Tatil', target: 2000000, targetDate: '2027-06-01' }],
    goalMoves: [
      { id: 'm1', goalId: 'g1', date: '2026-11-15', amount: 400000 },
      { id: 'm2', goalId: 'g1', date: '2026-12-11', amount: 300000 },
      { id: 'm3', goalId: 'g1', date: '2026-12-12', amount: -100000 },
      { id: 'bad', goalId: 'yok', date: '2026-12-12', amount: 5 },
    ],
  });
  assert.strictEqual(d.goalMoves.length, 3);
  const res = C.compute(d, '2026-12-12');
  const nov = res.map['2026-11-10'];
  assert.strictEqual(nov.spent, 500000, 'birikim harcamaya eklenmez');
  assert.strictEqual(nov.saved, 400000);
  assert.strictEqual(nov.balance, 3000000 - 500000 - 400000);
  const dec = res.map['2026-12-10'];
  assert.strictEqual(dec.carryIn, 2100000);
  assert.strictEqual(dec.saved, 200000);
  assert.strictEqual(dec.balance, 1900000);
  const info = C.goalInfo(d, d.goals[0], '2026-12-12');
  assert.strictEqual(info.saved, 600000);
  assert.strictEqual(info.remaining, 1400000);
  assert.strictEqual(info.pct, 30);
  assert.strictEqual(info.months, 6);
  assert.strictEqual(info.perMonth, Math.ceil(1400000 / 6 / 100) * 100);
  assert.strictEqual(C.monthsUntil('2026-12-12', '2027-06-01'), 5);
  const sheets = C.periodSheets(res, '2026-12-10');
  assert.ok(sheets.some(s => s.name === 'Birikim'));
});

t('grafik ve yıllık özet', () => {
  const d = fresh({
    settings: { startDay: 10 },
    incomes: [{ date: '2026-10-10', type: 'maas', amount: 1000000 }, { date: '2026-11-10', type: 'maas', amount: 1000000 }],
    expenses: [{ date: '2026-10-11', cat: 'yakit', amount: 200000 }, { date: '2026-11-11', cat: 'yakit', amount: 300000 }, { date: '2026-11-12', cat: 'keyfi', amount: 100000 }],
  });
  const res = C.compute(d, '2026-11-20');
  const ser = C.periodSeries(res, null, 8);
  assert.deepStrictEqual(ser.map(x => x.value), [200000, 400000]);
  assert.deepStrictEqual(C.periodSeries(res, 'yakit', 8).map(x => x.value), [200000, 300000]);
  assert.strictEqual(ser[1].label, 'Kas');
  const y = C.yearSummary(res, 2026);
  assert.strictEqual(y.spent, 600000);
  assert.strictEqual(y.income, 2000000);
  assert.strictEqual(y.top.id, 'yakit');
  assert.strictEqual(y.months.length, 12);
  assert.strictEqual(y.months[10].spent, 400000);
  assert.deepStrictEqual(C.years(res), [2026]);
});

t('yakıtta km ve litre', () => {
  const d = fresh({
    expenses: [
      { date: '2026-11-01', cat: 'yakit', amount: 150000, km: 10000, liters: 35 },
      { date: '2026-11-10', cat: 'yakit', amount: 160000, km: 10500, liters: 36.5 },
      { date: '2026-11-20', cat: 'yakit', amount: 140000, km: 11000, liters: 31.456 },
      { date: '2026-11-21', cat: 'evyemek', amount: 10000, km: 5, liters: 3 },
      { date: '2026-11-22', cat: 'yakit', amount: 50000, km: -3, liters: 0 },
    ],
  });
  assert.strictEqual(d.expenses[2].liters, 31.46);
  assert.ok(!('km' in d.expenses[3]), 'yakıt dışı harcamada km tutulmaz');
  assert.ok(!('km' in d.expenses[4]) && !('liters' in d.expenses[4]));
  const f = L.fuelStats(d);
  assert.strictEqual(f.distance, 1000);
  assert.strictEqual(f.avgL100, Math.round((36.5 + 31.46) / 1000 * 1000) / 10);
  assert.strictEqual(f.costPerKm, 300000 / 1000);
  assert.strictEqual(f.lastKm, 11000);
  assert.strictEqual(f.pricePerL, Math.round(140000 / 31.46));
  assert.strictEqual(L.fuelEntries(d).length, 4);
});

t('araç hatırlatmaları', () => {
  const d = fresh({ carReminders: [{ type: 'muayene', date: '2026-12-20' }, { type: 'kasko', title: 'Kasko yenileme', date: '2026-12-01' }, { type: 'uzay', date: '2026-12-01' }] });
  assert.strictEqual(d.carReminders.length, 2);
  assert.strictEqual(d.carReminders[0].title, 'Araç muayenesi');
  const list = L.reminders(d, '2026-12-04');
  assert.deepStrictEqual(list.map(r => r.daysLeft), [-3, 16]);
  assert.strictEqual(L.renewDate(list[1]), '2028-12-20');
  assert.strictEqual(L.renewDate(Object.assign({}, list[0], { type: 'diger' })), null);
  const ics = S.buildIcs([L.reminderEvent(list[1])], new Date(Date.UTC(2026, 11, 4)));
  assert.ok(ics.includes('SUMMARY:Araç: Araç muayenesi'));
});

t('su', () => {
  const d = fresh();
  assert.strictEqual(L.addWater(d, '2026-12-04', 250), 250);
  assert.strictEqual(L.addWater(d, '2026-12-04', 250), 500);
  assert.strictEqual(L.addWater(d, '2026-12-04', -1000), 0);
  assert.strictEqual(d.water.length, 0);
  L.addWater(d, '2026-12-01', 1500);
  const wk = L.waterWeek(d, '2026-12-04');
  assert.strictEqual(wk[0].date, '2026-11-30');
  assert.strictEqual(wk[1].ml, 1500);
  assert.ok(wk[4].isToday && wk[5].isFuture);
  assert.strictEqual(L.fmtLiters(1500), '1,5 L');
  assert.strictEqual(L.fmtLiters(2250), '2,25 L');
});

t('spor: program, kayıt, takvim', () => {
  const d = fresh({
    programs: [{ id: 'p1', name: 'A Günü', exercises: [{ name: 'Bench press', sets: 4, reps: '8-10', weight: 60 }, { name: 'Plank', sets: 3, reps: '45 sn' }, { name: '' }] }],
    workouts: [
      { id: 'w1', date: '2026-12-01', programId: 'p1', title: 'A Günü', items: [{ name: 'Bench press', sets: 4, reps: '8', weight: 62.5 }], minutes: 50, kcal: 320 },
      { id: 'w2', date: '2026-12-03', programId: 'yok', title: '', items: [], minutes: 30 },
    ],
  });
  assert.strictEqual(d.programs[0].exercises.length, 2);
  assert.strictEqual(d.workouts[1].programId, null);
  assert.strictEqual(d.workouts[1].title, 'Antrenman');
  const items = L.programItems(d, d.programs[0], '2026-12-04');
  assert.strictEqual(items[0].weight, 62.5, 'son antrenmandaki ağırlık öne gelir');
  assert.strictEqual(items[1].weight, null);
  assert.strictEqual(L.fmtItem(items[0]), '4 × 8-10 · 62,5 kg');
  assert.strictEqual(L.fmtItem({ sets: 3, reps: '45 sn', weight: null }), '3 × 45 sn');
  const r = L.sportRange(d, '2026-11-30', '2026-12-06', '2026-12-04');
  assert.strictEqual(r.dayCount, 2);
  assert.strictEqual(r.minutes, 80);
  assert.strictEqual(r.kcal, 320);
  const grid = L.monthGrid('2026-12-01', '2026-12-04', L.workoutDays(d));
  assert.strictEqual(grid[0][0].date, '2026-11-30');
  assert.ok(grid[0][1].mark && grid[0][1].inMonth);
  assert.ok(!grid[0][0].inMonth);
  assert.strictEqual(grid.length, 5);
  assert.strictEqual(K.burnedOn(d, '2026-12-01'), 320);
  assert.strictEqual(L.sportStreakWeeks(d, '2026-12-04'), 1);
});

t('spor kalorisi kalori hedefine eklenir', () => {
  const d = fresh({
    settings: { profile: { heightCm: 180, gender: 'erkek', birthYear: 1990, activity: 'masa', goal: 'koru', pace: 50 } },
    weights: [{ date: '2026-12-01', kg: 80 }],
    workouts: [{ date: '2026-12-02', title: 'Koşu', items: [], kcal: 400 }],
  });
  const r = K.rangeSummary(d, '2026-12-01', '2026-12-02', '2026-12-02');
  assert.strictEqual(r.days[1].target - r.days[0].target, 400);
  assert.strictEqual(r.days[1].burned, 400);
});

t('alışkanlıklar', () => {
  const d = fresh({ habits: [{ id: 'h1', name: 'Kitap okumak' }], habitLog: [{ habitId: 'h1', date: '2026-12-01' }, { habitId: 'h1', date: '2026-12-02' }, { habitId: 'h1', date: '2026-12-02' }, { habitId: 'x', date: '2026-12-02' }] });
  assert.strictEqual(d.habitLog.length, 2);
  assert.strictEqual(L.habitStreak(d, 'h1', '2026-12-03'), 2, 'bugün işaretlenmediyse dünden sayar');
  assert.strictEqual(L.habitStreak(d, 'h1', '2026-12-04'), 0);
  assert.strictEqual(L.toggleHabit(d, 'h1', '2026-12-03'), true);
  assert.strictEqual(L.habitStreak(d, 'h1', '2026-12-03'), 3);
  assert.strictEqual(L.habitBest(d, 'h1'), 3);
  assert.strictEqual(L.toggleHabit(d, 'h1', '2026-12-03'), false);
  const m = L.habitMonth(d, 'h1', '2026-12-01', '2026-12-04');
  assert.deepStrictEqual(m, { done: 2, days: 4, pct: 50 });
  assert.strictEqual(L.todayHabits(d, '2026-12-02')[0].done, true);
});

t('yapılacaklar ve notlar', () => {
  const d = fresh({
    todos: [
      { id: 'a', title: 'Fatura yatır', date: '2026-12-03', createdAt: 1 },
      { id: 'b', title: 'Randevu al', createdAt: 2 },
      { id: 'c', title: 'Lastik değiştir', date: '2026-12-20', createdAt: 3 },
      { id: 'd', title: 'Kitap iade', date: '2026-12-06', time: '10:00', createdAt: 4 },
      { id: 'e', title: 'Bitti', done: true, doneAt: 5, createdAt: 5 },
      { title: '' },
    ],
    notes: [{ id: 'n', text: '\n  Alınacaklar  \nsüt\n\nekmek' }],
  });
  assert.strictEqual(d.todos.length, 5);
  assert.deepStrictEqual(L.sortedTodos(d, '2026-12-04').map(x => x.id), ['a', 'd', 'b', 'c']);
  assert.strictEqual(L.sortedTodos(d, '2026-12-04', true).length, 5);
  assert.strictEqual(L.noteTitle(d.notes[0].text), 'Alınacaklar');
  assert.strictEqual(L.notePreview(d.notes[0].text), 'süt · ekmek');
});

t('alışveriş listesi', () => {
  const d = fresh();
  assert.deepStrictEqual(L.parseShop('süt, ekmek\n- yumurta; Süt\n\n2) peynir'), ['süt', 'ekmek', 'yumurta', 'peynir']);
  L.bumpFreq(d, ['süt', 'ekmek'], 1);
  L.bumpFreq(d, ['Süt'], 2);
  assert.strictEqual(d.shopFreq[0].count, 2);
  d.shop.push({ id: 'x', name: 'ekmek', done: false, createdAt: 0 });
  assert.deepStrictEqual(L.frequentShop(d, 5).map(f => f.name), ['Süt'], 'listede olanlar önerilmez');
  const note = L.shopNote(Array.from({ length: 40 }, (_, i) => `ürün ${i}`));
  assert.ok(note.length <= 120 && note.endsWith('…'));
});

t('yeni verileri temizleme', () => {
  const d = fresh({
    settings: { water: { goalMl: 99999, glassMl: 300 } },
    water: [{ date: '2026-12-04', ml: 500 }, { date: '2026-12-04', ml: 700 }, { date: 'x', ml: 1 }],
    workouts: [{ date: '2026-12-04', items: [{ name: 'Squat', sets: 99, weight: -5, reps: 12 }], minutes: 9999, kcal: 0 }],
    todos: [{ title: 'Saatli', date: null, time: '10:00' }],
  });
  assert.strictEqual(d.settings.water.goalMl, 2500);
  assert.strictEqual(d.settings.water.glassMl, 300);
  assert.strictEqual(d.water.length, 1);
  const it = d.workouts[0].items[0];
  assert.deepStrictEqual([it.sets, it.weight, it.reps], [null, null, '12']);
  assert.strictEqual(d.workouts[0].minutes, null);
  assert.strictEqual(d.todos[0].time, null, 'tarihsiz işte saat tutulmaz');
  assert.strictEqual(L.parseNum('12,5', 0, 100), 12.5);
  assert.ok(Number.isNaN(L.parseNum('abc', 0, 100)));
  assert.strictEqual(L.parseInt0('45', 1, 600), 45);
  assert.ok(Number.isNaN(L.parseInt0('4,5', 1, 600)));
});

console.log(`Yaşam testleri geçti (${passed})`);
