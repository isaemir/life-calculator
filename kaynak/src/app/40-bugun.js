  /* ================= BUGÜN ================= */
  function greeting() {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return 'Günaydın';
    if (h >= 12 && h < 18) return 'İyi günler';
    if (h >= 18 && h < 23) return 'İyi akşamlar';
    return 'İyi geceler';
  }
  function renderToday() {
    const res = C.compute(state.data, state.today);
    return topbar('Bugün', `${K.fmtDayFull(state.today)} · ${greeting()}`)
      + notices()
      + navHint()
      + fxStrip()
      + todayTiles(res)
      + todayComingCard()
      + todayStudyCard()
      + todayHabitsCard()
      + todayTodosCard()
      + todayCarCard()
      + todayShopCard()
      + todayGoalsCard();
  }
  function navHint() {
    if (uiPrefs().navHintClosed) return '';
    if (isWide()) return `<div class="notice"><div>Soldaki listeden sekmeler arasında geçebilirsin. <kbd>Ctrl</kbd>+<kbd>K</kbd> her şeyde arar, <kbd>Alt</kbd>+<kbd>1…0</kbd> sekmeleri açar, <kbd>Ctrl</kbd>+<kbd>H</kbd> harcama ekler, <kbd>+</kbd> hızlı ekleme penceresini açar.</div><button class="icon-btn sm" data-action="close-notice" data-key="navHintClosed" aria-label="Kapat">${icon('x')}</button></div>`;
    return `<div class="notice"><div>Alttaki çubuğu ya da ekranı sağa sola kaydırarak sekmeler arasında gezebilirsin. Sağ üstteki <span class="inline-ico">${icon('plus', 15)}</span> ile her yerden hızlıca kayıt eklersin, <span class="inline-ico">${icon('menu', 15)}</span> menüden bütün sekmelere ve Ayarlar'a ulaşırsın.</div><button class="icon-btn sm" data-action="close-notice" data-key="navHintClosed" aria-label="Kapat">${icon('x')}</button></div>`;
  }
  function todayTiles(res) {
    const d = state.data;
    const today = state.today;
    const per = res.current;
    const dl = C.dailyAllowance(per, today);
    const allow = dl && per.balance > 0;
    const kasaVal = allow ? dl.perDay : per.balance;
    const kasa = `<button class="tile" data-action="tab" data-tab="kasa">
      <span class="tile-top">${icon('wallet', 17)}<span>Kasa</span></span>
      <span class="tile-big${kasaVal < 0 ? ' neg' : ''}" data-count="${kasaVal}" data-fmt="money">${C.fmtMoney(kasaVal)}</span>
      <span class="tile-sub">${allow ? 'bugün harcayabileceğin' : 'kasada kalan'}</span>
    </button>`;
    const w = K.latestWeight(d, null);
    const t = K.target(d.settings.profile, w && w.kg, today);
    const eaten = K.sumItems(K.foodsOn(d, today)).kcal;
    const goal = t ? t.target + K.burnedOn(d, today) : null;
    const left = goal !== null ? goal - eaten : null;
    const kalori = `<button class="tile" data-action="tab" data-tab="kalori">
      <span class="tile-top">${icon('flame', 17)}<span>Kalori</span></span>
      ${left !== null
        ? `<span class="tile-big${left < 0 ? ' neg' : ''}" data-count="${Math.abs(left)}" data-fmt="int">${K.fmtNum(Math.abs(left))}</span><span class="tile-sub">${left < 0 ? 'kcal hedefin üstünde' : 'kcal kaldı'}</span>`
        : `<span class="tile-big" data-count="${eaten}" data-fmt="int">${K.fmtNum(eaten)}</span><span class="tile-sub">kcal alındı</span>`}
    </button>`;
    const ml = L.waterOn(d, today);
    const gml = d.settings.water.goalMl;
    const su = `<div class="tile">
      <button class="tile-hit" data-action="tab" data-tab="kalori" aria-label="Su: ${esc(L.fmtLiters(ml))}"></button>
      <span class="tile-top">${icon('drop', 17)}<span>Su</span></span>
      <span class="tile-big">${L.fmtLiters(ml)}</span>
      <span class="tile-sub">hedef ${L.fmtLiters(gml)}</span>
      <span class="bar tile-bar"><span style="width:${Math.min(100, ml / gml * 100).toFixed(1)}%;background:var(--highlight)"></span></span>
      <button class="tile-plus" data-action="water-add" aria-label="Bir bardak su ekle">${icon('plus', 18)}</button>
    </div>`;
    const wos = L.workoutsOn(d, today);
    const mins = wos.reduce((s, x) => s + (x.minutes || 0), 0);
    const spor = `<button class="tile" data-action="spor-today">
      <span class="tile-top">${icon('dumbbell', 17)}<span>Spor</span></span>
      ${wos.length
        ? `<span class="tile-big tile-text">${esc(wos.length > 1 ? `${wos.length} antrenman` : wos[0].title)}</span><span class="tile-sub">${mins ? esc(S.fmtDur(mins)) + ' · ' : ''}bugün işlendi</span>`
        : `<span class="tile-big tile-text muted-big">Kayıt yok</span><span class="tile-sub">dokun, bugünü işle</span>`}
    </button>`;
    return `<div class="tiles">${kasa}${kalori}${su}${spor}</div>`;
  }
  /* Yaklaşan ödemeler (3 gün) ve önemli günler (7 gün) */
  function todayComingCard() {
    const pays = PL.upcomingPayments(state.data, state.today, 3);
    const days = PL.upcomingEvents(state.data, state.today, 7);
    const debts = debtDueRows(3);
    if (!pays.length && !days.length && !debts.length) return '';
    const when = n => (n === 0 ? 'bugün' : n === 1 ? 'yarın' : `${n} gün sonra`);
    const rows = days.map(x => ({ d: x.days, html: `<button class="ag-row" data-action="ev-edit" data-id="${esc(x.ev.id)}"><span class="ag-ico k-gun">${icon(x.ev.kind === 'yildonumu' ? 'heart' : x.ev.kind === 'dogum' ? 'gift' : 'star', 18)}</span><span class="grow"><b>${esc(x.ev.title)}</b><small>${esc(x.label)}</small></span><span class="ag-kind${x.days <= 1 ? ' soon' : ''}">${when(x.days)}</span></button>` }))
      .concat(pays.map(x => ({ d: x.days, html: `<button class="ag-row" data-action="rec-edit" data-id="${esc(x.r.id)}"><span class="ag-ico k-odeme">${icon('repeat', 18)}</span><span class="grow"><b>${esc(x.r.name)}</b><small>${C.fmtMoney(x.r.amount)} kasadan düşecek</small></span><span class="ag-kind${x.days <= 1 ? ' soon' : ''}">${when(x.days)}</span></button>` })))
      .concat(debts)
      .sort((a, b) => a.d - b.d).map(x => x.html).join('');
    return `<section class="card">${headLink('Yaklaşanlar', 'ajanda', 'Ajanda')}${rows}</section>`;
  }
  function headLink(title, tab, extra) {
    const name = (TABS.find(t => t.id === tab) || {}).name || title;
    return `<div class="section-head"><h2>${esc(title)}</h2><button class="link-btn" data-action="tab" data-tab="${tab}" aria-label="${esc(`${name} sekmesine git${extra ? ` (${extra})` : ''}`)}">${extra ? esc(extra) + ' ' : ''}${icon('right', 15)}</button></div>`;
  }
  function todayStudyCard() {
    const d = state.data;
    if (!d.courses.length && !d.tasks.length) return '';
    const classes = S.classesOn(d, state.today);
    const next = S.upcoming(d, state.today).filter(t => t.daysLeft <= 7).slice(0, 3);
    if (!classes.length && !next.length) return '';
    const cls = classes.map(x => `<button class="mini-row" data-action="open-course" data-id="${esc(x.course.id)}"><span class="mini-time">${esc(S.slotTime(x.slot))}</span><span class="grow">${esc(x.course.name)}</span>${x.slot.place ? `<span class="muted">${esc(x.slot.place)}</span>` : ''}</button>`).join('');
    const tasks = next.map(tk => `<button class="mini-row" data-action="task-edit" data-id="${esc(tk.id)}"><span class="mini-time">${esc(S.TASK[tk.type].name)}</span><span class="grow">${esc(tk.title)}</span><span class="countdown ${S.urgency(tk)}">${esc(S.countdown(tk.daysLeft))}</span></button>`).join('');
    return `<section class="card">${headLink('Ders', 'ders')}
      ${cls ? `<div class="mini-head">Bugünkü dersler</div>${cls}` : ''}
      ${tasks ? `<div class="mini-head">Yaklaşanlar</div>${tasks}` : ''}
    </section>`;
  }
  function habitRow(x, date) {
    return `<div class="habit-row${x.done ? ' done' : ''}">
      <button class="check${x.done ? ' on' : ''}" data-action="habit-toggle" data-id="${esc(x.habit.id)}" data-date="${date}" aria-pressed="${x.done}" aria-label="${esc(x.habit.name)}">${icon('check', 16)}</button>
      <span class="grow">${esc(x.habit.name)}</span>
      ${x.streak ? `<span class="streak">${icon('flame', 14)}${x.streak} gün</span>` : ''}
    </div>`;
  }
  function todayHabitsCard() {
    const list = L.todayHabits(state.data, state.today);
    if (!list.length) return '';
    const done = list.filter(x => x.done).length;
    return `<section class="card">${headLink('Alışkanlıklar', 'aliskanlik', `${done}/${list.length}`)}${list.map(x => habitRow(x, state.today)).join('')}</section>`;
  }
  function todoRow(t) {
    const u = t.done ? 'done' : t.daysLeft === null ? 'later' : t.daysLeft < 0 ? 'over' : t.daysLeft === 0 ? 'soon' : t.daysLeft <= 2 ? 'near' : 'later';
    const when = t.date ? `${K.fmtDayFull(t.date)}${t.time ? ' · ' + t.time : ''}` : '';
    const sub = [when, t.note ? t.note.split('\n')[0] : ''].filter(Boolean).join(' · ');
    return `<div class="task-row ${u}">
      <button class="check${t.done ? ' on' : ''}" data-action="todo-toggle" data-id="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${t.done ? 'Bitmedi olarak işaretle' : 'Bitti olarak işaretle'}">${icon('check', 16)}</button>
      <button class="task-main" data-action="todo-edit" data-id="${esc(t.id)}"><span class="task-title">${esc(t.title)}</span>${sub ? `<span class="task-sub">${esc(sub)}</span>` : ''}</button>
      ${t.date && !t.done ? `<span class="countdown ${u}">${esc(S.countdown(t.daysLeft))}</span>` : ''}
    </div>`;
  }
  function todayTodosCard() {
    const list = L.sortedTodos(state.data, state.today).filter(t => t.daysLeft === null || t.daysLeft <= 1).slice(0, 5);
    if (!list.length) return '';
    return `<section class="card">${headLink('Yapılacaklar', 'yapilacak')}${list.map(todoRow).join('')}</section>`;
  }
  function carUrgency(n) { return n < 0 ? 'over' : n <= 7 ? 'soon' : n <= 30 ? 'near' : 'later'; }
  function todayCarCard() {
    const list = L.reminders(state.data, state.today).filter(r => r.daysLeft <= 30).slice(0, 3);
    if (!list.length) return '';
    return `<section class="card">${headLink('Araç', 'arac')}${list.map(r => `<button class="mini-row" data-action="rem-edit" data-id="${esc(r.id)}"><span class="mini-ico">${icon(REM_ICON[r.type], 18)}</span><span class="grow">${esc(r.title)}</span><span class="countdown ${carUrgency(r.daysLeft)}">${esc(S.countdown(r.daysLeft))}</span></button>`).join('')}</section>`;
  }
  function todayShopCard() {
    const open = state.data.shop.filter(i => !i.done);
    if (!open.length) return '';
    const names = open.slice(0, 6).map(i => i.name).join(', ') + (open.length > 6 ? '…' : '');
    return `<section class="card">${headLink('Alışveriş', 'alisveris', `${open.length} ürün`)}<p class="hint shop-peek">${esc(names)}</p></section>`;
  }
  function todayGoalsCard() {
    const goals = state.data.goals.filter(g => !g.archived).slice(0, 3);
    if (!goals.length) return '';
    return `<section class="card">${headLink('Birikim', 'kasa')}${goals.map(g => {
      const info = C.goalInfo(state.data, g, state.today);
      return `<button class="goal-row" data-action="goal-open" data-id="${esc(g.id)}"><span class="goal-top"><span class="goal-name">${esc(g.name)}</span><span class="goal-amt"><b>%${info.pct}</b></span></span><span class="bar goal-bar"><span style="width:${info.pct}%;background:${info.done ? 'var(--success)' : 'var(--highlight)'}"></span></span></button>`;
    }).join('')}</section>`;
  }

  Object.assign(ACT, {
    'spor-today': () => go('spor', { after: () => openSporDay(state.today) }),
  });

