const assert = require('assert');
const C = require('../src/core.js');
const K = require('../src/cal.js');
const S = require('../src/study.js');
const L = require('../src/life.js');
const P = require('../src/plus.js');

let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; } }
const fresh = raw => P.attach(raw || null, L.attach(raw || null, S.attach(raw || null, K.attach(raw || null, C.sanitize(raw || null)))));

t('varsayılanlar ve temizlik', () => {
  const d = fresh();
  assert.deepStrictEqual(d.recurring, []);
  assert.deepStrictEqual(d.events, []);
  assert.strictEqual(d.settings.notify.on, false);
  const d2 = fresh({
    recurring: [{ id: 'r1', name: ' Kira ', amount: 1500000, cat: 'fatura', day: 5 }, { name: 'Bozuk', amount: -5, cat: 'fatura', day: 5 }, { name: 'X', amount: 100, cat: 'yok', day: 5 }],
    events: [{ id: 'e1', title: 'Annemin doğum günü', date: '1965-03-14', kind: 'dogum' }, { title: '', date: '2026-01-01' }],
    settings: { notify: { on: true, habit: '21:00', water: true, car: false } },
  });
  assert.strictEqual(d2.recurring.length, 1);
  assert.strictEqual(d2.recurring[0].name, 'Kira');
  assert.strictEqual(d2.events.length, 1);
  assert.deepStrictEqual(d2.settings.notify, { on: true, todo: true, car: false, study: true, pay: true, days: true, habit: '21:00', water: true, debt: true });
});

t('iş masrafı ve düzenli ödeme alanları korunur, birimli birikim', () => {
  const d = fresh({
    expenses: [{ id: 'x1', date: '2026-12-01', cat: 'yakit', amount: 150000, work: true, workPaid: true, receipt: true, recurringId: 'r9' }],
    goals: [{ id: 'g1', name: 'Altın', target: 5000, unit: 'XAU' }, { id: 'g2', name: 'Tatil', target: 100000 }],
    goalMoves: [
      { id: 'm1', goalId: 'g1', date: '2026-12-01', amount: 1240000, units: 200 },
      { id: 'm2', goalId: 'g1', date: '2026-12-02', amount: 620000 },              // birim yok: atılır
      { id: 'm3', goalId: 'g1', date: '2026-12-03', amount: -600000, units: -100 },
    ],
  });
  const e = d.expenses[0];
  assert.ok(e.work && e.workPaid && e.receipt && e.recurringId === 'r9');
  assert.strictEqual(d.goals[0].unit, 'XAU');
  assert.strictEqual(d.goals[1].unit, 'TRY');
  assert.strictEqual(d.goalMoves.length, 2);
  const info = C.goalInfo(d, d.goals[0], '2026-12-04');
  assert.strictEqual(info.saved, 100);       // 1 gram
  assert.strictEqual(info.invested, 640000); // kasadan net çıkan
  assert.strictEqual(info.pct, 2);
  assert.strictEqual(info.unit, 'XAU');
});

t('düzenli ödeme: günü gelince bir kez eklenir, kaçırılan aylar tamamlanır', () => {
  const d = fresh({ recurring: [{ id: 'r1', name: 'Kira', amount: 1500000, cat: 'fatura', day: 5 }] });
  const r = d.recurring[0];
  P.startRecurring(r, '2026-11-20', false);           // bu ayın günü geçmiş: ödenmiş sayılır
  assert.strictEqual(r.lastMonth, '2026-11');
  assert.strictEqual(P.applyRecurring(d, '2026-12-04').length, 0);
  const a = P.applyRecurring(d, '2026-12-05');
  assert.strictEqual(a.length, 1);
  assert.strictEqual(a[0].id, 'rec-r1-2026-12');
  assert.strictEqual(a[0].date, '2026-12-05');
  assert.strictEqual(P.applyRecurring(d, '2026-12-20').length, 0);
  assert.strictEqual(P.applyRecurring(d, '2027-03-07').length, 3); // ocak, şubat, mart
  assert.strictEqual(d.expenses.filter(e => e.recurringId === 'r1').length, 4);
  // ayın 31'i kısa aylarda son güne düşer
  const r31 = { id: 'r2', name: 'Aidat', amount: 50000, cat: 'fatura', day: 31, active: true, lastMonth: '2027-01' };
  assert.strictEqual(P.dueDate(r31, '2027-02'), '2027-02-28');
  assert.strictEqual(P.nextDue(r31, '2027-02-10'), '2027-02-28');
});

t('düzenli ödeme: hemen ekle ve yaklaşan ödemeler', () => {
  const d = fresh({ recurring: [{ id: 'r1', name: 'İnternet', amount: 45000, cat: 'fatura', day: 3 }] });
  P.startRecurring(d.recurring[0], '2026-12-04', true);
  assert.strictEqual(P.applyRecurring(d, '2026-12-04').length, 1);
  const up = P.upcomingPayments(d, '2026-12-30', 7);
  assert.strictEqual(up.length, 1);
  assert.strictEqual(up[0].date, '2027-01-03');
  assert.strictEqual(up[0].days, 4);
});

