  /* ---------- Harcama kalemleri: yeni kalem ekleme, silme, geri getirme ----------
     Temel kalemler silinince gizlenir (settings.hiddenCats), eklenen kalemler silinince "silindi" işaretlenir.
     Eski harcamalar hiç kaybolmaz: geçmişte ve raporlarda kendi kalemiyle görünür. */

  // Seçicide gösterilecek kalemler: silinmemişler, düzenlenen kayıt silinmiş bir kalemdeyse o da
  function catChoices(selected) {
    const list = C.ACTIVE_CATS.slice();
    const cur = selected && C.CAT[selected];
    if (cur && cur.deleted) list.push(cur);
    return list;
  }
  function catGridHtml(selected, action, withNew) {
    const items = catChoices(selected).map(c => {
      const on = selected === c.id;
      return `<button type="button" class="cat-pick${on ? ' sel' : ''}" data-action="${action}" data-cat="${c.id}" aria-pressed="${on}">${icon(c.id, 22)}<span>${esc(c.name)}</span></button>`;
    }).join('');
    const add = withNew ? `<button type="button" class="cat-pick cat-new" data-action="nc-toggle" data-pick="${action}" aria-expanded="false">${icon('plus', 22)}<span>Yeni kalem</span></button>` : '';
    return items + add;
  }
  function newCatForm(pick) {
    const icons = C.CAT_ICONS.map((n, i) => `<button type="button" class="nc-icon${i === 0 ? ' sel' : ''}" data-action="nc-icon" data-icon="${n}" aria-pressed="${i === 0}" aria-label="Simge ${i + 1}">${icon(n, 22)}</button>`).join('');
    return `<div class="nc-box" id="nc-box" data-pick="${pick || ''}">
      <span class="field-label">Yeni kalem</span>
      <input id="nc-name" class="text-input" maxlength="24" autocomplete="off" enterkeyhint="done" placeholder="Kalem adı: Kira, Sağlık, Çocuk…">
      <p class="err" id="err-nc"></p>
      <span class="field-label">Simge</span>
      <div class="nc-icons">${icons}</div>
      <button type="button" class="btn primary block" data-action="nc-add">Kalemi ekle</button>
    </div>`;
  }
  const catKey = s => String(s || '').trim().toLocaleLowerCase('tr');
  function catNameTaken(name) {
    const k = catKey(name);
    return C.ACTIVE_CATS.some(c => catKey(c.name) === k);
  }
  // Yeni kalemi veriye ekler; kimliğini döndürür
  function addCategory(name, iconName) {
    const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!clean) return { error: 'Kalemin adını yaz' };
    if (catNameTaken(clean)) return { error: 'Bu adda bir kalem zaten var' };
    // Aynı adlı silinmiş kalem varsa onu geri getir (eski harcamalarıyla birleşsin)
    const old = state.data.cats.find(c => c.deleted && catKey(c.name) === catKey(clean));
    if (old) {
      old.deleted = false;
      old.icon = C.CAT_ICONS.includes(iconName) ? iconName : old.icon;
      return { id: old.id, restored: true };
    }
    const base = C.BASE_CATS.find(b => catKey(b.name) === catKey(clean));
    if (base) {
      state.data.settings.hiddenCats = state.data.settings.hiddenCats.filter(x => x !== base.id);
      return { id: base.id, restored: true };
    }
    const used = new Set(state.data.cats.map(c => c.color));
    const color = C.CAT_COLORS.find(c => !used.has(c)) || C.CAT_COLORS[state.data.cats.length % C.CAT_COLORS.length];
    const id = `k-${C.newId().replace(/-/g, '').slice(0, 10)}`;
    state.data.cats.push({ id, name: clean, icon: C.CAT_ICONS.includes(iconName) ? iconName : 'etiket', color, deleted: false, createdAt: Date.now() });
    return { id };
  }

  /* Seçicideki "Yeni kalem" düğmesi: formu açar/kapatır */
  function toggleNewCat(btn) {
    const box = $('#nc-box');
    if (box) { box.remove(); btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('sel'); return; }
    const grid = btn.closest('.cat-grid');
    if (!grid) return;
    grid.insertAdjacentHTML('afterend', newCatForm(btn.dataset.pick));
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('sel');
    const inp = $('#nc-name');
    if (inp) inp.focus();
  }
  function pickNewCatIcon(el) {
    document.querySelectorAll('#nc-box .nc-icon').forEach(b => { const on = b === el; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function submitNewCat() {
    const box = $('#nc-box');
    if (!box) return;
    const name = $('#nc-name').value;
    const sel = box.querySelector('.nc-icon.sel');
    const r = addCategory(name, sel ? sel.dataset.icon : 'etiket');
    if (r.error) { setErr('err-nc', r.error); $('#nc-name').focus(); return; }
    persist();
    C.useCats(state.data);
    const pick = box.dataset.pick;
    toast(r.restored ? `${C.CAT[r.id].name} kalemi geri geldi` : `${C.CAT[r.id].name} kalemi eklendi`);
    if (pick === 'cats-manage') { renderCatsSheet(); return; }
    // Açık sayfadaki seçiciyi yenile ve yeni kalemi seç
    box.remove();
    const grid = $('#sheet-root .cat-grid') || $('.cat-grid');
    if (state.sheet && pick !== 'qa-cat') state.sheet.cat = r.id;
    if (pick === 'qa-cat') state.qaCat = r.id;
    if (grid) grid.innerHTML = catGridHtml(r.id, pick, true);
    setErr('err-cat', '');
    if (pick === 'pick-cat') renderFuelExtra();
    if (pick === 'qa-cat') quickParse();
  }

  /* ---------- Kalemleri düzenle ---------- */
  function openCatsSheet() {
    state.sheet = { kind: 'cats' };
    openSheet(sheetHead('Harcama kalemleri') + '<div id="cats-body"></div>', () => renderCatsSheet());
  }
  function renderCatsSheet() {
    const body = $('#cats-body');
    if (!body) return;
    C.useCats(state.data);
    const used = id => state.data.expenses.some(e => e.cat === id);
    const row = (c, btn) => `<div class="cat-edit-row">${ico(c.id, true)}<span class="grow">${esc(c.name)}${c.base ? '<small>temel kalem</small>' : ''}${c.deleted && used(c.id) ? '<small>eski harcamaları duruyor</small>' : ''}</span>${btn}</div>`;
    const active = C.ACTIVE_CATS.map(c => row(c, `<button class="icon-btn cat-del-btn" data-action="cat-del" data-id="${c.id}" aria-label="${esc(c.name)} kalemini sil">${icon('trash', 18)}</button>`)).join('');
    const gone = C.EXPENSE_CATS.filter(c => c.deleted && !c.system).map(c => row(c, `<button class="btn small" data-action="cat-restore" data-id="${c.id}">Geri getir</button>`)).join('');
    body.innerHTML = `<p class="hint">Yeni harcama eklerken bu kalemler çıkar. Sildiğin kalemin eski harcamaları kaybolmaz; geçmişte ve raporlarda görünmeye devam eder.</p>
      <div class="cat-edit-list">${active}</div>
      ${newCatForm('cats-manage')}
      ${gone ? `<h3 class="sub-head">Silinen kalemler</h3><div class="cat-edit-list">${gone}</div>` : ''}`;
  }
  async function deleteCategory(id) {
    const c = C.CAT[id];
    if (!c || c.deleted) return;
    if (C.ACTIVE_CATS.length <= 1) { toast('En az bir kalem kalmalı', 'warn'); return; }
    const recs = state.data.recurring.filter(r => r.cat === id && r.active).length;
    const used = state.data.expenses.some(e => e.cat === id);
    const text = (used ? 'Eski harcamaları yerinde kalır, yalnız yeni harcamada bu kalem çıkmaz.' : 'Bu kalemde harcama yok.')
      + (recs ? ` Bu kaleme bağlı ${recs} düzenli ödeme eklenmeye devam eder.` : '')
      + ' İstersen sonra geri getirebilirsin.';
    const ok = await askConfirm({ title: `${c.name} kalemi silinsin mi?`, text, ok: 'Sil', danger: true });
    if (!ok) return;
    if (c.base) {
      if (!state.data.settings.hiddenCats.includes(id)) state.data.settings.hiddenCats.push(id);
    } else {
      const x = state.data.cats.find(k => k.id === id);
      if (!x) return;
      // Hiç kullanılmamışsa tamamen kaldır, kullanılmışsa geçmiş için sakla
      if (!used && !state.data.recurring.some(r => r.cat === id)) state.data.cats = state.data.cats.filter(k => k.id !== id);
      else x.deleted = true;
    }
    persist();
    C.useCats(state.data);
    renderCatsSheet();
    render();
    toast(`${c.name} kalemi silindi`);
  }
  function restoreCategory(id) {
    const c = C.CAT[id];
    if (!c || !c.deleted) return;
    if (catNameTaken(c.name)) { toast('Bu adda bir kalem zaten var', 'warn'); return; }
    if (c.base) state.data.settings.hiddenCats = state.data.settings.hiddenCats.filter(x => x !== id);
    else { const x = state.data.cats.find(k => k.id === id); if (x) x.deleted = false; }
    persist();
    C.useCats(state.data);
    renderCatsSheet();
    render();
    toast(`${c.name} kalemi geri geldi`);
  }

  Object.assign(ACT, {
    'cats-open': () => openCatsSheet(),
    'nc-toggle': el => toggleNewCat(el),
    'nc-icon': el => pickNewCatIcon(el),
    'nc-add': () => submitNewCat(),
    'cat-del': el => deleteCategory(el.dataset.id),
    'cat-restore': el => restoreCategory(el.dataset.id),
  });
  Object.assign(ENTER, { 'nc-name': () => submitNewCat() });
  Object.assign(CLEAR_ERR, { 'nc-name': 'err-nc' });
