  /* ================= DERS ================= */
  const courseById = id => (id ? state.data.courses.find(c => c.id === id) || null : null);
  const courseName = id => { const c = courseById(id); return c ? c.name : 'Genel'; };
  const courseOptions = (selected, generalLabel) => `<option value="">${esc(generalLabel || 'Genel')}</option>`
    + state.data.courses.map(c => `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  const TASK_ICON = { odev: 'pencil', sunum: 'screen', sinav: 'exam', diger: 'dot' };
  const MODE_LABEL = { focus: 'Odak', short: 'Kısa mola', long: 'Uzun mola' };

  function renderDers() {
    if (state.courseId) {
      const c = courseById(state.courseId);
      if (c) return renderCoursePage(c);
      state.courseId = null;
    }
    const st = S.stats(state.data, state.today);
    return topbar('Ders', `Bu hafta ${S.fmtDur(st.weekMin)} çalıştın`)
      + studyTodayCard()
      + timerCard()
      + weekCard(st)
      + tasksCard(null)
      + cardsCard(null)
      + coursesCard()
      + programCard()
      + aiStudyCard();
  }

  function studyTodayCard() {
    const d = state.data;
    if (!d.courses.length && !d.tasks.length) {
      return `<div class="notice"><div><b>Hoş geldin.</b> Önce derslerini ekle: hoca, AKTS, sınav ağırlıkları ve ders saatleri. Sonra ödev, sunum ve sınav tarihlerini girersin.<br><button class="link-btn" data-action="course-add">+ İlk dersini ekle</button></div></div>`;
    }
    const classes = S.classesOn(d, state.today);
    const next = S.upcoming(d, state.today).slice(0, 3);
    const classRows = classes.length
      ? classes.map(x => `<button class="mini-row" data-action="open-course" data-id="${esc(x.course.id)}"><span class="mini-time">${esc(S.slotTime(x.slot))}</span><span class="grow">${esc(x.course.name)}</span>${x.slot.place ? `<span class="muted">${esc(x.slot.place)}</span>` : ''}</button>`).join('')
      : '<p class="muted mini-empty">Bugün dersin yok.</p>';
    const taskRows = next.length
      ? next.map(tk => `<button class="mini-row" data-action="task-edit" data-id="${esc(tk.id)}"><span class="mini-time">${esc(S.TASK[tk.type].name)}</span><span class="grow">${esc(tk.title)}</span><span class="countdown ${S.urgency(tk)}">${esc(S.countdown(tk.daysLeft))}</span></button>`).join('')
      : '<p class="muted mini-empty">Yaklaşan ödev, sunum ya da sınav yok.</p>';
    return `<section class="card"><div class="eyebrow">Bugün · ${esc(K.fmtDayFull(state.today))}</div>
      <div class="mini-head">Dersler</div>${classRows}
      <div class="mini-head">Yaklaşanlar</div>${taskRows}
    </section>`;
  }

  /* ----- Çalışma sayacı ----- */
  function durFor(mode) {
    const s = state.data.settings.study;
    return mode === 'focus' ? s.focusMin : mode === 'short' ? s.shortMin : s.longMin;
  }
  function timerCard() {
    const tm = state.data.timer;
    const mode = tm ? tm.mode : state.tmMode;
    const total = (tm ? tm.durationMin : durFor(mode)) * 60000;
    const left = tm ? S.timerLeft(tm, Date.now()) : total;
    const running = !!tm && tm.pausedLeftMs === null;
    const paused = !!tm && tm.pausedLeftMs !== null;
    const modes = S.MODES.map(m => `<button data-action="tm-mode" data-mode="${m}" class="${m === mode ? 'sel' : ''}"${tm ? ' disabled' : ''} aria-pressed="${m === mode}">${MODE_LABEL[m]}<small>${m === mode && tm ? tm.durationMin : durFor(m)} dk</small></button>`).join('');
    let course = '';
    if (mode === 'focus') {
      course = tm
        ? `<p class="muted center">Ders: <b>${esc(courseName(tm.courseId))}</b></p>`
        : (state.data.courses.length ? `<label class="field-row"><span>Ders</span><select id="tm-course" class="inline-select">${courseOptions(state.tmCourse)}</select></label>` : '');
    }
    let buttons;
    if (running) buttons = `<button class="btn" data-action="tm-pause">${icon('pause', 18)} Duraklat</button><button class="btn primary" data-action="tm-finish">${icon('check', 18)} Bitir</button>`;
    else if (paused) buttons = `<button class="btn primary" data-action="tm-resume">${icon('play', 18)} Devam et</button><button class="btn" data-action="tm-finish">${icon('check', 18)} Bitir</button>`;
    else buttons = `<button class="btn primary" data-action="tm-start">${icon('play', 18)} Başlat</button>`;
    const status = paused ? 'duraklatıldı' : running ? 'kalan süre' : 'hazır';
    return `<section class="card" id="timer">
      <div class="section-head"><h2>Çalışma sayacı</h2><span class="muted">${MODE_LABEL[mode]}</span></div>
      <div class="seg2 three">${modes}</div>
      <div class="timer-face"><div class="ring-wrap timer-ring" id="tm-ring">${ring(1 - left / total, false)}<div class="ring-center"><div class="timer-num" id="tm-left">${S.fmtClock(left)}</div><div class="ring-of">${status}</div></div></div></div>
      ${course}
      <div class="btn-row">${buttons}</div>
      ${paused ? '<div class="link-row"><button class="link-btn" data-action="tm-reset">Sıfırla</button><button class="link-btn" data-action="session-add">Elle süre ekle</button></div>' : '<button class="link-btn block-link" data-action="session-add">Elle çalışma süresi ekle</button>'}
    </section>`;
  }

  let audioCtx = null;
  function unlockAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx && AC) audioCtx = new AC();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
  function beep() {
    if (!audioCtx) return;
    try {
      const t0 = audioCtx.currentTime;
      [0, 0.32, 0.64].forEach(off => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, t0 + off);
        g.gain.exponentialRampToValueAtTime(0.3, t0 + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.26);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(t0 + off);
        o.stop(t0 + off + 0.3);
      });
    } catch (e) { /* ses yok */ }
  }
  let wakeLock = null;
  async function keepAwake(on) {
    if (NATIVE) { try { window.LCAndroid.keepScreenOn(!!on); } catch (e) { /* yok */ } return; }
    try {
      if (on && 'wakeLock' in navigator && !wakeLock && !document.hidden) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) {
        const w = wakeLock;
        wakeLock = null;
        await w.release();
      }
    } catch (e) { wakeLock = null; }
  }
  function startTimer() {
    unlockAudio();
    const sel = $('#tm-course');
    if (sel) state.tmCourse = sel.value;
    const courseId = state.tmMode === 'focus' && state.tmCourse && courseById(state.tmCourse) ? state.tmCourse : null;
    state.data.timer = { mode: state.tmMode, courseId, startedAt: Date.now(), durationMin: durFor(state.tmMode), pausedLeftMs: null };
    persist();
    keepAwake(true);
    render();
  }
  function pauseTimer() {
    const tm = state.data.timer;
    if (!tm || tm.pausedLeftMs !== null) return;
    tm.pausedLeftMs = S.timerLeft(tm, Date.now());
    tm.startedAt = null;
    persist();
    keepAwake(false);
    render();
  }
  function resumeTimer() {
    const tm = state.data.timer;
    if (!tm || tm.pausedLeftMs === null) return;
    unlockAudio();
    tm.startedAt = Date.now() - (tm.durationMin * 60000 - tm.pausedLeftMs);
    tm.pausedLeftMs = null;
    persist();
    keepAwake(true);
    render();
  }
  function resetTimer() { state.data.timer = null; persist(); keepAwake(false); render(); }
  function finishTimer(early) {
    const tm = state.data.timer;
    if (!tm) return;
    const elapsed = tm.durationMin * 60000 - S.timerLeft(tm, Date.now());
    const minutes = early ? Math.floor(elapsed / 60000) : tm.durationMin;
    state.data.timer = null;
    keepAwake(false);
    if (tm.mode === 'focus' && minutes >= 1) {
      state.data.sessions.push({ id: C.newId(), courseId: tm.courseId, date: state.today, minutes, createdAt: Date.now() });
      const todayCount = state.data.sessions.filter(x => x.date === state.today).length;
      state.tmMode = todayCount % 4 === 0 ? 'long' : 'short';
      persist();
      render();
      toast(`${S.fmtDur(minutes)} çalışma kaydedildi${early ? '' : ' · mola zamanı'}`);
    } else {
      state.tmMode = 'focus';
      persist();
      render();
      toast(tm.mode === 'focus' ? 'Bir dakikadan kısa sürdüğü için kaydedilmedi' : 'Mola bitti, hadi devam', tm.mode === 'focus' ? 'warn' : null);
    }
  }
  function checkTimer(withSound) {
    const tm = state.data && state.data.timer;
    if (!tm || tm.pausedLeftMs !== null) return;
    if (S.timerLeft(tm, Date.now()) <= 0) { if (withSound) beep(); finishTimer(false); }
  }
  setInterval(() => {
    const tm = state.data && state.data.timer;
    if (!tm || tm.pausedLeftMs !== null) return;
    const left = S.timerLeft(tm, Date.now());
    if (left <= 0) { checkTimer(true); return; }
    const el = document.getElementById('tm-left');
    if (el) el.textContent = S.fmtClock(left);
    const arc = document.querySelector('#tm-ring circle:nth-of-type(2)');
    if (arc) {
      const c = 2 * Math.PI * 54;
      arc.setAttribute('stroke-dasharray', `${((1 - left / (tm.durationMin * 60000)) * c).toFixed(1)} ${c.toFixed(1)}`);
    }
  }, 1000);

  function weekCard(st) {
    const pct = st.goal ? st.weekMin / st.goal : 0;
    const max = Math.max(30, ...st.week.map(x => x.min));
    const bars = st.week.map((x, i) => `<div class="wbar${x.isToday ? ' today' : ''}"><span class="wbar-col"><span style="height:${Math.round(x.min / max * 100)}%"></span></span><small>${S.WEEKDAYS_SHORT[i]}</small></div>`).join('');
    const per = Object.entries(st.perCourse).sort((a, b) => b[1] - a[1]);
    const perMax = Math.max(1, ...per.map(p => p[1]));
    const perRows = per.map(([cid, min]) => `<div class="per-row"><span class="grow">${esc(courseName(cid))}</span><span class="per-bar"><span style="width:${Math.round(min / perMax * 100)}%"></span></span><b>${esc(S.fmtDur(min))}</b></div>`).join('');
    return `<section class="card">
      <div class="section-head"><h2>Bu hafta</h2><span class="muted">${esc(C.fmtDay(st.weekStart))} – ${esc(C.fmtDay(st.weekEnd))}</span></div>
      <div class="week-top"><div class="ring-wrap mini">${ring(pct, false)}<div class="ring-center"><b class="mini-pct">%${Math.min(999, Math.round(pct * 100))}</b></div></div>
        <div class="week-nums"><div class="week-big">${esc(S.fmtDur(st.weekMin))}</div><div class="muted">Hedef ${esc(S.fmtDur(st.goal))} · bugün ${esc(S.fmtDur(st.todayMin))}</div><div class="muted">${st.streak ? `${st.streak} gündür aralıksız çalışıyorsun` : 'Bugün çalışarak seriyi başlat'}</div></div></div>
      <div class="wbars">${bars}</div>
      ${perRows ? `<div class="per-list">${perRows}</div>` : ''}
    </section>`;
  }

  /* ----- Ödev, sunum, sınav ----- */
  function taskRow(tk, showCourse) {
    const course = showCourse ? courseById(tk.courseId) : null;
    const when = `${K.fmtDayFull(tk.date)}${tk.time ? ' · ' + tk.time : ''}`;
    const u = S.urgency(tk);
    return `<div class="task-row ${u}">
      <button class="check${tk.done ? ' on' : ''}" data-action="task-done" data-id="${esc(tk.id)}" aria-label="${tk.done ? 'Bitmedi olarak işaretle' : 'Bitti olarak işaretle'}" aria-pressed="${tk.done}">${icon('check', 16)}</button>
      <button class="task-main" data-action="task-edit" data-id="${esc(tk.id)}"><span class="task-title">${esc(S.TASK[tk.type].name)}: ${esc(tk.title)}</span><span class="task-sub">${esc(when)}${course ? ' · ' + esc(course.name) : ''}</span></button>
      <span class="countdown ${u}">${tk.done ? 'bitti' : esc(S.countdown(tk.daysLeft))}</span>
    </div>`;
  }
  function tasksCard(courseId) {
    const list = S.upcoming(state.data, state.today, { includeDone: state.showDoneTasks, courseId });
    const open = S.upcoming(state.data, state.today, { courseId }).filter(t => t.daysLeft >= 0);
    return `<section class="card" id="tasks">
      <div class="section-head"><h2>${courseId ? 'Ödev ve sınavlar' : 'Ödev, sunum ve sınavlar'}</h2><button class="link-btn" data-action="task-toggle-done">${state.showDoneTasks ? 'Bitenleri gizle' : 'Bitenleri göster'}</button></div>
      ${list.length ? list.map(tk => taskRow(tk, !courseId)).join('') : '<p class="empty">Kayıt yok. Teslim ve sınav tarihlerini ekle, geri sayım burada görünsün.</p>'}
      <div class="btn-row"><button class="btn primary" data-action="task-add" data-course="${esc(courseId || '')}">${icon('plus', 18)} Ekle</button>${open.length ? `<button class="btn" data-action="task-ics-all" data-course="${esc(courseId || '')}">${icon('calendar', 18)} Takvime ekle</button>` : ''}</div>
    </section>`;
  }
  function openTaskSheet(id, courseId) {
    const tk = id ? state.data.tasks.find(x => x.id === id) : null;
    if (id && !tk) return;
    state.sheet = { kind: 'task', id: tk ? tk.id : null, type: tk ? tk.type : 'odev' };
    const types = S.TASK_TYPES.map(t => `<button type="button" class="seg-btn${state.sheet.type === t.id ? ' sel' : ''}" data-action="pick-task-type" data-ttype="${t.id}" role="radio" aria-checked="${state.sheet.type === t.id}">${icon(TASK_ICON[t.id], 20)}${esc(t.name)}</button>`).join('');
    openSheet(sheetHead(tk ? 'Kaydı düzenle' : 'Ödev, sunum ya da sınav ekle')
      + `<div class="seg four" role="radiogroup" aria-label="Tür">${types}</div>
         <label class="field"><span class="field-label">Başlık</span><input id="t-title" class="text-input" maxlength="80" autocomplete="off" placeholder="Ders planı ödevi" value="${tk ? esc(tk.title) : ''}"></label><p class="err" id="err-title"></p>
         ${state.data.courses.length ? `<label class="field-row"><span>Ders</span><select id="t-course" class="inline-select">${courseOptions(tk ? tk.courseId : courseId)}</select></label>` : ''}
         ${dateRow(tk ? tk.date : state.today)}
         <label class="field-row"><span>Saat (isteğe bağlı)</span><input type="time" id="t-time" value="${tk && tk.time ? tk.time : ''}"></label>
         <textarea id="t-note" class="text-input area" rows="2" maxlength="300" placeholder="Not (isteğe bağlı): salon, konu, teslim şekli…">${tk ? esc(tk.note) : ''}</textarea>
         <button class="btn primary block" data-action="task-save">Kaydet</button>
         ${tk ? `<button class="btn block" data-action="task-ics" data-id="${esc(tk.id)}">${icon('calendar', 18)} Takvime ekle</button><button class="btn danger-text block" data-action="delete-entry">Kaydı sil</button>` : ''}`,
    sheet => { if (!tk) sheet.querySelector('#t-title').focus(); });
  }
  function saveTask() {
    const title = S.clean($('#t-title').value, 80);
    const date = $('#f-date').value;
    const timeEl = $('#t-time');
    const time = timeEl && S.isHHMM(timeEl.value) ? timeEl.value : null;
    const courseEl = $('#t-course');
    const courseId = courseEl && courseEl.value && courseById(courseEl.value) ? courseEl.value : null;
    const note = S.cleanMulti($('#t-note').value, 300);
    if (!title) { setErr('err-title', 'Başlığı yaz'); return; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
    const rec = { type: state.sheet.type, title, date, time, courseId, note };
    const editing = !!state.sheet.id;
    if (editing) Object.assign(state.data.tasks.find(x => x.id === state.sheet.id), rec);
    else state.data.tasks.push(Object.assign({ id: C.newId(), done: false, createdAt: Date.now() }, rec));
    persist();
    closeSheet();
    render();
    toast(editing ? 'Güncellendi' : `Eklendi · ${S.countdown(C.daysBetween(state.today, date)).toLocaleLowerCase('tr-TR')}`);
  }
  function openIcsSheet(tasks) {
    if (!tasks.length) { toast('Takvime eklenecek kayıt yok', 'warn'); return; }
    const ics = S.buildIcs(tasks.map(t => S.taskEvent(t, courseById(t.courseId))));
    state.sheet = { kind: 'ics', ics, count: tasks.length };
    openSheet(sheetHead('Takvime ekle')
      + `<p class="hint">${tasks.length === 1 ? 'Bu kayıt' : `${tasks.length} kayıt`} hatırlatmalı olarak ${CAL_TO} eklenecek. Saati varsa 1 gün ve 2 saat önce, yoksa bir gün önce ve o gün sabah 09:00'da hatırlatır.</p>
         <button class="btn primary block" data-action="ics-open">${icon('calendar', 18)} Takvimde aç</button>
         <button class="btn block" data-action="ics-file">${icon('share', 18)} Dosya olarak paylaş</button>
         <p class="hint">${ICS_HINT}</p>`);
  }
  const icsName = sh => (sh.count === 1 ? 'LifeCalculator-takvim.ics' : `LifeCalculator-takvim-${sh.count}.ics`);
  function icsOpen() {
    const sh = state.sheet;
    if (!sh || !sh.ics) return;
    if (NATIVE) { nativeFile('saveFile', new Blob([sh.ics], { type: 'text/calendar' }), icsName(sh), ''); return; }
    if (PC) { openOnPc(new Blob([sh.ics], { type: 'text/calendar' }), icsName(sh)); return; }
    const a = document.createElement('a');
    a.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(sh.ics)}`;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function icsFile() {
    const sh = state.sheet;
    if (!sh || !sh.ics) return;
    const blob = new Blob([sh.ics], { type: 'text/calendar' });
    if (NATIVE) { nativeFile('shareFile', blob, icsName(sh), ''); return; }
    shareOrDownload(blob, icsName(sh), 'Life Calculator takvim');
  }

  /* ----- Kartlar ----- */
  function cardsCard(courseId) {
    const cards = state.data.cards.filter(k => !courseId || k.courseId === courseId);
    const due = S.dueCards(state.data, state.today, courseId || undefined);
    let chips = '';
    if (!courseId) {
      const groups = {};
      for (const k of due) groups[k.courseId || ''] = (groups[k.courseId || ''] || 0) + 1;
      const keys = Object.keys(groups);
      if (keys.length > 1) chips = `<div class="chips">${keys.map(cid => `<button class="chip-food" data-action="review" data-scope="${esc(cid || '__genel')}">${esc(courseName(cid))} <small>${groups[cid]}</small></button>`).join('')}</div>`;
    }
    const line = due.length
      ? `<b class="num">${due.length}</b> kart bugün tekrar bekliyor`
      : (cards.length ? 'Bugün tekrar edilecek kart yok, yarın yeniden bak.' : 'Henüz kart yok. Kelime ya da terim ekleyerek başla.');
    return `<section class="card">
      <div class="section-head"><h2>Kelime ve terim kartları</h2>${cards.length ? `<button class="link-btn" data-action="card-manage" data-course="${esc(courseId || '')}">${cards.length} kart</button>` : ''}</div>
      <div class="due-line">${line}</div>${chips}
      <div class="btn-row">${due.length ? `<button class="btn primary" data-action="review" data-scope="${esc(courseId || '__all')}">${icon('cards', 18)} Tekrar et</button>` : ''}<button class="btn" data-action="card-add" data-course="${esc(courseId || '')}">${icon('plus', 18)} Kart ekle</button></div>
    </section>`;
  }
  function openCardSheet(courseId) {
    state.sheet = { kind: 'card' };
    openSheet(sheetHead('Kart ekle')
      + `${state.data.courses.length ? `<label class="field-row"><span>Ders</span><select id="k-course" class="inline-select">${courseOptions(courseId)}</select></label>` : ''}
         <label class="field"><span class="field-label">Ön yüz (kelime ya da terim)</span><input id="k-front" class="text-input" maxlength="200" autocomplete="off" placeholder="scaffolding"></label>
         <label class="field"><span class="field-label">Arka yüz (anlamı)</span><input id="k-back" class="text-input" maxlength="200" autocomplete="off" placeholder="öğrenciye geçici destek verme"></label>
         <div class="field"><span class="field-label">ya da toplu ekle</span><textarea id="k-bulk" class="text-input area" rows="4" placeholder="Her satıra bir kart: kelime = anlam"></textarea></div>
         <p class="err" id="err-card"></p>
         <button class="btn primary block" data-action="card-save">Kaydet</button>`,
    sheet => sheet.querySelector('#k-front').focus());
  }
  function saveCards() {
    const courseEl = $('#k-course');
    const courseId = courseEl && courseEl.value && courseById(courseEl.value) ? courseEl.value : null;
    const front = S.clean($('#k-front').value, 200);
    const back = S.clean($('#k-back').value, 200);
    const bulkText = $('#k-bulk').value;
    const items = [];
    if (front || back) {
      if (!front || !back) { setErr('err-card', 'Kartın iki yüzünü de yaz'); return; }
      items.push({ front, back });
    }
    const bulk = S.parseCardLines(bulkText);
    if (bulkText.trim() && !bulk.length) { setErr('err-card', 'Toplu eklemede her satır "kelime = anlam" biçiminde olmalı'); return; }
    items.push(...bulk);
    if (!items.length) { setErr('err-card', 'Kartın iki yüzünü yaz'); return; }
    const now = Date.now();
    items.forEach((it, i) => state.data.cards.push({ id: C.newId(), courseId, front: it.front, back: it.back, box: 1, due: state.today, createdAt: now + i }));
    persist();
    closeSheet();
    render();
    toast(items.length === 1 ? 'Kart eklendi' : `${items.length} kart eklendi`);
  }
  function openCardManage(courseId) {
    const list = state.data.cards.filter(k => !courseId || k.courseId === courseId).slice().sort((a, b) => a.front.localeCompare(b.front, 'tr'));
    const rows = list.map(k => `<div class="card-row"><span class="grow"><b>${esc(k.front)}</b><small>${esc(k.back)}</small><small>${esc(courseName(k.courseId))} · kutu ${k.box} · sonraki tekrar ${esc(K.fmtDayFull(k.due))}</small></span><button class="icon-btn sm" data-action="card-del" data-id="${esc(k.id)}" aria-label="Sil">${icon('trash')}</button></div>`).join('');
    const html = sheetHead(`Kartlar (${list.length})`) + (rows || '<p class="empty">Kart yok.</p>');
    const already = state.sheet && state.sheet.kind === 'card-manage' ? document.querySelector('#sheet-root.open .sheet') : null;
    state.sheet = { kind: 'card-manage', courseId };
    if (already) already.innerHTML = html;
    else openSheet(html);
  }
  function startReview(scope) {
    let list = S.dueCards(state.data, state.today);
    if (scope === '__genel') list = list.filter(k => k.courseId === null);
    else if (scope && scope !== '__all') list = list.filter(k => k.courseId === scope);
    if (!list.length) { toast('Tekrar edilecek kart yok'); return; }
    state.sheet = { kind: 'review', queue: list.map(k => k.id), idx: 0, flipped: false, seen: {}, right: 0, wrong: 0 };
    openSheet('<div id="review"></div>', () => renderReview());
  }
  function renderReview() {
    const sh = state.sheet;
    const box = $('#review');
    if (!box || !sh || sh.kind !== 'review') return;
    if (sh.idx >= sh.queue.length) {
      box.innerHTML = sheetHead('Kart tekrarı') + `<div class="review-done"><div class="lock-logo">${icon('check', 30)}</div><h2>Bugünlük bitti</h2>
        <p class="hint center">${sh.right} kartı bildin${sh.wrong ? `, ${sh.wrong} kart yarın yeniden sorulacak` : ''}.</p>
        <button class="btn primary block" data-action="close-sheet-render">Kapat</button></div>`;
      return;
    }
    const card = state.data.cards.find(k => k.id === sh.queue[sh.idx]);
    if (!card) { sh.idx++; renderReview(); return; }
    box.innerHTML = sheetHead('Kart tekrarı') + `<div class="review-progress">${sh.idx + 1} / ${sh.queue.length}</div>
      <button class="flash${sh.flipped ? ' flipped' : ''}" data-action="card-flip" aria-label="Kartı çevir"><span class="flash-course">${esc(courseName(card.courseId))}</span><span class="flash-front">${esc(card.front)}</span>${sh.flipped ? `<span class="flash-line"></span><span class="flash-back">${esc(card.back)}</span>` : '<span class="flash-hint">Anlamını düşün, sonra çevir</span>'}</button>
      ${sh.flipped ? '<div class="btn-row"><button class="btn" data-action="card-wrong">Bilmedim</button><button class="btn primary" data-action="card-right">Bildim</button></div>' : '<button class="btn primary block" data-action="card-flip">Çevir</button>'}`;
  }
  function answerCard(knew) {
    const sh = state.sheet;
    if (!sh || sh.kind !== 'review' || !sh.flipped) return;
    const id = sh.queue[sh.idx];
    const card = state.data.cards.find(k => k.id === id);
    if (card && !sh.seen[id]) {
      sh.seen[id] = true;
      S.reviewCard(card, knew, state.today);
      persist();
      if (knew) sh.right++; else sh.wrong++;
    }
    if (!knew) sh.queue.push(id);
    sh.idx++;
    sh.flipped = false;
    renderReview();
  }

  /* ----- Derslerim ----- */
  function coursesCard() {
    const list = state.data.courses;
    const totalAkts = list.reduce((s, c) => s + c.akts, 0);
    const rows = list.map(c => {
      const g = S.weightedAverage(c);
      const tp = S.topicProgress(c);
      const ab = S.absence(c);
      const subs = [c.teacher, c.akts ? `${S.fmt1(c.akts)} AKTS` : '', tp.total ? `konular %${tp.pct}` : ''].filter(Boolean).join(' · ');
      const grade = g.complete ? `<span class="grade-part"><b>${S.fmt1(g.avg)}</b><small>ortalama</small></span>` : '<span class="muted">—</span>';
      const absWarn = ab.level !== 'ok' ? `<span class="limit ${ab.level}">Devamsızlık ${ab.count}/${ab.limit} saat</span>` : '';
      return `<button class="course-row" data-action="open-course" data-id="${esc(c.id)}">
        <span class="badge">${esc(S.initials(c.name))}</span>
        <span class="course-main"><span class="course-name">${esc(c.name)}</span>${subs ? `<span class="course-sub">${esc(subs)}</span>` : ''}${absWarn}</span>
        ${grade}
      </button>`;
    }).join('');
    return `<section class="card">
      <div class="section-head"><h2>Derslerim</h2>${list.length ? `<span class="muted">${list.length} ders · ${S.fmt1(totalAkts)} AKTS</span>` : ''}</div>
      ${rows || '<p class="empty">Henüz ders eklemedin.</p>'}
      <button class="btn primary block" data-action="course-add">${icon('plus', 18)} Ders ekle</button>
    </section>`;
  }
  function programCard() {
    if (!state.data.courses.length) return '';
    const days = S.weekProgram(state.data).filter(x => x.items.length);
    const todayDow = S.dayOfWeek(state.today);
    const body = days.length
      ? days.map(x => `<div class="day-block"><div class="day-title${x.day === todayDow ? ' today' : ''}"><span>${x.name}</span></div>${x.items.map(it => `<div class="food-line"><span>${esc(it.course.name)}${it.slot.place ? ' · ' + esc(it.slot.place) : ''}</span><span>${esc(S.slotTime(it.slot))}</span></div>`).join('')}</div>`).join('')
      : '<p class="empty">Ders saatlerini dersin sayfasındaki "Dersi düzenle"den eklersen burada görünür.</p>';
    return `<section class="card"><div class="section-head"><h2>Haftalık program</h2></div>${body}</section>`;
  }
  function aiStudyCard() {
    return `<section class="card">
      <div class="ai-head">${ico('sparkle')}<div><h2>Yapay zekâyla çalış</h2><p class="hint">${aiCfg() ? 'Konuyu yaz; Asistan (Gemini) uygulamanın içinde anlatır. Ödev sorusunun fotoğrafını da Asistan\'a atabilirsin.' : 'Konuyu yaz; ChatGPT soru hazır yazılmış olarak açılır. Oturum açman gerekmez.'}</p></div></div>
      ${state.data.courses.length ? `<label class="field-row"><span>Ders</span><select id="ai-course" class="inline-select">${courseOptions('', 'Seçilmedi')}</select></label>` : ''}
      <input id="ai-topic" class="text-input" maxlength="100" autocomplete="off" placeholder="Konu, ör. Task-Based Learning" aria-label="Çalışılacak konu">
      <p class="err" id="err-ai"></p>
      <div class="tile-grid"><button class="tile-btn" data-action="ai-study" data-kind="anlat">${icon('book', 21)}Konuyu anlat</button><button class="tile-btn" data-action="ai-study" data-kind="test">${icon('exam', 21)}Test hazırla</button><button class="tile-btn" data-action="ai-study" data-kind="sunum">${icon('screen', 21)}Sunum taslağı</button></div>
    </section>`;
  }

  /* ----- Ders sayfası ----- */
  function gradeResult(c) {
    if (!c.comps.length) return '';
    const g = S.weightedAverage(c);
    const known = g.parts.filter(x => x.score !== null);
    if (!known.length) return '<p class="hint">Notlar açıklandıkça kutulara yaz; yüzdelere göre ortalaman burada hesaplanır.</p>';
    const terms = known.map(x => `${S.fmt1(x.score)} × %${x.pct}`).join(' + ');
    if (g.complete) {
      return `<div class="avg-box"><div class="avg-main"><span class="avg-num">${S.fmt1(g.avg)}</span><span class="avg-label">ortalama</span></div>
        <div class="avg-formula">${terms}${g.total !== 100 ? ` (toplam %${g.total})` : ''}</div></div>`;
    }
    const missing = g.parts.filter(x => x.score === null).map(x => x.name).join(', ');
    return `<div class="avg-box partial"><div class="avg-formula">${terms} = <b>${S.fmt1(g.knownPts)}</b> puan</div>
      <div class="avg-label">${esc(missing)} girilince ortalama çıkar.</div></div>`;
  }
  function renderCoursePage(c) {
    const d = state.data;
    const tp = S.topicProgress(c);
    const ab = S.absence(c);
    const sub = [c.teacher, c.akts ? `${S.fmt1(c.akts)} AKTS` : ''].filter(Boolean).join(' · ');
    const compRows = c.comps.map(k => `<label class="set-row"><span class="set-label">${esc(k.name)} <small class="muted">%${k.pct}</small></span><span class="unit-input"><input inputmode="decimal" autocomplete="off" data-change="score" data-course="${esc(c.id)}" data-comp="${esc(k.id)}" value="${k.score !== null ? esc(String(k.score).replace('.', ',')) : ''}" placeholder="—" aria-label="${esc(k.name)} notu"><span>/100</span></span></label>`).join('');
    const topicRows = c.topics.map(t => `<div class="topic-row st-${t.st}">
        <button class="topic-st" data-action="topic-cycle" data-course="${esc(c.id)}" data-topic="${esc(t.id)}" aria-label="Durumu değiştir">${icon(t.st === 'calisildi' ? 'checkCircle' : t.st === 'tekrar' ? 'refresh' : 'circle', 22)}</button>
        <span class="grow">${esc(t.title)}${t.st !== 'yok' ? `<small>${t.st === 'calisildi' ? 'çalışıldı' : 'tekrar et'}</small>` : ''}</span>
        <button class="icon-btn sm" data-action="topic-ai" data-course="${esc(c.id)}" data-topic="${esc(t.id)}" aria-label="Yapay zekâyla çalış">${icon('sparkle')}</button>
        <button class="icon-btn sm" data-action="topic-del" data-course="${esc(c.id)}" data-topic="${esc(t.id)}" aria-label="Sil">${icon('x')}</button>
      </div>`).join('');
    const slots = c.slots.map(s => `<div class="food-line"><span>${S.WEEKDAYS[s.day - 1]}${s.place ? ' · ' + esc(s.place) : ''}</span><span>${esc(S.slotTime(s))}</span></div>`).join('');
    const weekMins = S.stats(d, state.today).perCourse[c.id] || 0;
    return `<button class="back" data-action="course-back">${icon('back', 22)} Ders</button>
      <h1 class="page-title">${esc(c.name)}</h1>${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}
      <section class="card"><div class="section-head"><h2>Notlar</h2></div>
        ${compRows || '<p class="empty">Sınav ağırlıklarını "Dersi düzenle"den ekle.</p>'}
        <div id="grade-result">${gradeResult(c)}</div>
      </section>
      <section class="card"><div class="section-head"><h2>Konular</h2>${tp.total ? `<span class="muted">%${tp.pct} · ${tp.studied + tp.review}/${tp.total}</span>` : ''}</div>
        ${tp.total ? `<span class="bar topic-bar"><span style="width:${tp.pct}%;background:var(--highlight)"></span></span><p class="hint">Daireye dokununca: çalışıldı → tekrar et → çalışılmadı.${tp.review ? ` ${tp.review} konu tekrar bekliyor.` : ''}</p>` : '<p class="hint">Dersin konularını ekle, çalıştıkça işaretle. Birden çok satır yapıştırırsan her satır ayrı konu olur.</p>'}
        ${topicRows}
        <textarea id="topic-input" class="text-input area" rows="2" maxlength="3000" placeholder="Yeni konu"></textarea>
        <button class="btn block" data-action="topic-add" data-course="${esc(c.id)}">${icon('plus', 18)} Konu ekle</button>
      </section>
      <section class="card"><div class="section-head"><h2>Devamsızlık</h2>${ab.limit ? `<span class="limit ${ab.level}">${ab.count} / ${ab.limit} saat</span>` : ''}</div>
        <div class="abs-row"><button class="icon-btn lg" data-action="abs-dec" data-course="${esc(c.id)}" aria-label="Azalt">${icon('minus', 22)}</button><div class="big">${ab.count}<span class="unit">saat</span></div><button class="icon-btn lg" data-action="abs-inc" data-course="${esc(c.id)}" aria-label="Artır">${icon('plus', 22)}</button></div>
        <p class="hint center">${ab.limit ? (ab.level === 'over' ? 'Devamsızlık sınırını aştın.' : `Sınıra ${ab.left} saat kaldı.`) : 'Devamsızlık sınırını "Dersi düzenle"den girersen yaklaşınca uyarırım.'}</p>
      </section>
      <section class="card"><div class="section-head"><h2>Ders saatleri</h2></div>${slots || '<p class="empty">Ders saatlerini "Dersi düzenle"den ekle.</p>'}</section>
      ${tasksCard(c.id)}
      ${cardsCard(c.id)}
      <section class="card"><div class="section-head"><h2>Çalışma süresi</h2></div><p class="hint">Bu hafta <b>${esc(S.fmtDur(weekMins))}</b>, toplam <b>${esc(S.fmtDur(S.courseMinutes(d, c.id)))}</b>.</p></section>
      <div class="btn-row"><button class="btn" data-action="course-edit" data-id="${esc(c.id)}">Dersi düzenle</button><button class="btn danger" data-action="course-del" data-id="${esc(c.id)}">Dersi sil</button></div>`;
  }

  function openCourseSheet(id) {
    const c = courseById(id);
    state.sheet = {
      kind: 'course', id: c ? c.id : null,
      comps: c ? c.comps.map(k => ({ id: k.id, name: k.name, pct: String(k.pct) })) : S.defaultComps().map(k => ({ id: null, name: k.name, pct: String(k.pct) })),
      slots: c ? c.slots.map(s => Object.assign({}, s)) : [],
    };
    openSheet(sheetHead(c ? 'Dersi düzenle' : 'Ders ekle')
      + `<label class="field"><span class="field-label">Ders adı</span><input id="c-name" class="text-input" maxlength="60" autocomplete="off" placeholder="ELT Methods" value="${c ? esc(c.name) : ''}"></label><p class="err" id="err-cname"></p>
         <label class="field"><span class="field-label">Hoca (isteğe bağlı)</span><input id="c-teacher" class="text-input" maxlength="60" autocomplete="off" value="${c ? esc(c.teacher) : ''}"></label>
         <div class="two-col"><label class="field"><span class="field-label">AKTS</span><input id="c-akts" class="text-input" inputmode="decimal" autocomplete="off" placeholder="5" value="${c && c.akts ? esc(String(c.akts).replace('.', ',')) : ''}"></label>
           <label class="field"><span class="field-label">Devamsızlık sınırı</span><input id="c-abs" class="text-input" inputmode="numeric" autocomplete="off" placeholder="saat" value="${c && c.absLimit ? c.absLimit : ''}"></label></div><p class="err" id="err-cnum"></p>
         <div class="field"><span class="field-label">Not ağırlıkları (toplam %100)</span><div id="comp-rows"></div><button class="link-btn" data-action="comp-add">+ Not ekle (ödev, quiz…)</button></div><p class="err" id="err-comps"></p>
         <div class="field"><span class="field-label">Ders saatleri</span><div id="slot-rows"></div><button class="link-btn" data-action="slot-add">+ Ders saati ekle</button></div><p class="err" id="err-slots"></p>
         <button class="btn primary block" data-action="course-save">Kaydet</button>`,
    sheet => { renderCompRows(); renderSlotRows(); if (!c) sheet.querySelector('#c-name').focus(); });
  }
  function renderCompRows() {
    const box = $('#comp-rows');
    if (!box) return;
    box.innerHTML = state.sheet.comps.map((k, i) => `<div class="row-edit"><input class="text-input" data-comp-name="${i}" maxlength="24" placeholder="Vize" value="${esc(k.name)}" aria-label="Not adı"><span class="unit-input pct"><span>%</span><input inputmode="numeric" data-comp-pct="${i}" placeholder="40" value="${esc(k.pct)}" aria-label="Yüzde"></span><button class="icon-btn sm" data-action="comp-del" data-i="${i}" aria-label="Kaldır">${icon('x')}</button></div>`).join('')
      || '<p class="muted">Not takibi yapmayacaksan boş bırakabilirsin.</p>';
  }
  function renderSlotRows() {
    const box = $('#slot-rows');
    if (!box) return;
    box.innerHTML = state.sheet.slots.map((s, i) => `<div class="row-edit slot"><select data-slot-day="${i}" aria-label="Gün">${S.WEEKDAYS.map((n, j) => `<option value="${j + 1}"${s.day === j + 1 ? ' selected' : ''}>${S.WEEKDAYS_SHORT[j]}</option>`).join('')}</select><input type="time" data-slot-start="${i}" value="${esc(s.start)}" aria-label="Başlangıç"><input type="time" data-slot-end="${i}" value="${esc(s.end)}" aria-label="Bitiş"><button class="icon-btn sm" data-action="slot-del" data-i="${i}" aria-label="Kaldır">${icon('x')}</button><input class="text-input slot-place" data-slot-place="${i}" maxlength="30" placeholder="Derslik (isteğe bağlı)" value="${esc(s.place)}"></div>`).join('')
      || '<p class="muted">Henüz ders saati yok.</p>';
  }
  function syncCourseSheet() {
    const q = sel => document.querySelector(sel);
    state.sheet.comps.forEach((k, i) => {
      const n = q(`[data-comp-name="${i}"]`);
      const p = q(`[data-comp-pct="${i}"]`);
      if (n) k.name = n.value;
      if (p) k.pct = p.value;
    });
    state.sheet.slots.forEach((s, i) => {
      const dEl = q(`[data-slot-day="${i}"]`);
      const a = q(`[data-slot-start="${i}"]`);
      const b = q(`[data-slot-end="${i}"]`);
      const pl = q(`[data-slot-place="${i}"]`);
      if (dEl) s.day = Number(dEl.value);
      if (a) s.start = a.value;
      if (b) s.end = b.value;
      if (pl) s.place = pl.value;
    });
  }
  function saveCourse() {
    syncCourseSheet();
    ['err-cname', 'err-cnum', 'err-comps', 'err-slots'].forEach(id => setErr(id, ''));
    const name = S.clean($('#c-name').value, 60);
    const teacher = S.clean($('#c-teacher').value, 60);
    const aktsRaw = $('#c-akts').value.trim().replace(',', '.');
    const absRaw = $('#c-abs').value.trim();
    let ok = true;
    if (!name) { setErr('err-cname', 'Ders adını yaz'); ok = false; }
    let akts = 0;
    if (aktsRaw) {
      akts = Number(aktsRaw);
      if (!Number.isFinite(akts) || akts < 0 || akts > 60) { setErr('err-cnum', 'AKTS 0 ile 60 arasında bir sayı olmalı'); ok = false; }
    }
    let absLimit = null;
    if (absRaw) {
      const n = Number(absRaw);
      if (!Number.isInteger(n) || n < 1 || n > 500) { setErr('err-cnum', 'Devamsızlık sınırını saat olarak yaz (ör. 12)'); ok = false; } else absLimit = n;
    }
    const comps = [];
    for (const k of state.sheet.comps) {
      const nm = S.clean(k.name, 24);
      const pctRaw = String(k.pct).trim();
      if (!nm && !pctRaw) continue;
      const pct = Number(pctRaw);
      if (!nm || !Number.isInteger(pct) || pct < 1 || pct > 100) { setErr('err-comps', 'Her notun adını ve yüzdesini yaz (ör. Vize %40)'); ok = false; break; }
      comps.push({ id: k.id, name: nm, pct });
    }
    const sum = comps.reduce((t, k) => t + k.pct, 0);
    if (ok && comps.length && sum !== 100) { setErr('err-comps', `Ağırlıkların toplamı %100 olmalı (şu an %${sum})`); ok = false; }
    const slots = [];
    for (const s of state.sheet.slots) {
      if (!S.isHHMM(s.start)) { setErr('err-slots', 'Her ders saatinin başlangıcını seç'); ok = false; break; }
      if (s.end && (!S.isHHMM(s.end) || s.end <= s.start)) { setErr('err-slots', 'Bitiş saati başlangıçtan sonra olmalı'); ok = false; break; }
      slots.push({ id: s.id || C.newId(), day: s.day, start: s.start, end: s.end || '', place: S.clean(s.place, 30) });
    }
    if (!ok) return;
    const existing = courseById(state.sheet.id);
    const oldScores = existing ? Object.fromEntries(existing.comps.map(k => [k.id, k.score])) : {};
    const finalComps = comps.map(k => ({ id: k.id || C.newId(), name: k.name, pct: k.pct, score: k.id && Object.prototype.hasOwnProperty.call(oldScores, k.id) ? oldScores[k.id] : null }));
    const fields = { name, teacher, akts: Math.round(akts * 10) / 10, absLimit, comps: finalComps, slots };
    if (existing) Object.assign(existing, fields);
    else {
      const id = C.newId();
      state.data.courses.push(Object.assign({ id, topics: [], absences: 0, createdAt: Date.now() }, fields));
      state.courseId = id;
    }
    persist();
    closeSheet();
    render();
    window.scrollTo(0, 0);
    toast(existing ? 'Ders güncellendi' : 'Ders eklendi');
  }
  async function deleteCourse(id) {
    const c = courseById(id);
    if (!c) return;
    const ok = await askConfirm({ title: `${c.name} silinsin mi?`, text: 'Dersin notları, konuları, devamsızlığı ve ders saatleri silinir. Ödevleri, kartları ve çalışma süreleri "Genel" altında kalır.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.courses = state.data.courses.filter(x => x.id !== id);
    for (const list of [state.data.tasks, state.data.sessions, state.data.cards]) for (const x of list) if (x.courseId === id) x.courseId = null;
    if (state.data.timer && state.data.timer.courseId === id) state.data.timer.courseId = null;
    state.courseId = null;
    persist();
    render();
    window.scrollTo(0, 0);
    toast('Ders silindi');
  }
  function openSessionSheet() {
    state.sheet = { kind: 'session' };
    openSheet(sheetHead('Çalışma süresi ekle')
      + `${state.data.courses.length ? `<label class="field-row"><span>Ders</span><select id="s-course" class="inline-select">${courseOptions(state.tmCourse)}</select></label>` : ''}
         <label class="field"><span class="field-label">Süre</span><span class="kcal-input"><input id="s-min" inputmode="numeric" autocomplete="off" placeholder="45" aria-label="Dakika"><span>dakika</span></span></label><p class="err" id="err-min"></p>
         ${dateRow(state.today)}
         <button class="btn primary block" data-action="session-save">Kaydet</button>`,
    sheet => sheet.querySelector('#s-min').focus());
  }
  function saveSession() {
    const min = Number($('#s-min').value.trim());
    const date = $('#f-date').value;
    if (!Number.isInteger(min) || min < 1 || min > 1440) { setErr('err-min', 'Dakikayı yaz (ör. 45)'); return; }
    if (!C.isYmd(date)) { toast('Geçerli bir tarih seç', 'warn'); return; }
    const courseEl = $('#s-course');
    const courseId = courseEl && courseEl.value && courseById(courseEl.value) ? courseEl.value : null;
    state.data.sessions.push({ id: C.newId(), courseId, date, minutes: min, createdAt: Date.now() });
    persist();
    closeSheet();
    render();
    toast(`${S.fmtDur(min)} çalışma kaydedildi`);
  }
  function openTopicAi(c, t) {
    state.sheet = { kind: 'topic-ai', course: c.name, topic: t.title };
    openSheet(sheetHead(t.title)
      + `<p class="hint">${esc(c.name)} · ${aiCfg() ? 'Asistan (Gemini) uygulamanın içinde cevaplar.' : 'ChatGPT soru hazır yazılmış olarak açılır.'}</p>
         <button class="btn primary block" data-action="ai-topic-go" data-kind="anlat">Konuyu anlat</button>
         <button class="btn block" data-action="ai-topic-go" data-kind="test">Test hazırla</button>
         <button class="btn block" data-action="ai-topic-go" data-kind="sunum">Sunum taslağı</button>`);
  }
  function changeAbsence(id, delta) {
    const c = courseById(id);
    if (!c) return;
    const before = S.absence(c).level;
    c.absences = Math.max(0, Math.min(500, c.absences + delta));
    persist();
    render();
    const after = S.absence(c);
    if (delta > 0 && after.level !== before && after.level !== 'ok') toast(after.level === 'over' ? `${c.name}: devamsızlık sınırını aştın` : `${c.name}: devamsızlık sınırına ${after.left} saat kaldı`, after.level === 'over' ? 'bad' : 'warn');
  }