t('önemli günler: her yıl tekrar, yaş ve 29 Şubat', () => {
  const d = fresh({ events: [
    { id: 'e1', title: 'Anne', date: '1965-03-14', kind: 'dogum' },
    { id: 'e2', title: 'Nikah', date: '2016-02-29', kind: 'yildonumu' },
    { id: 'e3', title: 'Sunum', date: '2026-12-10', kind: 'diger', yearly: false },
  ] });
  assert.strictEqual(P.occurrence(d.events[0], '2026-12-04'), '2027-03-14');
  assert.strictEqual(P.eventLabel(d.events[0], '2027-03-14'), '62. yaş günü');
  assert.strictEqual(P.occurrence(d.events[1], '2027-01-01'), '2027-02-28');
  assert.strictEqual(P.occurrence(d.events[2], '2026-12-11'), null);
  const up = P.upcomingEvents(d, '2026-12-04', 10);
  assert.deepStrictEqual(up.map(x => x.ev.id), ['e3']);
});

t('ajanda her şeyi tarih sırasıyla toplar', () => {
  const d = fresh({
    todos: [{ id: 't1', title: 'Fatura öde', date: '2026-12-05', time: '10:00' }, { id: 't2', title: 'Bitti', date: '2026-12-05', done: true }],
    courses: [{ id: 'c1', name: 'ELT Methods' }],
    tasks: [{ id: 'k1', courseId: 'c1', type: 'sinav', title: 'Vize', date: '2026-12-05', time: '09:00' }],
    carReminders: [{ id: 'a1', type: 'muayene', title: 'Muayene', date: '2026-12-20' }],
    recurring: [{ id: 'r1', name: 'Kira', amount: 1500000, cat: 'fatura', day: 5 }],
    events: [{ id: 'e1', title: 'Anne', date: '1965-12-05', kind: 'dogum' }],
  });
  const list = P.agenda(d, '2026-12-01', '2026-12-31');
  assert.deepStrictEqual(list.map(x => x.kind), ['ders', 'todo', 'gun', 'odeme', 'arac']);
  assert.strictEqual(list[0].sub, 'ELT Methods');
  const days = P.agendaDays(d, '2026-12-01', '2026-12-31');
  assert.strictEqual(days['2026-12-05'].length, 4);
});

t('hatırlatmalar: açık değilse yok, açıkken saatleriyle', () => {
  const raw = {
    todos: [{ id: 't1', title: 'Fatura öde', date: '2026-12-05', time: '10:00' }],
    carReminders: [{ id: 'a1', type: 'muayene', title: 'Muayene', date: '2026-12-08' }],
    recurring: [{ id: 'r1', name: 'Kira', amount: 1500000, cat: 'fatura', day: 6, lastMonth: '2026-11' }],
    habits: [{ id: 'h1', name: 'Kitap' }],
    settings: { notify: { on: false } },
  };
  const now = new Date(2026, 11, 4, 12, 0).getTime();
  assert.deepStrictEqual(P.reminders(fresh(raw), now, 7), []);
  raw.settings.notify = { on: true, habit: '21:00' };
  const list = P.reminders(fresh(raw), now, 7);
  const ids = list.map(x => x.id);
  assert.ok(ids.includes('todo-t1'));
  assert.ok(!ids.includes('arac7-a1'));         // 8 Aralık'tan bir hafta önce = 1 Aralık: geçti, kurulmaz
  assert.ok(ids.includes('arac0-a1'));
  assert.ok(ids.includes('odeme-r1-2026-12'));
  assert.ok(ids.includes('aliskanlik-2026-12-04'));
  const todo = list.find(x => x.id === 'todo-t1');
  assert.strictEqual(new Date(todo.at).getHours(), 10);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].at >= list[i - 1].at);
});

t('arama: Türkçe harflerden bağımsız, her bölümde', () => {
  const d = fresh({
    expenses: [{ id: 'x1', date: '2026-12-01', cat: 'disyemek', amount: 25000, note: 'Şükrü ile öğle yemeği' }],
    todos: [{ id: 't1', title: 'Sunumu gönder' }],
    notes: [{ id: 'n1', text: 'Fikirler\nYaskawa sunumu', createdAt: 1 }],
  });
  assert.strictEqual(P.search(d, 'sukru')[0].id, 'x1');
  assert.strictEqual(P.search(d, 'ÖĞLE')[0].id, 'x1');
  assert.deepStrictEqual(P.search(d, 'sunum').map(x => x.kind).sort(), ['not', 'yapilacak']);
  assert.strictEqual(P.search(d, '250').length, 1);
  assert.deepStrictEqual(P.search(d, '   '), []);
});

