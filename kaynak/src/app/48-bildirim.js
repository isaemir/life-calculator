  /* ================= BİLDİRİMLER (Android ve bilgisayar uygulamasında) ================= */
  const NOTIFY_TYPES = [
    ['todo', 'Yapılacaklar', 'Tarihi gelen işler (saati yoksa sabah 9)'],
    ['study', 'Ders ve sınavlar', 'Bir gün önce akşam ve o gün'],
    ['car', 'Araç', 'Muayene, sigorta… bir hafta önce ve o gün'],
    ['pay', 'Düzenli ödemeler', 'Ödemeden bir gün önce'],
    ['days', 'Önemli günler', 'Doğum günleri, yıldönümleri'],
    ['debt', 'Borç ve alacak', 'Vadeden bir gün önce akşam ve o gün'],
  ];
  const notifyWhere = () => (window.LCDesktop ? 'desktop' : window.LCAndroid && typeof window.LCAndroid.schedule === 'function' ? 'android' : 'web');
  function notifyCard() {
    const n = state.data.settings.notify;
    const where = notifyWhere();
    const note = where === 'desktop' ? 'Bildirimler saatin yanındaki Life Calculator simgesinden gelir; program açıkken (pencere kapalı olsa da) çalışır.'
      : where === 'android' ? 'Bildirimler telefonun bildirimleri olarak gelir; uygulama kapalıyken de çalışır.'
      : isIOS() ? "iPhone'da web uygulamaları kendi başına bildirim gönderemez; burada takvim hatırlatmalarını kullan. Bu ayarlar Android ve bilgisayardaki Life Calculator'da geçerli."
      : 'Bildirimler Android ve bilgisayardaki Life Calculator uygulamasında gelir.';
    const rows = NOTIFY_TYPES.map(([k, name, sub]) => `<label class="set-row"><span class="set-label">${esc(name)}<small>${esc(sub)}</small></span><input type="checkbox" class="switch" data-change="notify-k" data-k="${k}"${n[k] ? ' checked' : ''}${n.on ? '' : ' disabled'}></label>`).join('');
    const habitOpts = ['', '20:00', '21:00', '22:00', '23:00'].map(h => `<option value="${h}"${(n.habit || '') === h ? ' selected' : ''}>${h || 'Kapalı'}</option>`).join('');
    return `<section class="card" id="notify-card"><h2>Bildirimler</h2>
      <p class="hint">${esc(note)}</p>
      <label class="set-row"><span class="set-label">${ico('bell', true)}Bildirimleri aç</span><input type="checkbox" class="switch" data-change="notify-on"${n.on ? ' checked' : ''}></label>
      ${rows}
      <label class="set-row"><span class="set-label">Alışkanlık hatırlatması<small>İşaretlemeyi unutma diye her akşam</small></span><select data-change="notify-habit" aria-label="Alışkanlık hatırlatma saati"${n.on ? '' : ' disabled'}>${habitOpts}</select></label>
      <label class="set-row"><span class="set-label">Su hatırlatması<small>11:00, 14:00 ve 17:00'de; hedefe ulaşınca susar</small></span><input type="checkbox" class="switch" data-change="notify-k" data-k="water"${n.water ? ' checked' : ''}${n.on ? '' : ' disabled'}></label>
    </section>`;
  }

  let reminderTimer = null;
  let lastReminders = '';
  function scheduleReminders(now) {
    clearTimeout(reminderTimer);
    if (now) { sendReminders(); return; }
    reminderTimer = setTimeout(sendReminders, 1200);
  }
  function sendReminders() {
    if (!state.data || state.quick) return;
    const where = notifyWhere();
    if (where === 'web') return;
    fxSyncNative();
    const list = PL.reminders(state.data, Date.now(), 7);
    const json = JSON.stringify(list);
    if (json === lastReminders) return;
    lastReminders = json;
    try {
      if (where === 'desktop') pcApi('POST', '/api/schedule', list).catch(() => { lastReminders = ''; });
      else window.LCAndroid.schedule(json);
    } catch (e) { lastReminders = ''; }
  }
  /* Android: bildirimler yedekten ya da eşitlemeyle açık geldiyse telefondan izni bir kez iste */
  function askNotifyOnce() {
    if (!state.data.settings.notify.on || !window.LCAndroid || typeof window.LCAndroid.requestNotify !== 'function') return;
    try {
      if (localStorage.getItem('lc.notify.asked') === '1') return;
      localStorage.setItem('lc.notify.asked', '1');
    } catch (e) { return; }
    try { window.LCAndroid.requestNotify(); } catch (e) { /* eski sürüm */ }
  }
  /* Android bildirim izni sonucu */
  window.LCNotifyPermission = granted => {
    if (!granted && state.data.settings.notify.on) toast('Bildirim izni verilmedi; telefonun Ayarlar > Uygulamalar > Life Calculator bölümünden açabilirsin', 'warn');
  };

  Object.assign(CHANGE, {
    'notify-on': el => {
      state.data.settings.notify.on = el.checked;
      if (el.checked && window.LCAndroid && typeof window.LCAndroid.requestNotify === 'function') {
        try { localStorage.setItem('lc.notify.asked', '1'); } catch (e) { /* yok */ }
        try { window.LCAndroid.requestNotify(); } catch (e) { /* eski sürüm */ }
      }
      persist();
      render();
      if (el.checked && notifyWhere() === 'web') toast(isIOS() ? "iPhone'da bildirim gelmez; Android ve bilgisayarda gelir" : 'Bildirimler Android ve bilgisayar uygulamasında gelir');
    },
    'notify-k': el => { state.data.settings.notify[el.dataset.k] = el.checked; persist(); },
    'notify-habit': el => { state.data.settings.notify.habit = el.value || null; persist(); },
  });
