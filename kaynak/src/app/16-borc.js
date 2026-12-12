  /* ================= BORÇ VE ALACAK (Kasa içinde) =================
     Alacak: bana borçlu olanlar; Borç: benim borçlarım. TL ya da herhangi bir döviz/altın cinsinden.
     Tahsil edince kasaya gelir (Alacak tahsilatı), ödeyince harcama (Borç ödemesi) olarak işlenir.
     Verirken ya da alırken kasaya işlemek isteğe bağlıdır. Kısmi ödeme, taksit planı, vade hatırlatması. */
  const DEBT_KIND = {
    alacak: { name: 'Alacak', plural: 'Alacaklarım', sub: 'bana borçlu', pay: 'Tahsil et', paid: 'Tahsil edildi', post: 'Parayı kasadan verdim', postSub: 'Verilen borç olarak kasadan düşer', payPost: 'Kasaya gelir olarak ekle', payPostSub: 'Alacak tahsilatı olarak kasaya girer' },
    borc: { name: 'Borç', plural: 'Borçlarım', sub: 'benim borcum', pay: 'Öde', paid: 'Ödendi', post: 'Para kasama girdi', postSub: 'Alınan borç olarak kasaya eklenir', payPost: 'Kasadan harcama olarak düş', payPostSub: 'Borç ödemesi olarak kasadan düşer' },
  };
  const ST_NAME = { late: 'Gecikti', soon: 'Yaklaştı', open: 'Açık', closed: 'Kapandı' };
  const debtById = id => state.data.debts.find(x => x.id === id);
  const fmtDebt = (units, dbt) => PA.fmtAmount(units, dbt.unit);
  function debtTlLine(units, dbt) {
    if (dbt.unit === 'TRY') return '';
    const tl = PA.debtTl(dbt, units, currentRates());
    return tl == null ? 'kur yok' : `≈ ${C.fmtMoney(tl)}`;
  }
  function dueText(nd) {
    if (!nd) return '';
    const d = nd.days;
    const when = d < 0 ? `${-d} gün gecikti` : d === 0 ? 'bugün' : d === 1 ? 'yarın' : d <= 30 ? `${d} gün sonra` : C.fmtDay(nd.date, nd.date.slice(0, 4) !== state.today.slice(0, 4));
    return nd.of > 1 ? `${nd.index}/${nd.of}. taksit ${when}` : `vade ${when}`;
  }
  const initial = s => (String(s || '?').trim()[0] || '?').toLocaleUpperCase('tr');

  /* ---------- Kasa'daki kart ---------- */
  function debtCard() {
    const list = state.data.debts;
    const r = currentRates();
    if (list.some(x => x.unit !== 'TRY' && !PA.isClosed(x))) refreshRatesSoon();
    const t = PA.totals(list, r, state.today);
    const open = list.filter(x => !PA.isClosed(x));
    const next = open.map(x => ({ x, nd: PA.nextDue(x, state.today) })).filter(o => o.nd && o.nd.days <= 7).sort((a, b) => a.nd.days - b.nd.days).slice(0, 3);
    const tiles = `<div class="debt-tiles">
        <button class="debt-tile alacak" data-action="debt-list" data-kind="alacak"><span class="muted">Alacaklarım</span><b class="num">${t.nAlacak ? C.fmtMoney(t.alacak) : '—'}</b><small>${t.nAlacak ? `${t.nAlacak} kayıt` : 'yok'}</small></button>
        <button class="debt-tile borc" data-action="debt-list" data-kind="borc"><span class="muted">Borçlarım</span><b class="num">${t.nBorc ? C.fmtMoney(t.borc) : '—'}</b><small>${t.nBorc ? `${t.nBorc} kayıt` : 'yok'}</small></button>
      </div>`;
    const rows = next.map(o => debtRow(o.x, true)).join('');
    const empty = !list.length ? '<p class="empty">Kime borç verdin, kime borçlusun? Burada takip et; tahsil edince ya da ödeyince kasaya kendiliğinden işlensin.</p>' : '';
    return `<section class="card" id="debts"><div class="section-head"><h2>Borç ve alacak</h2>${list.length ? '<button class="link-btn" data-action="debt-list">Tümü</button>' : icon('hand', 20)}</div>
      ${list.length ? tiles : ''}${t.missing ? '<p class="hint">Dövizli kayıtların TL karşılığı için kur bekleniyor.</p>' : ''}
      ${rows ? `<div class="mini-head">Yaklaşan vadeler</div>${rows}` : ''}${empty}
      <div class="btn-row"><button class="btn" data-action="debt-new" data-kind="alacak">${icon('plus', 18)} Alacak</button><button class="btn" data-action="debt-new" data-kind="borc">${icon('plus', 18)} Borç</button></div></section>`;
  }
  function debtRow(dbt, compact) {
    const st = PA.statusOf(dbt, state.today);
    const left = PA.leftOf(dbt);
    const nd = PA.nextDue(dbt, state.today);
    const pct = Math.min(100, Math.round(PA.paidOf(dbt) / dbt.amount * 100));
    const tl = debtTlLine(left, dbt);
    const sub = st === 'closed'
      ? (left > 0 ? `Kapatıldı · ${fmtDebt(left, dbt)} takip edilmiyor` : `Tamamı ${DEBT_KIND[dbt.kind].paid.toLocaleLowerCase('tr')}`)
      : [PA.paidOf(dbt) ? `${fmtDebt(dbt.amount, dbt)} toplam` : '', dueText(nd)].filter(Boolean).join(' · ') || C.fmtDay(dbt.date, true);
    return `<button class="debt-row ${dbt.kind}${st === 'closed' ? ' closed' : ''}" data-action="debt-open" data-id="${esc(dbt.id)}">
      <span class="debt-av" aria-hidden="true">${esc(initial(dbt.who))}</span>
      <span class="grow"><b>${esc(dbt.who)}</b><small>${esc(sub)}</small>${!compact && st !== 'closed' && pct > 0 ? `<span class="bar debt-bar"><span style="width:${pct}%"></span></span>` : ''}</span>
      <span class="debt-amt"><b class="num">${esc(fmtDebt(st === 'closed' ? dbt.amount : left, dbt))}</b>${tl && st !== 'closed' ? `<small>${esc(tl)}</small>` : ''}${st === 'late' || st === 'soon' ? `<small class="st-chip ${st}">${ST_NAME[st]}</small>` : ''}</span>
    </button>`;
  }

  /* ---------- Liste sayfası ---------- */
  function renderDebtPage() {
    const kind = state.debtView === 'borc' ? 'borc' : 'alacak';
    const r = currentRates();
    const t = PA.totals(state.data.debts, r, state.today);
    const closedOn = !!state.debtClosed;
    const all = state.data.debts.filter(x => x.kind === kind);
    const list = all.filter(x => PA.isClosed(x) === closedOn)
      .sort((a, b) => {
        const na = PA.nextDue(a, state.today);
        const nb = PA.nextDue(b, state.today);
        return (na ? na.days : 1e6) - (nb ? nb.days : 1e6) || b.date.localeCompare(a.date);
      });
    const nClosed = all.filter(x => PA.isClosed(x)).length;
    const seg = ['alacak', 'borc'].map(k => {
      const on = k === kind;
      return `<button type="button" class="${on ? 'sel' : ''}" data-action="debt-kind" data-kind="${k}" role="tab" aria-selected="${on}">${DEBT_KIND[k].plural}<small class="num">${C.fmtMoney(t[k])}</small></button>`;
    }).join('');
    return `<button class="back" data-action="debt-back">${icon('back', 22)} Kasa</button>
      <h1 class="page-title">Borç ve alacak</h1>
      <div class="seg-inline wide debt-seg" role="tablist" aria-label="Tür">${seg}</div>
      <section class="card" id="debt-list">
        <div class="section-head"><h2>${closedOn ? 'Kapananlar' : DEBT_KIND[kind].plural}</h2>${nClosed || closedOn ? `<button class="link-btn" data-action="debt-closed">${closedOn ? 'Açıklar' : `Kapananlar (${nClosed})`}</button>` : ''}</div>
        ${list.map(x => debtRow(x, false)).join('') || `<p class="empty">${closedOn ? 'Kapanan kayıt yok.' : kind === 'alacak' ? 'Açık alacağın yok.' : 'Açık borcun yok.'}</p>`}
        ${closedOn ? '' : `<button class="btn primary block" data-action="debt-new" data-kind="${kind}">${icon('plus', 18)} ${kind === 'alacak' ? 'Alacak ekle' : 'Borç ekle'}</button>`}
      </section>
      ${t.missing ? '<p class="hint center">Dövizli kayıtların TL karşılığı için kur bekleniyor.</p>' : '<p class="hint center">Dövizli ve altınlı kayıtların TL karşılığı güncel kurla hesaplanır: alacak alış, borç satış kuruyla.</p>'}`;
  }

  /* ---------- Ayrıntı ---------- */
  function openDebt(id) {
    const dbt = debtById(id);
    if (!dbt) return;
    const K0 = DEBT_KIND[dbt.kind];
    const st = PA.statusOf(dbt, state.today);
    const left = PA.leftOf(dbt);
    const paid = PA.paidOf(dbt);
    const pct = Math.min(100, Math.round(paid / dbt.amount * 100));
    const nd = PA.nextDue(dbt, state.today);
    const sch = PA.schedule(dbt);
    let cum = paid;
    const plan = dbt.plan ? sch.map((it, i) => {
      const got = Math.min(it.amount, cum);
      cum = Math.max(0, cum - it.amount);
      const done = got >= it.amount;
      const late = !done && it.date < state.today;
      return `<div class="food-line debt-inst${done ? ' done' : ''}${late ? ' late' : ''}"><span>${i + 1}. ${esc(C.fmtDay(it.date, true))}${late ? ' · gecikti' : ''}</span><span>${done ? `${icon('check', 14)} ` : got ? `${esc(fmtDebt(got, dbt))} / ` : ''}${esc(fmtDebt(it.amount, dbt))}</span></div>`;
    }).join('') : '';
    const kasaRec = kid => state.data.expenses.find(e => e.id === kid) || state.data.incomes.find(i => i.id === kid);
    const pays = dbt.pays.slice().reverse().map(p => `<div class="debt-pay"><span class="grow"><b>${esc(fmtDebt(p.amount, dbt))}</b><small>${esc(C.fmtDay(p.date, true))}${p.tl && dbt.unit !== 'TRY' ? ` · ${C.fmtMoney(p.tl)}` : ''}${p.kasaId && kasaRec(p.kasaId) ? ' · kasaya işlendi' : ''}${p.note ? ` · ${esc(p.note)}` : ''}</small></span>
        <button class="icon-btn sm" data-action="debt-pay-del" data-id="${esc(dbt.id)}" data-pay="${esc(p.id)}" aria-label="Ödemeyi sil">${icon('trash', 14)}</button></div>`).join('');
    const posted = dbt.posted && kasaRec(dbt.posted.kasaId) ? `<div class="food-line"><span>${dbt.kind === 'alacak' ? 'Kasadan verildi' : 'Kasaya girdi'}</span><span>${C.fmtMoney(dbt.posted.tl)}</span></div>` : '';
    const wa = dbt.kind === 'alacak' && st !== 'closed'
      ? `<a class="btn block wa-btn" href="${esc(PA.waLink(dbt, PA.whatsappText(dbt, state.today)))}" target="_blank" rel="noopener noreferrer">${icon('whatsapp', 18)} WhatsApp'tan hatırlat</a>` : '';
    state.sheet = { kind: 'debt', id: dbt.id };
    const html = sheetHead(dbt.who)
      + `<div class="debt-hero ${dbt.kind}">
          <span class="debt-kind">${esc(K0.name)} · ${esc(K0.sub)}</span>
          <div class="big num">${esc(fmtDebt(st === 'closed' && !left ? dbt.amount : left, dbt))}</div>
          <div class="muted">${st === 'closed' ? (left ? 'Kapatıldı, kalan takip edilmiyor' : `Tamamı ${K0.paid.toLocaleLowerCase('tr')}`) : `kalan${paid ? ` · ${esc(fmtDebt(paid, dbt))} ${K0.paid.toLocaleLowerCase('tr')}` : ''}`}${dbt.unit !== 'TRY' && left && st !== 'closed' ? ` · ${esc(debtTlLine(left, dbt))}` : ''}</div>
          ${paid ? `<span class="bar goal-bar"><span style="width:${pct}%;background:${st === 'closed' ? 'var(--success)' : 'var(--highlight)'}"></span></span>` : ''}
          ${nd ? `<div class="debt-next ${st}">${esc(dueText(nd))} · ${esc(fmtDebt(nd.amount, dbt))}</div>` : ''}
        </div>
        <div class="food-line"><span>Tarih</span><span>${esc(C.fmtDay(dbt.date, true))}</span></div>
        <div class="food-line"><span>Toplam</span><span>${esc(fmtDebt(dbt.amount, dbt))}</span></div>
        ${dbt.due && !dbt.plan ? `<div class="food-line"><span>Vade</span><span>${esc(C.fmtDay(dbt.due, true))}</span></div>` : ''}
        ${posted}
        ${dbt.note ? `<p class="hint debt-note">${esc(dbt.note)}</p>` : ''}
        ${plan ? `<div class="mini-head">Taksitler · ${dbt.plan.n} × ${dbt.plan.step === 'hafta' ? 'haftalık' : 'aylık'}</div>${plan}` : ''}
        ${pays ? `<div class="mini-head">${dbt.kind === 'alacak' ? 'Tahsilatlar' : 'Ödemeler'}</div>${pays}` : ''}
        ${st !== 'closed' ? `<button class="btn primary block" data-action="debt-pay" data-id="${esc(dbt.id)}">${icon(dbt.kind === 'alacak' ? 'coins' : 'wallet', 18)} ${K0.pay}</button>` : ''}
        ${wa}
        <div class="btn-row"><button class="btn" data-action="debt-edit" data-id="${esc(dbt.id)}">${icon('pencil', 16)} Düzenle</button>${st === 'closed'
          ? (left ? `<button class="btn" data-action="debt-reopen" data-id="${esc(dbt.id)}">Yeniden aç</button>` : '')
          : `<button class="btn" data-action="debt-close" data-id="${esc(dbt.id)}">Kapat</button>`}</div>`;
    sheetSet(html);
  }

  /* ---------- Ekle / düzenle ---------- */
  function unitOptions(sel) {
    const watch = fxWatch();
    const opt = c => `<option value="${c}"${c === sel ? ' selected' : ''}>${esc(c === 'TRY' ? '₺ TL' : `${C.FX[c].kind === 'cur' ? c : C.FX[c].name}`)}</option>`;
    const rest = C.FX_LIST.filter(f => !watch.includes(f.code));
    return opt('TRY') + (watch.length ? `<optgroup label="Listem">${watch.map(opt).join('')}</optgroup>` : '')
      + Object.keys(FX_KIND_NAME).map(k => { const l = rest.filter(f => f.kind === k); return l.length ? `<optgroup label="${FX_KIND_NAME[k]}">${l.map(f => opt(f.code)).join('')}</optgroup>` : ''; }).join('');
  }
  function openDebtForm(id, kind, pre) {
    const dbt = id ? debtById(id) : null;
    const k = dbt ? dbt.kind : kind === 'borc' ? 'borc' : 'alacak';
    const p = pre || {};
    const unit = dbt ? dbt.unit : p.unit || 'TRY';
    const plan = dbt && dbt.plan;
    const names = Array.from(new Set(state.data.debts.map(x => x.who))).slice(0, 40);
    const postPref = uiPrefs().debtPost;
    state.sheet = { kind: 'debt-form', id: dbt ? dbt.id : null, dk: k, plan: !!plan, step: plan ? plan.step : 'ay', locked: !!(dbt && dbt.pays.length) };
    const seg = dbt ? '' : `<div class="seg-inline wide" role="radiogroup" aria-label="Tür">${['alacak', 'borc'].map(x => `<button type="button" class="${x === k ? 'sel' : ''}" data-action="debt-form-kind" data-kind="${x}" role="radio" aria-checked="${x === k}">${DEBT_KIND[x].name}<small>${DEBT_KIND[x].sub}</small></button>`).join('')}</div>`;
    const nOpts = Array.from({ length: 35 }, (_, i) => i + 2).map(n => `<option value="${n}"${(plan ? plan.n : 3) === n ? ' selected' : ''}>${n} taksit</option>`).join('');
    openSheet(sheetHead(dbt ? 'Kaydı düzenle' : k === 'alacak' ? 'Alacak ekle' : 'Borç ekle')
      + seg
      + `<label class="field"><span class="field-label" id="df-who-label">${k === 'alacak' ? 'Kim borçlu?' : 'Kime borçlusun?'}</span><input id="df-who" class="text-input" maxlength="40" autocomplete="off" list="df-names" placeholder="Ad, ör. Ahmet" value="${esc(dbt ? dbt.who : p.who || '')}"></label>
        <datalist id="df-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
        <p class="err" id="err-df-who"></p>
        <span class="field-label field-gap">Tutar ve birim</span>
        <div class="debt-amount"><input id="df-amt" class="text-input num" inputmode="decimal" autocomplete="off" placeholder="ör. 500" aria-label="Tutar" value="${dbt ? esc(C.amountToInput(dbt.amount)) : p.amount ? esc(C.amountToInput(p.amount)) : ''}"${state.sheet.locked ? ' aria-describedby="df-lock"' : ''}>
          <select id="df-unit" data-change="df-unit" aria-label="Birim"${state.sheet.locked ? ' disabled' : ''}>${unitOptions(unit)}</select></div>
        <p class="err" id="err-df-amt"></p><p class="hint" id="df-tl"></p>
        ${state.sheet.locked ? '<p class="hint" id="df-lock">Ödemesi olan kaydın birimi değiştirilemez.</p>' : ''}
        <label class="field-row"><span>Tarih</span><input type="date" id="df-date" min="2000-01-01" max="2099-12-31" value="${dbt ? dbt.date : p.date || state.today}"></label>
        <label class="toggle-row"><span>Taksitli<small>Eşit taksitler; her taksitten önce hatırlatılır</small></span><input type="checkbox" class="switch" id="df-plan" data-change="df-plan"${plan ? ' checked' : ''}></label>
        <div id="df-plan-box"${plan ? '' : ' hidden'}>
          <div class="two-col"><label class="field"><span class="field-label">Taksit sayısı</span><select id="df-n" data-change="df-preview" aria-label="Taksit sayısı">${nOpts}</select></label>
          <label class="field"><span class="field-label">Sıklık</span><select id="df-step" data-change="df-preview" aria-label="Sıklık"><option value="ay"${!plan || plan.step === 'ay' ? ' selected' : ''}>Aylık</option><option value="hafta"${plan && plan.step === 'hafta' ? ' selected' : ''}>Haftalık</option></select></label></div>
          <label class="field-row"><span>İlk taksit</span><input type="date" id="df-first" data-change="df-preview" min="2000-01-01" max="2099-12-31" value="${plan ? plan.first : C.addMonths(state.today, 1)}"></label>
          <p class="hint" id="df-plan-prev"></p>
        </div>
        <label class="field-row" id="df-due-row"${plan ? ' hidden' : ''}><span>Vade (isteğe bağlı)</span><input type="date" id="df-due" min="2000-01-01" max="2099-12-31" value="${dbt && dbt.due ? dbt.due : p.due || ''}"></label>
        <label class="field" id="df-phone-row"${k === 'alacak' ? '' : ' hidden'}><span class="field-label">Telefon (WhatsApp hatırlatması için, isteğe bağlı)</span><input id="df-phone" class="text-input" inputmode="tel" autocomplete="off" placeholder="05xx xxx xx xx" value="${esc(dbt ? dbt.phone : p.phone || '')}"></label>
        <input id="df-note" class="text-input" maxlength="200" autocomplete="off" placeholder="Not (isteğe bağlı)" value="${esc(dbt ? dbt.note : p.note || '')}">
        ${dbt ? '' : `<label class="toggle-row"><span id="df-post-label">${DEBT_KIND[k].post}<small>${DEBT_KIND[k].postSub}</small></span><input type="checkbox" class="switch" id="df-post"${postPref === false ? '' : ' checked'}></label>`}
        <button class="btn primary block" data-action="debt-save">Kaydet</button>
        ${dbt ? '<button class="btn danger-text block" data-action="debt-del">Kaydı sil</button>' : ''}`,
    sheet => { debtFormPreview(); if (!dbt && !p.who) { const w = sheet.querySelector('#df-who'); if (w) w.focus(); } });
  }
  function debtFormPreview() {
    const sh = state.sheet;
    if (!sh || sh.kind !== 'debt-form') return;
    const unit = $('#df-unit').value;
    const amt = C.parseAmount($('#df-amt').value);
    const tlBox = $('#df-tl');
    if (tlBox) {
      if (unit === 'TRY' || Number.isNaN(amt)) tlBox.textContent = '';
      else {
        const tl = PA.toKurus(amt, unit, currentRates(), sh.dk === 'alacak' ? 'b' : 's');
        tlBox.textContent = tl == null ? 'Kur alınamadı; TL karşılığı ödeme sırasında yazılır.' : `Güncel kurla ≈ ${C.fmtMoney(tl)}`;
      }
    }
    const prev = $('#df-plan-prev');
    if (prev && sh.plan) {
      const n = Number($('#df-n').value);
      const first = $('#df-first').value;
      if (Number.isNaN(amt) || !C.isYmd(first)) { prev.textContent = ''; return; }
      const sch = PA.schedule({ amount: amt, plan: { n, first, step: $('#df-step').value } });
      prev.textContent = `${n} × ${PA.fmtAmount(sch[0].amount, unit)}${sch[n - 1].amount !== sch[0].amount ? ` (sonuncusu ${PA.fmtAmount(sch[n - 1].amount, unit)})` : ''} · ${C.fmtDay(sch[0].date)} – ${C.fmtDay(sch[n - 1].date, true)}`;
    }
  }
  function saveDebt() {
    const sh = state.sheet;
    const who = L.clean($('#df-who').value, 40);
    const unit = $('#df-unit').value;
    const amt = C.parseAmount($('#df-amt').value);
    const date = $('#df-date').value;
    let ok = true;
    if (!who) { setErr('err-df-who', 'Kişinin adını yaz'); ok = false; }
    if (Number.isNaN(amt) || amt <= 0) { setErr('err-df-amt', 'Tutarı yaz (ör. 500 ya da 1,5)'); ok = false; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); ok = false; }
    let plan = null;
    if (sh.plan) {
      const first = $('#df-first').value;
      if (!C.isYmd(first)) { toast('İlk taksit tarihini seç', 'warn'); ok = false; }
      else plan = { n: Number($('#df-n').value), first, step: $('#df-step').value === 'hafta' ? 'hafta' : 'ay' };
    }
    const dbt = sh.id ? debtById(sh.id) : null;
    if (ok && dbt && amt < PA.paidOf(dbt)) { setErr('err-df-amt', `Ödenen ${fmtDebt(PA.paidOf(dbt), dbt)}; tutar bundan az olamaz`); ok = false; }
    if (!ok) return;
    const due = !plan && $('#df-due').value && C.isYmd($('#df-due').value) ? $('#df-due').value : null;
    const phone = $('#df-phone') ? $('#df-phone').value.replace(/[^\d+]/g, '').slice(0, 20) : '';
    const note = L.cleanMulti($('#df-note').value, 200);
    const now = Date.now();
    let target = dbt;
    if (target) {
      Object.assign(target, { who, amount: amt, date, due, plan, phone: target.kind === 'alacak' ? phone : '', note, updatedAt: now });
      if (!sh.locked) target.unit = unit;
      if (target.closedAt && !target.manualClose && PA.leftOf(target) > 0) target.closedAt = null;
      if (!target.closedAt && PA.leftOf(target) <= 0) target.closedAt = now;
    } else {
      const post = $('#df-post');
      if (post) setUiPref('debtPost', post.checked);
      target = addDebtRecord({ kind: sh.dk, who, phone, unit, amount: amt, date, due, plan, note, post: !!(post && post.checked) });
    }
    persist();
    closeSheet();
    render();
    toast(dbt ? 'Güncellendi' : `${DEBT_KIND[target.kind].name} eklendi${target.posted ? ' · kasaya işlendi' : ''}`);
  }

  /* Yeni kayıt (pencereden ve Asistan'dan). post: verilen/alınan para kasaya işlensin mi */
  function addDebtRecord(o) {
    const now = Date.now();
    const target = { id: C.newId(), kind: o.kind, who: o.who, phone: o.kind === 'alacak' ? (o.phone || '') : '', unit: o.unit, amount: o.amount, date: o.date, due: o.due || null, plan: o.plan || null, note: o.note || '', posted: null, pays: [], closedAt: null, createdAt: now, updatedAt: now };
    state.data.debts.push(target);
    if (o.post) {
      const tl = PA.toKurus(o.amount, o.unit, currentRates(), o.kind === 'alacak' ? 's' : 'b');
      if (tl && tl > 0) {
        const kid = C.newId();
        const noteK = `${o.who} · ${o.kind === 'alacak' ? 'verilen borç' : 'alınan borç'}${o.unit !== 'TRY' ? ` · ${PA.fmtAmount(o.amount, o.unit)}` : ''}`;
        if (o.kind === 'alacak') state.data.expenses.push({ id: kid, date: o.date, cat: 'odunc', amount: tl, note: noteK.slice(0, 120), createdAt: now, debtId: target.id });
        else state.data.incomes.push({ id: kid, date: o.date, type: 'borcal', amount: tl, note: noteK.slice(0, 120), toNext: false, createdAt: now, debtId: target.id });
        target.posted = { kasaId: kid, tl };
      } else toast('Kur alınamadığı için kasaya işlenmedi', 'warn');
    }
    return target;
  }

  /* ---------- Tahsil et / öde ---------- */
  function openDebtPay(id) {
    const dbt = debtById(id);
    if (!dbt) return;
    const K0 = DEBT_KIND[dbt.kind];
    const left = PA.leftOf(dbt);
    const nd = PA.nextDue(dbt, state.today);
    const first = nd && nd.amount < left ? nd.amount : left;
    const chips = nd && nd.amount < left
      ? `<div class="chips debt-chips"><button type="button" class="chip" data-action="dp-fill" data-v="${nd.amount}">${nd.of > 1 ? `${nd.index}. taksit` : 'Vadesi gelen'} ${esc(fmtDebt(nd.amount, dbt))}</button><button type="button" class="chip" data-action="dp-fill" data-v="${left}">Tamamı ${esc(fmtDebt(left, dbt))}</button></div>` : '';
    state.sheet = { kind: 'debt-pay', id: dbt.id, tlTouched: false };
    sheetSet(sheetHead(`${K0.pay} · ${dbt.who}`)
      + `<p class="hint">Kalan ${esc(fmtDebt(left, dbt))}${dbt.unit !== 'TRY' ? ` (${esc(debtTlLine(left, dbt))})` : ''}</p>
        ${chips}
        <label class="field"><span class="field-label">Tutar${dbt.unit !== 'TRY' ? ` · ${esc(C.FX[dbt.unit].name)}` : ''}</span><input id="dp-amt" class="text-input num" inputmode="decimal" autocomplete="off" value="${esc(C.amountToInput(first))}"></label>
        <p class="err" id="err-dp-amt"></p>
        ${dbt.unit !== 'TRY' ? `<span class="field-label field-gap">TL karşılığı</span>${amountField('')}<p class="hint" id="dp-rate"></p>` : ''}
        <label class="field-row"><span>Tarih</span><input type="date" id="dp-date" min="2000-01-01" max="2099-12-31" value="${state.today}"></label>
        <input id="dp-note" class="text-input" maxlength="80" autocomplete="off" placeholder="Not (isteğe bağlı): elden, havale…">
        <label class="toggle-row"><span>${K0.payPost}<small>${K0.payPostSub}</small></span><input type="checkbox" class="switch" id="dp-post"${uiPrefs().debtPayPost === false ? '' : ' checked'}></label>
        <button class="btn primary block" data-action="debt-pay-save">${K0.pay}</button>`,
    sheet => { debtPayTl(); const a = sheet.querySelector('#dp-amt'); if (a && !isTouch()) a.select(); });
  }
  function debtPayTl() {
    const sh = state.sheet;
    if (!sh || sh.kind !== 'debt-pay') return;
    const dbt = debtById(sh.id);
    if (!dbt || dbt.unit === 'TRY') return;
    const u = C.parseAmount($('#dp-amt').value);
    const side = dbt.kind === 'alacak' ? 'b' : 's';
    const tl = Number.isNaN(u) ? null : PA.toKurus(u, dbt.unit, currentRates(), side);
    const box = $('#f-amount');
    if (box && !sh.tlTouched) { box.value = tl ? C.amountToInput(tl) : ''; fitAmount(box); }
    const rate = PA.rateOf(currentRates(), dbt.unit, side);
    const h = $('#dp-rate');
    if (h) h.textContent = rate > 0 ? `${side === 'b' ? 'Alış' : 'Satış'} kuru ${PA.fmtRate(rate)} ₺ · istersen TL'yi kendin düzelt` : 'Kur alınamadı; TL karşılığını kendin yaz.';
  }
  function saveDebtPay() {
    const sh = state.sheet;
    const dbt = debtById(sh.id);
    if (!dbt) return;
    const u = C.parseAmount($('#dp-amt').value);
    const left = PA.leftOf(dbt);
    if (Number.isNaN(u) || u <= 0) { setErr('err-dp-amt', 'Tutarı yaz'); return; }
    if (u > left) { setErr('err-dp-amt', `Kalan ${fmtDebt(left, dbt)}; fazlası girilemez`); return; }
    let tl = u;
    if (dbt.unit !== 'TRY') {
      tl = C.parseAmount($('#f-amount').value);
      if (Number.isNaN(tl) || tl <= 0) { setErr('err-amount', 'TL karşılığını yaz'); return; }
    }
    const date = C.isYmd($('#dp-date').value) ? $('#dp-date').value : state.today;
    const note = L.clean($('#dp-note').value, 80);
    const post = $('#dp-post').checked;
    setUiPref('debtPayPost', post);
    const now = Date.now();
    const pay = { id: C.newId(), date, amount: u, tl, kasaId: null, note };
    if (post) {
      const kid = C.newId();
      const n = `${dbt.who} · ${dbt.kind === 'alacak' ? 'alacak tahsilatı' : 'borç ödemesi'}${dbt.unit !== 'TRY' ? ` · ${PA.fmtAmount(u, dbt.unit)}` : ''}${note ? ` · ${note}` : ''}`.slice(0, 120);
      if (dbt.kind === 'alacak') state.data.incomes.push({ id: kid, date, type: 'tahsilat', amount: tl, note: n, toNext: false, createdAt: now, debtId: dbt.id });
      else state.data.expenses.push({ id: kid, date, cat: 'borc', amount: tl, note: n, createdAt: now, debtId: dbt.id });
      pay.kasaId = kid;
      state.flashId = kid;
    }
    dbt.pays.push(pay);
    dbt.pays.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    dbt.updatedAt = now;
    const closed = PA.leftOf(dbt) <= 0;
    if (closed) dbt.closedAt = now;
    persist();
    render();
    openDebt(dbt.id);
    toast(closed ? `${dbt.kind === 'alacak' ? 'Alacağın tamamı tahsil edildi' : 'Borcun tamamı ödendi'}, kayıt kapandı${post ? ' · kasaya işlendi' : ''}` : `${DEBT_KIND[dbt.kind].paid}: ${fmtDebt(u, dbt)}${post ? ' · kasaya işlendi' : ''}`);
  }
  async function deleteDebtPay(id, pid) {
    const dbt = debtById(id);
    const p = dbt && dbt.pays.find(x => x.id === pid);
    if (!p) return;
    const linked = p.kasaId && (state.data.expenses.some(e => e.id === p.kasaId) || state.data.incomes.some(i => i.id === p.kasaId));
    const ok = await askConfirm({ title: 'Ödeme silinsin mi?', text: linked ? 'Kasaya işlenen hareket de silinir.' : '', ok: 'Sil', danger: true });
    if (!ok) return;
    dbt.pays = dbt.pays.filter(x => x !== p);
    if (linked) {
      state.data.expenses = state.data.expenses.filter(e => e.id !== p.kasaId);
      state.data.incomes = state.data.incomes.filter(i => i.id !== p.kasaId);
    }
    if (dbt.closedAt && PA.leftOf(dbt) > 0 && !dbt.manualClose) dbt.closedAt = null;
    dbt.updatedAt = Date.now();
    persist();
    render();
    openDebt(dbt.id);
    toast('Ödeme silindi');
  }
  async function deleteDebt() {
    const dbt = debtById(state.sheet && state.sheet.id);
    if (!dbt) return;
    const linked = [dbt.posted && dbt.posted.kasaId].concat(dbt.pays.map(p => p.kasaId)).filter(Boolean);
    const n = linked.filter(k => state.data.expenses.some(e => e.id === k) || state.data.incomes.some(i => i.id === k)).length;
    const ok = await askConfirm({ title: `${dbt.who} kaydı silinsin mi?`, text: n ? `Kasaya işlenmiş ${n} hareket yerinde kalır; istersen Kasa'dan ayrıca silebilirsin.` : 'Bu kayıt ve ödemeleri silinir.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.debts = state.data.debts.filter(x => x !== dbt);
    persist();
    closeSheet();
    render();
    toast('Kayıt silindi');
  }

  /* ---------- Bugün ve Ajanda için ---------- */
  function debtDueRows(days) {
    return PA.debtAgenda(state.data, C.addDays(state.today, -60), C.addDays(state.today, days), state.today)
      .map(x => ({ d: C.daysBetween(state.today, x.date), html: `<button class="ag-row" data-action="debt-open" data-id="${esc(x.debt.id)}"><span class="ag-ico k-borc">${icon('hand', 18)}</span><span class="grow"><b>${esc(x.debt.who)} · ${esc(fmtDebt(x.amount, x.debt))}</b><small>${esc(x.debt.kind === 'alacak' ? 'Alacak' : 'Borç ödemesi')}${x.of > 1 ? ` · ${x.index}/${x.of}. taksit` : ''}</small></span><span class="countdown${x.late ? ' late' : ''}">${x.late ? 'gecikti' : C.daysBetween(state.today, x.date) === 0 ? 'bugün' : C.daysBetween(state.today, x.date) === 1 ? 'yarın' : `${C.daysBetween(state.today, x.date)} gün`}</span></button>` }));
  }

  Object.assign(ACT, {
    'debt-list': el => {
      const kind = el.dataset.kind || state.debtView || 'alacak';
      closeSheet();
      if (state.tab !== 'kasa') { go('kasa'); state.debtView = kind; state.debtClosed = false; render(); window.scrollTo(0, 0); return; }
      state.kasaScroll = window.scrollY;
      pushPage(() => { state.debtView = kind; state.debtClosed = false; });
    },
    'debt-back': () => popPage(() => { state.debtView = null; state.debtClosed = false; }, state.kasaScroll),
    'debt-kind': el => { state.debtView = el.dataset.kind; state.debtClosed = false; render(); },
    'debt-closed': () => { state.debtClosed = !state.debtClosed; render(); },
    'debt-new': el => openDebtForm(null, el.dataset.kind),
    'debt-open': el => openDebt(el.dataset.id),
    'debt-edit': el => openDebtForm(el.dataset.id),
    'debt-save': () => saveDebt(),
    'debt-del': () => deleteDebt(),
    'debt-form-kind': el => {
      const k = el.dataset.kind;
      state.sheet.dk = k;
      el.parentElement.querySelectorAll('button').forEach(b => { const on = b === el; b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); });
      const lab = $('#df-who-label');
      if (lab) lab.textContent = k === 'alacak' ? 'Kim borçlu?' : 'Kime borçlusun?';
      const ph = $('#df-phone-row');
      if (ph) ph.hidden = k !== 'alacak';
      const pl = $('#df-post-label');
      if (pl) pl.innerHTML = `${DEBT_KIND[k].post}<small>${DEBT_KIND[k].postSub}</small>`;
      const h = document.querySelector('#sheet-root .sheet-head h2');
      if (h) h.textContent = k === 'alacak' ? 'Alacak ekle' : 'Borç ekle';
      debtFormPreview();
    },
    'debt-pay': el => openDebtPay(el.dataset.id),
    'debt-pay-save': () => saveDebtPay(),
    'debt-pay-del': el => deleteDebtPay(el.dataset.id, el.dataset.pay),
    'dp-fill': el => { const a = $('#dp-amt'); if (a) { a.value = C.amountToInput(Number(el.dataset.v)); setErr('err-dp-amt', ''); debtPayTl(); } },
    'debt-close': async el => {
      const dbt = debtById(el.dataset.id);
      if (!dbt) return;
      const ok = await askConfirm({ title: 'Kayıt kapatılsın mı?', text: `Kalan ${fmtDebt(PA.leftOf(dbt), dbt)} artık takip edilmez ve hatırlatılmaz. İstersen sonra yeniden açarsın.`, ok: 'Kapat' });
      if (!ok) return;
      dbt.closedAt = Date.now();
      dbt.manualClose = true;
      dbt.updatedAt = Date.now();
      persist();
      render();
      openDebt(dbt.id);
    },
    'debt-reopen': el => {
      const dbt = debtById(el.dataset.id);
      if (!dbt) return;
      dbt.closedAt = null;
      delete dbt.manualClose;
      dbt.updatedAt = Date.now();
      persist();
      render();
      openDebt(dbt.id);
    },
  });
  Object.assign(CHANGE, {
    'df-unit': () => debtFormPreview(),
    'df-preview': () => debtFormPreview(),
    'df-plan': el => {
      state.sheet.plan = el.checked;
      const box = $('#df-plan-box');
      if (box) box.hidden = !el.checked;
      const due = $('#df-due-row');
      if (due) due.hidden = el.checked;
      debtFormPreview();
    },
  });
  Object.assign(INPUT, {
    'df-amt': () => { setErr('err-df-amt', ''); debtFormPreview(); },
    'df-who': () => setErr('err-df-who', ''),
    'dp-amt': () => { setErr('err-dp-amt', ''); debtPayTl(); },
  });
  document.addEventListener('input', e => {
    if (state.sheet && state.sheet.kind === 'debt-pay' && e.target && e.target.id === 'f-amount') state.sheet.tlTouched = e.target.value.trim() !== '';
  });
