/* Life Calculator - kalori ve kilo hesapları (ekrandan bağımsız) */
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;

  const ACTIVITY = [
    { id: 'masa', name: 'Masa başı', hint: 'Çoğunlukla oturarak çalışıyorum, spor yapmıyorum.', factor: 1.2 },
    { id: 'az', name: 'Az hareketli', hint: 'Haftada 1–3 gün hafif spor ya da yürüyüş.', factor: 1.375 },
    { id: 'orta', name: 'Orta hareketli', hint: 'Haftada 3–5 gün spor.', factor: 1.55 },
    { id: 'cok', name: 'Çok hareketli', hint: 'Haftada 6–7 gün spor ya da bedensel iş.', factor: 1.725 },
  ];
  const GOALS = [
    { id: 'ver', name: 'Kilo vermek' },
    { id: 'koru', name: 'Kilomu korumak' },
    { id: 'al', name: 'Kilo almak' },
  ];
  const PACES = [
    { id: 25, name: 'Yavaş (haftada 0,25 kg)', kcal: 275 },
    { id: 50, name: 'Orta (haftada 0,5 kg)', kcal: 550 },
  ];
  const MEALS = [
    { id: 'kahvalti', name: 'Kahvaltı' },
    { id: 'ogle', name: 'Öğle' },
    { id: 'aksam', name: 'Akşam' },
    { id: 'ara', name: 'Ara öğün' },
  ];
  const MEAL = Object.fromEntries(MEALS.map(m => [m.id, m]));
  const ACT = Object.fromEntries(ACTIVITY.map(a => [a.id, a]));
  const MEAL_ORDER = { kahvalti: 0, ogle: 1, aksam: 2, ara: 3 };
  // Kilo verirken günlük hedef bu sınırların altına inmez (genel kabul gören alt sınırlar)
  const FLOOR = { erkek: 1500, kadin: 1200 };

  const AI_PROMPT = 'Bu mesaja ya da bir sonraki mesaja ekleyeceğim yemek fotoğrafı için: yemeği ve porsiyonu tahmin et, '
    + 'yaklaşık kaloriyi (kcal) ve protein, karbonhidrat, yağ miktarlarını (gram) yaz. '
    + 'En sonda tek satırda özetle: Yemek – kcal – Protein/Karbonhidrat/Yağ.';

  /* ---------- Biçim ---------- */
  const NF0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
  const NF1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  const fmtNum = n => NF0.format(Math.round(n));
  const fmtKcal = n => `${fmtNum(n)} kcal`;
  const fmtKg = kg => `${NF1.format(kg)} kg`;
  const fmtDec = n => NF1.format(n);
  const fmtG = g => `${fmtNum(g)} g`;
  function dowJs(date) { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12).getDay(); }
  const dayName = date => C.DAYS[dowJs(date)];
  const fmtDayFull = date => `${dayName(date)}, ${C.fmtDayLong(date)}`;

  /* ---------- Okuma ---------- */
  function parseKcal(v) {
    const s = String(v == null ? '' : v).trim().replace(/\s|kcal/gi, '').replace(/\./g, '');
    if (!/^\d{1,5}$/.test(s)) return NaN;
    const n = Number(s);
    return n >= 1 && n <= 20000 ? n : NaN;
  }
  function parseDecimal(v, min, max) {
    const s = String(v == null ? '' : v).trim().replace(/\s|kg|gr|g/gi, '').replace(',', '.');
    if (!s) return null;
    if (!/^\d+(\.\d?)?$/.test(s)) return NaN;
    const n = parseFloat(s);
    return n >= min && n <= max ? Math.round(n * 10) / 10 : NaN;
  }
  const parseKg = v => parseDecimal(v, 20, 400);
  const parseGrams = v => parseDecimal(v, 0, 2000);
  function cleanText(s, max) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  }
  function grams(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= 2000 ? Math.round(n * 10) / 10 : null;
  }

  /* ---------- Veri ---------- */
  function defaultProfile() {
    return { heightCm: null, gender: null, birthYear: null, activity: null, goal: 'koru', pace: 50 };
  }

  /* Core.sanitize sonrası kalori verilerini temizleyip ekler */
  function attach(raw, d) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const st = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const p = st.profile && typeof st.profile === 'object' ? st.profile : {};
    const prof = defaultProfile();
    const h = Number(p.heightCm);
    if (Number.isFinite(h) && h >= 100 && h <= 250) prof.heightCm = Math.round(h);
    if (p.gender === 'erkek' || p.gender === 'kadin') prof.gender = p.gender;
    const by = Number(p.birthYear);
    if (Number.isInteger(by) && by >= 1920 && by <= 2020) prof.birthYear = by;
    if (ACT[p.activity]) prof.activity = p.activity;
    if (GOALS.some(g => g.id === p.goal)) prof.goal = p.goal;
    if (PACES.some(x => x.id === p.pace)) prof.pace = p.pace;
    d.settings.profile = prof;

    const ids = new Set(d.expenses.map(x => x.id).concat(d.incomes.map(x => x.id)));
    const take = id => {
      let v = typeof id === 'string' && id && id.length <= 64 && !ids.has(id) ? id : C.newId();
      while (ids.has(v)) v = C.newId();
      ids.add(v);
      return v;
    };
    d.weights = [];
    for (const w of Array.isArray(src.weights) ? src.weights : []) {
      if (!w || typeof w !== 'object' || !C.isYmd(w.date)) continue;
      const kg = Number(w.kg);
      if (!Number.isFinite(kg) || kg < 20 || kg > 400) continue;
      d.weights.push({ id: take(w.id), date: w.date, kg: Math.round(kg * 10) / 10, createdAt: Number.isFinite(w.createdAt) ? w.createdAt : 0 });
    }
    d.foods = [];
    for (const f of Array.isArray(src.foods) ? src.foods : []) {
      if (!f || typeof f !== 'object' || !C.isYmd(f.date)) continue;
      const kcal = Number(f.kcal);
      const desc = cleanText(f.desc, 80);
      if (!Number.isInteger(kcal) || kcal < 1 || kcal > 20000 || !desc) continue;
      d.foods.push({
        id: take(f.id), date: f.date, meal: MEAL[f.meal] ? f.meal : null, desc, kcal,
        protein: grams(f.protein), carb: grams(f.carb), fat: grams(f.fat),
        createdAt: Number.isFinite(f.createdAt) ? f.createdAt : 0,
      });
    }
    return d;
  }

  /* ---------- Kilo ---------- */
  const newer = (a, b) => a.date > b.date || (a.date === b.date && (a.createdAt || 0) > (b.createdAt || 0));
  function latestWeight(data, upTo) {
    let best = null;
    for (const w of data.weights) if ((!upTo || w.date <= upTo) && (!best || newer(w, best))) best = w;
    return best;
  }
  function firstWeight(data) {
    let best = null;
    for (const w of data.weights) if (!best || newer(best, w)) best = w;
    return best;
  }
  function weightFor(data, date) { return latestWeight(data, date) || firstWeight(data); }
  function weightSeries(data, limit) {
    const byDate = new Map();
    for (const w of data.weights) { const cur = byDate.get(w.date); if (!cur || newer(w, cur)) byDate.set(w.date, w); }
    const list = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    return limit ? list.slice(-limit) : list;
  }

  /* ---------- Günlük hedef (Mifflin-St Jeor) ---------- */
  function missingProfile(prof) {
    const m = [];
    if (!prof.heightCm) m.push('boy');
    if (!prof.gender) m.push('cinsiyet');
    if (!prof.birthYear) m.push('doğum yılı');
    if (!prof.activity) m.push('hareket seviyesi');
    return m;
  }
  function target(prof, kg, today) {
    if (!kg || missingProfile(prof).length) return null;
    const age = Number(today.slice(0, 4)) - prof.birthYear;
    const bmr = 10 * kg + 6.25 * prof.heightCm - 5 * age + (prof.gender === 'erkek' ? 5 : -161);
    const tdee = bmr * ACT[prof.activity].factor;
    const pace = PACES.find(x => x.id === prof.pace) || PACES[1];
    let t = tdee;
    let floored = false;
    if (prof.goal === 'ver') {
      const minimum = Math.min(FLOOR[prof.gender], tdee);
      t = tdee - pace.kcal;
      if (t < minimum) { t = minimum; floored = true; }
    } else if (prof.goal === 'al') {
      t = tdee + pace.kcal;
    }
    const r10 = x => Math.round(x / 10) * 10;
    return { bmr: r10(bmr), tdee: r10(tdee), target: r10(t), floored, age };
  }

  /* ---------- Yemekler ---------- */
  function sortFoods(a, b) {
    const ma = a.meal ? MEAL_ORDER[a.meal] : 4;
    const mb = b.meal ? MEAL_ORDER[b.meal] : 4;
    return ma - mb || (a.createdAt || 0) - (b.createdAt || 0);
  }
  function foodsOn(data, date) { return data.foods.filter(f => f.date === date).sort(sortFoods); }
  function sumItems(items) {
    const s = { kcal: 0, protein: 0, carb: 0, fat: 0, hasMacro: false };
    for (const f of items) {
      s.kcal += f.kcal;
      for (const k of ['protein', 'carb', 'fat']) if (f[k] !== null && f[k] !== undefined) { s[k] += f[k]; s.hasMacro = true; }
    }
    s.protein = Math.round(s.protein);
    s.carb = Math.round(s.carb);
    s.fat = Math.round(s.fat);
    return s;
  }
  function defaultMeal(hour) {
    if (hour >= 5 && hour < 11) return 'kahvalti';
    if (hour >= 11 && hour < 16) return 'ogle';
    if (hour >= 16 && hour < 22) return 'aksam';
    return 'ara';
  }
  const foodKey = desc => desc.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  function frequentFoods(data, limit) {
    const map = new Map();
    for (const f of data.foods) {
      const key = foodKey(f.desc);
      const cur = map.get(key);
      if (!cur) map.set(key, { key, count: 1, last: f });
      else { cur.count++; if (newer(f, cur.last)) cur.last = f; }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.last.date.localeCompare(a.last.date))
      .slice(0, limit || 6);
  }

  /* ---------- Spor kalorisi (Spor sekmesindeki kayıtlardan) ---------- */
  function burnedOn(data, date) {
    return (data.workouts || []).reduce((s, w) => s + (w.date === date && w.kcal ? w.kcal : 0), 0);
  }

  /* ---------- Hafta / ay ---------- */
  function weekStart(date) { return C.addDays(date, -((dowJs(date) + 6) % 7)); }
  function monthStart(date) { return date.slice(0, 8) + '01'; }
  function monthEnd(date) { return C.addDays(C.addMonths(monthStart(date), 1), -1); }
  function rangeLabel(view, start) {
    if (view === 'ay') { const [y, m] = start.split('-').map(Number); return `${C.MONTHS[m - 1]} ${y}`; }
    return C.periodLabel ? `${C.fmtDay(start)} – ${C.fmtDay(C.addDays(start, 6), true)}` : start;
  }
  function rangeSummary(data, start, end, today) {
    const prof = data.settings.profile;
    const days = [];
    for (let d = start, n = 0; d <= end && n < 40; d = C.addDays(d, 1), n++) {
      const items = foodsOn(data, d);
      const w = weightFor(data, d);
      const t = target(prof, w && w.kg, d);
      const burned = burnedOn(data, d);
      days.push({ date: d, items, sum: sumItems(items), target: t ? t.target + burned : null, burned, isFuture: d > today, isToday: d === today });
    }
    const logged = days.filter(x => x.items.length);
    const total = logged.reduce((s, x) => s + x.sum.kcal, 0);
    const over = logged.filter(x => x.target && x.sum.kcal > x.target).length;
    const withMacro = logged.filter(x => x.sum.hasMacro);
    const avgOf = k => (withMacro.length ? Math.round(withMacro.reduce((s, x) => s + x.sum[k], 0) / withMacro.length) : 0);
    return {
      start, end, days, logged: logged.length, total, over,
      avg: logged.length ? Math.round(total / logged.length) : 0,
      hasMacro: withMacro.length > 0, avgProtein: avgOf('protein'), avgCarb: avgOf('carb'), avgFat: avgOf('fat'),
    };
  }

  /* ---------- Excel ---------- */
  function calorieSheets(data, start, end, today, label) {
    const r = rangeSummary(data, start, end, today);
    const B = v => ({ v, s: 1 });
    const opt = v => (v === null || v === undefined ? '' : v);
    const summary = [
      [B('Dönem'), label],
      [],
      [B('Kayıtlı gün'), r.logged],
      [B('Toplam (kcal)'), r.total],
      [B('Günlük ortalama (kcal)'), r.avg],
      [B('Hedefin üstündeki gün'), r.over],
    ];
    if (r.hasMacro) summary.push([B('Ortalama protein (g)'), r.avgProtein], [B('Ortalama karbonhidrat (g)'), r.avgCarb], [B('Ortalama yağ (g)'), r.avgFat]);
    const days = [[B('Tarih'), B('Gün'), B('Alınan (kcal)'), B('Hedef (kcal)'), B('Protein (g)'), B('Karbonhidrat (g)'), B('Yağ (g)')]];
    const foods = [[B('Tarih'), B('Gün'), B('Öğün'), B('Yemek'), B('kcal'), B('Protein (g)'), B('Karbonhidrat (g)'), B('Yağ (g)')]];
    for (const d of r.days) {
      if (!d.items.length) continue;
      const m = d.sum.hasMacro;
      days.push([C.fmtDots(d.date), dayName(d.date), d.sum.kcal, opt(d.target), m ? d.sum.protein : '', m ? d.sum.carb : '', m ? d.sum.fat : '']);
      for (const f of d.items) foods.push([C.fmtDots(d.date), dayName(d.date), f.meal ? MEAL[f.meal].name : '', f.desc, f.kcal, opt(f.protein), opt(f.carb), opt(f.fat)]);
    }
    const weights = [[B('Tarih'), B('Kilo (kg)')]];
    for (const w of weightSeries(data).filter(x => x.date >= start && x.date <= end)) weights.push([C.fmtDots(w.date), w.kg]);
    return [
      { name: 'Özet', cols: [28, 22], rows: summary },
      { name: 'Günler', cols: [12, 12, 14, 14, 12, 16, 10], rows: days },
      { name: 'Yemekler', cols: [12, 12, 12, 34, 10, 12, 16, 10], rows: foods },
      { name: 'Kilo', cols: [12, 12], rows: weights },
    ];
  }

  const Cal = {
    ACTIVITY, GOALS, PACES, MEALS, MEAL, ACT, FLOOR, AI_PROMPT,
    fmtNum, fmtKcal, fmtKg, fmtDec, fmtG, dayName, fmtDayFull,
    parseKcal, parseKg, parseGrams, cleanText, defaultProfile, attach,
    latestWeight, firstWeight, weightFor, weightSeries, missingProfile, target,
    foodsOn, sumItems, defaultMeal, foodKey, frequentFoods, burnedOn,
    weekStart, monthStart, monthEnd, rangeLabel, rangeSummary, calorieSheets,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Cal;
  else root.Cal = Cal;
})(typeof window !== 'undefined' ? window : globalThis);
