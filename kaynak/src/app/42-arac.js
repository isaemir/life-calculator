  /* ================= ARAÇ ================= */
  const REM_ICON = { muayene: 'exam', sigorta: 'shield', kasko: 'shieldCheck', bakim: 'wrench', diger: 'calendar' };
  const REM_SHORT = { muayene: 'Muayene', sigorta: 'Sigorta', kasko: 'Kasko', bakim: 'Bakım', diger: 'Diğer' };
  const remById = id => state.data.carReminders.find(r => r.id === id) || null;
  const fmtDateYear = date => `${K.fmtDayFull(date)}${date.slice(0, 4) !== state.today.slice(0, 4) ? ' ' + date.slice(0, 4) : ''}`;

  function renderArac() {
    const f = L.fuelStats(state.data);
    const sub = f.avgL100 !== null ? `Ortalama ${L.fmt1(f.avgL100)} L/100 km` : 'Yakıt, tüketim ve hatırlatmalar';
    return topbar('Araç', sub) + fuelCard(f) + remindersCard();
  }
  function fuelCard(f) {
    const res = C.compute(state.data, state.today);
    const list = L.fuelEntries(state.data).slice(0, 6);
    const rows = list.map(e => {
      const sub = [e.liters ? `${L.fmt1(e.liters)} L` : '', e.km ? `${K.fmtNum(e.km)} km` : '', e.note].filter(Boolean).join(' · ');
      return `<button class="mv" data-action="edit" data-kind="expense" data-id="${esc(e.id)}">${ico('yakit', true)}<span class="mv-main"><span class="mv-title">${esc(C.fmtDayHead(e.date, state.today))}</span>${sub ? `<span class="mv-sub">${esc(sub)}</span>` : ''}</span><span class="mv-amt">${C.fmtMoney(e.amount)}</span></button>`;
    }).join('');
    const hint = f.kmCount < 2
      ? '<p class="hint">Yakıt alırken km sayacını ve litreyi de yazarsan ortalama tüketimi ve km başı maliyeti hesaplarım. Yakıt kayıtları Kasa\'daki Araç Yakıtı kalemiyle aynıdır; iki kez girmen gerekmez.</p>'
      : `<p class="hint">Son ${K.fmtNum(f.distance)} km üzerinden hesaplandı${f.pricePerL ? ` · son alımda litresi ${C.fmtMoney(f.pricePerL)}` : ''}.</p>`;
    return `<section class="card" id="fuel">
      <div class="section-head"><h2>Yakıt</h2>${f.lastKm ? `<span class="muted">${K.fmtNum(f.lastKm)} km</span>` : ''}</div>
      <div class="stat3"><div><span>Tüketim</span><b>${f.avgL100 !== null ? `${L.fmt1(f.avgL100)} L` : '—'}</b><small>100 km'de</small></div><div><span>Km başı</span><b>${f.costPerKm ? C.fmtMoney(Math.round(f.costPerKm)) : '—'}</b><small>yakıt maliyeti</small></div><div><span>Bu dönem</span><b>${moneyShort(res.current.byCat.yakit)}</b><small>yakıta giden</small></div></div>
      ${hint}
      ${rows ? `<div class="mini-head">Son alımlar</div>${rows}` : ''}
      <button class="btn primary block" data-action="fuel-add">${icon('plus', 18)} Yakıt ekle</button>
    </section>`;
  }
  function remindersCard() {
    const list = L.reminders(state.data, state.today);
    const rows = list.map(r => `<button class="rem-row" data-action="rem-edit" data-id="${esc(r.id)}">${ico(REM_ICON[r.type], true)}<span class="grow"><b>${esc(r.title)}</b><small>${esc(fmtDateYear(r.date))}</small></span><span class="countdown ${carUrgency(r.daysLeft)}">${esc(S.countdown(r.daysLeft))}</span></button>`).join('');
    const future = list.filter(r => r.daysLeft >= 0);
    return `<section class="card" id="reminders">
      <div class="section-head"><h2>Hatırlatmalar</h2></div>
      ${rows || '<p class="empty">Muayene, trafik sigortası, kasko ve bakım tarihlerini ekle. 30 gün kala Bugün ekranında görünür; istersen takvimine de eklersin.</p>'}
      <div class="btn-row"><button class="btn primary" data-action="rem-add">${icon('plus', 18)} Hatırlatma ekle</button>${future.length ? `<button class="btn" data-action="rem-ics-all">${icon('calendar', 18)} Takvime ekle</button>` : ''}</div>
    </section>`;
  }
  function openReminderSheet(id) {
    const r = id ? remById(id) : null;
    if (id && !r) return;
    state.sheet = { kind: 'reminder', id: r ? r.id : null, type: r ? r.type : 'muayene' };
    const types = L.REMINDER_TYPES.map(t => `<button type="button" class="seg-btn${state.sheet.type === t.id ? ' sel' : ''}" data-action="rem-type" data-rtype="${t.id}" role="radio" aria-checked="${state.sheet.type === t.id}">${icon(REM_ICON[t.id], 20)}${REM_SHORT[t.id]}</button>`).join('');
    const next = r ? L.renewDate(r) : null;
    openSheet(sheetHead(r ? 'Hatırlatmayı düzenle' : 'Hatırlatma ekle')
      + `<div class="seg five" role="radiogroup" aria-label="Tür">${types}</div>
         <label class="field"><span class="field-label">Başlık</span><input id="r-title" class="text-input" maxlength="40" autocomplete="off" placeholder="${esc(L.REMINDER[state.sheet.type].name)}" value="${r ? esc(r.title) : ''}"></label>
         ${dateRow(r ? r.date : state.today)}
         <textarea id="r-note" class="text-input area" rows="2" maxlength="200" placeholder="Not (isteğe bağlı): poliçe no, servis, km…">${r ? esc(r.note) : ''}</textarea>
         <button class="btn primary block" data-action="rem-save">Kaydet</button>
         ${r && next ? `<button class="btn block" data-action="rem-renew">${icon('refresh', 18)} Yeniledim · yeni tarih ${esc(fmtDateYear(next))}</button>` : ''}
         ${r ? `<button class="btn block" data-action="rem-ics">${icon('calendar', 18)} Takvime ekle</button><button class="btn danger-text block" data-action="rem-del">Hatırlatmayı sil</button>` : ''}`);
  }
  function saveReminder() {
    const type = state.sheet.type;
    const title = L.clean($('#r-title').value, 40) || L.REMINDER[type].name;
    const date = $('#f-date').value;
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
    const note = L.cleanMulti($('#r-note').value, 200);
    const editing = !!state.sheet.id;
    if (editing) Object.assign(remById(state.sheet.id), { type, title, date, note });
    else state.data.carReminders.push({ id: C.newId(), type, title, date, note, createdAt: Date.now() });
    persist();
    closeSheet();
    render();
    toast(`${editing ? 'Güncellendi' : 'Eklendi'} · ${S.countdown(C.daysBetween(state.today, date)).toLocaleLowerCase('tr-TR')}`);
  }
  function openIcsFor(events, count) {
    if (!events.length) { toast('Takvime eklenecek kayıt yok', 'warn'); return; }
    const ics = S.buildIcs(events);
    state.sheet = { kind: 'ics', ics, count };
    openSheet(sheetHead('Takvime ekle')
      + `<p class="hint">${count === 1 ? 'Bu kayıt' : `${count} kayıt`} hatırlatmalı olarak ${CAL_TO} eklenecek.</p>
         <button class="btn primary block" data-action="ics-open">${icon('calendar', 18)} Takvimde aç</button>
         <button class="btn block" data-action="ics-file">${icon('share', 18)} Dosya olarak paylaş</button>
         <p class="hint">${ICS_HINT}</p>`);
  }

  Object.assign(ACT, {
    'fuel-add': () => openExpenseSheet(null, 'yakit'),
    'rem-add': () => openReminderSheet(null),
    'rem-edit': el => openReminderSheet(el.dataset.id),
    'rem-save': () => saveReminder(),
    'rem-type': el => {
      state.sheet.type = el.dataset.rtype;
      document.querySelectorAll('#sheet-root [data-rtype]').forEach(b => { const on = b.dataset.rtype === state.sheet.type; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); });
      const t = $('#r-title');
      if (t) t.placeholder = L.REMINDER[state.sheet.type].name;
    },
    'rem-renew': () => {
      const r = remById(state.sheet && state.sheet.id);
      const next = r && L.renewDate(r);
      if (!next) return;
      const old = r.date;
      r.date = next;
      persist();
      closeSheet();
      render();
      toast(`${r.title}: yeni tarih ${fmtDateYear(next)}`, null, { label: 'Geri al', run: () => { r.date = old; persist(); render(); } });
    },
    'rem-ics': () => { const r = remById(state.sheet && state.sheet.id); if (r) openIcsFor([L.reminderEvent(r)], 1); },
    'rem-ics-all': () => { const list = L.reminders(state.data, state.today).filter(r => r.daysLeft >= 0); openIcsFor(list.map(L.reminderEvent), list.length); },
    'rem-del': async () => {
      const r = remById(state.sheet && state.sheet.id);
      if (!r) return;
      const ok = await askConfirm({ title: 'Hatırlatma silinsin mi?', text: r.title, ok: 'Sil', danger: true });
      if (!ok) return;
      state.data.carReminders = state.data.carReminders.filter(x => x.id !== r.id);
      persist();
      closeSheet();
      render();
      toast('Silindi');
    },
  });

