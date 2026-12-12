  /* ================= KASA: BİRİKİM HEDEFLERİ VE GRAFİKLER ================= */
  const goalById = id => state.data.goals.find(g => g.id === id) || null;
  function moneyShort(k) {
    const tl = Math.abs(k) / 100;
    const sign = k < 0 ? '−' : '';
    if (tl >= 1e6) return `${sign}₺${L.fmt1(tl / 1e6)} mn`;
    if (tl >= 1e4) return `${sign}₺${L.fmt1(tl / 1e3)} bin`;
    return C.fmtMoney(Math.round(k / 100) * 100);
  }
  function goalMeta(info) {
    const f = v => PL.fmtUnits(v, info.unit || 'TRY');
    if (info.done) return 'Hedefe ulaştın';
    if (info.late) return `Hedef tarihi geçti · ${f(info.remaining)} kaldı`;
    if (info.perMonth) return `${f(info.remaining)} kaldı · ayda ${f(info.perMonth)} ${info.unit === 'TRY' ? 'ayırmalısın' : 'almalısın'}`;
    return `${f(info.remaining)} kaldı`;
  }
  /* Birimli birikimin bugünkü TL değeri (kur yoksa yatırılan) */
  function goalValue(g, info) {
    if (g.unit === 'TRY') return info.saved;
    const v = PL.unitValue(info.saved, g.unit, currentRates());
    return v == null ? info.invested : v;
  }

  function goalsCard() {
    const goals = state.data.goals.filter(g => !g.archived);
    const rows = goals.map(g => {
      const info = C.goalInfo(state.data, g, state.today);
      const f = v => PL.fmtUnits(v, g.unit);
      const worth = g.unit !== 'TRY' && info.saved ? ` <small class="muted">≈ ${C.fmtMoney(goalValue(g, info))}</small>` : '';
      return `<button class="goal-row" data-action="goal-open" data-id="${esc(g.id)}">
        <span class="goal-top"><span class="goal-name">${esc(g.name)}${g.unit !== 'TRY' ? ` <span class="unit-tag">${esc(PL.UNITS[g.unit].name)}</span>` : ''}</span><span class="goal-amt"><b>${f(info.saved)}</b> / ${f(g.target)}${worth}</span></span>
        <span class="bar goal-bar"><span style="width:${info.pct}%;background:${info.done ? 'var(--success)' : 'var(--highlight)'}"></span></span>
        <span class="goal-meta"><span>%${info.pct}</span><span>${esc(goalMeta(info))}</span></span>
      </button>`;
    }).join('');
    const total = goals.reduce((t, g) => t + goalValue(g, C.goalInfo(state.data, g, state.today)), 0);
    if (goals.some(g => g.unit !== 'TRY')) refreshRatesSoon();
    return `<section class="card" id="goals">
      <div class="section-head"><h2>Birikim hedefleri</h2>${goals.length ? `<span class="muted num">${C.fmtMoney(total)}</span>` : ''}</div>
      ${rows || '<p class="empty">Bir hedef belirle, ör. Tatil için 20.000 ₺. Hedefe ayırdığın para kasadan düşer ama harcama sayılmaz.</p>'}
      <button class="btn block" data-action="goal-add">${icon('target', 18)} Hedef ekle</button>
    </section>`;
  }
  function moveRow(m) {
    const g = goalById(m.goalId);
    const label = m.amount > 0 ? 'Birikime ayrıldı' : 'Birikimden alındı';
    const amount = C.fmtMoney(-m.amount, { plus: true });
    const inner = `${ico('coins', true)}<span class="mv-main"><span class="mv-title">${label}</span><span class="mv-sub">${esc(g ? g.name : '')}</span></span><span class="mv-amt${m.amount < 0 ? ' income' : ''}">${amount}</span>`;
    const cls = `mv${m.id === state.flashId ? ' mv-new' : ''}`;
    return g && !g.archived ? `<button class="${cls}" data-action="goal-open" data-id="${esc(g.id)}">${inner}</button>` : `<div class="${cls}">${inner}</div>`;
  }

  function goalTargetHtml(unit, value) {
    if (unit === 'TRY') return `<span class="field-label field-gap">Hedef tutar</span>${amountField(value != null ? esc(C.amountToInput(value)) : '')}`;
    const f = C.FX[unit];
    const ph = { XAU: 'ör. 50 (gram)', USD: 'ör. 5.000 (dolar)', EUR: 'ör. 3.000 (euro)' }[unit] || (f.kind === 'cur' ? `ör. 1.000 (${unit})` : f.sym.startsWith('g') ? 'ör. 25 (gram)' : 'ör. 10 (adet)');
    return `<label class="field"><span class="field-label">Hedef miktar · ${esc(PL.UNITS[unit].name)}</span><input id="g-units" class="text-input" inputmode="decimal" autocomplete="off" placeholder="${ph}" value="${value != null ? esc(C.amountToInput(value)) : ''}"></label><p class="err" id="err-amount"></p>`;
  }
  function openGoalForm(id) {
    const g = id ? goalById(id) : null;
    const locked = !!(g && state.data.goalMoves.some(m => m.goalId === g.id));
    state.sheet = { kind: 'goal-form', id: g ? g.id : null, unit: g ? g.unit : 'TRY', locked };
    const MAIN = ['TRY', 'XAU', 'USD', 'EUR'];
    const other = !MAIN.includes(state.sheet.unit);
    const units = MAIN.map(u => `<button type="button" class="${state.sheet.unit === u ? 'sel' : ''}" data-action="goal-unit" data-unit="${u}"${locked ? ' disabled' : ''}>${esc({ TRY: 'TL', XAU: 'Altın (g)', USD: 'Dolar', EUR: 'Euro' }[u])}</button>`).join('')
      + `<label class="seg-sel${other ? ' sel' : ''}"><span class="sr-only">Başka birim</span><select id="g-unit-more" data-change="goal-unit-more" aria-label="Başka birim"${locked ? ' disabled' : ''}>
          <option value="">${other ? '' : 'Diğer…'}</option>${Object.keys(FX_KIND_NAME).map(k => `<optgroup label="${FX_KIND_NAME[k]}">${C.FX_LIST.filter(f => f.kind === k && !MAIN.includes(f.code)).map(f => `<option value="${f.code}"${f.code === state.sheet.unit ? ' selected' : ''}>${esc(f.kind === 'cur' ? `${f.code} · ${f.name}` : f.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
    openSheet(sheetHead(g ? 'Hedefi düzenle' : 'Birikim hedefi ekle')
      + `<label class="field"><span class="field-label">Hedefin adı</span><input id="g-name" class="text-input" maxlength="40" autocomplete="off" placeholder="Tatil, telefon, acil durum fonu…" value="${g ? esc(g.name) : ''}"></label><p class="err" id="err-gname"></p>
         <span class="field-label field-gap">Neyle biriktiriyorsun?</span><div class="seg-inline wide" id="g-unit-seg">${units}</div>
         ${locked ? '<p class="hint">Hareketi olan hedefin birimi değiştirilemez.</p>' : ''}
         <div id="g-target-box">${goalTargetHtml(state.sheet.unit, g ? g.target : null)}</div>
         <label class="field-row"><span>Hedef tarih (isteğe bağlı)</span><input type="date" id="g-date" min="2000-01-01" max="2099-12-31" value="${g && g.targetDate ? g.targetDate : ''}"></label>
         <p class="hint">Tarih girersen her ay ne kadar ayırman gerektiğini hesaplarım.</p>
         <button class="btn primary block" data-action="goal-save">Kaydet</button>
         ${g ? '<button class="btn danger-text block" data-action="goal-del">Hedefi sil</button>' : ''}`,
    sheet => { if (!g) sheet.querySelector('#g-name').focus(); });
  }
  function goalSetUnit(u) {
    if (!state.sheet || state.sheet.locked || !(u === 'TRY' || C.FX[u])) return;
    state.sheet.unit = u;
    document.querySelectorAll('#g-unit-seg button').forEach(b => b.classList.toggle('sel', b.dataset.unit === u));
    const more = $('#g-unit-more');
    if (more) {
      const main = ['TRY', 'XAU', 'USD', 'EUR'].includes(u);
      more.value = main ? '' : u;
      more.options[0].textContent = main ? 'Diğer…' : '';
      more.parentElement.classList.toggle('sel', !main);
    }
    $('#g-target-box').innerHTML = goalTargetHtml(u, null);
    if (u !== 'TRY') refreshRatesSoon();
  }
  Object.assign(CHANGE, { 'goal-unit-more': el => { if (el.value) goalSetUnit(el.value); } });
  function saveGoal() {
    const name = L.clean($('#g-name').value, 40);
    const unit = state.sheet.unit || 'TRY';
    const target = unit === 'TRY' ? C.parseAmount($('#f-amount').value) : PL.parseUnits($('#g-units').value);
    const dateVal = $('#g-date').value;
    let ok = true;
    if (!name) { setErr('err-gname', 'Hedefin adını yaz'); ok = false; }
    if (isNaN(target) || target <= 0) { setErr('err-amount', unit === 'TRY' ? 'Hedef tutarı yaz (ör. 20.000)' : 'Hedef miktarı yaz (ör. 50)'); ok = false; }
    if (dateVal && !C.isYmd(dateVal)) { toast('Geçerli bir tarih seç', 'warn'); ok = false; }
    if (!ok) return;
    const rec = { name, target, targetDate: dateVal || null, unit };
    const editing = !!state.sheet.id;
    let id = state.sheet.id;
    if (editing) Object.assign(goalById(id), rec);
    else { id = C.newId(); state.data.goals.push(Object.assign({ id, archived: false, createdAt: Date.now() }, rec)); }
    persist();
    render();
    openGoal(id);
    toast(editing ? 'Hedef güncellendi' : 'Hedef eklendi');
  }
  function openGoal(id) {
    const g = goalById(id);
    if (!g) return;
    const info = C.goalInfo(state.data, g, state.today);
    const moves = C.goalMovesOf(state.data, g.id).slice(0, 12);
    const per = C.compute(state.data, state.today).current;
    if (g.unit !== 'TRY') { openUnitGoal(g, info, moves, per); return; }
    const hist = moves.map(m => `<div class="food-line"><span>${esc(C.fmtDayHead(m.date, state.today))} · ${m.amount > 0 ? 'kasadan ayrıldı' : 'kasaya geri alındı'}</span><span>${C.fmtMoney(m.amount, { plus: true })}</span></div>`).join('');
    const html = sheetHead(g.name)
      + `<div class="goal-hero">
          <div class="big">${C.fmtMoney(info.saved)}</div>
          <div class="muted">Hedef ${C.fmtMoney(g.target)}${g.targetDate ? ` · ${esc(C.fmtDayLong(g.targetDate))} ${g.targetDate.slice(0, 4)}` : ''}</div>
          <span class="bar goal-bar"><span style="width:${info.pct}%;background:${info.done ? 'var(--success)' : 'var(--highlight)'}"></span></span>
          <div class="goal-meta"><span>%${info.pct}</span><span>${esc(goalMeta(info))}</span></div>
        </div>
        ${amountField('')}
        <p class="hint center">Kasada şu an ${C.fmtMoney(per.balance)} var.</p>
        <div class="btn-row"><button class="btn primary" data-action="goal-deposit">${icon('plus', 18)} Kasadan ayır</button><button class="btn" data-action="goal-withdraw"${info.saved > 0 ? '' : ' disabled'}>${icon('minus', 18)} Kasaya geri al</button></div>
        ${hist ? `<div class="mini-head">Hareketler</div>${hist}` : ''}
        <button class="link-btn block-link" data-action="goal-edit" data-id="${esc(g.id)}">Hedefi düzenle</button>`;
    state.sheet = { kind: 'goal', id: g.id };
    sheetSet(html);
  }
  function goalMove(sign) {
    const g = goalById(state.sheet && state.sheet.id);
    if (!g) return;
    if (g.unit !== 'TRY') { unitGoalMove(g, sign); return; }
    const amount = C.parseAmount($('#f-amount').value);
    if (isNaN(amount)) { setErr('err-amount', 'Tutarı yaz (ör. 1.000)'); return; }
    const saved = C.goalSaved(state.data, g.id);
    if (sign < 0 && amount > saved) { setErr('err-amount', `En fazla ${C.fmtMoney(saved)} geri alabilirsin`); return; }
    const mid = C.newId();
    state.data.goalMoves.push({ id: mid, goalId: g.id, date: state.today, amount: sign * amount, createdAt: Date.now() });
    state.flashId = mid;
    persist();
    render();
    openGoal(g.id);
    const per = C.compute(state.data, state.today).current;
    if (sign > 0 && per.balance < 0) toast(`${C.fmtMoney(amount)} ayrıldı; kasa eksiye düştü`, 'warn');
    else toast(sign > 0 ? `${C.fmtMoney(amount)} ${g.name} hedefine ayrıldı` : `${C.fmtMoney(amount)} kasaya geri alındı`);
  }
  async function deleteGoal() {
    const g = goalById(state.sheet && state.sheet.id);
    if (!g) return;
    const info = C.goalInfo(state.data, g, state.today);
    const saved = g.unit === 'TRY' ? info.saved : (info.saved > 0 ? Math.max(1, goalValue(g, info)) : 0);
    const what = g.unit === 'TRY' ? `Biriken ${C.fmtMoney(saved)}` : `${PL.fmtUnits(info.saved, g.unit)} bugünkü değeriyle (${C.fmtMoney(saved)}) satılmış sayılır ve bu tutar`;
    const ok = await askConfirm({ title: `${g.name} silinsin mi?`, text: saved > 0 ? `${what} bugün kasaya geri döner.` : 'Hedef listeden kalkar.', ok: 'Sil', danger: true });
    if (!ok) return;
    if (saved > 0) {
      const m = { id: C.newId(), goalId: g.id, date: state.today, amount: -saved, createdAt: Date.now() };
      if (g.unit !== 'TRY') m.units = -info.saved;
      state.data.goalMoves.push(m);
    }
    if (state.data.goalMoves.some(m => m.goalId === g.id)) g.archived = true;
    else state.data.goals = state.data.goals.filter(x => x.id !== g.id);
    persist();
    closeSheet();
    render();
    toast(saved > 0 ? `Hedef silindi, ${C.fmtMoney(saved)} kasaya döndü` : 'Hedef silindi');
  }

  /* ----- Grafikler ----- */
  function barsSvg(points, sel, o) {
    const W = 320;
    const H = o.h || 148;
    const padT = 26;
    const padB = 22;
    const n = points.length;
    const max = Math.max(1, ...points.map(p => p.value));
    const slot = W / n;
    const bw = Math.min(24, slot * 0.58);
    const base = H - padB;
    const y = v => padT + (base - padT) * (1 - v / max);
    let marks = '';
    let labels = '';
    let hits = '';
    points.forEach((p, i) => {
      const x0 = i * slot + (slot - bw) / 2;
      const on = i === sel;
      if (p.value > 0) {
        const y0 = Math.min(base - 1, y(p.value));
        const r = Math.min(4, (base - y0), bw / 2);
        marks += `<path d="M${x0.toFixed(1)},${base} V${(y0 + r).toFixed(1)} Q${x0.toFixed(1)},${y0.toFixed(1)} ${(x0 + r).toFixed(1)},${y0.toFixed(1)} H${(x0 + bw - r).toFixed(1)} Q${(x0 + bw).toFixed(1)},${y0.toFixed(1)} ${(x0 + bw).toFixed(1)},${(y0 + r).toFixed(1)} V${base} Z" class="bar-m${on ? ' on' : ''}"/>`;
        if (on) labels += `<text x="${(x0 + bw / 2).toFixed(1)}" y="${(y0 - 7).toFixed(1)}" class="bar-v" text-anchor="middle">${esc(o.fmt(p.value))}</text>`;
      }
      labels += `<text x="${(x0 + bw / 2).toFixed(1)}" y="${H - 6}" class="bar-x${on ? ' on' : ''}" text-anchor="middle">${esc(p.label)}</text>`;
      hits += `<rect x="${(i * slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H}" fill="transparent" data-action="${o.action}" data-i="${i}" role="button" aria-label="${esc(p.aria)}"/>`;
    });
    return `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}"><line x1="0" y1="${base + 0.5}" x2="${W}" y2="${base + 0.5}" class="bar-base"/>${marks}${labels}${hits}</svg>`;
  }
  function chartsCard(res) {
    const view = state.chartView;
    const seg = `<div class="seg2" role="tablist"><button data-action="chart-view" data-view="donem" class="${view === 'donem' ? 'sel' : ''}">Dönemler</button><button data-action="chart-view" data-view="yil" class="${view === 'yil' ? 'sel' : ''}">Yıllık</button></div>`;
    return `<section class="card" id="charts"><div class="section-head"><h2>Grafikler</h2>${icon('chart', 20)}</div>${seg}${view === 'yil' ? yearChart(res) : periodChart(res)}</section>`;
  }
  function periodChart(res) {
    const cat = state.chartCat;
    const pts = C.periodSeries(res, cat || null, 8);
    if (pts.length < 2 && !pts.some(p => p.value)) return '<p class="empty">Birkaç dönem kayıt girince harcamalarının dönemden döneme değişimi burada görünür.</p>';
    const sel = state.chartPick !== undefined && state.chartPick !== null && state.chartPick < pts.length ? state.chartPick : pts.length - 1;
    const p = pts[sel];
    const avg = Math.round(pts.reduce((t, x) => t + x.value, 0) / pts.length);
    const chips = `<div class="chips">${[{ id: '', name: 'Tümü' }].concat(C.reportCats(id => state.data.expenses.some(e => e.cat === id))).map(c => `<button class="chip-food${c.id === cat ? ' sel' : ''}" data-action="chart-cat" data-cat="${c.id}">${c.id ? icon(c.id, 14) : ''}${esc(c.name)}</button>`).join('')}</div>`;
    const svg = barsSvg(pts.map(x => ({ value: x.value, label: x.label, aria: `${C.periodLabel(x.start)}: ${C.fmtMoney(x.value)}` })), sel, {
      fmt: moneyShort, action: 'chart-pick', title: `${cat ? C.CAT[cat].name : 'Toplam harcama'}, son ${pts.length} dönem`,
    });
    return `${chips}
      <div class="chart-read"><span>${esc(C.periodLabel(p.start))}${p.isCurrent ? ' · süren dönem' : ''}</span><b>${C.fmtMoney(p.value)}</b></div>
      ${svg}
      <p class="hint">Dönem ortalaması ${C.fmtMoney(avg)}. Bir çubuğa dokununca o dönemin tutarı yazar.</p>`;
  }
  function yearChart(res) {
    const years = C.years(res);
    const year = state.chartYear && years.includes(state.chartYear) ? state.chartYear : years[years.length - 1];
    const y = C.yearSummary(res, year);
    const idx = years.indexOf(year);
    const months = y.months;
    const curIdx = months.findIndex(m => m.isCurrent);
    const lastWith = months.map(m => m.has && m.spent > 0).lastIndexOf(true);
    const sel = state.yearPick !== undefined && state.yearPick !== null ? state.yearPick : (curIdx >= 0 ? curIdx : Math.max(0, lastWith));
    const m = months[sel];
    const svg = barsSvg(months.map(x => ({ value: x.spent, label: x.label.slice(0, 1), aria: `${x.label} dönemi: ${C.fmtMoney(x.spent)}` })), sel, {
      fmt: moneyShort, action: 'year-pick', title: `${year} yılı dönem harcamaları`, h: 140,
    });
    return `<div class="range-nav"><button class="icon-btn" data-action="year-prev" aria-label="Önceki yıl"${idx > 0 ? '' : ' disabled'}>${icon('left')}</button><span class="range-label">${year}</span><button class="icon-btn" data-action="year-next" aria-label="Sonraki yıl"${idx < years.length - 1 ? '' : ' disabled'}>${icon('right')}</button></div>
      <div class="stat3"><div><span>Gelen</span><b>${moneyShort(y.income)}</b></div><div><span>Harcanan</span><b>${moneyShort(y.spent)}</b></div><div><span>Fark</span><b class="${y.net < 0 ? 'neg' : ''}">${moneyShort(y.net)}</b></div></div>
      <div class="chart-read"><span>${esc(C.MONTHS[m.m - 1])} dönemi${m.isCurrent ? ' · süren' : ''}</span><b>${m.has ? C.fmtMoney(m.spent) : '—'}</b></div>
      ${svg}
      <p class="hint">${y.top ? `En çok ${esc(y.top.name)} kalemine harcadın. ` : ''}${y.avg ? `Dönem başına ortalama ${C.fmtMoney(y.avg)}.` : ''}${y.saved > 0 ? ` Yıl içinde birikime ${C.fmtMoney(y.saved)} ayırdın.` : ''} Harflerin her biri dönemin başladığı ayı gösterir.</p>`;
  }

  Object.assign(ACT, {
    'goal-add': () => openGoalForm(null),
    'goal-edit': el => openGoalForm(el.dataset.id),
    'goal-save': () => saveGoal(),
    'goal-del': () => deleteGoal(),
    'goal-open': el => openGoal(el.dataset.id),
    'goal-deposit': () => goalMove(1),
    'goal-withdraw': () => goalMove(-1),
    'goal-unit': el => goalSetUnit(el.dataset.unit),
    'chart-view': el => { state.chartView = el.dataset.view; render(); },
    'chart-cat': el => { state.chartCat = el.dataset.cat; state.chartPick = null; render(); },
    'chart-pick': el => { state.chartPick = Number(el.dataset.i); render(); },
    'year-pick': el => { state.yearPick = Number(el.dataset.i); render(); },
    'year-prev': () => { const ys = C.years(C.compute(state.data, state.today)); const cur = state.chartYear && ys.includes(state.chartYear) ? state.chartYear : ys[ys.length - 1]; const i = ys.indexOf(cur); if (i > 0) { state.chartYear = ys[i - 1]; state.yearPick = null; render(); } },
    'year-next': () => { const ys = C.years(C.compute(state.data, state.today)); const cur = state.chartYear && ys.includes(state.chartYear) ? state.chartYear : ys[ys.length - 1]; const i = ys.indexOf(cur); if (i < ys.length - 1) { state.chartYear = ys[i + 1]; state.yearPick = null; render(); } },
  });
  Object.assign(CLEAR_ERR, { 'g-name': 'err-gname', 'f-km': 'err-fuel', 'f-lt': 'err-fuel' });


  /* ----- Kasaya para girip çıkınca tutarın akması ----- */
  function kasaChange() {
    const amt = document.getElementById('hero-amount');
    if (!amt) return;
    const inc = document.getElementById('hero-income');
    const sp = document.getElementById('hero-spent');
    const cur = { bal: Number(amt.dataset.count), inc: inc ? Number(inc.dataset.v) : 0, sp: sp ? Number(sp.dataset.v) : 0 };
    const prev = state.shownKasa;
    state.shownKasa = cur;
    if (!prev || reduceMotion()) return;
    if (prev.bal !== cur.bal) { amt.removeAttribute('data-count'); rollMoney(amt, prev.bal, cur.bal, cur.bal > prev.bal, true); }
    if (inc && prev.inc !== cur.inc) rollMoney(inc, prev.inc, cur.inc, cur.inc > prev.inc, false);
    if (sp && prev.sp !== cur.sp) rollMoney(sp, prev.sp, cur.sp, cur.sp < prev.sp, false);
  }
  function rollMoney(el, from, to, good, badge) {
    const delta = to - from;
    el.classList.add(good ? 'roll-good' : 'roll-bad');
    if (badge) {
      const b = document.createElement('span');
      b.className = `bal-delta ${delta > 0 ? 'up' : 'down'}`;
      b.textContent = C.fmtMoney(delta, { plus: true });
      b.setAttribute('aria-hidden', 'true');
      const card = el.closest('.hero');
      if (card) { card.appendChild(b); setTimeout(() => b.remove(), 2100); }
    }
    const final = el.textContent;
    const t0 = performance.now();
    const dur = 950;
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = p < 1 ? C.fmtMoney(Math.round((from + delta * e) / 100) * 100) : final;
      if (p < 1) requestAnimationFrame(step);
      else setTimeout(() => el.classList.remove('roll-good', 'roll-bad'), 550);
    };
    requestAnimationFrame(step);
  }
