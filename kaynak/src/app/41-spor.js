  /* ================= SPOR ================= */
  const progById = id => (id ? state.data.programs.find(p => p.id === id) || null : null);
  const workoutById = id => state.data.workouts.find(w => w.id === id) || null;
  function monthLabel(m) { const [y, mo] = m.split('-').map(Number); return `${C.MONTHS[mo - 1]} ${y}`; }

  function renderSpor() {
    const d = state.data;
    const today = state.today;
    if (!state.sporMonth) state.sporMonth = L.monthStart(today);
    if (!state.sporAnchor) state.sporAnchor = L.weekStart(today);
    const month = L.sportRange(d, L.monthStart(today), L.monthEnd(today), today);
    const weeks = L.sportStreakWeeks(d, today);
    const sub = month.dayCount
      ? `Bu ay ${month.dayCount} gün antrenman${weeks > 1 ? ` · ${weeks} haftadır aralıksız` : ''}`
      : 'Programını yaz, gittiğin günleri işle';
    return topbar('Spor', sub) + sporTodayCard() + sporCalendarCard() + sporSummaryCard() + programsCard();
  }

  function workoutLines(w, max) {
    const items = w.items.slice(0, max || 30);
    const rows = items.map(it => `<div class="food-line${it.done ? '' : ' none'}"><span>${esc(it.name)}</span><span>${esc(L.fmtItem(it))}</span></div>`).join('');
    const more = w.items.length > items.length ? `<div class="food-line none"><span>+${w.items.length - items.length} hareket daha</span></div>` : '';
    return rows + more;
  }
  function workoutMeta(w) {
    return [w.minutes ? S.fmtDur(w.minutes) : '', w.kcal ? K.fmtKcal(w.kcal) : ''].filter(Boolean).join(' · ');
  }
  function sporTodayCard() {
    const d = state.data;
    const list = L.workoutsOn(d, state.today);
    if (list.length) {
      const blocks = list.map(w => `<div class="wo-block"><div class="day-title"><span>${esc(w.title)}</span><b>${esc(workoutMeta(w))}</b></div>${workoutLines(w, 5)}<button class="link-btn" data-action="wo-edit" data-id="${esc(w.id)}">Düzenle</button></div>`).join('');
      return `<section class="card"><div class="eyebrow">Bugün · ${esc(K.fmtDayFull(state.today))}</div>${blocks}
        <button class="btn block" data-action="spor-day" data-date="${state.today}">${icon('plus', 18)} Bir antrenman daha ekle</button></section>`;
    }
    const quick = d.programs.map(p => `<button class="chip-food" data-action="wo-new" data-program="${esc(p.id)}" data-date="${state.today}">${icon('dumbbell', 14)}${esc(p.name)}</button>`).join('');
    return `<section class="card"><div class="eyebrow">Bugün · ${esc(K.fmtDayFull(state.today))}</div>
      <p class="hint">Bugün henüz antrenman işlemedin.${quick ? ' Bir programa dokunarak hemen başla:' : ''}</p>
      ${quick ? `<div class="chips">${quick}</div>` : ''}
      <button class="btn primary block" data-action="spor-day" data-date="${state.today}">${icon('plus', 18)} Bugünü işle</button></section>`;
  }
  function sporCalendarCard() {
    const month = state.sporMonth;
    const grid = L.monthGrid(month, state.today, L.workoutDays(state.data));
    const isCur = month === L.monthStart(state.today);
    const head = L.WEEKDAYS_SHORT.map(n => `<span>${n}</span>`).join('');
    const cells = grid.flat().map(c => `<button class="cal-day${c.inMonth ? '' : ' out'}${c.isToday ? ' today' : ''}${c.mark ? ' mark' : ''}" data-action="spor-day" data-date="${c.date}"${c.isFuture ? ' disabled' : ''} aria-label="${esc(K.fmtDayFull(c.date))}${c.mark ? ', antrenman var' : ''}">${c.day}</button>`).join('');
    const count = L.sportRange(state.data, L.monthStart(month), L.monthEnd(month), state.today).dayCount;
    return `<section class="card" id="spor-cal">
      <div class="range-nav cal-nav"><button class="icon-btn" data-action="spor-month" data-d="-1" aria-label="Önceki ay">${icon('left')}</button><span class="range-label">${esc(monthLabel(month))}</span><button class="icon-btn" data-action="spor-month" data-d="1" aria-label="Sonraki ay"${isCur ? ' disabled' : ''}>${icon('right')}</button></div>
      <div class="cal-grid cal-head">${head}</div>
      <div class="cal-grid">${cells}</div>
      <p class="hint cal-legend"><span class="cal-dot"></span>Antrenman yaptığın gün · bu ay ${count} gün. Bir güne dokununca o gün ne yaptığını görür ya da işlersin.</p>
    </section>`;
  }
  function sporRange() {
    const view = state.sporView;
    const start = view === 'ay' ? L.monthStart(state.sporAnchor) : state.sporAnchor;
    const end = view === 'ay' ? L.monthEnd(start) : C.addDays(start, 6);
    return { view, start, end, label: K.rangeLabel(view, start) };
  }
  function sporSummaryCard() {
    const rg = sporRange();
    const r = L.sportRange(state.data, rg.start, rg.end, state.today);
    const isCurrent = rg.start <= state.today && state.today <= rg.end;
    const days = rg.view === 'ay' ? r.days.filter(x => x.workouts.length).reverse() : r.days;
    const blocks = days.map(dd => {
      const lines = dd.workouts.length
        ? dd.workouts.map(w => `<div class="food-line"><span>${esc(w.title)}</span><span>${esc(workoutMeta(w) || `${w.items.length} hareket`)}</span></div>`).join('')
        : `<div class="food-line none"><span>${dd.isFuture ? '—' : 'Antrenman yok'}</span></div>`;
      const attrs = dd.isFuture ? '' : ` data-action="spor-day" data-date="${dd.date}" role="button" tabindex="0"`;
      return `<div class="day-block day-btn"${attrs}><div class="day-title${dd.isToday ? ' today' : ''}"><span>${esc(K.fmtDayFull(dd.date))}</span>${dd.workouts.length ? `<b>${icon('check', 15)}</b>` : ''}</div>${lines}</div>`;
    }).join('') || '<p class="empty">Bu ay henüz antrenman yok.</p>';
    return `<section class="card" id="spor-sum">
      <div class="seg2" role="tablist"><button data-action="spor-view" data-view="hafta" class="${rg.view === 'hafta' ? 'sel' : ''}">Hafta</button><button data-action="spor-view" data-view="ay" class="${rg.view === 'ay' ? 'sel' : ''}">Ay</button></div>
      <div class="range-nav"><button class="icon-btn" data-action="spor-prev" aria-label="Önceki">${icon('left')}</button><span class="range-label">${esc(rg.label)}</span><button class="icon-btn" data-action="spor-next" aria-label="Sonraki"${isCurrent ? ' disabled' : ''}>${icon('right')}</button></div>
      <div class="stat3"><div><span>Antrenman günü</span><b>${r.dayCount}</b></div><div><span>Toplam süre</span><b>${r.minutes ? esc(S.fmtDur(r.minutes)) : '—'}</b></div><div><span>Yakılan</span><b>${r.kcal ? K.fmtNum(r.kcal) : '—'}</b></div></div>
      ${blocks}
    </section>`;
  }
  function programsCard() {
    const rows = state.data.programs.map(p => `<button class="prog-row" data-action="prog-edit" data-id="${esc(p.id)}">${ico('dumbbell', true)}<span class="grow"><b>${esc(p.name)}</b><small>${p.exercises.length ? esc(`${p.exercises.length} hareket · ${p.exercises.slice(0, 3).map(e => e.name).join(', ')}${p.exercises.length > 3 ? '…' : ''}`) : 'Hareket eklenmedi'}</small></span>${icon('right', 16)}</button>`).join('');
    return `<section class="card" id="programs">
      <div class="section-head"><h2>Programlarım</h2>${state.data.programs.length ? `<span class="muted">${state.data.programs.length} program</span>` : ''}</div>
      ${rows || '<p class="empty">Kendi programını yaz, ör. "A Günü: göğüs ve omuz", "B Günü: sırt ve bacak". Hareketleri, set, tekrar ve kiloyla eklersin.</p>'}
      <button class="btn block" data-action="prog-add">${icon('plus', 18)} Program ekle</button>
    </section>`;
  }

  /* ----- Gün sayfası ----- */
  function openSporDay(date) {
    if (!C.isYmd(date) || date > state.today) return;
    const d = state.data;
    const list = L.workoutsOn(d, date);
    state.sheet = { kind: 'spor-day', date };
    const logs = list.map(w => `<div class="wo-view">
        <div class="day-title"><span>${esc(w.title)}</span><b>${esc(workoutMeta(w))}</b></div>
        ${workoutLines(w)}
        ${w.note ? `<p class="hint wo-note">${esc(w.note)}</p>` : ''}
        <button class="btn block" data-action="wo-edit" data-id="${esc(w.id)}">${icon('pencil', 16)} Düzenle</button>
      </div>`).join('');
    const choices = d.programs.map(p => `<button class="choice" data-action="wo-new" data-program="${esc(p.id)}" data-date="${date}">${ico('dumbbell', true)}<span class="grow"><b>${esc(p.name)}</b><small>${p.exercises.length} hareket</small></span>${icon('right', 16)}</button>`).join('');
    sheetSet(sheetHead(K.fmtDayFull(date))
      + (logs || '<p class="empty">Bu gün için kayıt yok.</p>')
      + `<div class="mini-head">${list.length ? 'Bir antrenman daha ekle' : 'O gün ne yaptın?'}</div>${choices}
         <button class="choice" data-action="wo-new" data-program="" data-date="${date}">${ico('plus', true)}<span class="grow"><b>Programsız kayıt</b><small>Koşu, yüzme, maç…</small></span>${icon('right', 16)}</button>
         ${d.programs.length ? '' : '<p class="hint">İpucu: Programlarım bölümünden programını yazarsan buradan tek dokunuşla seçersin.</p>'}`);
  }

  /* ----- Antrenman kaydı ----- */
  const numVal = v => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  function openWorkoutSheet(o) {
    const d = state.data;
    const w = o.id ? workoutById(o.id) : null;
    if (o.id && !w) return;
    const program = !w && o.programId ? progById(o.programId) : null;
    const date = w ? w.date : o.date;
    state.sheet = {
      kind: 'workout', id: w ? w.id : null, date, programId: w ? w.programId : (program ? program.id : null),
      items: w ? w.items.map(it => Object.assign({}, it)) : program ? L.programItems(d, program, date) : [],
    };
    const title = w ? w.title : program ? program.name : '';
    sheetSet(sheetHead(w ? 'Antrenmanı düzenle' : 'Antrenman işle')
      + `<p class="hint">${esc(K.fmtDayFull(date))}${program && program.exercises.length ? ' · ağırlıklar bu programdaki son antrenmanından geldi' : ''}</p>
         <label class="field"><span class="field-label">Başlık</span><input id="w-title" class="text-input" maxlength="40" autocomplete="off" placeholder="A Günü, koşu, yüzme…" value="${esc(title)}"></label><p class="err" id="err-wtitle"></p>
         <div class="field"><span class="field-label">Hareketler</span><div id="wo-items"></div><button class="link-btn" data-action="wo-item-add">+ Hareket ekle</button></div>
         <div class="two-col">
           <label class="field"><span class="field-label">Süre (dk)</span><input id="w-min" class="text-input" inputmode="numeric" autocomplete="off" placeholder="45" value="${w && w.minutes ? w.minutes : ''}"></label>
           <label class="field"><span class="field-label">Yakılan (kcal)</span><input id="w-kcal" class="text-input" inputmode="numeric" autocomplete="off" placeholder="isteğe bağlı" value="${w && w.kcal ? w.kcal : ''}"></label>
         </div>
         <p class="hint">Yakılan kaloriyi girersen o günün kalori hedefine eklenir.</p>
         <textarea id="w-note" class="text-input area" rows="2" maxlength="300" placeholder="Not (isteğe bağlı): nasıl geçti, ağrı, rekor…">${w ? esc(w.note) : ''}</textarea>
         <p class="err" id="err-wo"></p>
         <button class="btn primary block" data-action="wo-save">Kaydet</button>
         ${w ? '<button class="btn danger-text block" data-action="wo-del">Antrenmanı sil</button>' : ''}`,
    sheet => { renderWoItems(); if (!title) sheet.querySelector('#w-title').focus(); });
  }
  function exRowHtml(it, i, withDone) {
    return `<div class="ex-row${withDone && !it.done ? ' skipped' : ''}">
      <div class="ex-line">${withDone ? `<button class="check${it.done ? ' on' : ''}" data-action="wo-item-done" data-i="${i}" aria-pressed="${it.done}" aria-label="Yapıldı">${icon('check', 16)}</button>` : ''}<input class="text-input" data-ex-name="${i}" maxlength="60" autocomplete="off" placeholder="Hareket, ör. Bench press" value="${esc(it.name)}" aria-label="Hareket"><button class="icon-btn sm" data-action="${withDone ? 'wo-item-del' : 'ex-del'}" data-i="${i}" aria-label="Kaldır">${icon('x')}</button></div>
      <div class="ex-nums">
        <label><input data-ex-sets="${i}" inputmode="numeric" autocomplete="off" placeholder="—" value="${esc(numVal(it.sets))}"><span>set</span></label>
        <label><input data-ex-reps="${i}" maxlength="12" autocomplete="off" placeholder="—" value="${esc(it.reps || '')}"><span>tekrar</span></label>
        <label><input data-ex-kg="${i}" inputmode="decimal" autocomplete="off" placeholder="—" value="${esc(numVal(it.weight))}"><span>kg</span></label>
      </div>
    </div>`;
  }
  function renderWoItems() {
    const box = $('#wo-items');
    if (!box) return;
    box.innerHTML = state.sheet.items.map((it, i) => exRowHtml(it, i, true)).join('') || '<p class="muted">Hareket eklemeden de kaydedebilirsin (ör. 30 dk koşu).</p>';
  }
  function syncExRows(list) {
    list.forEach((it, i) => {
      const q = sel => document.querySelector(`#sheet-root [${sel}="${i}"]`);
      const n = q('data-ex-name');
      const st = q('data-ex-sets');
      const rp = q('data-ex-reps');
      const kg = q('data-ex-kg');
      if (n) it.name = n.value;
      if (st) it.sets = st.value;
      if (rp) it.reps = rp.value;
      if (kg) it.weight = kg.value;
    });
  }
  function readExRows(list, errId) {
    const out = [];
    for (const it of list) {
      const name = L.clean(it.name, 60);
      const sets = L.parseInt0(it.sets, 1, 50);
      const reps = L.clean(String(it.reps == null ? '' : it.reps), 12) || null;
      const weight = L.parseNum(it.weight, 0, 1000);
      if (!name && (sets === null || Number.isNaN(sets)) && !reps && (weight === null || Number.isNaN(weight))) continue;
      if (!name) { setErr(errId, 'Her hareketin adını yaz'); return null; }
      if (Number.isNaN(sets)) { setErr(errId, `${name}: set sayısı 1 ile 50 arasında olmalı`); return null; }
      if (Number.isNaN(weight)) { setErr(errId, `${name}: kiloyu sayı olarak yaz (ör. 62,5)`); return null; }
      out.push({ name, sets, reps, weight: weight === null ? null : Math.round(weight * 10) / 10, done: it.done !== false });
    }
    return out;
  }
  function saveWorkout() {
    syncExRows(state.sheet.items);
    setErr('err-wo', '');
    const items = readExRows(state.sheet.items, 'err-wo');
    if (!items) return;
    const program = progById(state.sheet.programId);
    const title = L.clean($('#w-title').value, 40) || (program ? program.name : '');
    if (!title) { setErr('err-wtitle', 'Bir başlık yaz (ör. Koşu)'); return; }
    const minutes = L.parseInt0($('#w-min').value, 1, 600);
    const kcal = L.parseInt0($('#w-kcal').value, 1, 5000);
    if (Number.isNaN(minutes)) { setErr('err-wo', 'Süreyi dakika olarak yaz (ör. 45)'); return; }
    if (Number.isNaN(kcal)) { setErr('err-wo', 'Kaloriyi tam sayı olarak yaz (ör. 300)'); return; }
    const note = L.cleanMulti($('#w-note').value, 300);
    const rec = { title, items, minutes, kcal, note };
    const editing = !!state.sheet.id;
    const date = state.sheet.date;
    if (editing) Object.assign(workoutById(state.sheet.id), rec);
    else state.data.workouts.push(Object.assign({ id: C.newId(), date, programId: state.sheet.programId, createdAt: Date.now() }, rec));
    persist();
    closeSheet();
    render();
    toast(`${editing ? 'Güncellendi' : 'Kaydedildi'} · ${K.fmtDayFull(date)}${kcal ? ` · kalori hedefine +${K.fmtNum(kcal)} kcal` : ''}`);
  }
  async function deleteWorkout() {
    const w = workoutById(state.sheet && state.sheet.id);
    if (!w) return;
    const ok = await askConfirm({ title: 'Antrenman silinsin mi?', text: `${w.title} · ${K.fmtDayFull(w.date)}`, ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.workouts = state.data.workouts.filter(x => x.id !== w.id);
    persist();
    closeSheet();
    render();
    toast('Antrenman silindi');
  }

  /* ----- Program ----- */
  function openProgramSheet(id) {
    const p = id ? progById(id) : null;
    if (id && !p) return;
    state.sheet = {
      kind: 'program', id: p ? p.id : null,
      rows: p && p.exercises.length ? p.exercises.map(e => ({ name: e.name, sets: e.sets, reps: e.reps, weight: e.weight })) : [{ name: '', sets: '', reps: '', weight: '' }, { name: '', sets: '', reps: '', weight: '' }, { name: '', sets: '', reps: '', weight: '' }],
    };
    openSheet(sheetHead(p ? 'Programı düzenle' : 'Program ekle')
      + `<label class="field"><span class="field-label">Program adı</span><input id="p-name" class="text-input" maxlength="40" autocomplete="off" placeholder="A Günü, Bacak günü, Full body…" value="${p ? esc(p.name) : ''}"></label><p class="err" id="err-pname"></p>
         <div class="field"><span class="field-label">Hareketler</span><div id="prog-rows"></div><button class="link-btn" data-action="ex-add">+ Hareket ekle</button></div>
         <p class="err" id="err-prog"></p>
         <button class="btn primary block" data-action="prog-save">Kaydet</button>
         ${p ? '<button class="btn danger-text block" data-action="prog-del">Programı sil</button>' : ''}`,
    sheet => { renderProgRows(); if (!p) sheet.querySelector('#p-name').focus(); });
  }
  function renderProgRows() {
    const box = $('#prog-rows');
    if (!box) return;
    box.innerHTML = state.sheet.rows.map((it, i) => exRowHtml(it, i, false)).join('') || '<p class="muted">Henüz hareket yok.</p>';
  }
  function saveProgram() {
    syncExRows(state.sheet.rows);
    setErr('err-prog', '');
    const name = L.clean($('#p-name').value, 40);
    if (!name) { setErr('err-pname', 'Programın adını yaz'); return; }
    const items = readExRows(state.sheet.rows, 'err-prog');
    if (!items) return;
    const exercises = items.map(it => ({ id: C.newId(), name: it.name, sets: it.sets, reps: it.reps, weight: it.weight }));
    const editing = !!state.sheet.id;
    if (editing) Object.assign(progById(state.sheet.id), { name, exercises });
    else state.data.programs.push({ id: C.newId(), name, exercises, createdAt: Date.now() });
    persist();
    closeSheet();
    render();
    toast(editing ? 'Program güncellendi' : `Program eklendi · ${exercises.length} hareket`);
  }
  async function deleteProgram() {
    const p = progById(state.sheet && state.sheet.id);
    if (!p) return;
    const ok = await askConfirm({ title: `${p.name} silinsin mi?`, text: 'Bu programla işlediğin antrenmanlar silinmez.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.programs = state.data.programs.filter(x => x.id !== p.id);
    for (const w of state.data.workouts) if (w.programId === p.id) w.programId = null;
    persist();
    closeSheet();
    render();
    toast('Program silindi');
  }

  Object.assign(ACT, {
    'spor-day': el => openSporDay(el.dataset.date),
    'spor-month': el => { state.sporMonth = C.addMonths(state.sporMonth, Number(el.dataset.d)); render(); },
    'spor-view': el => {
      const view = el.dataset.view;
      if (view === state.sporView) return;
      if (view === 'ay') {
        const end = C.addDays(state.sporAnchor, 6);
        state.sporAnchor = L.monthStart(state.sporAnchor <= state.today && state.today <= end ? state.today : C.addDays(state.sporAnchor, 3));
      } else {
        state.sporAnchor = L.monthStart(state.today) === state.sporAnchor ? L.weekStart(state.today) : L.weekStart(state.sporAnchor);
      }
      state.sporView = view;
      render();
    },
    'spor-prev': () => { state.sporAnchor = state.sporView === 'ay' ? C.addMonths(L.monthStart(state.sporAnchor), -1) : C.addDays(state.sporAnchor, -7); render(); },
    'spor-next': () => { state.sporAnchor = state.sporView === 'ay' ? C.addMonths(L.monthStart(state.sporAnchor), 1) : C.addDays(state.sporAnchor, 7); render(); },
    'wo-new': el => openWorkoutSheet({ date: el.dataset.date, programId: el.dataset.program || null }),
    'wo-edit': el => openWorkoutSheet({ id: el.dataset.id }),
    'wo-save': () => saveWorkout(),
    'wo-del': () => deleteWorkout(),
    'wo-item-add': () => {
      syncExRows(state.sheet.items);
      if (state.sheet.items.length >= 30) return;
      state.sheet.items.push({ name: '', sets: '', reps: '', weight: '', done: true });
      renderWoItems();
      const inputs = document.querySelectorAll('#sheet-root [data-ex-name]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'wo-item-del': el => { syncExRows(state.sheet.items); state.sheet.items.splice(Number(el.dataset.i), 1); renderWoItems(); },
    'wo-item-done': el => { syncExRows(state.sheet.items); const it = state.sheet.items[Number(el.dataset.i)]; if (it) it.done = !it.done; renderWoItems(); },
    'prog-add': () => openProgramSheet(null),
    'prog-edit': el => openProgramSheet(el.dataset.id),
    'prog-save': () => saveProgram(),
    'prog-del': () => deleteProgram(),
    'ex-add': () => {
      syncExRows(state.sheet.rows);
      if (state.sheet.rows.length >= 30) return;
      state.sheet.rows.push({ name: '', sets: '', reps: '', weight: '' });
      renderProgRows();
      const inputs = document.querySelectorAll('#sheet-root [data-ex-name]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'ex-del': el => { syncExRows(state.sheet.rows); state.sheet.rows.splice(Number(el.dataset.i), 1); renderProgRows(); },
  });
  Object.assign(CLEAR_ERR, { 'w-title': 'err-wtitle', 'w-min': 'err-wo', 'w-kcal': 'err-wo', 'p-name': 'err-pname' });