t('hızlı ekleme ayrıştırma', () => {
  assert.deepStrictEqual(P.parseQuick('250 market'), { amount: 25000, note: 'market', cat: 'evyemek' });
  assert.deepStrictEqual(P.parseQuick('Shell 1.250,50 tl'), { amount: 125050, note: 'Shell', cat: 'yakit' });
  assert.deepStrictEqual(P.parseQuick('kahve 85,5'), { amount: 8550, note: 'kahve', cat: 'disyemek' });
  assert.strictEqual(P.parseQuick('elektrik faturası 980').cat, 'fatura');
  assert.ok(Number.isNaN(P.parseQuick('market').amount));
  assert.strictEqual(P.parseQuick('400 bilinmeyen').cat, null);
});

t('iş masrafları özeti ve masraf formu', () => {
  const d = fresh({ expenses: [
    { id: 'x1', date: '2026-11-15', cat: 'yakit', amount: 150000, work: true, km: 86000, liters: 37.5 },
    { id: 'x2', date: '2026-11-20', cat: 'disyemek', amount: 45000, work: true, workPaid: true },
    { id: 'x3', date: '2026-11-21', cat: 'disyemek', amount: 30000 },
  ] });
  const s = P.workSummary(d, '2026-11-10', '2026-12-09');
  assert.strictEqual(s.count, 2);
  assert.strictEqual(s.total, 195000);
  assert.strictEqual(s.unpaid, 150000);
  const sheet = P.masrafSheets(s.list, 'Masraf formu')[0];
  const last = sheet.rows[sheet.rows.length - 1];
  assert.strictEqual(last[last.length - 1].v, 1950);
});

t('kurlar ve birimler', () => {
  const r = P.ratesFromTruncgil({ USD: { Buying: 50.98, Selling: 50.99 }, EUR: { Buying: '55,26', Selling: '55,27' }, GRA: { Buying: 6203.54, Selling: 6204.46 } });
  assert.deepStrictEqual([r.USD, r.EUR, r.XAU], [50.99, 55.27, 6204.46]);
  assert.strictEqual(P.ratesFromTruncgil({ USD: {} }), null);
  const f = P.ratesFromFallback({ rates: { TRY: 51, EUR: 0.9 } }, { xau: { price: 6200 } });
  assert.strictEqual(f.USD, 51);
  assert.ok(Math.abs(f.EUR - 56.6667) < 0.001);
  assert.strictEqual(P.fmtUnits(1250, 'XAU'), '12,5 g');
  assert.strictEqual(P.fmtUnits(150000, 'USD'), '$1.500');
  assert.strictEqual(P.unitValue(1250, 'XAU', { XAU: 6204.46 }), 7755575);
  assert.strictEqual(P.unitValue(1250, 'XAU', {}), null);
  assert.strictEqual(P.parseUnits('12,5 g'), 1250);
});

t('5.1: hızlı ekleme kullanıcının kalem adını tanır, gizli kaleme düşmez', () => {
  fresh({ cats: [{ id: 'k-kira', name: 'Kira', icon: 'ev' }], settings: { hiddenCats: ['sigara'] } });
  assert.strictEqual(P.parseQuick('kira 15000').cat, 'k-kira');
  assert.strictEqual(P.parseQuick('250 market').cat, 'evyemek');
  assert.strictEqual(P.parseQuick('sigara 100').cat, null);
  fresh();
});

t('5.1: asistan bölüm tahmini ve ChatGPT metni', () => {
  assert.deepStrictEqual(P.aiGuess('Bu ay en çok neye harcadım?'), ['kasa']);
  assert.deepStrictEqual(P.aiGuess('Akşam ne yesem'), ['kalori']);
  assert.deepStrictEqual(P.aiGuess('Vizeye nasıl çalışayım'), ['ders']);
  assert.deepStrictEqual(P.aiGuess('merhaba'), ['genel']);
  const raw = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'seed.json'), 'utf8'));
  const d = fresh(raw);
  const one = P.aiPrompt(d, '  Nasıl gidiyorum?  ', ['kasa'], '2026-12-06');
  assert.ok(one.includes('Sorum: Nasıl gidiyorum?'));
  assert.ok(one.includes('[Kasa]') && one.includes('Kalemlere göre harcama') && !one.includes('[Kalori]'));
  const all = P.aiPrompt(d, 'Genel değerlendirme', P.AI_SECTIONS.map(x => x.id), '2026-12-06');
  for (const tag of ['[Genel]', '[Kasa]', '[Kalori]', '[Ders]', '[Spor]', '[Ajanda]', '[Araç]', '[Alışkanlıklar]', '[Alışveriş]']) assert.ok(all.includes(tag), tag);
  const body = all.split('Verilerim:\n')[1];
  assert.ok(body.length <= P.AI_MAX + 20, body.length);
  assert.ok(encodeURIComponent(all).length < 7400);
  for (const q of P.AI_QUICK) assert.ok(P.aiPrompt(d, q.q, q.sections, '2026-12-06').length > q.q.length);
  const empty = P.aiPrompt(fresh(), 'Ne yapayım?', ['kasa', 'kalori', 'ders', 'spor', 'ajanda', 'arac', 'aliskanlik', 'alisveris'], '2026-12-06');
  assert.ok(empty.includes('Ders girilmemiş') && empty.includes('Liste boş'));
});

console.log(`Ek özellik testleri geçti (${passed})`);
