  /* ================= KASA ================= */
  function renderKasa(res) {
    const per = res.current;
    const dl = C.dailyAllowance(per, res.today);
    const pending = res.pendingIncomes.reduce((s, i) => s + i.amount, 0);
    const left = dl ? (dl.daysLeft === 1 ? 'dönemin son günü' : `${dl.daysLeft} gün kaldı`) : '';
    return topbar('Kasa', `${C.periodLabel(per.start)} · ${left}`)
      + kasaNotices()
      + hero(per, { current: true, dl, pending })
      + `<div class="actions">
          <button class="btn primary" data-action="add-expense">${icon('plus', 18)} Harcama</button>
          <button class="btn" data-action="add-income">${icon('plus', 18)} Para yükle</button>
        </div>`
      + categoryCard(res, per)
      + goalsCard(res)
      + debtCard()
      + recurringCard()
      + workCard(res)
      + incomeCard(per)
      + movementsCard(per, per.isCurrent ? res.pendingIncomes : [], LIST_SHORT)
      + chartsCard(res)
      + historyCard(res);
  }

  function renderPeriodPage(res, start) {
    const per = res.map[start];
    return `<button class="back" data-action="back">${icon('back', 22)} Kasa</button>
      <h1 class="page-title">${esc(C.periodLabel(start))}</h1>
      ${hero(per, { current: false, pending: 0 })}
      <div class="actions single"><button class="btn" data-action="export-period" data-start="${start}">${icon('table', 18)} Excel'e aktar</button></div>
      ${categoryCard(res, per)}
      ${incomeCard(per)}
      ${movementsCard(per, [], LIST_LONG)}`;
  }

  function storageNotices() {
    const out = [];
    if (state.loadError) out.push(`<div class="notice warn"><button class="notice-main" data-action="reload-app">${icon('alert', 18)}<span>Kayıtların şu an açılamadı; bu sırada yaptığın değişiklikler kaydedilmez. Kayıtların silinmedi.</span><b>Yeniden dene</b></button></div>`);
    else if (state.memoryOnly) out.push('<div class="notice warn"><div>Bu önizlemede veriler kaydedilmiyor. Uygulamayı telefonuna kurunca kayıtların kalıcı olur.</div></div>');
    if (state.saveError) out.push(`<div class="notice warn"><button class="notice-main" data-action="backup">${icon('alert', 18)}<span>Son değişiklikler cihaza kaydedilemedi (yer kalmamış olabilir). Yer açana kadar yedek al.</span><b>Yedekle</b></button></div>`);
    return out.join('');
  }
  function kasaNotices() {
    const st = storageNotices();
    if (st || state.data.expenses.length || state.data.incomes.length) return st;
    return '<div class="notice"><div><b>Hoş geldin.</b> Önce <b>Para yükle</b> ile kasana para ekle, sonra harcadıkça <b>Harcama</b> ile gir.</div></div>';
  }
  function dataCount() {
    const d = state.data;
    return ['expenses', 'incomes', 'foods', 'weights', 'courses', 'tasks', 'cards', 'sessions', 'goals', 'workouts', 'programs', 'habits', 'todos', 'notes', 'shop', 'carReminders', 'water']
      .reduce((t, k) => t + (Array.isArray(d[k]) ? d[k].length : 0), 0);
  }
  function notices() {
    const out = [];
    const prefs = uiPrefs();
    const st = storageNotices();
    if (st) out.push(st);
    if (isIOS() && !isStandalone() && !prefs.installHintClosed) {
      out.push(`<div class="notice"><div><b>Ana ekrana ekle:</b> Safari'de Paylaş <span class="inline-ico">${icon('share', 15)}</span> → Ana Ekrana Ekle (iOS 26 ve sonrasında Paylaş, adres çubuğunun yanındaki ••• menüsünde). Sonra uygulamayı hep ana ekrandan aç; Safari'de girdiğin kayıtlar oraya taşınmaz.</div><button class="icon-btn sm" data-action="close-notice" data-key="installHintClosed" aria-label="Kapat">${icon('x')}</button></div>`);
    }
    const sc = syncCfg();
    if (sc && sc.lastError && sc.firstErrorAt && Date.now() - sc.firstErrorAt > 86400000) {
      const days = Math.max(1, Math.floor((Date.now() - (sc.lastAt || sc.firstErrorAt)) / 86400000));
      out.push(`<div class="notice warn"><button class="notice-main" data-action="sync-fix">${icon('cloud', 18)}<span>Eşitleme ${days} gündür yapılamıyor: ${esc(sc.lastError)}</span><b>Düzelt</b></button></div>`);
    }
    const total = dataCount();
    if (total && !state.memoryOnly) {
      const last = state.data.settings.lastBackupAt;
      const days = last ? C.daysBetween(C.todayStr(new Date(last)), state.today) : null;
      const snooze = prefs.backupSnoozeUntil || '';
      if ((days === null || days >= 14) && snooze <= state.today) {
        const msg = days === null ? 'Henüz hiç yedek almadın.' : `Son yedeğin ${days} gün önce.`;
        out.push(`<div class="notice"><button class="notice-main" data-action="backup">${icon('cloud', 18)}<span>${msg}</span><b>Şimdi yedekle</b></button><button class="icon-btn sm" data-action="snooze-backup" aria-label="Bir hafta sonra hatırlat">${icon('x')}</button></div>`);
      }
    }
    return out.join('');
  }

  function hero(per, o) {
    let extra = '';
    if (o.current && o.dl) {
      extra = per.balance > 0
        ? `<div class="allowance"><span>Günlük harcama hakkın</span><b>${C.fmtMoney(o.dl.perDay)}</b><span>/ gün · ${o.dl.daysLeft} gün</span></div>`
        : `<div class="allowance bad"><span>${per.balance < 0 ? 'Kasa eksiye düştü.' : 'Kasada para yok.'} Para yükleyince günlük hakkını hesaplarım.</span></div>`;
    }
    if (o.pending > 0) extra += `<div class="pending">${icon('clock', 16)}<span>Yeni döneme sayılacak: <b>${C.fmtMoney(o.pending)}</b></span></div>`;
    if (per.saved) extra += `<div class="pending">${icon('coins', 16)}<span>${per.saved > 0 ? 'Bu dönem birikime ayrılan' : 'Bu dönem birikimden alınan'}: <b>${C.fmtMoney(Math.abs(per.saved))}</b></span></div>`;
    if (!o.current) {
      const label = per.balance >= 0 ? 'Sonraki döneme devretti' : 'Sonraki döneme açık olarak devretti';
      extra += `<div class="pending"><span>${label}: <b>${C.fmtMoney(state.data.settings.carryNegative ? per.balance : Math.max(0, per.balance))}</b></span></div>`;
    }
    return `<section class="card hero">
      <div class="eyebrow">${o.current ? 'Kasada kalan' : 'Dönem sonunda kalan'}</div>
      <div class="hero-amount${per.balance < 0 ? ' neg' : ''}"${o.current ? ' id="hero-amount"' : ''} data-count="${per.balance}" data-fmt="money">${C.fmtMoney(per.balance)}</div>
      <div class="hero-stats">
        <div><span>Devreden</span><b>${C.fmtMoney(per.carryIn)}</b></div>
        <div><span>Yüklenen</span><b${o.current ? ` id="hero-income" data-v="${per.income}"` : ''}>${C.fmtMoney(per.income)}</b></div>
        <div><span>Harcanan</span><b${o.current ? ` id="hero-spent" data-v="${per.spent}"` : ''}>${C.fmtMoney(per.spent)}</b></div>
      </div>${extra}
    </section>`;
  }

  function categoryCard(res, per) {
    const cmp = C.compareWithPrev(res, per.start);
    const limits = state.data.settings.limits;
    const cats = C.reportCats(id => per.byCat[id] > 0);
    const max = Math.max(1, ...cats.map(c => per.byCat[c.id] || 0));
    const rows = cats.map(c => {
      const spent = per.byCat[c.id] || 0;
      const share = per.spent ? Math.round(spent / per.spent * 100) : 0;
      const li = C.limitInfo(spent, limits[c.id]);
      const width = li ? Math.min(100, li.ratio * 100) : spent / max * 100;
      const color = li && li.level === 'over' ? 'var(--danger)' : li && li.level === 'warn' ? 'var(--warning)' : 'var(--highlight)';
      let delta = '';
      if (cmp) {
        const d = cmp.byCat[c.id] || { isNew: spent > 0, pct: null };
        if (d.isNew) delta = '<span class="delta up">yeni</span>';
        else if (d.pct !== null) delta = d.pct === 0 ? '<span class="delta">aynı</span>' : `<span class="delta ${d.pct > 0 ? 'up' : 'down'}">${d.pct > 0 ? '↑' : '↓'} %${Math.abs(d.pct)}</span>`;
      }
      const limitTxt = li ? `<span class="limit ${li.level}">Limit ${C.fmtMoney(li.limit)} · %${li.pct}${li.level === 'over' ? ' aşıldı' : ''}</span>` : '';
      const active = state.filter === c.id;
      return `<button class="cat-row${active ? ' active' : ''}" data-action="filter" data-cat="${c.id}" aria-pressed="${active}">
        ${ico(c.id)}
        <span class="cat-main">
          <span class="cat-top"><span class="cat-name">${esc(c.name)}${c.deleted ? '<span class="gone">silindi</span>' : ''}</span><span class="cat-amt">${C.fmtMoney(spent)}</span></span>
          <span class="bar"><span style="width:${width.toFixed(1)}%;background:${color}"></span></span>
          <span class="cat-meta"><span>%${share}</span>${delta}${limitTxt}</span>
        </span>
      </button>`;
    }).join('');
    const hint = cmp ? (cmp.partial ? 'Oklar geçen dönemin aynı günlerine göre. Kaleme dokununca harcamaları listelenir.' : 'Oklar bir önceki döneme göre. Kaleme dokununca harcamaları listelenir.') : 'Kaleme dokununca o kalemin harcamaları listelenir.';
    return `<section class="card"><div class="section-head"><h2>Para nereye gitti</h2><span class="muted num">${C.fmtMoney(per.spent)}</span></div>
      <p class="hint">${hint}</p><div class="cat-list">${rows}</div>
      <div class="card-foot"><button class="link-btn" data-action="cats-open">${icon('pencil', 16)} Kalemleri düzenle</button></div></section>`;
  }

  function incomeCard(per) {
    const rows = [];
    const row = (ic, name, amount) => `<div class="inc-row">${ico(ic, true)}<span class="grow">${esc(name)}</span><b class="${amount < 0 ? 'neg' : ''}">${C.fmtMoney(amount)}</b></div>`;
    if (per.carryIn !== 0) rows.push(row('devreden', 'Önceki dönemden devreden', per.carryIn));
    for (const t of C.INCOME_TYPES) if (per.byType[t.id]) rows.push(row(t.id, t.name, per.byType[t.id]));
    if (!rows.length) return '';
    return `<section class="card"><div class="section-head"><h2>Kasaya girenler</h2><span class="muted num">${C.fmtMoney(per.carryIn + per.income)}</span></div>${rows.join('')}</section>`;
  }

  function movementsCard(per, pendingIncomes, limit) {
    const f = state.filter;
    let items = per.expenses.map(e => Object.assign({ kind: 'expense' }, e));
    if (f) items = items.filter(i => i.cat === f);
    else {
      items = items.concat(per.incomes.map(i => Object.assign({ kind: 'income' }, i)));
      items = items.concat(pendingIncomes.map(i => Object.assign({ kind: 'income', pending: true }, i)));
      items = items.concat(per.moves.map(m => Object.assign({ kind: 'move' }, m)));
    }
    items.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const head = `<div class="section-head"><h2>Hareketler</h2>${f
      ? `<button class="chip" data-action="filter" data-cat="${f}">${icon(f, 14)} ${esc(C.CAT[f].name)} ✕</button>`
      : `<span class="muted">${items.length} kayıt</span>`}</div>`;
    if (!items.length) return `<section class="card" id="movements">${head}<p class="empty">${f ? 'Bu dönemde bu kaleme harcama yok.' : 'Bu dönemde henüz kayıt yok.'}</p></section>`;
    const shown = state.showAll || f ? items : items.slice(0, limit);
    let html = '';
    let lastDate = null;
    for (const it of shown) {
      if (it.date !== lastDate) { html += `<div class="day-head">${esc(C.fmtDayHead(it.date, state.today))}</div>`; lastDate = it.date; }
      if (it.kind === 'move') { html += moveRow(it); continue; }
      const meta = it.kind === 'expense' ? C.CAT[it.cat] : C.TYPE[it.type];
      const amount = it.kind === 'expense' ? C.fmtMoney(-it.amount) : C.fmtMoney(it.amount, { plus: true });
      const tag = it.kind === 'income' && it.toNext ? (it.pending ? 'yeni döneme sayılacak' : 'yeni döneme sayıldı') : '';
      const fuel = it.kind === 'expense' && it.cat === 'yakit' ? [it.liters ? `${L.fmt1(it.liters)} L` : '', it.km ? `${K.fmtNum(it.km)} km` : ''].filter(Boolean).join(' · ') : '';
      const flags = it.kind === 'expense' ? [it.fx ? PA.fmtAmount(it.fx.a, it.fx.u) : '', it.work ? (it.workPaid ? 'iş · ödendi' : 'iş masrafı') : '', it.recurringId ? 'düzenli' : ''] : [];
      const sub = [it.note, fuel, tag].concat(flags).filter(Boolean).join(' · ');
      html += `<button class="mv${it.pending ? ' pending-mv' : ''}${it.id === state.flashId ? ' mv-new' : ''}" data-action="edit" data-kind="${it.kind}" data-id="${esc(it.id)}">
        ${ico(it.kind === 'expense' ? it.cat : it.type, true)}
        <span class="mv-main"><span class="mv-title">${esc(meta.name)}</span>${sub ? `<span class="mv-sub">${esc(sub)}</span>` : ''}</span>
        <span class="mv-amt ${it.kind}">${amount}</span>
      </button>`;
    }
    const more = items.length > shown.length ? `<button class="more" data-action="show-all">Tümünü göster (${items.length})</button>` : '';
    return `<section class="card" id="movements">${head}<div class="mv-list">${html}</div>${more}</section>`;
  }

  function historyCard(res) {
    const past = res.list.filter(p => p.isPast).reverse();
    let body;
    if (past.length) {
      body = `<div class="hist-grid">${past.map(p => {
        let top = null;
        for (const c of C.EXPENSE_CATS) if (p.byCat[c.id] > 0 && (!top || p.byCat[c.id] > p.byCat[top.id])) top = c;
        return `<button class="hist" data-action="open-period" data-start="${p.start}">
          <span class="hist-title">${esc(C.periodLabel(p.start))}</span>
          <span class="hist-line"><span>Harcanan</span><b>${C.fmtMoney(p.spent)}</b></span>
          <span class="hist-line"><span>Gelen</span><b>${C.fmtMoney(p.income)}</b></span>
          <span class="hist-line"><span>Kalan</span><b class="${p.balance < 0 ? 'neg' : ''}">${C.fmtMoney(p.balance)}</b></span>
          ${top ? `<span class="hist-top">${icon(top.id, 14)} En çok: ${esc(top.name)}</span>` : ''}
        </button>`;
      }).join('')}</div>`;
    } else {
      const closes = C.fmtDayLong(C.nextPeriod(res.current.start));
      body = `<p class="empty">Bu dönem kapanınca (${esc(closes)}) burada kutucuk olarak görünecek. Dokunup o dönemin harcamalarını kalem kalem görebileceksin.</p>`;
    }
    return `<section class="history"><div class="section-head"><h2>Geçmiş dönemler</h2></div>${body}</section>`;
  }
