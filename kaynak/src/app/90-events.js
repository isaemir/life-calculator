  /* ---------- Olaylar ---------- */
  function scrollToId(id) { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  const actions = {
    'tab': el => go(el.dataset.tab),
    'add-expense': () => openExpenseSheet(null),
    'add-income': () => openIncomeSheet(null),
    'close-sheet': () => closeSheet(),
    'close-sheet-render': () => { closeSheet(); render(); },
    'pick-cat': el => {
      state.sheet.cat = el.dataset.cat;
      document.querySelectorAll('#sheet-root .cat-pick').forEach(b => { const on = b.dataset.cat === state.sheet.cat; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
      setErr('err-cat', '');
      renderFuelExtra();
    },
    'pick-type': el => selectType(el.dataset.type),
    'pick-meal': el => selectMeal(el.dataset.meal),
    'save-expense': () => saveExpense(),
    'save-income': () => saveIncome(),
    'save-food': () => saveFood(),
    'save-weight': () => saveWeight(),
    'delete-entry': () => deleteEntry(),
    'edit': el => (el.dataset.kind === 'expense' ? openExpenseSheet(el.dataset.id) : openIncomeSheet(el.dataset.id)),
    'edit-food': el => openFoodSheet(el.dataset.id),
    'add-food': () => openFoodSheet(null),
    'food-quick': el => quickFood(el.dataset.key),
    'add-weight': () => openWeightSheet(),
    'weight-history': () => openWeightHistory(),
    'delete-weight': el => deleteWeight(el.dataset.id),
    'ai-chatgpt': () => askChatGPT(),
    'ai-share': () => pickAiPhoto(),
    'ai-share-send': () => sendAiShare(),
    'cal-view': el => {
      const view = el.dataset.view;
      if (view === state.calView) return;
      if (view === 'ay') {
        const weekEnd = C.addDays(state.calAnchor, 6);
        const ref = state.calAnchor <= state.today && state.today <= weekEnd ? state.today : C.addDays(state.calAnchor, 3);
        state.calAnchor = K.monthStart(ref);
      } else {
        state.calAnchor = K.monthStart(state.today) === state.calAnchor ? K.weekStart(state.today) : K.weekStart(state.calAnchor);
      }
      state.calView = view;
      render();
    },
    'cal-prev': () => { state.calAnchor = state.calView === 'ay' ? C.addMonths(K.monthStart(state.calAnchor), -1) : C.addDays(state.calAnchor, -7); render(); scrollToId('cal-history'); },
    'cal-next': () => { state.calAnchor = state.calView === 'ay' ? C.addMonths(K.monthStart(state.calAnchor), 1) : C.addDays(state.calAnchor, 7); render(); scrollToId('cal-history'); },
    'cal-export': () => exportCalories(),
    'filter': el => {
      const c = el.dataset.cat;
      state.filter = state.filter === c ? null : c;
      state.showAll = false;
      render();
      if (state.filter) scrollToId('movements');
    },
    'show-all': () => { state.showAll = true; render(); },
    'open-period': el => { state.kasaScroll = window.scrollY; pushPage(() => { state.detail = el.dataset.start; state.filter = null; state.showAll = false; }); },
    'back': () => popPage(() => { state.detail = null; state.debtView = null; state.filter = null; state.showAll = false; }, state.kasaScroll),
    'backup': () => doBackup(),
    'restore': () => startRestore(),
    'export-period': el => exportPeriod(el.dataset.start),
    'export-all': () => exportAll(),
    'set-theme': el => { state.data.settings.theme = el.dataset.theme; persist(); applyTheme(); render(); },
    'set-gender': el => { state.data.settings.profile.gender = el.dataset.v; persist(); render(); },
    'pin-set': () => openPinSetup(false),
    'pin-change': () => verifyPinThen("PIN'i değiştir", () => openPinSetup(true)),
    'pin-remove': () => verifyPinThen("PIN'i kaldır", () => { state.data.settings.pin = null; persist(); closeSheet(); render(); toast('PIN kaldırıldı'); }),
    'wipe': () => wipeAll(),
    'close-notice': el => { setUiPref(el.dataset.key, true); render(); },
    'snooze-backup': () => { setUiPref('backupSnoozeUntil', C.addDays(state.today, 7)); render(); },

    /* Ders */
    'open-course': el => {
      if (!courseById(el.dataset.id)) return;
      if (state.tab !== 'ders') { go('ders', { after: () => { state.dersScroll = 0; pushPage(() => { state.courseId = el.dataset.id; }); } }); return; }
      state.dersScroll = window.scrollY;
      pushPage(() => { state.courseId = el.dataset.id; });
    },
    'course-back': () => popPage(() => { state.courseId = null; }, state.dersScroll),
    'course-add': () => openCourseSheet(null),
    'course-edit': el => openCourseSheet(el.dataset.id),
    'course-del': el => deleteCourse(el.dataset.id),
    'course-save': () => saveCourse(),
    'comp-add': () => {
      syncCourseSheet();
      if (state.sheet.comps.length >= 8) { toast('En fazla 8 not ekleyebilirsin', 'warn'); return; }
      state.sheet.comps.push({ id: null, name: '', pct: '' });
      renderCompRows();
      const inputs = document.querySelectorAll('[data-comp-name]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'comp-del': el => { syncCourseSheet(); state.sheet.comps.splice(Number(el.dataset.i), 1); renderCompRows(); setErr('err-comps', ''); },
    'slot-add': () => {
      syncCourseSheet();
      if (state.sheet.slots.length >= 14) { toast('En fazla 14 ders saati ekleyebilirsin', 'warn'); return; }
      const last = state.sheet.slots[state.sheet.slots.length - 1];
      state.sheet.slots.push(last
        ? { id: null, day: Math.min(7, last.day + 1), start: last.start, end: last.end, place: last.place }
        : { id: null, day: 1, start: '09:00', end: '10:50', place: '' });
      renderSlotRows();
    },
    'slot-del': el => { syncCourseSheet(); state.sheet.slots.splice(Number(el.dataset.i), 1); renderSlotRows(); setErr('err-slots', ''); },
    'task-add': el => openTaskSheet(null, el.dataset.course || null),
    'task-edit': el => openTaskSheet(el.dataset.id),
    'task-save': () => saveTask(),
    'task-done': el => {
      const tk = state.data.tasks.find(x => x.id === el.dataset.id);
      if (!tk) return;
      tk.done = !tk.done;
      persist();
      render();
      const nowDone = tk.done;
      toast(nowDone ? `Tamamlandı: ${tk.title}` : 'Yeniden açıldı', null, {
        label: 'Geri al',
        run: () => { tk.done = !nowDone; persist(); render(); },
      });
    },
    'task-toggle-done': () => { state.showDoneTasks = !state.showDoneTasks; render(); },
    'pick-task-type': el => {
      state.sheet.type = el.dataset.ttype;
      document.querySelectorAll('[data-ttype]').forEach(b => { const on = b.dataset.ttype === state.sheet.type; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); });
    },
    'task-ics': el => { const tk = state.data.tasks.find(x => x.id === el.dataset.id); if (tk) openIcsSheet([tk]); },
    'task-ics-all': el => openIcsSheet(S.upcoming(state.data, state.today, { courseId: el.dataset.course || null }).filter(t => t.daysLeft >= 0)),
    'ics-open': () => icsOpen(),
    'ics-file': () => icsFile(),
    'tm-mode': el => { if (state.data.timer) return; state.tmMode = el.dataset.mode; render(); },
    'tm-start': () => startTimer(),
    'tm-pause': () => pauseTimer(),
    'tm-resume': () => resumeTimer(),
    'tm-finish': () => finishTimer(true),
    'tm-reset': async () => {
      const tm = state.data.timer;
      if (!tm) return;
      const elapsed = tm.durationMin * 60000 - S.timerLeft(tm, Date.now());
      if (tm.mode === 'focus' && elapsed >= 60000) {
        const ok = await askConfirm({ title: 'Sayaç sıfırlansın mı?', text: `${S.fmtDur(Math.floor(elapsed / 60000))} çalışma kaydedilmeden silinir. Kaydetmek istersen "Bitir"e dokun.`, ok: 'Sıfırla', danger: true });
        if (!ok) return;
      }
      resetTimer();
    },
    'session-add': () => openSessionSheet(),
    'session-save': () => saveSession(),
    'review': el => startReview(el.dataset.scope),
    'card-add': el => openCardSheet(el.dataset.course || null),
    'card-save': () => saveCards(),
    'card-manage': el => openCardManage(el.dataset.course || null),
    'card-del': el => {
      const idx = state.data.cards.findIndex(k => k.id === el.dataset.id);
      if (idx < 0) return;
      const [card] = state.data.cards.splice(idx, 1);
      persist();
      const cid = state.sheet && state.sheet.kind === 'card-manage' ? state.sheet.courseId : null;
      openCardManage(cid);
      render();
      toast(`Kart silindi: ${card.front}`, null, {
        label: 'Geri al',
        run: () => {
          state.data.cards.splice(Math.min(idx, state.data.cards.length), 0, card);
          persist();
          if (state.sheet && state.sheet.kind === 'card-manage') openCardManage(state.sheet.courseId);
          render();
        },
      });
    },
    'card-flip': () => { if (state.sheet && state.sheet.kind === 'review') { state.sheet.flipped = !state.sheet.flipped; renderReview(); } },
    'card-right': () => answerCard(true),
    'card-wrong': () => answerCard(false),
    'topic-add': el => {
      const c = courseById(el.dataset.course);
      const box = $('#topic-input');
      if (!c || !box) return;
      const lines = S.parseLines(box.value, 100);
      if (!lines.length) { box.focus(); return; }
      const room = 200 - c.topics.length;
      if (room <= 0) { toast('Bir derse en fazla 200 konu eklenebilir', 'warn'); return; }
      lines.slice(0, room).forEach(title => c.topics.push({ id: C.newId(), title, st: 'yok' }));
      persist();
      render();
      toast(lines.length === 1 ? 'Konu eklendi' : `${Math.min(lines.length, room)} konu eklendi`);
    },
    'topic-cycle': el => {
      const c = courseById(el.dataset.course);
      const t = c && c.topics.find(x => x.id === el.dataset.topic);
      if (!t) return;
      t.st = S.nextTopicState(t.st);
      persist();
      render();
    },
    'topic-del': el => {
      const c = courseById(el.dataset.course);
      if (!c) return;
      const idx = c.topics.findIndex(x => x.id === el.dataset.topic);
      if (idx < 0) return;
      const [t] = c.topics.splice(idx, 1);
      persist();
      render();
      toast(`Konu silindi: ${t.title}`, null, { label: 'Geri al', run: () => { c.topics.splice(Math.min(idx, c.topics.length), 0, t); persist(); render(); } });
    },
    'topic-ai': el => {
      const c = courseById(el.dataset.course);
      const t = c && c.topics.find(x => x.id === el.dataset.topic);
      if (t) openTopicAi(c, t);
    },
    'ai-topic-go': el => { const sh = state.sheet; if (!sh) return; closeSheet(); askAssistant(S.aiPrompt(el.dataset.kind, sh.course, sh.topic)); },
    'ai-study': el => {
      const topic = S.clean($('#ai-topic').value, 100);
      if (!topic) { setErr('err-ai', 'Önce konuyu yaz'); $('#ai-topic').focus(); return; }
      const cEl = $('#ai-course');
      askAssistant(S.aiPrompt(el.dataset.kind, cEl && cEl.value ? courseName(cEl.value) : '', topic));
    },
    'abs-inc': el => changeAbsence(el.dataset.course, 1),
    'abs-dec': el => changeAbsence(el.dataset.course, -1),
  };
  Object.assign(actions, ACT);

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    if (state.locked && !el.closest('#intro') && !el.closest('#dialog-root')) return;
    const fn = actions[el.dataset.action];
    if (fn) { e.preventDefault(); fn(el, e); }
  });

  document.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'f-amount') { setErr('err-amount', ''); fitAmount(e.target); }
    if (id === 'f-kg') { setErr('err-kg', ''); fitAmount(e.target); }
    if (id === 'f-desc') setErr('err-desc', '');
    if (id === 'f-kcal') setErr('err-kcal', '');
    if (id === 'f-protein' || id === 'f-carb' || id === 'f-fat') setErr('err-macro', '');
    if (id === 'f-date' && state.sheet && state.sheet.kind === 'income') renderNextToggle();
    if (id === 't-title') setErr('err-title', '');
    if (id === 'c-name') setErr('err-cname', '');
    if (id === 'c-akts' || id === 'c-abs') setErr('err-cnum', '');
    if (id === 'k-front' || id === 'k-back' || id === 'k-bulk') setErr('err-card', '');
    if (id === 's-min') setErr('err-min', '');
    if (id === 'ai-topic') setErr('err-ai', '');
    if (CLEAR_ERR[id]) setErr(CLEAR_ERR[id], '');
    if (INPUT[id]) INPUT[id](e.target);
    const ds = e.target.dataset || {};
    if (ds.compName !== undefined || ds.compPct !== undefined) setErr('err-comps', '');
    if (ds.slotStart !== undefined || ds.slotEnd !== undefined) setErr('err-slots', '');
  });

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'restore-file') { const f = t.files && t.files[0]; if (f) handleRestoreFile(f); return; }
    if (t.id === 'ai-photo') { const f = t.files && t.files[0]; if (f) showAiShare(f); return; }
    if (t.id === 'f-date' && state.sheet && state.sheet.kind === 'income') { renderNextToggle(); return; }
    if (t.id === 'f-next' && state.sheet) { state.sheet.toNext = t.checked; if (t.checked && !state.sheet.type) selectType('maas'); return; }
    if (t.id === 'tm-course') { state.tmCourse = t.value; return; }
    const kind = t.dataset && t.dataset.change;
    if (!kind) return;
    if (CHANGE[kind]) { CHANGE[kind](t); return; }
    const s = state.data.settings;
    const prof = s.profile;
    const st = s.study;
    if (kind === 'score') {
      const c = courseById(t.dataset.course);
      const comp = c && c.comps.find(k => k.id === t.dataset.comp);
      if (!comp) return;
      const shown = v => (v !== null ? String(v).replace('.', ',') : '');
      const v = S.parseScore(t.value);
      if (Number.isNaN(v)) { toast('Notu 0 ile 100 arasında yaz (ör. 75 ya da 82,5)', 'warn'); t.value = shown(comp.score); return; }
      comp.score = v;
      t.value = shown(v);
      persist();
      const box = $('#grade-result');
      if (box) box.innerHTML = gradeResult(c);
      return;
    }
    if (kind === 'st-goal') { st.weeklyGoalMin = Number(t.value); persist(); toast(`Haftalık hedef ${S.fmtDur(st.weeklyGoalMin)}`); return; }
    if (kind === 'st-focus' || kind === 'st-short' || kind === 'st-long') {
      st[{ 'st-focus': 'focusMin', 'st-short': 'shortMin', 'st-long': 'longMin' }[kind]] = Number(t.value);
      persist();
      toast(state.data.timer ? 'Kaydedildi; yeni süre bir sonraki sayaçta geçerli' : 'Kaydedildi');
      return;
    }
    if (kind === 'limit') {
      const cat = t.dataset.cat;
      const v = t.value.trim();
      if (!v) delete s.limits[cat];
      else {
        const k = C.parseAmount(v);
        if (isNaN(k)) { toast('Geçerli bir tutar yaz', 'warn'); t.value = s.limits[cat] ? C.amountToInput(s.limits[cat]) : ''; return; }
        s.limits[cat] = k;
        t.value = C.amountToInput(k);
      }
      persist();
      toast(v ? `${C.CAT[cat].name} limiti kaydedildi` : `${C.CAT[cat].name} limiti kaldırıldı`);
    } else if (kind === 'startDay') {
      s.startDay = Number(t.value);
      persist();
      toast('Dönem başlangıç günü güncellendi');
    } else if (kind === 'carryNegative') {
      s.carryNegative = t.checked;
      persist();
    } else if (kind === 'height') {
      const v = t.value.trim();
      const n = Number(v);
      if (!v) prof.heightCm = null;
      else if (!Number.isInteger(n) || n < 100 || n > 250) { toast('Boyunu santimetre olarak yaz (ör. 175)', 'warn'); t.value = prof.heightCm || ''; return; }
      else prof.heightCm = n;
      persist();
      render();
    } else if (kind === 'birthYear') {
      prof.birthYear = t.value ? Number(t.value) : null;
      persist();
      render();
    } else if (kind === 'activity') {
      prof.activity = K.ACT[t.value] ? t.value : null;
      persist();
      render();
    } else if (kind === 'goal') {
      prof.goal = t.value;
      persist();
      render();
    } else if (kind === 'pace') {
      prof.pace = Number(t.value);
      persist();
      render();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target && ENTER[e.target.id] && !e.isComposing) { e.preventDefault(); ENTER[e.target.id](e.target); return; }
    if (e.key === 'Escape') {
      if ($('#dialog-root').classList.contains('open')) return;
      if ($('#sheet-root').classList.contains('open')) closeSheet();
      else closeMenu();
    }
  });

  /* Uygulama arka plana gidince ve geri gelince (Android uygulaması da aynı yolu çağırır) */
  function onVisibility(hidden) {
    if (state.quick || !state.ready) return;
    if (hidden) {
      if (!state.hiddenAt) state.hiddenAt = Date.now();
      if (syncTimer) syncNow(false);   // bekleyen değişiklikleri hemen gönder
      return;
    }
    if (!state.hiddenAt) return;
    const away = Date.now() - state.hiddenAt;
    state.hiddenAt = 0;
    fxTakeFired();
    if (away > 60000) syncNow(false);
    dayTick();
    scheduleReminders();
    if (!state.locked && state.data.settings.pin && away > LOCK_AFTER_MS) showLock();   // arka plandan dönünce açılış ekranı yok; yalnız PIN
    checkTimer(false);
    if (state.data.timer && state.data.timer.pausedLeftMs === null) keepAwake(true);
  }
  /* Gün değişince: düzenli ödemeler ve ekran */
  function dayTick() {
    if (state.quick || !state.ready) return;
    const t = C.todayStr();
    if (t === state.tickDay) return;
    state.tickDay = t;
    state.today = t;
    applyRecurringNow(false);
    scheduleReminders();
    if (!state.sheet) render();
  }
  document.addEventListener('visibilitychange', () => onVisibility(document.hidden));
  window.LCNativeHidden = hidden => onVisibility(!!hidden);
  /* Android: bildirime dokununca ilgili sekme */
  window.LCGoTab = tab => {
    if (state.quick || !RENDER[tab]) return;
    if (!state.ready) { state.wantTab = tab; return; }   // kayıtlar yüklenince açılır
    go(tab);
  };

  /* Android geri tuşu: önce açık pencereyi kapatır, alt sayfadan döner, sonra Bugün'e gelir.
     false dönerse uygulama kapanır. */
  window.LCBack = () => {
    try {
      const dlg = $('#dialog-root');
      if (dlg && dlg.classList.contains('open')) {
        const cancel = dlg.querySelector('[data-dlg="0"]');
        if (cancel) cancel.click(); else closeDialog();
        return true;
      }
      if ($('#sheet-root').classList.contains('open')) { closeSheet(); return true; }
      const menu = $('#menu');
      if (menu && menu.classList.contains('open')) { closeMenu(); return true; }
      const intro = $('#intro');
      if (state.locked || (intro && intro.classList.contains('open'))) return false;
      if (state.tab === 'kasa' && state.detail) { actions.back(); return true; }
      if (state.tab === 'ders' && state.courseId) { actions['course-back'](); return true; }
      if (state.tab !== 'bugun') { go('bugun'); return true; }
    } catch (e) { /* çıkışa izin ver */ }
    return false;
  };
  setInterval(dayTick, 60000);
  setInterval(() => { if (!document.hidden && !state.quick && state.ready) syncNow(false); }, 5 * 60000);
  /* Başka pencere (bilgisayardaki hızlı ekleme) veriyi değiştirince ekran depoListen ile yenilenir (01-depo.js) */
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', () => { if (state.data) applyTheme(); });
  }

  /* ---------- Başlat ---------- */
  async function init() {
    await loadData();
    aiLoad();
    applyTheme();
    const params = new URLSearchParams(location.search);
    if (params.get('quick') === '1') { const it = $('#intro'); it.className = 'intro'; it.innerHTML = ''; document.body.classList.remove('intro-on'); startQuick(); return; }
    buildChrome();
    state.tickDay = C.todayStr();
    applyRecurringNow(true);
    checkTimer(false);
    const want = state.wantTab || params.get('tab');
    if (want && RENDER[want]) state.tab = want;
    state.wantTab = null;
    render();
    state.ready = true;
    setTimeout(fxTakeFired, 1200);
    showIntro(params.get('intro') === '0' ? 'quick' : 'start');
    scheduleReminders(true);
    askNotifyOnce();
    if (syncCfg()) setTimeout(() => syncNow(false), 1500);
    if (PC) pcWatchUpdates();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* yok */ }
    if (!NATIVE && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }
  init().catch(err => {
    /* Beklenmeyen hata: açılış ekranında takılı kalmasın */
    console.error(err);
    const it = $('#intro');
    if (it) { it.className = 'intro'; it.innerHTML = ''; }
    document.body.classList.remove('intro-on');
    const v = $('#view');
    if (v) v.innerHTML = '<section class="card"><h2>Uygulama açılamadı</h2><p class="hint">Kayıtların yerinde duruyor. Uygulamayı kapatıp yeniden aç.</p><button class="btn primary block" onclick="location.reload()">Yeniden dene</button></section>';
  });
