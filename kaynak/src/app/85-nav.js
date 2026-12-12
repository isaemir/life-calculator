  /* ================= GEZİNME, GİRİŞ EKRANI VE ANİMASYONLAR ================= */
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const logoHtml = () => '<span class="lg-1">Life</span> <span class="lg-2">Calculator</span>';
  /* Geniş ekran (bilgisayar, tablet yatay): sekmeler solda dikey menü olur */
  const isWide = () => !!(window.matchMedia && window.matchMedia('(min-width: 900px)').matches);

  /* ----- Alt çubuk, üst çubuk ve menü ----- */
  function buildChrome() {
    $('#tabbar').innerHTML = `<div class="tabs-scroll" id="tabs-scroll"><div class="side-logo" aria-hidden="true">${logoHtml()}</div>${TABS.map(t => `<button data-action="tab" data-tab="${t.id}">${icon(t.icon, 24)}<span>${esc(t.name)}</span></button>`).join('')}<button class="side-only" data-action="tab" data-tab="ayarlar">${icon('sliders', 24)}<span>Ayarlar</span></button><span class="tab-pill" aria-hidden="true"></span></div>`;
    $('#topnav').innerHTML = `<div class="topnav-title" id="topnav-title" aria-hidden="true"></div><button class="menu-btn add-btn" data-action="quick-open" aria-label="Hızlı ekle" title="Hızlı ekle (+)">${icon('plus', 22)}</button><button class="menu-btn search-btn" data-action="search-open" aria-label="Ara (Ctrl+K)" title="Ara (Ctrl+K)">${icon('search', 20)}</button><button class="menu-btn" id="menu-btn" data-action="menu-open" aria-label="Menü" aria-expanded="false">${icon('menu', 22)}</button>`;
    $('#menu').innerHTML = `<div class="menu-backdrop" data-action="menu-close"></div>
      <nav class="menu-panel" aria-label="Bütün sekmeler">
        <div class="menu-head"><div class="menu-logo">${logoHtml()}</div><button class="icon-btn" data-action="menu-close" aria-label="Kapat">${icon('x', 18)}</button></div>
        <div class="menu-list">${TABS.map((t, i) => `<button class="menu-item" data-action="tab" data-tab="${t.id}" style="--i:${i}">${ico(t.icon)}<span>${esc(t.name)}</span>${icon('right', 16)}</button>`).join('')}</div>
        <div class="menu-sep"></div>
        <button class="menu-item" data-action="tab" data-tab="ayarlar" style="--i:${TABS.length}">${ico('sliders')}<span>Ayarlar</span>${icon('right', 16)}</button>
        <p class="menu-ver">Life Calculator · sürüm ${APP_VERSION}</p>
      </nav>`;
    observeTabs();
    let raf = 0;
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; onScroll(); }); }, { passive: true });
    window.addEventListener('resize', () => updatePill(false));
  }
  function observeTabs() {
    const scroller = $('#tabs-scroll');
    const buttons = scroller.querySelectorAll('button');
    if (!('IntersectionObserver' in window) || reduceMotion()) { buttons.forEach(b => b.classList.add('vis')); return; }
    const io = new IntersectionObserver(entries => {
      for (const en of entries) en.target.classList.toggle('vis', en.intersectionRatio >= 0.6);
    }, { root: scroller, threshold: [0, 0.6, 1] });
    buttons.forEach(b => io.observe(b));
  }
  let markedTab = null;
  function markTabs() {
    document.querySelectorAll('#tabbar [data-tab], #menu [data-tab]').forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    updatePill(true, markedTab !== state.tab);
    markedTab = state.tab;
  }
  function updatePill(smooth, scroll) {
    const scroller = $('#tabs-scroll');
    if (!scroller) return;
    const pill = scroller.querySelector('.tab-pill');
    const btn = scroller.querySelector(`button[data-tab="${state.tab}"]`);
    if (!btn) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1';
    if (isWide()) {
      pill.style.width = '';
      pill.style.height = `${btn.offsetHeight}px`;
      pill.style.transform = `translateY(${btn.offsetTop}px)`;
      return;
    }
    pill.style.height = '';
    pill.style.width = `${btn.offsetWidth}px`;
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
    if (scroll === false) return;
    const left = btn.offsetLeft - (scroller.clientWidth - btn.offsetWidth) / 2;
    try { scroller.scrollTo({ left: Math.max(0, left), behavior: smooth && !reduceMotion() ? 'smooth' : 'auto' }); } catch (e) { scroller.scrollLeft = Math.max(0, left); }
  }
  function setTopTitle(t) { const el = $('#topnav-title'); if (el) el.textContent = t; onScroll(); }
  function onScroll() {
    const nav = $('#topnav');
    if (!nav) return;
    const y = window.scrollY || 0;
    nav.classList.toggle('scrolled', y > 8);
    nav.classList.toggle('titled', y > 64);
  }
  function openMenu() {
    if (state.locked) return;
    const m = $('#menu');
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');
    $('#menu-btn').setAttribute('aria-expanded', 'true');
  }
  function closeMenu() {
    const m = $('#menu');
    if (!m || !m.classList.contains('open')) return;
    m.classList.remove('open');
    m.setAttribute('aria-hidden', 'true');
    $('#menu-btn').setAttribute('aria-expanded', 'false');
  }

  /* ----- Sekmeler ve sayfalar arası geçiş ----- */
  function resetSubState() {
    state.detail = null;
    state.debtView = null;
    state.debtClosed = false;
    state.courseId = null;
    state.filter = null;
    state.showAll = false;
  }
  function go(tab, o) {
    const opt = o || {};
    closeMenu();
    if (!RENDER[tab]) return;
    if (tab === state.tab && !state.detail && !state.courseId && !state.debtView) {
      closeSheet();
      if (opt.after) { opt.after(); return; }
      window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
      return;
    }
    const from = TAB_INDEX[state.tab] !== undefined ? TAB_INDEX[state.tab] : TABS.length;
    const to = TAB_INDEX[tab] !== undefined ? TAB_INDEX[tab] : TABS.length;
    if (TAB_INDEX[state.tab] !== undefined) state.prevTab = state.tab;
    state.tab = tab;
    resetSubState();
    closeSheet();
    window.scrollTo(0, 0);
    render({ anim: opt.anim || (to >= from ? 'r' : 'l') });
    if (opt.after) opt.after();
  }
  function pushPage(mutate) { mutate(); window.scrollTo(0, 0); render({ anim: 'r' }); }
  function popPage(mutate, y) { mutate(); render({ anim: 'l' }); window.scrollTo(0, y || 0); }
  let viewAnimTimer = 0;
  function animateView(dir) {
    const v = $('#view');
    v.classList.remove('pg-in', 'pg-r', 'pg-l');
    if (reduceMotion()) return;
    Array.from(v.children).forEach((c, i) => c.style.setProperty('--i', Math.min(i, 9)));
    void v.offsetWidth;
    v.classList.add('pg-in', dir === 'l' ? 'pg-l' : 'pg-r');
    countUps(v);
    clearTimeout(viewAnimTimer);
    viewAnimTimer = setTimeout(() => v.classList.remove('pg-in', 'pg-r', 'pg-l'), 1200);
  }
  const COUNT_FMT = {
    money: (v, mid) => C.fmtMoney(mid ? Math.round(v / 100) * 100 : Math.round(v)),
    int: v => K.fmtNum(Math.round(v)),
    dur: v => S.fmtDur(Math.round(v)),
  };
  function countUps(root) {
    root.querySelectorAll('[data-count]').forEach(el => {
      const end = Number(el.dataset.count);
      const fmt = COUNT_FMT[el.dataset.fmt] || COUNT_FMT.int;
      if (!Number.isFinite(end) || end === 0) return;
      const final = el.textContent;
      const t0 = performance.now();
      const dur = 800;
      const step = now => {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        el.textContent = p < 1 ? fmt(end * e, true) : final;
        if (p < 1) requestAnimationFrame(step);
      };
      el.textContent = fmt(0, true);
      requestAnimationFrame(step);
    });
  }

  /* ----- Sağa-sola kaydırma ----- */
  const swipe = { on: false, lock: null, x0: 0, y0: 0, t0: 0, dx: 0 };
  function swipeBlocked(target) {
    if (state.locked || state.sheet || $('#sheet-root').classList.contains('open') || $('#menu').classList.contains('open') || $('#dialog-root').classList.contains('open')) return true;
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      if (el.matches && el.matches('input, textarea, select, #tabbar, .chips, [data-noswipe]')) return true;
      if (el.scrollWidth > el.clientWidth + 2) {
        const ox = getComputedStyle(el).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
    }
    return false;
  }
  function swipeTarget(dx) {
    if (state.tab === 'kasa' && state.detail) return dx > 0 ? () => actions.back() : null;
    if (state.tab === 'ders' && state.courseId) return dx > 0 ? () => actions['course-back']() : null;
    if (state.tab === 'ayarlar') return dx > 0 ? () => go(state.prevTab || 'bugun', { anim: 'l' }) : null;
    const i = TAB_INDEX[state.tab];
    if (i === undefined) return null;
    const j = dx < 0 ? i + 1 : i - 1;
    if (j < 0 || j >= TABS.length) return null;
    return () => go(TABS[j].id, { anim: dx < 0 ? 'r' : 'l' });
  }
  function onTouchStart(e) {
    if (e.touches.length !== 1 || swipeBlocked(e.target)) { swipe.on = false; return; }
    const t = e.touches[0];
    Object.assign(swipe, { on: true, lock: null, x0: t.clientX, y0: t.clientY, t0: performance.now(), dx: 0 });
  }
  function onTouchMove(e) {
    if (!swipe.on) return;
    const t = e.touches[0];
    const dx = t.clientX - swipe.x0;
    const dy = t.clientY - swipe.y0;
    if (!swipe.lock) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      swipe.lock = Math.abs(dx) > Math.abs(dy) * 1.3 ? 'x' : 'y';
      if (swipe.lock === 'y') { swipe.on = false; return; }
    }
    e.preventDefault();
    swipe.dx = dx;
    const v = $('#view');
    const free = !!swipeTarget(dx);
    const shift = free ? dx * 0.9 : dx * 0.22;
    v.style.transition = 'none';
    v.style.transform = `translate3d(${shift}px,0,0)`;
    v.style.opacity = String(1 - Math.min(0.35, Math.abs(shift) / window.innerWidth * 0.7));
  }
  function onTouchEnd() {
    if (!swipe.on || swipe.lock !== 'x') { swipe.on = false; return; }
    swipe.on = false;
    const v = $('#view');
    const dx = swipe.dx;
    const vel = Math.abs(dx) / Math.max(1, performance.now() - swipe.t0);
    const nav = swipeTarget(dx);
    const commit = nav && (Math.abs(dx) > window.innerWidth * 0.22 || (Math.abs(dx) > 40 && vel > 0.45));
    if (!commit) {
      v.style.transition = 'transform .3s cubic-bezier(.2,.9,.2,1), opacity .3s';
      v.style.transform = '';
      v.style.opacity = '';
      setTimeout(() => { v.style.transition = ''; }, 320);
      return;
    }
    v.style.transition = 'transform .16s ease-in, opacity .16s ease-in';
    v.style.transform = `translate3d(${(dx > 0 ? 1 : -1) * Math.round(window.innerWidth * 0.45)}px,0,0)`;
    v.style.opacity = '0';
    setTimeout(() => {
      v.style.transition = '';
      v.style.transform = '';
      v.style.opacity = '';
      nav();
    }, 160);
  }
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchmove', onTouchMove, { passive: false });
  document.addEventListener('touchend', onTouchEnd);
  document.addEventListener('touchcancel', () => { if (swipe.on) { swipe.on = false; const v = $('#view'); v.style.transform = ''; v.style.opacity = ''; } });

  /* Menüyü sağa kaydırarak kapatma */
  (function menuSwipe() {
    let x0 = null;
    document.addEventListener('touchstart', e => { x0 = $('#menu').classList.contains('open') && e.target.closest('.menu-panel') ? e.touches[0].clientX : null; }, { passive: true });
    document.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = (e.changedTouches[0] || {}).clientX - x0;
      x0 = null;
      if (dx > 60) closeMenu();
    });
  })();

  /* ----- Giriş ekranı ----- */
  let introTimer = 0;
  /* Açılış: logo kısa bir an görünür, dokunmadan uygulama açılır. PIN varsa yalnız PIN sorulur.
     İlk karede sayfadaki hazır (boot) açılış ekranı görünür; iPhone'un açılış görseliyle aynıdır. */
  const introInnerHtml = () => `<div class="intro-glow"></div>
      <div class="intro-inner">
        <div class="intro-brand"><h1 class="intro-logo" aria-label="Life Calculator">${logoHtml()}</h1><div class="intro-line"></div></div>
        <div class="intro-pin" id="intro-pin"></div>
      </div>`;
  function showIntro(mode) {
    const el = $('#intro');
    clearTimeout(introTimer);
    state.locked = true;
    closeSheet();
    closeMenu();
    if (el.classList.contains('boot')) {
      el.classList.remove('boot');
    } else {
      el.innerHTML = introInnerHtml();
      el.className = 'intro open' + (mode === 'start' ? '' : ' quick');
      void el.offsetWidth;
      el.classList.add('play');
    }
    el.setAttribute('aria-hidden', 'false');
    document.body.classList.add('intro-on');
    if (mode === 'lock' || state.data.settings.pin) {
      if (mode === 'lock' || mode === 'quick' || reduceMotion()) showIntroPin();
      else introTimer = setTimeout(showIntroPin, 450);
      return;
    }
    if (mode === 'quick') { exitIntro(true); return; }
    introTimer = setTimeout(() => exitIntro(), reduceMotion() ? 0 : 900);
  }
  function showIntroPin() {
    const el = $('#intro');
    if (el.classList.contains('pin')) return;
    const brand = el.querySelector('.intro-brand');
    const before = brand.getBoundingClientRect().top;
    el.classList.add('pin');
    const box = el.querySelector('#intro-pin');
    box.innerHTML = pinPadHtml('', "PIN'ini gir") + `<button type="button" class="link" id="forgot-pin">PIN'i unuttum</button>`;
    const shift = before - brand.getBoundingClientRect().top;
    if (shift && brand.animate && !reduceMotion()) brand.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(0.2, 0.9, 0.2, 1)' });
    const pad = attachPinPad(box, async v => {
      const p = state.data.settings.pin;
      if (p && await hashPin(p.salt, v) === p.hash) { exitIntro(); return false; }
      pad.shake();
      pad.setSub('PIN yanlış, tekrar dene');
      return true;
    });
    box.querySelector('#forgot-pin').addEventListener('click', forgotPin);
  }
  function exitIntro(instant) {
    const el = $('#intro');
    clearTimeout(introTimer);
    state.locked = false;
    const finish = () => {
      el.className = 'intro';
      el.innerHTML = '';
      el.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('intro-on', 'app-enter');
      updatePill(false);
    };
    if (instant || reduceMotion()) { finish(); afterIntro(); return; }
    el.classList.add('leave');
    document.body.classList.add('app-enter');
    countUps($('#view'));
    introTimer = setTimeout(() => { finish(); afterIntro(); }, 1000);
  }

  Object.assign(ACT, {
    'menu-open': () => openMenu(),
    'menu-close': () => closeMenu(),
  });

