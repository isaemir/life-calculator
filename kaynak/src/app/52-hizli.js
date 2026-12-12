  /* ================= HIZLI EKLE: her sekmeden tek dokunuşla kayıt =================
     Yeni bir özellik değil; var olan ekleme pencerelerine kısa yol. Üstteki + düğmesiyle açılır. */
  const QUICK_ADD = [
    { k: 'harcama', name: 'Harcama', icon: 'wallet', run: () => openExpenseSheet(null) },
    { k: 'yemek', name: 'Yemek', icon: 'flame', run: () => openFoodSheet(null) },
    { k: 'su', name: 'Bir bardak su', icon: 'drop', run: () => { closeSheet(); changeWater(1); } },
    { k: 'antrenman', name: 'Antrenman', icon: 'dumbbell', run: () => openSporDay(state.today) },
    { k: 'yapilacak', name: 'Yapılacak iş', icon: 'todo', run: () => openTodoSheet(null) },
    { k: 'not', name: 'Not', icon: 'note', run: () => openNoteSheet(null) },
    { k: 'ders', name: 'Ödev, sınav', icon: 'exam', run: () => openTaskSheet(null, null) },
    { k: 'gun', name: 'Önemli gün', icon: 'gift', run: () => openEventSheet(null) },
    { k: 'kilo', name: 'Kilo', icon: 'scale', run: () => openWeightSheet() },
    { k: 'para', name: 'Para yükle', icon: 'coins', run: () => openIncomeSheet(null) },
    { k: 'borc', name: 'Borç / alacak', icon: 'hand', run: () => openDebtForm(null, 'alacak') },
    { k: 'alisveris', name: 'Alışveriş', icon: 'cart', run: () => { closeSheet(); go('alisveris', { after: () => { const i = $('#shop-quick'); if (i) i.focus(); } }); } },
    { k: 'aliskanlik', name: 'Alışkanlık', icon: 'habit', run: () => openHabitSheet(null) },
  ];
  function openQuickAdd() {
    state.sheet = { kind: 'quick-add' };
    const water = L.waterOn(state.data, state.today);
    const tiles = QUICK_ADD.map((q, i) => `<button class="qa-tile" data-action="qa-go" data-k="${q.k}" style="--i:${i}">
        <span class="qa-ico">${icon(q.icon, 22)}</span><b>${esc(q.name)}</b>${q.k === 'su' ? `<small>Bugün ${esc(L.fmtLiters(water))}</small>` : ''}</button>`).join('');
    openSheet(sheetHead('Hızlı ekle') + `<div class="qa-grid">${tiles}</div>`, sh => sh.classList.add('fit'));
  }
  Object.assign(ACT, {
    'quick-open': () => openQuickAdd(),
    'qa-go': el => { const q = QUICK_ADD.find(x => x.k === el.dataset.k); if (q) q.run(); },
  });
