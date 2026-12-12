  /* ---------- Altın ve döviz: kurlar ve birimli birikim ---------- */
  const RATES_KEY = 'lc.rates.v1';
  /* Kaynaklar: Truncgil (alış, satış, değişim, altın çeşitleri). Tarayıcıdan erişilemezse Coinbase (anlık orta kur,
     ons altın ve gümüş), Avrupa Merkez Bankası (günlük) ve gram altın için xaus. Bilgisayarda Truncgil program üzerinden. */
  const RATE_URLS = {
    truncgil: 'https://finans.truncgil.com/v4/today.json',
    coinbase: 'https://api.coinbase.com/v2/exchange-rates?currency=TRY',
    ecb: 'https://api.frankfurter.dev/v1/latest?base=TRY',
    gold: 'https://xaus.com/api/v1/spot?currency=TRY&unit=gram',
  };
  let ratesLoading = null;
  let httpSeq = 0;
  const httpWait = {};
  window.LCHttpDone = (id, status, body) => { const w = httpWait[id]; if (w) { delete httpWait[id]; w(status, body); } };

  function cachedRates() { try { return JSON.parse(localStorage.getItem(RATES_KEY) || 'null'); } catch (e) { return null; } }
  function currentRates() { return state.rates || cachedRates(); }
  function saveRates(r) {
    state.rates = r;
    try { localStorage.setItem(RATES_KEY, JSON.stringify(r)); } catch (e) { /* önbellek yok */ }
  }
  async function getJson(url) {
    if (window.LCAndroid && typeof window.LCAndroid.httpGet === 'function') {
      const id = `h${++httpSeq}`;
      const [status, body] = await new Promise(resolve => {
        httpWait[id] = (s, b) => resolve([s, b]);
        window.LCAndroid.httpGet(id, url);
        setTimeout(() => { if (httpWait[id]) { delete httpWait[id]; resolve([0, '']); } }, 9000);
      });
      if (status !== 200) throw new Error(`http ${status}`);
      return JSON.parse(body);
    }
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 8000);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (!res.ok) throw new Error(`http ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  async function fetchRates(cached) {
    const prev = cached && cached.items;
    let tr = null;
    try {
      const j = window.LCDesktop ? await pcApi('GET', '/api/kur') : await getJson(RATE_URLS.truncgil);
      tr = PA.fromTruncgil(j, prev);
    } catch (e) { tr = null; }
    let rest = [];
    if (!tr) {
      const got = await Promise.allSettled([getJson(RATE_URLS.coinbase), getJson(RATE_URLS.ecb), getJson(RATE_URLS.gold)]);
      const val = i => (got[i].status === 'fulfilled' ? got[i].value : null);
      rest = [PA.fromCoinbase(val(0)), PA.fromEcb(val(1)), PA.fromXaus(val(2))];
    }
    const ratios = (tr && PA.goldRatios(tr.items)) || (cached && cached.ratios) || null;
    const r = PA.combine([tr].concat(rest), ratios);
    if (!r) return null;
    r.at = Date.now();
    if (ratios) r.ratios = ratios;
    return r;
  }
  /* Kurları alır; maxAge (ms) içinde alınmışsa önbellekten verir. Alınamazsa son kurlar döner. */
  async function loadRates(force, maxAge) {
    const cached = cachedRates();
    const fresh = cached && cached.items && Date.now() - cached.at < (maxAge || 30 * 60000) && cached.src !== 'elle';
    if (!force && fresh) { state.rates = cached; return cached; }
    if (ratesLoading) return ratesLoading;
    ratesLoading = (async () => {
      let r = null;
      try { r = await fetchRates(cached); } catch (e) { r = null; }
      if (r) {
        state.ratesFailAt = 0;
        saveRates(r);
        fxAfterRates(r);
        return r;
      }
      state.ratesFailAt = Date.now();   // kendiliğinden yenileme bir dakika beklesin
      state.rates = cached;
      return cached;
    })();
    try { return await ratesLoading; } finally { ratesLoading = null; }
  }
  let ratesTimer = null;
  function refreshRatesSoon(maxAge) {
    const c = currentRates();
    if (c && c.items && Date.now() - c.at < (maxAge || 30 * 60000) && c.src !== 'elle') return;
    if (ratesTimer || ratesLoading) return;
    if (navigator.onLine === false || (state.ratesFailAt && Date.now() - state.ratesFailAt < 60000)) return;
    ratesTimer = setTimeout(async () => {
      ratesTimer = null;
      const before = currentRates();
      const r = await loadRates(true);
      if (r && r !== before && !state.sheet) fxRefreshView(true);
    }, 50);
  }
  function rateTime(r) {
    const t = new Date(r.upd && r.upd <= r.at + 60000 ? r.upd : r.at);
    const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    return C.todayStr(t) === state.today ? hm : `${C.fmtDots(C.todayStr(t))} ${hm}`;
  }
  function rateLine(unit) {
    const r = currentRates();
    const v = PA.rateOf(r, unit, 's');
    if (!r || !(v > 0)) return '';
    const f = C.FX[unit];
    const per = `1 ${f && f.kind !== 'cur' ? f.sym : unit}`;
    const approx = r.items && r.items[unit] && r.items[unit].x ? '≈ ' : '';
    return `${per} = ${approx}${C.fmtMoney(Math.round(v * 100))} · ${r.src === 'elle' ? 'elle girildi' : rateTime(r)}`;
  }

  /* Birimli hedefin ayrıntısı: al (kasadan) / sat (kasaya) */
  function openUnitGoal(g, info, moves, per) {
    const unit = g.unit;
    const f = v => PL.fmtUnits(v, unit);
    const value = goalValue(g, info);
    const gain = value - info.invested;
    const hist = moves.map(m => `<div class="food-line"><span>${esc(C.fmtDayHead(m.date, state.today))} · ${m.amount > 0 ? 'alındı' : 'satıldı'} ${esc(f(Math.abs(m.units || 0)))}</span><span>${C.fmtMoney(-m.amount, { plus: true })}</span></div>`).join('');
    const rl = rateLine(unit);
    const html = sheetHead(g.name)
      + `<div class="goal-hero">
          <div class="big">${esc(f(info.saved))}</div>
          <div class="muted">Hedef ${esc(f(g.target))}${g.targetDate ? ` · ${esc(C.fmtDayLong(g.targetDate))} ${g.targetDate.slice(0, 4)}` : ''}</div>
          ${info.saved ? `<div class="muted">Bugünkü değeri ${C.fmtMoney(value)}${info.invested && rl ? ` · <span class="${gain >= 0 ? 'good-text' : 'bad-text'}">${C.fmtMoney(gain, { plus: true })}</span>` : ''}</div>` : ''}
          <span class="bar goal-bar"><span style="width:${info.pct}%;background:${info.done ? 'var(--success)' : 'var(--highlight)'}"></span></span>
          <div class="goal-meta"><span>%${info.pct}</span><span>${esc(goalMeta(info))}</span></div>
        </div>
        <label class="field"><span class="field-label">Miktar · ${esc(PL.UNITS[unit].name)}</span><input id="gm-units" class="text-input" inputmode="decimal" autocomplete="off" placeholder="${unit === 'XAU' ? 'ör. 2,5' : 'ör. 100'}" data-input="gm-units"></label>
        <p class="err" id="err-units"></p>
        <span class="field-label field-gap">Ödenen ya da alınan TL</span>${amountField('')}
        <p class="hint center" id="gm-rate">${rl ? esc(rl) : 'Kur alınamadı; tutarı kendin yaz.'} · Kasada ${C.fmtMoney(per.balance)} var.</p>
        <div class="btn-row"><button class="btn primary" data-action="goal-deposit">${icon('plus', 18)} Aldım (kasadan)</button><button class="btn" data-action="goal-withdraw"${info.saved > 0 ? '' : ' disabled'}>${icon('minus', 18)} Sattım (kasaya)</button></div>
        <button class="link-btn block-link" data-action="rates-refresh">${icon('refresh', 16)} Kuru yenile</button>
        ${hist ? `<div class="mini-head">Hareketler</div>${hist}` : ''}
        <button class="link-btn block-link" data-action="goal-edit" data-id="${esc(g.id)}">Hedefi düzenle</button>`;
    state.sheet = { kind: 'goal', id: g.id };
    sheetSet(html, sheet => { const u = sheet.querySelector('#gm-units'); if (u) u.focus(); });
  }
  /* Miktar yazılınca TL karşılığını kurdan doldur (kullanıcı TL'yi değiştirmediyse) */
  function fillUnitTl() {
    const g = goalById(state.sheet && state.sheet.id);
    const amt = $('#f-amount');
    if (!g || !amt || state.sheet.tlTouched) return;
    const u = PL.parseUnits($('#gm-units').value);
    const v = Number.isNaN(u) ? null : PL.unitValue(u, g.unit, currentRates());
    amt.value = v ? C.amountToInput(v) : '';
    if (typeof fitAmount === 'function') fitAmount(amt);
  }
  function unitGoalMove(g, sign) {
    const units = PL.parseUnits($('#gm-units').value);
    const amount = C.parseAmount($('#f-amount').value);
    let ok = true;
    if (Number.isNaN(units) || units <= 0) { setErr('err-units', g.unit === 'XAU' ? 'Kaç gram? (ör. 2,5)' : 'Miktarı yaz (ör. 100)'); ok = false; }
    if (Number.isNaN(amount)) { setErr('err-amount', 'TL karşılığını yaz'); ok = false; }
    if (!ok) return;
    const have = C.goalUnits(state.data, g.id);
    if (sign < 0 && units > have) { setErr('err-units', `En fazla ${PL.fmtUnits(have, g.unit)} satabilirsin`); return; }
    const mid = C.newId();
    state.data.goalMoves.push({ id: mid, goalId: g.id, date: state.today, amount: sign * amount, units: sign * units, createdAt: Date.now() });
    state.flashId = mid;
    persist();
    render();
    openGoal(g.id);
    toast(sign > 0 ? `${PL.fmtUnits(units, g.unit)} alındı · kasadan ${C.fmtMoney(amount)} düştü` : `${PL.fmtUnits(units, g.unit)} satıldı · kasaya ${C.fmtMoney(amount)} girdi`);
  }

  Object.assign(ACT, {
    'rates-refresh': async () => {
      const r = await loadRates(true);
      if (state.sheet && state.sheet.kind === 'goal') openGoal(state.sheet.id);
      toast(r && Date.now() - r.at < 60000 ? 'Kur güncellendi' : 'Kur alınamadı; internet bağlantını kontrol et', r && Date.now() - r.at < 60000 ? '' : 'warn');
    },
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (!state.sheet || state.sheet.kind !== 'goal') return;
    if (t.id === 'gm-units') fillUnitTl();
    else if (t.id === 'f-amount') state.sheet.tlTouched = t.value.trim() !== '';
  });
