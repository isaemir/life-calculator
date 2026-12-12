  /* ================= DÖVİZ: canlı kurlar, çevirici, 30 günlük grafik, kur alarmı =================
     İzleme listesi, Bugün şeridi ve alarmlar uygulama verisindedir (eşitlenir); kur geçmişi ve
     grafik serileri yalnız bu cihazda (localStorage). Sekme açıkken kurlar dakikada bir yenilenir. */
  const FX_HIST_KEY = 'lc.fx.hist.v1';
  const FX_SER_KEY = 'lc.fx.series.v1';
  const FX_KIND_NAME = { cur: 'Döviz', gold: 'Altın', metal: 'Madenler', kripto: 'Kripto' };
  const fxWatch = () => (state.data.fx.watch ? state.data.fx.watch.split(',') : []);
  const fxStripCodes = () => (state.data.fx.strip ? state.data.fx.strip.split(',') : []);
  const fxName = code => (code === 'TRY' ? 'Türk Lirası' : (C.FX[code] || {}).name || code);
  const fxShort = code => { const f = C.FX[code]; return !f ? code : f.kind === 'cur' ? code : code === 'XAU' ? 'Gram altın' : f.name.replace(/ Altını?$/, ''); };
  const fxUnitWord = f => (f.kind === 'cur' ? f.name : f.sym.startsWith('g') ? 'gram' : 'adet');
  function fxHist() { try { return JSON.parse(localStorage.getItem(FX_HIST_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function fxSaveHist(r) {
    if (!state.data || !r || !r.items) return;
    const codes = new Set(fxWatch().concat(fxStripCodes(), ['USD', 'EUR', 'XAU'], state.data.fx.alarms.map(a => a.code)));
    const h = PA.histAdd(fxHist(), r.items, C.todayStr(new Date(r.at)), Array.from(codes));
    try { localStorage.setItem(FX_HIST_KEY, JSON.stringify(h)); } catch (e) { /* yer yok: geçmiş tutulmaz */ }
  }
  const SRC_NAME = { Truncgil: 'Truncgil', Coinbase: 'Coinbase', ECB: 'Avrupa Merkez Bankası', xaus: 'xaus', elle: 'elle girildi' };
  /* Üst satır: kaynak ve saat; eskiyse çevrimdışı uyarısı */
  function fxWhenLine(r) {
    if (!r) return 'Kurlar alınamadı';
    const old = Date.now() - r.at > 10 * 60000;
    return `${SRC_NAME[r.src] || r.src} · ${old ? 'son kurlar ' : ''}${rateTime(r)}`;
  }
  function fxChangeHtml(r, code, cls) {
    const c = PA.changeOf(r, fxHist(), code, state.today);
    if (c == null) return `<span class="${cls || 'fx-c'}"></span>`;
    const dir = c > 0.004 ? 'up' : c < -0.004 ? 'down' : 'flat';
    return `<span class="${cls || 'fx-c'} ${dir}">${dir === 'up' ? '▲' : dir === 'down' ? '▼' : ''}${esc(PA.fmtChange(c).replace(/^[+−]/, ''))}</span>`;
  }

  /* ---------- Sekme ---------- */
  function renderDoviz() {
    const r = currentRates();
    if (!r || !r.items || Date.now() - r.at > 55000) refreshRatesSoon(55000);
    const off = r && Date.now() - r.at > 10 * 60000;
    return topbar('Döviz', fxWhenLine(r))
      + (off ? `<div class="notice warn"><button class="notice-main" data-action="fx-refresh">${icon('refresh', 18)}<span>Kurlar şu an alınamıyor; ${esc(rateTime(r))} itibarıyla son kurlar gösteriliyor.</span><b>Yenile</b></button></div>` : '')
      + fxConvCard(r)
      + fxListCard(r)
      + fxAlarmCard(r)
      + `<p class="hint center fx-foot">Sekme açıkken kurlar dakikada bir yenilenir. ≈ işaretli altın çeşitleri kaynakta olmadığında gram altından yaklaşık hesaplanır.</p>`;
  }
  function fxOptions(sel) {
    const watch = fxWatch();
    const opt = c => `<option value="${c}"${c === sel ? ' selected' : ''}>${esc(c === 'TRY' ? 'TL · Türk Lirası' : `${c} · ${fxName(c)}`)}</option>`;
    const rest = C.FX_LIST.filter(f => !watch.includes(f.code));
    const groups = Object.keys(FX_KIND_NAME).map(k => {
      const list = rest.filter(f => f.kind === k);
      return list.length ? `<optgroup label="${FX_KIND_NAME[k]}">${list.map(f => opt(f.code)).join('')}</optgroup>` : '';
    }).join('');
    return opt('TRY') + `<optgroup label="Listem">${watch.map(opt).join('')}</optgroup>` + groups;
  }
  function fxConvState() {
    const p = uiPrefs().fxConv || {};
    const ok = c => c === 'TRY' || !!C.FX[c];
    return { amount: typeof p.amount === 'string' ? p.amount : '100', from: ok(p.from) ? p.from : 'USD', to: ok(p.to) ? p.to : 'TRY' };
  }
  function fxConvCard() {
    const cv = fxConvState();
    return `<section class="card" id="fx-conv"><h2>Çevirici</h2>
      <div class="fx-conv">
        <input id="fx-amt" class="text-input num" inputmode="decimal" autocomplete="off" value="${esc(cv.amount)}" aria-label="Tutar">
        <select id="fx-from" data-change="fx-conv" aria-label="Çevrilecek birim">${fxOptions(cv.from)}</select>
        <button type="button" class="icon-btn fx-swap" data-action="fx-swap" aria-label="Birimlerin yerini değiştir">${icon('swap', 18)}</button>
        <select id="fx-to" data-change="fx-conv" aria-label="Karşılık birimi">${fxOptions(cv.to)}</select>
      </div>
      <div class="fx-result num" id="fx-result" aria-live="polite">${fxConvText(cv)}</div>
      <p class="hint" id="fx-conv-hint">${esc(fxConvHint(cv))}</p></section>`;
  }
  function fxConvText(cv) {
    const r = currentRates();
    const amt = C.parseAmount(cv.amount);
    if (Number.isNaN(amt)) return '—';
    const v = PA.convert(amt / 100, cv.from, cv.to, r);
    if (!Number.isFinite(v)) return 'Kur yok';
    const approx = r && r.items && ((r.items[cv.from] && r.items[cv.from].x) || (r.items[cv.to] && r.items[cv.to].x)) ? '≈ ' : '';
    if (cv.to === 'TRY') return `${approx}${C.fmtMoney(Math.round(v * 100))}`;
    return `${approx}${esc(PA.fmtAmount(Math.round(v * 100), cv.to, C.FX[cv.to].kind === 'cur' ? 2 : null))}`;
  }
  function fxConvHint(cv) {
    const r = currentRates();
    if (cv.from === cv.to) return 'Aynı birim seçili.';
    const parts = [];
    if (cv.from !== 'TRY') parts.push(`1 ${fxShort(cv.from)} = ${PA.fmtRate(PA.rateOf(r, cv.from, 'b'))} ₺ (alış)`);
    if (cv.to !== 'TRY') parts.push(`1 ${fxShort(cv.to)} = ${PA.fmtRate(PA.rateOf(r, cv.to, 's'))} ₺ (satış)`);
    return `${parts.join(' · ')}. Bozdururken alış, alırken satış kuru kullanılır.`;
  }
  function fxConvUpdate() {
    const cv = { amount: $('#fx-amt') ? $('#fx-amt').value : '100', from: $('#fx-from') ? $('#fx-from').value : 'USD', to: $('#fx-to') ? $('#fx-to').value : 'TRY' };
    setUiPref('fxConv', cv);
    const out = $('#fx-result');
    if (out) out.innerHTML = fxConvText(cv);
    const h = $('#fx-conv-hint');
    if (h) h.textContent = fxConvHint(cv);
  }
  function fxRowHtml(r, code, edit, i, n) {
    const it = r && r.items && r.items[code];
    const f = C.FX[code];
    const name = `<span class="fx-name"><b class="fx-code">${esc(f.kind === 'cur' ? code : f.name)}</b><small>${esc(fxUnitWord(f))}</small></span>`;
    if (edit) {
      return `<div class="fx-row edit" data-code="${code}">${name}
        <span class="fx-edit-btns"><button class="icon-btn sm" data-action="fx-move" data-code="${code}" data-dir="-1" aria-label="${esc(fxName(code))} yukarı"${i === 0 ? ' disabled' : ''}>${icon('up', 16)}</button>
        <button class="icon-btn sm" data-action="fx-move" data-code="${code}" data-dir="1" aria-label="${esc(fxName(code))} aşağı"${i === n - 1 ? ' disabled' : ''}>${icon('down', 16)}</button>
        <button class="icon-btn sm danger-text" data-action="fx-remove" data-code="${code}" aria-label="${esc(fxName(code))} listeden çıkar">${icon('trash', 16)}</button></span></div>`;
    }
    const ax = it && it.x ? '≈' : '';
    return `<button class="fx-row" data-action="fx-open" data-code="${code}" aria-label="${esc(fxName(code))}">${name}
      <span class="fx-b num">${it ? ax + PA.fmtRate(it.b) : '—'}</span><span class="fx-s num">${it ? ax + PA.fmtRate(it.s) : '—'}</span>${fxChangeHtml(r, code)}</button>`;
  }
  function fxListCard(r) {
    const codes = fxWatch();
    const edit = !!state.fxEdit;
    const rows = codes.map((c, i) => fxRowHtml(r, c, edit, i, codes.length)).join('');
    return `<section class="card" id="fx-list">
      <div class="section-head"><h2>Kurlar</h2><span class="fx-head-btns">${codes.length ? `<button class="link-btn" data-action="fx-edit">${edit ? 'Bitti' : 'Düzenle'}</button>` : ''}<button class="icon-btn sm" data-action="fx-add" aria-label="Kur ekle">${icon('plus', 18)}</button></span></div>
      ${codes.length && !edit ? '<div class="fx-cols" aria-hidden="true"><span></span><span>Alış</span><span>Satış</span><span>Gün</span></div>' : ''}
      ${rows || '<p class="empty">Listen boş. Sağ üstteki + ile istediğin dövizi ya da altını ekle.</p>'}
    </section>`;
  }
  function fxAlarmRow(a, r) {
    const now = PA.rateOf(r, a.code, a.side);
    const t = a.firedAt ? new Date(a.firedAt) : null;
    const sub = a.firedAt ? `Çaldı · ${C.todayStr(t) === state.today ? '' : C.fmtDots(C.todayStr(t)) + ' '}${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
      : a.on ? `Bekliyor${now > 0 ? ` · şu an ${PA.fmtRate(now)} ₺` : ''}` : 'Kapalı';
    const ctl = a.firedAt
      ? `<button class="btn small" data-action="fx-alarm-rearm" data-id="${esc(a.id)}">Yeniden kur</button>`
      : `<input type="checkbox" class="switch" data-change="fx-alarm-on" data-id="${esc(a.id)}"${a.on ? ' checked' : ''} aria-label="${esc(PA.alarmText(a))} açık">`;
    return `<div class="fx-alarm${a.firedAt ? ' fired' : ''}"><span class="grow">${icon('bell', 18)}<span><b>${esc(PA.alarmText(a))}</b><small>${esc(sub)}</small></span></span>
      ${ctl}<button class="icon-btn sm" data-action="fx-alarm-del" data-id="${esc(a.id)}" aria-label="Alarmı sil">${icon('trash', 16)}</button></div>`;
  }
  function fxAlarmWhere() {
    const w = notifyWhere();
    return w === 'android' ? 'Kur seviyeye gelince telefona bildirim gelir; uygulama kapalıyken de yaklaşık 15 dakikada bir bakılır.'
      : w === 'desktop' ? 'Kur seviyeye gelince saatin yanındaki simgeden bildirim gelir; program açıkken birkaç dakikada bir bakılır.'
      : isIOS() ? "iPhone'da uygulama açıkken uyarır. Kapalıyken haber almak için alarmı Android ya da bilgisayardaki Life Calculator da görür (eşitleme açıksa)."
      : 'Uygulama açıkken uyarır; Android ve bilgisayar uygulamasında bildirim olarak gelir.';
  }
  function fxAlarmCard(r) {
    const list = state.data.fx.alarms.slice().sort((a, b) => (a.firedAt ? 1 : 0) - (b.firedAt ? 1 : 0) || b.createdAt - a.createdAt);
    return `<section class="card" id="fx-alarms"><div class="section-head"><h2>Kur alarmı</h2>${icon('bell', 20)}</div>
      ${list.map(a => fxAlarmRow(a, r)).join('') || '<p class="empty">Bir kur belirlediğin seviyeye gelince haber vereyim: ör. dolar 52 ₺’yi geçince ya da gram altın 6.000 ₺’nin altına inince.</p>'}
      <button class="btn block" data-action="fx-alarm-new">${icon('bell', 18)} Alarm kur</button>
      <p class="hint">${esc(fxAlarmWhere())}</p></section>`;
  }

  /* ---------- Bugün şeridi ---------- */
  function fxStrip() {
    const codes = fxStripCodes();
    if (!codes.length) return '';
    const r = currentRates();
    if (!r || !r.items || Date.now() - r.at > 5 * 60000) refreshRatesSoon(5 * 60000);
    if (!r || !r.items) return '';
    const chips = codes.map(c => {
      const it = r.items[c];
      return `<span class="fx-chip" data-code="${c}"><b>${esc(fxShort(c))}</b><span class="num">${it ? (it.x ? '≈' : '') + PA.fmtRate(it.s) : '—'}</span>${fxChangeHtml(r, c, 'fx-chip-c')}</span>`;
    }).join('');
    return `<button class="fx-strip" id="fx-strip" data-action="tab" data-tab="doviz" aria-label="Döviz sekmesine git">${chips}</button>`;
  }

  /* Kurlar yenilenince ekranı tazeler: Döviz'de listeyi ve çeviriciyi yerinde, Bugün'de şeridi */
  function fxRefreshView(changed) {
    if (!state.ready || state.quick || !changed) return;
    const r = currentRates();
    if (state.tab === 'doviz') {
      const sub = document.querySelector('#view .topbar .sub');
      if (sub) sub.textContent = fxWhenLine(r);
      const list = $('#fx-list');
      if (list && !state.fxEdit) list.outerHTML = fxListCard(r);
      const al = $('#fx-alarms');
      if (al) al.outerHTML = fxAlarmCard(r);
      if (!document.activeElement || document.activeElement.id !== 'fx-amt') fxConvUpdate();
      else { const out = $('#fx-result'); if (out) out.innerHTML = fxConvText(fxConvState()); }
      const warn = document.querySelector('#view > .notice.warn [data-action="fx-refresh"]');
      if (warn && r && Date.now() - r.at < 60000) warn.closest('.notice').remove();
    } else if (state.tab === 'bugun') {
      const s = $('#fx-strip');
      if (s) s.outerHTML = fxStrip();
      else if (!state.sheet) render();
    } else if (state.tab === 'kasa' && !state.sheet) {
      render();
    }
  }
  /* Dakikada bir (Döviz açıkken) ya da beş dakikada bir (Bugün açıkken) */
  setInterval(() => {
    if (document.hidden || !state.ready || state.quick || ratesLoading || navigator.onLine === false) return;
    if (state.ratesFailAt && Date.now() - state.ratesFailAt < 60000) return;
    const r = currentRates();
    const age = r && r.items ? Date.now() - r.at : Infinity;
    const want = state.tab === 'doviz' ? 55000 : state.tab === 'bugun' && fxStripCodes().length ? 5 * 60000 : 0;
    if (!want || age < want) return;
    loadRates(true).then(n => fxRefreshView(!!n && n !== r));
  }, 15000);

  /* Her yeni kurda: geçmişe yaz, alarmlara bak */
  function fxAfterRates(r) {
    fxSaveHist(r);
    if (!state.data || state.quick || state.memoryOnly) return;
    const due = PA.dueAlarms(state.data.fx.alarms, r);
    if (!due.length) return;
    const now = Date.now();
    for (const a of due) { a.firedAt = now; a.updatedAt = now; }
    persist();
    const text = a => `${PA.alarmText(a)} · şu an ${PA.fmtRate(PA.rateOf(r, a.code, a.side))} ₺`;
    if (notifyWhere() === 'web') for (const a of due) webNotify('Kur alarmı', text(a));
    toast(due.length === 1 ? `Kur alarmı: ${text(due[0])}` : `${due.length} kur alarmı çaldı`, 'warn');
  }
  function webNotify(title, body) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
      navigator.serviceWorker.ready.then(reg => reg.showNotification(title, { body, icon: 'icon-192.png', tag: `lc-${title}` })).catch(() => {});
    } catch (e) { /* bildirim yok */ }
  }
  /* Android ve bilgisayar programı uygulama kapalıyken de bakar */
  let fxNativeSent = '';
  function fxSyncNative() {
    if (!state.data || state.quick) return;
    const w = notifyWhere();
    if (w === 'web') return;
    const list = state.data.fx.alarms.filter(a => a.on && !a.firedAt).map(a => ({ id: a.id, code: a.code, side: a.side, op: a.op, v: a.v, text: PA.alarmText(a) }));
    const json = JSON.stringify(list);
    if (json === fxNativeSent) return;
    fxNativeSent = json;
    try {
      if (w === 'desktop') pcApi('POST', '/api/fx-alerts', list).catch(() => { fxNativeSent = ''; });
      else if (typeof window.LCAndroid.setFxAlerts === 'function') window.LCAndroid.setFxAlerts(json);
    } catch (e) { fxNativeSent = ''; }
  }
  /* Uygulama kapalıyken (Android ya da bilgisayar programı) çalan alarmları sorar */
  async function fxTakeFired() {
    if (!state.data || state.quick) return;
    let m = null;
    try {
      if (window.LCAndroid && typeof window.LCAndroid.fxFired === 'function') m = JSON.parse(window.LCAndroid.fxFired() || '{}');
      else if (window.LCDesktop) m = await pcApi('GET', '/api/fx-fired');
    } catch (e) { m = null; }
    if (!m || typeof m !== 'object') return;
    const ids = Object.keys(m);
    if (ids.length) window.LCFxFired(ids, Math.max(...ids.map(k => Number(m[k]) || 0)));
  }
  /* Uygulama kapalıyken çalan alarmlar: Android ve bilgisayar söyler, burada da işaretlenir */
  window.LCFxFired = (ids, at) => {
    if (!state.data || !Array.isArray(ids)) return;
    let n = 0;
    for (const a of state.data.fx.alarms) if (ids.includes(a.id) && !a.firedAt) { a.firedAt = Number(at) || Date.now(); a.updatedAt = Date.now(); n++; }
    if (n) { persist(); fxSyncNative(); if (!state.sheet && (state.tab === 'doviz' || state.tab === 'bugun')) render(); }
  };

  /* ---------- Ayrıntı: grafik, Bugün'de göster, alarm ---------- */
  function openFx(code) {
    const f = C.FX[code];
    if (!f) return;
    const r = currentRates();
    const it = r && r.items && r.items[code];
    const inList = fxWatch().includes(code);
    const onStrip = fxStripCodes().includes(code);
    const ax = it && it.x ? '≈ ' : '';
    state.sheet = { kind: 'fx', code };
    openSheet(sheetHead(f.name)
      + `<div class="fx-top"><div class="big num">${it ? `${ax}${PA.fmtRate(it.s)} ₺` : '—'}</div>
          <div class="muted">${it ? `Alış ${ax}${PA.fmtRate(it.b)} ₺ · Satış ${ax}${PA.fmtRate(it.s)} ₺` : 'Kur alınamadı'} ${fxChangeHtml(r, code, 'fx-c inline')}</div>
          <div class="muted small">${esc(f.kind === 'cur' ? `1 ${code}` : f.sym.startsWith('g') ? '1 gram' : '1 adet')} · ${esc(fxWhenLine(r))}</div></div>
        <div class="fx-chart" id="fx-chart"><p class="hint center">Grafik hazırlanıyor…</p></div>
        <label class="toggle-row"><span>Bugün'de göster<small>Bugün sekmesinin üstünde, en çok 4 kur</small></span><input type="checkbox" class="switch" data-change="fx-strip" data-code="${code}"${onStrip ? ' checked' : ''}></label>
        <div class="btn-row"><button class="btn primary" data-action="fx-alarm-new" data-code="${code}">${icon('bell', 18)} Alarm kur</button><button class="btn" data-action="fx-conv-set" data-code="${code}">${icon('swap', 18)} Çevir</button></div>
        ${inList ? `<button class="btn danger-text block" data-action="fx-remove" data-code="${code}">Listeden çıkar</button>` : `<button class="btn block" data-action="fx-toggle" data-code="${code}">${icon('plus', 18)} Listeme ekle</button>`}`,
    () => fxChartLoad(code));
  }
  function fxSeriesCache() { try { return JSON.parse(localStorage.getItem(FX_SER_KEY) || '{}') || {}; } catch (e) { return {}; } }
  async function fxChartLoad(code) {
    let ext = [];
    let src = '';
    if (PA.ECB_CODES.includes(code)) {
      const cache = fxSeriesCache();
      const c = cache[code];
      if (c && c.day === state.today && Array.isArray(c.list)) ext = c.list;
      else {
        try {
          const j = await getJson(`https://api.frankfurter.dev/v1/${C.addDays(state.today, -32)}..${state.today}?base=${code}&symbols=TRY`);
          ext = PA.ecbSeries(j);
          const keep = Object.fromEntries(Object.entries(cache).filter(([k, v]) => v && v.day === state.today).slice(-7));
          keep[code] = { day: state.today, list: ext };
          try { localStorage.setItem(FX_SER_KEY, JSON.stringify(keep)); } catch (e) { /* yer yok */ }
        } catch (e) { ext = c && Array.isArray(c.list) ? c.list : []; }
      }
      if (ext.length) src = 'Avrupa Merkez Bankası günlük kurları';
    }
    const r = currentRates();
    let pts = PA.series(ext, fxHist(), code, state.today, 30);
    const it = r && r.items && r.items[code];
    if (it && !it.x && it.s > 0) pts = pts.filter(p => p[0] !== state.today).concat([[state.today, it.s]]);
    if (!src) src = 'bu cihazda kaydedilen günlük kurlar';
    const box = $('#fx-chart');
    if (!box || !state.sheet || state.sheet.kind !== 'fx' || state.sheet.code !== code) return;
    if (pts.length < 2) {
      box.innerHTML = `<p class="hint center">${it && it.x ? 'Bu altın çeşidi kaynakta olmadığından geçmişi tutulmuyor.' : 'Grafik için en az iki günlük kur gerekiyor; uygulama açıldıkça bu cihaz kurları kaydeder.'}</p>`;
      return;
    }
    box.innerHTML = fxChartSvg(pts, box.clientWidth || 320) + `<p class="hint center fx-chart-src">Son 30 gün · ${esc(src)}</p>`;
    fxChartBind(box, pts);
  }
  /* Tek çizgi, ince eksen; parmak ya da fareyle gün gün okunur */
  function fxChartSvg(pts, w) {
    const h = 168;
    const pad = { l: 8, r: 58, t: 16, b: 22 };
    const vals = pts.map(p => p[1]);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi === lo) { hi *= 1.01; lo *= 0.99; }
    const span = hi - lo;
    lo -= span * 0.08;
    hi += span * 0.08;
    const x = i => pad.l + (w - pad.l - pad.r) * (pts.length === 1 ? 0.5 : i / (pts.length - 1));
    const y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - lo) / (hi - lo));
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
    const area = `${line}L${x(pts.length - 1).toFixed(1)},${h - pad.b}L${x(0).toFixed(1)},${h - pad.b}Z`;
    const first = pts[0][1];
    const last = pts[pts.length - 1][1];
    const chg = (last - first) / first * 100;
    const maxI = vals.indexOf(Math.max(...vals));
    const minI = vals.indexOf(Math.min(...vals));
    const lab = (i, above) => `<text class="fx-ax" x="${Math.min(w - 4, x(i) + 6).toFixed(1)}" y="${(y(pts[i][1]) + (above ? -6 : 14)).toFixed(1)}">${esc(PA.fmtRate(pts[i][1]))}</text>`;
    const grid = [0.25, 0.5, 0.75].map(k => `<line class="fx-grid" x1="${pad.l}" x2="${w - pad.r}" y1="${(pad.t + (h - pad.t - pad.b) * k).toFixed(1)}" y2="${(pad.t + (h - pad.t - pad.b) * k).toFixed(1)}"/>`).join('');
    return `<div class="fx-chart-head"><span class="muted">30 günde</span> <b class="${chg >= 0 ? 'up' : 'down'}">${esc(PA.fmtChange(chg))}</b></div>
      <svg class="fx-svg" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Son 30 günde ${esc(PA.fmtRate(first))} ₺'den ${esc(PA.fmtRate(last))} ₺'ye">
        ${grid}<line class="fx-base" x1="${pad.l}" x2="${w - pad.r}" y1="${h - pad.b}" y2="${h - pad.b}"/>
        <path class="fx-area" d="${area}"/><path class="fx-line" d="${line}"/>
        <circle class="fx-last" cx="${x(pts.length - 1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="4"/>
        <text class="fx-ax end" x="${(w - 4).toFixed(1)}" y="${(y(last) + 4).toFixed(1)}">${esc(PA.fmtRate(last))}</text>
        ${maxI !== pts.length - 1 ? lab(maxI, true) : ''}${minI !== pts.length - 1 && minI !== maxI ? lab(minI, false) : ''}
        <text class="fx-ax" x="${pad.l}" y="${h - 6}">${esc(C.fmtDay(pts[0][0]))}</text>
        <text class="fx-ax end" x="${(w - pad.r).toFixed(1)}" y="${h - 6}">${esc(C.fmtDay(pts[pts.length - 1][0]))}</text>
        <g class="fx-hover" style="display:none"><line class="fx-cross" y1="${pad.t}" y2="${h - pad.b}"/><circle class="fx-dot" r="5"/></g>
        <rect class="fx-hit" x="0" y="0" width="${w}" height="${h}" fill="transparent"/>
      </svg><div class="fx-tip" role="status" aria-live="polite"></div>`;
  }
  function fxChartBind(box, pts) {
    const svg = box.querySelector('.fx-svg');
    const g = box.querySelector('.fx-hover');
    const tip = box.querySelector('.fx-tip');
    if (!svg || !g) return;
    const path = svg.querySelector('.fx-line');
    const coords = path.getAttribute('d').slice(1).split('L').map(s => s.split(',').map(Number));
    const show = ev => {
      const rect = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const px = (ev.clientX - rect.left) * (vb.width / rect.width);
      let best = 0;
      for (let i = 1; i < coords.length; i++) if (Math.abs(coords[i][0] - px) < Math.abs(coords[best][0] - px)) best = i;
      const [cx, cy] = coords[best];
      g.style.display = '';
      g.querySelector('.fx-cross').setAttribute('x1', cx);
      g.querySelector('.fx-cross').setAttribute('x2', cx);
      g.querySelector('.fx-dot').setAttribute('cx', cx);
      g.querySelector('.fx-dot').setAttribute('cy', cy);
      tip.textContent = `${C.fmtDay(pts[best][0], true)} · ${PA.fmtRate(pts[best][1])} ₺`;
    };
    const hide = () => { g.style.display = 'none'; tip.textContent = ''; };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', hide);
  }

  /* ---------- Kur ekle (katalog) ---------- */
  function openFxAdd() {
    state.sheet = { kind: 'fx-add' };
    openSheet(sheetHead('Kur ekle')
      + `<input id="fx-q" class="text-input" type="search" autocomplete="off" placeholder="Ara: dolar, çeyrek, GBP…" aria-label="Kur ara">
        <div class="fx-cat" id="fx-cat">${fxCatalogHtml('')}</div>`,
    sheet => { if (!isTouch()) { const q = sheet.querySelector('#fx-q'); if (q) q.focus(); } });
  }
  function fxCatalogHtml(q) {
    const r = currentRates();
    const watch = fxWatch();
    const found = PA.findFx(q);
    const html = Object.keys(FX_KIND_NAME).map(k => {
      const list = found.filter(f => f.kind === k);
      if (!list.length) return '';
      return `<div class="mini-head">${FX_KIND_NAME[k]}</div>` + list.map(f => {
        const it = r && r.items && r.items[f.code];
        const on = watch.includes(f.code);
        return `<button class="fx-pick${on ? ' on' : ''}" data-action="fx-toggle" data-code="${f.code}" aria-pressed="${on}">
          <span class="fx-name"><b class="fx-code">${esc(f.kind === 'cur' ? f.code : f.name)}</b><small>${esc(fxUnitWord(f))}</small></span>
          <span class="num muted">${it ? `${it.x ? '≈' : ''}${PA.fmtRate(it.s)} ₺` : ''}</span>${icon(on ? 'check' : 'plus', 18)}</button>`;
      }).join('');
    }).join('');
    return html || '<p class="empty">Bulunamadı.</p>';
  }
  const isTouch = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  /* ---------- Alarm kur ---------- */
  function openFxAlarm(code) {
    const c = C.FX[code] ? code : fxWatch()[0] || 'USD';
    const r = currentRates();
    const now = PA.rateOf(r, c, 's');
    state.sheet = { kind: 'fx-alarm', code: c, side: 's', op: 'ge' };
    const opts = C.FX_LIST.map(f => `<option value="${f.code}"${f.code === c ? ' selected' : ''}>${esc(f.kind === 'cur' ? `${f.code} · ${f.name}` : f.name)}</option>`).join('');
    const perm = notifyWhere() === 'web' && 'Notification' in window && Notification.permission === 'default'
      ? `<button class="link-btn block-link" data-action="fx-notify-perm">${icon('bell', 16)} Uygulama açıkken bildirim de göster</button>` : '';
    openSheet(sheetHead('Kur alarmı')
      + `<label class="field"><span class="field-label">Kur</span><select id="fxa-code" data-change="fxa-code" aria-label="Kur">${opts}</select></label>
        <span class="field-label field-gap">Hangi fiyat</span>
        <div class="seg-inline wide" role="radiogroup" aria-label="Fiyat"><button type="button" class="sel" data-action="fxa-side" data-v="s" role="radio" aria-checked="true">Satış</button><button type="button" data-action="fxa-side" data-v="b" role="radio" aria-checked="false">Alış</button></div>
        <span class="field-label field-gap">Ne zaman</span>
        <div class="seg-inline wide" role="radiogroup" aria-label="Yön"><button type="button" class="sel" data-action="fxa-op" data-v="ge" role="radio" aria-checked="true">Yükselince (≥)</button><button type="button" data-action="fxa-op" data-v="le" role="radio" aria-checked="false">Düşünce (≤)</button></div>
        <label class="field"><span class="field-label">Seviye (₺)</span><input id="fxa-v" class="text-input num" inputmode="decimal" autocomplete="off" value="${now > 0 ? esc(PA.fmtPlain(PA.roundRate(now))) : ''}" aria-label="Seviye"></label>
        <p class="err" id="err-fxa"></p>
        <p class="hint" id="fxa-hint">${esc(fxAlarmHint())}</p>
        <button class="btn primary block" data-action="fxa-save">Alarmı kur</button>
        ${perm}
        <p class="hint">${esc(fxAlarmWhere())}</p>`,
    sheet => { const v = sheet.querySelector('#fxa-v'); if (v && !isTouch()) v.select(); });
  }
  function fxAlarmHint() {
    const sh = state.sheet;
    if (!sh || sh.kind !== 'fx-alarm') return '';
    const r = currentRates();
    const now = PA.rateOf(r, sh.code, sh.side);
    const v = $('#fxa-v') ? PA.parseRate($('#fxa-v').value) : NaN;
    const base = now > 0 ? `Şu an ${sh.side === 'b' ? 'alış' : 'satış'} ${PA.fmtRate(now)} ₺.` : 'Kur şu an alınamadı.';
    if (!(v > 0) || !(now > 0)) return base;
    const hit = sh.op === 'ge' ? now >= v : now <= v;
    if (hit) return `${base} Kur zaten bu seviyede; kaydedersen hemen çalar.`;
    return `${base} %${PA.fmtChange(Math.abs((v - now) / now * 100)).replace(/^[+−]?%/, '')} ${sh.op === 'ge' ? 'yükselmesi' : 'düşmesi'} gerekiyor.`;
  }
  function saveFxAlarm() {
    const sh = state.sheet;
    const v = PA.parseRate($('#fxa-v').value);
    if (!(v > 0) || v >= 1e9) { setErr('err-fxa', 'Seviyeyi yaz (ör. 52,50)'); return; }
    const now = Date.now();
    state.data.fx.alarms.push({ id: C.newId(), code: sh.code, side: sh.side, op: sh.op, v, on: true, firedAt: null, createdAt: now, updatedAt: now });
    persist();
    fxSyncNative();
    closeSheet();
    if (state.tab !== 'doviz') go('doviz'); else render();
    toast('Alarm kuruldu');
    const r = currentRates();
    if (r) fxAfterRates(r);
  }

  /* ---------- Olaylar ---------- */
  function fxSetWatch(list) { state.data.fx.watch = list.filter((c, i) => C.FX[c] && list.indexOf(c) === i).slice(0, 40).join(','); }
  Object.assign(ACT, {
    'fx-refresh': async () => {
      const before = currentRates();
      const r = await loadRates(true);
      const ok = r && Date.now() - r.at < 60000;
      if (state.tab === 'doviz' && !state.sheet) render();
      toast(ok ? 'Kurlar güncellendi' : 'Kurlar alınamadı; internet bağlantını kontrol et', ok ? '' : 'warn');
      return before;
    },
    'fx-open': el => openFx(el.dataset.code),
    'fx-add': () => openFxAdd(),
    'fx-edit': () => { state.fxEdit = !state.fxEdit; const l = $('#fx-list'); if (l) l.outerHTML = fxListCard(currentRates()); },
    'fx-move': el => {
      const list = fxWatch();
      const i = list.indexOf(el.dataset.code);
      const j = i + Number(el.dataset.dir);
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      fxSetWatch(list);
      persist();
      const l = $('#fx-list');
      if (l) l.outerHTML = fxListCard(currentRates());
      const b = document.querySelector(`#fx-list [data-action="fx-move"][data-code="${el.dataset.code}"][data-dir="${el.dataset.dir}"]`);
      if (b && !b.disabled) b.focus();
    },
    'fx-remove': el => {
      const code = el.dataset.code;
      fxSetWatch(fxWatch().filter(c => c !== code));
      state.data.fx.strip = fxStripCodes().filter(c => c !== code).join(',');
      persist();
      if (state.sheet && state.sheet.kind === 'fx') closeSheet();
      if (state.tab === 'doviz') { const l = $('#fx-list'); if (l) l.outerHTML = fxListCard(currentRates()); else render(); }
      toast(`${fxName(code)} listeden çıkarıldı`);
    },
    'fx-toggle': el => {
      const code = el.dataset.code;
      const list = fxWatch();
      const on = list.includes(code);
      fxSetWatch(on ? list.filter(c => c !== code) : list.concat(code));
      if (on) state.data.fx.strip = fxStripCodes().filter(c => c !== code).join(',');
      persist();
      if (state.sheet && state.sheet.kind === 'fx-add') {
        const box = $('#fx-cat');
        if (box) box.innerHTML = fxCatalogHtml($('#fx-q') ? $('#fx-q').value : '');
        const l = $('#fx-list');
        if (l) l.outerHTML = fxListCard(currentRates());
      } else if (state.sheet && state.sheet.kind === 'fx') {
        openFx(code);
        const l = $('#fx-list');
        if (l) l.outerHTML = fxListCard(currentRates());
      }
      toast(on ? `${fxName(code)} çıkarıldı` : `${fxName(code)} eklendi`);
      if (!on && (!currentRates() || !(currentRates().items || {})[code])) refreshRatesSoon(1);
    },
    'fx-swap': () => {
      const a = $('#fx-from');
      const b = $('#fx-to');
      if (!a || !b) return;
      const t = a.value;
      a.value = b.value;
      b.value = t;
      fxConvUpdate();
    },
    'fx-conv-set': el => {
      const cv = fxConvState();
      setUiPref('fxConv', { amount: cv.amount, from: el.dataset.code, to: 'TRY' });
      closeSheet();
      if (state.tab !== 'doviz') go('doviz');
      else render();
      const box = $('#fx-conv');
      if (box) box.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    },
    'fx-alarm-new': el => openFxAlarm(el.dataset.code || (state.sheet && state.sheet.code)),
    'fxa-side': el => { state.sheet.side = el.dataset.v; fxSegSel(el); const h = $('#fxa-hint'); if (h) h.textContent = fxAlarmHint(); },
    'fxa-op': el => { state.sheet.op = el.dataset.v; fxSegSel(el); const h = $('#fxa-hint'); if (h) h.textContent = fxAlarmHint(); },
    'fxa-save': () => saveFxAlarm(),
    'fx-alarm-del': async el => {
      const a = state.data.fx.alarms.find(x => x.id === el.dataset.id);
      if (!a) return;
      state.data.fx.alarms = state.data.fx.alarms.filter(x => x !== a);
      persist();
      fxSyncNative();
      render();
      toast('Alarm silindi');
    },
    'fx-alarm-rearm': el => {
      const a = state.data.fx.alarms.find(x => x.id === el.dataset.id);
      if (!a) return;
      a.firedAt = null;
      a.on = true;
      a.updatedAt = Date.now();
      persist();
      fxSyncNative();
      render();
      toast('Alarm yeniden kuruldu');
    },
    'fx-notify-perm': async () => {
      try {
        const p = await Notification.requestPermission();
        toast(p === 'granted' ? 'Uygulama açıkken kur alarmı bildirim olarak da gelir' : 'Bildirim izni verilmedi', p === 'granted' ? '' : 'warn');
      } catch (e) { toast('Bu cihaz bildirim göstermiyor', 'warn'); }
      const b = document.querySelector('[data-action="fx-notify-perm"]');
      if (b) b.remove();
    },
  });
  function fxSegSel(el) {
    el.parentElement.querySelectorAll('button').forEach(b => { const on = b === el; b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); });
  }
  Object.assign(CHANGE, {
    'fx-conv': () => fxConvUpdate(),
    'fx-strip': el => {
      const code = el.dataset.code;
      let list = fxStripCodes().filter(c => c !== code);
      if (el.checked) {
        if (list.length >= 4) { el.checked = false; toast('Bugün’de en çok 4 kur gösterilir; önce birini kaldır', 'warn'); return; }
        list = list.concat(code);
        if (!fxWatch().includes(code)) fxSetWatch(fxWatch().concat(code));
      }
      state.data.fx.strip = list.join(',');
      persist();
      toast(el.checked ? `${fxName(code)} Bugün’de görünecek` : `${fxName(code)} Bugün’den kaldırıldı`);
    },
    'fx-alarm-on': el => {
      const a = state.data.fx.alarms.find(x => x.id === el.dataset.id);
      if (!a) return;
      a.on = el.checked;
      a.updatedAt = Date.now();
      persist();
      fxSyncNative();
      render();
    },
    'fxa-code': el => {
      state.sheet.code = el.value;
      const now = PA.rateOf(currentRates(), el.value, state.sheet.side);
      const v = $('#fxa-v');
      if (v && now > 0) v.value = PA.fmtPlain(PA.roundRate(now));
      const h = $('#fxa-hint');
      if (h) h.textContent = fxAlarmHint();
    },
  });
  Object.assign(INPUT, {
    'fx-amt': () => fxConvUpdate(),
    'fx-q': el => { const box = $('#fx-cat'); if (box) box.innerHTML = fxCatalogHtml(el.value); },
    'fxa-v': () => { setErr('err-fxa', ''); const h = $('#fxa-hint'); if (h) h.textContent = fxAlarmHint(); },
  });
  Object.assign(ENTER, { 'fxa-v': () => saveFxAlarm() });
