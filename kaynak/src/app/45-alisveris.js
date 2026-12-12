  /* ================= ALIŞVERİŞ ================= */
  function renderShop() {
    const items = state.data.shop;
    const open = items.filter(i => !i.done).length;
    const done = items.length - open;
    const sub = items.length ? (open ? `${open} ürün listede${done ? ` · ${done} alındı` : ''}` : 'Hepsi alındı') : 'Market listeni burada tut';
    return topbar('Alışveriş', sub) + shopListCard();
  }
  function shopListCard() {
    const items = state.data.shop;
    const open = items.filter(i => !i.done).sort((a, b) => a.createdAt - b.createdAt);
    const done = items.filter(i => i.done).sort((a, b) => a.createdAt - b.createdAt);
    const freq = L.frequentShop(state.data, 10);
    const row = it => `<div class="shop-row${it.done ? ' done' : ''}">
      <button class="check${it.done ? ' on' : ''}" data-action="shop-toggle" data-id="${esc(it.id)}" aria-pressed="${it.done}" aria-label="${esc(it.name)}">${icon('check', 16)}</button>
      <span class="grow">${esc(it.name)}</span>
      <button class="icon-btn sm" data-action="shop-del" data-id="${esc(it.id)}" aria-label="Sil">${icon('x')}</button>
    </div>`;
    return `<section class="card" id="shop">
      <div class="quick-add"><input id="shop-quick" class="text-input" maxlength="300" autocomplete="off" enterkeyhint="done" placeholder="Süt, ekmek, yumurta…"><button class="icon-btn lg" data-action="shop-add" aria-label="Ekle">${icon('plus', 22)}</button></div>
      <p class="hint">Virgülle ayırarak birden çok ürün yazabilirsin. Aldıkça işaretle.</p>
      ${freq.length ? `<div class="mini-head">Sık aldıkların</div><div class="chips">${freq.map(f => `<button class="chip-food" data-action="shop-freq" data-name="${esc(f.name)}">${icon('plus', 14)}${esc(f.name)}</button>`).join('')}</div>` : ''}
      ${open.map(row).join('')}
      ${done.length ? `<div class="mini-head">Alınanlar</div>${done.map(row).join('')}` : ''}
      ${!items.length ? '<p class="empty">Liste boş. Eksikleri yazdıkça buraya eklenir; markette aldıkça işaretlersin.</p>' : ''}
      ${done.length ? `<button class="btn primary block" data-action="shop-finish">${icon('check', 18)} Alışverişi bitir (${done.length})</button>` : ''}
      ${items.length ? '<button class="link-btn block-link" data-action="shop-clear">Listeyi temizle</button>' : ''}
    </section>`;
  }
  function addShop(text) {
    const names = L.parseShop(text);
    if (!names.length) return 0;
    const have = new Set(state.data.shop.filter(i => !i.done).map(i => L.key(i.name)));
    let added = 0;
    const now = Date.now();
    for (const name of names) {
      if (have.has(L.key(name)) || state.data.shop.length >= 200) continue;
      state.data.shop.push({ id: C.newId(), name, done: false, createdAt: now + added });
      added++;
    }
    persist();
    return added;
  }
  function shopAddFromInput() {
    const input = $('#shop-quick');
    if (!input) return;
    if (!input.value.trim()) { input.focus(); return; }
    const n = addShop(input.value);
    render();
    const again = $('#shop-quick');
    if (again) again.focus();
    toast(n ? (n === 1 ? 'Listeye eklendi' : `${n} ürün eklendi`) : 'Bunlar zaten listede');
  }
  function openShopFinish() {
    const done = state.data.shop.filter(i => i.done);
    if (!done.length) return;
    const first = C.CAT.evyemek && !C.CAT.evyemek.deleted ? 'evyemek' : C.ACTIVE_CATS[0].id;
    state.sheet = { kind: 'shop-finish', cat: first };
    const cats = catGridHtml(first, 'pick-cat', true);
    openSheet(sheetHead('Alışverişi bitir')
      + `<p class="hint">Alınanlar: ${esc(done.map(i => i.name).join(', '))}</p>
         <span class="field-label field-gap">Ödediğin tutar</span>${amountField('')}
         <div class="cat-grid">${cats}</div>
         ${dateRow(state.today)}
         <button class="btn primary block" data-action="shop-finish-save">Kasa'ya harcama olarak ekle</button>
         <button class="btn block" data-action="shop-finish-skip">Harcama eklemeden listeden kaldır</button>`,
    sheet => sheet.querySelector('#f-amount').focus());
  }
  function finishShop(withExpense) {
    const done = state.data.shop.filter(i => i.done);
    const names = done.map(i => i.name);
    let amount = 0;
    let date = state.today;
    const cat = (state.sheet && state.sheet.cat) || 'evyemek';
    if (withExpense) {
      amount = C.parseAmount($('#f-amount').value);
      date = $('#f-date').value;
      if (isNaN(amount)) { setErr('err-amount', 'Ödediğin tutarı yaz (ör. 845,50)'); return; }
      if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
      state.data.expenses.push({ id: C.newId(), date, cat, amount, note: L.shopNote(names), createdAt: Date.now() });
    }
    L.bumpFreq(state.data, names, Date.now());
    state.data.shop = state.data.shop.filter(i => !i.done);
    persist();
    closeSheet();
    render();
    toast(withExpense ? `${C.fmtMoney(amount)} Kasa'ya ${C.CAT[cat].name} olarak eklendi` : `${names.length} ürün listeden kaldırıldı`);
  }

  Object.assign(ACT, {
    'shop-add': () => shopAddFromInput(),
    'shop-freq': el => { addShop(el.dataset.name); render(); },
    'shop-toggle': el => {
      const it = state.data.shop.find(i => i.id === el.dataset.id);
      if (!it) return;
      it.done = !it.done;
      persist();
      render();
    },
    'shop-del': el => {
      const idx = state.data.shop.findIndex(i => i.id === el.dataset.id);
      if (idx < 0) return;
      const [it] = state.data.shop.splice(idx, 1);
      persist();
      render();
      toast(`${it.name} silindi`, null, { label: 'Geri al', run: () => { state.data.shop.splice(Math.min(idx, state.data.shop.length), 0, it); persist(); render(); } });
    },
    'shop-finish': () => openShopFinish(),
    'shop-finish-save': () => finishShop(true),
    'shop-finish-skip': () => finishShop(false),
    'shop-clear': async () => {
      const ok = await askConfirm({ title: 'Liste temizlensin mi?', text: 'Listedeki bütün ürünler silinir.', ok: 'Temizle', danger: true });
      if (!ok) return;
      const old = state.data.shop;
      state.data.shop = [];
      persist();
      render();
      toast('Liste temizlendi', null, { label: 'Geri al', run: () => { state.data.shop = old; persist(); render(); } });
    },
  });
  Object.assign(ENTER, { 'shop-quick': () => shopAddFromInput() });

