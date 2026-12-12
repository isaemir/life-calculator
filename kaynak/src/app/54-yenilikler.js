  /* ================= YENİLİKLER: güncellemeden sonraki ilk açılışta kısa tanıtım ================= */
  const SEEN_KEY = 'lc.seen.v1';
  const WHATS_NEW = {
    '5.4.1': [
      ['sparkle', 'Yeni Google anahtarları', 'Google\'ın artık verdiği AQ. ile başlayan Gemini anahtarları Asistan\'da kabul ediliyor.'],
    ],
    '5.4': [
      ['coins', 'Döviz sekmesi', 'Canlı alış ve satış kurları, istediğin döviz ve altın, çevirici ve 30 günlük grafik. Seçtiğin kurlar Bugün\'ün üstünde.'],
      ['bell', 'Kur alarmı', 'Dolar ya da altın belirlediğin seviyeye gelince haber verir; Android ve bilgisayarda uygulama kapalıyken de.'],
      ['hand', 'Borç ve alacak', 'Kime borç verdin, kime borçlusun: taksit, vade hatırlatması, WhatsApp\'tan hatırlatma. Tahsil edince ya da ödeyince kasaya kendiliğinden işlenir.'],
      ['sparkle', 'Asistan tam ekran', 'Telefonda tam ekran sohbet, sohbet geçmişi, Flash ya da Pro seçimi. "Ahmet\'e 500 TL borç verdim" yaz, kaydı o hazırlasın.'],
      ['wallet', 'Dövizle harcama', 'Harcamayı dolar ya da euro olarak gir; kasaya güncel kurla TL olarak geçer. Birikim hedefleri artık her döviz ve altınla.'],
      ['shield', 'Daha güvenli kayıt', 'Veriler büyük depoda, 5 MB sınırı yok; fiş fotoğrafları da yedeğe giriyor.'],
    ],
    '5.3': [
      ['camera', 'Asistan\'a fotoğraf', 'Fotoğraf çek ya da seç; Gemini yemeğin kalorisini, fişin tutarını okur. Sonucu tek dokunuşla eklersin.'],
      ['flame', 'Fotoğraftan kalori', 'Kalori sekmesinde tabağın fotoğrafını çek, tahmin doğrudan Alınan Kalori\'ye gelsin.'],
      ['book', 'Ders çalışma Asistan\'da', 'Konuyu anlat, test hazırla ve sunum taslağı artık uygulamanın içinde, Gemini ile.'],
      ['sparkle', 'Daha hızlı açılış', 'Uygulama dokunmadan açılır; arka plandan dönünce kaldığın yerden devam edersin.'],
      ['copy', 'Daha okunur cevaplar', 'Tablolar ve bağlantılar düzgün görünür; her cevabı tek dokunuşla kopyalarsın.'],
      ['check', 'Küçük düzeltmeler', 'Başlıklar dar ekranda kaymıyor, yazılar daha okunur, eşitleme sorunu Bugün\'de uyarılır.'],
    ],
  };
  WHATS_NEW['5.4.1'] = WHATS_NEW['5.4.1'].concat(WHATS_NEW['5.4']);
  function openWhatsNew() {
    const list = WHATS_NEW[APP_VERSION];
    if (!list) return;
    state.sheet = { kind: 'whats-new' };
    openSheet(`<div class="wn-head"><span class="wn-badge">Sürüm ${esc(APP_VERSION)}</span><h2>Yenilikler</h2></div>
      <div class="wn-list">${list.map(([ic, t, d], i) => `<div class="wn-item" style="--i:${i}"><span class="wn-ico">${icon(ic, 20)}</span><span><b>${esc(t)}</b><small>${esc(d)}</small></span></div>`).join('')}</div>
      <button class="btn primary block" data-action="close-sheet">Tamam</button>`, sh => sh.classList.add('fit'));
  }
  function afterIntro() {
    if (state.quick) return;
    if (state.loadError) {
      askConfirm({ title: 'Kayıtların açılamadı', text: 'Cihazın depolama alanı şu an yanıt vermiyor. Kayıtların silinmedi; uygulamayı yeniden başlatınca genelde düzelir. Bu sırada yaptığın değişiklikler kaydedilmez.', ok: 'Yeniden dene', cancel: 'Sonra' })
        .then(ok => { if (ok) location.reload(); });
      return;
    }
    let seen = null;
    try { seen = localStorage.getItem(SEEN_KEY); localStorage.setItem(SEEN_KEY, APP_VERSION); } catch (e) { return; }
    if (seen === APP_VERSION || !WHATS_NEW[APP_VERSION]) return;
    if (!seen && !dataCount()) return;          // ilk kurulum: tanıtılacak eski sürüm yok
    if (state.sheet || state.locked) return;
    openWhatsNew();
  }
  Object.assign(ACT, { 'whats-new': () => openWhatsNew(), 'reload-app': () => location.reload() });
