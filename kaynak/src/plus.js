/* Life Calculator - düzenli ödemeler, önemli günler, ajanda, hatırlatmalar, arama, hızlı ekleme,
   iş masrafları ve kurlar (ekrandan bağımsız) */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const C = node ? require('./core.js') : root.Core;
  const S = node ? require('./study.js') : root.Study;
  const L = node ? require('./life.js') : root.Life;
  const K = node ? require('./cal.js') : root.Cal;
  const PA = node ? require('./para.js') : root.Para;

  const arr = v => (Array.isArray(v) ? v : []);
  const num = v => (Number.isFinite(v) ? v : 0);
  const pad = n => String(n).padStart(2, '0');

  /* ---------- Ay yardımcıları ('YYYY-MM') ---------- */
  const ymOf = date => date.slice(0, 7);
  const isYm = s => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
  function addYm(m, n) {
    const [y, mo] = m.split('-').map(Number);
    const t = y * 12 + (mo - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
  }
  function daysInMonth(m) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); }
  /* Doğum günleri gibi eski tarihler için (1900–2200) */
  function isDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
    return d <= new Date(y, m, 0).getDate();
  }
  function atMs(date, hhmm) {
    const [y, m, d] = date.split('-').map(Number);
    const [h, mi] = (hhmm || '09:00').split(':').map(Number);
    return new Date(y, m - 1, d, h, mi, 0, 0).getTime();
  }

  const EVENT_KINDS = [
    { id: 'dogum', name: 'Doğum günü' },
    { id: 'yildonumu', name: 'Yıldönümü' },
    { id: 'diger', name: 'Diğer' },
  ];
  const KIND = Object.fromEntries(EVENT_KINDS.map(k => [k.id, k]));

  /* ---------- Veri: düzenli ödemeler, önemli günler, bildirim ayarları ---------- */
  function attach(raw, d) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const st = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const n = st.notify && typeof st.notify === 'object' ? st.notify : {};
    d.settings.notify = {
      on: n.on === true,
      todo: n.todo !== false, car: n.car !== false, study: n.study !== false,
      pay: n.pay !== false, days: n.days !== false,
      habit: L.isHHMM(n.habit) ? n.habit : null,
      water: n.water === true,
      debt: n.debt !== false,
    };

    const ids = new Set();
    for (const k of Object.keys(d)) for (const x of arr(d[k])) if (x && typeof x.id === 'string') ids.add(x.id);
    const take = id => {
      let v = typeof id === 'string' && id && id.length <= 64 && !ids.has(id) ? id : C.newId();
      while (ids.has(v)) v = C.newId();
      ids.add(v);
      return v;
    };

    d.recurring = [];
    for (const r of arr(src.recurring)) {
      if (!r || typeof r !== 'object' || !C.CAT[r.cat]) continue;
      const name = L.clean(r.name, 40);
      if (!name || !Number.isInteger(r.amount) || r.amount <= 0 || r.amount > 100000000000) continue;
      if (!Number.isInteger(r.day) || r.day < 1 || r.day > 31) continue;
      d.recurring.push({
        id: take(r.id), name, amount: r.amount, cat: r.cat, day: r.day, active: r.active !== false,
        lastMonth: isYm(r.lastMonth) ? r.lastMonth : null, createdAt: num(r.createdAt),
      });
    }

    d.events = [];
    for (const e of arr(src.events)) {
      if (!e || typeof e !== 'object' || !isDate(e.date)) continue;
      const title = L.clean(e.title, 60);
      if (!title) continue;
      d.events.push({
        id: take(e.id), title, date: e.date, kind: KIND[e.kind] ? e.kind : 'diger', yearly: e.yearly !== false,
        note: L.cleanMulti(e.note, 200), createdAt: num(e.createdAt),
      });
    }
    return d;
  }

  /* ---------- Düzenli ödemeler ---------- */
  const dueDate = (r, m) => `${m}-${pad(Math.min(r.day, daysInMonth(m)))}`;
  const recurringExpenseId = (r, m) => `rec-${r.id}-${m}`.slice(0, 64);

  /* Vakti gelmiş ödemeleri kasaya ekler. Kimlikler sabit olduğu için iki cihaz aynı ödemeyi iki kez eklemez. */
  function applyRecurring(d, today, nowMs) {
    const added = [];
    const cur = ymOf(today);
    const have = new Set(d.expenses.map(e => e.id));
    for (const r of d.recurring) {
      if (!r.active) continue;
      let m = r.lastMonth ? addYm(r.lastMonth, 1) : cur;
      if (m < addYm(cur, -12)) m = addYm(cur, -12);
      while (m <= cur) {
        const due = dueDate(r, m);
        if (due > today) break;
        const id = recurringExpenseId(r, m);
        if (!have.has(id)) {
          const e = { id, date: due, cat: r.cat, amount: r.amount, note: r.name, createdAt: nowMs || Date.now(), recurringId: r.id };
          d.expenses.push(e);
          have.add(id);
          added.push(e);
        }
        r.lastMonth = m;
        m = addYm(m, 1);
      }
    }
    return added;
  }
  /* Yeni eklenen ödeme: bu ayın günü geçtiyse bu ay ödenmiş sayılır (istenirse hemen eklenir) */
  function startRecurring(r, today, addNow) {
    const cur = ymOf(today);
    r.lastMonth = dueDate(r, cur) <= today && !addNow ? cur : addYm(cur, -1);
    return r;
  }
  function nextDue(r, today) {
    let m = r.lastMonth ? addYm(r.lastMonth, 1) : ymOf(today);
    if (m < ymOf(today)) m = ymOf(today);
    let due = dueDate(r, m);
    if (due < today) due = dueDate(r, addYm(m, 1));
    return due;
  }
  function upcomingPayments(d, today, days) {
    return d.recurring.filter(r => r.active)
      .map(r => { const date = nextDue(r, today); return { r, date, days: C.daysBetween(today, date) }; })
      .filter(x => x.days >= 0 && x.days <= days)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  function recurringMonthly(d) { return d.recurring.filter(r => r.active).reduce((s, r) => s + r.amount, 0); }

  /* ---------- Önemli günler ---------- */
  function fixLeap(date) {
    if (isDate(date)) return date;
    return date.slice(0, 8) + '28'; // 29 Şubat artık olmayan yılda 28'ine düşer
  }
  function occurrence(ev, from) {
    if (!ev.yearly) return ev.date >= from ? ev.date : null;
    const y = Number(from.slice(0, 4));
    const md = ev.date.slice(5);
    let cand = fixLeap(`${y}-${md}`);
    if (cand < from) cand = fixLeap(`${y + 1}-${md}`);
    if (cand < ev.date) cand = ev.date;
    return cand;
  }
  function yearsAt(ev, date) { return ev.yearly ? Number(date.slice(0, 4)) - Number(ev.date.slice(0, 4)) : 0; }
  function eventLabel(ev, date) {
    const n = yearsAt(ev, date);
    if (ev.kind === 'dogum') return n > 0 ? `${n}. yaş günü` : 'Doğum günü';
    if (ev.kind === 'yildonumu') return n > 0 ? `${n}. yıldönümü` : 'Yıldönümü';
    return 'Önemli gün';
  }
  function upcomingEvents(d, today, days) {
    const out = [];
    for (const ev of d.events) {
      const date = occurrence(ev, today);
      if (!date) continue;
      const n = C.daysBetween(today, date);
      if (n >= 0 && n <= days) out.push({ ev, date, days: n, label: eventLabel(ev, date) });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* ---------- Ajanda: her şey tek takvimde ---------- */
  const AGENDA_KINDS = {
    todo: { name: 'Yapılacak', tab: 'yapilacak', order: 3 },
    ders: { name: 'Ders', tab: 'ders', order: 2 },
    arac: { name: 'Araç', tab: 'arac', order: 4 },
    spor: { name: 'Spor', tab: 'spor', order: 6 },
    odeme: { name: 'Ödeme', tab: 'kasa', order: 5 },
    borc: { name: 'Borç/alacak', tab: 'kasa', order: 5 },
    gun: { name: 'Önemli gün', tab: 'ajanda', order: 1 },
  };
  function agenda(d, from, to) {
    const out = [];
    const inR = x => !!x && x >= from && x <= to;
    const courseName = id => { const c = d.courses.find(x => x.id === id); return c ? c.name : ''; };
    for (const t of d.todos) if (!t.done && inR(t.date)) out.push({ date: t.date, time: t.time || null, kind: 'todo', title: t.title, sub: '', id: t.id });
    for (const t of d.tasks) {
      if (!t.done && inR(t.date)) out.push({ date: t.date, time: t.time || null, kind: 'ders', title: `${S.TASK[t.type].name}: ${t.title}`, sub: courseName(t.courseId), id: t.id, courseId: t.courseId });
    }
    for (const r of d.carReminders) if (inR(r.date)) out.push({ date: r.date, time: null, kind: 'arac', title: r.title, sub: '', id: r.id });
    for (const w of d.workouts) if (inR(w.date)) out.push({ date: w.date, time: null, kind: 'spor', title: w.title || 'Antrenman', sub: w.minutes ? `${w.minutes} dk` : '', id: w.id });
    for (const r of d.recurring) {
      if (!r.active) continue;
      for (let m = ymOf(from); m <= ymOf(to); m = addYm(m, 1)) {
        const due = dueDate(r, m);
        if (inR(due)) out.push({ date: due, time: null, kind: 'odeme', title: r.name, sub: C.fmtMoney(r.amount), id: r.id });
      }
    }
    if (PA && Array.isArray(d.debts)) {
      for (const x of PA.debtAgenda(d, from, to, C.todayStr())) {
        out.push({ date: x.date, time: null, kind: 'borc', title: `${x.debt.who} · ${PA.fmtAmount(x.amount, x.debt.unit)}`, sub: `${x.debt.kind === 'alacak' ? 'Alacak' : 'Borç ödemesi'}${x.of > 1 ? ` · ${x.index}/${x.of}. taksit` : ''}`, id: x.debt.id });
      }
    }
    for (const ev of d.events) {
      if (!ev.yearly) { if (inR(ev.date)) out.push({ date: ev.date, time: null, kind: 'gun', title: ev.title, sub: eventLabel(ev, ev.date), id: ev.id }); continue; }
      for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
        const date = fixLeap(`${y}-${ev.date.slice(5)}`);
        if (date >= ev.date && inR(date)) out.push({ date, time: null, kind: 'gun', title: ev.title, sub: eventLabel(ev, date), id: ev.id });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99') || AGENDA_KINDS[a.kind].order - AGENDA_KINDS[b.kind].order);
  }
  function agendaDays(d, from, to) {
    const map = {};
    for (const x of agenda(d, from, to)) (map[x.date] = map[x.date] || []).push(x.kind);
    return map;
  }

  /* ---------- Hatırlatmalar (Android ve bilgisayarda bildirim olur) ---------- */
  function reminders(d, nowMs, horizonDays) {
    const n = d.settings.notify;
    if (!n || !n.on) return [];
    const days = horizonDays || 7;
    const today = C.todayStr(new Date(nowMs));
    const limit = nowMs + days * 86400000;
    const out = [];
    const push = (id, at, title, body, tab) => { if (at > nowMs + 30000 && at <= limit) out.push({ id, at, title, body, tab }); };
    if (n.todo) for (const t of d.todos) if (!t.done && t.date) push(`todo-${t.id}`, atMs(t.date, t.time || '09:00'), 'Yapılacak', t.title, 'yapilacak');
    if (n.study) {
      for (const t of d.tasks) {
        if (t.done || !t.date) continue;
        const name = `${S.TASK[t.type].name}: ${t.title}`;
        push(`ders1-${t.id}`, atMs(C.addDays(t.date, -1), '20:00'), 'Yarın', name, 'ders');
        push(`ders0-${t.id}`, t.time ? atMs(t.date, t.time) - 7200000 : atMs(t.date, '08:30'), t.time ? `Bugün ${t.time}` : 'Bugün', name, 'ders');
      }
    }
    if (n.car) {
      for (const r of d.carReminders) {
        push(`arac7-${r.id}`, atMs(C.addDays(r.date, -7), '10:00'), 'Araç · 1 hafta kaldı', r.title, 'arac');
        push(`arac0-${r.id}`, atMs(r.date, '09:00'), 'Araç · bugün', r.title, 'arac');
      }
    }
    if (n.pay) {
      for (const r of d.recurring) {
        if (!r.active) continue;
        for (const m of [ymOf(today), addYm(ymOf(today), 1)]) {
          const due = dueDate(r, m);
          push(`odeme-${r.id}-${m}`, atMs(C.addDays(due, -1), '10:00'), 'Yarın ödeme', `${r.name} · ${C.fmtMoney(r.amount)}`, 'kasa');
        }
      }
    }
    if (n.days) {
      for (const ev of d.events) {
        const date = occurrence(ev, today);
        if (!date) continue;
        push(`gun0-${ev.id}-${date}`, atMs(date, '09:00'), `Bugün · ${eventLabel(ev, date)}`, ev.title, 'ajanda');
        if (ev.kind !== 'diger') push(`gun1-${ev.id}-${date}`, atMs(C.addDays(date, -1), '20:00'), `Yarın · ${eventLabel(ev, date)}`, ev.title, 'ajanda');
      }
    }
    if (n.habit && d.habits.length) {
      const doneToday = d.habits.every(h => L.habitDone(d, h.id, today));
      for (let i = doneToday ? 1 : 0; i <= days; i++) {
        const day = C.addDays(today, i);
        push(`aliskanlik-${day}`, atMs(day, n.habit), 'Alışkanlıklar', 'Bugünkü alışkanlıklarını işaretlemeyi unutma', 'aliskanlik');
      }
    }
    if (n.water) {
      const goalMet = L.waterOn(d, today) >= d.settings.water.goalMl;
      for (let i = goalMet ? 1 : 0; i <= days; i++) {
        const day = C.addDays(today, i);
        for (const h of ['11:00', '14:00', '17:00']) push(`su-${day}-${h}`, atMs(day, h), 'Su', 'Bir bardak su içme zamanı', 'kalori');
      }
    }
    if (PA) out.push(...PA.debtReminders(d, nowMs, days, atMs));
    return out.sort((a, b) => a.at - b.at).slice(0, 64);
  }

  /* ---------- Arama ---------- */
  const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  function fold(s) {
    return String(s == null ? '' : s).toLocaleLowerCase('tr-TR').replace(/[çğıöşüâîû]/g, ch => FOLD[ch])
      .normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function search(d, q, limit) {
    const terms = fold(q).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const hit = (...fields) => { const hay = fold(fields.join(' ')); return terms.every(t => hay.includes(t)); };
    const plain = k => String(k / 100).replace('.', ',');
    const out = [];
    const add = (kind, id, title, sub, date, tab, extra) => out.push(Object.assign({ kind, id, title, sub, date: date || '', tab }, extra || {}));
    for (const e of d.expenses) {
      const cat = C.CAT[e.cat].name;
      if (hit(e.note, cat, C.fmtMoney(e.amount), plain(e.amount), e.work ? 'iş masrafı' : '')) add('harcama', e.id, e.note || cat, `${cat} · ${C.fmtMoney(e.amount)}`, e.date, 'kasa');
    }
    for (const i of d.incomes) {
      const type = C.TYPE[i.type].name;
      if (hit(i.note, type, C.fmtMoney(i.amount), plain(i.amount))) add('gelir', i.id, i.note || type, `${type} · ${C.fmtMoney(i.amount)}`, i.date, 'kasa');
    }
    for (const t of d.todos) if (hit(t.title, t.note)) add('yapilacak', t.id, t.title, t.done ? 'Yapıldı' : (t.date ? 'Yapılacak' : 'Tarihsiz'), t.date, 'yapilacak');
    for (const x of d.notes) if (hit(x.text)) add('not', x.id, L.noteTitle(x.text) || 'Not', L.notePreview(x.text), C.todayStr(new Date(x.updatedAt || x.createdAt || Date.now())), 'yapilacak');
    for (const s of d.shop) if (hit(s.name)) add('alisveris', s.id, s.name, s.done ? 'Alındı' : 'Alınacak', '', 'alisveris');
    for (const w of d.workouts) if (hit(w.title, w.note, w.items.map(x => x.name).join(' '))) add('spor', w.id, w.title || 'Antrenman', w.items.map(x => x.name).slice(0, 3).join(', '), w.date, 'spor');
    for (const c of d.courses) if (hit(c.name, c.teacher)) add('ders', c.id, c.name, c.teacher || 'Ders', '', 'ders');
    for (const t of d.tasks) if (hit(t.title, t.note)) add('odev', t.id, t.title, S.TASK[t.type].name, t.date, 'ders', { courseId: t.courseId });
    for (const r of d.carReminders) if (hit(r.title, r.note)) add('arac', r.id, r.title, 'Araç hatırlatması', r.date, 'arac');
    for (const h of d.habits) if (hit(h.name)) add('aliskanlik', h.id, h.name, 'Alışkanlık', '', 'aliskanlik');
    for (const r of d.recurring) if (hit(r.name, C.CAT[r.cat].name)) add('odeme', r.id, r.name, `Her ayın ${r.day}'i · ${C.fmtMoney(r.amount)}`, '', 'kasa');
    for (const ev of d.events) if (hit(ev.title, ev.note, KIND[ev.kind].name)) add('gun', ev.id, ev.title, KIND[ev.kind].name, ev.date, 'ajanda');
    for (const g of d.goals) if (hit(g.name, 'birikim')) add('birikim', g.id, g.name, 'Birikim hedefi', '', 'kasa');
    for (const f of d.foods) if (hit(f.desc)) add('yemek', f.id, f.desc, `${f.kcal} kcal`, f.date, 'kalori');
    for (const x of d.debts || []) {
      const kind = x.kind === 'alacak' ? 'alacak' : 'borç';
      if (hit(x.who, x.note, kind, 'borç alacak', PA ? PA.fmtAmount(x.amount, x.unit) : '', plain(x.amount))) add('borc', x.id, x.who, `${x.kind === 'alacak' ? 'Alacak' : 'Borç'} · ${PA ? PA.fmtAmount(x.amount, x.unit) : ''}`, x.date, 'kasa');
    }
    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out.slice(0, limit || 60);
  }

  /* ---------- Hızlı ekleme: "250 market" ---------- */
  const QUICK_WORDS = [
    ['yakit', ['benzin', 'yakit', 'mazot', 'dizel', 'motorin', 'lpg', 'shell', 'opet', 'petrol ofisi', 'akaryakit', 'total', 'aytemiz']],
    ['evyemek', ['market', 'migros', 'bim', 'a101', 'sok', 'carrefour', 'manav', 'kasap', 'firin', 'ekmek', 'pazar', 'sut', 'bakkal', 'getir buyuk']],
    ['disyemek', ['yemek', 'restoran', 'lokanta', 'kafe', 'cafe', 'kahve', 'starbucks', 'burger', 'pizza', 'doner', 'kebap', 'cay', 'yemeksepeti', 'tost', 'simit', 'ogle']],
    ['sigara', ['sigara', 'tutun', 'marlboro', 'parliament', 'camel', 'winston']],
    ['fatura', ['fatura', 'elektrik', 'dogalgaz', 'internet', 'telefon', 'turkcell', 'vodafone', 'turk telekom', 'kira', 'aidat', 'netflix', 'spotify', 'youtube', 'abonelik', 'su faturasi']],
    ['keyfi', ['sinema', 'oyun', 'konser', 'hediye', 'kitap', 'kiyafet', 'ayakkabi', 'tatil', 'mac bileti']],
  ];
  function guessCat(note) {
    const f = ` ${fold(note)} `;
    const open = id => C.CAT[id] && !C.CAT[id].deleted;
    // önce kullanıcının eklediği kalemlerin adları ("250 kira" → Kira)
    for (const c of C.ACTIVE_CATS) if (!c.base && fold(c.name).length >= 2 && f.includes(` ${fold(c.name)}`)) return c.id;
    for (const [cat, words] of QUICK_WORDS) if (open(cat) && words.some(w => f.includes(` ${w}`))) return cat;
    return null;
  }
  function parseQuick(text) {
    const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const m = s.match(/(?:₺\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:tl|₺|lira))?/i);
    if (!m) return { amount: NaN, note: s, cat: guessCat(s) };
    const amount = C.parseAmount(m[1]);
    const note = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim().slice(0, 120);
    return { amount, note, cat: guessCat(note) };
  }

  /* ---------- Asistan: ChatGPT'ye verilerin özetiyle soru ----------
     Uygulama soruyu ve seçilen bölümlerin kısa özetini hazırlar, ChatGPT soru yazılmış olarak açılır. */
  const AI_SECTIONS = [
    { id: 'genel', name: 'Genel durum' },
    { id: 'kasa', name: 'Kasa' },
    { id: 'kalori', name: 'Kalori' },
    { id: 'ders', name: 'Ders' },
    { id: 'spor', name: 'Spor' },
    { id: 'ajanda', name: 'Ajanda' },
    { id: 'arac', name: 'Araç' },
    { id: 'aliskanlik', name: 'Alışkanlıklar' },
    { id: 'alisveris', name: 'Alışveriş' },
  ];
  const AI_WORDS = {
    kasa: ['harca', 'para', 'kasa', 'butce', 'tasarruf', 'birikim', 'biriktir', 'maas', 'gelir', 'gider', 'fatura', 'kira', 'borc', 'lira', 'tl ', 'altin', 'dolar', 'euro', 'odeme', 'masraf', 'limit', 'kredi'],
    kalori: ['kalori', 'kcal', 'yemek', 'yedim', 'yiye', 'yesem', 'diyet', 'kilo', 'beslen', 'protein', 'ogun', 'aksam', 'kahvalti', 'ogle', 'zayifla', 'su ic'],
    ders: ['ders', 'sinav', 'odev', 'vize', 'final', 'calis', 'ortalama', 'quiz', 'sunum', 'proje', 'universite', 'okul', 'konu'],
    spor: ['spor', 'antrenman', 'egzersiz', 'fitness', 'kosu', 'yuruyus', 'salon', 'kas ', 'idman'],
    ajanda: ['plan', 'hafta', 'yarin', 'bugun', 'ajanda', 'takvim', 'randevu', 'gunum', 'yapilacak', 'dogum gunu', 'yildonumu'],
    arac: ['arac', 'araba', 'yakit', 'benzin', 'mazot', 'bakim', 'sigorta', 'muayene', 'lastik', 'km '],
    aliskanlik: ['aliskanlik', 'rutin', 'seri', 'motivasyon', 'disiplin'],
    alisveris: ['alisveris', 'market', 'liste', 'alinacak'],
  };
  /* Sorudaki kelimelere bakarak hangi bölümlerin ekleneceğini tahmin eder */
  function aiGuess(q) {
    const f = ` ${fold(q)} `;
    const out = AI_SECTIONS.filter(x => AI_WORDS[x.id] && AI_WORDS[x.id].some(w => f.includes(` ${w}`))).map(x => x.id);
    return out.length ? out : ['genel'];
  }
  const AI_QUICK = [
    { id: 'harcama', title: 'Harcamalarımı yorumla', sub: 'Nereye gidiyor, nerede kısarım', sections: ['kasa'],
      q: 'Bu dönemki harcamalarımı yorumla: para en çok nereye gidiyor, önceki dönemlere göre durumum nasıl? Nerede kısabileceğime dair 3-5 somut öneri ver.' },
    { id: 'birikim', title: 'Birikim planı yap', sub: 'Gelir, gider ve hedeflerime göre', sections: ['kasa'],
      q: 'Gelirime, harcamalarıma, düzenli ödemelerime ve hedeflerime göre bana gerçekçi bir aylık birikim planı çıkar.' },
    { id: 'aksam', title: 'Akşam ne yesem?', sub: 'Bugün kalan kalorime göre', sections: ['kalori'],
      q: 'Bugün kalan kaloriye göre akşam yemeği için 3 öneri ver; her birinin yaklaşık kalorisini ve proteinini yaz. Türk mutfağından, kolay yapılan şeyler olsun.' },
    { id: 'beslenme', title: 'Haftalık beslenme planı', sub: 'Hedefime uygun', sections: ['kalori'],
      q: 'Profilime ve günlük kalori hedefime uygun, Türk mutfağından kolay bir 7 günlük beslenme planı hazırla. Her gün için toplam kaloriyi de yaz.' },
    { id: 'calisma', title: 'Ders çalışma planı', sub: 'Yaklaşan sınav ve ödevlere göre', sections: ['ders', 'ajanda'],
      q: 'Yaklaşan sınav, ödev ve sunumlarıma göre önümüzdeki 7 gün için gün gün bir çalışma planı yap. Önce en acil olanları koy.' },
    { id: 'hafta', title: 'Haftamı planla', sub: 'Yapılacaklar, ödemeler, önemli günler', sections: ['ajanda'],
      q: 'Önümüzdeki 7 günüm için öncelik sırasına göre kısa bir plan yap; ödemeleri, randevuları ve önemli günleri unutma.' },
    { id: 'spor', title: 'Antrenmanımı değerlendir', sub: 'Son antrenmanlar ve programlar', sections: ['spor', 'kalori'],
      q: 'Son antrenmanlarıma ve programlarıma bakıp nasıl gittiğimi değerlendir; gelişmem için somut öneriler ver.' },
    { id: 'arac', title: 'Aracım için ne yapmalıyım?', sub: 'Yakıt, bakım, sigorta', sections: ['arac'],
      q: 'Yakıt tüketimime ve yaklaşan bakım, sigorta, muayene tarihlerime göre ne yapmalıyım? Yakıt masrafını azaltmak için öneriler ver.' },
    { id: 'aliskanlik', title: 'Alışkanlıklarımı değerlendir', sub: 'Seriler ve son 30 gün', sections: ['aliskanlik'],
      q: 'Alışkanlık kayıtlarıma bakıp kısa bir değerlendirme yap ve devam etmem için motive edici, uygulanabilir öneriler ver.' },
  ];
  const AI_MAX = 3000;   // ChatGPT bağlantısı fazla uzamasın diye özetin üst sınırı (karakter)
  const join = list => list.filter(Boolean).join('\n');
  const cut = (list, n) => (list.length > n ? list.slice(0, n).concat(`… ve ${list.length - n} tane daha`) : list);
  const money = v => C.fmtMoney(v);

  function aiKasa(d, today) {
    const res = C.compute(d, today);
    const per = res.current;
    if (!per) return '';
    const al = C.dailyAllowance(per, today);
    const cats = C.EXPENSE_CATS.filter(c => per.byCat[c.id] > 0).sort((a, b) => per.byCat[b.id] - per.byCat[a.id])
      .map(c => `${c.name} ${money(per.byCat[c.id])}${d.settings.limits[c.id] ? ` (limit ${money(d.settings.limits[c.id])})` : ''}`);
    const top = per.expenses.slice().sort((a, b) => b.amount - a.amount).slice(0, 5)
      .map(e => `${C.fmtDots(e.date)} ${C.CAT[e.cat] ? C.CAT[e.cat].name : ''} ${money(e.amount)}${e.note ? ` (${e.note})` : ''}`);
    const prev = res.list.filter(p => p.isPast && (p.spent || p.income)).slice(-3)
      .map(p => `${C.periodLabel(p.start)}: harcama ${money(p.spent)}, gelir ${money(p.income)}`);
    const rec = arr(d.recurring).filter(r => r.active).map(r => `${r.name} ${money(r.amount)} (her ayın ${r.day}'i)`);
    const goals = arr(d.goals).filter(g => !g.archived).map(g => {
      const gi = C.goalInfo(d, g, today);
      const u = gi.unit && gi.unit !== 'TRY';
      return `${g.name}: ${u ? fmtUnits(gi.saved, gi.unit) : money(gi.saved)} / ${u ? fmtUnits(g.target, gi.unit) : money(g.target)}${g.targetDate ? ` (hedef tarih ${C.fmtDots(g.targetDate)})` : ''}`;
    });
    const unpaid = workSummary(d, null, null).allUnpaid;
    const debts = arr(d.debts).filter(x => PA && !PA.isClosed(x)).map(x => {
      const nd = PA.nextDue(x, today);
      return `${x.kind === 'alacak' ? 'alacak' : 'borç'} ${x.who} ${PA.fmtAmount(PA.leftOf(x), x.unit)}${nd ? ` (vade ${C.fmtDots(nd.date)}${nd.of > 1 ? `, ${nd.index}/${nd.of}. taksit` : ''})` : ''}`;
    });
    return join([
      `[Kasa] Dönem ${C.fmtDots(per.start)}-${C.fmtDots(per.end)}, bitmesine ${al.daysLeft} gün var.`,
      `Önceki dönemden devreden ${money(per.carryIn)}, gelen ${money(per.income)}, harcanan ${money(per.spent)}, birikime ayrılan ${money(per.saved)}, kasada kalan ${money(per.balance)}, günlük harcama hakkı ${money(al.perDay)}.`,
      cats.length && `Kalemlere göre harcama: ${cats.join('; ')}.`,
      top.length && `En büyük harcamalar: ${top.join('; ')}.`,
      prev.length && `Önceki dönemler: ${prev.join('; ')}.`,
      rec.length && `Düzenli ödemeler: ${cut(rec, 8).join('; ')}.`,
      goals.length && `Birikim hedefleri: ${goals.join('; ')}.`,
      unpaid > 0 && `Şirketten henüz alınmamış iş masrafı: ${money(unpaid)}.`,
      debts.length && `Açık borç ve alacaklar: ${cut(debts, 10).join('; ')}.`,
    ]);
  }
  function aiKalori(d, today) {
    const prof = d.settings.profile || {};
    const w = K.latestWeight(d);
    const t = K.missingProfile(prof).length ? null : K.target(prof, w && w.kg, today);
    const items = K.foodsOn(d, today);
    const sum = K.sumItems(items);
    const burned = num(K.burnedOn(d, today));
    const wk = K.rangeSummary(d, C.addDays(today, -7), C.addDays(today, -1), today);
    const series = K.weightSeries(d).slice(-5).map(x => `${C.fmtDots(x.date)} ${K.fmtKg(x.kg)}`);
    const act = K.ACTIVITY.find(a => a.id === prof.activity);
    const goal = K.GOALS.find(g => g.id === prof.goal);
    const water = num(L.waterOn(d, today));
    const wGoal = d.settings.water && d.settings.water.goalMl;
    const profile = [prof.birthYear && `${Number(today.slice(0, 4)) - prof.birthYear} yaş`, prof.gender, prof.heightCm && `${prof.heightCm} cm`,
      w && K.fmtKg(w.kg), act && `aktivite: ${act.name}`, goal && `amaç: ${goal.name}`].filter(Boolean);
    return join([
      `[Kalori] ${profile.length ? `Profil: ${profile.join(', ')}.` : 'Profil girilmemiş.'}`,
      t ? `Günlük kalori hedefi ${K.fmtKcal(t.target)} (koruma ${K.fmtKcal(t.tdee)}). Bugün alınan ${K.fmtKcal(sum.kcal)}${sum.hasMacro ? ` (protein ${sum.protein} g, karbonhidrat ${sum.carb} g, yağ ${sum.fat} g)` : ''}${burned ? `, sporla yakılan ${K.fmtKcal(burned)}` : ''}, kalan ${K.fmtKcal(Math.max(0, t.target - sum.kcal + burned))}.`
        : `Bugün alınan ${K.fmtKcal(sum.kcal)}.`,
      items.length ? `Bugün yediklerim: ${cut(items.map(f => `${f.meal && K.MEAL[f.meal] ? `${K.MEAL[f.meal].name}: ` : ''}${f.desc} ${f.kcal} kcal`), 10).join('; ')}.` : 'Bugün henüz yemek girmedim.',
      wk.logged ? `Son 7 gün: ${wk.logged} gün kayıt, günlük ortalama ${K.fmtKcal(wk.avg)}.` : '',
      series.length && `Kilo kayıtları: ${series.join(', ')}.`,
      wGoal && `Su: bugün ${L.fmtLiters(water)} / hedef ${L.fmtLiters(wGoal)}.`,
    ]);
  }
  function aiDers(d, today) {
    const courseName = id => { const c = arr(d.courses).find(x => x.id === id); return c ? c.name : ''; };
    const up = S.upcoming(d, today, {}).filter(t => t.daysLeft >= -7 && t.daysLeft <= 30)
      .map(t => `${S.TASK[t.type] ? S.TASK[t.type].name : ''}: ${t.title}${t.courseId ? ` (${courseName(t.courseId)})` : ''} ${C.fmtDots(t.date)}${t.time ? ` ${t.time}` : ''}, ${t.daysLeft < 0 ? `${-t.daysLeft} gün geçti` : t.daysLeft === 0 ? 'bugün' : `${t.daysLeft} gün kaldı`}`);
    const courses = arr(d.courses).map(c => {
      const a = S.weightedAverage(c);
      const scores = (a.parts || []).filter(x => x.score !== null).map(x => `${x.name} ${x.score}`);
      return `${c.name}${scores.length ? ` (${scores.join(', ')})` : ''}`;
    });
    const st = S.stats(d, today);
    return join([
      `[Ders] ${courses.length ? `Dersler: ${cut(courses, 8).join('; ')}.` : 'Ders girilmemiş.'}`,
      up.length ? `Yaklaşan ve geciken işler: ${cut(up, 10).join('; ')}.` : 'Yaklaşan sınav ya da ödev yok.',
      `Bu hafta ${S.fmtDur(st.weekMin)} çalıştım, haftalık hedef ${S.fmtDur(st.goal)}.`,
    ]);
  }
  function aiSpor(d, today) {
    const r = L.sportRange(d, C.addDays(today, -27), today, today);
    const last = arr(d.workouts).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5)
      .map(w => `${C.fmtDots(w.date)} ${w.title || ''}`.trim());
    const progs = arr(d.programs).map(p => `${p.name}: ${arr(p.exercises).map(e => `${e.name} ${e.sets}x${e.reps}${e.weight ? ` ${e.weight} kg` : ''}`).join(', ')}`);
    return join([
      `[Spor] Son 4 hafta: ${r.dayCount} gün spor, ${r.sessions} antrenman${r.minutes ? `, toplam ${r.minutes} dk` : ''}.`,
      last.length && `Son antrenmanlar: ${last.join('; ')}.`,
      progs.length && `Programlarım: ${cut(progs, 4).join(' | ')}.`,
    ]);
  }
  function aiAjanda(d, today) {
    const items = agenda(d, today, C.addDays(today, 13))
      .map(a => `${C.fmtDots(a.date)}${a.time ? ` ${a.time}` : ''} ${a.title}${a.sub ? ` (${a.sub})` : ''}`);
    const late = L.sortedTodos(d, today, false).filter(t => t.date && t.daysLeft < 0).map(t => `${t.title} (${C.fmtDots(t.date)})`);
    const open = L.sortedTodos(d, today, false).filter(t => !t.date).map(t => t.title);
    return join([
      `[Ajanda] Bugün ${C.fmtDots(today)}.`,
      items.length ? `Önümüzdeki 14 gün: ${cut(items, 18).join('; ')}.` : 'Önümüzdeki 14 günde kayıt yok.',
      late.length && `Geciken yapılacaklar: ${cut(late, 6).join('; ')}.`,
      open.length && `Tarihsiz yapılacaklar: ${cut(open, 8).join(', ')}.`,
    ]);
  }
  function aiArac(d, today) {
    const f = L.fuelStats(d);
    const rem = L.reminders(d, today).map(r => `${r.title} ${C.fmtDots(r.date)} (${r.daysLeft < 0 ? `${-r.daysLeft} gün geçti` : `${r.daysLeft} gün kaldı`})`);
    return join([
      `[Araç] ${f.count ? `${f.count} yakıt kaydı; ortalama tüketim ${f.avgL100 ? `${String(f.avgL100).replace('.', ',')} L/100 km` : 'hesaplanamadı'}${f.costPerKm ? `, km başına yakıt ${money(Math.round(f.costPerKm))}` : ''}${f.lastKm ? `, son km ${f.lastKm}` : ''}.` : 'Yakıt kaydı yok.'}`,
      rem.length ? `Yaklaşan bakım ve belgeler: ${cut(rem, 6).join('; ')}.` : 'Kayıtlı bakım ya da sigorta tarihi yok.',
    ]);
  }
  function aiAliskanlik(d, today) {
    const from = C.addDays(today, -29);
    const hs = arr(d.habits).map(h => {
      const n = arr(d.habitLog).filter(x => x.habitId === h.id && x.date >= from && x.date <= today).length;
      return `${h.name}: son 30 günde ${n} gün, şu anki seri ${L.habitStreak(d, h.id, today)}, en iyi seri ${L.habitBest(d, h.id)}`;
    });
    return hs.length ? `[Alışkanlıklar] ${hs.join('; ')}.` : '[Alışkanlıklar] Kayıtlı alışkanlık yok.';
  }
  function aiAlisveris(d) {
    const open = arr(d.shop).filter(i => !i.done).map(i => i.name);
    return open.length ? `[Alışveriş] Listede: ${cut(open, 25).join(', ')}.` : '[Alışveriş] Liste boş.';
  }
  function aiGenel(d, today) {
    const res = C.compute(d, today);
    const per = res.current;
    const al = per ? C.dailyAllowance(per, today) : null;
    const prof = d.settings.profile || {};
    const w = K.latestWeight(d);
    const t = K.missingProfile(prof).length ? null : K.target(prof, w && w.kg, today);
    const kcal = K.sumItems(K.foodsOn(d, today)).kcal;
    const items = agenda(d, today, C.addDays(today, 6)).map(a => `${C.fmtDots(a.date)}${a.time ? ` ${a.time}` : ''} ${a.title}`);
    return join([
      `[Genel] Bugün ${C.fmtDots(today)}.`,
      per && `Kasa: dönem sonuna ${al.daysLeft} gün, kasada kalan ${money(per.balance)}, günlük harcama hakkı ${money(al.perDay)}.`,
      t ? `Kalori: hedef ${K.fmtKcal(t.target)}, bugün alınan ${K.fmtKcal(kcal)}.` : (kcal ? `Kalori: bugün alınan ${K.fmtKcal(kcal)}.` : ''),
      items.length && `Bu hafta: ${cut(items, 10).join('; ')}.`,
    ]);
  }
  const AI_BUILD = { genel: aiGenel, kasa: aiKasa, kalori: aiKalori, ders: aiDers, spor: aiSpor, ajanda: aiAjanda, arac: aiArac, aliskanlik: aiAliskanlik, alisveris: aiAlisveris };

  /* Seçilen bölümlerin özeti (sohbetin bağlamı da bu). Çok uzarsa bölümlere pay vererek kısaltır. */
  function aiContext(d, sections, today, max) {
    const limit = max || AI_MAX;
    const ids = AI_SECTIONS.map(x => x.id).filter(id => arr(sections).includes(id));
    const parts = ids.map(id => { try { return AI_BUILD[id](d, today); } catch (e) { return ''; } }).filter(Boolean);
    let body = parts.join('\n\n');
    if (body.length > limit) {
      // Sığmazsa her bölüme pay ver: kısa bölümler tam kalır, uzunlar ilk satırlarından kısaltılır
      const fit = (t, n) => {
        if (t.length <= n) return t;
        const ls = t.split('\n');
        let out = ls[0].length > n ? `${ls[0].slice(0, Math.max(40, n - 1))}…` : ls[0];
        for (const l of ls.slice(1)) { if (out.length + l.length + 3 > n) { out += '\n…'; break; } out += `\n${l}`; }
        return out;
      };
      const order = parts.map((t, i) => ({ t, i })).sort((a, b) => a.t.length - b.t.length);
      const outs = [];
      let left = limit;
      let n = parts.length;
      for (const x of order) { const v = fit(x.t, Math.floor(left / n)); outs[x.i] = v; left -= v.length + 2; n--; }
      body = outs.join('\n\n');
    }
    return body;
  }
  /* Soru + seçilen bölümlerin özeti (ChatGPT'ye bağlantıyla gönderilen metin) */
  function aiPrompt(d, question, sections, today) {
    const q = String(question || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    const head = 'Life Calculator adlı kişisel uygulamamdaki verilerimin özetine göre bana yardım et. '
      + 'Türkçe, kısa ve uygulanabilir cevap ver; gerekirse madde kullan. Hesap yaparken aşağıdaki rakamları kullan, tutarlar Türk lirası.';
    const body = aiContext(d, sections, today);
    return `${head}\n\nSorum: ${q || 'Verilerime bakıp bana yardımcı ol.'}${body ? `\n\nVerilerim:\n${body}` : ''}`;
  }
  /* Uygulama içi sohbet için sistem talimatı: rol, üslup ve (isteğe bağlı) verilerin güncel özeti */
  function aiSystem(d, today, withData, tools) {
    const rec = tools
      ? 'Kullanıcı bir harcama, gelir, borç/alacak ya da yapılacak iş kaydetmek isterse (ör. "Ahmet\'e 500 TL borç verdim", "markete 250 verdim") kayit_oner aracını çağır; '
        + 'kayıt kullanıcı onaylayınca eklenir, sen de kısaca ne hazırladığını söyle. Kaydetmek istemediği sorularda aracı kullanma. '
      : 'Uygulamaya kayıt ekleyemezsin; kullanıcı bir şey kaydetmek isterse ilgili sekmeden nasıl ekleyeceğini kısaca söyle. ';
    const rules = 'Sen Life Calculator adlı kişisel düzen uygulamasının içindeki asistansın. Kullanıcıyla Türkçe, samimi ve kısa konuş; '
      + `gereksiz uzatma, gerekirse madde kullan. Para tutarları Türk lirasıdır. ${rec}`
      + `Bugünün tarihi ${C.fmtDots(today)}. Sağlık ve para konularında genel bilgi ver, kesin tıbbi ya da yatırım tavsiyesi verme.`;
    if (!withData) return rules;
    const body = aiContext(d, AI_SECTIONS.map(x => x.id), today, 4200);
    return `${rules}\n\nKullanıcının uygulamadaki güncel verilerinin özeti (bugün ${C.fmtDots(today)}). Soruları cevaplarken bu rakamları kullan, uydurma:\n${body}`;
  }

  /* ---------- İş masrafları ---------- */
  function workList(d, from, to, onlyUnpaid) {
    return d.expenses.filter(e => e.work && (!from || e.date >= from) && (!to || e.date <= to) && (!onlyUnpaid || !e.workPaid))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  }
  function workSummary(d, from, to) {
    const list = workList(d, from, to);
    return {
      list, count: list.length,
      total: list.reduce((s, e) => s + e.amount, 0),
      unpaid: list.filter(e => !e.workPaid).reduce((s, e) => s + e.amount, 0),
      allUnpaid: workList(d, null, null, true).reduce((s, e) => s + e.amount, 0),
    };
  }
  function masrafSheets(list, title, photoName) {
    const B = v => ({ v, s: 1 });
    const N = k => ({ v: k / 100, s: 2 });
    const rows = [[B(title)], [], [B('Tarih'), B('Kalem'), B('Açıklama'), B('Km'), B('Litre'), B('Fiş'), B('Durum'), B('Tutar')]];
    let total = 0;
    for (const e of list) {
      total += e.amount;
      rows.push([C.fmtDots(e.date), C.CAT[e.cat].name, e.note || '', e.km || '', e.liters || '',
        e.receipt ? (photoName ? photoName(e) : 'Var') : '', e.workPaid ? 'Ödendi' : 'Bekliyor', N(e.amount)]);
    }
    rows.push([], [B('Toplam'), '', '', '', '', '', '', N(total)]);
    return [{ name: 'Masraf formu', cols: [12, 16, 34, 10, 8, 26, 11, 14], rows }];
  }

  /* ---------- Altın ve döviz (katalog ve kur okuma para.js'te) ---------- */
  const UNITS = { TRY: { name: 'TL', label: 'Türk lirası', sym: '₺' } };
  for (const f of C.FX_LIST) UNITS[f.code] = { name: f.name, label: f.name, sym: f.sym, kind: f.kind };
  function fmtUnits(units, unit) {
    if (unit === 'TRY' || !UNITS[unit]) return C.fmtMoney(units);
    return PA.fmtAmount(units, unit);
  }
  const parseUnits = input => PA.parseUnits(input);
  /* birim (yüzde biri) × satış kuru → kuruş */
  function unitValue(units, unit, rates) {
    return PA.toKurus(units, unit, rates, 's');
  }
  const ratesFromTruncgil = j => { const r = PA.fromTruncgil(j, null); return r ? PA.combine([r]) : null; };
  function ratesFromFallback(fx, gold) {
    /* 5.3 biçimi (Frankfurter base=USD) de okunur */
    const t = fx && fx.rates;
    if (t && fx.base !== 'TRY' && Number(t.TRY) > 0) {
      const usd = Number(t.TRY);
      const items = { USD: { b: usd, s: usd, c: null } };
      if (Number(t.EUR) > 0) { const e = usd / Number(t.EUR); items.EUR = { b: e, s: e, c: null }; }
      return PA.combine([{ src: 'ECB', upd: null, items }, PA.fromXaus(gold)]);
    }
    return PA.combine([PA.fromEcb(fx), PA.fromXaus(gold)]);
  }

  const Plus = {
    EVENT_KINDS, KIND, AGENDA_KINDS, UNITS, QUICK_WORDS,
    ymOf, addYm, isYm, isDate, daysInMonth, atMs, attach,
    dueDate, recurringExpenseId, applyRecurring, startRecurring, nextDue, upcomingPayments, recurringMonthly,
    occurrence, yearsAt, eventLabel, upcomingEvents,
    agenda, agendaDays, reminders,
    fold, search, guessCat, parseQuick,
    workList, workSummary, masrafSheets,
    fmtUnits, parseUnits, unitValue, ratesFromTruncgil, ratesFromFallback,
    AI_SECTIONS, AI_QUICK, AI_MAX, aiGuess, aiContext, aiPrompt, aiSystem,
  };
  if (node) module.exports = Plus;
  else root.Plus = Plus;
})(typeof window !== 'undefined' ? window : globalThis);
