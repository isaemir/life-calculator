  /* ================= YAPILACAKLAR VE NOTLAR ================= */
  const todoById = id => state.data.todos.find(t => t.id === id) || null;
  const noteById = id => state.data.notes.find(n => n.id === id) || null;

  function renderTodos() {
    const open = state.data.todos.filter(t => !t.done).length;
    const sub = open ? `${open} iş bekliyor` : (state.data.todos.length ? 'Hepsi bitti' : 'İşlerini ve notlarını burada tut');
    return topbar('Yapılacaklar', sub) + todosCard() + notesCard();
  }
  function todosCard() {
    const list = L.sortedTodos(state.data, state.today, state.showDoneTodos);
    const doneCount = state.data.todos.filter(t => t.done).length;
    const dated = list.filter(t => !t.done && t.date && t.daysLeft >= 0);
    return `<section class="card" id="todos">
      <div class="section-head"><h2>Yapılacaklar</h2>${doneCount ? `<button class="link-btn" data-action="todo-show-done">${state.showDoneTodos ? 'Bitenleri gizle' : `Bitenleri göster (${doneCount})`}</button>` : ''}</div>
      <div class="quick-add"><input id="todo-quick" class="text-input" maxlength="100" autocomplete="off" enterkeyhint="done" placeholder="Yeni iş yaz, Enter'a bas"><button class="icon-btn lg" data-action="todo-quick-add" aria-label="Ekle">${icon('plus', 22)}</button></div>
      <button class="link-btn quick-more" data-action="todo-add">+ Tarih ve notla ekle</button>
      ${list.map(todoRow).join('') || '<p class="empty">Fatura yatırmak, randevu almak, iade… Aklına geleni ekle; tarih verdiklerin yaklaşınca Bugün ekranında görünür.</p>'}
      ${dated.length ? `<button class="btn block" data-action="todo-ics-all">${icon('calendar', 18)} Tarihli işleri takvime ekle</button>` : ''}
    </section>`;
  }
  function notesCard() {
    const notes = state.data.notes.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const rows = notes.map(n => {
      const title = L.noteTitle(n.text);
      const prev = L.notePreview(n.text);
      const when = n.updatedAt ? C.relativeDays(C.todayStr(new Date(n.updatedAt)), state.today) : '';
      return `<button class="note-row" data-action="note-edit" data-id="${esc(n.id)}">${ico('note', true)}<span class="grow"><b>${esc(title)}</b>${prev ? `<small>${esc(prev)}</small>` : ''}</span>${when ? `<span class="muted">${esc(when)}</span>` : ''}</button>`;
    }).join('');
    return `<section class="card" id="notes">
      <div class="section-head"><h2>Notlar</h2>${notes.length ? `<span class="muted">${notes.length} not</span>` : ''}</div>
      ${rows || '<p class="empty">Kısa notlar: fikirler, adresler, ölçüler, hatırlaman gerekenler.</p>'}
      <button class="btn block" data-action="note-add">${icon('plus', 18)} Not ekle</button>
    </section>`;
  }
  function addQuickTodo() {
    const input = $('#todo-quick');
    if (!input) return;
    const title = L.clean(input.value, 100);
    if (!title) { input.focus(); return; }
    state.data.todos.push({ id: C.newId(), title, date: null, time: null, done: false, note: '', createdAt: Date.now(), doneAt: 0 });
    persist();
    render();
    const again = $('#todo-quick');
    if (again) again.focus();
    toast('Eklendi');
  }
  function openTodoSheet(id, presetDate) {
    const t = id ? todoById(id) : null;
    if (id && !t) return;
    state.sheet = { kind: 'todo', id: t ? t.id : null };
    openSheet(sheetHead(t ? 'İşi düzenle' : 'İş ekle')
      + `<label class="field"><span class="field-label">İş</span><input id="td-title" class="text-input" maxlength="100" autocomplete="off" placeholder="ör. Faturayı yatır" value="${t ? esc(t.title) : ''}"></label><p class="err" id="err-tdtitle"></p>
         <label class="field-row"><span>Tarih (isteğe bağlı)</span><input type="date" id="td-date" min="2000-01-01" max="2099-12-31" value="${t && t.date ? t.date : (presetDate || '')}"></label>
         <label class="field-row"><span>Saat (isteğe bağlı)</span><input type="time" id="td-time" value="${t && t.time ? t.time : ''}"></label>
         <textarea id="td-note" class="text-input area" rows="3" maxlength="300" placeholder="Not (isteğe bağlı)">${t ? esc(t.note) : ''}</textarea>
         <button class="btn primary block" data-action="todo-save">Kaydet</button>
         ${t && t.date ? `<button class="btn block" data-action="todo-ics">${icon('calendar', 18)} Takvime ekle</button>` : ''}
         ${t ? '<button class="btn danger-text block" data-action="todo-del">İşi sil</button>' : ''}`,
    sheet => { if (!t) sheet.querySelector('#td-title').focus(); });
  }
  function saveTodo() {
    const title = L.clean($('#td-title').value, 100);
    const date = $('#td-date').value;
    const timeVal = $('#td-time').value;
    if (!title) { setErr('err-tdtitle', 'Ne yapılacağını yaz'); return; }
    if (date && !C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
    const rec = { title, date: date || null, time: date && L.isHHMM(timeVal) ? timeVal : null, note: L.cleanMulti($('#td-note').value, 300) };
    const editing = !!state.sheet.id;
    if (editing) Object.assign(todoById(state.sheet.id), rec);
    else state.data.todos.push(Object.assign({ id: C.newId(), done: false, createdAt: Date.now(), doneAt: 0 }, rec));
    persist();
    closeSheet();
    render();
    toast(editing ? 'Güncellendi' : rec.date ? `Eklendi · ${S.countdown(C.daysBetween(state.today, rec.date)).toLocaleLowerCase('tr-TR')}` : 'Eklendi');
  }
  function toggleTodo(id) {
    const t = todoById(id);
    if (!t) return;
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : 0;
    persist();
    render();
    const nowDone = t.done;
    toast(nowDone ? `Bitti: ${t.title}` : 'Yeniden açıldı', null, { label: 'Geri al', run: () => { t.done = !nowDone; t.doneAt = t.done ? Date.now() : 0; persist(); render(); } });
  }
  function openNoteSheet(id) {
    const n = id ? noteById(id) : null;
    if (id && !n) return;
    state.sheet = { kind: 'note', id: n ? n.id : null };
    openSheet(sheetHead(n ? 'Not' : 'Not ekle')
      + `<textarea id="nt-text" class="text-input area note-area" rows="10" maxlength="3000" placeholder="İlk satır notun başlığı olur">${n ? esc(n.text) : ''}</textarea><p class="err" id="err-note"></p>
         <button class="btn primary block" data-action="note-save">Kaydet</button>
         ${n ? '<button class="btn danger-text block" data-action="note-del">Notu sil</button>' : ''}`,
    sheet => { if (!n) sheet.querySelector('#nt-text').focus(); });
  }
  function saveNote() {
    const text = L.cleanMulti($('#nt-text').value, 3000);
    if (!text) { setErr('err-note', 'Notu yaz'); return; }
    const now = Date.now();
    const editing = !!state.sheet.id;
    if (editing) Object.assign(noteById(state.sheet.id), { text, updatedAt: now });
    else state.data.notes.push({ id: C.newId(), text, createdAt: now, updatedAt: now });
    persist();
    closeSheet();
    render();
    toast(editing ? 'Not güncellendi' : 'Not eklendi');
  }

  Object.assign(ACT, {
    'todo-quick-add': () => addQuickTodo(),
    'todo-toggle': el => toggleTodo(el.dataset.id),
    'todo-edit': el => openTodoSheet(el.dataset.id),
    'todo-add': () => openTodoSheet(null),
    'todo-save': () => saveTodo(),
    'todo-show-done': () => { state.showDoneTodos = !state.showDoneTodos; render(); },
    'todo-ics': () => { const t = todoById(state.sheet && state.sheet.id); if (t && t.date) openIcsFor([L.todoEvent(t)], 1); },
    'todo-ics-all': () => { const list = L.sortedTodos(state.data, state.today).filter(t => t.date && t.daysLeft >= 0); openIcsFor(list.map(L.todoEvent), list.length); },
    'todo-del': async () => {
      const t = todoById(state.sheet && state.sheet.id);
      if (!t) return;
      const ok = await askConfirm({ title: 'İş silinsin mi?', text: t.title, ok: 'Sil', danger: true });
      if (!ok) return;
      state.data.todos = state.data.todos.filter(x => x.id !== t.id);
      persist();
      closeSheet();
      render();
      toast('Silindi');
    },
    'note-add': () => openNoteSheet(null),
    'note-edit': el => openNoteSheet(el.dataset.id),
    'note-save': () => saveNote(),
    'note-del': async () => {
      const n = noteById(state.sheet && state.sheet.id);
      if (!n) return;
      const ok = await askConfirm({ title: 'Not silinsin mi?', text: L.noteTitle(n.text), ok: 'Sil', danger: true });
      if (!ok) return;
      state.data.notes = state.data.notes.filter(x => x.id !== n.id);
      persist();
      closeSheet();
      render();
      toast('Not silindi');
    },
  });
  Object.assign(CLEAR_ERR, { 'td-title': 'err-tdtitle', 'nt-text': 'err-note' });
  Object.assign(ENTER, { 'todo-quick': () => addQuickTodo(), 'td-title': () => saveTodo() });

