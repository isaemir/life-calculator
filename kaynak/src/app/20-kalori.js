  /* ================= KALORİ ================= */
  function renderKalori() {
    const d = state.data;
    const today = state.today;
    const w = K.latestWeight(d, null);
    const base = K.target(d.settings.profile, w && w.kg, today);
    const burned = K.burnedOn(d, today);
    const t = base ? Object.assign({}, base, { target: base.target + burned, burned }) : null;
    const items = K.foodsOn(d, today);
    const sum = K.sumItems(items);
    if (!state.calAnchor) state.calAnchor = K.weekStart(today);
    return topbar('Kalori', K.fmtDayFull(today))
      + ringCard(t, sum, w)
      + waterCard()
      + weightCard(w)
      + aiCard()
      + todayCard(items, sum)
      + historyCalCard(t);
  }

  function ring(pct, over) {
    const r = 54;
    const c = 2 * Math.PI * r;
    const dash = Math.max(0, Math.min(1, pct)) * c;
    return `<svg viewBox="0 0 128 128" aria-hidden="true">
      <circle cx="64" cy="64" r="${r}" fill="none" stroke="var(--fill-strong)" stroke-width="5"/>
      <circle cx="64" cy="64" r="${r}" fill="none" stroke="${over ? 'var(--danger)' : 'var(--highlight)'}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/>
    </svg>`;
  }

  function ringCard(t, sum, w) {
    const prof = state.data.settings.profile;
    const missing = K.missingProfile(prof);
    let below = '';
    let pct = 0;
    let of = 'kcal alındı';
    if (t) {
      pct = sum.kcal / t.target;
      const left = t.target - sum.kcal;
      of = `/ ${K.fmtNum(t.target)} kcal`;
      below = left >= 0
        ? `<div class="ring-left">Kalan <b>${K.fmtKcal(left)}</b></div>`
        : `<div class="ring-left over">Hedefin <b>${K.fmtKcal(-left)}</b> üstünde</div>`;
      const goal = K.GOALS.find(g => g.id === prof.goal).name.toLocaleLowerCase('tr-TR');
      below += `<div class="ring-note">Hedef: ${esc(goal)} · günlük ihtiyacın ${K.fmtKcal(t.tdee)}${t.floored ? ' · sağlıklı alt sınır uygulandı' : ''}</div>`;
      if (t.burned) below += `<div class="ring-note">${icon('dumbbell', 13)} Spor: ${K.fmtKcal(t.burned)} hedefe eklendi</div>`;
    } else if (!w) {
      below = '<div class="ring-note">Günlük hedefin için önce aşağıdan kilonu gir.</div>';
    } else {
      below = `<div class="ring-note">Günlük hedefini hesaplamam için Ayarlar'da şunları gir: ${esc(missing.join(', '))}.</div>
        <button class="btn block" data-action="tab" data-tab="ayarlar">Ayarlara git</button>`;
    }
    const macros = sum.hasMacro
      ? `<div class="macro3"><div><span>Protein</span><b>${K.fmtG(sum.protein)}</b></div><div><span>Karbonhidrat</span><b>${K.fmtG(sum.carb)}</b></div><div><span>Yağ</span><b>${K.fmtG(sum.fat)}</b></div></div>`
      : '';
    return `<section class="card ring-card">
      <div class="eyebrow">Bugün</div>
      <div class="ring-wrap">${ring(pct, t && sum.kcal > t.target)}<div class="ring-center"><div class="ring-num" data-count="${sum.kcal}" data-fmt="int">${K.fmtNum(sum.kcal)}</div><div class="ring-of">${esc(of)}</div></div></div>
      ${below}${macros}
    </section>`;
  }

  function sparkline(series) {
    if (series.length < 2) return '';
    const W = 300;
    const H = 64;
    const pad = 6;
    const vals = series.map(s => s.kg);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = series.map((s, i) => [pad + i * (W - pad * 2) / (series.length - 1), H - pad - (s.kg - min) / span * (H - pad * 2)]);
    const line = pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
    const last = pts[pts.length - 1];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <polyline points="${line}" fill="none" stroke="var(--highlight)" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="var(--highlight)"/>
    </svg>`;
  }

  function weightCard(w) {
    const series = K.weightSeries(state.data, 30);
    let body;
    if (w) {
      const first = K.firstWeight(state.data);
      const delta = Math.round((w.kg - first.kg) * 10) / 10;
      const deltaTxt = series.length > 1 ? `Başlangıçtan <b>${delta > 0 ? '+' : delta < 0 ? '−' : ''}${K.fmtDec(Math.abs(delta))} kg</b><br>` : '';
      body = `<div class="weight-row"><div class="big">${K.fmtDec(w.kg)}<span class="unit">kg</span></div>
        <div class="weight-meta">${deltaTxt}Son güncelleme: ${esc(C.relativeDays(w.date, state.today))}</div></div>${sparkline(series)}`;
    } else {
      body = '<p class="empty">Kilonu gir; günlük kalori hedefin buna göre hesaplanır. Kilon değiştikçe buradan güncellersin.</p>';
    }
    return `<section class="card">
      <div class="section-head"><h2>Kilom</h2>${state.data.weights.length ? '<button class="link-btn" data-action="weight-history">Geçmiş</button>' : ''}</div>
      ${body}
      <button class="btn block" data-action="add-weight">${icon('scale', 18)} Kilomu güncelle</button>
    </section>`;
  }

  function aiCard() {
    if (aiCfg()) {
      return `<section class="card">
      <div class="ai-head">${ico('sparkle')}<div><h2>Fotoğraftan kalori</h2>
        <p class="hint">Yemeğin fotoğrafını çek ya da seç; Gemini tabaktakileri ve kalorisini tahmin eder, tek dokunuşla Alınan Kalori'ye eklersin.</p></div></div>
      <button class="btn primary block" data-action="kal-photo">${icon('camera', 18)} Fotoğraf çek ya da seç</button>
      <input type="file" id="kal-photo" data-change="kal-photo" accept="image/*" hidden>
    </section>`;
    }
    const share = canShareFiles()
      ? `<button class="btn" data-action="ai-share">${icon('camera', 18)} Fotoğrafı paylaş</button>`
      : '';
    return `<section class="card">
      <div class="ai-head">${ico('sparkle')}<div><h2>Yemeğin kalorisini sor</h2>
        <p class="hint">ChatGPT soru hazır yazılmış olarak açılır; yemeğin fotoğrafını ekleyip gönder, cevaptaki değeri aşağıdaki Alınan Kalori'ye gir. Oturum açman gerekmez, fotoğraf uygulamada saklanmaz.</p></div></div>
      <div class="btn-row"><button class="btn primary" data-action="ai-chatgpt">${icon('chat', 18)} ChatGPT'de sor</button>${share}</div>
      <input type="file" id="ai-photo" accept="image/*" hidden>
      <p class="hint ai-tip">Asistan sekmesinde Gemini'yi bağlarsan fotoğraf uygulamanın içinde okunur, sonuç tek dokunuşla eklenir. <button class="link-btn" data-action="tab" data-tab="asistan">Gemini'yi bağla</button></p>
    </section>`;
  }

  function todayCard(items, sum) {
    const freq = K.frequentFoods(state.data, 6);
    const chips = freq.length
      ? `<div class="chips" aria-label="Sık yediklerin">${freq.map(f => `<button class="chip-food" data-action="food-quick" data-key="${esc(f.key)}">${esc(f.last.desc)} <small>${K.fmtNum(f.last.kcal)}</small></button>`).join('')}</div>`
      : '';
    const rows = items.map(f => {
      const macro = [f.protein != null ? `P ${K.fmtNum(f.protein)} g` : '', f.carb != null ? `K ${K.fmtNum(f.carb)} g` : '', f.fat != null ? `Y ${K.fmtNum(f.fat)} g` : ''].filter(Boolean).join(' · ');
      return `<button class="mv" data-action="edit-food" data-id="${esc(f.id)}">
        <span class="meal-tag">${f.meal ? esc(K.MEAL[f.meal].name) : ''}</span>
        <span class="mv-main"><span class="mv-title">${esc(f.desc)}</span>${macro ? `<span class="mv-sub">${esc(macro)}</span>` : ''}</span>
        <span class="mv-amt">${K.fmtKcal(f.kcal)}</span>
      </button>`;
    }).join('');
    return `<section class="card">
      <div class="section-head"><h2>Bugün yediklerin</h2><span class="muted num">${K.fmtKcal(sum.kcal)}</span></div>
      ${freq.length ? '<p class="hint" style="margin-bottom:0">Sık yediklerin: dokununca bugüne eklenir.</p>' : ''}${chips}
      ${rows || '<p class="empty">Bugün henüz bir şey girmedin.</p>'}
      <button class="btn primary block" data-action="add-food">${icon('plus', 18)} Alınan Kalori ekle</button>
    </section>`;
  }

  function calRange() {
    const view = state.calView;
    const start = view === 'ay' ? K.monthStart(state.calAnchor) : state.calAnchor;
    const end = view === 'ay' ? K.monthEnd(start) : C.addDays(start, 6);
    return { view, start, end, label: K.rangeLabel(view, start) };
  }

  function historyCalCard() {
    const rg = calRange();
    const r = K.rangeSummary(state.data, rg.start, rg.end, state.today);
    const isCurrent = rg.start <= state.today && state.today <= rg.end;
    const days = rg.view === 'ay' ? r.days.filter(x => x.items.length).reverse() : r.days;
    const blocks = days.map(dd => {
      const over = dd.target && dd.sum.kcal > dd.target;
      const lines = dd.items.length
        ? dd.items.map(f => `<div class="food-line"><span>${esc(f.desc)}</span><span>${K.fmtKcal(f.kcal)}</span></div>`).join('')
        : `<div class="food-line none"><span>${dd.isFuture ? '—' : 'Kayıt yok'}</span></div>`;
      return `<div class="day-block"><div class="day-title${dd.isToday ? ' today' : ''}"><span>${esc(K.fmtDayFull(dd.date))}</span>${dd.items.length ? `<b class="${over ? 'over' : ''}">${K.fmtKcal(dd.sum.kcal)}</b>` : ''}</div>${lines}</div>`;
    }).join('') || '<p class="empty">Bu ay için henüz kayıt yok.</p>';
    const macro = r.hasMacro ? `<p class="hint">Günlük ortalama: protein ${K.fmtG(r.avgProtein)}, karbonhidrat ${K.fmtG(r.avgCarb)}, yağ ${K.fmtG(r.avgFat)}.</p>` : '';
    return `<section class="card" id="cal-history">
      <div class="seg2" role="tablist"><button data-action="cal-view" data-view="hafta" class="${rg.view === 'hafta' ? 'sel' : ''}">Hafta</button><button data-action="cal-view" data-view="ay" class="${rg.view === 'ay' ? 'sel' : ''}">Ay</button></div>
      <div class="range-nav"><button class="icon-btn" data-action="cal-prev" aria-label="Önceki">${icon('left')}</button><span class="range-label">${esc(rg.label)}</span><button class="icon-btn" data-action="cal-next" aria-label="Sonraki"${isCurrent ? ' disabled' : ''}>${icon('right')}</button></div>
      <div class="stat3"><div><span>Günlük ortalama</span><b>${K.fmtNum(r.avg)}</b></div><div><span>Hedef üstü gün</span><b>${r.over}</b></div><div><span>Kayıtlı gün</span><b>${r.logged}</b></div></div>
      ${macro}
      ${blocks}
      <button class="btn block" data-action="cal-export">${icon('table', 18)} Excel'e aktar</button>
    </section>`;
  }
