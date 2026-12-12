  /* ================= ARAMA ve KLAVYE KISAYOLLARI ================= */
  const FIND_KIND = {
    harcama: { name: 'Harcama', icon: 'wallet' }, gelir: { name: 'Gelir', icon: 'maas' },
    yapilacak: { name: 'Yapılacak', icon: 'todo' }, not: { name: 'Not', icon: 'note' },
    alisveris: { name: 'Alışveriş', icon: 'cart' }, spor: { name: 'Spor', icon: 'dumbbell' },
    ders: { name: 'Ders', icon: 'book' }, odev: { name: 'Ders kaydı', icon: 'exam' },
    arac: { name: 'Araç', icon: 'car' }, aliskanlik: { name: 'Alışkanlık', icon: 'habit' },
    odeme: { name: 'Düzenli ödeme', icon: 'repeat' }, gun: { name: 'Önemli gün', icon: 'gift' },
    birikim: { name: 'Birikim', icon: 'target' }, yemek: { name: 'Yemek', icon: 'flame' },
    borc: { name: 'Borç/alacak', icon: 'hand' },
  };
  function openSearch(q) {
    state.sheet = { kind: 'search', results: [] };
    openSheet(`<div class="search-head"><span class="search-ico">${icon('search', 20)}</span>
        <input id="q" class="search-input" type="search" enterkeyhint="search" autocomplete="off" placeholder="Harcama, not, iş, antrenman ara…" value="${esc(q || '')}" aria-label="Ara">
        <button class="icon-btn" data-action="close-sheet" aria-label="Kapat">${icon('x')}</button></div>
      <div id="search-results" class="search-results" role="list"></div>`,
    sheet => { const i = sheet.querySelector('#q'); i.focus(); renderSearch(); });
  }
  function renderSearch() {
    const input = $('#q');
    const box = $('#search-results');
    if (!input || !box || !state.sheet || state.sheet.kind !== 'search') return;
    const q = input.value;
    if (!q.trim()) {
      state.sheet.results = [];
      box.innerHTML = '<p class="empty">Yazmaya başla: "market", "250", "doğum günü"… Türkçe harfleri yazmasan da bulurum.</p>';
      return;
    }
    const list = PL.search(state.data, q, 60);
    state.sheet.results = list;
    if (!list.length) { box.innerHTML = `<p class="empty">“${esc(q)}” için bir şey bulamadım.</p>`; return; }
    box.innerHTML = list.map((x, i) => {
      const k = FIND_KIND[x.kind];
      const when = x.date ? C.fmtDayHead(x.date, state.today) : '';
      return `<button class="ag-row" role="listitem" data-action="search-go" data-i="${i}"><span class="ag-ico">${icon(k.icon, 18)}</span>
        <span class="grow"><b>${esc(x.title)}</b><small>${esc([x.sub, when].filter(Boolean).join(' · '))}</small></span><span class="ag-kind">${esc(k.name)}</span></button>`;
    }).join('');
  }
  function openFound(x) {
    if (!x) return;
    const id = x.id;
    closeSheet();
    switch (x.kind) {
      case 'harcama': openExpenseSheet(id); break;
      case 'gelir': openIncomeSheet(id); break;
      case 'yapilacak': go('yapilacak', { after: () => openTodoSheet(id) }); break;
      case 'not': go('yapilacak', { after: () => openNoteSheet(id) }); break;
      case 'alisveris': go('alisveris'); break;
      case 'spor': go('spor', { after: () => openSporDay(x.date) }); break;
      case 'ders': go('ders', { after: () => { state.courseId = id; render({ anim: 'r' }); } }); break;
      case 'odev': go('ders', { after: () => { if (x.courseId) { state.courseId = x.courseId; render({ anim: 'r' }); } } }); break;
      case 'arac': go('arac', { after: () => openReminderSheet(id) }); break;
      case 'aliskanlik': go('aliskanlik', { after: () => openHabitSheet(id) }); break;
      case 'odeme': openRecurringSheet(id); break;
      case 'gun': openEventSheet(id); break;
      case 'birikim': go('kasa', { after: () => openGoal(id) }); break;
      case 'yemek': go('kalori', { after: () => openFoodSheet(id) }); break;
      case 'borc': go('kasa', { after: () => openDebt(id) }); break;
      default: break;
    }
  }

  /* Klavye: Ctrl+K arama, Ctrl+H harcama, Ctrl+G gelir, Alt+1…0 sekmeler */
  const typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  function onShortcut(e) {
    if (state.locked || state.quick) return false;
    const intro = $('#intro');
    if (intro && intro.classList.contains('open')) return false;
    const key = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.altKey && !e.shiftKey && (key === 'k' || key === 'K')) { openSearch(); return true; }
    if (ctrl && !e.altKey && !e.shiftKey && (key === 'h' || key === 'H')) { openExpenseSheet(null); return true; }
    if (ctrl && !e.altKey && !e.shiftKey && (key === 'g' || key === 'G')) { openIncomeSheet(null); return true; }
    if (e.altKey && !ctrl && /^Digit[0-9]$/.test(e.code)) {
      const n = Number(e.code.slice(5));
      const tab = TABS[n === 0 ? 9 : n - 1];
      if (tab) { go(tab.id); return true; }
    }
    if (!typing(e.target) && !ctrl && !e.altKey && key === '/') { openSearch(); return true; }
    if (!typing(e.target) && !ctrl && !e.altKey && key === '+') { openQuickAdd(); return true; }
    return false;
  }
  document.addEventListener('keydown', e => {
    if (e.target && e.target.id === 'q') {
      if (e.key === 'Enter') { e.preventDefault(); const r = state.sheet && state.sheet.results; if (r && r.length) openFound(r[0]); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); const b = document.querySelector('#search-results .ag-row'); if (b) b.focus(); return; }
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const cur = document.activeElement;
      if (cur && cur.closest && cur.closest('#search-results')) {
        e.preventDefault();
        const sib = e.key === 'ArrowDown' ? cur.nextElementSibling : cur.previousElementSibling;
        if (sib) sib.focus(); else if (e.key === 'ArrowUp') $('#q').focus();
        return;
      }
    }
    if (onShortcut(e)) e.preventDefault();
  });
  document.addEventListener('input', e => { if (e.target && e.target.id === 'q') renderSearch(); });

  Object.assign(ACT, {
    'search-open': () => openSearch(),
    'search-go': el => openFound(state.sheet && state.sheet.results && state.sheet.results[Number(el.dataset.i)]),
  });
