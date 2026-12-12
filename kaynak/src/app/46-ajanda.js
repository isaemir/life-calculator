  /* ================= AJANDA: her şey tek takvimde, önemli günler ================= */
  const AG_ICON = { todo: 'todo', ders: 'exam', arac: 'car', spor: 'dumbbell', odeme: 'repeat', gun: 'gift', borc: 'hand' };
  const EV_ICON = { dogum: 'gift', yildonumu: 'heart', diger: 'star' };
  const countdownText = n => (n === 0 ? 'bugün' : n === 1 ? 'yarın' : `${n} gün sonra`);

  function renderAjanda() {
    if (!state.agMonth) state.agMonth = L.monthStart(state.today);
    if (!state.agSel) state.agSel = state.today;
    return topbar('Ajanda', 'Yapılacaklar, dersler, ödemeler ve önemli günler bir arada')
      + agendaCalendarCard()
      + agendaDayCard()
      + agendaUpcomingCard()
      + eventsCard();
  }
  function agendaCalendarCard() {
    const month = state.agMonth;
    const grid = L.monthGrid(month, state.today, null);
    const days = PL.agendaDays(state.data, grid[0][0].date, grid[grid.length - 1][6].date);
    const head = L.WEEKDAYS_SHORT.map(n => `<span>${n}</span>`).join('');
    const cells = grid.flat().map(c => {
      const kinds = Array.from(new Set(days[c.date] || []));
      const dots = kinds.slice(0, 3).map(k => `<i class="ag-dot k-${k}"></i>`).join('');
      const count = (days[c.date] || []).length;
      return `<button class="cal-day ag${c.inMonth ? '' : ' out'}${c.isToday ? ' today' : ''}${c.date === state.agSel ? ' sel' : ''}" data-action="ag-day" data-date="${c.date}" aria-label="${esc(K.fmtDayFull(c.date))}${count ? `, ${count} kayıt` : ''}">${c.day}${dots ? `<span class="ag-dots">${dots}</span>` : ''}</button>`;
    }).join('');
    const legend = Object.keys(PL.AGENDA_KINDS).map(k => `<span><i class="ag-dot k-${k}"></i>${esc(PL.AGENDA_KINDS[k].name)}</span>`).join('');
    return `<section class="card" id="ag-cal">
      <div class="range-nav cal-nav"><button class="icon-btn" data-action="ag-month" data-d="-1" aria-label="Önceki ay">${icon('left')}</button><span class="range-label">${esc(monthLabel(month))}</span><button class="icon-btn" data-action="ag-month" data-d="1" aria-label="Sonraki ay">${icon('right')}</button></div>
      <div class="cal-grid cal-head">${head}</div>
      <div class="cal-grid">${cells}</div>
      <div class="ag-legend">${legend}</div>
    </section>`;
  }
  function agRow(x) {
    const sub = [x.time, x.sub].filter(Boolean).join(' · ');
    return `<button class="ag-row" data-action="ag-open" data-kind="${x.kind}" data-id="${esc(x.id)}" data-date="${x.date}"${x.courseId ? ` data-course="${esc(x.courseId)}"` : ''}>
      <span class="ag-ico k-${x.kind}">${icon(AG_ICON[x.kind], 18)}</span>
      <span class="grow"><b>${esc(x.title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="ag-kind">${esc(PL.AGENDA_KINDS[x.kind].name)}</span></button>`;
  }
  function agendaDayCard() {
    const d = state.agSel;
    const list = PL.agenda(state.data, d, d);
    return `<section class="card" id="ag-day">
      <div class="section-head"><h2>${esc(C.fmtDayHead(d, state.today))}</h2>${d !== state.today ? `<button class="link-btn" data-action="ag-today">Bugüne dön</button>` : ''}</div>
      ${list.length ? list.map(agRow).join('') : '<p class="empty">Bu gün için kayıt yok.</p>'}
      <div class="btn-row card-actions"><button class="btn" data-action="ag-add-todo" data-date="${d}">${icon('todo', 18)} Yapılacak ekle</button><button class="btn" data-action="ev-add" data-date="${d}">${icon('gift', 18)} Önemli gün ekle</button></div>
    </section>`;
  }
  function agendaUpcomingCard() {
    const list = PL.agenda(state.data, C.addDays(state.today, 1), C.addDays(state.today, 14)).filter(x => x.kind !== 'spor');
    if (!list.length) return '';
    let html = '';
    let last = null;
    for (const x of list.slice(0, 24)) {
      if (x.date !== last) { html += `<div class="day-head">${esc(C.fmtDayHead(x.date, state.today))}</div>`; last = x.date; }
      html += agRow(x);
    }
    return `<section class="card" id="ag-next"><div class="section-head"><h2>Önümüzdeki iki hafta</h2><span class="muted">${list.length} kayıt</span></div>${html}</section>`;
  }
  function eventsCard() {
    const list = state.data.events.map(ev => ({ ev, date: PL.occurrence(ev, state.today) })).filter(x => x.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    const rows = list.map(({ ev, date }) => {
      const n = C.daysBetween(state.today, date);
      return `<button class="ag-row" data-action="ev-edit" data-id="${esc(ev.id)}"><span class="ag-ico k-gun">${icon(EV_ICON[ev.kind], 18)}</span>
        <span class="grow"><b>${esc(ev.title)}</b><small>${esc(C.fmtDayLong(date))} · ${esc(PL.eventLabel(ev, date))}</small></span><span class="ag-kind${n <= 7 ? ' soon' : ''}">${esc(countdownText(n))}</span></button>`;
    }).join('');
    return `<section class="card" id="events">
      <div class="section-head"><h2>Önemli günler</h2>${list.length ? `<span class="muted">${list.length}</span>` : ''}</div>
      ${rows || '<p class="empty">Doğum günleri, yıldönümleri… Her yıl kendiliğinden hatırlatırım.</p>'}
      <button class="btn block" data-action="ev-add">${icon('gift', 18)} Önemli gün ekle</button>
    </section>`;
  }

  function openEventSheet(id, presetDate) {
    const ev = id ? state.data.events.find(x => x.id === id) : null;
    if (id && !ev) return;
    state.sheet = { kind: 'event', id: ev ? ev.id : null, evKind: ev ? ev.kind : 'dogum' };
    const kinds = PL.EVENT_KINDS.map(k => `<button type="button" class="seg-btn${state.sheet.evKind === k.id ? ' sel' : ''}" data-action="ev-kind" data-kind="${k.id}" role="radio" aria-checked="${state.sheet.evKind === k.id}">${icon(EV_ICON[k.id], 20)}${esc(k.name)}</button>`).join('');
    openSheet(sheetHead(ev ? 'Önemli günü düzenle' : 'Önemli gün ekle')
      + `<div class="seg" id="ev-kinds">${kinds}</div>
         <label class="field"><span class="field-label">Kimin ya da ne?</span><input id="ev-title" class="text-input" maxlength="60" autocomplete="off" placeholder="ör. Annemin doğum günü" value="${ev ? esc(ev.title) : ''}"></label><p class="err" id="err-evtitle"></p>
         <label class="field-row"><span>Tarih</span><input type="date" id="ev-date" min="1900-01-01" max="2199-12-31" value="${ev ? ev.date : (presetDate || state.today)}"></label>
         <p class="hint">Doğum günlerinde doğum yılını girersen kaç yaşına girdiğini de yazarım.</p>
         <label class="toggle-row"><span>Her yıl tekrarla</span><input type="checkbox" class="switch" id="ev-yearly"${!ev || ev.yearly ? ' checked' : ''}></label>
         <textarea id="ev-note" class="text-input area" rows="2" maxlength="200" placeholder="Not (isteğe bağlı): hediye fikri…">${ev ? esc(ev.note) : ''}</textarea>
         <button class="btn primary block" data-action="ev-save">Kaydet</button>
         ${ev ? '<button class="btn danger-text block" data-action="ev-del">Sil</button>' : ''}`,
    sheet => { if (!ev) sheet.querySelector('#ev-title').focus(); });
  }
  function saveEvent() {
    const title = L.clean($('#ev-title').value, 60);
    const date = $('#ev-date').value;
    let ok = true;
    if (!title) { setErr('err-evtitle', 'Bir ad yaz'); ok = false; }
    if (!PL.isDate(date)) { toast('Geçerli bir tarih seç', 'warn'); ok = false; }
    if (!ok) return;
    const rec = { title, date, kind: state.sheet.evKind, yearly: $('#ev-yearly').checked, note: L.cleanMulti($('#ev-note').value, 200) };
    const editing = !!state.sheet.id;
    if (editing) Object.assign(state.data.events.find(x => x.id === state.sheet.id), rec);
    else state.data.events.push(Object.assign({ id: C.newId(), createdAt: Date.now() }, rec));
    persist();
    closeSheet();
    render();
    const next = PL.occurrence(rec, state.today);
    toast(next ? `Kaydedildi · ${countdownText(C.daysBetween(state.today, next))}` : 'Kaydedildi');
  }
  async function deleteEvent() {
    const ev = state.data.events.find(x => x.id === (state.sheet && state.sheet.id));
    if (!ev) return;
    const ok = await askConfirm({ title: `${ev.title} silinsin mi?`, text: 'Bu gün artık hatırlatılmaz.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.events = state.data.events.filter(x => x.id !== ev.id);
    persist();
    closeSheet();
    render();
    toast('Silindi');
  }
  /* Ajandadaki bir kayda dokununca kendi bölümünde açılır */
  function openAgendaItem(el) {
    const id = el.dataset.id;
    switch (el.dataset.kind) {
      case 'todo': go('yapilacak', { after: () => openTodoSheet(id) }); break;
      case 'ders': go('ders', { after: () => { if (el.dataset.course) { state.courseId = el.dataset.course; render({ anim: 'r' }); } } }); break;
      case 'arac': go('arac', { after: () => openReminderSheet(id) }); break;
      case 'spor': go('spor', { after: () => openSporDay(el.dataset.date) }); break;
      case 'odeme': openRecurringSheet(id); break;
      case 'gun': openEventSheet(id); break;
      case 'borc': openDebt(id); break;
      default: break;
    }
  }

  Object.assign(ACT, {
    'ag-month': el => { state.agMonth = C.addMonths(state.agMonth, Number(el.dataset.d)); render(); },
    'ag-day': el => { state.agSel = el.dataset.date; if (state.agSel.slice(0, 7) !== state.agMonth.slice(0, 7)) state.agMonth = L.monthStart(state.agSel); render(); },
    'ag-today': () => { state.agSel = state.today; state.agMonth = L.monthStart(state.today); render(); },
    'ag-open': el => openAgendaItem(el),
    'ag-add-todo': el => openTodoSheet(null, el.dataset.date),
    'ev-add': el => openEventSheet(null, el.dataset.date),
    'ev-edit': el => openEventSheet(el.dataset.id),
    'ev-kind': el => {
      if (!state.sheet) return;
      state.sheet.evKind = el.dataset.kind;
      document.querySelectorAll('#ev-kinds .seg-btn').forEach(b => { const on = b.dataset.kind === state.sheet.evKind; b.classList.toggle('sel', on); b.setAttribute('aria-checked', on); });
    },
    'ev-save': () => saveEvent(),
    'ev-del': () => deleteEvent(),
  });
  Object.assign(ENTER, { 'ev-title': () => saveEvent() });
  Object.assign(CLEAR_ERR, { 'ev-title': 'err-evtitle' });
