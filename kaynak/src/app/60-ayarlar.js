  /* ================= AYARLAR ================= */
  function minuteOpts(list, current, fmt) {
    const vals = list.includes(current) ? list : list.concat(current).sort((a, b) => a - b);
    return vals.map(v => `<option value="${v}"${v === current ? ' selected' : ''}>${esc(fmt(v))}</option>`).join('');
  }
  function studySettings() {
    const st = state.data.settings.study;
    const goalOpts = minuteOpts(Array.from({ length: 40 }, (_, i) => (i + 1) * 60), st.weeklyGoalMin, v => S.fmtDur(v));
    const focusOpts = minuteOpts([15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90], st.focusMin, v => `${v} dk`);
    const shortOpts = minuteOpts([3, 5, 7, 10, 15], st.shortMin, v => `${v} dk`);
    const longOpts = minuteOpts([10, 15, 20, 25, 30], st.longMin, v => `${v} dk`);
    return `<section class="card" id="set-ders"><h2>Ders</h2>
        <p class="hint">Çalışma sayacının süreleri ve haftalık çalışma hedefin.</p>
        <label class="set-row"><span class="set-label">Haftalık çalışma hedefi</span><select data-change="st-goal" aria-label="Haftalık çalışma hedefi">${goalOpts}</select></label>
        <label class="set-row"><span class="set-label">Odak süresi</span><select data-change="st-focus" aria-label="Odak süresi">${focusOpts}</select></label>
        <label class="set-row"><span class="set-label">Kısa mola</span><select data-change="st-short" aria-label="Kısa mola">${shortOpts}</select></label>
        <label class="set-row"><span class="set-label">Uzun mola (her 4 odakta bir)</span><select data-change="st-long" aria-label="Uzun mola">${longOpts}</select></label>
</section>`;
  }
  const SET_JUMP = [
    { id: 'set-tema', name: 'Tema' }, { id: 'set-kasa', name: 'Kasa' }, { id: 'set-kalori', name: 'Kalori ve su' }, { id: 'set-ders', name: 'Ders' },
    { id: 'notify-card', name: 'Bildirimler' }, { id: 'sync-card', name: 'Eşitleme' }, { id: 'set-pin', name: 'PIN' }, { id: 'pc-card', name: 'Bilgisayar' },
    { id: 'set-yedek', name: 'Yedek ve Excel' }, { id: 'set-veri', name: 'Veriler' },
  ];
  function renderSettings(res) {
    const s = state.data.settings;
    const prof = s.profile;
    const limitRows = C.ACTIVE_CATS.map(c => `<label class="set-row"><span class="set-label">${ico(c.id, true)}${esc(c.name)}</span>
      <span class="money-input"><span>₺</span><input inputmode="decimal" autocomplete="off" data-change="limit" data-cat="${c.id}" value="${s.limits[c.id] ? esc(C.amountToInput(s.limits[c.id])) : ''}" placeholder="Limit yok" aria-label="${esc(c.name)} limiti"></span></label>`).join('');
    const lastBackup = s.lastBackupAt ? C.relativeDays(C.todayStr(new Date(s.lastBackupAt)), state.today) : 'hiç alınmadı';
    const dayOpts = Array.from({ length: 28 }, (_, i) => i + 1).map(d => `<option value="${d}"${d === s.startDay ? ' selected' : ''}>${d}</option>`).join('');
    const thisYear = Number(state.today.slice(0, 4));
    const yearOpts = ['<option value="">Seç</option>'].concat(Array.from({ length: thisYear - 10 - 1930 + 1 }, (_, i) => thisYear - 10 - i)
      .map(y => `<option value="${y}"${y === prof.birthYear ? ' selected' : ''}>${y}</option>`)).join('');
    const actOpts = ['<option value="">Seç</option>'].concat(K.ACTIVITY.map(a => `<option value="${a.id}"${a.id === prof.activity ? ' selected' : ''}>${esc(a.name)}</option>`)).join('');
    const goalOpts = K.GOALS.map(g => `<option value="${g.id}"${g.id === prof.goal ? ' selected' : ''}>${esc(g.name)}</option>`).join('');
    const paceOpts = K.PACES.map(p => `<option value="${p.id}"${p.id === prof.pace ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    const w = K.latestWeight(state.data, null);
    const t = K.target(prof, w && w.kg, state.today);
    const targetLine = t
      ? `<div class="target-line">Günlük ihtiyacın <b>${K.fmtKcal(t.tdee)}</b>, hedefin <b>${K.fmtKcal(t.target)}</b>.${t.floored ? ' Hedef sağlıklı alt sınırın altına inmesin diye sınırlandı.' : ''}</div>`
      : `<p class="hint">${w ? 'Eksik bilgileri girince günlük hedefin burada görünür.' : "Kalori sekmesinden kilonu da girince günlük hedefin burada görünür."}</p>`;
    const actHint = prof.activity ? `<p class="hint" style="margin:2px 0 6px">${esc(K.ACT[prof.activity].hint)}</p>` : '';
    const ai = aiCfg();
    const aiNote = !ai ? '' : ai.ctx !== false ? " Asistan'a yazdığında mesajın ve verilerinin kısa özeti Gemini'ye (Google) gider." : " Asistan'a yazdığında yalnız mesajın Gemini'ye (Google) gider.";
    return topbar('Ayarlar', '')
      + `<nav class="set-jump" aria-label="Ayar bölümleri">${SET_JUMP.filter(j => j.id !== 'pc-card' || PC).map(j => `<button data-action="set-jump" data-to="${j.id}">${esc(j.name)}</button>`).join('')}</nav>`
      + `<section class="card" id="set-tema"><h2>Tema</h2><div class="theme-grid">${THEMES.map(th => `<button class="theme-opt${th.id === s.theme ? ' sel' : ''}" data-action="set-theme" data-theme="${th.id}" aria-pressed="${th.id === s.theme}"><span class="swatch sw-${th.id}"><i></i><i></i></span><b>${esc(th.name)}</b><small>${esc(th.note)}</small></button>`).join('')}</div></section>`
      + `<section class="card" id="set-kasa"><h2>Kasa</h2>
          <label class="set-row"><span class="set-label">Dönem başlangıç günü</span><select data-change="startDay" aria-label="Dönem başlangıç günü">${dayOpts}</select></label>
          <label class="set-row"><span class="set-label">Eksi bakiye de devretsin</span><input type="checkbox" class="switch" data-change="carryNegative"${s.carryNegative ? ' checked' : ''}></label>
          <p class="hint">Dönem sonunda kasada kalan para yeni döneme devreder. Kasa eksiye düşerse, bu seçenek açıksa açık da devreder.</p>
          <div class="mini-head">Kalem limitleri</div>
          <p class="hint">Bir dönemde o kaleme harcamak istediğin en fazla tutar. %80'e gelince ve aşınca uyarırım. Boş bırakırsan limit olmaz.</p>${limitRows}
          <div class="card-foot"><button class="link-btn" data-action="cats-open">${icon('pencil', 16)} Kalemleri düzenle</button></div></section>`
      + `<section class="card" id="set-kalori"><h2>Kalori ve su</h2>
          <p class="hint">Günlük kalori hedefin bunlara ve son girdiğin kiloya göre Mifflin-St Jeor formülüyle hesaplanır.</p>
          <label class="set-row"><span class="set-label">Boy</span><span class="unit-input"><input inputmode="numeric" autocomplete="off" data-change="height" value="${prof.heightCm || ''}" placeholder="175" aria-label="Boy"><span>cm</span></span></label>
          <div class="set-row"><span class="set-label">Cinsiyet</span><div class="seg-inline" role="radiogroup" aria-label="Cinsiyet"><button data-action="set-gender" data-v="erkek" class="${prof.gender === 'erkek' ? 'sel' : ''}" role="radio" aria-checked="${prof.gender === 'erkek'}">Erkek</button><button data-action="set-gender" data-v="kadin" class="${prof.gender === 'kadin' ? 'sel' : ''}" role="radio" aria-checked="${prof.gender === 'kadin'}">Kadın</button></div></div>
          <label class="set-row"><span class="set-label">Doğum yılı</span><select data-change="birthYear" aria-label="Doğum yılı">${yearOpts}</select></label>
          <label class="set-row"><span class="set-label">Hareket seviyesi</span><select data-change="activity" aria-label="Hareket seviyesi">${actOpts}</select></label>
          ${actHint}
          <label class="set-row"><span class="set-label">Hedef</span><select data-change="goal" aria-label="Hedef">${goalOpts}</select></label>
          ${prof.goal !== 'koru' ? `<label class="set-row"><span class="set-label">Hız</span><select data-change="pace" aria-label="Hız">${paceOpts}</select></label>` : ''}
          ${targetLine}
          <div class="mini-head">Su</div>
          ${waterSettingsRows()}</section>`
      + studySettings()
      + notifyCard()
      + syncCard()
      + `<section class="card" id="set-pin"><h2>PIN kilidi</h2>
          <p class="hint">${s.pin ? 'Açık. Uygulama açılırken ve bir dakikadan uzun arka planda kaldıktan sonra PIN sorar.' : 'Kapalı. Açarsan uygulama açılırken 4 haneli PIN sorar.'}</p>
          <div class="btn-row">${s.pin
            ? `<button class="btn" data-action="pin-change">PIN'i değiştir</button><button class="btn danger" data-action="pin-remove">PIN'i kaldır</button>`
            : '<button class="btn primary" data-action="pin-set">PIN koy</button>'}</div></section>`
      + pcCard()
      + `<section class="card" id="set-yedek"><h2>Yedekleme</h2>
          <p class="hint">Son yedek: <b>${esc(lastBackup)}</b>. ${NATIVE ? "Yedek dosyasını Google Drive'a ya da telefonun İndirilenler klasörüne kaydet" : "Yedek dosyasını Dosyalar uygulamasında iCloud Drive'a kaydet"}; telefon değişirse buradan geri yüklersin. Bütün sekmelerdeki verilerin ve iş masrafı fişlerinin fotoğrafları yedeğe girer.</p>
          <div class="btn-row"><button class="btn primary" data-action="backup">Yedekle</button><button class="btn" data-action="restore">Geri yükle</button></div>
          <input type="file" id="restore-file" accept=".json,application/json" hidden></section>`
      + `<section class="card"><h2>Excel'e aktar</h2><p class="hint">Excel'de açılan bir dosya oluşturur; ${NATIVE ? "Google Drive'a ya da telefona kaydedebilirsin" : "kendine gönderebilir ya da Dosyalar'a kaydedebilirsin"}. Kalori kayıtlarını Kalori sekmesinden aktarırsın.</p>
          <div class="btn-row"><button class="btn" data-action="export-period" data-start="${res.current.start}">Bu dönemi aktar</button><button class="btn" data-action="export-all">Tüm kasa verileri</button></div></section>`
      + `<section class="card" id="set-veri"><h2>Veriler</h2>
          <p class="hint">${syncCfg() ? 'Verilerin bu cihazda ve şifreli olarak kendi GitHub deponda saklanır; parolan olmadan kimse okuyamaz.' : (ai ? 'Verilerin yalnızca bu cihazda saklanır.' : 'Verilerin yalnızca bu cihazda saklanır, hiçbir sunucuya gönderilmez.')}${aiNote}${state.memoryOnly ? ' <b class="neg">Bu önizlemede veriler kaydedilmiyor.</b>' : ''}</p>
          ${depoLine()}
          <button class="btn danger block" data-action="wipe">Tüm verileri sil</button></section>`
      + `<p class="version">Life Calculator · sürüm ${APP_VERSION}${WHATS_NEW[APP_VERSION] ? ' · <button class="link-btn" data-action="whats-new">Yenilikler</button>' : ''}</p>`;
  }
  Object.assign(ACT, {
    'set-jump': el => { const t = document.getElementById(el.dataset.to); if (t) t.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); },
  });
