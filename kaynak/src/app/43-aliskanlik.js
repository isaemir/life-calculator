  /* ================= ALIŞKANLIKLAR ================= */
  const habitById = id => state.data.habits.find(h => h.id === id) || null;

  function renderHabits() {
    const list = L.todayHabits(state.data, state.today);
    const done = list.filter(x => x.done).length;
    const sub = list.length ? (done === list.length ? `Bugün hepsi tamam (${done}/${list.length})` : `Bugün ${done}/${list.length} tamam`) : 'Her gün yapmak istediklerini ekle';
    return topbar('Alışkanlıklar', sub) + habitsTodayCard(list, done) + (list.length ? habitMonthCard() : '');
  }
  function habitsTodayCard(list, done) {
    const pct = list.length ? Math.round(done / list.length * 100) : 0;
    const ideas = !list.length ? `<div class="chips">${L.HABIT_IDEAS.map(n => `<button class="chip-food" data-action="habit-quick" data-name="${esc(n)}">${icon('plus', 14)}${esc(n)}</button>`).join('')}</div>` : '';
    const rows = list.map(x => `<div class="habit-row${x.done ? ' done' : ''}">
        <button class="check${x.done ? ' on' : ''}" data-action="habit-toggle" data-id="${esc(x.habit.id)}" data-date="${state.today}" aria-pressed="${x.done}" aria-label="${esc(x.habit.name)}">${icon('check', 16)}</button>
        <button class="grow habit-name" data-action="habit-edit" data-id="${esc(x.habit.id)}">${esc(x.habit.name)}</button>
        ${x.streak ? `<span class="streak">${icon('flame', 14)}${x.streak} gün</span>` : ''}
      </div>`).join('');
    return `<section class="card" id="habits-today">
      <div class="section-head"><h2>Bugün</h2>${list.length ? `<span class="muted">%${pct}</span>` : ''}</div>
      ${list.length ? `<span class="bar habit-bar"><span style="width:${pct}%;background:var(--highlight)"></span></span>` : '<p class="empty">Su içmek, kitap okumak, yürüyüş… Her gün yapmak istediğin şeyleri ekle, yaptıkça işaretle. Kaç gündür aralıksız sürdürdüğünü gösteririm.</p>'}
      ${rows}${ideas}
      <button class="btn${list.length ? '' : ' primary'} block" data-action="habit-add">${icon('plus', 18)} Alışkanlık ekle</button>
    </section>`;
  }
  function habitMonthCard() {
    const d = state.data;
    if (!state.habitSel || !habitById(state.habitSel)) state.habitSel = d.habits[0].id;
    if (!state.habitMonth) state.habitMonth = L.monthStart(state.today);
    const h = habitById(state.habitSel);
    const month = state.habitMonth;
    const marks = new Set(d.habitLog.filter(x => x.habitId === h.id).map(x => x.date));
    const grid = L.monthGrid(month, state.today, marks);
    const stats = L.habitMonth(d, h.id, month, state.today);
    const isCur = month === L.monthStart(state.today);
    const chips = d.habits.length > 1 ? `<div class="chips">${d.habits.map(x => `<button class="chip-food${x.id === h.id ? ' sel' : ''}" data-action="habit-sel" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : '';
    const head = L.WEEKDAYS_SHORT.map(n => `<span>${n}</span>`).join('');
    const cells = grid.flat().map(c => `<button class="cal-day${c.inMonth ? '' : ' out'}${c.isToday ? ' today' : ''}${c.mark ? ' mark' : ''}" data-action="habit-day" data-date="${c.date}"${c.isFuture ? ' disabled' : ''} aria-pressed="${c.mark}" aria-label="${esc(K.fmtDayFull(c.date))}">${c.day}</button>`).join('');
    return `<section class="card" id="habit-month">
      <div class="section-head"><h2>Aylık takvim</h2><span class="muted">${esc(h.name)}</span></div>
      ${chips}
      <div class="range-nav cal-nav"><button class="icon-btn" data-action="habit-month" data-d="-1" aria-label="Önceki ay">${icon('left')}</button><span class="range-label">${esc(monthLabel(month))}</span><button class="icon-btn" data-action="habit-month" data-d="1" aria-label="Sonraki ay"${isCur ? ' disabled' : ''}>${icon('right')}</button></div>
      <div class="cal-grid cal-head">${head}</div>
      <div class="cal-grid">${cells}</div>
      <div class="stat3"><div><span>Bu ay</span><b>${stats.done}/${stats.days}</b></div><div><span>Başarı</span><b>%${stats.pct}</b></div><div><span>En uzun seri</span><b>${L.habitBest(d, h.id)}</b></div></div>
      <p class="hint">Unuttuğun bir günü işaretlemek için o güne dokun.</p>
    </section>`;
  }
  function openHabitSheet(id, presetName) {
    const h = id ? habitById(id) : null;
    state.sheet = { kind: 'habit', id: h ? h.id : null };
    const ideas = h ? '' : `<div class="chips">${L.HABIT_IDEAS.map(n => `<button class="chip-food" data-action="habit-idea" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>`;
    openSheet(sheetHead(h ? 'Alışkanlığı düzenle' : 'Alışkanlık ekle')
      + `<label class="field"><span class="field-label">Alışkanlık</span><input id="h-name" class="text-input" maxlength="40" autocomplete="off" placeholder="ör. Kitap okumak" value="${esc(h ? h.name : presetName || '')}"></label><p class="err" id="err-hname"></p>
         ${ideas}
         <button class="btn primary block" data-action="habit-save">Kaydet</button>
         ${h ? '<button class="btn danger-text block" data-action="habit-del">Alışkanlığı sil</button>' : ''}`,
    sheet => { if (!h) sheet.querySelector('#h-name').focus(); });
  }
  function saveHabit(nameArg) {
    const name = L.clean(nameArg !== undefined ? nameArg : $('#h-name').value, 40);
    if (!name) { setErr('err-hname', 'Alışkanlığın adını yaz'); return; }
    const editing = state.sheet && state.sheet.kind === 'habit' && state.sheet.id;
    if (!editing && state.data.habits.length >= 30) { toast('En fazla 30 alışkanlık ekleyebilirsin', 'warn'); return; }
    if (editing) habitById(state.sheet.id).name = name;
    else {
      const id = C.newId();
      state.data.habits.push({ id, name, createdAt: Date.now() });
      state.habitSel = state.habitSel || id;
    }
    persist();
    closeSheet();
    render();
    toast(editing ? 'Güncellendi' : `${name} eklendi`);
  }
  function toggleHabitDay(id, date) {
    const h = habitById(id);
    if (!h || !C.isYmd(date) || date > state.today) return;
    const on = L.toggleHabit(state.data, id, date);
    persist();
    render();
    if (on && date === state.today) {
      const streak = L.habitStreak(state.data, id, state.today);
      const all = state.data.habits.every(x => L.habitDone(state.data, x.id, state.today));
      if (all && state.data.habits.length > 1) toast('Bugünkü alışkanlıkların hepsi tamam');
      else if (streak > 1) toast(`${h.name}: ${streak} gündür aralıksız`);
    }
  }

  Object.assign(ACT, {
    'habit-add': () => openHabitSheet(null),
    'habit-quick': el => { state.sheet = null; saveHabit(el.dataset.name); },
    'habit-idea': el => { const i = $('#h-name'); if (i) { i.value = el.dataset.name; setErr('err-hname', ''); } },
    'habit-edit': el => openHabitSheet(el.dataset.id),
    'habit-save': () => saveHabit(),
    'habit-del': async () => {
      const h = habitById(state.sheet && state.sheet.id);
      if (!h) return;
      const ok = await askConfirm({ title: `${h.name} silinsin mi?`, text: 'İşaretlediğin günler de silinir.', ok: 'Sil', danger: true });
      if (!ok) return;
      state.data.habits = state.data.habits.filter(x => x.id !== h.id);
      state.data.habitLog = state.data.habitLog.filter(x => x.habitId !== h.id);
      if (state.habitSel === h.id) state.habitSel = null;
      persist();
      closeSheet();
      render();
      toast('Silindi');
    },
    'habit-toggle': el => toggleHabitDay(el.dataset.id, el.dataset.date),
    'habit-day': el => toggleHabitDay(state.habitSel, el.dataset.date),
    'habit-sel': el => { state.habitSel = el.dataset.id; render(); },
    'habit-month': el => { state.habitMonth = C.addMonths(state.habitMonth, Number(el.dataset.d)); render(); },
  });
  Object.assign(CLEAR_ERR, { 'h-name': 'err-hname' });
  Object.assign(ENTER, { 'h-name': () => saveHabit() });

