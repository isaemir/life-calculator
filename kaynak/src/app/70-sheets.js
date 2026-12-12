  /* ---------- Alttan açılan sayfalar ---------- */
  let sheetCloseTimer = 0;
  function openSheet(html, onOpen) {
    const root = $('#sheet-root');
    clearTimeout(sheetCloseTimer);
    root.classList.remove('closing');
    root.innerHTML = `<div class="sheet-backdrop" data-action="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    root.classList.add('open');
    document.body.classList.add('no-scroll');
    fitAmount(root.querySelector('#f-amount'));
    fitAmount(root.querySelector('#f-kg'));
    if (onOpen) onOpen(root.querySelector('.sheet'));
  }
  function closeSheet() {
    const root = $('#sheet-root');
    const wasOpen = root.classList.contains('open');
    root.classList.remove('open');
    if (wasOpen && root.firstChild && !reduceMotion()) {
      root.classList.add('closing');
      clearTimeout(sheetCloseTimer);
      sheetCloseTimer = setTimeout(() => { root.classList.remove('closing'); root.innerHTML = ''; }, 260);
    } else {
      root.innerHTML = '';
    }
    document.body.classList.remove('no-scroll');
    if (state.sheet && state.sheet.photoUrl) URL.revokeObjectURL(state.sheet.photoUrl);
    state.sheet = null;
    if (state.aiUrl) { URL.revokeObjectURL(state.aiUrl); state.aiUrl = null; }
    state.aiFile = null;
  }
  /* Açık sayfanın içeriğini yeniden açma animasyonu olmadan değiştirir */
  function sheetSet(html, onOpen) {
    const sh = document.querySelector('#sheet-root.open .sheet');
    if (!sh) { openSheet(html, onOpen); return; }
    sh.classList.remove('fit');
    sh.innerHTML = html;
    fitAmount(sh.querySelector('#f-amount'));
    if (onOpen) onOpen(sh);
  }
  function setErr(id, msg) { const el = document.getElementById(id); if (el) el.textContent = msg; }
  const sheetHead = title => `<div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-action="close-sheet" aria-label="Kapat">${icon('x', 18)}</button></div>`;
  const amountField = value => `<label class="amount-field"><span class="cur">₺</span><input id="f-amount" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="0" value="${value}" aria-label="Tutar"></label><p class="err" id="err-amount"></p>`;
  const dateRow = value => `<label class="field-row"><span>Tarih</span><input type="date" id="f-date" min="2000-01-01" max="2099-12-31" value="${value}"></label>`;
  function fitAmount(input) {
    if (!input) return;
    const len = Math.max(1, input.value.length || (input.placeholder || '0').length);
    input.style.width = `${len * 0.6 + 0.35}em`;
  }

  /* ----- Harcama ----- */
  /* pre: fişten okunan değerlerle dolu açmak için { amount, note, date, photo } */
  function openExpenseSheet(id, presetCat, pre) {
    const e = id ? state.data.expenses.find(x => x.id === id) : null;
    if (id && !e) return;
    const p = !e && pre ? pre : null;
    state.sheet = { kind: 'expense', id: e ? e.id : null, cat: e ? e.cat : (presetCat || null), km: e && e.km ? e.km : null, liters: e && e.liters ? e.liters : null, workPaid: !!(e && e.workPaid), photo: p && p.photo ? p.photo : null, photoChanged: !!(p && p.photo) };
    const cats = catGridHtml(state.sheet.cat, 'pick-cat', true);
    const fx = e && e.fx ? e.fx : null;
    state.sheet.unit = fx ? fx.u : 'TRY';
    state.sheet.fxRate = fx ? fx.r : null;
    openSheet(sheetHead(e ? 'Harcamayı düzenle' : 'Harcama ekle')
      + amountField(fx ? esc(C.amountToInput(fx.a)) : e ? esc(C.amountToInput(e.amount)) : (p && p.amount ? esc(C.amountToInput(p.amount)) : ''))
      + `<div class="unit-row"><select id="f-unit" class="unit-sel" data-change="f-unit" aria-label="Para birimi">${expUnitOptions(state.sheet.unit)}</select><span class="hint" id="f-fx"></span></div>
         <div class="cat-grid">${cats}</div><p class="err" id="err-cat"></p>
         <div id="fuel-extra"></div>
         <input id="f-note" class="text-input" maxlength="120" autocomplete="off" placeholder="Not (isteğe bağlı): Shell, market…" value="${e ? esc(e.note) : (p && p.note ? esc(p.note) : '')}">
         ${dateRow(e ? e.date : (p && p.date ? p.date : state.today))}
         ${p && p.photo ? '<p class="hint fis-hint">Fişten dolduruldu; kaydetmeden önce kontrol et. "İş masrafı"nı açarsan fiş fotoğrafı da harcamayla saklanır.</p>' : ''}
         <label class="toggle-row"><span>İş masrafı<small>Şirketten alacağın harcamalar ayrıca toplanır</small></span><input type="checkbox" class="switch" id="f-work" data-change="work-toggle"${e && e.work ? ' checked' : ''}></label>
         <div id="work-extra"></div>
         <button class="btn primary block" data-action="save-expense">Kaydet</button>
         ${e ? '<button class="btn danger-text block" data-action="delete-entry">Harcamayı sil</button>' : ''}`,
    sheet => { renderFuelExtra(); renderWorkExtra(); expFxUpdate(); if (e && e.receipt) loadReceiptInto(e.id, e.id); if (!e && !p) sheet.querySelector('#f-amount').focus(); });
  }
  /* Dövizle harcama: tutar seçilen birimde yazılır, kasaya satış kuruyla TL olarak geçer */
  function expUnitOptions(sel) {
    const watch = fxWatch().filter(c => C.FX[c].kind === 'cur');
    const opt = c => `<option value="${c}"${c === sel ? ' selected' : ''}>${esc(c === 'TRY' ? '₺ TL' : `${C.FX[c].sym.length <= 2 ? C.FX[c].sym + ' ' : ''}${c}`)}</option>`;
    return opt('TRY') + watch.map(opt).join('') + `<optgroup label="Diğer dövizler">${C.FX_LIST.filter(f => f.kind === 'cur' && !watch.includes(f.code)).map(f => opt(f.code)).join('')}</optgroup>`;
  }
  function expFxRate(unit) {
    const sh = state.sheet;
    if (unit === 'TRY') return 1;
    const e = sh && sh.id ? state.data.expenses.find(x => x.id === sh.id) : null;
    if (e && e.fx && e.fx.u === unit && sh.fxRate) return sh.fxRate;   // düzenlerken kaydedildiği günün kuru
    return PA.rateOf(currentRates(), unit, 's');
  }
  function expFxUpdate() {
    const sh = state.sheet;
    const sel = $('#f-unit');
    if (!sh || sh.kind !== 'expense' || !sel) return;
    const unit = sel.value;
    sh.unit = unit;
    const cur = document.querySelector('#sheet-root .amount-field .cur');
    const f = C.FX[unit];
    if (cur) cur.textContent = unit === 'TRY' ? '₺' : f.sym.length <= 3 ? f.sym : unit;
    const box = $('#f-fx');
    if (!box) return;
    if (unit === 'TRY') { box.textContent = ''; return; }
    const r = expFxRate(unit);
    const a = C.parseAmount($('#f-amount').value);
    if (!(r > 0)) { box.textContent = 'Kur alınamadı; TL olarak gir'; refreshRatesSoon(1); return; }
    box.textContent = Number.isNaN(a) ? `1 ${unit} = ${PA.fmtRate(r)} ₺` : `= ${C.fmtMoney(Math.round(a * r))} · 1 ${unit} = ${PA.fmtRate(r)} ₺`;
  }
  Object.assign(CHANGE, { 'f-unit': () => { state.sheet.fxRate = null; expFxUpdate(); } });
  document.addEventListener('input', ev => { if (ev.target && ev.target.id === 'f-amount' && state.sheet && state.sheet.kind === 'expense') expFxUpdate(); });
  function renderFuelExtra() {
    const box = $('#fuel-extra');
    if (!box || !state.sheet) return;
    if (state.sheet.cat !== 'yakit') { box.innerHTML = ''; return; }
    const f = L.fuelStats(state.data);
    const lt = state.sheet.liters;
    box.innerHTML = `<div class="two-col fuel-cols">
        <label class="field"><span class="field-label">Km sayacı (isteğe bağlı)</span><input id="f-km" class="text-input" inputmode="numeric" autocomplete="off" placeholder="${f.lastKm ? esc(K.fmtNum(f.lastKm)) : 'ör. 85.400'}" value="${state.sheet.km ? esc(String(state.sheet.km)) : ''}"></label>
        <label class="field"><span class="field-label">Litre (isteğe bağlı)</span><input id="f-lt" class="text-input" inputmode="decimal" autocomplete="off" placeholder="ör. 35,5" value="${lt ? esc(String(lt).replace('.', ',')) : ''}"></label>
      </div><p class="err" id="err-fuel"></p>`;
  }
  function readFuel() {
    const kmEl = $('#f-km');
    const ltEl = $('#f-lt');
    const out = { km: null, liters: null, ok: true };
    if (kmEl && kmEl.value.trim()) {
      const n = Number(kmEl.value.trim().replace(/[.\s]/g, ''));
      if (!Number.isInteger(n) || n < 1 || n > 5000000) { setErr('err-fuel', 'Km sayacını tam sayı olarak yaz (ör. 85400)'); out.ok = false; } else out.km = n;
    }
    if (ltEl && ltEl.value.trim()) {
      const n = L.parseNum(ltEl.value, 0.1, 1000);
      if (n === null || Number.isNaN(n)) { setErr('err-fuel', 'Litreyi yaz (ör. 35,5)'); out.ok = false; } else out.liters = Math.round(n * 100) / 100;
    }
    return out;
  }

  /* ----- Gelir ----- */
  function openIncomeSheet(id) {
    const inc = id ? state.data.incomes.find(x => x.id === id) : null;
    if (id && !inc) return;
    const date = inc ? inc.date : state.today;
    const res = C.compute(state.data, state.today);
    state.sheet = { kind: 'income', id: inc ? inc.id : null, type: inc ? inc.type : C.defaultIncomeType(res, date), toNext: inc ? !!inc.toNext : false };
    const seg = C.INCOME_TYPES.filter(t => !t.system || state.sheet.type === t.id).map(t => {
      const on = state.sheet.type === t.id;
      return `<button type="button" class="seg-btn${on ? ' sel' : ''}" data-action="pick-type" data-type="${t.id}" role="radio" aria-checked="${on}">${icon(t.id, 21)}${esc(t.name)}</button>`;
    }).join('');
    openSheet(sheetHead(inc ? 'Geliri düzenle' : 'Kasaya para yükle')
      + amountField(inc ? esc(C.amountToInput(inc.amount)) : '')
      + `<div class="seg" role="radiogroup" aria-label="Gelir türü">${seg}</div><p class="err" id="err-type"></p>
         <div id="next-wrap"></div>
         <input id="f-note" class="text-input" maxlength="120" autocomplete="off" placeholder="Not (isteğe bağlı)" value="${inc ? esc(inc.note) : ''}">
         ${dateRow(date)}
         <button class="btn primary block" data-action="save-income">Kaydet</button>
         ${inc ? '<button class="btn danger-text block" data-action="delete-entry">Geliri sil</button>' : ''}`,
    sheet => { renderNextToggle(); if (!inc) sheet.querySelector('#f-amount').focus(); });
  }

  function renderNextToggle() {
    const wrap = $('#next-wrap');
    const dateEl = $('#f-date');
    if (!wrap || !dateEl || !state.sheet) return;
    const date = dateEl.value;
    const sd = state.data.settings.startDay;
    const isExtra = state.sheet.type === 'alinan' || state.sheet.type === 'kazanilan';
    if (isExtra || !C.isYmd(date) || !C.canCountNext(date, sd)) { state.sheet.toNext = false; wrap.innerHTML = ''; return; }
    const nextStart = C.nextPeriod(C.periodStartFor(date, sd));
    wrap.innerHTML = `<label class="toggle-row"><span><b>Yeni döneme say</b><small>Maaş erken yattıysa aç. Bu para ${esc(C.fmtDayLong(nextStart))} günü başlayan döneme eklenir.</small></span><input type="checkbox" class="switch" id="f-next"${state.sheet.toNext ? ' checked' : ''}></label>`;
  }

  function selectType(type) {
    if (!state.sheet) return;
    state.sheet.type = type;
    document.querySelectorAll('.seg-btn[data-type]').forEach(b => { const on = b.dataset.type === type; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); });
    setErr('err-type', '');
    renderNextToggle();
  }

  function readCommon() {
    const amount = C.parseAmount($('#f-amount').value);
    const date = $('#f-date').value;
    const note = $('#f-note').value.replace(/\s+/g, ' ').trim().slice(0, 120);
    let ok = true;
    if (isNaN(amount)) { setErr('err-amount', 'Tutarı yaz (ör. 850 ya da 850,50)'); ok = false; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); ok = false; }
    return { amount, date, note, ok };
  }

  function saveExpense() {
    const sh = state.sheet;
    const f = readCommon();
    const unit = $('#f-unit') ? $('#f-unit').value : 'TRY';
    let fx = null;
    if (f.ok && unit !== 'TRY') {
      const r = expFxRate(unit);
      if (!(r > 0)) { setErr('err-amount', 'Kur alınamadı; tutarı TL olarak gir'); return; }
      fx = { u: unit, a: f.amount, r: Math.round(r * 1e6) / 1e6 };
      f.amount = Math.round(f.amount * r);
      if (f.amount <= 0) { setErr('err-amount', 'Tutar çok küçük'); return; }
    }
    const cat = state.sheet.cat;
    if (!cat) { setErr('err-cat', 'Bir kalem seç'); f.ok = false; }
    const fuel = cat === 'yakit' ? readFuel() : { km: null, liters: null, ok: true };
    if (!fuel.ok) f.ok = false;
    if (!f.ok) return;
    const sd = state.data.settings.startDay;
    const pStart = C.periodStartFor(f.date, sd);
    const before = state.data.expenses
      .filter(x => x.id !== state.sheet.id && x.cat === cat && C.periodStartFor(x.date, sd) === pStart)
      .reduce((s, x) => s + x.amount, 0);
    const editing = !!state.sheet.id;
    const rec = { amount: f.amount, cat, date: f.date, note: f.note };
    let target;
    if (editing) { target = state.data.expenses.find(y => y.id === state.sheet.id); Object.assign(target, rec); }
    else { target = Object.assign({ id: C.newId(), createdAt: Date.now() }, rec); state.data.expenses.push(target); state.flashId = target.id; }
    delete target.km;
    delete target.liters;
    if (fx) target.fx = fx; else delete target.fx;
    if (cat === 'yakit') { if (fuel.km) target.km = fuel.km; if (fuel.liters) target.liters = fuel.liters; }
    const work = $('#f-work');
    if (work && work.checked) {
      target.work = true;
      const paid = $('#f-workpaid');
      if (paid ? paid.checked : sh.workPaid) target.workPaid = true; else delete target.workPaid;
    } else { delete target.work; delete target.workPaid; }
    persist();
    closeSheet();
    render();
    if (sh.photoChanged || sh.hadPhoto || target.receipt) storeReceipt(sh, target);
    const limit = state.data.settings.limits[cat];
    const cross = C.limitCrossing(before, before + f.amount, limit);
    const name = C.CAT[cat].name;
    const curStart = C.periodStartFor(state.today, sd);
    if (cross === 'over') toast(`${name} limitini aştın: ${C.fmtMoney(before + f.amount)} / ${C.fmtMoney(limit)}`, 'bad');
    else if (cross === 'warn') toast(`${name} limiti dolmak üzere (%${Math.round((before + f.amount) / limit * 100)})`, 'warn');
    else if (pStart !== curStart) toast(`Kaydedildi · ${C.periodLabel(pStart)} dönemi`);
    else toast(editing ? 'Güncellendi' : 'Kaydedildi');
  }

  function saveIncome() {
    const f = readCommon();
    const nextEl = $('#f-next');
    const toNext = !!(nextEl && nextEl.checked);
    const type = state.sheet.type;
    if (!type) { setErr('err-type', 'Gelir türünü seç'); f.ok = false; }
    if (!f.ok) return;
    const editing = !!state.sheet.id;
    if (editing) Object.assign(state.data.incomes.find(y => y.id === state.sheet.id), { amount: f.amount, type, date: f.date, note: f.note, toNext });
    else { const nid = C.newId(); state.data.incomes.push({ id: nid, date: f.date, type, amount: f.amount, note: f.note, toNext, createdAt: Date.now() }); state.flashId = nid; }
    persist();
    closeSheet();
    render();
    const sd = state.data.settings.startDay;
    if (toNext) toast(`${C.fmtMoney(f.amount)} ${C.fmtDayLong(C.nextPeriod(C.periodStartFor(f.date, sd)))} günü başlayan döneme sayılacak`);
    else toast(editing ? 'Güncellendi' : `${C.fmtMoney(f.amount)} kasaya eklendi`);
  }

  async function deleteEntry() {
    const sh = state.sheet;
    if (!sh || !sh.id) return;
    const lists = { expense: state.data.expenses, income: state.data.incomes, food: state.data.foods, task: state.data.tasks };
    const titles = { expense: 'Harcama silinsin mi?', income: 'Gelir silinsin mi?', food: 'Kayıt silinsin mi?', task: 'Kayıt silinsin mi?' };
    const ok = await askConfirm({ title: titles[sh.kind], text: 'Bu kayıt silinir; geri alınamaz.', ok: 'Sil', danger: true });
    if (!ok) return;
    const list = lists[sh.kind];
    const idx = list.findIndex(x => x.id === sh.id);
    if (idx >= 0) { if (list[idx].receipt) photoDel(list[idx].id); list.splice(idx, 1); }
    persist();
    closeSheet();
    render();
    toast('Silindi');
  }

  /* ----- Kilo ----- */
  function openWeightSheet() {
    const w = K.latestWeight(state.data, null);
    state.sheet = { kind: 'weight' };
    openSheet(sheetHead('Kilomu güncelle')
      + `<label class="amount-field"><input id="f-kg" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="${w ? esc(K.fmtDec(w.kg)) : '80'}" aria-label="Kilo"><span class="cur">kg</span></label><p class="err" id="err-kg"></p>
         ${dateRow(state.today)}
         <button class="btn primary block" data-action="save-weight">Kaydet</button>`,
    sheet => sheet.querySelector('#f-kg').focus());
  }
  function saveWeight() {
    const kg = K.parseKg($('#f-kg').value);
    const date = $('#f-date').value;
    if (kg === null || isNaN(kg)) { setErr('err-kg', 'Kilonu yaz (ör. 82,4)'); return; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
    const same = state.data.weights.find(w => w.date === date);
    if (same) Object.assign(same, { kg, createdAt: Date.now() });
    else state.data.weights.push({ id: C.newId(), date, kg, createdAt: Date.now() });
    persist();
    closeSheet();
    render();
    const latest = K.latestWeight(state.data, null);
    const t = K.target(state.data.settings.profile, latest && latest.kg, state.today);
    toast(t ? `Kilon kaydedildi · günlük hedefin ${K.fmtKcal(t.target)}` : 'Kilon kaydedildi');
  }
  function openWeightHistory() {
    const list = K.weightSeries(state.data).reverse();
    const rows = list.map((w, i) => {
      const prev = list[i + 1];
      const diff = prev ? Math.round((w.kg - prev.kg) * 10) / 10 : null;
      const diffTxt = diff === null || diff === 0 ? '' : `<small>${diff > 0 ? '+' : '−'}${K.fmtDec(Math.abs(diff))}</small>`;
      return `<div class="w-row"><span class="grow">${esc(C.fmtDayLong(w.date))} ${w.date.slice(0, 4)}</span><b>${K.fmtDec(w.kg)} kg</b>${diffTxt}<button class="icon-btn sm" data-action="delete-weight" data-id="${esc(w.id)}" aria-label="Sil">${icon('trash')}</button></div>`;
    }).join('');
    state.sheet = { kind: 'weight-history' };
    openSheet(sheetHead('Kilo geçmişi') + (rows || '<p class="empty">Henüz kilo kaydı yok.</p>'));
  }
  async function deleteWeight(id) {
    const ok = await askConfirm({ title: 'Kilo kaydı silinsin mi?', text: 'Bu kayıt silinir; geri alınamaz.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.weights = state.data.weights.filter(w => w.id !== id);
    persist();
    render();
    openWeightHistory();
  }

  /* ----- Alınan Kalori ----- */
  /* pre: fotoğraftan tahmin edilen değerlerle dolu açmak için { desc, kcal, protein, carb, fat } */
  function openFoodSheet(id, pre) {
    const f0 = id ? state.data.foods.find(x => x.id === id) : null;
    if (id && !f0) return;
    const p = !f0 && pre ? pre : null;
    state.sheet = { kind: 'food', id: f0 ? f0.id : null, meal: f0 ? f0.meal : K.defaultMeal(new Date().getHours()) };
    const f = f0;
    const v = f0 || p;
    const meals = K.MEALS.map(m => `<button type="button" class="seg-btn${state.sheet.meal === m.id ? ' sel' : ''}" data-action="pick-meal" data-meal="${m.id}" role="radio" aria-checked="${state.sheet.meal === m.id}">${esc(m.name)}</button>`).join('');
    const g = v => (v === null || v === undefined ? '' : esc(String(v).replace('.', ',')));
    openSheet(sheetHead(f ? 'Kaydı düzenle' : 'Alınan Kalori')
      + `<label class="field"><span class="field-label">Ne yedin?</span><input id="f-desc" class="text-input" maxlength="80" autocomplete="off" placeholder="Yağda yumurta" value="${v && v.desc ? esc(v.desc) : ''}"></label><p class="err" id="err-desc"></p>
         <label class="field"><span class="field-label">Kalori</span><span class="kcal-input"><input id="f-kcal" inputmode="numeric" autocomplete="off" placeholder="700" value="${v && v.kcal ? v.kcal : ''}" aria-label="Kalori"><span>kcal</span></span></label><p class="err" id="err-kcal"></p>
         <div class="field"><span class="field-label">Öğün</span><div class="seg four" role="radiogroup" aria-label="Öğün">${meals}</div></div>
         <div class="field"><span class="field-label">Besin değerleri (isteğe bağlı)</span><div class="macro-grid">
           <label><span>Protein (g)</span><input id="f-protein" inputmode="decimal" autocomplete="off" value="${v ? g(v.protein) : ''}" placeholder="—"></label>
           <label><span>Karb. (g)</span><input id="f-carb" inputmode="decimal" autocomplete="off" value="${v ? g(v.carb) : ''}" placeholder="—"></label>
           <label><span>Yağ (g)</span><input id="f-fat" inputmode="decimal" autocomplete="off" value="${v ? g(v.fat) : ''}" placeholder="—"></label>
         </div></div><p class="err" id="err-macro"></p>
         ${dateRow(f ? f.date : state.today)}
         ${p ? '<p class="hint fis-hint">Fotoğraftan tahmin edildi; porsiyonuna göre düzeltip kaydet.</p>' : ''}
         <button class="btn primary block" data-action="save-food">Kaydet</button>
         ${f ? '<button class="btn danger-text block" data-action="delete-entry">Kaydı sil</button>' : ''}`,
    sheet => { if (!f && !p) sheet.querySelector('#f-desc').focus(); });
  }
  function selectMeal(meal) {
    if (!state.sheet) return;
    state.sheet.meal = meal;
    document.querySelectorAll('.seg-btn[data-meal]').forEach(b => { const on = b.dataset.meal === meal; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); });
  }
  function saveFood() {
    const desc = K.cleanText($('#f-desc').value, 80);
    const kcal = K.parseKcal($('#f-kcal').value);
    const date = $('#f-date').value;
    const protein = K.parseGrams($('#f-protein').value);
    const carb = K.parseGrams($('#f-carb').value);
    const fat = K.parseGrams($('#f-fat').value);
    let ok = true;
    if (!desc) { setErr('err-desc', 'Ne yediğini yaz'); ok = false; }
    if (isNaN(kcal)) { setErr('err-kcal', 'Kaloriyi yaz (ör. 700)'); ok = false; }
    if ([protein, carb, fat].some(v => v !== null && isNaN(v))) { setErr('err-macro', 'Besin değerlerini gram olarak yaz (ör. 14 ya da 14,5)'); ok = false; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); ok = false; }
    if (!ok) return;
    const rec = { date, desc, kcal, meal: state.sheet.meal, protein, carb, fat };
    const editing = !!state.sheet.id;
    if (editing) Object.assign(state.data.foods.find(y => y.id === state.sheet.id), rec);
    else state.data.foods.push(Object.assign({ id: C.newId(), createdAt: Date.now() }, rec));
    persist();
    closeSheet();
    render();
    toast(editing ? 'Güncellendi' : dayStatus(date));
  }
  function dayStatus(date) {
    const total = K.sumItems(K.foodsOn(state.data, date)).kcal;
    const w = K.weightFor(state.data, date);
    const t = K.target(state.data.settings.profile, w && w.kg, date);
    const label = date === state.today ? 'Bugün' : K.fmtDayFull(date);
    return `Kaydedildi · ${label} ${K.fmtNum(total)}${t ? ' / ' + K.fmtNum(t.target) : ''} kcal`;
  }
  function quickFood(key) {
    const fr = K.frequentFoods(state.data, 50).find(x => x.key === key);
    if (!fr) return;
    const src = fr.last;
    const rec = { id: C.newId(), createdAt: Date.now(), date: state.today, desc: src.desc, kcal: src.kcal, meal: K.defaultMeal(new Date().getHours()), protein: src.protein, carb: src.carb, fat: src.fat };
    state.data.foods.push(rec);
    persist();
    render();
    toast(`${src.desc} eklendi · ${K.fmtKcal(src.kcal)}`, null, {
      label: 'Geri al',
      run: () => { state.data.foods = state.data.foods.filter(x => x.id !== rec.id); persist(); render(); },
    });
  }

  /* ----- Yapay zekâ ----- */
  function askChatGPT() { openChatGPT(K.AI_PROMPT); }
  function openChatGPT(prompt) {
    try { if (navigator.clipboard) navigator.clipboard.writeText(prompt).catch(() => {}); } catch (e) { /* yok */ }
    let url = `https://chatgpt.com/?q=${encodeURIComponent(prompt)}&temporary-chat=true`;
    const long = url.length > 7500;   // çok uzun bağlantıyı ChatGPT açmayabilir: soru panodan yapıştırılır
    if (long) url = 'https://chatgpt.com/?temporary-chat=true';
    if (PC && url.length > 1900) {
      // Windows'un bağlantı açıcısı uzun adresleri kesebilir; doğrudan tarayıcı penceresi aç
      window.open(url, '_blank');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    toast(long ? 'Soru uzun olduğu için panoya kopyalandı; ChatGPT\'de yapıştırıp gönder' : 'Soru panoya da kopyalandı; gerekirse yapıştır');
  }
  function pickAiPhoto() { const input = $('#ai-photo'); if (!input) return; input.value = ''; input.click(); }
  function showAiShare(file) {
    if (state.aiUrl) URL.revokeObjectURL(state.aiUrl);
    state.aiFile = file;
    state.aiUrl = URL.createObjectURL(file);
    openSheet(sheetHead('Fotoğrafı gönder')
      + `<img class="photo-preview" src="${state.aiUrl}" alt="Seçtiğin yemek fotoğrafı">
         <p class="hint">Açılan menüden ChatGPT, Gemini ya da Claude gibi bir uygulama seç. Soru da fotoğrafla birlikte gider.</p>
         <button class="btn primary block" data-action="ai-share-send">${icon('share', 18)} Gönder</button>`);
    state.aiFile = file;
  }
  async function sendAiShare() {
    const file = state.aiFile;
    if (!file) return;
    if (NATIVE) {
      if (await nativeFile('shareFile', file, file.name || 'yemek.jpg', K.AI_PROMPT)) closeSheet();
      return;
    }
    try {
      await navigator.share({ files: [file], text: K.AI_PROMPT });
      closeSheet();
    } catch (e) {
      if (!e || e.name !== 'AbortError') toast('Paylaşılamadı; ChatGPT\'de sor düğmesini dene', 'warn');
    }
  }

  /* ---------- Onay pencereleri ---------- */
  function openDialog(inner) {
    const root = $('#dialog-root');
    root.innerHTML = `<div class="dlg-backdrop"></div><div class="dlg" role="alertdialog" aria-modal="true">${inner}</div>`;
    root.classList.add('open');
    return root;
  }
  function closeDialog() { const root = $('#dialog-root'); root.classList.remove('open'); root.innerHTML = ''; root.onclick = null; }
  function askConfirm(o) {
    return new Promise(resolve => {
      const root = openDialog(`<h3>${esc(o.title)}</h3>${o.text ? `<p>${esc(o.text)}</p>` : ''}
        <div class="dlg-btns"><button class="btn" data-dlg="0">Vazgeç</button><button class="btn ${o.danger ? 'danger' : 'primary'}" data-dlg="1">${esc(o.ok || 'Tamam')}</button></div>`);
      root.onclick = ev => {
        const b = ev.target.closest('[data-dlg]');
        if (!b && !ev.target.classList.contains('dlg-backdrop')) return;
        closeDialog();
        resolve(!!b && b.dataset.dlg === '1');
      };
    });
  }
  function askInput(o) {
    return new Promise(resolve => {
      const root = openDialog(`<h3>${esc(o.title)}</h3>${o.text ? `<p>${esc(o.text)}</p>` : ''}
        <input class="text-input" id="dlg-input" inputmode="${o.inputmode || 'text'}" autocomplete="off" placeholder="${esc(o.placeholder || '')}">
        <div class="dlg-btns"><button class="btn" data-dlg="0">Vazgeç</button><button class="btn ${o.danger ? 'danger' : 'primary'}" data-dlg="1">${esc(o.ok || 'Tamam')}</button></div>`);
      const input = root.querySelector('#dlg-input');
      const done = v => { closeDialog(); resolve(v); };
      root.onclick = ev => {
        const b = ev.target.closest('[data-dlg]');
        if (b) done(b.dataset.dlg === '1' ? input.value : null);
        else if (ev.target.classList.contains('dlg-backdrop')) done(null);
      };
      input.addEventListener('keydown', ev => { if (ev.key === 'Enter') done(input.value); });
      input.focus();
    });
  }

  let toastTimer = 0;
  function toast(msg, kind, action) {
    const el = $('#toast');
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    if (action) {
      const b = document.createElement('button');
      b.className = 'toast-act';
      b.type = 'button';
      b.textContent = action.label;
      b.addEventListener('click', () => { clearTimeout(toastTimer); el.className = 'toast'; action.run(); });
      el.appendChild(b);
    }
    el.className = 'toast show' + (kind ? ' ' + kind : '') + (action ? ' has-act' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, action ? 5000 : kind ? 4200 : 2400);
  }
