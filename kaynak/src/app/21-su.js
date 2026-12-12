  /* ================= KALORİ: SU ================= */
  function waterCard() {
    const d = state.data;
    const today = state.today;
    const ml = L.waterOn(d, today);
    const { goalMl, glassMl } = d.settings.water;
    const total = Math.max(1, Math.round(goalMl / glassMl));
    const full = Math.min(total, Math.floor(ml / glassMl));
    const glasses = total <= 12
      ? `<div class="glasses" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<span class="glass${i < full ? ' full' : ''}">${icon('glass', 22)}</span>`).join('')}</div>`
      : `<span class="bar water-bar"><span style="width:${Math.min(100, ml / goalMl * 100).toFixed(1)}%"></span></span>`;
    const week = L.waterWeek(d, today);
    const max = Math.max(goalMl, ...week.map(x => x.ml));
    const bars = week.map(x => `<div class="wbar${x.isToday ? ' today' : ''}"><span class="wbar-col"><span style="height:${Math.round(x.ml / max * 100)}%"></span></span><small>${x.label}</small></div>`).join('');
    const status = ml >= goalMl ? `<span class="chip">${icon('check', 14)} Hedef tamam</span>` : `<span class="muted">${L.fmtLiters(goalMl - ml)} kaldı</span>`;
    return `<section class="card" id="water">
      <div class="section-head"><h2>Su</h2><span class="muted">${glassMl} ml bardak</span></div>
      <div class="water-top"><div class="big">${L.fmtLiters(ml).slice(0, -2)}<span class="unit">/ ${L.fmtLiters(goalMl)}</span></div>${status}</div>
      ${glasses}
      <div class="btn-row"><button class="btn" data-action="water-sub"${ml ? '' : ' disabled'}>${icon('minus', 18)} Bardak</button><button class="btn primary" data-action="water-add">${icon('plus', 18)} Bir bardak</button></div>
      <div class="wbars water-week" aria-label="Bu haftanın suyu">${bars}</div>
    </section>`;
  }
  function changeWater(sign) {
    const d = state.data;
    const before = L.waterOn(d, state.today);
    const now = L.addWater(d, state.today, sign * d.settings.water.glassMl);
    persist();
    render();
    if (sign > 0 && before < d.settings.water.goalMl && now >= d.settings.water.goalMl) toast('Günlük su hedefin tamam');
    else toast(`Su: ${L.fmtLiters(now)} / ${L.fmtLiters(d.settings.water.goalMl)}`);
  }
  function waterSettingsRows() {
    const w = state.data.settings.water;
    const goals = [1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750, 3000, 3250, 3500, 4000];
    const glassList = [150, 200, 250, 300, 330, 400, 500];
    const gopts = (goals.includes(w.goalMl) ? goals : goals.concat(w.goalMl).sort((a, b) => a - b)).map(v => `<option value="${v}"${v === w.goalMl ? ' selected' : ''}>${L.fmtLiters(v)}</option>`).join('');
    const bopts = (glassList.includes(w.glassMl) ? glassList : glassList.concat(w.glassMl).sort((a, b) => a - b)).map(v => `<option value="${v}"${v === w.glassMl ? ' selected' : ''}>${v} ml</option>`).join('');
    return `<label class="set-row"><span class="set-label">Günlük su hedefi</span><select data-change="water-goal" aria-label="Günlük su hedefi">${gopts}</select></label>
      <label class="set-row"><span class="set-label">Bardak boyu</span><select data-change="water-glass" aria-label="Bardak boyu">${bopts}</select></label>`;
  }
  Object.assign(ACT, {
    'water-add': () => changeWater(1),
    'water-sub': () => changeWater(-1),
  });
  Object.assign(CHANGE, {
    'water-goal': t => { state.data.settings.water.goalMl = Number(t.value); persist(); toast(`Su hedefi ${L.fmtLiters(Number(t.value))}`); },
    'water-glass': t => { state.data.settings.water.glassMl = Number(t.value); persist(); toast(`Bardak ${t.value} ml`); },
  });
