/*
 * Suflo — Altyazı modülü
 * Kapsam: seçili klip / in-out aralığı / tüm sequence.
 * Motor: yerel whisper.cpp (offline) veya OpenAI-uyumlu API (Groq/OpenAI/özel).
 * Stil: noktalama, BÜYÜK/küçük harf (TR/AZ duyarlı), satır uzunluğu.
 */
window.KCaptions = (function () {
  "use strict";

  var segments = [];   // { start, end, text } — sequence zamanı, HAM metin
  var busy = false;
  var scope = "clip";  // clip | inout | entire
  var trackSel = {};   // ses katmanı index -> seçili mi (varsayılan: true)
  var lastTrackCount = -1;
  var mogrtStilleri = [];
  var gercekMogrtStilleri = [];
  var mogrtVitrini = [];
  var mogrtVitriniIsi = null;
  var aktifMogrtOnizlemeDurdur = null;
  var secilenMogrt = null;
  var secilenMotorStili = "";   // stil motoru (3.3'ten beri arayüzde yalnız "efekt" = Altyazı Efektleri): overlay yolu
  var secilenGorunum = "";      // Altyazı Efektleri: seçili hazır görünüm ("" = elle ayarlanmış)
  var sonGorunum = "";          // en son uygulanan hazır görünüm ("Görünüme dön" ona döner)
  // Altyazı Efektleri oluşturucusunun saf modeli (görünümler, eski stil eşleme): js/altyazi-efekt.js
  var AE = window.SufloAltyaziEfekt || null;
  var EFEKT = "efekt";
  // Altyazı Efektleri gölge / kutu sayı kutuları (3.3 adım 17): [varsayılan, en az, en çok]; TranscriptAI şablonunun
  // aralıkları, stil motoru aynısını doğrular. Üstte: stil() modül yüklenirken de çağrılabilir.
  // Boyut 36-180, kontur 0-16: stil kodu (SS.encode), Shorts Paketi (AE.normalize) ve suflo.app aynı aralığı
  // sessizce uygular; panel de uygular ki önizleme / katman, kod ve Short aynı değeri çizsin
  var EFEKT_SAYILARI = { "cap-efekt-golge-opak": [75, 0, 100], "cap-efekt-golge-mesafe": [5, 0, 20], "cap-efekt-golge-yumusak": [5, 0, 30],
    "cap-boyut": [72, 36, 180], "cap-kontur": [4, 0, 16], "cap-kutu-opak": [50, 0, 100] };
  var bekleyenMogrtYolu = "";
  var mogrtBaglam = { width: 0, height: 0 };

  function el(id) { return document.getElementById(id); }

  // Yerel dosya -> URL: "#", "?", "%" ve "'" iceren yollar (O'Neil kullanici adi,
  // "Proje #2" klasoru) onizlemeyi ve CSS url('...')'yi bozmasin
  function dosyaUrl(p) {
    return encodeURI("file:///" + String(p || "").replace(/\\/g, "/"))
      .replace(/#/g, "%23").replace(/\?/g, "%3F").replace(/'/g, "%27");
  }

  // Saf metin islevleri js/caption-text.js'te (Node testleri dogrudan calistirir)
  var CT = window.SufloCaptionText;
  // Ölçülmüş kelime zamanları (yerel motor -ojf): ayrıştırma, düzleştirme, editörde taşıma
  var WW = window.SufloWhisperWords;
  // Okunabilir satır düzeni (2 satır × 42 kırılımı, düzenlemede kelime hizalama): saf modül js/caption-layout.js
  var CL = window.SufloCaptionLayout;
  // Sessiz ses denetimi (motor çalışmadan önce tepe < 0,001): saf modül js/sessiz-ses.js
  var SSES = window.SufloSessizSes || null;
  // Canlı transkripsiyon (whisper-cli stdout satırları, ilerleme yumuşatma): saf modül js/whisper-akis.js
  var WA = window.SufloWhisperAkis || null;
  // Yerel motor seçenekleri (Hızlı / En doğru, DTW, çevrimdışı İngilizce): saf modül js/whisper-args.js
  var WAR = window.SufloWhisperArgs || null;
  // Senkron doğrulama (ses dalgasıyla kelime / kart zamanı): ses analizi js/ses-zarf.js, hizalama js/senkron.js,
  // arayüz (rapor satırı, ses dalgası şeridi, sınır taşıma) js/senkron-ui.js. Ücretsiz.
  var SZ = window.SufloSesZarf || null;
  var SUI = window.SufloSenkronUI || null;
  var cleanSegments = CT.cleanSegments;
  var karaokeWords = CT.karaokeWords;
  var karaokeCumulative = CT.karaokeCumulative;
  var splitWords = CT.splitWords;
  var trimOverlongCues = CT.trimOverlongCues;
  var splitLong = CT.splitLong;
  var parseGlossary = CT.parseGlossary;
  function trReplace(text, from, to) { return CT.trReplace(text, from, to, styleLocale() || "tr"); }

  /* ---------------- Geri alma yığını + taslak kaydı ---------------- */

  var undoStack = [];
  var redoStack = [];
  var UNDO_MAX = 50;
  var draftTimer = null;
  /*
   * Ekrandaki belge rehberin örnek klibinin transkripti mi? Örnek ASLA taslak olarak
   * yazılmaz (tek draft.json'daki, henüz kurtarılmamış işi ezmesin) ve "Kurtar" teklifini
   * gizlemez. ornekSekansId: örneğin ait olduğu "Suflo Deneme" sekansı (uygula koruması).
   */
  var ornekBelge = false;
  var ornekSekansId = "";
  var editorQuery = "";
  var editorOnlyIssues = false;
  var selectedSegment = -1;
  /*
   * Senkron doğrulama durumu. Ses analizleri belgeye bağlıdır: belgeBagla her yeni belgede senkronBelgeNo'yu artırır
   * (yeni transkript, SRT, kesimden sonra uyarlama: o zamanlar eski sese oturmaz), geri al girdisi numarayı taşır.
   *   senkronKaynaklar: SUI.kaynak(analiz, t0, belge) — sekans ekseninde; en çok 6 (analizler ayrıca ses-zarf önbelleğinde)
   *   senkronGeriGirdisi: raporun "Geri al"ı yalnız yığının tepesi hâlâ bu doğrulamanın anlık görüntüsüyken görünür
   */
  var senkronBelgeSayac = 0;
  var senkronBelgeNo = 0;
  var senkronKaynaklar = [];
  var senkronGeriGirdisi = null;
  var senkronYineleGirdisi = null;   // rapordaki Geri al'ın yinele girdisi: Yinele onu geri getirirse rapor da geri gelir
  var senkronRaporBelge = -1;
  var senkronSerit = null;
  var senkronAnalizde = false;
  var senkronRenderSaat = null;
  // son analizin başarısızlık nedeni (ses-zarf.js: "ffmpeg" | "kopru" | "kod …" | "ses yok"); rapor ffmpeg yoksa bunu söyler
  var senkronSonNeden = "";
  // Caption Editor'daki "Seçili klibin sesini analiz et"in iptal jetonu (analiz sürerken düğme İptal olur)
  var senkronAnalizIptal = null;
  var senkronDinleSaat = null;
  var lastCorrection = null;

  /*
   * Uretim anindaki satir modu ("k1" | "kc" | "w" | "plain").
   * Disa aktarim ve overlay, UI'daki GUNCEL secime degil ekrandaki verinin
   * gercek bicimine bakmali: "kc" katlama ve mod degisince yanlis \k uretimi
   * hatalarinin koku UI'dan okumakti.
   */
  var segmentsMode = "plain";

  // Motorun algiladigi dil (ISO kodu): dil secimi "Otomatik" iken buyuk/kucuk
  // harf donusumunun TR/AZ/RU kurallarini uygulayabilmesi icin saklanir.
  var algilananDil = "";

  /*
   * 3.4 adım 8 — kesimden sonra altyazıyı yeni kurguya uyarla. Ekrandaki belgenin ait olduğu sekans (kimlik) ve
   * oturumun kesim kayıtlarındaki yeri: belge yalnız kendi sekansının (ya da o sekanstan açılan "— Suflo Temiz"
   * kopyasının) kesimlerine uyarlanır; belge oluşmadan önce uygulanmış kesimler ona bir daha uygulanmaz (belgeSira).
   * Otomatik Kesim ve Konuşmadan kes her başarılı KS_applyCuts'ı kesimKaydet ile bildirir (js/kesim-altyazi.js).
   * Hesap saf modülde: js/kesim-esle.js. Ücretsiz (Pro kesim araçlarından tetiklenir).
   */
  var belgeSekansId = "";       // "" = bilinmiyor (eski taslak, sekanssız): uyarlama önerilmez
  var belgeSira = 0;            // belge bu kesim kaydına kadar (dahil) güncel
  var belgeKesimAdi = null;     // null: kesime bağlı değil; metin: belge bir kesimden sonra uyarlandı / aktarıldı, o
                                // sekansın adı ("" = adı bilinmiyor): Uygula başka sekansta açılmaz (altyazı kayık çıkardı)
  var kesimKayitlari = [];      // oturumdaki uygulanmış kesimler: { sira, kaynak, hedef, hedefAd, mod, cuts, kare, imza,
                                // izOnce?, izSonra?, eksik? }; en eskiler kesimleri atılmış yer tutucu (atildi: true)
  var kesimSayac = 0;
  var KESIM_KAYIT_SINIRI = 40;  // kesimleriyle tutulan kayıt
  var KESIM_YER_TUTUCU_SINIRI = 1000;
  var unutulanSira = 0;         // bütünüyle unutulan en yeni kayıt: daha eski belgeye uyarlama önerilmez

  // Onizleme/ipucu icin: ekranda veri varsa GERCEK bicimine, henuz uretim
  // yapilmadiysa UI secimine bak (bir sonraki uretimin bicimini gosterir).
  function kelimeModuAktif() {
    if (segments.length) return segmentsMode === "k1";
    return /^k/.test(el("cap-maxlen") ? el("cap-maxlen").value : "");
  }
  /*
   * Kayıtta (taslak, Shorts kaydı) belge dili yoksa (3.2 öncesi kayıt): çevrimdışı İngilizce işareti
   * taşıyan satırlar "en", değilse "" (dil bilinmiyor: Altyazı › Dil seçimine düşülür). Ekrandaki
   * önceki belgenin dili yeni belgeye geçmez.
   */
  function kayitDili(kayitDil, segs) {
    if (typeof kayitDil === "string") return kayitDil;
    for (var i = 0; segs && i < segs.length; i++) if (segs[i] && segs[i].cikisDili === "en") return "en";
    return "";
  }
  function dilKodu(x) {
    x = String(x || "").toLowerCase();
    if (x.length === 2) return x;
    return { turkish: "tr", azerbaijani: "az", russian: "ru", english: "en", german: "de", arabic: "ar",
      spanish: "es", french: "fr", portuguese: "pt", italian: "it", dutch: "nl", japanese: "ja" }[x] || "";
  }

  // Geri al yigini girdisi: satirlar + mod + ceviri hedef dili (buyuk harf kurali buna bagli)
  // + belgenin dili (algilananDil): cevrimdisi Ingilizce belgeden geri donulen Turkce belge "en" kalmasin
  // + rehber örneğinin sekansı (ornekSekansId): kurguyaUyarla örnek belgeyi kopyaya taşıyınca değişir; geri alınınca
  // özgün "Suflo Deneme"ye dönmezse örnek koruması doğru sekansı reddedip kesilmiş kopyaya eski zamanları uygulatırdı
  function durumAl(etiket) {
    return { segs: JSON.stringify(segments), etiket: etiket || "", mode: segmentsMode, cevir: ceviriDili,
      dil: algilananDil, shorts: shortsYuklenen, ornek: ornekBelge, ornekSekansId: ornekSekansId, ts: Date.now(),
      sekansId: belgeSekansId, sira: belgeSira, kesimAdi: belgeKesimAdi, senkronBelge: senkronBelgeNo };
  }
  // shorts: ekrandaki belgenin Shorts kaydi mi (geri alinca taslak dogru yere yazilsin)
  function durumYukle(st) {
    segments = JSON.parse(st.segs);
    if (st.mode) segmentsMode = st.mode;
    if (typeof st.cevir === "string") ceviriDili = st.cevir;
    if (typeof st.dil === "string") algilananDil = st.dil;
    if (typeof st.shorts === "string") {
      shortsYuklenen = st.shorts;
      try { shortsDugmesi(KApp.ctx()); } catch (eS) {}
    }
    // geri alınan belge örnek değilse taslak yazımı yeniden açılır (aynı belgedeki
    // metin düzenleme anlık görüntüsü bayrak taşımaz: o zaman bayrak değişmez)
    if (typeof st.ornek === "boolean") ornekBelge = st.ornek;
    if (typeof st.ornekSekansId === "string") ornekSekansId = st.ornekSekansId;
    // 3.4 adım 8: geri alınan belgenin sekansı ve kesim kayıtlarındaki yeri (uyarlamayı geri alınca yeniden önerilir)
    if (typeof st.sekansId === "string") {
      belgeSekansId = st.sekansId;
      belgeSira = Number(st.sira) || 0;
      belgeKesimAdi = typeof st.kesimAdi === "string" ? st.kesimAdi : null;
      belgeDegisti();
    }
    // senkron doğrulama: geri alınan belgenin ses analizleri (başka belgeye dönüldüyse onun sesi; yoksa şerit "analiz et" der)
    if (typeof st.senkronBelge === "number") senkronBelgeNo = st.senkronBelge;
  }

  function snapshot(etiket) {
    uygulaEtiketiniSifirla();
    undoStack.push(durumAl(etiket || ""));
    if (undoStack.length > UNDO_MAX) undoStack.shift();
    redoStack.length = 0;
    refreshUndoUI();
    renderHistory();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(durumAl(""));
    var st = undoStack.pop();
    durumYukle(st);
    render();
    refreshUndoUI();
    renderHistory();
    saveDraftSoon();          // diskteki taslak ekrandakiyle aynı kalsın
    KApp.toast(st.etiket ? "Geri alındı: " + st.etiket : "Geri alındı");
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(durumAl(""));
    var yst = redoStack.pop();
    durumYukle(yst);
    // rapordaki Geri al'la geri alınan senkron düzeltmesi yinelendi: rapor satırı ve Geri al'ı yeniden geçerli
    if (senkronYineleGirdisi && senkronYineleGirdisi.st === yst) {
      var yr = senkronYineleGirdisi;
      senkronYineleGirdisi = null;
      var yy = el("cap-senkron-rapor-metin"), yk = el("cap-senkron-rapor");
      if (yy) yy.textContent = yr.metin;
      if (yk) { yk.title = yr.title; yk.setAttribute("data-ton", yr.ton); yk.hidden = !yr.metin; }
      senkronRaporBelge = senkronBelgeNo;
      senkronGeriGirdisi = undoStack[undoStack.length - 1];
      if (yr.etiket) senkronGeriGirdisi.etiket = yr.etiket;
    }
    render();
    refreshUndoUI();
    renderHistory();
    saveDraftSoon();
  }

  function refreshUndoUI() {
    var u = el("cap-undo"), r = el("cap-redo");
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
    senkronGeriDurumu();
  }

  // Taslağı diske yaz — panel kapanırsa iş kaybolmaz
  function writeDraft() {
    if (ornekBelge) return;   // rehberin örnek transkripti: kayıtlı (kurtarılmamış) taslağa dokunma
    var ctx = KApp.ctx();
    // Ekrandaki Shorts transkripti (hangi sekans acik olursa olsun) ana videonun taslagini
    // ezmesin: duzenlemeler Shorts kaydina yazilir
    if (shortsYuklenen) { shortsKaydiGuncelle(); return; }
    if (!segments.length) { K.clearDraft(); return; } // bosaltilan ekran = bosaltilan taslak
    K.saveDraft({
      segments: segments,
      mode: segmentsMode,
      ceviriDili: ceviriDili,
      dil: algilananDil,
      sequence: ctx.sequence || "",
      // 3.4 adım 8: belgenin ait olduğu sekans (kesimden sonra uyarlama ve yanlış sekansa uygulama denetimi)
      sekansId: belgeSekansId,
      kesimAdi: belgeKesimAdi,
      scope: scope,
      ts: Date.now()
    });
  }
  function cancelDraft() { if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; } }
  // uzun iş bitti (transkript, içe alma, çeviri): beklemeden yaz
  function saveDraftNow() { cancelDraft(); writeDraft(); }
  // tuş vuruşu: debounce
  function saveDraftSoon() {
    cancelDraft();
    draftTimer = setTimeout(function () { draftTimer = null; writeDraft(); }, 1200);
  }

  // Kurtarma teklifi artık geçersiz: ekranda taze iş var ya da taslak silindi
  function hideRestore() { var b = el("cap-restore"); if (b) b.hidden = true; }

  function restoreDraft(d) {
    // Ekranda iş varsa üzerine yazmadan önce anlık görüntü al — Ctrl+Z geri getirsin
    // (anlık görüntü Shorts bayragini da tasir: sifirlama ONDAN sonra)
    if (segments.length) snapshot("taslak kurtarma");
    else { undoStack.length = 0; redoStack.length = 0; }
    shortsYuklenen = "";
    ornekBelge = false;
    segments = JSON.parse(JSON.stringify(d.segments));   // taslak nesnesini takma adla mutasyona uğratma
    segmentsMode = d.mode || "plain";
    clearRevert();                                       // eski dokümanın metinleri bu satırlara ait değil
    ceviriDili = d.ceviriDili || "";                     // taslak çevrilmişse hedef dil (s.orig satırlarda)
    algilananDil = kayitDili(d.dil, segments);           // taslağın dili (ekrandaki belgeninki değil)
    // taslağın sekansı (3.4 öncesi taslakta yok: uyarlama önerilmez); bu oturumun önceki kesimleri ona uygulanmaz
    belgeBagla(typeof d.sekansId === "string" ? d.sekansId : "", kesimSayac, typeof d.kesimAdi === "string" ? d.kesimAdi : null);
    el("cap-result").hidden = false;
    render();                                            // önce render, sonra etiket (render eziyor)
    el("cap-result-info").textContent = segments.length + " satır · kurtarıldı";
    refreshUndoUI();
  }

  /*
   * Podcast Modu: konuşmacı renkleri açıksa her cue'ya konuşmacı (mikrofon analizinden) ve
   * renkleri eklenir; kapalıyken seçenekler aynen döner (stil motoru çıktısı değişmez).
   * Segmentlere konuşmacı yazılmaz: bölme, birleştirme ve geri alma onu kaybederdi.
   */
  function konusmaciRenkleri(o) {
    try { return window.KMulticam && KMulticam.captionOptions ? KMulticam.captionOptions(o) : o; } catch (e) { return o; }
  }

  // panelle birlikte gelen WAV export presetleri (once 16 kHz, olmazsa 48 kHz)
  function bundledEpr() {
    try {
      // SystemPath global DEĞİL — CSInterface üzerinden erişilir
      var root = K.cs.getSystemPath(CSInterface.SystemPath.EXTENSION);
      if (root) {
        // Windows'ta Adobe exporter karisik ayraci reddediyor (Error code 10) — hepsi ters bolu
        // olmali. macOS'ta ters bolu YOLU BOZAR: orada egik cizgi kalmali.
        var ay = K.MAC ? "/" : "\\";
        if (!K.MAC) root = root.replace(/\//g, "\\");
        return [root + ay + "jsx" + ay + "presets" + ay + "wav16k.epr",
                root + ay + "jsx" + ay + "presets" + ay + "wav48k.epr"];
      }
    } catch (e) { K.log("[altyazı] gömülü preset yolu alınamadı: " + e); }
    return [];
  }

  // Baska bir sekme (or. Konusmadan kes) motoru kullanirken ilerleme oraya akar
  var durumYonlendir = null;
  var ekIpucu = "";

  function status(msg, cls) {
    if (durumYonlendir) { durumYonlendir(msg, cls); return; }
    var e = el("cap-status");
    e.className = "inline-status" + (cls ? " " + cls : "");
    e.textContent = msg || "";
    if (cls === "bad" && msg) K.log("[altyazı] " + msg);
  }

  /* ---------------- Kurulum durumu ---------------- */

  function engineReady() {
    var s = K.settings();
    return localEngineReady() || (s.provider !== "local" && !!s.apiKey);
  }

  function localEngineReady() {
    return !!KEngine.activeModel() && !!K.whisperLocal();
  }

  function cloudEngineReady() {
    var s = K.settings();
    return s.provider !== "local" && !!s.apiKey;
  }

  function refreshSetup() {
    el("cap-setup").hidden = engineReady();

    /*
     * ffmpeg olmadan bulut motoru da calismaz. Kullanici Groq anahtarini yapistirip
     * "hazirim" saniyordu, sonra ilk denemede duvara carpiyordu. Anahtar alanina
     * dokunmadan once eksigi soyluyoruz; kurulum artik otomatik ama beklenmedik
     * bir indirme kullaniciyi sasirtmasin.
     */
    var ipucu = el("cap-ffmpeg-ipucu");
    if (ipucu) {
      K.findFfmpeg().then(function (ff) {
        ipucu.hidden = !!ff;
      }).catch(function () {});
    }
    // macOS'ta motor Homebrew'dan gelir (whisper.cpp resmi mac ikilisi yayınlamıyor):
    // kullanıcı "indir & kur" deyip anlamsız bir hata almasın, ne olacağını baştan bilsin
    if (K.MAC) {
      var t = el("cap-setup-text");
      var b = el("cap-local-install");
      var brewVar = !!K.brewYolu();
      if (t) {
        t.innerHTML = brewVar
          ? "<strong>Altyazı için bir motor gerek.</strong> Mac'te motoru Homebrew kurar " +
            "(<code>brew install whisper-cpp</code>) — hesap, anahtar, internet aboneliği yok. " +
            "Apple Silicon'da Metal ile hızlanır."
          : "<strong>Altyazı için bir motor gerek.</strong> Mac'te yerel motor <b>Homebrew</b> " +
            "ile kurulur, ama Homebrew bulunamadı. brew.sh'taki tek satırlık komutu Terminal'de " +
            "çalıştırıp paneli yeniden aç — ya da aşağıdan ücretsiz Groq anahtarıyla buluttan başla.";
      }
      if (b) {
        b.textContent = brewVar ? "Yerel motoru kur (Homebrew)" : "Homebrew gerekli";
        b.disabled = !brewVar;
      }
    }
    refreshButton();
    motorSecenekDurumu();
    // kurulum/anahtar durumu degisti: rehber adimlari yalniz Node gercekleriyle tazelenir
    if (window.KOnboarding && KOnboarding.yenile) { try { KOnboarding.yenile(); } catch (eO) {} }
  }

  function refreshButton() {
    var ctx = KApp.ctx();
    var needSel = scope === "clip";
    var ready = engineReady() && (needSel ? !!ctx.sel : !!ctx.hasSeq);
    el("cap-go").disabled = busy || !ready;
    // coklu secimde CTA etiketi klip sayisini gostersin
    // After Effects (deneysel): kapsam seçili katmanın kaynak dosyası (js/ae-panel.js)
    var aeMod = !!(window.SufloAePanel && SufloAePanel.aktif());
    if (scope === "clip") {
      el("cap-go-scope").textContent = (ctx.selCount > 1)
        ? (aeMod ? "Seçili katmanlar (" + ctx.selCount + ")" : "Seçili klipler (" + ctx.selCount + ")")
        : (aeMod ? "Seçili katman" : "Seçili klip");
    }
    // is surerken ilerleme yazisini talimatlarla ezme
    if (busy || !ctx.connected) return;
    if (!engineReady()) {
      status("Suflo Altyazı Motoru hazır değil — yerel çekirdeği kur veya Ayarlar'dan bulut yedeği ekle.");
    } else if (needSel && !ctx.sel) status(aeMod ? (ctx.selUyari || "Kompozisyonda konuşma içeren bir katman seç.") : "Timeline'da konuşma içeren bir klip seç.");
    else if (!needSel && !ctx.hasSeq) status("Önce bir sequence aç.");
    else {
      // hata mesajini koru, yalnizca talimat metinlerini temizle
      if (el("cap-status").className.indexOf("bad") === -1) status("");
    }
  }

  /* ---------------- Sağlayıcı ---------------- */

  function providerConfig() {
    var s = K.settings();
    if (s.provider === "openai") {
      return { url: "https://api.openai.com/v1/audio/transcriptions", model: "whisper-1", key: s.apiKey };
    }
    if (s.provider === "custom") {
      return { url: s.endpoint, model: "whisper-1", key: s.apiKey };
    }
    return {
      url: "https://api.groq.com/openai/v1/audio/transcriptions",
      model: "whisper-large-v3-turbo",
      key: s.apiKey
    };
  }

  /* ---------------- İptal ve canlı (geçici) satırlar ---------------- */

  /*
   * Altyazı oluştur'un süren işi. Yalnız go() kurar: Konuşmadan kes'in transcribeWords'ü
   * (aynı motor yolu) akış göstermez ve iptal düğmesi taşımaz (ikisi de null kalır).
   *   aktifIptal  K.iptalJetonu(): ffmpeg, whisper-cli (yeniden çözme turları dahil), ffmpeg
   *               kurulumu ve bulut yüklemesi aynı jetonla kesilir; adımlar arasında denetlenir
   *   canliIs     { satirlar, parca, ofset, carpan, onEk }: motor çalışırken stdout'tan akan
   *               geçici satırlar. segments'e, taslağa, transkript önbelleğine ve geri al
   *               yığınına ASLA girmez; nihai JSON gelince (ya da iş bitince) silinir.
   */
  var aktifIptal = null;
  var canliIs = null;
  var CANLI_GOSTER = 200;        // DOM'da en çok bu kadar geçici satır (sayaç hepsini sayar)
  var IPTAL_IPUCU = "İşi durdurur: geçici ses ve çıktı dosyaları silinir (kurulu motor ve model kalır), ekrandaki altyazı olduğu gibi kalır.";
  var IPTAL_KILITLI = "Premiere sesi dışa aktarıyor; bu adım yarıda kesilemez. Bitince İptal açılır.";

  function iptalHatasiYap() {
    if (K.iptalHatasi) return K.iptalHatasi("İptal edildi.");
    var e = new Error("İptal edildi.");
    e.iptal = true;
    return e;
  }
  // adımlar arasında: kullanıcı İptal'e bastıysa işi burada bitir
  function iptalDenetle() {
    if (aktifIptal && aktifIptal.iptalEdildi) throw iptalHatasiYap();
  }

  // setBusy(true) anı: "İptal" "Altyazı oluştur"un yerinde belirir; çift tıklamanın ikinci tıkı işi iptal etmesin
  var iptalAcilis = 0;
  // setBusy(false) anı: "Altyazı oluştur" "İptal"in yerinde yeniden belirir; İptal'e çift tıkın ikinci tıkı yeni iş başlatmasın
  var baslatAcilis = 0;

  function iptalEt(ev) {
    if (!busy || !aktifIptal || aktifIptal.iptalEdildi) return;
    if (K.iptalTikiGecerli && !K.iptalTikiGecerli(ev, iptalAcilis)) return;
    var b = el("cap-cancel");
    if (b) b.disabled = true;
    K.log("[altyazı] kullanici iptal etti");
    status("İptal ediliyor…", "warn");
    aktifIptal.iptal();
  }

  // Ses dışa aktarımı (KS_exportAudio) senkron ExtendScript: o sırada İptal kapalı, ipucu nedenini söyler
  function iptalKilidi(kilitli) {
    var b = el("cap-cancel");
    if (!b) return;
    b.disabled = !!kilitli || !!(aktifIptal && aktifIptal.iptalEdildi);
    b.title = kilitli ? IPTAL_KILITLI : IPTAL_IPUCU;
  }

  function canliZaman(sn) {
    var t = tc(sn, false);
    return sn >= 3600 ? t.slice(0, 8) : t.slice(3, 8);
  }

  function canliBaslat() {
    canliIs = { satirlar: [], parca: 0, ofset: 0, carpan: 1, onEk: "" };
    var liste = el("cap-canli-liste");
    if (liste) liste.innerHTML = "";
    var kutu = el("cap-canli");
    if (kutu) kutu.hidden = true;            // ilk satır gelince açılır
  }

  function canliSatirDom(r) {
    var d = document.createElement("div");
    d.className = "canli-satir";
    var t = document.createElement("span");
    t.className = "canli-zaman mono";
    t.textContent = canliZaman(r.start);
    var m = document.createElement("span");
    m.className = "canli-metin";
    m.textContent = r.text;                  // kullanıcı içeriği: yalnız textContent
    d.appendChild(t);
    d.appendChild(m);
    return d;
  }

  // Yeni geçici satırları ekle (yalnız canliIs; belgeye dokunmaz)
  function canliEkle(yeni) {
    if (!canliIs || !yeni || !yeni.length) return;
    var liste = el("cap-canli-liste");
    for (var i = 0; i < yeni.length; i++) {
      var r = { start: yeni[i].start, end: yeni[i].end, text: yeni[i].text, parca: canliIs.parca };
      canliIs.satirlar.push(r);
      if (liste) liste.appendChild(canliSatirDom(r));
    }
    if (!liste) return;
    while (liste.childNodes.length > CANLI_GOSTER) liste.removeChild(liste.firstChild);
    liste.scrollTop = liste.scrollHeight;
    var kutu = el("cap-canli");
    if (kutu) kutu.hidden = false;
  }

  // Takılma kurtarması: bu parçanın takılma noktasından sonraki geçici satırları (tekrarlanan satır)
  // sil; kalan sesin yeniden çözümü kendi satırlarını kendi ofsetiyle ekler
  function canliKirp(sinirSn) {
    if (!canliIs) return;
    var parca = canliIs.parca;
    canliIs.satirlar = canliIs.satirlar.filter(function (r) { return r.parca !== parca || r.start < sinirSn - 0.001; });
    var liste = el("cap-canli-liste");
    if (!liste) return;
    liste.innerHTML = "";
    canliIs.satirlar.slice(-CANLI_GOSTER).forEach(function (r) { liste.appendChild(canliSatirDom(r)); });
    liste.scrollTop = liste.scrollHeight;
    var kutu = el("cap-canli");
    if (kutu) kutu.hidden = !canliIs.satirlar.length;
  }

  /*
   * Geçici dosyayı sil. Windows'ta iptal edilen whisper-cli / ffmpeg (taskkill eşzamansız) sesi birkaç
   * yüz ms daha kilitli tutabilir: silinemezse kısa aralıklarla üç kez daha denenir.
   */
  function geciciSil(f, deneme) {
    try { K.fs.unlinkSync(f); return; } catch (e) {}
    try { if (!K.fs.existsSync(f)) return; } catch (e2) { return; }
    deneme = deneme || 0;
    if (deneme < 3) setTimeout(function () { geciciSil(f, deneme + 1); }, 1000 * (deneme + 1));
    else K.log("[altyazı] gecici dosya silinemedi: " + String(f).replace(/^.*[\\\/]/, ""));
  }

  // İş bitti (başarılı, hata ya da iptal): geçici satırlar gider; başarıda yerini nihai satırlar alır
  function canliBitir() {
    canliIs = null;
    var liste = el("cap-canli-liste");
    if (liste) liste.innerHTML = "";
    var kutu = el("cap-canli");
    if (kutu) kutu.hidden = true;
  }

  /* ---------------- Ses hazırlama ---------------- */

  // Kaynak dosyadan (klip) ya da hazır WAV'dan (sequence exportu) motorun istediği formata çevir
  // opts.iptal: K.iptalJetonu() — ffmpeg süreç ağacı öldürülür, yarım çıktı silinir
  async function convertAudio(srcPath, opts) {
    var iptal = opts.iptal || null;
    var ff = await K.findFfmpeg();
    if (!ff) {
      /*
       * Kullaniciyi Ayarlar'a yollayip yalniz birakmak yerine burada kuruyoruz:
       * "ffmpeg bulunamadi - Ayarlar'dan kur" mesaji, cogu kisinin vazgectigi yerdi.
       */
      status("ffmpeg kuruluyor… (bir kerelik, ses dönüştürme için gerekli)");
      try {
        await KEngine.installFfmpeg(function (m) { status(m); }, iptal);
        ff = await K.findFfmpeg(true);
      } catch (eF) {
        if (eF && eF.iptal) throw eF;
        throw new Error("ffmpeg kurulamadı: " + (eF && eF.message ? eF.message : eF) +
          " — Ayarlar > ffmpeg bölümünden elle bir yol gösterebilirsin.");
      }
      if (!ff) throw new Error("ffmpeg kurulamadı — Ayarlar > ffmpeg bölümünden elle yol göster.");
    }
    var wav = opts.wav;
    var out = K.path.join(K.tmpDir(), "cap_" + Date.now() + (wav ? ".wav" : ".mp3"));
    var args = ["-y"];
    if (opts.ss !== undefined) args = args.concat(["-ss", String(opts.ss), "-t", String(opts.t)]);
    args = args.concat(["-i", srcPath, "-vn", "-ac", "1", "-ar", "16000"]);
    if (wav) {
      args = args.concat(["-c:a", "pcm_s16le"]);
    } else {
      // 24 MB API sınırına sığması için uzun seslerde bitrate düşür
      var br = (opts.durHint && opts.durHint > 2700) ? "32k" : "64k";
      // volumedetect: bulut rotasında sessiz ses denetiminin tepesi aynı geçişte ölçülür (ek okuma yok).
      // ffmpeg kullanıcı -af zincirini -ac/-ar dönüşümünden ÖNCE çalıştırır: ölçüm yüklenen sesle
      // (mono, 16 kHz) aynı olsun diye zincir önce o biçime iner. Ters fazlı stereo (ters bağlanmış
      // yaka mikrofonu) mono'da birbirini siler: yüklenen dosya gibi ölçüm de "sessiz" der.
      args = args.concat(["-af", SESSIZ_OLCUM_ZINCIRI, "-b:a", br]);
    }
    args.push(out);
    var r = await K.run(ff, args, { timeout: 900000, iptal: iptal });
    if (r.iptal) {
      geciciSil(out);                                // yarım WAV/MP3 kalmasın
      throw iptalHatasiYap();
    }
    if (r.code !== 0 || !K.fs.existsSync(out)) {
      throw new Error("Ses hazırlanamadı: " + (r.stderr || "").split("\n").slice(-3).join(" ").slice(0, 180));
    }
    if (!wav && SSES) {
      var tepeMp3 = SSES.volumedetectTepe(r.stderr);
      if (Object.keys(mp3Tepeleri).length > 32) mp3Tepeleri = {};
      if (isFinite(tepeMp3)) mp3Tepeleri[out] = tepeMp3;
    }
    if (!wav) {
      var mb = K.fs.statSync(out).size / 1048576;
      if (mb > 24) {
        try { K.fs.unlinkSync(out); } catch (e) {}
        throw new Error("Ses çok uzun (" + mb.toFixed(0) + " MB). Yerel motoru kullan ya da parça parça al.");
      }
    }
    return out;
  }

  /* ---------------- Sessiz ses denetimi ---------------- */

  /*
   * Motor (yerel ya da bulut yüklemesi) çalışmadan ÖNCE hazırlanan sesin tepesi:
   * WAV dosyadan 1 MB parçalarla okunur, MP3'te convertAudio'nun ffmpeg volumedetect ölçümü
   * kullanılır. Tepe 0,001'in (~ -60 dBFS) altındaysa satır içi uyarı: "Yine de devam et" /
   * "Vazgeç". Kapsam: Altyazı oluştur (tek klip, toplu klip, In/Out, sekans; Viral anlar bu
   * transkripti kullanır) ve Konuşmadan kes (transcribeWords). Ölçülemeyen ses engellemez.
   */
  var mp3Tepeleri = {};          // convertAudio MP3 çıktısı -> volumedetect tepesi
  var SESSIZ_OLCUM_ZINCIRI = "aformat=sample_rates=16000:channel_layouts=mono,volumedetect";
  var SESSIZ_SEKANS = "Ses neredeyse tamamen sessiz: ses kanalları kapalı ya da sessize alınmış olabilir (Altyazı › Ses katmanları).";
  var SESSIZ_KLIP = "Ses neredeyse tamamen sessiz: seçili klibin bu aralığında duyulur ses yok. Ses ayrı bir klipteyse (harici mikrofon) o klibi seç.";
  // Toplu klip: hangi klip olduğu ve kararın sonraki sessiz kliplere de uygulandığı söylenir
  function sessizTopluMetni(sira, toplam, ad) {
    return "Ses neredeyse tamamen sessiz: klip " + sira + "/" + toplam + " (" + ad + ") içinde duyulur ses yok. " +
      "Bu karar sonraki sessiz kliplere de uygulanır: Vazgeç onları atlar, sesli klipler yine yazıya dökülür.";
  }

  // Kullanıcı vazgeçti: hata değil, uyarı olarak gösterilir
  function vazgecHatasi() {
    var e = new Error("Vazgeçildi: ses neredeyse tamamen sessiz.");
    e.vazgecildi = true;
    return e;
  }

  // Kutunun sekmesi: { ad: "captions" (tab-captions), acik }; sekme bulunamazsa null
  function sessizSekmesi(kutu) {
    for (var d = kutu; d; d = d.parentNode) {
      if (d.classList && d.classList.contains("tabpane")) return { ad: String(d.id || "").replace(/^tab-/, ""), acik: d.classList.contains("active") };
    }
    return null;
  }

  // Satır içi uyarı kutusu (modal değil): "<kutu>-devam" -> true, "<kutu>-vazgec" -> false.
  // İş cevabı beklerken ilerleme çubuğu durur ("<önek>-progress" gizlenir, cevaptan sonra geri gelir).
  // Kutunun sekmesi açık değilse (kullanıcı uzun dışa aktarımda başka sekmeye geçti) uzun bir uyarı
  // bildirimi çıkar; "Uyarıyı göster" o sekmeye götürür.
  function sessizOnay(kutuId, metin) {
    return new Promise(function (resolve) {
      var kutu = el(kutuId), devam = el(kutuId + "-devam"), vazgec = el(kutuId + "-vazgec"), yazi = el(kutuId + "-metin");
      if (!kutu || !devam || !vazgec) { resolve(true); return; }     // arayüz yoksa engelleme
      if (yazi) yazi.textContent = metin;
      kutu.hidden = false;
      var ilerleme = el(kutuId.replace(/-sessiz$/, "-progress"));
      var ilerlemeAcik = !!(ilerleme && !ilerleme.hidden);
      if (ilerlemeAcik) ilerleme.hidden = true;
      var iptalBirak = null;
      function bitir(cevap) {
        if (iptalBirak) { iptalBirak(); iptalBirak = null; }
        kutu.hidden = true;
        devam.onclick = null;
        vazgec.onclick = null;
        if (ilerlemeAcik) ilerleme.hidden = false;
        resolve(cevap);
      }
      // soru açıkken İptal: soru kapanır, iş "İptal edildi" ile biter (çağıran jetonu denetler)
      if (aktifIptal && typeof aktifIptal.dinle === "function") iptalBirak = aktifIptal.dinle(function () { bitir(false); });
      devam.onclick = function () { bitir(true); };
      vazgec.onclick = function () { bitir(false); };
      function odakla() {
        try { kutu.scrollIntoView({ block: "nearest" }); } catch (eK) {}
        // klavyede Enter güvenli seçeneği seçsin: boşa transkripsiyon / kota harcamamak
        try { vazgec.focus(); } catch (eF) {}
      }
      var sekme = sessizSekmesi(kutu);
      if (sekme && !sekme.acik && typeof KApp !== "undefined" && KApp && typeof KApp.toast === "function") {
        try {
          KApp.toast(metin, "warn", 20000, { metin: "Uyarıyı göster", fn: function () {
            if (kutu.hidden) return;                     // çoktan cevaplandı
            if (sekme.ad && typeof KApp.goster === "function") KApp.goster(sekme.ad);
            odakla();
          } });
        } catch (eT) {}
      }
      odakla();
    });
  }

  /*
   * Döner: true = motoru çalıştır, false = kullanıcı vazgeçti.
   *   secenek.kutu   uyarı kutusu ("cap-sessiz" | "tc-sessiz")
   *   secenek.klip   true: kapsam seçili klip (ipucu klibi anlatır), false: sekans / In-Out
   *   secenek.karar  toplu iş: bir kez sorulur, sonraki sessiz klipler aynı kararı alır
   *   secenek.etiket günlük için klip adı
   *   secenek.toplu  { sira, toplam }: toplu işte soru klibin adını ve sırasını söyler, durum satırı
   *                  ("Klip i/N (ad): …") silinmez
   */
  async function sessizDenetim(sesYolu, secenek) {
    secenek = secenek || {};
    if (!SSES || !sesYolu || !K.nodeOK) return true;
    var tepe = NaN;
    try {
      if (Object.prototype.hasOwnProperty.call(mp3Tepeleri, sesYolu)) {
        tepe = mp3Tepeleri[sesYolu];
        delete mp3Tepeleri[sesYolu];
      } else if (/\.wav$/i.test(sesYolu)) {
        var olcum = await SSES.dosyaTepesiAsync(K.fs, sesYolu, { esik: SSES.ESIK });
        if (olcum) tepe = olcum.tepe;
      }
    } catch (e) {
      K.log("[sessiz ses] tepe olculemedi: " + (e && e.message ? e.message : e));
      return true;
    }
    var ad = secenek.etiket ? " [" + secenek.etiket + "]" : "";
    var d = await SSES.denetle({
      tepe: tepe, karar: secenek.karar,
      onay: function (b) {
        K.log("[sessiz ses]" + ad + " tepe " + b.tepe.toFixed(5) + " (" + (isFinite(b.dbfs) ? b.dbfs.toFixed(1) : "-inf") +
          " dBFS) < " + b.esik + " - kullaniciya soruluyor");
        var toplu = secenek.toplu;
        if (!toplu) status("");
        return sessizOnay(secenek.kutu || "cap-sessiz", toplu
          ? sessizTopluMetni(toplu.sira, toplu.toplam, secenek.etiket || "?")
          : (secenek.klip ? SESSIZ_KLIP : SESSIZ_SEKANS));
      }
    });
    if (d.sessiz && d.soruldu) K.log("[sessiz ses]" + ad + " kullanici karari: " + (d.devam ? "devam" : "vazgec"));
    else if (d.sessiz) K.log("[sessiz ses]" + ad + " toplu isin onceki karari: " + (d.devam ? "devam" : "vazgec"));
    return d.devam;
  }

  /* ---------------- Motorlar ---------------- */

  /* ---------------- Yerel motor seçenekleri (3.2 adım 5, js/whisper-args.js) ---------------- */

  // Motor derlemesi (DTW otomatik kapatma kaydı model + derleme başına): cuda | cpu | metal
  function yerelDerleme() {
    try { return KEngine.installedBuild() || "cpu"; } catch (e) { return "cpu"; }
  }

  // Bu model + derlemede DTW daha önce otomatik kapatıldı mı ({ "turbo@cuda": { neden, ts } })
  function dtwOtomatikKapali(anahtar) {
    try {
      var k = K.settings().dtwKapali;
      return !!(anahtar && k && typeof k === "object" && Object.prototype.hasOwnProperty.call(k, anahtar));
    } catch (e) { return false; }
  }

  function dtwOtomatikKapat(anahtar, neden) {
    if (!anahtar) return;
    try {
      var st = K.settings();
      var k = st.dtwKapali && typeof st.dtwKapali === "object" ? st.dtwKapali : {};
      k[anahtar] = { neden: String(neden || ""), ts: Date.now() };
      st.dtwKapali = k;
      K.saveSettings();
    } catch (e) {}
    try { motorSecenekDurumu(); } catch (eU) {}
  }

  /*
   * DTW koşusunun sonucu (WW.segmentleriCoz bilgi.dtw): t_dtw ≥ 0 gelmediyse bu model + derleme
   * için DTW kapatılır ve günlüğe yazılır (kelime zamanları zaten belirteç zamanından kuruldu).
   * Belirteç yoksa (boş / sessiz transkript) karar verilmez.
   */
  function dtwSonucunuIsle(bilgi, anahtar) {
    if (!WAR || !bilgi) return "yok";
    var d = bilgi.dtw || { toplam: 0, olculen: 0 };
    var sonuc = WAR.dtwSonucu(d);
    if (sonuc === "calisti") {
      K.log("yerel motor: DTW kelime zamanı " + d.olculen + "/" + d.toplam + " belirteçte ölçüldü (" + anahtar + ")");
    } else if (sonuc === "kapali" || (sonuc === "yok" && bilgi.belirtecli)) {
      dtwOtomatikKapat(anahtar, sonuc === "kapali" ? "t_dtw" : "alan-yok");
      if (sonuc === "kapali") K.log("yerel motor: DTW istendi ama tüm t_dtw -1 (motor DTW'yi kapattı: flash attention ya da desteklenmeyen model) - " + anahtar + " için otomatik kapatıldı");
      else K.log("yerel motor: DTW istendi ama JSON'da t_dtw yok (eski derleme) - " + anahtar + " için otomatik kapatıldı");
    }
    return sonuc;
  }

  var CEVIRI_YEREL_UYARISI = "Çevrimdışı İngilizce çeviri yerel motorla çalışır: Ayarlar'dan yerel çekirdeği kur ya da çeviriyi kapat.";
  var CEVIRI_TURBO_UYARISI = "Turbo çeviri için eğitilmedi: çevrimdışı İngilizce çeviri Small ve Large modelinde çalışır.";
  var CEVIRI_MODEL_UYARISI = "Çevrimdışı İngilizce çeviri Small ve Large modelinde çalışır (Tiny ve Base'in çevirisi zayıf).";

  /*
   * Ekrandaki belge çevrimdışı İngilizce çeviriyle (-tr) mi yazıldı? İşaret satırlarda (cikisDili:
   * "en") durur: geri al, taslak ve Shorts kaydı satırlarla birlikte saklar; yeni transkript, SRT
   * içe aktarma ve örnek transkript onu taşımaz. LLM çevirisi (ceviriDili + s.orig) her zaman önce gelir.
   */
  function cevrimdisiEn() {
    for (var i = 0; i < segments.length; i++) if (segments[i] && segments[i].cikisDili === "en") return true;
    return false;
  }

  // Altyazı › Dil satırındaki "İngilizceye çevir (çevrimdışı)" işaretli ve geçerli mi
  function cevrimdisiCeviriSecili() {
    var c = el("cap-cevir-en"), sar = el("cap-cevir-en-sar");
    if (!c || !c.checked || (sar && sar.hidden)) return false;
    var dil = el("cap-lang") ? el("cap-lang").value : "";
    return dil !== "en" && localEngineReady();
  }

  // Çeviriyi engelleyen durum ("" = yok): yerel motor yok ya da model Small / Large değil
  function cevrimdisiCeviriEngeli() {
    if (!localEngineReady()) return CEVIRI_YEREL_UYARISI;
    var m = null;
    try { m = KEngine.activeModel(); } catch (e) { m = null; }
    if (!m || !WAR || !WAR.cevirebilir(m.id)) return m && m.id === "turbo" ? CEVIRI_TURBO_UYARISI : CEVIRI_MODEL_UYARISI;
    return "";
  }

  // Yerel koşunun durum satırı: Ayarlar › Çözme "Hızlı" iken "yüksek doğruluk" denmez
  function yerelDurumMetni() {
    var hizli = false;
    try { hizli = !!WAR && WAR.cozmeModu(K.settings().cozme) === "hizli"; } catch (e) { hizli = false; }
    return hizli ? "Suflo Motoru · yerel · hızlı çözme…" : "Suflo Motoru · yerel yüksek doğruluk…";
  }

  // Kurulu çeviri modeli (önce Large, sonra Small; yoksa null): ipucunun "… geç" düğmesi
  function kuruluCeviriModeli() {
    try {
      var kurulu = KEngine.installedModels().map(function (m) { return m.id; });
      if (kurulu.indexOf("large") !== -1) return KEngine.modelById("large");
      if (kurulu.indexOf("small") !== -1) return KEngine.modelById("small");
    } catch (e) {}
    return null;
  }

  // DTW yalnız kelime zamanının görüntüyü belirlediği yerde: kelime kelime / birikimli / N kelime
  // modları ya da kelime tabanlı stil (Altyazı Efektleri; stil motoru wordBased)
  function dtwUygun() {
    var len = el("cap-maxlen") ? el("cap-maxlen").value : "";
    if (/^(k|w\d)/.test(len)) return true;
    var SE = window.SufloStyleEngine;
    return !secilenMogrt && !!secilenMotorStili && !!(SE && SE.wordBased && SE.wordBased(secilenMotorStili));
  }

  function dtwSecili() {
    var c = el("cap-dtw"), sar = el("cap-dtw-sar");
    return !!(c && c.checked && !(sar && sar.hidden) && dtwUygun() && localEngineReady());
  }

  function aktifDtwAnahtari() {
    if (!WAR) return "";
    var yol = null;
    try { yol = KEngine.activeModelPath(); } catch (e) { yol = null; }
    return yol ? WAR.dtwAnahtari(yol, yerelDerleme()) : "";
  }

  /*
   * Altyazı kartındaki yerel motor seçenekleri: "Hassas kelime zamanlaması" (yerel motor + kelime
   * tabanlı mod / stil) ve Dil satırındaki "İngilizceye çevir (çevrimdışı)" (yerel motor, dil
   * İngilizce değil). Yalnız dosya sistemine bakar (Premiere çağrısı yok).
   */
  function motorSecenekDurumu() {
    var yerel = false;
    try { yerel = localEngineReady(); } catch (e) { yerel = false; }
    var dSar = el("cap-dtw-sar"), dKut = el("cap-dtw"), dNot = el("cap-dtw-not");
    if (dSar) dSar.hidden = !(yerel && dtwUygun());
    if (dNot) dNot.hidden = !(yerel && dSar && !dSar.hidden && dKut && dKut.checked && dtwOtomatikKapali(aktifDtwAnahtari()));

    var cSar = el("cap-cevir-en-sar"), cKut = el("cap-cevir-en"), cNot = el("cap-cevir-en-not");
    var dil = el("cap-lang") ? el("cap-lang").value : "";
    if (cSar) cSar.hidden = !yerel || dil === "en";
    var engel = (yerel && cKut && cKut.checked && dil !== "en") ? cevrimdisiCeviriEngeli() : "";
    if (cNot) {
      cNot.hidden = !engel;
      var metin = el("cap-cevir-en-not-metin");
      if (metin) metin.textContent = engel;
      var gec = el("cap-cevir-en-gec");
      if (gec) {
        var hedef = kuruluCeviriModeli();
        gec.textContent = hedef ? (hedef.id === "large" ? "Large'a geç" : "Small'a geç") : "Ayarlar'da model indir";
        gec.setAttribute("data-model", hedef ? hedef.id : "");
      }
    }
  }

  // İpucunun düğmesi: kurulu Large / Small'a geç; kurulu değilse Ayarlar'ı aç (model listesi orada)
  function ceviriModelineGec() {
    var gec = el("cap-cevir-en-gec");
    var id = gec ? gec.getAttribute("data-model") : "";
    if (!id) { if (typeof KApp !== "undefined" && KApp.goster) KApp.goster("settings"); return; }
    var st = K.settings();
    st.model = id;
    K.saveSettings();
    K.log("[altyazı] cevrimdisi ceviri icin model degisti: " + id);
    refreshSetup();
    ayarDegisti("model");
    KApp.toast("Model: " + (id === "large" ? "Large v3" : "Small") + " · çevrimdışı İngilizce çeviri hazır", "good");
  }

  // dilAyari: rehberin örnek klibi gibi çağrılar #cap-lang'i ve kayıtlı tercihi
  // değiştirmeden kendi dilini geçirir (undefined → panelde seçili dil)
  // motor (isteğe bağlı; Altyazı oluştur verir, diğer araçlar vermez):
  //   cevir  true: -tr, çevrimdışı İngilizce (yalnız Small / Large; Pro kapısı go()'da)
  //   dtw    true: hassas kelime zamanı (kelime zamanlı mod + Altyazı › Hassas kelime zamanlaması)
  //   cevrildi (çıkış): motor -tr ile İngilizce yazdı
  // Çözme modu (Ayarlar › Çözme) her yerel koşuda geçerli.
  async function transcribeLocal(audioPath, wordLevel, dilAyari, motor) {
    motor = motor || {};
    var lw = K.whisperLocal();
    if (!lw) throw new Error("Yerel motor kurulu değil — Ayarlar'dan kur.");
    // çıktı tabanı geçici klasörde: rehberin örnek WAV'ı ayar klasöründe duruyor,
    // whisper'ın JSON'u (ve takılma kurtarmanın parçası) oraya yazılmasın
    var outBase = K.path.join(K.tmpDir(), K.path.basename(audioPath).replace(/\.wav$/i, "") + "_w");
    var lang = (dilAyari !== undefined ? dilAyari : el("cap-lang").value) || "auto";
    var threads = 4;
    try { threads = Math.max(2, Math.min(8, K.os.cpus().length - 2)); } catch (e) {}
    var ayar = {};
    try { ayar = K.settings() || {}; } catch (eA) { ayar = {}; }
    var cozme = WAR ? WAR.cozmeModu(ayar.cozme) : "dogru";
    var dtwAnahtar = WAR ? WAR.dtwAnahtari(lw.model, yerelDerleme()) : "";
    var dtwIste = !!motor.dtw && !dtwOtomatikKapali(dtwAnahtar);
    if (motor.dtw && !dtwIste) K.log("yerel motor: DTW bu model ve derlemede daha önce otomatik kapatıldı (" + dtwAnahtar + ") - belirteç zamanı kullanılıyor");
    var cevir = !!motor.cevir;

    // motor katmanı: VAD (sessizlik atlama) + çözme modu + -ojf (belirteç zamanı, olasılığı, t_dtw) + DTW / -tr
    function argOlustur(ek) {
      var o = {
        model: lw.model, audio: audioPath, lang: lang, outBase: outBase, threads: threads, wordLevel: wordLevel,
        prompt: glossaryPrompt(cevir), cozme: cozme, dtw: dtwIste, cevir: cevir
      };
      for (var k in ek) if (Object.prototype.hasOwnProperty.call(ek, k)) o[k] = ek[k];
      return KEngine.buildArgs(o);
    }
    var built = argOlustur({});
    // kapı ve model denetimi go()'da; yine de Turbo'ya -tr verilmez, çevrilmemiş metin "çeviri" sayılmaz
    if (cevir && !built.cevir) throw new Error(CEVIRI_MODEL_UYARISI);
    K.log("yerel motor: " + (KEngine.installedBuild() === "cuda" ? "GPU" : "CPU") +
      ", VAD " + (built.vad ? "acik" : "kapali") +
      ", model " + String(lw.model).replace(/^.*[\\\/]/, ""));
    K.log("yerel motor: " + built.gunluk);

    /*
     * Canlı akış (yalnız Altyazı oluştur): whisper-cli'nin stdout segment satırları geçici satır
     * olarak akar. Ofset ve hız eşlemesi nihai JSON'unkiyle aynı (go(): WW.zamanEsle(raw, seqOffset,
     * speedFactor)); toplu klipte her klip kendi ofsetini canliIs'e yazar.
     */
    var sesSure = /\.wav$/i.test(audioPath) ? wavDuration(audioPath) : 0;
    var akisTaban = canliIs ? { ofset: canliIs.ofset, carpan: canliIs.carpan, onEk: canliIs.onEk } : null;
    function akis(kaymaSn, sure) {
      if (!akisTaban) return null;
      return { ofset: akisTaban.ofset + kaymaSn * akisTaban.carpan, carpan: akisTaban.carpan, toplamSn: sure, onEk: akisTaban.onEk };
    }

    var bilgi = {};
    var basMs = Date.now();
    var segs;
    try {
      segs = await yerelCalistir(lw.exe, built.args, outBase, "", akis(0, sesSure), bilgi);
    } catch (eDtw) {
      // Eski derleme -dtw / -nfa ya da ön ayarı tanımıyor (whisper-cli kod 0 ile çıkar, JSON yok):
      // bu model + derleme için DTW kapatılır, aynı ses DTW'siz yeniden çözülür
      var bayrak = (built.dtw && eDtw && !eDtw.iptal && WAR) ? (WAR.bilinmeyenBayrak(eDtw.stderr) || WAR.bilinmeyenOnAyar(eDtw.stderr)) : "";
      if (!bayrak) throw eDtw;
      dtwOtomatikKapat(dtwAnahtar, "bayrak:" + bayrak);
      K.log("yerel motor: derleme '" + bayrak + "' tanımadı - DTW " + dtwAnahtar + " için kapatıldı, DTW'siz yeniden çözülüyor");
      dtwIste = false;
      built = argOlustur({});
      bilgi = {};
      basMs = Date.now();
      segs = await yerelCalistir(lw.exe, built.args, outBase, "", akis(0, sesSure), bilgi);
    }
    var dtwKullanildi = !!built.dtw && dtwSonucunuIsle(bilgi, dtwAnahtar) === "calisti";
    // -tr verildi: metin İngilizce (JSON'un params.translate'i yalnız doğrulama için günlüğe)
    motor.cevrildi = !!built.cevir;
    if (built.cevir && bilgi.ceviri !== true) K.log("yerel motor: -tr verildi ama JSON params.translate yok (eski derleme?) - cikti yine Ingilizce sayildi");
    // ek yük ölçümü için: süre ve gerçek zaman çarpanı (DTW / çözme modu kıyası günlükten okunur)
    var gecenSn = (Date.now() - basMs) / 1000;
    var olcum = (sesSure ? sesSure.toFixed(1) + "s audio / " : "") + gecenSn.toFixed(1) + "s" + (sesSure && gecenSn > 0 ? " (" + (sesSure / gecenSn).toFixed(1) + "x realtime)" : "");
    K.log("yerel motor bitti: " + olcum + ", cozme=" + built.cozme + ", dtw=" + (dtwKullanildi ? built.dtw : "off") + (built.cevir ? ", -tr" : ""));

    /*
     * Satır ve kelime modu aynı -ojf çıktısını kullanır: satırlar ölçülmüş kelimeleri
     * taşır. Belirteç yazmayan eski derleme (or. eski Homebrew whisper-cli) kelime
     * zamanı vermezse ve kelime zamanı gerekiyorsa eski "-ml 1 -sow" turuna düşülür.
     */
    var kelimeYedegi = false;
    if (wordLevel && segs.length && !WW.kelimeVar(segs)) {
      K.log("yerel motor belirtec zamani vermedi (eski derleme?) - kelime zamani icin -ml 1 -sow ile yeniden cozuluyor");
      kelimeYedegi = true;
      // -ml 1 (belirteç başına satır): akış kapalı; ilk turun geçici satırları ekranda kalır
      segs = await yerelCalistir(lw.exe, argOlustur({ wordLevel: true, kelimeYedegi: true }).args, outBase, " · kelime zamanı", null);
    }

    /*
     * Takilma kurtarma: whisper bir satira takilip sesin sonuna kadar onu
     * tekrarladiysa (cleanSegments sonra bunlari atar, altyazi orada biter),
     * sesi takilma noktasindan kes ve o parcayi onceki metne bakmadan (-mc 0)
     * yeniden coz. Sozluk ipucu --carry-initial-prompt ile korunur. Kalan parça
     * aynı çözme modu, DTW ve çeviri seçenekleriyle çözülür.
     */
    var ti = CT.sondaTakilma(segs, kelimeYedegi ? 6 : 3);
    if (ti >= 0 && sesSure - segs[ti].start > 5) {
      var kesBas = Math.max(0, segs[ti].start);
      K.log("yerel motor takildi: " + kesBas.toFixed(1) + " sn'den itibaren '" +
        String(segs[ti].text).slice(0, 40) + "' tekrarlaniyor (" + (segs.length - ti) +
        " satir) - kalan ses yeniden cozuluyor");
      var parca = outBase + "_kalan.wav";
      // tekrarlanan geçici satırlar gider; kalan turu kendi ofsetiyle (takılma noktası) akar
      if (akisTaban) canliKirp(akisTaban.ofset + kesBas * akisTaban.carpan);
      var kalanAkis = kelimeYedegi ? null : akis(kesBas, Math.max(0, sesSure - kesBas));
      try {
        iptalDenetle();
        var ff = await K.findFfmpeg();
        var rk = await K.run(ff, ["-y", "-ss", kesBas.toFixed(3), "-i", audioPath, "-c:a", "pcm_s16le", parca],
          { timeout: 900000, iptal: aktifIptal });
        if (rk.iptal) throw iptalHatasiYap();
        if (rk.code !== 0 || !K.fs.existsSync(parca)) throw new Error("ses kesilemedi");
        var ek = argOlustur({ audio: parca, outBase: outBase + "_kalan", kelimeYedegi: kelimeYedegi }).args.concat(["-mc", "0"]);
        var kalan;
        try {
          // eski whisper-cli (or. Homebrew) bu bayragi tanimayabilir: o zaman bayraksiz dene
          kalan = await yerelCalistir(lw.exe, ek.indexOf("--prompt") !== -1 ? ek.concat(["--carry-initial-prompt"]) : ek,
            outBase + "_kalan", " · kalan kısım", kalanAkis);
        } catch (eCarry) {
          if (eCarry && eCarry.iptal) throw eCarry;
          if (akisTaban) canliKirp(akisTaban.ofset + kesBas * akisTaban.carpan);
          kalan = await yerelCalistir(lw.exe, ek, outBase + "_kalan", " · kalan kısım", kalanAkis);
        }
        // parça kesme noktasından başlar: satırlar VE ölçülmüş kelimeleri aynı ofsetle kayar
        kalan = WW.zamanEsle(kalan, kesBas, 1);
        var yeniden = CT.sondaTakilma(kalan, kelimeYedegi ? 6 : 3);
        K.log("takilma kurtarma: " + kalan.length + " satir eklendi" +
          (yeniden >= 0 ? " (kalan kisim da tekrarla bitiyor)" : ""));
        if (kalan.length) segs = segs.slice(0, ti).concat(kalan);
      } catch (eK) {
        if (eK && eK.iptal) throw eK;       // İptal: kurtarma hatası sayılmaz, iş durur
        K.log("takilma kurtarma basarisiz: " + (eK && eK.message ? eK.message : eK));
      } finally {
        geciciSil(parca);
      }
    }
    if (wordLevel) {
      var duz = WW.duzlestir(segs);
      K.log("yerel kelime modu: " + duz.length + " kelime (" + (kelimeYedegi ? "-ml 1 yedegi" : (dtwKullanildi ? "-ojf + DTW" : "-ojf olculmus")) + "), ilk3=" +
        duz.slice(0, 3).map(function (x) { return x.start.toFixed(2); }).join(","));
    }
    return segs;
  }

  /*
   * whisper-cli'yi calistir, JSON ciktisini segmentlere cevir.
   *   akis (isteğe bağlı; yalnız Altyazı oluştur, -ml 1 yedeğinde null): { ofset, carpan, toplamSn, onEk }
   *     stdout'taki segment satırları geçici "canlı" satır olur; durum satırı yumuşatılmış yüzde,
   *     kalan süre ve gerçek zaman çarpanı gösterir ('12 satır · %34 · ~1 dk 20 sn kaldı · 3,1× gerçek zaman').
   *   aktifIptal (go()): süreç ağacı öldürülür, JSON silinir, iptal hatası atılır.
   */
  async function yerelCalistir(exe, args, outBase, etiket, akis, disBilgi) {
    var iptal = aktifIptal;
    var akar = !!(akis && WA && canliIs);
    // DTW açıkken whisper.cpp v1.9.1 yeni segment bildirimini DTW hesabının sonrasına erteler ve o
    // döngü ilk 30 sn'lik pencereden sonra hiç satır yazmaz, ilk pencerede satırları yineler: canlı
    // satırlar kapalı, akıcı yüzde ve kalan süre sürer (nihai satırlar yine JSON'dan)
    var satirli = !args || args.indexOf("-dtw") === -1;
    var ayristir = akar && satirli ? WA.satirAyristirici({ offset: akis.ofset, carpan: akis.carpan }) : null;
    var yumusat = akar ? WA.ilerlemeYumusat({ toplamSn: akis.toplamSn, basMs: Date.now() }) : null;
    var turEtiketi = String(etiket || "").replace(/^\s*·\s*/, "");
    var tik = null;
    function durumYaz() {
      if (iptal && iptal.iptalEdildi) return;
      var t = yumusat.tahmin(Date.now());
      status((akis.onEk || "") + WA.durumMetni({
        satir: canliIs ? canliIs.satirlar.length : 0, pct: t.pct, kalanSn: t.kalanSn, hiz: t.hiz, etiket: turEtiketi
      }));
    }
    if (yumusat) { durumYaz(); tik = setInterval(durumYaz, 500); }
    /*
     * Süre sınırı sesin uzunluğuyla büyür (sesin 6 katı + 30 dk, en az 2 saat). Yavaş CPU'da (Large v3 +
     * En doğru -bs 5, DTW'de -nfa) 2-3 saatlik ses 2 saatte bitmez; sabit 2 saatlik sınır iş sürerken süreci
     * öldürüyor, JSON yalnız sonda yazıldığından bütün çözüm kayboluyordu. İptal her an keser.
     */
    var girdiSn = 0, fi = args ? args.indexOf("-f") : -1;
    if (fi !== -1 && args[fi + 1]) { try { girdiSn = Number(wavDuration(args[fi + 1])) || 0; } catch (eSn) { girdiSn = 0; } }
    var sinirMs = Math.max(7200000, Math.round(girdiSn * 6000) + 1800000);
    /*
     * Windows: whisper-cli argv'yi ANSI kod sayfasında okur; Türkçe sözlük / dolgu ipucu (--prompt) bozulurdu.
     * ASCII dışı argüman varsa argümanlar UTF-8 yanıt dosyasına yazılır, whisper-cli "@dosya" ile çağrılır
     * (WAR.yanitDosyasiGerekli). Dosya ASCII-güvenli -of tabanının yanında; iş bitince silinir.
     */
    var calisArgs = args, yanitYolu = null;
    if (K.WIN && WAR && WAR.yanitDosyasiGerekli && WAR.yanitDosyasiGerekli(args, "win32")) {
      var ofi = args.indexOf("-of"), taban = ofi !== -1 ? String(args[ofi + 1] || "") : "";
      if (taban && !/[^\x00-\x7F]/.test(taban)) {
        try {
          K.fs.writeFileSync(taban + ".args.txt", WAR.yanitDosyasiMetni(args), "utf8");
          yanitYolu = taban + ".args.txt";
          calisArgs = ["@" + yanitYolu];
        } catch (eY) { K.log("whisper yanit dosyasi yazilamadi: " + (eY && eY.message ? eY.message : eY)); }
      }
    }
    var r;
    try {
      r = await K.run(exe, calisArgs, {
        timeout: sinirMs,
        iptal: iptal,
        onStdout: ayristir ? function (s) { canliEkle(ayristir.besle(s)); } : null,
        onStderr: function (s) {
          // bir parçada birden çok bildirim olabilir: sonuncusu geçerli
          var re = /progress\s*=\s*(\d+)%/g, m, son = null;
          while ((m = re.exec(s)) !== null) son = m[1];
          if (son === null) return;
          if (yumusat) { yumusat.kontrol(Number(son), Date.now()); durumYaz(); }
          else status("Transkribe ediliyor… %" + son + " (yerel" + etiket + ")");
        }
      });
    } finally {
      if (tik) clearInterval(tik);
      if (yanitYolu) { try { K.fs.unlinkSync(yanitYolu); } catch (eYs) {} }
    }
    var jsonPath = outBase + ".json";
    if (r.iptal) {
      // yarım çıktı kalmasın (whisper JSON'u yalnız sonda yazar; yine de denetlenir)
      try { if (K.fs.existsSync(jsonPath)) K.fs.unlinkSync(jsonPath); } catch (eJ) {}
      throw iptalHatasiYap();
    }
    if (ayristir) canliEkle(ayristir.bitir());
    if (!K.fs.existsSync(jsonPath)) {
      // çıkış kodu mesajda kalsın: hata rehberi eksik DLL / eski CPU kalıplarını kodla tanır
      var eYok = new Error("Yerel motor çıktı üretmedi (kod=" + r.code + "): " +
        (r.stderr || "").split("\n").slice(-3).join(" ").slice(0, 180));
      // tanınmayan bayrak ("error: unknown argument: -nfa") stderr'in başında: DTW yedeği okur
      eYok.stderr = String(r.stderr || "");
      throw eYok;
    }
    // Buffer olarak okunur: eski derlemenin bölünmüş UTF-8 belirteçleri kelimede birleştirilir.
    // stderr: --vad açıkken whisper'ın VAD eşleme satırları (belirteç zamanlarını özgün sese taşır).
    // vadAcik: VAD'siz koşuda (Silero modeli yok) belirteç zamanları segmentle aynı tabanda;
    // doğrusal hizalama orada kelimeleri erkene çekerdi, olduğu gibi kullanılır.
    var bilgi = {};
    var vadAcik = args.indexOf("--vad") !== -1;
    var segs = WW.segmentleriCoz(K.fs.readFileSync(jsonPath), bilgi, { stderr: r.stderr, vadAcik: vadAcik });
    if (!etiket && bilgi.belirtecli) K.log("yerel motor kelime hizasi: " + bilgi.hiza);
    // -tr koşusu: result.language kaynak dilde kalır ama metin İngilizce
    if (!etiket) { try { algilananDil = bilgi.ceviri ? "en" : dilKodu(bilgi.dil); } catch (eDil) {} }
    if (disBilgi && typeof disBilgi === "object") {
      for (var bk in bilgi) if (Object.prototype.hasOwnProperty.call(bilgi, bk)) disBilgi[bk] = bilgi[bk];
    }
    try { K.fs.unlinkSync(jsonPath); } catch (e2) {}
    // satır: { start, end, text, confidence (belirteç p ortalaması), words: [{ text, start, end, p }] }
    return segs;
  }

  /*
   * "00:00:01,380" · "00:00:04.000 align:start" · "01:23.500" -> saniye.
   * Sona kadar eşleşme aranmaz: WebVTT zaman satırının ardına cue ayarları
   * (align/position/line/size) eklenebiliyor, bunlar zamanı bozmamalı.
   */
  function tcParse(t) {
    var s = String(t).trim();
    var m = s.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + parseFloat("0." + m[4]); // ".5" = 500 ms, 5 ms degil
    // saat alanı olmayan biçim (mm:ss.mmm) — VTT kısa biçimi ve elle düzenlemede yaygın
    var m2 = s.match(/^(\d+):(\d+)[,.](\d+)/);
    if (m2) return (+m2[1]) * 60 + (+m2[2]) + parseFloat("0." + m2[3]);
    // milisaniyesiz biçimler
    var m3 = s.match(/^(\d+):(\d+):(\d+)/);
    if (m3) return (+m3[1]) * 3600 + (+m3[2]) * 60 + (+m3[3]);
    var m4 = s.match(/^(\d+):(\d+)/);
    if (m4) return (+m4[1]) * 60 + (+m4[2]);
    return 0;
  }

  var VARLIKLAR = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

  /*
   * İçe aktarılan altyazıdaki biçimlendirmeyi temizle. Sıra önemli: ÖNCE etiketler
   * silinir, SONRA varlıklar çözülür — tersi olursa yazarın bilerek kaçırdığı
   * "&lt;b&gt;" metni etikete dönüşüp silinir.
   */
  function temizleEtiket(t) {
    var s = String(t || "");
    s = s.replace(/\{\\[^}]*\}/g, "");        // ASS/SSA override blokları: {\an8}, {\pos(..)}
    s = s.replace(/<[^>]+>/g, "");            // VTT/SRT etiketleri: <v Ad>, <i>, <c.sinif>, <b>
    s = s.replace(/&#x([0-9a-fA-F]+);/g, function (_, h) {
      return String.fromCharCode(parseInt(h, 16));
    });
    s = s.replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); });
    s = s.replace(/&([a-zA-Z]+);/g, function (tam, ad) {
      var v = VARLIKLAR[ad.toLowerCase()];
      return v === undefined ? tam : v;
    });
    return s.replace(/\s+/g, " ").trim();
  }

  // Satırları zamana göre sırala (elle düzenleme ve kaydırma sonrası şart)
  function sortSegments() {
    segments.sort(function (a, b) { return a.start - b.start; });
  }

  function apiError(status, body) {
    if (status === 401) return new Error("API anahtarı geçersiz — Ayarlar'dan kontrol et.");
    if (status === 429) return new Error("API kotası doldu — biraz bekleyip tekrar dene ya da yerel motora geç.");
    return new Error("API " + status + ": " + String(body).slice(0, 160));
  }

  async function transcribeCloud(audioPath, durHint, wordLevel, dilAyari) {
    var cfg = providerConfig();
    if (!cfg.url) throw new Error("Endpoint tanımsız — Ayarlar'a bak.");
    var fields = { model: cfg.model, response_format: "verbose_json" };
    var prompt = glossaryPrompt();
    if (prompt) fields.prompt = prompt;
    if (wordLevel) fields["timestamp_granularities[]"] = ["word", "segment"];
    var lang = dilAyari !== undefined ? dilAyari : el("cap-lang").value;
    if (lang) fields.language = lang;
    var buf = K.fs.readFileSync(audioPath);

    var json;
    if (K.nodeOK) {
      // Bulut motoru akış vermez; İptal yalnız yüklemeyi keser (aktifIptal yalnız Altyazı oluştur'da)
      var r = await K.httpUpload(cfg.url, { "Authorization": "Bearer " + cfg.key },
        fields, buf, "audio.mp3", "audio/mpeg", { iptal: aktifIptal });
      if (r.iptal) throw iptalHatasiYap();
      if (r.status === 0) throw new Error("Bağlantı hatası: " + String(r.body).slice(0, 160));
      if (r.status < 200 || r.status >= 300) throw apiError(r.status, r.body);
      try { json = JSON.parse(r.body); }
      catch (e) { throw new Error("API yanıtı okunamadı: " + String(r.body).slice(0, 120)); }
    } else {
      var form = new FormData();
      form.append("file", new Blob([new Uint8Array(buf)], { type: "audio/mpeg" }), "audio.mp3");
      for (var k in fields) {
        if (fields[k] instanceof Array) {
          for (var fi = 0; fi < fields[k].length; fi++) form.append(k, fields[k][fi]);
        } else form.append(k, fields[k]);
      }
      var res = await fetch(cfg.url, {
        method: "POST",
        headers: { "Authorization": "Bearer " + cfg.key },
        body: form
      });
      if (!res.ok) throw apiError(res.status, await res.text());
      json = await res.json();
    }
    try { if (json.language) algilananDil = dilKodu(json.language); } catch (eDil2) {}
    // karaoke: kelime dizisi varsa onu kullan (word alanı "word", segment alanı "text")
    if (wordLevel && json.words && json.words.length) {
      var ws = json.words.map(function (w) {
        return { start: Number(w.start) || 0, end: Number(w.end) || 0, text: String(w.word || "").trim(), confidence: isFinite(Number(w.confidence)) ? Number(w.confidence) : undefined };
      });
      K.log("bulut kelime modu: " + ws.length + " kelime, ilk3=" +
        ws.slice(0, 3).map(function (x) { return x.start.toFixed(2); }).join(","));
      return ws;
    }
    if (wordLevel) {
      K.log("bulut kelime zamanı DÖNMEDİ (words alanı yok) — segment fallback");
    }
    var raw = json.segments || [];
    if (raw.length === 0 && json.text) {
      raw = [{ start: 0, end: durHint || 5, text: json.text }];
    }
    return raw.map(function (s) {
      var confidence = isFinite(Number(s.confidence)) ? Number(s.confidence)
        : (isFinite(Number(s.avg_logprob)) ? Math.exp(Number(s.avg_logprob)) : undefined);
      return { start: Number(s.start), end: Number(s.end), text: String(s.text || "").trim(), confidence: confidence };
    }).filter(function (s) {
      // Bozuk/eksik zamanli bulut segmenti NaN olarak SRT'ye sizmasin
      return isFinite(s.start) && isFinite(s.end) && s.end >= s.start;
    });
  }

  /*
   * Kullanici tek bir "Suflo Altyazi Motoru" gorur. Suflo once yerel ve en
   * mahrem rotayi dener; kullanici Ayarlar'dan yedek acmissa yalniz yerel
   * cekirdek basarisiz oldugunda buluta gecer. Bu sayede kolaylik icin hata
   * toleransindan vazgecilmez.
   */
  /*
   * secenek (isteğe bağlı): { dil, bulutSes }
   *   dil      #cap-lang yerine bu dil (rehberin örnek klibi: "tr")
   *   bulutSes bulut rotası için hazır sıkıştırılmış ses (örnek klibin MP3'ü):
   *            WAV'ı ffmpeg ile dönüştürmeye gerek kalmaz
   * Başarıda secenek.motor = sonucu GERÇEKTEN üreten rotanın kimliği (yerel hata
   * verip bulut yedeği yazdıysa "bulut:…"): önbellek anahtarı bundan kurulur.
   *   cevir    true: çevrimdışı İngilizce (-tr; yalnız yerel, bulut yedeğine geçilmez).
   *            Başarıda secenek.cevrildi = true.
   *   dtw      true: hassas kelime zamanı (yalnız yerel; bulutta yok sayılır)
   */
  async function transcribeSuflo(audioPath, durHint, wordLevel, tempFiles, secenek) {
    secenek = secenek || {};
    var errors = [];
    // Çevrimdışı İngilizce (secenek.cevir) yalnız yerel motorla: bulut yedeği çevirmez, kaynak dilde
    // yazılan altyazı "çeviri" sayılmasın
    if (secenek.cevir && !localEngineReady()) throw new Error(CEVIRI_YEREL_UYARISI);
    if (localEngineReady()) {
      try {
        status(secenek.cevir ? "Suflo Motoru · yerel · İngilizceye çevriliyor…" : yerelDurumMetni());
        var motor = { cevir: !!secenek.cevir, dtw: !!secenek.dtw };
        var yerelSonuc = await transcribeLocal(audioPath, wordLevel, secenek.dil, motor);
        secenek.motor = yerelKimlik();
        secenek.cevrildi = !!motor.cevrildi;
        return yerelSonuc;
      } catch (eLocal) {
        // İptal: bulut yedeğine geçme (ses yüklenmesin, kota harcanmasın)
        if (eLocal && eLocal.iptal) throw eLocal;
        // bulut yedeği akış vermez: yarıda kalan yerel turun geçici satırları ekranda beklemesin
        if (canliIs) canliKirp(-Infinity);
        if (secenek.cevir) throw eLocal;
        errors.push("yerel: " + (eLocal && eLocal.message ? eLocal.message : eLocal));
        K.log("Suflo motoru yerel rota basarisiz: " + errors[errors.length - 1]);
      }
    }
    if (cloudEngineReady()) {
      iptalDenetle();
      var cloudAudio = secenek.bulutSes || audioPath;
      try {
        if (/\.wav$/i.test(cloudAudio)) {
          status("Suflo Motoru · güvenli yedek için ses hazırlanıyor…");
          cloudAudio = await convertAudio(audioPath, { wav: false, durHint: durHint, iptal: aktifIptal });
          if (tempFiles) tempFiles.push(cloudAudio);
        }
        status("Suflo Motoru · güvenli bulut yedeği…");
        var bulutSonuc = await transcribeCloud(cloudAudio, durHint, wordLevel, secenek.dil);
        iptalDenetle();
        secenek.motor = bulutKimlik();
        return bulutSonuc;
      } catch (eCloud) {
        if (eCloud && eCloud.iptal) throw eCloud;
        errors.push("yedek: " + (eCloud && eCloud.message ? eCloud.message : eCloud));
      }
    }
    throw new Error(errors.length
      ? "Suflo Altyazı Motoru tamamlayamadı — " + errors.join(" · ")
      : "Suflo Altyazı Motoru hazır değil — yerel çekirdeği kur veya bulut yedeği ekle.");
  }

  // Ayarlar › Altyazı › Ses etiketlerini koru (varsayılan kapalı): açıkken [Müzik] gibi etiketler
  // erişilebilirlik için altyazıda kalır (caption-text.js cleanSegments etiketKoru)
  var YALNIZ_ETIKET = "Yalnız ses etiketi vardı ([Müzik], alkış…), konuşma yok. Etiketleri altyazıda tutmak için: Ayarlar › Altyazı › Ses etiketlerini koru.";
  // Satırlar yalnız etiket filtresiyle mi boşaldı? (ayar kapalıyken; koru açık kursa satır çıkardı)
  function yalnizEtiketMi(mapped, lenVal) {
    if (sesEtiketKoru() || !mapped || !mapped.length) return false;
    try { return CT.segmentleriKur(mapped, lenVal, { etiketKoru: true }).segments.length > 0; } catch (e) { return false; }
  }

  function sesEtiketKoru() {
    try { return K.settings().sesEtiketKoru === true; } catch (e) { return false; }
  }

  /*
   * Satır kurma seçenekleri (caption-text.js segmentleriKur): ses etiketleri, Satır uzunluğu ›
   * Kelime sınırı (0 = kapalı) ve Ayarlar › Altyazı'daki en kısa / en uzun süre ile kısa parça
   * birleştirme. Süre ve birleştirme yalnız satır modlarında (32/42 karakter, 2 satır × 42) işler.
   * sonSinir: sesin sekanstaki sonu (klip sonu, Out noktası ya da sekans sonu; sn). En kısa süre
   * uzatması bunu aşmaz: son satır sekansın ötesine uzayıp katmanı uzatmasın. 0 / yoksa motor
   * satırlarının en geç bitişi kullanılır.
   */
  function kurSecenekleri(sonSinir) {
    var s = {};
    try { s = K.settings() || {}; } catch (e) { s = {}; }
    return {
      etiketKoru: sesEtiketKoru(),
      maxWords: kelimeSiniri(),
      birlestir: s.kisaBirlestir !== false,
      minSure: s.altyaziMinSure,
      maxSure: s.altyaziMaxSure,
      dolguSil: s.dolguSil === true,
      sonSinir: Number(sonSinir) > 0 ? Number(sonSinir) : undefined,
      dil: kirilimDili(),
      kadraj: kadrajBoyutu()
    };
  }

  // Kelime sınırı yalnız satır modlarında (32 / 42 karakter, 2 satır × 42) anlamlı: diğerlerinde gizli
  function kelimeSiniriDurumu() {
    var alan = el("cap-kelime-siniri-alan");
    if (alan) alan.hidden = !/^(l\d+|c\d+x\d|auto)$/.test(el("cap-maxlen") ? el("cap-maxlen").value : "");
  }

  // Satır uzunluğu › Kelime sınırı: 0 kapalı, yoksa 2..12
  function kelimeSiniri() {
    var e = el("cap-kelime-siniri");
    var n = e ? Math.floor(Number(e.value)) : 0;
    if (!isFinite(n) || n <= 0) return 0;
    return Math.max(2, Math.min(12, n));
  }

  /*
   * Satır uzunluğu menüsü 3.2'de "32 / 42 karakter"i kelime zamanından kuruyor (l32 / l42);
   * eski tercih, şablon ve stil kodlarındaki c32 / c42 aynı menü girdisine eşlenir. Menüde
   * olmayan değer en yakın satır moduna (42 karakter) düşer: select boş kalmasın. "auto"
   * (Otomatik, kadraja göre) menüde olduğundan aynen kabul edilir.
   */
  function uzunlukSecimi(v) {
    v = String(v || "");
    if (v === "c32") v = "l32";
    else if (v === "c42") v = "l42";
    var sel = el("cap-maxlen");
    if (sel && sel.options) {
      for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === v) return v;
      return "l42";
    }
    return v;
  }

  /*
   * Kalite motoru (parti 1): "Otomatik (kadraja göre)" (#cap-maxlen "auto") açık sekansın oranından çözülür
   * (caption-layout.js otomatikUzunluk: yatay 2 × 42, kare / 4:5 2 × 32, dikey 9:16 2 × 24; sekans yoksa 42).
   * Satır kuran, kalite denetimi yapan ve kesimden sonra uyarlayan her yol menü değerini uzunlukDegeri'nden okur.
   */
  function kadrajBoyutu() {
    try {
      var c = window.KApp && window.KApp.ctx ? window.KApp.ctx() : null;
      var w = Number(c && c.width), h = Number(c && c.height);
      return w > 0 && h > 0 ? { w: w, h: h } : null;
    } catch (e) { return null; }
  }
  function uzunlukDegeri() {
    var v = el("cap-maxlen") ? String(el("cap-maxlen").value || "") : "";
    if (v !== "auto") return v;
    var L = window.SufloCaptionLayout;
    return L && L.otomatikUzunluk ? L.otomatikUzunluk(kadrajBoyutu()) : "l42";
  }
  /*
   * Stil kodu (SFL1.) "auto" taşımaz: eski paneller ve site style-share.js'in listesindeki değerleri okur. Çözülmüş
   * değer kodda geçerliyse o, değilse en yakını (2 × 32 / 2 × 24 → 32 karakter, aksi 42 karakter) yazılır.
   */
  function paylasimUzunlugu() {
    var v = uzunlukDegeri(), adaylar = [v.replace(/^l(\d+)$/, "c$1"), /^c(2\d|3\d)x\d$/.test(v) ? "c32" : "c42", "c42"];
    var S = window.SufloStyleShare;
    for (var i = 0; i < adaylar.length; i++) {
      try {
        var r = S.decode(S.encode({ styleId: EFEKT, text: { maxlen: adaylar[i] } }));
        if (r.ok && r.recipe.text.maxlen === adaylar[i]) return adaylar[i];
      } catch (e) {}
    }
    return "c42";
  }
  // Satır / kart kırılımının dili (js/tr-kirilim.js): çeviri varsa hedef dil, yoksa seçili ya da algılanan dil;
  // bilinmiyorsa undefined (tr + en kuralları)
  function kirilimDili() {
    try {
      if (ceviriDili && ceviriVar()) return ceviriDili;
      if (cevrimdisiEn()) return "en";
      var d = (el("cap-lang") && el("cap-lang").value) || algilananDil;
      return d ? String(d) : undefined;
    } catch (e) { return undefined; }
  }

  /* ---------------- Terim sözlüğü ---------------- */

  function glossaryText() {
    var g = K.settings().glossary || [];
    return g.map(function (r) { return r.from + " => " + r.to; }).join("\n");
  }

  // Dogru yazimlari motora daha sesi dinlerken ogret. Sonraki deterministik
  // sozluk gecisi yine kalir; prompt yalniz ilk tahmini guclendirir.
  // ingilizce: çevrimdışı İngilizce çeviri (-tr) koşusu. Türkçe cümle ipucu çözücüyü Türkçe yazmaya
  // çekebilir; yalnız doğru yazılan adlar İngilizce çerçeveyle verilir (dolgu ipucu o koşuda yok)
  function glossaryPrompt(ingilizce) {
    var rules = K.settings().glossary || [];
    var correct = [];
    rules.forEach(function (r) {
      var t = String(r && r.to || "").trim();
      if (t && correct.indexOf(t) === -1) correct.push(t);
    });
    if (ingilizce) return correct.length ? "Names and terms: " + correct.join(", ").slice(0, 700) + "." : "";
    var terim = correct.length
      ? "Doğru yazılması gereken özel adlar ve terimler: " + correct.join(", ").slice(0, 700) + "."
      : "";
    return (ekIpucu ? ekIpucu + (terim ? " " : "") : "") + terim;
  }

  /* ---------------- Transkript önbelleği ---------------- */

  /*
   * js/transcript-cache.js: kelimeler KAYNAK zamanında, USER_DATA/Kesit/transcripts/.
   * KCaptions.rawSegments() KULLANILMAZ: onlar altyazı satırları, kullanıcının
   * düzeltmelerini içerir ve dolgu ipucu olmadan yazıya dökülmüştür.
   */
  var _onbellek;
  function transcriptCache() {
    if (_onbellek !== undefined) return _onbellek;
    _onbellek = null;
    try {
      if (!K.nodeOK || !window.SufloTranscriptCache || !K.settingsPath()) return null;
      _onbellek = window.SufloTranscriptCache.create({
        fs: K.fs, path: K.path, crypto: require("crypto"),
        dir: K.path.join(K.path.dirname(K.settingsPath()), "transcripts")
      });
    } catch (e) { _onbellek = null; }
    return _onbellek;
  }

  // Hangi motor + model yazdı: farklı motorun transkripti önbellekten karışmasın. Ayarlar › Çözme
  // "Hızlı" (açgözlü) kimliğe ":hizli" ekler; "En doğru" eki yok (3.2 öncesi önbellek girdileri geçerli)
  function yerelKimlik() {
    var ek = "";
    try { if (WAR && WAR.cozmeModu(K.settings().cozme) === "hizli") ek = ":hizli"; } catch (eC) {}
    try { var m = KEngine.activeModel(); return "yerel:" + (m && m.id || "?") + ek; } catch (e) { return "yerel:?" + ek; }
  }
  function bulutKimlik() {
    try { var c = providerConfig(); return "bulut:" + c.model + "@" + String(c.url || "").replace(/^https?:\/\//, "").split("/")[0]; } catch (e) { return "bulut:?"; }
  }
  // Şu an önce denenecek rota (arama için); yazımda transcribeSuflo'nun bildirdiği rota kullanılır
  function motorKimligi() {
    try {
      if (localEngineReady()) return yerelKimlik();
      if (cloudEngineReady()) return bulutKimlik();
    } catch (e) {}
    return "";
  }

  // transcribeWords'ün önbellek istemleri: { ara: [aranacak istem türleri], yaz: yazılacak tür }
  function onbellekIstemi(ekIpucu) {
    var TCM = window.SufloTranscriptCache;
    if (TCM && TCM.istemler) return TCM.istemler(ekIpucu);
    return /\S/.test(String(ekIpucu || "")) ? { ara: ["dolgu"], yaz: "dolgu" } : { ara: ["altyazi", "dolgu"], yaz: "altyazi" };
  }

  // Önbellek anahtarı için klip bilgisi; dosya okunamıyorsa null (önbellek atlanır)
  function onbellekMeta(clip, lang, prompt) {
    try {
      if (!clip || !clip.mediaPath || !K.nodeOK) return null;
      var st = K.fs.statSync(clip.mediaPath);
      var motor = motorKimligi();
      if (!motor) return null;
      return {
        mediaPath: String(clip.mediaPath), size: st.size, mtimeMs: Math.round(Number(st.mtimeMs) || 0),
        inPoint: Number(clip.inPoint) || 0, dur: Number(clip.dur) || 0,
        lang: lang || "auto", engine: motor, prompt: prompt
      };
    } catch (e) { return null; }
  }

  // Kaynak-göreli kelimeleri sequence zamanına eşle (klip başlangıcı + hız)
  function kelimeleriEsle(raw, clip) {
    var tl = clip.clipEnd - clip.clipStart;
    var hiz = (clip.dur > 0 && tl > 0) ? tl / clip.dur : 1;
    var words = raw.map(function (w) {
      return {
        start: clip.clipStart + w.start * hiz,
        end: clip.clipStart + w.end * hiz,
        text: String(w.text || "").trim(),
        confidence: w.confidence
      };
    }).filter(function (w) {
      // yalniz noktalamadan olusan belirtecler (bosluklu tire dahil) kelime degil
      return w.text.replace(/[.,!?;:…"'«»\-–—]/g, "").trim() && isFinite(w.start) && isFinite(w.end);
    });
    words.sort(function (a, b) { return a.start - b.start; });
    return words;
  }

  function onbellegiTemizle() {
    var c = transcriptCache();
    return c ? c.clear() : 0;
  }

  /*
   * Secili klibin KELIME zamanli transkripti (sequence zamaninda). Altyazi
   * editorune dokunmaz; Konusmadan kes gibi baska araclar kullanir.
   *   opts.clip      KS_getSelectedClips'ten bir klip (yoksa secim okunur)
   *   opts.prompt    motora ek ipucu (or. dolgu seslerini yazdirmak icin)
   *   opts.onStatus  ilerleme mesajlari
   *   opts.cache     false: önbelleği atla ("Yeniden yazıya dök")
   * Doner: { clip, lang, words: [{start, end, text, confidence}], fromCache, motor (sonucu yazan rota) }
   * Önbellek, meşgul denetiminden ÖNCE bakılır: altyazı işi sürse de aynı motorla
   * daha önce yazıya dökülmüş klip anında açılır. Anahtar motor kimliğini içerir;
   * hiç motor hazır değilse önbelleğe bakılmaz.
   */
  async function transcribeWords(opts) {
    opts = opts || {};
    var istenenDil = (el("cap-lang") && el("cap-lang").value) || "auto";
    // Dolgu ipucuyla istenen transkript yalnız "dolgu" girdisinden gelir: altyazının ipucusuz
    // transkripti ("altyazi") "ııı/eee"yi çoğu zaman yazmaz, dolgu önerilerini sessizce boşaltırdı
    var istem = onbellekIstemi(opts.prompt);
    if (opts.cache !== false && transcriptCache()) {
      var onClip = opts.clip;
      if (!onClip) {
        var sc0 = await K.call("KS_getSelectedClips");
        if (sc0.ok && sc0.clips && sc0.clips.length) onClip = sc0.clips[0];
      }
      var om = onClip ? onbellekMeta(onClip, istenenDil, istem.yaz) : null;
      var bulunan = om ? transcriptCache().get(om, { prompts: istem.ara }) : null;
      if (bulunan && bulunan.words.length) {
        K.log("transkript önbellekten: " + bulunan.words.length + " kelime (" + bulunan.prompt + (bulunan.covering ? ", kapsayan" : "") + ")");
        return {
          clip: onClip, lang: bulunan.lang || (istenenDil !== "auto" ? istenenDil : "") || arayuzDili(),
          words: kelimeleriEsle(bulunan.words, onClip), fromCache: true, motor: om.engine
        };
      }
      if (onClip && !opts.clip) opts.clip = onClip;
    }
    if (busy) throw new Error("Altyazı motoru şu an başka bir iş yapıyor — bitmesini bekle.");
    if (!engineReady()) throw new Error("Önce Altyazı sekmesinden Suflo Altyazı Motoru'nu kur (ya da Groq anahtarı gir).");
    // busy, ilk await'ten ONCE alinir: secim beklenirken "Altyazı oluştur"a basilirsa
    // iki is ayni durum degiskenlerini (ekIpucu, durumYonlendir) paylasmasin
    busy = true;
    refreshButton();
    // Bu klibin dili altyazi belgesinin algilanan dilini ezmesin
    var belgeDili = algilananDil;
    var temp = [];
    try {
      var clip = opts.clip;
      if (!clip) {
        var sc = await K.call("KS_getSelectedClips");
        if (!sc.ok || !sc.clips || !sc.clips.length) throw new Error("Timeline'da konuşma içeren bir klip seç.");
        clip = sc.clips[0];
      }
      durumYonlendir = opts.onStatus || function () {};
      ekIpucu = String(opts.prompt || "");
      algilananDil = "";
      status("Ses çıkarılıyor…");
      var audio = await convertAudio(clip.mediaPath, {
        wav: localEngineReady(), ss: clip.inPoint, t: clip.dur, durHint: clip.dur
      });
      temp.push(audio);
      // sessiz ses: motor (ve bulut yüklemesi) çalışmadan önce sor
      if (!(await sessizDenetim(audio, { klip: true, kutu: opts.sessizKutu || "cap-sessiz" }))) throw vazgecHatasi();
      var motorOnce = onbellekMeta(clip, istenenDil, istem.yaz);   // ortam bilgisi yazıya dökmeden ÖNCE
      var rota = {};
      var raw = await transcribeSuflo(audio, clip.dur, true, temp, rota);
      // yerel: satırların ölçülmüş kelimeleri; bulut/eski derleme: öğeler zaten kelime
      var words = kelimeleriEsle(WW.duzlestir(raw), clip);
      var dil = algilananDil || (el("cap-lang") && el("cap-lang").value) || arayuzDili();
      // anahtar, sonucu GERÇEKTEN yazan rotayla: yerel hata verip bulut yazdıysa "bulut:…"
      if (motorOnce && rota.motor) motorOnce.engine = rota.motor;
      if (motorOnce && rota.motor && raw.length && transcriptCache()) transcriptCache().put(motorOnce, { segments: raw, lang: dil });
      return { clip: clip, lang: dil, words: words, fromCache: false, motor: rota.motor || "" };
    } finally {
      temp.forEach(function (f) { try { K.fs.unlinkSync(f); } catch (e2) {} });
      algilananDil = belgeDili;
      ekIpucu = "";
      durumYonlendir = null;
      busy = false;
      refreshButton();
      belgeDegisti();
    }
  }

  /*
   * Ölçülmüş kelimeler (s.words) metinle birlikte yaşar: metin değişince (AI metin kontrolü, sözlük,
   * bul & değiştir; elle düzenleme editörde aynısını yapar) kelimeler yeni metne yeniden hizalanır
   * (caption-layout.js kelimeleriHizala, LCS). Aynı kalan kelime ölçülmüş zamanını korur, değiştirilen
   * kelime eski kelimenin aralığını alır, eklenen kelime komşularının arasına yerleşir; stil motoru
   * satırın tamamını ölçülmüş zamanla akıtmayı sürdürür (karakter oranına düşmez).
   */
  function kelimeleriYenidenHizala(s, eskiMetin) {
    if (!s || !s.words || s.text === eskiMetin) return;
    var hiza = CL.kelimeleriHizala(s.words, s.text, s.start, s.end, styleLocale() || algilananDil);
    if (hiza.length) s.words = hiza; else delete s.words;
  }
  function kelimeleriMetinleDogrula(s, eskiMetin) { kelimeleriYenidenHizala(s, eskiMetin); }
  function kelimeSayisiniKoru(s, eskiMetin) { kelimeleriYenidenHizala(s, eskiMetin); }

  // Terim sozlugu ucretsiz cekirdekte (Ayarlar'da kilitsiz gorunur; motor istemine de herkes icin gider)
  function applyGlossary(segs) {
    var rules = K.settings().glossary || [];
    if (!rules.length) return segs;
    var n = 0;
    segs.forEach(function (s) {
      var before = s.text;
      rules.forEach(function (r) { s.text = trReplace(s.text, r.from, r.to); });
      if (s.text !== before) { n++; kelimeSayisiniKoru(s, before); }
    });
    if (n) K.log("sozluk: " + n + " satirda duzeltme yapildi");
    return segs;
  }

  /* ---------------- Şablonlar + tercih kalıcılığı ---------------- */

  /*
   * Şablon = metin kuralları + görünüm. Görünüm de dahil olmalı: kullanıcı
   * "Reels" seçince Reels gibi görünmesini bekliyor, yalnız satır uzunluğunun
   * değişmesini değil.
   */
  function motorPreset(id) {
    var p = window.SufloStyleEngine && window.SufloStyleEngine.preset(id);
    if (!p) throw new Error("Stil motoru yüklenemedi: " + id);
    return { maxlen: p.text.maxlen, kase: p.text.kase, punct: p.text.punct, stil: p.style };
  }

  var PRESETS = {
    mrbeast: motorPreset("mrbeast"),
    capcut: motorPreset("capcut"),
    saas: motorPreset("saas"),
    viral: motorPreset("viral"),
    pop: motorPreset("pop"),
    doc: motorPreset("doc"),
    premium: motorPreset("premium"),
    // Eski kayitli tercihler acilmaya devam etsin.
    yt: {
      maxlen: "c42", kase: "normal", punct: true,
      stil: { aile: "custom", yogunluk: "balanced", font: "Arial", boyut: 64, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#ffe14d", kontur: 4, konum: 2, kutu: false, animasyon: "yok" }
    },
    reels: {
      // Hormozi görünümü: satır sabit durur, okunan kelime sarıya döner
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "viral", yogunluk: "balanced", font: "Anton", boyut: 96, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#ffe14d", kontur: 6, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    karaoke: {
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Archivo Black", boyut: 92, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#8b7cf6", kontur: 6, konum: 5, kutu: false, animasyon: "karaoke" }
    },
    enerjik: {
      // Bungee + zıplama: çocuk/eğlence içerikleri
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "pop", yogunluk: "hard", font: "Bungee", boyut: 76, renk: "#ffe14d", konturRenk: "#1a1a2e",
              vurguRenk: "#ffffff", kontur: 6, konum: 5, kutu: false, animasyon: "bounce" }
    },
    /* ---- Suflo imza stilleri (keskin, tanınır kimlikler) ---- */
    sari: {
      // Hormozi: kalın beyaz, okunan kelime sarı
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Anton", boyut: 96, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#ffd21e", kontur: 7, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    yesil: {
      // MrBeast/KHABY: çok kalın kontur, okunan kelime parlak yeşil
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "hard", font: "Archivo Black", boyut: 88, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#2fe36a", kontur: 9, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    kutu: {
      // Kutu-vurgu: okunan kelime dolu kırmızı kutunun içinde
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Archivo Black", boyut: 80, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#ff3b3b", kontur: 3, konum: 5, kutu: true, animasyon: "vurgu" }
    },
    temiz: {
      // Yayın-temiz alt bant: Montserrat, sade, okunur (röportaj/eğitim)
      maxlen: "c42", kase: "normal", punct: true,
      stil: { aile: "custom", yogunluk: "balanced", font: "Montserrat", boyut: 58, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#8b7cf6", kontur: 2, konum: 2, kutu: false, animasyon: "fade" }
    },
    zarif: {
      // Zarif serif: Lora, ince pill, dingin içerik (moda/lifestyle)
      maxlen: "c42", kase: "normal", punct: true,
      stil: { aile: "custom", yogunluk: "balanced", font: "Lora", boyut: 54, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#c5a96b", kontur: 1, konum: 2, kutu: true, animasyon: "fade" }
    },
    neon: {
      // Neon: Bebas parlak camgöbeği, vurgu magenta, gece/oyun içerikleri
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Bebas Neue", boyut: 92, renk: "#45e6ff", konturRenk: "#052b3a",
              vurguRenk: "#ff4df0", kontur: 5, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    beyaz: {
      // Temiz kalın beyaz — MrBeast/haber: kelime kelime beliren, renksiz güçlü
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Anton", boyut: 92, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#f0f0f0", kontur: 7, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    mor: {
      // Mor Vurgu — Sarı'nın soğuk kardeşi, marka/teknoloji içerikleri
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "balanced", font: "Anton", boyut: 94, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#a78bfa", kontur: 7, konum: 5, kutu: false, animasyon: "vurgu" }
    },
    sticker: {
      // Sticker — Bungee, renkli, zıplayan; eğlence/çocuk içerikleri
      maxlen: "k1", kase: "upper", punct: false,
      stil: { aile: "custom", yogunluk: "hard", font: "Bungee", boyut: 74, renk: "#ffe14d", konturRenk: "#1a1a2e",
              vurguRenk: "#ff6b6b", kontur: 6, konum: 5, kutu: false, animasyon: "bounce" }
    },
    daktilo: {
      // Daktilo — kelime kelime beliren, sakin anlatı/eğitim
      maxlen: "c42", kase: "normal", punct: true,
      stil: { aile: "custom", yogunluk: "balanced", font: "Montserrat", boyut: 54, renk: "#ffffff", konturRenk: "#000000",
              vurguRenk: "#6fdca0", kontur: 2, konum: 2, kutu: false, animasyon: "karaoke" }
    }
  };

  // Stil motorundaki her stil (yeni eklenenler dahil) tek kaynaktan sablon olur.
  // Ayni adli eski "custom" sablonlari (neon, daktilo) EZER: kart motor stilini
  // gosteriyor; eski sablon kalsaydi "Neon ile ekle" eski ASS yoluna dusuyordu.
  if (window.SufloStyleEngine) {
    window.SufloStyleEngine.list().forEach(function (mp) {
      PRESETS[mp.id] = motorPreset(mp.id);
    });
  }

  function motorStiliMi(id) { return !!(window.SufloStyleEngine && window.SufloStyleEngine.has(id)); }

  // Altyazi verisinin bicimi: kelime stilleri satir altyazisini kelimelere boler
  function motorCueTuru() {
    if (!segments.length || segmentsMode === "k1") return "words";
    if (segmentsMode === "kc") return "cumulative";
    return "lines";
  }

  function applyPreset(key) {
    // 3.3: eski Suflo stil kimliği (rehber, eski kayıt) Altyazı Efektleri'nin en yakın görünümüne taşınır
    if (key !== EFEKT && AE && AE.eskiGorunum(key)) { gorunumUygula(AE.eskiGorunum(key), { oynatma: false, kaydet: false }); return; }
    var p = (key === "user") ? K.settings().userPreset : PRESETS[key];
    if (!p) return;
    var pStil = p.stil;
    // Eski Şablonum (eski bir Suflo Stili üzerine kaydedilmiş) da en yakın görünüme taşınır
    if (pStil && pStil.aile !== EFEKT && AE && AE.eskiStilden(pStil.aile, pStil)) {
      sonGorunum = AE.eskiGorunum(pStil.aile);
      pStil = efektStili(AE.eskiStilden(pStil.aile, pStil));
    }
    secilenMogrt = null;
    // "user" (Şablonum) gibi anahtarlar motor stili tasiyabilir: stilin ailesine bak
    secilenMotorStili = motorStiliMi(key) ? key : (pStil && motorStiliMi(pStil.aile) ? pStil.aile : "");
    secilenGorunum = "";
    bekleyenMogrtYolu = "";
    el("cap-maxlen").value = uzunlukSecimi(p.maxlen);
    el("cap-case").value = p.kase;
    el("cap-punct").checked = p.punct;
    // Marka Kiti acikken hazir stil kitin yazi tipi / renk / konumuyla gelir (Sablonum aynen kalir)
    var kit = key !== "user" && motorStiliMi(key) ? markaKiti() : null;
    stiliYaz(kit ? window.SufloMarkaKiti.mergeBrandKit(pStil, kit) : pStil);
    stilKredisi("");
    inceAyarDurumu();
    vurguKutusuDurumu();
    kelimeSiniriDurumu();
    motorSecenekDurumu();
    onizlemeDurdur();
    onizlemeCiz();
    stilKartiIsaretle(key);
    uygulamaIpucunuGuncelle();
  }

  // Seçili kartı / görünüm çipini işaretle (stil elle değişince çip seçili kalmaz)
  function stilKartiIsaretle(key) {
    inceAyarDurumu();   // her seçim değişikliği buradan geçer: paylaş / kaydet yalnız Altyazı Efektlerinde görünür
    var efektte = !secilenMogrt && secilenMotorStili === EFEKT;
    var cipler = el("cap-efekt-gorunumler");
    var sablonumda = efektte && !!el("cap-preset") && el("cap-preset").value === "user";
    if (cipler) Array.prototype.forEach.call(cipler.querySelectorAll(".efekt-cip"), function (b) {
      var secili = b.getAttribute("data-sablonum") ? sablonumda : efektte && !!secilenGorunum && b.getAttribute("data-gorunum") === secilenGorunum;
      b.classList.toggle("secili", secili);
      b.setAttribute("aria-pressed", secili ? "true" : "false");
    });
    var bolum = el("cap-efekt");
    if (bolum) bolum.classList.toggle("etkin", efektte);
    sahneErisimi(efektte);
    var grid = el("cap-stil-grid");
    if (!grid) return;
    Array.prototype.forEach.call(grid.querySelectorAll(".stil-sec"), function (b) {
      var mogrtYolu = b.getAttribute("data-mogrt-path") || "";
      b.classList.toggle("secili", mogrtYolu
        ? !!(secilenMogrt && secilenMogrt.path === mogrtYolu)
        : (!secilenMogrt && b.dataset.preset === key));
    });
  }

  function mogrtOrani(item) {
    var hay = String((item && item.path) || "") + " " + String((item && item.display) || "");
    if (/(?:Portrait|9[•x:._-]?16)/i.test(hay)) return "portrait";
    if (/(?:Landscape|16[•x:._-]?9)/i.test(hay)) return "landscape";
    if (/(?:Square|1[•x:._-]?1)/i.test(hay)) return "square";
    return "unknown";
  }

  function sekansOrani() {
    var w = Number(mogrtBaglam.width) || 0, h = Number(mogrtBaglam.height) || 0;
    if (!w || !h) return "portrait";
    var r = w / h;
    return r > 1.2 ? "landscape" : (r < .82 ? "portrait" : "square");
  }

  function oranEtiketi(oran) {
    return oran === "landscape" ? "16:9" : (oran === "square" ? "1:1" : "9:16");
  }

  function temizMogrtAdi(item) {
    var ad = String(item && item.display || "Altyazı Şablonu")
      .replace(/^\s*(?:16[•x:._-]?9|9[•x:._-]?16|1[•x:._-]?1)\s*/i, "")
      .replace(/\s+Subtitles?\s*$/i, "")
      // Yeni şablonların dosya / vitrin adındaki koleksiyon öneki panelde gösterilmez ("AutoCaptions Aura" → "Aura")
      .replace(/^\s*AutoCaptions[\s_-]+(?=\S)/i, "") || "Altyazı Şablonu";
    var halkaAcikAdlar = {
      "mr beast": "Creator Punch",
      "tiktok": "Social Pop",
      "obviously": "Bold Statement"
    };
    return halkaAcikAdlar[ad.toLocaleLowerCase("tr-TR")] || ad;
  }

  // Yeni altyazı şablonu: vitrinde koleksiyon "AutoCaptions", kurulu dosyada yol ya da adda koleksiyon adı
  function yeniMogrtMi(item) {
    if (!item) return false;
    return /autocaptions/i.test(String(item.collection || "") + " " + String(item.path || "") + " " + String(item.display || "") + " " + String(item.styleKey || ""));
  }

  function mogrtStilAnahtari(item) {
    var ham = String(item && item.styleKey || temizMogrtAdi(item));
    return ham.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
  }

  function mogrtVitrinDosyasi(item, alan, uzanti) {
    var rel = String(item && item[alan] || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!new RegExp("^previews\\/[a-z0-9._-]+\\." + uzanti + "$", "i").test(rel)) return "";
    return "assets/pro-caption-showcase/" + rel;
  }

  function mogrtVitrininiYukle() {
    if (mogrtVitrini.length) return Promise.resolve(mogrtVitrini);
    if (mogrtVitriniIsi) return mogrtVitriniIsi;
    mogrtVitriniIsi = Promise.resolve().then(async function () {
      var items = [];
      if (K.nodeOK && K.fs && K.path && K.extensionPath) {
        try {
          var root = K.extensionPath();
          if (root) {
            var raw = JSON.parse(K.fs.readFileSync(K.path.join(root, "assets", "pro-caption-showcase", "catalog.json"), "utf8"));
            items = Array.isArray(raw.items) ? raw.items : [];
          }
        } catch (e) { K.log("[altyazi] Stil vitrini okunamadi: " + (e && e.message)); }
      }
      if (!items.length && typeof fetch === "function") {
        try {
          var res = await fetch("assets/pro-caption-showcase/catalog.json", { cache: "no-store" });
          if (res.ok) {
            var webRaw = await res.json();
            items = Array.isArray(webRaw.items) ? webRaw.items : [];
          }
        } catch (e2) { K.log("[altyazi] Web stil vitrini okunamadi: " + (e2 && e2.message)); }
      }
      mogrtVitrini = items.map(function (item, index) {
        return {
          path: "",
          ad: String(item.id || ("caption-preview-" + index)),
          display: String(item.name || item.styleKey || "Altyazı Stili"),
          styleKey: String(item.styleKey || item.name || ""),
          thumb: mogrtVitrinDosyasi(item, "preview", "webp"),
          previewVideo: mogrtVitrinDosyasi(item, "video", "webm"),
          showcase: true,
          pro: true,
          // AutoCaptions kartlarının önizlemesi şablonun durağan küçük resmi (hareketli önizleme yok)
          collection: String(item.collection || ""),
          group: "caption"
        };
      }).filter(function (item) { return item.styleKey && item.thumb; });
      return mogrtVitrini;
    }).then(function (items) {
      mogrtVitriniIsi = null;
      return items;
    }, function (err) {
      mogrtVitriniIsi = null;
      throw err;
    });
    return mogrtVitriniIsi;
  }

  function mogrtStilleriniBirlestir() {
    var pro = typeof Pro === "undefined" || Pro.isPro();
    mogrtStilleri = gercekMogrtStilleri.slice();
    if (!pro) mogrtStilleri = mogrtStilleri.concat(mogrtVitrini);
  }

  function uygulamaIpucunuGuncelle() {
    var hint = el("cap-apply-hint");
    var styleBtn = el("cap-apply-style");
    if (!secilenMogrt && secilenMotorStili) {
      var mAd = (window.SufloStyleEngine.preset(secilenMotorStili) || {}).name || secilenMotorStili;
      // Premiere yerel yalnız Pro'da: Pro'suz (deneme) ekleme filigranlı video katmanıdır (overlayUygula), ipucu onu söyler
      if (hint) hint.textContent = yerelCiktiEtkin()
        ? mAd + " seçili: Suflo altyazıyı Premiere'in kendi klibi olarak (render yok, Premiere'de düzenlenebilir) timeline'ın üst kanalına koyar. Normal caption izi her zaman kullanılabilir."
        : (yerelCiktiSecili()
          ? mAd + " seçili: Premiere yerel çıktı (render yok) Pro'da; deneme hakkı altyazıyı filigranlı şeffaf bir video katmanı olarak timeline'ın üst kanalına koyar (yazı tipi önizlemedeki gibi). Normal caption izi her zaman kullanılabilir."
          : mAd + " seçili: Suflo altyazıyı şeffaf bir video katmanı olarak üretip timeline'ın üst kanalına koyar. Normal caption izi her zaman kullanılabilir.");
      if (styleBtn) {
        styleBtn.disabled = false;
        if (kaliteOnayBekleyen !== "style") styleBtn.textContent = mAd + " ile ekle";
      }
    } else if (secilenMogrt) {
      if (hint) hint.textContent = "Normal caption izi her zaman kullanılabilir. " + temizMogrtAdi(secilenMogrt) + " seçili; stil düğmesi MOGRT animasyonunu tüm altyazılara uygular.";
      if (styleBtn) {
        styleBtn.disabled = false;
        if (kaliteOnayBekleyen !== "style") styleBtn.textContent = temizMogrtAdi(secilenMogrt) + " ile ekle";
      }
    } else {
      if (hint) hint.textContent = "Normal ekleme Premiere'in düzenlenebilir caption izini oluşturur. Animasyonlu ekleme için yukarıda bir görünüm seç ya da efekti ayarla.";
      if (styleBtn) { styleBtn.disabled = true; styleBtn.textContent = "Görünüm seçerek ekle"; }
    }
    // stilli katman çizilirken kapalı kalır (İptal yanında; ikinci render başlamasın)
    if (styleBtn && (katmanIptal || katmanHazirlaniyor)) styleBtn.disabled = true;
    // üç adımlı akış (js/altyazi-akis.js): stil durumu ve tek düğmenin etiketi
    if (typeof SufloAltyaziAkis !== "undefined" && SufloAltyaziAkis.guncelle) SufloAltyaziAkis.guncelle();
    // "Düz altyazı izi" seçiliyse ipucu düz yolu anlatır (tür guncelle'den sonra okunur: güncel stil / MOGRT durumu)
    if (hint && typeof SufloAltyaziAkis !== "undefined" && SufloAltyaziAkis.tur && SufloAltyaziAkis.tur() === "duz") {
      hint.textContent = "Normal ekleme Premiere'in düzenlenebilir caption izini oluşturur. Animasyonlu ekleme için yukarıda bir görünüm seç ya da efekti ayarla.";
    }
  }

  function mogrtStiliniSec(item) {
    if (typeof Pro !== "undefined" && !Pro.gate("mogrt")) return;
    secilenMogrt = item;
    secilenMotorStili = "";
    bekleyenMogrtYolu = "";
    if (el("cap-style-family")) el("cap-style-family").value = "mogrt";
    if (el("cap-preset")) el("cap-preset").value = "";
    stilKredisi("");   // paylaşılan kodun yazarı MOGRT şablonuna yazılmasın
    stilKartiIsaretle("");
    uygulamaIpucunuGuncelle();
    onizlemeDurdur();
    onizlemeCiz();
    savePrefs();
  }

  /*
   * ---------------- Altyazı Efektleri (3.3) ----------------
   * Eski "Suflo Stilleri" kart galerisinin yerinde tek bir oluşturucu: temel stil "efekt"
   * (js/style-engine.js), görünümü tamamen kontrollerden gelir. "Hazır görünümler" (çipler,
   * js/altyazi-efekt.js) yalnız kontrolleri doldurur. Önizleme herkese açık ve gerçek libass
   * çıktısıdır; "… ile ekle" şeffaf katmanı Pro.gate("overlay") (3 deneme hakkı) ile koyar.
   * Eski stil kimlikleri (kayıt, 3.2 kodu, rehber) en yakın görünüme taşınır; motorda kalırlar.
   */

  // Oluşturucu ayarı (js/altyazi-efekt.js biçimi) → stil() biçimi
  function efektStili(ayar) {
    var a = AE ? AE.normalize(ayar) : ayar;
    return { aile: EFEKT, yogunluk: "balanced", font: a.font, boyut: a.boyut, renk: a.renk, konturRenk: a.konturRenk,
      vurguRenk: a.vurguRenk, kontur: a.kontur, konum: a.konum, kutu: a.kutu === true, animasyon: EFEKT,
      giris: a.giris, aktif: a.aktif, vurgu: a.vurgu, kalin: a.kalin, italik: a.italik, satir: a.satir, kelime: a.kelime,
      // 3.3 adım 17: gölge (null = yok), arka plan kutusu, serbest konum (null = hazır konum)
      golge: a.golge ? JSON.parse(JSON.stringify(a.golge)) : null, kutuRenk: a.kutuRenk, kutuOpak: a.kutuOpak,
      konumX: a.konumX === undefined ? null : a.konumX, konumY: a.konumY === undefined ? null : a.konumY,
      // Animasyon motoru v2: yazı animasyonu ("" klasik)
      anim: typeof a.anim === "string" ? a.anim : "",
      // Parti 5: vurgu kutusu rengi ve ikinci vurgu rengi (null = türetilir)
      vurguKutuRenk: typeof a.vurguKutuRenk === "string" ? a.vurguKutuRenk : null, vurguRenk2: typeof a.vurguRenk2 === "string" ? a.vurguRenk2 : null };
  }

  // stil() → oluşturucu ayarı (yazım biçimi ve noktalama Altyazı ayarlarından)
  function efektAyari(st) {
    st = st || stil();
    return { giris: st.giris, aktif: st.aktif, vurgu: st.vurgu, vurguRenk: st.vurguRenk, renk: st.renk, font: st.font,
      kalin: st.kalin, italik: st.italik, boyut: st.boyut, kontur: st.kontur, konturRenk: st.konturRenk, konum: st.konum,
      satir: st.satir, kelime: st.kelime, kase: el("cap-case") ? el("cap-case").value : "normal",
      punct: el("cap-punct") ? !!el("cap-punct").checked : true,
      golge: st.golge || null, kutu: st.kutu === true, kutuRenk: st.kutuRenk, kutuOpak: st.kutuOpak,
      konumX: st.konumX === undefined ? null : st.konumX, konumY: st.konumY === undefined ? null : st.konumY,
      anim: typeof st.anim === "string" ? st.anim : "",
      vurguKutuRenk: typeof st.vurguKutuRenk === "string" ? st.vurguKutuRenk : null, vurguRenk2: typeof st.vurguRenk2 === "string" ? st.vurguRenk2 : null };
  }

  // Seçimi Altyazı Efektleri'ne al (görünen kontrol değerlerine dokunmaz; gizli hareket şiddeti Dengeli)
  function efekteGec() {
    secilenMogrt = null;
    bekleyenMogrtYolu = "";
    secilenMotorStili = EFEKT;
    if (el("cap-style-family")) el("cap-style-family").value = EFEKT;
    if (el("cap-preset")) el("cap-preset").value = EFEKT;
    if (el("cap-yogunluk")) el("cap-yogunluk").value = "balanced";
  }

  // Seçim / değer değişikliğinin ardından bağımlı durumlar ve DOM önizlemesi
  function efektSonrasi() {
    inceAyarDurumu();
    // Gölge / kutu anahtarı açılınca alt kontrolleri de açılır; serbest konum satırı tazelenir
    efektBagimliDurum();
    vurguKutusuDurumu();
    kelimeSiniriDurumu();
    motorSecenekDurumu();
    onizlemeDurdur();
    onizlemeCiz();
    stilKartiIsaretle(EFEKT);
    uygulamaIpucunuGuncelle();
    // 3.3 adım 21: Premiere yerel çıktının yazı tipi notu (kurulu değilse Arial uyarısı)
    if (typeof yerelFontNotu === "function") yerelFontNotu();
  }

  /*
   * Hazır görünümü uygula: kontroller dolar, yazım biçimi görünümünkine geçer. Marka Kiti açıksa
   * yazı tipi / renkler / konum kitten gelir. opts.oynatma === false: önizleme oynatılmaz;
   * opts.kaydet === false: tercih yazılmaz (rehberin geçici denemesi).
   */
  function gorunumUygula(id, opts) {
    opts = opts || {};
    var g = AE && AE.gorunum(id);
    if (!g) return false;
    efekteGec();
    secilenGorunum = sonGorunum = g.id;
    var st = efektStili(g.ayar);
    var kit = markaKiti();
    stiliYaz(kit ? window.SufloMarkaKiti.mergeBrandKit(st, kit) : st);
    if (el("cap-case") && g.ayar.kase) el("cap-case").value = g.ayar.kase;
    // Noktalama da görünümle (3.2'de stil seçimi de böyleydi): Vurucu / Canlı / Glitch noktalamasız
    if (el("cap-punct") && typeof g.ayar.punct === "boolean") el("cap-punct").checked = g.ayar.punct;
    stilKredisi("");
    efektSonrasi();
    if (opts.kaydet !== false) savePrefs();
    if (opts.oynatma !== false) efektOnizlemeTazele(true);
    return true;
  }

  /*
   * "Hazır görünümler": küçük çipler (yazı tipinde örnek + ad); rozet yok. Stil kütüphanesi (parti 3): çipin örneği,
   * kategori sekmeleri, süzgeç, klavye ve ipucu js/stil-galeri.js'te (yüklenmemişse yalın örnekli çipler, süzgeçsiz).
   */
  /*
   * AutoCaptions koleksiyonu (ClashiVFX, yazarın izniyle) Suflo Pro içeriğidir: seçili / son hazır görünüm, ayarın
   * eşleştiği görünüm ya da yazı animasyonu koleksiyondansa true. Ücretsizde önizleme açık, katmana yazmak denemesiz Pro.
   */
  function autoCaptionsIcerigi() {
    if (secilenMotorStili !== EFEKT || secilenMogrt) return false;
    var acMi = function (id) { var g = id && AE && AE.gorunum(id); return !!(g && g.koleksiyon === "autocaptions"); };
    if (acMi(secilenGorunum) || acMi(sonGorunum)) return true;
    var a = efektAyari();
    if (AE && acMi(AE.gorunumuBul(a))) return true;
    var k = a.anim && window.SufloYaziAnimasyon ? window.SufloYaziAnimasyon.bul(a.anim) : null;
    return !!(k && k.koleksiyon === "autocaptions");
  }

  function gorunumleriCiz() {
    var kap = el("cap-efekt-gorunumler");
    if (!kap || !AE) return;
    var G = window.SufloStilGaleri || null;
    var kit = G ? markaKiti() : null;
    kap.innerHTML = "";
    // Yeni efektler (koleksiyon "autocaptions") galerinin başında; diğerleri kendi sırasıyla (veri sırası değişmez)
    yeniOnce(AE.GORUNUMLER, function (g) { return g.koleksiyon === "autocaptions"; }).forEach(function (g) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "efekt-cip" + (g.koleksiyon === "autocaptions" ? " efekt-cip-yeni" : "");
      b.setAttribute("data-gorunum", g.id);
      if (g.kategori) b.setAttribute("data-kategori", g.kategori);
      if (g.marka) b.setAttribute("data-marka", kit ? "kit" : "1");
      b.setAttribute("aria-pressed", "false");
      var ornek = G ? G.ornek(document, g, { kit: kit }) : document.createElement("span");
      if (!G) {
        ornek.className = "efekt-cip-ornek";
        ornek.setAttribute("data-i18n-skip", "");
        ornek.setAttribute("aria-hidden", "true");
        ornek.style.fontFamily = '"' + g.ayar.font + '", sans-serif';
        ornek.style.color = g.ayar.renk;
        ornek.textContent = "Aa";
      }
      var ad = document.createElement("b");
      ad.textContent = g.ad;
      b.appendChild(ornek);
      b.appendChild(ad);
      // AutoCaptions: Suflo Pro içeriği (ücretsizde önizlenir, eklemek Pro); rozet yalnız Pro'suzken
      if (g.koleksiyon === "autocaptions") {
        b.setAttribute("data-pro", "1");
        if (typeof Pro !== "undefined" && typeof Pro.isPro === "function" && !Pro.isPro()) {
          var rozet = document.createElement("i");
          rozet.className = "efekt-cip-pro";
          rozet.textContent = "PRO";
          b.appendChild(rozet);
          b.title = "Suflo Pro · önizleme ücretsiz, eklemek Pro";
        }
      }
      b.addEventListener("click", function () { gorunumUygula(g.id); });
      kap.appendChild(b);
    });
    // ★ Şablonum: "Paylaş ve kaydet › Şablonum yap" ile kaydedilen ayar; görünür tek dönüş yolu
    if (K.settings().userPreset) {
      var u = document.createElement("button");
      u.type = "button";
      u.className = "efekt-cip efekt-cip-sablonum";
      u.setAttribute("data-sablonum", "1");
      u.setAttribute("aria-pressed", "false");
      u.title = "Paylaş ve kaydet › Şablonum yap ile kaydettiğin ayar";
      var uAd = document.createElement("b");
      uAd.textContent = "★ Şablonum";
      u.appendChild(uAd);
      u.addEventListener("click", sablonumUygula);
      kap.appendChild(u);
    }
    stilKartiIsaretle(EFEKT);
    if (G) G.kur({ doc: document, kap: kap, sekmeler: el("cap-efekt-kategoriler"), ipucu: el("cap-efekt-ipucu"),
      kategoriler: yeniOnce(AE.KATEGORILER, function (k) { return k.id === "autocaptions"; }),
      gorunumler: AE.GORUNUMLER, depo: tarayiciDeposu(), ilgi: galeriTuslariniTut });
    yeniEfektBandiniKur();
  }
  // Kararlı sıralama: yeniMi(x) doğru olanlar başa, kendi aralarında ve diğerleri eski sırasıyla
  function yeniOnce(liste, yeniMi) {
    var yeni = [], eski = [];
    (liste || []).forEach(function (x) { (yeniMi(x) ? yeni : eski).push(x); });
    return yeni.concat(eski);
  }
  /*
   * "Yeni efektler" bandı (#cap-yeni-efekt-bant, Altyazı Efektleri galerisinin üstünde): yeni görünümleri öne çıkarır.
   * Tıklayınca galerinin "Yeni" sekmesi açılır; çiplerden birine tıklamak altyazıyı doğrudan o efektle hazırlar
   * (gorunumUygula: Altyazı Efektleri seçilir). Ücretsizde önizleme açık, eklemek Pro (deneme hakkı yok).
   */
  function yeniEfektBandiniKur() {
    var bant = el("cap-yeni-efekt-bant");
    if (!bant || !AE) return;
    var sayi = AE.GORUNUMLER.filter(function (g) { return g.koleksiyon === "autocaptions"; }).length;
    bant.hidden = !sayi;
    var adet = el("cap-yeni-efekt-sayi");
    if (adet) adet.textContent = String(sayi);
    if (bant.__bagli) return;
    bant.__bagli = true;
    bant.addEventListener("click", function () {
      var sekme = document.querySelector('#cap-efekt-kategoriler .efekt-kategori[data-kategori="autocaptions"]');
      if (sekme) sekme.click();
      var ilk = document.querySelector('#cap-efekt-gorunumler .efekt-cip-yeni:not([hidden])');
      if (ilk && typeof ilk.focus === "function") ilk.focus();
    });
  }
  // İzleyicinin tarayıcı deposu (galerinin kategori sekmesi); erişilemezse null (seçim hatırlanmaz, galeri çalışır)
  function tarayiciDeposu() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }
  // Galeri odaktayken ok / Home / End / Enter tuşları panelde kalır (Premiere'in oynatma kafası kımıldamaz)
  function galeriTuslariniTut(tut) {
    var AA = window.SufloAracAra, G = window.SufloStilGaleri;
    if (AA && typeof AA.tusIlgisiAyarla === "function" && G) AA.tusIlgisiAyarla("galeri", tut ? G.tusIlgisi(!!(K && K.MAC)) : "");
  }

  // ★ Şablonum çipi: kayıtlı ayar gelir (Marka Kiti Şablonum'a karışmaz), seçim tercihe yazılır
  function sablonumUygula() {
    if (!K.settings().userPreset) return;
    if (el("cap-preset")) el("cap-preset").value = "user";
    applyPreset("user");
    if (!secilenMogrt && !secilenMotorStili) {
      // 3.0 öncesi "Özel" Şablonum: değerleri Altyazı Efektleri'nde kullanılır
      efekteGec();
      if (el("cap-preset")) el("cap-preset").value = "user";
      sonGorunum = sonGorunum || (AE ? AE.GORUNUMLER[0].id : "");
      efektSonrasi();
    }
    stilKartiIsaretle(EFEKT);
    savePrefs();
    efektOnizlemeTazele(true);
  }

  /*
   * Canlı önizleme: kontrol değişince (450 ms sakinlikten sonra) gerçek stil motoru çıktısı yeniden
   * çizilir. Çizim sürerken gelen değişiklik bitince bir kez daha çizer. ffmpeg yoksa DOM önizlemesi.
   * Yalnız kullanıcı etkileşiminde çağrılır (panel açılışında Premiere / ffmpeg çağrısı yok).
   */
  var efektSaat = null, efektTekrar = false;
  /*
   * Ayar değişiminden sonra gerçek önizlemenin beklediği sakinlik: kaydırıcı / renk seçici 450 ms; görünüm çipi
   * ve kod yükleme ("hemen") 200 ms (çiplerde hızlı gezinmede her tık ayrı ffmpeg başlatıp öldürmesin).
   */
  var ONIZLEME_SAKIN_MS = 450, ONIZLEME_SAKIN_KISA_MS = 200;
  function efektOnizlemeTazele(hemen) {
    if (efektSaat) clearTimeout(efektSaat);
    efektSaat = setTimeout(function () {
      efektSaat = null;
      if (secilenMogrt || secilenMotorStili !== EFEKT) return;
      if (!K.nodeOK) { onizlemeOynatDom(); return; }
      motorCizimiBaslat(function () { return secilenMotorStili === EFEKT && !secilenMogrt; });
    }, hemen ? ONIZLEME_SAKIN_KISA_MS : ONIZLEME_SAKIN_MS);
  }

  // En çok kelime kutusu 1-10 (boş / bozuk değer görünümün değerine döner)
  function efektKelimeSayisi() {
    var e = el("cap-efekt-kelime");
    var n = parseInt(e ? e.value : "", 10);
    if (!isFinite(n)) return 5;
    return Math.max(1, Math.min(10, n));
  }

  /*
   * ---------------- Serbest konum: önizlemede sürükle (3.3 adım 17) ----------------
   * Altyazı Efektleri seçiliyken yazının yeri önizleme sahnesinde sürüklenerek ayarlanır: artı işareti ve
   * "X %50 · Y %85" etiketi; hazır konumlara ±%3 yapışır (js/altyazi-efekt.js surukle). Odaktayken ok tuşları
   * %1 (Shift %5) kaydırır, çift tık / Home hazır konuma döner, Esc sürüklemeyi geri alır. Sürerken yalnız
   * DOM önizlemesi ve artı işareti güncellenir; gerçek önizleme (libass) bırakınca bir kez çizilir.
   * Kart tutulduğu yerden taşınır (basılan nokta ile kartın ortası arasındaki fark korunur); 4 px'ten az kımıldayan
   * basış sürükleme değildir: tıklamak (sahneyi ok tuşları için odaklamak) ya da çift tık yazıyı yerinden oynatmaz.
   * Noktalar kartın ortası, sekansın kadrajına göre (AE.konumOlcusu: 9:16'da motorun %74 / %7-78 sınırları dahil).
   * Premiere çağrısı yok; Pro kapısı yalnız timeline'a eklerken (önizleme ücretsiz).
   */
  var surukleme = null;   // { id, bas: { konum, x, y }, ofset: { x, y } (%), px: { x, y } (basış), basladi, olcu }
  var artiSaat = null;
  function konumAktif() { return !!AE && !secilenMogrt && secilenMotorStili === EFEKT; }
  /*
   * Sürükleme modelinin kadrajı: sekansın boyutu (yoksa 1920×1080), 9:16'da "Platform arayüzünden kaçın" ve gerçek
   * önizlemenin kartları (X bandı en geniş kartın kadraja sığdığı yere göre: etiket, artı işareti ve kaydedilen X yazının
   * çizildiği yer). Sürükleme boyunca basışta ölçülen kullanılır (her harekette transkript yeniden taranmaz).
   */
  function konumOlcusu() {
    if (surukleme && surukleme.olcu) return Object.assign({}, surukleme.olcu);
    var c = (window.KApp && window.KApp.ctx) ? window.KApp.ctx() : {};
    var w = Number(c && c.width) || 0, h = Number(c && c.height) || 0;
    if (!(w > 0 && h > 0)) { w = 1920; h = 1080; }
    return { w: w, h: h, guvenli: !!(el("cap-guvenli-yerlesim") && el("cap-guvenli-yerlesim").checked), ornek: konumOrnegi() };
  }
  // Gerçek önizlemeye (motorOnizlemeOynat) giden kartlar ve cue türü; ölçülemezse null (motor satır ~16 karakter sayar)
  function konumOrnegi() {
    try {
      var cues = motorOnizlemeCueleri({ aile: EFEKT });
      return cues && cues.length ? { cues: cues, cueKind: cueler().length ? motorCueTuru() : "words", dil: kirilimDili() } : null;
    } catch (e) { return null; }
  }
  /*
   * CEP, odak metin kutusu / açılır listede değilken basılan tuşları Premiere'e de gönderir: sahnede ok tuşu yazıyı
   * kaydırırken oynatma kafası da kayardı (Home sekansın başına atlardı). Sahne odaktayken konum tuşları
   * (AE.konumTusIlgisi: oklar, Home, Esc; Shift'li ve Shift'siz) panelde tutulur, odak gidince bırakılır ("" ilgiyi
   * siler). Paketteki CSInterface.js'te sarmalayıcı yok: doğrudan window.__adobe_cep__. CEP dışında (test) hiçbir şey yapmaz.
   */
  var konumTusTutuluyor = false;
  function konumTuslariniTut(tut) {
    tut = !!tut && konumAktif();
    if (tut === konumTusTutuluyor) return;
    // 3.4 adım 20: registerKeyEventsInterest her çağrıda tüm listeyi değiştirir; araç aramanın Ctrl+K (⌘K) ilgisi
    // silinmesin diye ikisi js/arac-ara.js'te birleştirilip tek kayıt olarak verilir
    var AA = window.SufloAracAra;
    if (AA && typeof AA.tusIlgisiAyarla === "function") {
      if (AA.tusIlgisiAyarla("konum", tut ? AE.konumTusIlgisi(!!(K && K.MAC)) : "")) konumTusTutuluyor = tut;
      return;
    }
    var cep = window.__adobe_cep__;
    if (!cep || typeof cep.registerKeyEventsInterest !== "function") return;
    try {
      cep.registerKeyEventsInterest(tut ? AE.konumTusIlgisi(!!(K && K.MAC)) : "");
      konumTusTutuluyor = tut;
    } catch (e) {}
  }
  function sahneNoktasi(e) {
    var sahne = el("cap-sahne");
    var r = sahne && sahne.getBoundingClientRect ? sahne.getBoundingClientRect() : null;
    if (!r || !(r.width > 0 && r.height > 0)) return null;
    return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 };
  }
  // Artı işareti ve etiket; nokta yoksa gizli. sure (ms) verilirse o kadar sonra kendiliğinden gizlenir.
  function artiGoster(nokta, sure) {
    var a = el("cap-efekt-arti");
    if (artiSaat) { clearTimeout(artiSaat); artiSaat = null; }
    if (!a) return;
    if (!nokta || !AE) { a.hidden = true; return; }
    a.hidden = false;
    var d = a.querySelector(".efekt-arti-dikey"), y = a.querySelector(".efekt-arti-yatay");
    if (d) d.style.left = nokta.x + "%";
    if (y) y.style.top = nokta.y + "%";
    var et = el("cap-efekt-arti-etiket");
    if (et) {
      et.textContent = AE.konumEtiketi(nokta);
      // etiket yazının üstüne binmesin: yazı alt yarıdaysa sahnenin üstünde, üst yarıdaysa altında
      if (et.classList) et.classList.toggle("ust", nokta.y > 50);
    }
    if (sure) artiSaat = setTimeout(function () { artiSaat = null; a.hidden = true; }, sure);
  }
  // AE.surukle / kaydir / sifirla sonucunu kontrollere yaz (hazır konum seçicisi + gizli X / Y)
  function konumYaz(r) {
    if (!r) return;
    if (el("cap-konum")) el("cap-konum").value = String(r.konum);
    if (el("cap-konum-x")) el("cap-konum-x").value = r.konumX === null ? "" : String(r.konumX);
    if (el("cap-konum-y")) el("cap-konum-y").value = r.konumY === null ? "" : String(r.konumY);
    efektBagimliDurum();
  }
  // Konum değişikliği bitti: efekt seçilir, görünüm çipi yeniden bulunur, kaydedilir, gerçek önizleme tazelenir
  function konumDegisti() {
    efekteGec();
    secilenGorunum = AE ? AE.gorunumuBul(efektAyari()) : "";
    efektSonrasi();
    savePrefs();
    efektOnizlemeTazele();
  }
  // n: işaretçinin sahnedeki noktası (%); kartın ortası = n − tutma farkı. Yapışmayan noktada hazır konum sürükleme başındaki
  function konumSuruklemeAdim(n) {
    if (!n || !AE) return;
    var o = konumOlcusu();   // sürüklerken basışta ölçülenin kopyası
    if (surukleme) o.taban = surukleme.bas.konum;
    var f = surukleme && surukleme.ofset ? surukleme.ofset : { x: 0, y: 0 };
    var r = AE.surukle(efektAyari(), n.x - f.x, n.y - f.y, o);
    konumYaz(r);
    artiGoster(r);
    // gerçek önizleme video olarak oynuyorsa (soluk) bırakınca yeniden çizilir; DOM önizlemesi noktayı hemen izler
    var video = el("cap-render-onizleme");
    if (!video || video.hidden) onizlemeCiz();
  }
  function konumSuruklemeBitir(kaydet) {
    var sahne = el("cap-sahne");
    if (!surukleme) return;
    var s0 = surukleme;
    surukleme = null;
    if (sahne) {
      sahne.classList.remove("surukleniyor");
      try { if (sahne.releasePointerCapture) sahne.releasePointerCapture(s0.id); } catch (e) {}
    }
    // Kımıldamadan bırakılan basış (tık, çift tıkın basışları): hiçbir şey değişmez, kaydedilmez, çizilmez
    if (!s0.basladi) { artiGoster(AE.konumNoktasi(efektAyari(), konumOlcusu()), 1400); return; }
    if (!kaydet) { konumYaz({ konum: s0.bas.konum, konumX: s0.bas.x, konumY: s0.bas.y }); artiGoster(null); onizlemeCiz(); return; }
    konumDegisti();
    // bırakılan nokta kısa süre görünür kalır (hazır konuma yapıştıysa adıyla)
    var son = AE.konumNoktasi(efektAyari(), konumOlcusu());
    artiGoster(son.serbest ? son : AE.sifirla(efektAyari(), konumOlcusu()), 1400);
  }
  function konumSifirla() {
    if (!konumAktif()) return;
    var r = AE.sifirla(efektAyari(), konumOlcusu());
    konumYaz(r);
    konumDegisti();
    artiGoster(r, 1400);
  }
  function konumSurukleBagla() {
    var sahne = el("cap-sahne");
    if (!sahne || !sahne.addEventListener) return;
    var ESIK = 4;   // px: bundan az kımıldayan basış tıktır
    sahne.addEventListener("pointerdown", function (e) {
      if (!konumAktif() || (e.button !== undefined && e.button !== 0)) return;
      // sahnedeki düğmeler (Oynat, Kare al) sürükleme başlatmaz
      if (e.target && e.target.closest && e.target.closest("button")) return;
      var n = sahneNoktasi(e);
      if (!n) return;
      var st = stil();
      // Kartın şimdiki ortası: sürükleme kartı tutulduğu yerden taşır (basmak onu işaretçiye zıplatmaz)
      surukleme = null;
      var olc = konumOlcusu(), p = AE.konumNoktasi(efektAyari(st), olc);
      surukleme = { id: e.pointerId, bas: { konum: st.konum, x: typeof st.konumX === "number" ? st.konumX : null, y: typeof st.konumY === "number" ? st.konumY : null },
        ofset: { x: n.x - p.x, y: n.y - p.y }, px: { x: e.clientX, y: e.clientY }, basladi: false, olcu: olc };
      try { if (sahne.setPointerCapture) sahne.setPointerCapture(e.pointerId); } catch (eC) {}
      if (sahne.focus) { try { sahne.focus(); } catch (eF) {} }
      if (e.preventDefault) e.preventDefault();
      artiGoster(p.serbest ? p : AE.sifirla(efektAyari(st), konumOlcusu()));
    });
    sahne.addEventListener("pointermove", function (e) {
      if (!surukleme || e.pointerId !== surukleme.id) return;
      if (!surukleme.basladi) {
        var dx = e.clientX - surukleme.px.x, dy = e.clientY - surukleme.px.y;
        if (!(dx * dx + dy * dy >= ESIK * ESIK)) return;
        surukleme.basladi = true;
        sahne.classList.add("surukleniyor");
      }
      konumSuruklemeAdim(sahneNoktasi(e));
    });
    sahne.addEventListener("pointerup", function (e) {
      if (!surukleme || e.pointerId !== surukleme.id) return;
      konumSuruklemeBitir(true);
    });
    sahne.addEventListener("pointercancel", function (e) {
      if (surukleme && e.pointerId === surukleme.id) konumSuruklemeBitir(false);
    });
    sahne.addEventListener("dblclick", function (e) {
      if (!konumAktif() || (e.target && e.target.closest && e.target.closest("button"))) return;
      konumSifirla();
    });
    sahne.addEventListener("keydown", function (e) {
      if (!konumAktif() || (e.target && e.target !== sahne)) return;
      // Ctrl / Alt / Cmd'li tuşlar Premiere'in (CEP onları panelde tutmaz: konumTuslariniTut); yazı kımıldamaz
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "Escape" && surukleme) { e.preventDefault(); konumSuruklemeBitir(false); return; }
      if (e.key === "Home") { e.preventDefault(); konumSifirla(); return; }
      var adim = e.shiftKey ? 5 : 1;
      var yon = { ArrowLeft: [-adim, 0], ArrowRight: [adim, 0], ArrowUp: [0, -adim], ArrowDown: [0, adim] }[e.key];
      if (!yon) return;
      e.preventDefault();
      var r = AE.kaydir(efektAyari(), yon[0], yon[1], konumOlcusu());
      konumYaz(r);
      konumDegisti();
      artiGoster(r, 1400);
    });
    // Klavye odağında artı işareti şimdiki noktayı gösterir
    sahne.addEventListener("focus", function () {
      if (!konumAktif()) return;
      konumTuslariniTut(true);
      if (!surukleme) artiGoster(AE.konumNoktasi(efektAyari(), konumOlcusu()), 1800);
    });
    sahne.addEventListener("blur", function () { konumTuslariniTut(false); if (!surukleme) artiGoster(null); });
    if (el("cap-konum-sifirla")) el("cap-konum-sifirla").addEventListener("click", konumSifirla);
  }

  /*
   * Önizleme sahnesi yalnız Altyazı Efektleri seçiliyken sürüklenir: odak durağı, erişilebilir ad ve ipucu da o zaman
   * (Premiere şablonu seçiliyken sürükleme, ok tuşları ve çift tık çalışmaz; boş bir odak durağı ve yanlış ipucu kalmaz).
   * Öznitelik zaten varsa yeniden yazılmaz (İngilizce arayüzde çeviri gözlemcisi her yazışta yeniden çevirirdi).
   */
  function sahneErisimi(etkin) {
    // Premiere şablonuna geçildi (sahne odakta kalmış olabilir): konum tuşları yeniden Premiere'in
    if (!etkin) konumTuslariniTut(false);
    var s = el("cap-sahne");
    if (!s || !s.setAttribute || !s.removeAttribute) return;
    var ERISIM = { tabindex: "0", role: "group", "aria-label": "Önizleme: yazıyı sürükleyerek konumlandır",
      title: "Yazıyı sürükleyerek konumlandır · ok tuşları %1 (Shift %5) · çift tık hazır konuma döner" };
    Object.keys(ERISIM).forEach(function (a) {
      if (etkin) { if (s.getAttribute(a) === null) s.setAttribute(a, ERISIM[a]); }
      else s.removeAttribute(a);
    });
  }

  function mogrtStilleriniCiz() {
    var grid = el("cap-stil-grid");
    if (!grid) return;
    Array.prototype.forEach.call(grid.querySelectorAll(".stil-mogrt-head,.stil-mogrt,.stil-mogrt-empty"), function (n) { n.remove(); });
    var oran = sekansOrani();
    var istenenAnahtar = secilenMogrt ? mogrtStilAnahtari(secilenMogrt) : "";
    // Kayıtlı Premiere şablonu seçimi geri yükleniyor: bulunamazsa (silinmiş / taşınmış / bu oranda yok / liste
    // boş) seçim boş kalmaz, Altyazı Efektleri'ne düşülür (ilk açılıştaki kural; stil düğmesi devre dışı kalmasın)
    var geriYuklenecek = !!bekleyenMogrtYolu;
    if (bekleyenMogrtYolu) {
      for (var bi = 0; bi < mogrtStilleri.length; bi++) {
        if (mogrtStilleri[bi].path === bekleyenMogrtYolu) {
          istenenAnahtar = mogrtStilAnahtari(mogrtStilleri[bi]);
          break;
        }
      }
      bekleyenMogrtYolu = "";
    }
    var liste = mogrtStilleri.filter(function (item) {
      var itemOran = mogrtOrani(item);
      return itemOran === oran || itemOran === "unknown";
    });
    var tekil = {};
    liste = liste.filter(function (item) {
      var key = mogrtStilAnahtari(item);
      if (tekil[key]) return false;
      tekil[key] = true;
      return true;
    });
    if (!liste.length) {
      var empty = document.createElement("div");
      empty.className = "stil-mogrt-empty";
      var vitrinBekleniyor = typeof Pro !== "undefined" && !Pro.isPro() && !!mogrtVitriniIsi;
      empty.innerHTML = vitrinBekleniyor
        ? "<b>31 stil hazırlanıyor…</b><span>Gerçek MOGRT önizlemeleri yükleniyor.</span>"
        : "<b>Altyazı şablonu bulunamadı</b><span>Pro lisansını etkinleştirip Ayarlar → Pro İçerikleri bölümünden eşitlemeyi çalıştır.</span>";
      grid.appendChild(empty);
      secilenMogrt = null;
      if (geriYuklenecek) efektVarsayilan(false);
      uygulamaIpucunuGuncelle();
      return;
    }
    // Yeni şablonlar başta (yeniMogrtMi), sonra ada göre
    liste.sort(function (a, b) {
      var ya = yeniMogrtMi(a) ? 0 : 1, yb = yeniMogrtMi(b) ? 0 : 1;
      return ya - yb || temizMogrtAdi(a).localeCompare(temizMogrtAdi(b));
    });
    if (istenenAnahtar) {
      secilenMogrt = null;
      for (var si = 0; si < liste.length; si++) {
        if (mogrtStilAnahtari(liste[si]) === istenenAnahtar) {
          secilenMogrt = liste[si];
          break;
        }
      }
    }

    var head = document.createElement("div");
    head.className = "stil-mogrt-head";
    var headTitle = document.createElement("b");
    headTitle.textContent = "Premiere Şablonları";
    var headMeta = document.createElement("span");
    var vitrinSayisi = liste.filter(function (item) { return item.showcase; }).length;
    headMeta.textContent = vitrinSayisi
      ? liste.length + " stil · 3 oran · gerçek önizleme"
      : oranEtiketi(oran) + " · " + liste.length + " kullanıma hazır stil";
    head.appendChild(headTitle);
    head.appendChild(headMeta);
    grid.appendChild(head);

    liste.forEach(function (item) {
      var card = document.createElement("button");
      var kilitli = !!item.showcase || (typeof Pro !== "undefined" && !Pro.isPro());
      card.type = "button";
      card.className = "stil-sec stil-mogrt" + (kilitli ? " locked" : "");
      card.setAttribute("data-mogrt-path", item.path || "");
      card.setAttribute("aria-label", temizMogrtAdi(item) + (kilitli ? " · Suflo Pro ile kilidi aç" : " Premiere altyazı stilini seç"));
      var badge = document.createElement("span");
      badge.className = "ss-rozet";
      badge.textContent = (yeniMogrtMi(item) ? "YENİ · " : "") + (kilitli ? "PRO" : "MOGRT");
      var scene = document.createElement("span");
      scene.className = "ss-sahne";
      var previewPoster = null;
      if (item.thumb) {
        var img = document.createElement("img");
        img.src = item.thumb;
        img.alt = "";
        scene.appendChild(img);
        previewPoster = img;
      } else {
        var fallback = document.createElement("span");
        fallback.className = "stil-mogrt-fallback";
        fallback.textContent = temizMogrtAdi(item);
        scene.appendChild(fallback);
        previewPoster = fallback;
      }
      var info = document.createElement("span");
      info.className = "ss-bilgi";
      var title = document.createElement("b");
      title.textContent = temizMogrtAdi(item);
      var sub = document.createElement("i");
      sub.textContent = kilitli ? (yeniMogrtMi(item) ? "Suflo Pro · yeni şablon" : "Suflo Pro · animasyonu görmek için üzerine gel") : "Premiere Graphic Template · kullanıma hazır";
      info.appendChild(title);
      info.appendChild(sub);
      card.appendChild(badge);
      card.appendChild(scene);
      card.appendChild(info);
      card.addEventListener("click", function () {
        if (kilitli) {
          if (typeof Pro !== "undefined") Pro.gate("captionStyles");
          return;
        }
        mogrtStiliniSec(item);
      });
      if (item.previewVideo) {
        var previewVideo = null;
        function baslat() {
          // CEP, panel acilisinda cok sayida WebM kaynagi ayni anda hazirlaninca
          // Premiere'in GPU surecini kilitleyebiliyor. Yalniz uzerine gelinen tek
          // kart icin video yarat; ayrilinca decoder'i tamamen serbest birak.
          if (aktifMogrtOnizlemeDurdur && aktifMogrtOnizlemeDurdur !== durdur) {
            aktifMogrtOnizlemeDurdur();
          }
          if (!previewVideo) {
            previewVideo = document.createElement("video");
            previewVideo.className = "stil-mogrt-video";
            previewVideo.muted = true;
            previewVideo.loop = true;
            previewVideo.playsInline = true;
            previewVideo.preload = "none";
            previewVideo.poster = item.thumb || "";
            previewVideo.setAttribute("aria-hidden", "true");
            previewVideo.src = item.previewVideo;
            previewVideo.addEventListener("error", durdur, { once: true });
            if (previewPoster) previewPoster.style.display = "none";
            scene.appendChild(previewVideo);
          }
          aktifMogrtOnizlemeDurdur = durdur;
          var oynat = previewVideo.play();
          if (oynat && oynat.catch) oynat.catch(function () {});
        }
        function durdur() {
          if (previewVideo) {
            try {
              previewVideo.pause();
              previewVideo.removeAttribute("src");
              previewVideo.load();
              previewVideo.remove();
            } catch (e) {}
            previewVideo = null;
          }
          if (previewPoster) previewPoster.style.display = "";
          if (aktifMogrtOnizlemeDurdur === durdur) aktifMogrtOnizlemeDurdur = null;
        }
        card.addEventListener("mouseenter", baslat);
        card.addEventListener("mouseleave", durdur);
        card.addEventListener("focus", baslat);
        card.addEventListener("blur", durdur);
      }
      grid.appendChild(card);
    });
    if (geriYuklenecek && !secilenMogrt) efektVarsayilan(false);
    if (secilenMogrt && el("cap-style-family")) el("cap-style-family").value = "mogrt";
    stilKartiIsaretle(el("cap-preset") ? el("cap-preset").value : "");
    uygulamaIpucunuGuncelle();
    onizlemeCiz();
  }

  function refreshMogrtStyles(items) {
    gercekMogrtStilleri = (items || []).filter(function (item) { return item && item.path; });
    mogrtStilleriniBirlestir();
    mogrtStilleriniCiz();
    if (typeof Pro !== "undefined" && !Pro.isPro()) {
      mogrtVitrininiYukle().then(function () {
        mogrtStilleriniBirlestir();
        mogrtStilleriniCiz();
      }).catch(function (e) { K.log("[altyazi] Stil vitrini yuklenemedi: " + (e && e.message)); });
    }
  }

  // "Şablonum" seçeneğini menüde göster/oluştur
  function ensureUserPresetOption() {
    if (!K.settings().userPreset) return;
    var sel = el("cap-preset");
    if (sel.querySelector('option[value="user"]')) return;
    var o = document.createElement("option");
    o.value = "user";
    o.textContent = "★ Şablonum";
    sel.appendChild(o);
  }

  function saveUserPreset() {
    var s = K.settings();
    s.userPreset = {
      maxlen: el("cap-maxlen").value,
      kase: el("cap-case").value,
      punct: el("cap-punct").checked,
      stil: stil()
    };
    K.saveSettings();
    ensureUserPresetOption();
    el("cap-preset").value = "user";
    gorunumleriCiz();   // Hazır görünümlerin sonunda ★ Şablonum çipi
    savePrefs();
    KApp.toast("Şablonun kaydedildi — Hazır görünümlerde ★ Şablonum", "good");
  }

  /* ---------------- Görünüm (stil) ---------------- */

  /*
   * Altyazının görünümü tek bir yerden okunur; hem ASS dosyasına hem panel
   * önizlemesine AYNI değerler gider, böylece önizleme yalan söylemez.
   */
  function stil() {
    function d(id, varsayilan) {
      var e = el(id);
      return e ? e.value : varsayilan;
    }
    var aile = d("cap-style-family", "custom");
    return {
      aile: aile,
      // Altyazı Efektleri'nde hareket şiddeti ayarı yok: hep Dengeli (eski kod / kayıt / Şablonum'un "Sert"i
      // görünen ayarla aynı görünümü farklı hızda oynatmasın; Shorts paketi ve suflo.app/stil de Dengeli)
      yogunluk: aile === EFEKT ? "balanced" : d("cap-yogunluk", "balanced"),
      font: d("cap-font", "Arial"),
      boyut: efektSayiAlani("cap-boyut"),
      renk: d("cap-renk", "#ffffff"),
      konturRenk: d("cap-renk-kontur", "#000000"),
      vurguRenk: d("cap-renk-vurgu", "#8b7cf6"),
      kontur: efektSayiAlani("cap-kontur"),
      konum: parseInt(d("cap-konum", "2"), 10),          // ASS Alignment: 2 alt, 5 orta, 8 üst
      kutu: !!(el("cap-kutu") && el("cap-kutu").checked),
      animasyon: d("cap-animasyon", "yok"),
      // 9:16'da yazı platform arayüzünden (sağ ikon sütunu) uzak durur; yalnız Altyazı Efektlerinde
      guvenli: !!(el("cap-guvenli-yerlesim") && el("cap-guvenli-yerlesim").checked),
      // Altyazı Efektleri oluşturucusu (3.3): giriş / vurgu animasyonu, kelime vurgusu, kalın, italik, satır, kelime
      giris: d("cap-efekt-giris", "fade"),
      aktif: d("cap-efekt-aktif", "yok"),
      vurgu: !el("cap-efekt-vurgu") || el("cap-efekt-vurgu").checked,
      kalin: !el("cap-efekt-kalin") || el("cap-efekt-kalin").checked,
      italik: !!(el("cap-efekt-italik") && el("cap-efekt-italik").checked),
      satir: Math.max(1, Math.min(3, parseInt(d("cap-efekt-satir", "2"), 10) || 2)),
      kelime: efektKelimeSayisi(),
      // 3.3 adım 17: gölge (kapalıysa null), arka plan kutusu (kutu: cap-kutu), serbest konum (boşsa hazır konum)
      golge: el("cap-efekt-golge") && el("cap-efekt-golge").checked ? {
        renk: d("cap-efekt-golge-renk", "#000000"),
        opak: efektSayiAlani("cap-efekt-golge-opak"),
        mesafe: efektSayiAlani("cap-efekt-golge-mesafe"),
        yumusak: efektSayiAlani("cap-efekt-golge-yumusak")
      } : null,
      kutuRenk: d("cap-kutu-renk", "#000000"),
      kutuOpak: efektSayiAlani("cap-kutu-opak"),
      konumX: serbestKonumDegeri("cap-konum-x"),
      konumY: serbestKonumDegeri("cap-konum-y"),
      // Animasyon motoru v2: yazı animasyonu (seçicide; katalogda olmayan değer "" = klasik)
      anim: window.SufloYaziAnimasyon ? window.SufloYaziAnimasyon.dogrula(d("cap-efekt-anim", "")) : "",
      // Parti 5: elle seçilmiş vurgu kutusu / ikinci vurgu rengi; seçilmediyse (data-oto) null: vurgu renginden türetilir
      vurguKutuRenk: animRengi("cap-efekt-vurgu-kutusu"),
      vurguRenk2: animRengi("cap-efekt-vurgu2")
    };
  }

  // Sayı kutusu: aralığa kırpılmış tam sayı; boş / bozuksa varsayılan
  function efektSayi(id, varsayilan, en, ust) {
    var e = el(id);
    var n = parseInt(e ? e.value : "", 10);
    return isFinite(n) ? Math.max(en, Math.min(ust, n)) : varsayilan;
  }
  function efektSayiAlani(id) { var a = EFEKT_SAYILARI[id]; return efektSayi(id, a[0], a[1], a[2]); }
  // Serbest konum (gizli alan, %5-95); boşsa null (hazır konum). İki eksenden biri yoksa ikisi de null.
  function serbestKonumDegeri(id) {
    var x = parseInt(el("cap-konum-x") ? el("cap-konum-x").value : "", 10), y = parseInt(el("cap-konum-y") ? el("cap-konum-y").value : "", 10);
    if (!isFinite(x) || !isFinite(y)) return null;
    return Math.max(5, Math.min(95, id === "cap-konum-x" ? x : y));
  }

  /*
   * Stil motoruna giden ince ayar: önizleme, katman ve ASS dışa aktarma aynı değerleri kullanır.
   * Motor yine de her değeri yeniden doğrular (style-engine.js guvenliStil).
   */
  function motorAyarlari(st) {
    var o = {
      font: st.font, fontFile: FONTLAR[st.font], boyut: st.boyut,
      renk: st.renk, konturRenk: st.konturRenk, vurguRenk: st.vurguRenk,
      kontur: st.kontur, konum: st.konum, guvenli: !!st.guvenli
    };
    // Altyazı Efektleri alanları yalnız efekt stilinde (eski stillerin kodu / çıktısı değişmesin)
    if (st.aile === EFEKT) {
      o.giris = st.giris; o.aktif = st.aktif; o.vurgu = st.vurgu !== false; o.kalin = st.kalin !== false;
      o.italik = st.italik === true; o.satir = st.satir; o.kelime = st.kelime;
      // 3.3 adım 17: gölge, arka plan kutusu, serbest konum (motor yine doğrular)
      o.golge = st.golge || null; o.kutu = st.kutu === true; o.kutuRenk = st.kutuRenk; o.kutuOpak = st.kutuOpak;
      o.konumX = typeof st.konumX === "number" ? st.konumX : null; o.konumY = typeof st.konumY === "number" ? st.konumY : null;
      // Yazı animasyonu yalnız seçiliyse (klasikte alan yok: katman, önizleme, Shorts paketi, kod eskisi gibi)
      if (typeof st.anim === "string" && st.anim) o.anim = st.anim;
      // Parti 5 renkleri yalnız elle seçildiyse (null: alan yok, motor türetir; klasik çıktı / kod aynı)
      if (typeof st.vurguKutuRenk === "string" && st.vurguKutuRenk) o.vurguKutuRenk = st.vurguKutuRenk;
      if (typeof st.vurguRenk2 === "string" && st.vurguRenk2) o.vurguRenk2 = st.vurguRenk2;
    }
    return o;
  }

  /*
   * Panelle birlikte gelen fontlar (Google Fonts, OFL lisanslı; lisans dosyaları
   * fonts/ klasöründe). Tek kaynak js/style-share.js (FONTS); aşağıdaki liste yalnız yedek. Hepsi cmap denetiminden geçti: Türkçe glifler TAM —
   * eksik glifli font libass'te sessizce başka fonta düşer ve yazı karışık çıkar.
   */
  var FONTLAR = (window.SufloStyleShare && window.SufloStyleShare.fontFiles()) || {
    "Anton": "Anton.ttf",
    "Archivo Black": "ArchivoBlack.ttf",
    "Bebas Neue": "BebasNeue.ttf",
    "Bungee": "Bungee.ttf",
    "Lora": "Lora.ttf",
    "Montserrat": "Montserrat-Bold.ttf"   // statik Bold: libass degisken fontu secemiyor, DejaVu'ya dusuyordu
  };

  function uzantiDizini() {
    try { return decodeURI(K.cs.getSystemPath(CSInterface.SystemPath.EXTENSION)); }
    catch (e) { return ""; }
  }

  /*
   * ASS rengi &HAABBGGRR biçimindedir: alfa önce, sonra mavi-yeşil-kırmızı
   * (HTML'in tam TERSİ sırada). Alfa da terstir: 00 opak, FF tamamen saydam.
   */
  function assRenk(hex, saydamlik) {
    var h = String(hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = h.slice(0, 2), g = h.slice(2, 4), b = h.slice(4, 6);
    var a = ("0" + Number(saydamlik || 0).toString(16)).slice(-2);
    return ("&H" + a + b + g + r).toUpperCase();
  }

  function savePrefs() {
    try {
      var s = K.settings();
      var st = stil();
      s.capPrefs = {
        lang: el("cap-lang").value,
        maxlen: el("cap-maxlen").value,
        kelimeSiniri: kelimeSiniri(),
        cevirEn: !!(el("cap-cevir-en") && el("cap-cevir-en").checked),
        kase: el("cap-case").value,
        punct: el("cap-punct").checked,
        preset: el("cap-preset").value,
        mogrtPath: secilenMogrt && secilenMogrt.path ? secilenMogrt.path : "",
        motorStili: secilenMogrt ? "" : secilenMotorStili,
        gorunum: secilenGorunum,
        gorunumTaban: sonGorunum,
        kredi: stilKrediAd,
        stil: st
      };
      K.saveSettings();
    } catch (e) {}
  }

  // Dil bilinmediğinde (Otomatik + henüz algılanmadı) arayüz dili: İngilizce arayüzde "tr" varsayımı
  // İngilizce metni Türkçe büyük harf kuralıyla ("THİS") ve Türkçe istemlerle işlerdi
  function arayuzDili() {
    try { return window.SufloI18n ? SufloI18n.getLang() : "tr"; } catch (e) { return "tr"; }
  }

  // "Diğer diller": Whisper'ın tanıdığı öbür diller (README'deki 99 dil seçicide de olsun)
  function digerDilleriEkle() {
    var sel = el("cap-lang");
    if (!sel || !window.SufloDiller || sel.querySelector("optgroup[data-diger]")) return;
    var grup = document.createElement("optgroup");
    grup.label = "Diğer diller";
    grup.setAttribute("data-diger", "1");
    SufloDiller.moreLanguages().forEach(function (d) {
      var o = document.createElement("option");
      o.value = d[0];
      o.textContent = d[1];
      grup.appendChild(o);
    });
    sel.appendChild(grup);
  }

  // CJK / Hint alfabeleri: altyazı izi ve SRT çalışır, stilli katmanın yazı tiplerinde glif olmayabilir
  function glifUyarisi() {
    var not = el("cap-lang-glif"), sel = el("cap-lang");
    if (!not || !sel) return;
    not.hidden = !(window.SufloDiller && SufloDiller.glyphWarning(sel.value));
  }

  /*
   * Kayıtlı efekt ya da Premiere şablonu seçimi yoksa (ilk açılış, 3.0 öncesi "Özel" kaydı) Altyazı
   * Efektleri seçili gelir: kontroller zaten Temiz görünümünü (ya da eski kaydın renk / boyutunu)
   * gösterir; ▶ Oynat ve "… ile ekle" görünen ayarla çalışır. Tercih yazılmaz, Premiere çağrısı yok.
   */
  function efektVarsayilan(ilkAcilis) {
    if (secilenMogrt || secilenMotorStili || bekleyenMogrtYolu || !AE) return;
    if (ilkAcilis) { gorunumUygula(AE.GORUNUMLER[0].id, { oynatma: false, kaydet: false }); return; }
    efekteGec();
    sonGorunum = sonGorunum || AE.GORUNUMLER[0].id;
    secilenGorunum = AE.gorunumuBul(efektAyari());
    stilKartiIsaretle(EFEKT);
    uygulamaIpucunuGuncelle();
  }

  function loadPrefs() {
    var p = K.settings().capPrefs;
    // Kayıtlı tercih yokken İngilizce arayüzde altyazı dili Otomatik (Whisper dili kendisi bulur)
    // Kalite motoru: kayıtlı tercih yokken satır uzunluğu "Otomatik (kadraja göre)"; kayıtlı tercih kendi değerinde kalır
    if (!p && el("cap-maxlen")) el("cap-maxlen").value = uzunlukSecimi("auto");
    if (!p) { if (arayuzDili() === "en" && el("cap-lang")) el("cap-lang").value = ""; efektVarsayilan(true); return; }
    try {
      if (p.lang !== undefined) el("cap-lang").value = p.lang;
      if (p.maxlen) el("cap-maxlen").value = uzunlukSecimi(p.maxlen);
      if (el("cap-kelime-siniri")) { el("cap-kelime-siniri").value = String(p.kelimeSiniri || 0); el("cap-kelime-siniri").value = String(kelimeSiniri()); }
      if (el("cap-cevir-en")) el("cap-cevir-en").checked = p.cevirEn === true;
      if (p.kase) el("cap-case").value = p.kase;
      if (p.punct !== undefined) el("cap-punct").checked = p.punct;
      if (p.preset !== undefined) el("cap-preset").value = p.preset;
      bekleyenMogrtYolu = p.mogrtPath || "";
      // 3.0 oncesi tercihlerde motorStili alani yok: stil ailesinden cikar
      secilenMotorStili = p.mogrtPath ? "" : (motorStiliMi(p.motorStili) ? p.motorStili :
        (p.stil && motorStiliMi(p.stil.aile) ? p.stil.aile : ""));
      stiliYaz(p.stil);
      if (secilenMotorStili === EFEKT) {
        secilenGorunum = AE && AE.gorunum(p.gorunum) ? p.gorunum : "";
        sonGorunum = AE && AE.gorunum(p.gorunumTaban) ? p.gorunumTaban : secilenGorunum;
      } else if (secilenMotorStili && AE && AE.eskiStilden(secilenMotorStili, p.stil)) {
        // 3.3: eski Suflo Stili kaydı en yakın görünüme taşınır; kayıttaki yazı tipi, renkler, konum korunur
        sonGorunum = AE.eskiGorunum(secilenMotorStili);
        stiliYaz(efektStili(AE.eskiStilden(secilenMotorStili, p.stil)));
        efekteGec();
        secilenGorunum = "";
      }
      if (!p.mogrtPath && p.kredi) stilKredisi(p.kredi);
    } catch (e) {}
    efektVarsayilan(false);
  }

  // Kayıtlı görünüm ayarlarını kontrollere geri koy
  function stiliYaz(st) {
    if (!st) return;
    var esle = {
      "cap-style-family": st.aile, "cap-yogunluk": st.yogunluk,
      "cap-font": st.font, "cap-boyut": st.boyut, "cap-renk": st.renk,
      "cap-renk-kontur": st.konturRenk, "cap-renk-vurgu": st.vurguRenk,
      "cap-kontur": st.kontur, "cap-konum": st.konum,
      "cap-animasyon": st.animasyon,
      "cap-efekt-giris": st.giris, "cap-efekt-aktif": st.aktif, "cap-efekt-satir": st.satir, "cap-efekt-kelime": st.kelime
    };
    Object.keys(esle).forEach(function (id) {
      var e = el(id);
      if (e && esle[id] !== undefined && esle[id] !== null) e.value = String(esle[id]);
    });
    if (el("cap-kutu") && st.kutu !== undefined) el("cap-kutu").checked = !!st.kutu;
    if (el("cap-guvenli-yerlesim") && typeof st.guvenli === "boolean") el("cap-guvenli-yerlesim").checked = st.guvenli;
    /*
     * Yazı animasyonu: verilmişse o (katalogda yoksa ""); tam kayıtta (aile var: tercih, Şablonum, görünüm) alan
     * yoksa "" (animasyondan önceki kayıt klasik açılır); kısmi kayıt (kod, Marka Kiti) seçime dokunmaz
     */
    if (el("cap-efekt-anim")) {
      if (Object.prototype.hasOwnProperty.call(st, "anim")) el("cap-efekt-anim").value = window.SufloYaziAnimasyon ? window.SufloYaziAnimasyon.dogrula(st.anim) : "";
      else if (typeof st.aile === "string") el("cap-efekt-anim").value = "";
    }
    // Parti 5 renkleri aynı kuralla: verilmişse o (null / bozuk: türetilir), tam kayıtta yoksa türetilir, kısmi kayıt dokunmaz
    Object.keys(ANIM_RENKLERI).forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(st, k) || typeof st.aile === "string") animRengiYaz(ANIM_RENKLERI[k], st[k]);
    });
    ["vurgu", "kalin", "italik"].forEach(function (k) {
      if (el("cap-efekt-" + k) && typeof st[k] === "boolean") el("cap-efekt-" + k).checked = st[k];
    });
    // 3.3 adım 17: yalnız verilen alanlar yazılır (kısmi kayıt / Marka Kiti / kod öbürlerine dokunmaz)
    var has = function (k) { return Object.prototype.hasOwnProperty.call(st, k); };
    if (has("golge") && el("cap-efekt-golge")) {
      var g = st.golge && typeof st.golge === "object" ? st.golge : null;
      el("cap-efekt-golge").checked = !!g;
      if (g) {
        if (el("cap-efekt-golge-renk") && typeof g.renk === "string") el("cap-efekt-golge-renk").value = g.renk;
        ["opak", "mesafe", "yumusak"].forEach(function (k) { if (el("cap-efekt-golge-" + k) && typeof g[k] === "number") el("cap-efekt-golge-" + k).value = String(g[k]); });
      }
    }
    if (has("kutuRenk") && el("cap-kutu-renk") && typeof st.kutuRenk === "string") el("cap-kutu-renk").value = st.kutuRenk;
    if (has("kutuOpak") && el("cap-kutu-opak") && typeof st.kutuOpak === "number") el("cap-kutu-opak").value = String(st.kutuOpak);
    if ((has("konumX") || has("konumY")) && el("cap-konum-x") && el("cap-konum-y")) {
      var xy = typeof st.konumX === "number" && typeof st.konumY === "number";
      el("cap-konum-x").value = xy ? String(st.konumX) : "";
      el("cap-konum-y").value = xy ? String(st.konumY) : "";
    }
    efektBagimliDurum();
  }

  /*
   * Gölge / kutu alt kontrolleri anahtar kapalıyken soluk; serbest konum varsa Konum satırında
   * "Serbest · X %… · Y %…" ve Sıfırla görünür (yalnız Altyazı Efektleri oluşturucusunda).
   */
  function efektBagimliDurum() {
    // Yazı animasyonu seçiliyse giriş / vurgu animasyonu onun içinde: ikisi kapalı, ipucu görünür
    var animAcik = !!(window.SufloYaziAnimasyon && el("cap-efekt-anim") && window.SufloYaziAnimasyon.dogrula(el("cap-efekt-anim").value));
    ["cap-efekt-giris", "cap-efekt-aktif"].forEach(function (id) { if (el(id)) el(id).disabled = animAcik; });
    if (el("cap-efekt-anim-ipucu")) el("cap-efekt-anim-ipucu").hidden = !animAcik;
    /*
     * Parti 5: animasyonun ek renk seçicileri yalnız onu kullanan animasyonda (vurgu kutusu → kutu rengi; iki ton,
     * yumuşak kromatik → ikinci vurgu). Elle seçilmemiş seçici türetilmiş rengi gösterir (vurgu rengi değişince izler).
     */
    if (AE && AE.renkAlanlari) {
      var ea = efektAyari(), alanlar = AE.renkAlanlari(ea), gecerli = AE.gecerliRenkler(ea), biri = false;
      Object.keys(ANIM_RENKLERI).forEach(function (k) {
        var e = el(ANIM_RENKLERI[k]), sar = el(ANIM_RENKLERI[k] + "-sar"), gor = alanlar.indexOf(k) !== -1;
        if (sar) sar.hidden = !gor;
        if (gor) biri = true;
        if (e && e.getAttribute("data-oto") === "1") e.value = gecerli[k];
      });
      if (el("cap-efekt-anim-renkler")) el("cap-efekt-anim-renkler").hidden = !biri;
    }
    var golgeAcik = !!(el("cap-efekt-golge") && el("cap-efekt-golge").checked);
    ["cap-efekt-golge-renk", "cap-efekt-golge-opak", "cap-efekt-golge-mesafe", "cap-efekt-golge-yumusak"].forEach(function (id) { if (el(id)) el(id).disabled = !golgeAcik; });
    var g = el("cap-efekt-golge-ayar");
    if (g) g.classList.toggle("pasif", !golgeAcik);
    var kutuAcik = !!(el("cap-kutu") && el("cap-kutu").checked);
    ["cap-kutu-renk", "cap-kutu-opak"].forEach(function (id) { if (el(id)) el(id).disabled = !kutuAcik; });
    var k = el("cap-efekt-kutu-ayar");
    if (k) k.classList.toggle("pasif", !kutuAcik);
    var x = serbestKonumDegeri("cap-konum-x"), y = serbestKonumDegeri("cap-konum-y");
    var satir = el("cap-konum-serbest");
    if (satir) satir.hidden = x === null;
    var yazi = el("cap-konum-serbest-deger");
    // çizildiği yer (kaydedilen Y başka kadrajdan kalmışsa bu kadrajın bandına sığmış hâli)
    if (yazi) yazi.textContent = x === null || !AE ? "" : AE.konumEtiketi(AE.konumNoktasi(efektAyari(), konumOlcusu()));
  }

  /* ---------------- İnce ayar, Marka Kiti, paylaşılabilir stil kodları ---------------- */

  var SS = window.SufloStyleShare;
  var stilKrediAd = "";

  // Ayarlar › Marka Kiti (yalnız açıksa; şema js/marka-kiti.js normalize)
  function markaKiti() {
    try {
      if (!window.SufloMarkaKiti) return null;
      var kit = window.SufloMarkaKiti.normalize(K.settings().markaKiti, { styleIds: function (id) { return motorStiliMi(id); } }).kit;
      return kit.on ? kit : null;
    } catch (e) { return null; }
  }

  function dikeySekans() {
    var c = (window.KApp && KApp.ctx) ? KApp.ctx() : {};
    var w = Number(c && c.width) || 0, h = Number(c && c.height) || 0;
    return w > 0 && h > w * 1.2;
  }

  /*
   * "Paylaş ve kaydet" bloğu yalnız Altyazı Efektleri seçiliyken görünür (Premiere şablonunda gizli).
   * Eski "Özel" kayıtların taşıyıcıları (.ia-eski) hep gizli. Efektte paketle gelmeyen sistem
   * yazı tipleri kapanır (libass onları sessizce başka fonta çevirir).
   */
  function inceAyarDurumu() {
    var motorda = !secilenMogrt && !!secilenMotorStili;
    var d = el("cap-ince-ayar");
    if (d) d.hidden = !motorda;
    // Sistem yazı tipleri hep kapalı: oluşturucu yalnız paket fontlarını çizer (seçilen sistem fontu
    // sessizce Montserrat'a dönerdi); grup yalnız eski "Özel" kaydındaki adı göstermek için durur
    var sistem = el("cap-font-sistem");
    if (sistem) { sistem.disabled = true; sistem.hidden = true; }
    var font = el("cap-font");
    if (motorda && font && SS && !SS.hasFont(font.value)) {
      var p = window.SufloStyleEngine.preset(secilenMotorStili);
      if (p) font.value = p.style.font;
    }
    var sar = el("cap-guvenli-yerlesim-sar");
    if (sar) sar.hidden = !(motorda && dikeySekans());
    var cip = el("cap-marka-kiti-cip");
    if (cip) cip.hidden = !markaKiti();
    // MOGRT / Altyazı Efektleri değişti: kelime tabanlı stilde "Hassas kelime zamanlaması" görünür
    motorSecenekDurumu();
  }

  // Paylaşılan koddan gelen stilin yazarı: "Stil: @yazar" (textContent; HTML yok)
  function stilKredisi(ad) {
    stilKrediAd = SS && SS.validAuthor(ad) ? ad : "";
    var cip = el("cap-stil-kredi"), b = el("cap-stil-kredi-ad");
    if (b) b.textContent = stilKrediAd ? "@" + stilKrediAd : "";
    if (cip) cip.hidden = !stilKrediAd;
  }

  function panoyaKopyala(txt, mesaj) {
    function bitti() { KApp.toast(mesaj, "good", 7000); }
    function yedek() {
      var ta = document.createElement("textarea");
      ta.value = txt; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      bitti();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(bitti).catch(yedek);
    else yedek();
  }

  // Altyazı Efektleri ayarları → "SFL1." kodu (yerel yol, logo, fontFile koda girmez)
  function stilKodu() {
    if (!SS || secilenMogrt || !motorStiliMi(secilenMotorStili)) return null;
    var st = stil();
    var yazar = el("cap-stil-yazar") ? String(el("cap-stil-yazar").value || "").trim() : "";
    return {
      // Animasyon motoru v2: SufloStilKodu yazı animasyonunu geriye uyumlu "ek"e yazar (yoksa SS.encode ile aynı kod)
      kod: (window.SufloStilKodu || SS).encode({
        // Altyazı Efektleri kodunda hareket şiddeti yok (hep Dengeli); eski kimlikler kendi şiddetiyle
        styleId: secilenMotorStili, intensity: secilenMotorStili === EFEKT ? undefined : st.yogunluk, overrides: motorAyarlari(st),
        // l32 / l42 eski sürümlerde yok: aynı menü girdisi c32 / c42 olarak paylaşılır (içe alırken geri eşlenir)
        // "Otomatik (kadraja göre)" kodda çözülmüş değer olarak (paylasimUzunlugu): eski paneller ve site okur
        text: { maxlen: el("cap-maxlen").value === "auto" ? paylasimUzunlugu() : el("cap-maxlen").value.replace(/^l(\d+)$/, "c$1"), kase: el("cap-case").value, punct: !!el("cap-punct").checked },
        author: yazar
      }),
      yazarGecersiz: !!yazar && !SS.validAuthor(yazar)
    };
  }

  function stilPaylas() {
    var k = stilKodu();
    if (!k) { KApp.toast("Paylaşmak için önce Altyazı Efektleri'nden bir görünüm seç.", "warn"); return; }
    panoyaKopyala(k.kod + "\n" + SS.shareUrl(k.kod, arayuzDili()), k.yazarGecersiz
      ? "Stil kodu kopyalandı (ad yalnız harf, rakam, _ . - içerebilir; kod adsız oluşturuldu)"
      : "Stil kodu ve suflo.app/stil bağlantısı kopyalandı");
  }

  function stilDisaAktar() {
    var k = stilKodu();
    if (!k) { KApp.toast("Dışa aktarmak için önce Altyazı Efektleri'nden bir görünüm seç.", "warn"); return; }
    try {
      // Ad görünümden (suflo-stil-vurucu, -sablonum, elle ayarlanmışsa -ozel); var olan dosya ezilmez
      var sablonum = !!el("cap-preset") && el("cap-preset").value === "user";
      var adKok = secilenMotorStili !== EFEKT ? secilenMotorStili : (sablonum ? "sablonum" : (secilenGorunum || "ozel"));
      var yol = saveToDesktop("suflo-stil-" + adKok + ".suflo-stil", k.kod + "\n" + SS.shareUrl(k.kod, arayuzDili()) + "\n", true);
      KApp.toast("Kaydedildi: " + yol, "good", 8000);
    } catch (e) {
      KApp.toast(K.hataYardimi(e), "bad");
    }
  }

  /*
   * Kodu uygula: önce temel görünüm (Marka Kiti açıksa kitle), sonra koddaki ince ayar ve metin
   * biçimi üstüne yazılır. Önizleme tam olarak timeline'a eklenecek görünümü oynatır.
   * 3.3: eski Suflo Stili kodu (Creator Punch, Bold Box…) Altyazı Efektleri'nin en yakın görünümüne
   * taşınır; koddaki yazı tipi, renkler ve konum korunur.
   */
  function stilKoduUygula(kod) {
    if (!SS) return false;
    // SufloStilKodu: "ek"teki yazı animasyonunu doğrulayıp overrides.anim'e koyar (yoksa SS.decode ile aynı)
    var d = (window.SufloStilKodu || SS).decode(String(kod || ""), function (id) { return motorStiliMi(id); });
    if (!d.ok) { KApp.toast(d.error, "bad", 8000); return false; }
    var r = d.recipe;
    var ov = {};
    Object.keys(r.overrides).forEach(function (k) { if (k !== "fontFile") ov[k] = r.overrides[k]; });
    var eskiKimlik = r.styleId !== EFEKT && AE && AE.eskiGorunum(r.styleId) ? r.styleId : "";
    var taban = eskiKimlik ? AE.eskiGorunum(r.styleId) : (AE ? AE.GORUNUMLER[0].id : "");
    if (!gorunumUygula(taban, { oynatma: false, kaydet: false })) { efekteGec(); stiliYaz(efektStili({})); }
    if (eskiKimlik) {
      var guvenli = ov.guvenli;
      ov = efektStili(AE.eskiStilden(r.styleId, ov));
      if (typeof guvenli === "boolean") ov.guvenli = guvenli;
    }
    stiliYaz(ov);
    secilenGorunum = AE ? AE.gorunumuBul(efektAyari()) : "";
    // Kodun hareket şiddeti (3.2 kodlarında stilin kendisi: Creator Punch "hard"…) uygulanmaz: Altyazı
    // Efektleri hep Dengeli, aynı görünen ayar aynı hızda oynar
    if (r.text.maxlen) el("cap-maxlen").value = uzunlukSecimi(r.text.maxlen);
    if (r.text.kase) el("cap-case").value = r.text.kase;
    if (typeof r.text.punct === "boolean") el("cap-punct").checked = r.text.punct;
    stilKredisi(r.author || "");
    efektSonrasi();
    savePrefs();
    var ad = (window.SufloStyleEngine.preset(EFEKT) || {}).name || EFEKT;
    var eskiAd = eskiKimlik ? (window.SufloStyleEngine.preset(eskiKimlik) || {}).name || eskiKimlik : "";
    KApp.toast("Stil kodu uygulandı: " + ad + (r.author ? " · @" + r.author : "") +
      (d.warnings.length ? " · " + d.warnings.length + " geçersiz ayar atlandı" : ""), d.warnings.length ? "warn" : "good", 7000);
    if (eskiAd) KApp.toast("Eski stil kodu en yakın görünüme uyarlandı: " + eskiAd + " → " + (AE.gorunum(taban) || {}).ad, "good", 8000);
    // Süren otomatik çizim varsa onu "Durdur" saymaz: bitince kodun görünümü yeniden çizilir (efektTekrar)
    efektOnizlemeTazele(true);
    return true;
  }

  function stilIceAktar() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".suflo-stil,.txt";
    input.onchange = function () {
      if (!input.files.length) return;
      var dosya = input.files[0];
      if (dosya.size > 8192) { KApp.toast("Bu bir .suflo-stil dosyası değil (çok büyük).", "bad"); return; }
      var fr = new FileReader();
      fr.onload = function () { stilKoduUygula(String(fr.result || "")); };
      fr.onerror = function () { KApp.toast("Dosya okunamadı.", "bad"); };
      fr.readAsText(dosya);
    };
    input.click();
  }

  function varsayilanaDon() {
    if (!motorStiliMi(secilenMotorStili) || secilenMogrt) return;
    // Altyazı Efektleri: en son uygulanan hazır görünüme (yoksa ilk görünüme) döner
    if (secilenMotorStili === EFEKT && AE) { gorunumUygula(sonGorunum || AE.GORUNUMLER[0].id); return; }
    var id = secilenMotorStili;
    if (el("cap-preset")) el("cap-preset").value = id;
    applyPreset(id);
    savePrefs();
    if (onizlemeSaat) onizlemeDurdur();
    onizlemeOynat();
  }

  // Son görülen kit (kapalı da olabilir): değişimde neyin değiştiğini bilmek için
  var sonKit = null;
  function kitHam() {
    try {
      if (!window.SufloMarkaKiti) return null;
      return window.SufloMarkaKiti.normalize(K.settings().markaKiti, { styleIds: function (id) { return motorStiliMi(id); } }).kit;
    } catch (e) { return null; }
  }

  /*
   * Ayarlar › Marka Kiti değişti: çip, Altyazı Efektleri ayarları ve kanca başlığı tazelenir.
   * Stil yalnız kitin yazı tipi / renk / konum ya da açık-kapalı durumu değişince güncellenir
   * (logo, köşe, boyut değişimi stile dokunmaz). Yalnız kitin koyduğu değerde duran alan
   * değişir: elle ince ayar ve paylaşılan koddan gelen değer korunur; kit kapanınca kitin
   * koyduğu değer hazır stilin kendi değerine döner. Şablonum (applyPreset gibi) kite karışmaz.
   */
  function markaKitiDegisti() {
    var MK = window.SufloMarkaKiti;
    var yeni = kitHam();
    var eski = sonKit;
    sonKit = yeni;
    var sablonum = !!el("cap-preset") && el("cap-preset").value === "user";
    if (MK && yeni && !secilenMogrt && !sablonum && motorStiliMi(secilenMotorStili) && MK.styleFieldsChanged(eski, yeni)) {
      // Altyazı Efektleri'nde temel, en son uygulanan hazır görünüm
      var taban = secilenMotorStili === EFEKT && AE && AE.gorunum(sonGorunum);
      var temel = taban ? { stil: efektStili(taban.ayar) } : PRESETS[secilenMotorStili];
      var r = MK.rebaseBrandKit(stil(), temel && temel.stil, eski, yeni);
      if (r.changed) {
        stiliYaz(r.stil);
        stilKredisi("");   // görünüm artık paylaşanınki değil
        vurguKutusuDurumu();
        onizlemeDurdur();
        onizlemeCiz();
        savePrefs();
      }
    }
    inceAyarDurumu();
    // Stil kütüphanesi: Marka görünümlerinin çipi kitin yazı tipi / renkleriyle (kit açılınca, kapanınca, değişince)
    if (MK && window.SufloStilGaleri && MK.styleFieldsChanged(eski, yeni)) gorunumleriCiz();
  }

  /* ---------------- Stil ---------------- */

  function styleLocale(kaynak) {
    // Cevrilmis metin hedef dilin kuralina uyar: Turkce'den Ingilizceye cevrilen
    // "this" BUYUK HARF'te "THİS" olmasin
    if (!kaynak && ceviriVar()) {
      if (ceviriDili) return { tr: "tr-TR", az: "az", ru: "ru" }[ceviriDili];
      // hedef dil bilinmiyor (3.0 oncesi taslak): kaynak kurali degil, cevrilmis
      // metinden tahmin — Turkceye ozgu harf varsa tr, yoksa dil-bagimsiz kural
      var ornek = segments.slice(0, 40).map(function (s) { return s.text; }).join(" ");
      return /[ğışĞİŞ]/.test(ornek) ? "tr-TR" : undefined;
    }
    // Çevrimdışı İngilizce belge (kaynak metni de İngilizce): dil-bağımsız kural ("THIS", "THİS" değil)
    if (cevrimdisiEn()) return undefined;
    var l = el("cap-lang").value;
    if (l === "") l = algilananDil; // "Otomatik": motorun algiladigi dile guven
    if (l === "tr") return "tr-TR";
    if (l === "az") return "az";
    if (l === "ru") return "ru";
    return undefined;
  }

  // kaynakDili: true ise metin orijinal (s.orig) — kaynak dilin buyuk/kucuk harf kurali
  // Kural tek kaynakta (caption-text.js metinStili): Shorts paketi aynı kuralı stilin presetiyle uygular
  function styleText(t, kaynakDili) {
    return CT.metinStili(t, { kase: el("cap-case").value, punct: el("cap-punct").checked,
      loc: kaynakDili ? styleLocale(true) : styleLocale() });
  }

  // WAV başlığındaki byteRate'ten süreyi hesapla (preset formatından bağımsız)
  /*
   * WAV suresi = (dosya boyutu - 44 baytlik baslik) / saniyedeki bayt.
   * Yalnizca BASLIGI oku: tum dosyayi belege almak 1 saatlik sekansta 115 MB (16 kHz mono),
   * 48 kHz stereo yedekte ~690 MB demek ve paneli kilitliyordu.
   */
  function wavDuration(p) {
    var fd = null;
    try {
      var boyut = K.fs.statSync(p).size;
      if (boyut <= 44) return 0;
      var b = require("buffer").Buffer.alloc(44);
      fd = K.fs.openSync(p, "r");
      K.fs.readSync(fd, b, 0, 44, 0);
      var br = b[28] | (b[29] << 8) | (b[30] << 16) | (b[31] << 24);
      if (br > 0) return Math.max(0, (boyut - 44) / br);
    } catch (e) {
      K.log("[altyazı] wav süresi okunamadı: " + e.message);
    } finally {
      if (fd !== null) { try { K.fs.closeSync(fd); } catch (e2) {} }
    }
    return 0;
  }

  /* ---------------- Ses katmanları ---------------- */

  function renderTracks(ctx, force) {
    var card = el("cap-tracks-card");
    var box = el("cap-tracks");
    var list = (ctx && ctx.audioTracks) || [];
    var show = scope !== "clip" && ctx && ctx.hasSeq && list.length > 0;
    card.hidden = !show;
    if (!show) { lastTrackCount = -1; return; }
    if (!force && list.length === lastTrackCount) return; // her poll'da DOM'u yeniden kurma
    lastTrackCount = list.length;
    box.innerHTML = "";

    var TICK = '<svg viewBox="0 0 16 16"><path d="M3.5 8.5 L6.5 11.5 L12.5 4.5" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var DASH = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M5.6 8 h4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

    function chip(label, on, title, onClick, faded) {
      var b = document.createElement("button");
      b.type = "button";
      // "empty" DEĞİL: o genel bir sınıf (boş liste yazısı, padding:20px) ve çipi şişiriyordu
      b.className = "track-chip" + (on ? " on" : "") + (faded ? " bos" : "");
      b.title = title || "";
      b.innerHTML = (on ? TICK : DASH) + "<span></span>";
      b.querySelector("span").textContent = label;
      b.onclick = onClick;
      return b;
    }

    var allOn = list.every(function (t, i) { return trackSel[i] !== false; });
    box.appendChild(chip("Tümü", allOn, "Tüm katmanlar", function () {
      list.forEach(function (t, i) { trackSel[i] = !allOn; });
      renderTracks(ctx, true);
    }));

    list.forEach(function (t, i) {
      var on = trackSel[i] !== false;
      box.appendChild(chip(t.name, on,
        t.clips ? t.name + " — klip var" : t.name + " — boş katman",
        function () { trackSel[i] = !on; renderTracks(ctx, true); },
        !t.clips));
    });
  }

  /* ---------------- Ana akış ---------------- */

  /*
   * opts.ornek (yalnız rehberin "Örnekte dene" adımı): { wav, mp3, lang, offset, sure }
   * Hazır 16 kHz mono WAV doğrudan yerel motora, MP3 buluta gider: ffmpeg ön
   * denetimi, kapsam/ses dışa aktarımı atlanır; #cap-lang ve kayıtlı tercih
   * değişmez. Tıklama işleyicisi MouseEvent geçirdiği için opts.ornek ayrıca sınanır.
   */
  async function go(opts) {
    if (busy) return false;
    // tıkla gelen çağrı (opts = click olayı): İptal'e çift tıkın ikinci tıkı / düğme yeniden belirir belirmez
    // gelen tık yeni iş açmasın (yeni iş ses dışa aktarımında İptal'i kilitler). Rehberin { ornek } çağrısı geçer.
    if (K.baslatTikiGecerli && !K.baslatTikiGecerli(opts, baslatAcilis)) return false;
    var ornek = (opts && opts.ornek && opts.ornek.wav) ? opts.ornek : null;
    // Yapay zekâ köprüsü (mcpOlustur): { mcp: {} } — köprü upsell AÇMAZ; nedenini buraya yazar
    var mcpBilgi = (!ornek && opts && opts.mcp && typeof opts.mcp === "object") ? opts.mcp : null;
    var ctx = KApp.ctx();
    var clip = ctx.sel;
    if (!ornek && scope === "clip" && !clip) { status("Önce timeline'da bir klip seç.", "warn"); return false; }
    /*
     * Çevrimdışı İngilizce (-tr; Pro, 3 deneme hakkı): yerel motor ve model (Small / Large) kapıdan
     * ÖNCE denetlenir, deneme boşa kurulmasın; hak yalnız transkript başarıyla bitince düşer.
     * Rehberin örnek klibi hiç çevrilmez. DTW (Hassas kelime zamanlaması) ücretsiz, kapısız.
     */
    var cevirEn = !ornek && cevrimdisiCeviriSecili();
    if (cevirEn) {
      var ceviriEngeli = cevrimdisiCeviriEngeli();
      if (ceviriEngeli) { status(ceviriEngeli, "warn"); KApp.toast(ceviriEngeli, "warn", 8000); return false; }
      // Köprü: etkileşimsiz kapı. Hak varsa deneme kurulur (aşağıdaki kapı upsell'siz geçer, hak yalnız
      // başarıda düşer); yoksa iş başlamaz ve köprü pro_gerekli döner
      if (mcpBilgi && typeof Pro !== "undefined" && Pro.izinVar) {
        var cevirIzni = Pro.izinVar("offlineTranslate");
        if (!cevirIzni.ok) {
          mcpBilgi.hata = "pro_gerekli";
          mcpBilgi.mesaj = "Offline English translation is selected in the Captions tab and needs Suflo Pro (no free trial credits left). Turn it off in the panel or upgrade.";
          return false;
        }
        if (cevirIzni.deneme && Pro.denemeBaslat) Pro.denemeBaslat("offlineTranslate");
      }
      if (typeof Pro !== "undefined" && !Pro.gate("offlineTranslate", { deneme: true, yeniden: function () { go(); } })) return false;
    }
    var dtwIste = !ornek && dtwSecili();
    var cevrildi = false;
    var basarili = false;
    /*
     * 3.4 adım 8: yeni belgenin sekansı (sekans kapsamında dışa aktarımın sekansı) ve sesin alındığı andaki kesim kaydı:
     * o ana dek uygulanmış kesimler sesin içinde zaten var, belgeye bir daha uygulanmaz. Sıra sesi Premiere'den aldıktan
     * SONRA okunur (KS_exportAudio / KS_getSelectedClips dönünce): ExtendScript çağrıları sırayla çalışır, Otomatik
     * Kesim'in o sırada süren KS_applyCuts'ı dışa aktarımdan önce biter ve kaydı (kesimKaydet) dönüşünde hemen yazılır —
     * işin başında okunsaydı kesilmiş kurgunun belgesi kesimden önceki sayılır, aynı kesim ona ikinci kez önerilirdi.
     */
    var isSekansId = ornek ? (ornekSekansId || String(ctx.sequenceId || "")) : String(ctx.sequenceId || "");
    var isSira = kesimSayac;
    // senkron doğrulama (Gelişmiş ayarlar, varsayılan açık); rehberin hazır örnek klibi hariç
    var senkronIste = !ornek && senkronDogrulaAcik();
    var senkronSesler = [], senkronAtlama = "";
    // toplu işte sese bakılmadan atlanan klipler (SUI.KISA anahtarları: hiz / ters / ffmpeg / analizYok): rapor satırı söyler
    var senkronAtlananKlip = [], senkronKlipler = [];
    // tek klibin transkripti önbelleğe yazıldıysa sese yaslanmış kelime zamanları da oraya eklenir (gövde v3)
    var onbYazildi = false, onbMeta = null;
    // önceki belgenin raporu yeni iş sürerken görünmesin (iş başarısız olursa belge kalır; girdisi ve Ctrl+Z'si de)
    if (el("cap-senkron-rapor")) el("cap-senkron-rapor").hidden = true;
    busy = true;
    // İptal jetonu ve geçici satırlar bu işe ait; finally ikisini de bırakır
    aktifIptal = K.iptalJetonu ? K.iptalJetonu() : null;
    canliBaslat();
    setBusy(true);
    // Köprü: iş artık gerçekten başladı (bu noktadan önceki her dönüş bir ret: pro_gerekli, klip yok…);
    // köprü iş kimliğini ancak şimdi verir
    if (mcpBilgi && typeof mcpBilgi.basladi === "function") { try { mcpBilgi.basladi(); } catch (eB) {} }
    /*
     * Ekranda duzenlenmis is varken yeni transkript uretmek TEK korumasiz
     * yikici yoldu: undo yigini temizlenip taslak da eziliyordu. importSrt
     * kalibi buraya da uygulanir — eski dokuman simdiden yakalanir, asagida
     * yigina itilir; kullanici Ctrl+Z ile geri donebilir.
     */
    var oncekiIs = segments.length
      ? durumAl("yeni transkript")
      : null;
    // Ekrandaki belgenin dili: iş başarısız olur ya da "Vazgeç" seçilirse belge kalır, dili de kalsın
    // (stil büyük harfi "BİR", Viral anlar/çeviri dili, SRT paketi adı ona bakar)
    var belgeDili = algilananDil, yeniBelge = false;
    algilananDil = "";
    var tempFiles = [];
    // İptal / Vazgeç / yalnız etiket uyarısı: iş bitince (setBusy → refreshButton) silinmesin
    var sonUyari = "";
    try {
      /*
       * ffmpeg'i EN BASTA hazirla. Sekans kapsaminda ses disa aktarimi dakikalar
       * suruyor; kontrolu sonraya birakmak, kullanicinin bes dakika bekleyip
       * "ffmpeg bulunamadi" duymasi demekti. Kurulum gerekiyorsa simdi olsun.
       */
      // Rehberin örnek klibi hazır WAV/MP3 ile gelir: ffmpeg gerekmez (ilk altyazı
      // 141 MB'lık ffmpeg indirmesini beklemesin)
      if (!ornek && !(await K.findFfmpeg())) {
        status("ffmpeg kuruluyor… (bir kerelik, ses dönüştürme için gerekli)");
        try {
          // İptal ffmpeg indirmesini keser (.part korunur; sonraki deneme kaldığı yerden devam eder)
          await KEngine.installFfmpeg(function (m) { status(m); }, aktifIptal);
          await K.findFfmpeg(true);
        } catch (eFF) {
          if (eFF && eFF.iptal) throw eFF;
          throw new Error("ffmpeg kurulamadı: " + (eFF && eFF.message ? eFF.message : eFF) +
            " — Ayarlar > ffmpeg bölümünden elle bir yol gösterebilirsin.");
        }
      }

      // Kullanici motor secmez: Suflo yerel rota hazirsa WAV, degilse bulut icin
      // sikistirilmis ses hazirlar. Yerel hata verirse transcribeSuflo kendi MP3
      // yedegini olusturup guvenli rotaya gecer.
      var useLocal = localEngineReady();
      var audioSrc, seqOffset, durHint;
      var motorSecenek = null;

      var speedFactor = 1;
      var sesSonu = 0;       // sesin sekanstaki sonu: satır modunda son satır bunun ötesine uzamaz
      var batchClips = null; // coklu klip: [clip, ...] — tek klipte null kalir
      if (ornek) {
        // ornek dosyalari ayar klasorunde kalici: tempFiles'a EKLENMEZ (silinmesin)
        audioSrc = ornek.wav;
        seqOffset = Number(ornek.offset) || 0;
        durHint = Number(ornek.sure) || wavDuration(ornek.wav) || 15;
        sesSonu = seqOffset + durHint;
        motorSecenek = { dil: ornek.lang || "tr", bulutSes: ornek.mp3 || "" };
      } else if (scope === "clip") {
        iptalDenetle();
        var sc = await K.call("KS_getSelectedClips");
        isSira = kesimSayac;   // klip konumları bu andaki kurgudan
        iptalDenetle();
        if (sc.ok && sc.clips && sc.clips.length > 1) {
          if (typeof Pro !== "undefined" && !Pro.isPro()) {                   // Pro: toplu klip
            // köprü upsell açmaz: yalnız ilk klip, sonuçta söylenir
            if (mcpBilgi) mcpBilgi.topluAtlandi = sc.clips.length - 1;
            else Pro.gate("batch");
            clip = sc.clips[0];                               // ilk kliple devam et
          } else {
            batchClips = sc.clips;
          }
        } else if (sc.ok && sc.clips && sc.clips.length === 1) {
          clip = sc.clips[0];
        }
        if (batchClips) {
          // coklu klip: her klip ayri islenir, asagida birlestirilir
          audioSrc = null;
          batchClips.forEach(function (b) { if (Number(b.clipEnd) > sesSonu) sesSonu = Number(b.clipEnd); });
        } else {
          seqOffset = clip.clipStart;
          durHint = clip.dur;
          sesSonu = Number(clip.clipEnd) || 0;
          // hiz degistirilmis klipte kaynak suresi != timeline suresi; damgalari olcekle
          var tlDur = clip.clipEnd - clip.clipStart;
          if (clip.dur > 0 && tlDur > 0) speedFactor = tlDur / clip.dur;
          status("Ses çıkarılıyor…");
          audioSrc = await convertAudio(clip.mediaPath, {
            wav: useLocal, ss: clip.inPoint, t: clip.dur, durHint: durHint, iptal: aktifIptal
          });
          tempFiles.push(audioSrc);
        }
      } else {
        // katman seçimi: hepsi seçiliyse host'a filtre gönderme
        var trackArg = null;
        var at = ctx.audioTracks || [];
        if (at.length) {
          var enabled = [];
          at.forEach(function (t, i) { if (trackSel[i] !== false) enabled.push(i); });
          if (enabled.length === 0) throw new Error("En az bir ses katmanı seç.");
          if (enabled.length < at.length) trackArg = enabled;
        }
        status(scope === "inout" ? "In → Out sesi dışa aktarılıyor…" : "Sequence sesi dışa aktarılıyor…");
        iptalDenetle();
        // KS_exportAudio senkron ExtendScript: yarıda kesilemez, o sırada İptal kapalı (ipucu nedenini söyler)
        iptalKilidi(true);
        var ex;
        try {
          // Uzun sekanslarda dışa aktarım dakikalar sürebilir: varsayılan zaman aşımını uzat
          ex = await K.call("KS_exportAudio",
            { scope: scope, epr: bundledEpr(), tracks: trackArg }, 3600000);
        } finally {
          iptalKilidi(false);
        }
        isSira = kesimSayac;   // dışa aktarılan ses bu andaki kurgudan (önünde sıradaki KS_applyCuts kaydedildi)
        if (ex && ex.ok && ex.wav) tempFiles.push(ex.wav);
        iptalDenetle();
        if (!ex.ok) throw new Error(ex.error);
        if (ex.seqId) isSekansId = String(ex.seqId);   // sesi gerçekten dışa aktarılan sekans (bağlam bayat olabilir)
        seqOffset = ex.offset;
        durHint = wavDuration(ex.wav);
        if (durHint > 0) sesSonu = (Number(seqOffset) || 0) + durHint;
        status("Ses hazırlanıyor…");
        audioSrc = await convertAudio(ex.wav, { wav: useLocal, durHint: durHint, iptal: aktifIptal });
        tempFiles.push(audioSrc);
      }

      // "l42" karakter, "c42x2" 2 satır, "w3" kelime, "k1"/"kc" kelime-zamanli; "auto" kadraja göre çözülür
      var lenVal = uzunlukDegeri();
      // Kelime kelime / birikimli modlar UCRETSIZDIR (Samet karari, 20 Agu 2026)
      var karaoke = /^k/.test(lenVal);
      var mapped = [];

      if (batchClips) {
        // toplu islem: klipler sirayla; biri patlarsa digerleri devam eder
        var failed = [];
        // sessiz klip: bir kez sorulur; "Vazgeç" sessiz klipleri atlar, digerleri devam eder
        var sessizKarar = {}, sessizAtlanan = [];
        for (var bi = 0; bi < batchClips.length; bi++) {
          iptalDenetle();               // klipler arasında: İptal sonraki klibe geçmez
          var bc = batchClips[bi];
          var tag = "Klip " + (bi + 1) + "/" + batchClips.length + " (" + bc.name + "): ";
          var ba = null;
          var bTl = bc.clipEnd - bc.clipStart;
          var bf = (bc.dur > 0 && bTl > 0) ? bTl / bc.dur : 1;
          try {
            status(tag + "ses çıkarılıyor…");
            ba = await convertAudio(bc.mediaPath, {
              wav: useLocal, ss: bc.inPoint, t: bc.dur, durHint: bc.dur, iptal: aktifIptal
            });
            tempFiles.push(ba);
            var bDevam = await sessizDenetim(ba, { klip: true, karar: sessizKarar, etiket: bc.name, toplu: { sira: bi + 1, toplam: batchClips.length } });
            iptalDenetle();
            if (!bDevam) {
              sessizAtlanan.push(bc.name);
              continue;
            }
            status(tag + "transkribe ediliyor…");
            // canlı satırlar: bu klibin ofseti ve hızı (nihai eşlemeyle aynı), durum satırında klip etiketi
            if (canliIs) { canliIs.parca = bi; canliIs.ofset = bc.clipStart; canliIs.carpan = bf; canliIs.onEk = tag; }
            var bSecenek = { cevir: cevirEn, dtw: dtwIste };
            var bRaw = await transcribeSuflo(ba, bc.dur, karaoke, tempFiles, bSecenek);
            if (bSecenek.cevrildi) cevrildi = true;
            iptalDenetle();
            // satırlar ve ölçülmüş kelimeleri aynı eşlemeyle sekans zamanına
            WW.zamanEsle(bRaw, bc.clipStart, bf).forEach(function (s) {
              if (!s.text) return;
              var m = { start: s.start, end: s.end, text: s.text, confidence: s.confidence };
              if (s.words && s.words.length) m.words = s.words;
              mapped.push(m);
            });
            senkronKlipler.push(bc);
            // senkron doğrulama: klibin geçici sesi (finally siler) şimdi analiz edilir. Hızı değişmiş klipte ses ekseni
            // timeline'a doğrusal oturmaz: atlanır. İptal burada kalan klipleri de durdurur (toplu işin İptal'i gibi).
            if (senkronIste) {
              var bEngel = senkronHizEngeli(bc, bf);
              if (!bEngel) {
                status(tag + "ses dalgası analiz ediliyor…");
                var bKay = await senkronSesiAnaliz(ba, bc.clipStart, bc.dur, { media: bc.mediaPath, inPoint: bc.inPoint, dur: bc.dur }, tag + "ses dalgası analiz ediliyor…");
                iptalDenetle();
                if (bKay) senkronSesler.push(bKay);
                else {
                  if (senkronSonNeden === "ffmpeg") senkronAtlama = SUI.ATLANDI.ffmpeg;
                  senkronAtlananKlip.push(senkronSonNeden === "ffmpeg" ? "ffmpeg" : "analizYok");
                }
              } else {
                senkronAtlama = bEngel;
                senkronAtlananKlip.push(bEngel === SENKRON_TERS ? "ters" : "hiz");
              }
            }
          } catch (eB) {
            if (eB && eB.iptal) throw eB;   // İptal: kalan klipler işlenmez, yarım sonuç uygulanmaz
            failed.push(bc.name);
            K.log("toplu islem atladi [" + bc.name + "]: " + eB.message);
          } finally {
            // klip biter bitmez WAV'ini sil: 20 kliplik toplu iste disk sismesin
            // (yol tempFiles'ta da durur; sondaki toplu silme yokluga aldirmaz)
            if (ba) { try { K.fs.unlinkSync(ba); } catch (eT) {} }
          }
        }
        // tüm klipler sessiz ve "Vazgeç": hata değil
        if (mapped.length === 0 && sessizAtlanan.length === batchClips.length) throw vazgecHatasi();
        if (sessizAtlanan.length) KApp.toast(sessizAtlanan.length + " sessiz klip atlandı: " + sessizAtlanan.join(", ").slice(0, 100), "warn");
        if (mapped.length === 0) throw new Error("Hiçbir klipten konuşma alınamadı.");
        if (failed.length) KApp.toast(failed.length + " klip atlandı: " + failed.join(", ").slice(0, 100), "bad");
        mapped.sort(function (a, b) { return a.start - b.start; });
        // zamanda üst üste binen klipler (iki mikrofon izi): kartın hangi klibin sesine ait olduğu zamandan bilinemez,
        // biri ötekinin sesine yaslanırdı. Doğrulama yapılmaz, kartlar motorun zamanıyla kalır, rapor nedenini söyler
        if (senkronIste && senkronOrtusmeVar(senkronKlipler)) {
          senkronSesler = []; senkronAtlananKlip = [];
          senkronAtlama = SUI.ATLANDI.ortusenKlip;
        }
      } else {
        // sessiz ses: motor (ve bulut yüklemesi) çalışmadan önce sor; rehberin örnek klibi hariç
        // (soru açıkken İptal: soru "Vazgeç" gibi kapanır; catch jetona bakıp "İptal edildi" der)
        iptalDenetle();
        if (!ornek && !(await sessizDenetim(audioSrc, { klip: scope === "clip" }))) throw vazgecHatasi();
        iptalDenetle();
        status("Suflo Altyazı Motoru dinliyor…");
        // canlı satırlar: nihai eşlemeyle aynı ofset ve hız (WW.zamanEsle(raw, seqOffset, speedFactor))
        if (canliIs) { canliIs.parca = 0; canliIs.ofset = Number(seqOffset) || 0; canliIs.carpan = speedFactor; canliIs.onEk = ""; }
        /*
         * Önbellek: tek klip, "altyazi" etiketiyle. Yerel motor satır modunda da ölçülmüş
         * kelime yazdığı için satır ve kelime modu AYNI girdiyi paylaşır. Dolgu ipucu yok:
         * Konuşmadan kes dolgu ipucuyla ister ve bu girdiyi KULLANMAZ (transcript-cache.js
         * istemler: ipucusuz turda Whisper dolgu seslerini çoğu zaman yazmaz). Kelime zamanı
         * olmayan sonuç (bulut satır modu) yazılmaz: kelime bekleyen araçları bozardı.
         */
        // Çevrimdışı İngilizce transkript önbelleğe yazılmaz: anahtar kaynak dili taşır, Konuşmadan kes
        // İngilizce kelimeleri kaynak dil sanırdı
        onbMeta = (!ornek && !cevirEn && scope === "clip" && clip) ? onbellekMeta(clip, el("cap-lang").value || "auto", "altyazi") : null;
        var rotaSecenek = motorSecenek || {};
        rotaSecenek.cevir = cevirEn;
        rotaSecenek.dtw = dtwIste;
        var raw = await transcribeSuflo(audioSrc, durHint, karaoke, tempFiles, rotaSecenek);
        if (rotaSecenek.cevrildi) cevrildi = true;
        iptalDenetle();               // İptal'den sonra gelen sonuç önbelleğe de belgeye de yazılmaz
        var kelimeZamanli = karaoke || WW.kelimeVar(raw);
        if (onbMeta && rotaSecenek.motor) onbMeta.engine = rotaSecenek.motor;   // gerçekten yazan rota
        if (onbMeta && kelimeZamanli && rotaSecenek.motor && raw.length && transcriptCache()) {
          onbYazildi = transcriptCache().put(onbMeta, { segments: raw, lang: algilananDil || el("cap-lang").value || "" }) === true;
        }

        // satırlar ve ölçülmüş kelimeleri aynı eşlemeyle (klip başı + hız) sekans zamanına
        mapped = WW.zamanEsle(raw, seqOffset, speedFactor).map(function (s) {
          var m = { start: s.start, end: s.end, text: s.text, confidence: s.confidence };
          if (s.words && s.words.length) m.words = s.words;
          return m;
        }).filter(function (s) { return s.text; });
      }

      iptalDenetle();
      // nihai satırlar geldi: geçici satırlar gider (yerlerini düzenlenebilir satırlar alır)
      canliBitir();
      // Satir kurma tek yerde (caption-text.js): rehberin hazir ornek transkripti de
      // ayni yolu kullanir, iki cikti hic ayrismaz
      var kurulan;
      try { kurulan = CT.segmentleriKur(mapped, lenVal, kurSecenekleri(sesSonu)); }
      catch (eKur) {
        if (eKur && eKur.ayrinti) K.log("karaoke HATA: " + eKur.ayrinti);
        throw eKur;
      }
      /*
       * Tek klip / sekans: senkron doğrulamanın sesi belge DEĞİŞMEDEN önce analiz edilir. Analiz (ffmpeg + zarf) uzun
       * klipte saniyeler sürer; belge atandıktan sonra beklenseydi ekranda eski belgenin satırları düzenlenebilir kalır,
       * yazılanlar yeni transkripte gider, Ctrl+Z eski belgeyi geri getirip yeni klibin sesine yaslardı. Geçici ses
       * (finally siler) hâlâ duruyor; analiz belgeyi kullanmaz. Toplu iş her klibin sesini döngüde analiz etti.
       */
      if (senkronIste && !batchClips && audioSrc && kurulan.segments.length) {
        // sekans / In-Out kapsamında ses karışımdır (iç içe sekanslar dahil): klibin hızına bakılmaz
        var tekEngel = senkronHizEngeli(scope === "clip" ? clip : null, speedFactor);
        if (!tekEngel) {
          status("Ses dalgasıyla senkron doğrulanıyor…");
          var tekKay = await senkronSesiAnaliz(audioSrc, Number(seqOffset) || 0, durHint,
            scope === "clip" && clip ? { media: clip.mediaPath, inPoint: clip.inPoint, dur: clip.dur } : null, "Ses dalgasıyla senkron doğrulanıyor…");
          if (tekKay) senkronSesler.push(tekKay);
          else if (senkronSonNeden === "ffmpeg") senkronAtlama = SUI.ATLANDI.ffmpeg;
          status("");
        } else senkronAtlama = tekEngel;
        // İptal burada transkripti düşürmez: senkronIsSonu "doğrulama iptal edildi" der, belge motorun zamanıyla kalır
      }
      segments = kurulan.segments;
      segmentsMode = kurulan.mode;
      // Çevrimdışı İngilizce: belge dili "en" (büyük harf kuralı, kalite, SRT paketi, .en.srt). İşaret
      // satırlarda taşınır: geri al, taslak ve Shorts kaydı onu satırlarla birlikte saklar
      if (cevrildi) {
        segments.forEach(function (sg) { sg.cikisDili = "en"; });
        algilananDil = "en";
      }
      applyGlossary(segments);
      if (segments.length === 0) {
        // Eski dokumana geri don: ekrandaki satirlar ile bellek ayrismasin,
        // bos dizi bir sonraki taslak yazimiyla kayitli isi de silmesin.
        if (oncekiIs) durumYukle(oncekiIs); else segments = [];
        // Yalnız ses etiketi vardı ([Müzik], alkış): filtre bilerek attı; hata değil, ayara yönlendiren uyarı
        if (yalnizEtiketMi(mapped, lenVal)) {
          var eEt = new Error(YALNIZ_ETIKET);
          eEt.uyari = true;
          throw eEt;
        }
        throw new Error("Konuşma bulunamadı.");
      }
      yeniBelge = true;          // ekranda artık yeni transkript: dili algılanan dil
      belgeBagla(isSekansId, isSira, null);
      if (oncekiIs) {
        undoStack.push(oncekiIs);
        if (undoStack.length > UNDO_MAX) undoStack.shift();
        redoStack.length = 0;
      } else {
        undoStack.length = 0;
        redoStack.length = 0;
      }
      refreshUndoUI();
      savePrefs();

      status("");
      // ekranda taze iş var: eski taslak teklifi artık geçersiz — örnek klip hariç
      // (örnek taslak sayılmaz; kurtarılmamış iş "Kurtar" ile hâlâ geri gelebilsin)
      ornekBelge = !!ornek;
      if (!ornek) hideRestore();
      clearRevert();             // yeni doküman — eski çevirinin orijinalleri buraya ait değil
      shortsYuklenen = "";       // yeni transkript (basariyla geldi): artik Shorts kaydi degil, normal taslak
      uygulaEtiketiniSifirla();  // yeni transkript: uygula düğmesi normal haline dönsün
      /*
       * Senkron doğrulama: kelime / kart zamanları ses dalgasına oturtulur (js/senkron.js). Ses, motorun duyduğu geçici
       * dosyadan okunur (finally silmeden önce). İptal ya da hata transkripti bozmaz: doğrulama atlanır, rapor nedenini
       * söyler. Düzeltme tek geri al adımıdır ("sese yaslama"), rapordaki "Geri al" onu geri alır.
       */
      if (senkronIste) {
        var yaslamaOncesi = segments;
        senkronIsSonu(senkronSesler, senkronAtlama, senkronAtlananKlip);
        if (onbYazildi) senkronOnbellegeYaz(onbMeta, yaslamaOncesi, Number(seqOffset) || 0);
      }
      el("cap-result").hidden = false;
      el("cap-result-info").textContent = segments.length + " satır · düzenleyip uygula";
      render();
      // Uzun bir transkripsiyon bitti: kullanıcı hiçbir şeye dokunmasa da taslak diskte olsun
      saveDraftNow();
      if (cevrildi) KApp.toast(segments.length + " altyazı satırı hazır · İngilizce (çevrimdışı)", "good");
      else KApp.toast(segments.length + " altyazı satırı hazır", "good");
      basarili = true;
      // deneme: yalnız başarıda (boş transkript, İptal ya da hata hak yemez)
      if (cevirEn && typeof Pro !== "undefined" && Pro.denemeHarca) Pro.denemeHarca("offlineTranslate", KApp.toast);
    } catch (e) {
      if (!yeniBelge) algilananDil = belgeDili;  // önceki belge ekranda kaldı: dili de onun
      // İptal: hata değil. Ekrandaki belge, taslak ve geri al yığını olduğu gibi kalır; yarım satır uygulanmaz
      if ((e && e.iptal) || (aktifIptal && aktifIptal.iptalEdildi)) {
        sonUyari = "İptal edildi.";
        status(sonUyari, "warn");
        K.log("[altyazı] is iptal edildi, gecici dosyalar siliniyor");
      }
      else if (e && (e.vazgecildi || e.uyari)) status(e.message, "warn");
      else status("✕ " + K.hataYardimi(e), "bad");
      if (!sonUyari && e && (e.vazgecildi || e.uyari)) sonUyari = e.message;
    } finally {
      tempFiles.forEach(function (f) { geciciSil(f); });
      canliBitir();
      aktifIptal = null;
      busy = false;
      setBusy(false);
      // refreshButton yalnız kırmızı hatayı korur; uyarı seçim değişene kadar ekranda kalsın
      if (sonUyari) status(sonUyari, "warn");
      belgeDegisti();   // 3.4 adım 8: iş sürerken gizlenen "Altyazıyı yeni kurguya uyarla" yeniden değerlendirilsin
    }
    if (basarili) sonucBildir({ kaynak: ornek ? "ornek" : "go", satir: segments.length });
    return basarili;
  }

  /* ---------------- Senkron doğrulama (ses dalgası) ---------------- */

  var SENKRON_HIZ = "Hızı değiştirilmiş klipte senkron doğrulama yapılmadı";
  var SENKRON_TERS = "Ters oynatılan klipte senkron doğrulama yapılmadı";
  var SENKRON_IC_SEKANS = "İç içe sekans klibinin sesi doğrudan okunamıyor: altyazıyı Sekans kapsamında oluştur, dışa aktarılan karışım sese yaslanır.";
  /*
   * Klibin ses ekseni timeline'a doğrusal (1:1) oturmuyorsa senkron doğrulama yapılmaz, nedeni döner ("" = engel yok):
   * ters oynatma (host isSpeedReversed), Premiere'in bildirdiği hız (getSpeed) ya da timeline / kaynak süre oranı
   * (zaman yeniden eşleme ve hız / süre değişikliği bunu bozar). Alanları olmayan eski host yanıtında yalnız oran.
   */
  function senkronHizEngeli(c, oran) {
    if (c && c.reversed === true) return SENKRON_TERS;
    var hz = c ? Number(c.speed) : NaN;
    if (isFinite(hz) && hz > 0 && Math.abs(hz - 1) > 0.002) return SENKRON_HIZ;
    var r = Number(oran);
    if (isFinite(r) && r > 0 && Math.abs(r - 1) >= 0.002) return SENKRON_HIZ;
    return "";
  }
  // toplu işin klipleri timeline'da 50 ms'den fazla üst üste biniyor mu (bitişik klipler binmez)
  function senkronOrtusmeVar(klipler) {
    var l = (klipler || []).filter(function (c) { return c && isFinite(Number(c.clipStart)) && isFinite(Number(c.clipEnd)); })
      .slice().sort(function (a, b) { return Number(a.clipStart) - Number(b.clipStart); });
    var enSon = -Infinity;
    for (var i = 0; i < l.length; i++) {
      if (Number(l[i].clipStart) < enSon - 0.05) return true;
      enSon = Math.max(enSon, Number(l[i].clipEnd));
    }
    return false;
  }
  function senkronDogrulaAcik() {
    try { return K.settings().senkronDogrula !== false; } catch (e) { return true; }
  }
  // sekansın kare hızı (kart giriş / çıkışı kareye oturur); bilinmiyorsa 0: yalnız milisaniye
  function senkronFps() {
    try {
      var c = KApp.ctx() || {};
      if (Number(c.fps) > 0) return Number(c.fps);
      if (Number(c.frame) > 0) return 1 / Number(c.frame);
    } catch (e) {}
    return 0;
  }
  /*
   * Satır modlarında kart en az kullanıcının en kısa ekran süresi kadar kalır (Ayarlar › Altyazı, 0,8 sn; satır kurucu
   * kartı oraya uzatmıştı, yaslama onu "son kelime + kuyruk"a kısaltıp okunurluğu bozmasın). Kelime kelime / birikimli
   * modda motorun 300 ms'i (kart kelimenin kendisi).
   */
  function senkronAyari() {
    if (segmentsMode === "k1" || segmentsMode === "kc") return {};
    var v = 0.8;
    try { var m = Number(K.settings().altyaziMinSure); if (isFinite(m) && m >= 0) v = m; } catch (e) {}
    return { minKartMs: Math.max(1, Math.round(v * 1000)) };
  }
  /*
   * Aynı belgenin aynı aralığı yeniden analiz edildiyse eskisi düşer. "Aynı aralık": kesişim kısa olanın yarısından
   * fazla — bitişik toplu kliplerde analiz süresi 10 ms'ye yukarı yuvarlandığından aralıklar birkaç ms kesişir, o
   * klipler birbirini silmez. Sınır (6) yalnız BAŞKA belgelerin seslerine uygulanır (en eskisi önce düşer): toplu işte
   * 20 klip seçildiyse belgenin 20 sesi de kalır, yoksa Hepsini sese yasla / şerit ilk kliplerde "ses yok" derdi.
   */
  function senkronKaynakEkle(k) {
    if (!k) return;
    senkronKaynaklar = senkronKaynaklar.filter(function (x) {
      if (x.belge !== k.belge) return true;
      var kesisim = Math.min(x.son, k.son) - Math.max(x.bas, k.bas);
      return !(kesisim > 0.5 * Math.min(x.son - x.bas, k.son - k.bas));
    });
    senkronKaynaklar.push(k);
    for (var i = 0; senkronKaynaklar.length > 6 && i < senkronKaynaklar.length;) {
      var x = senkronKaynaklar[i];
      if (x.belge !== senkronBelgeNo && x.belge !== k.belge) senkronKaynaklar.splice(i, 1);
      else i++;
    }
  }
  function senkronBelgeKaynaklari() {
    return senkronKaynaklar.filter(function (k) { return k.belge === senkronBelgeNo; });
  }
  /*
   * Ses analizi → sekans ekseninde kaynak (belge sonra atanır). Hiç fırlatmaz: ffmpeg yok, okuma hatası ya da İptal → null.
   * ozgun: { media, inPoint, dur } (klip / toplu klip): klibin KENDİ medyası kendi zaman ekseninde (ses-zarf ZAMAN_SUZGECI:
   * baştaki ses kayması ve PTS boşlukları dolar) analiz edilir ve normal önbelleğe girer — şeridin "analiz et"i aynı
   * analizi bulur. Motorun duyduğu geçici ses (yol) bu süzgeçten geçmez: akışın başlangıç kayması orada kaybolur, doğrulama
   * "zaten uyumlu" derdi; o yüzden yalnız ozgun yokken (sekans / In-Out karışımı) ve önbelleğe yazılmadan kullanılır.
   */
  // durumMetni: uzun seste ilerleme ("… %42") durum satırına; verilmezse sessiz
  async function senkronSesiAnaliz(yol, t0, sure, ozgun, durumMetni) {
    senkronSonNeden = "";
    var medyadan = !!(ozgun && ozgun.media);
    if (!SZ || !SUI || !(yol || medyadan)) return null;
    try {
      var ilerle = typeof durumMetni === "string" && durumMetni ? function (oran) { status(durumMetni + " %" + Math.round(oran * 100)); } : null;
      var r = await SZ.sesZarfiCikar(medyadan
        ? { K: K, media: ozgun.media, inPoint: Number(ozgun.inPoint) || 0, dur: Number(ozgun.dur) || 0, iptal: aktifIptal, onIlerleme: ilerle }
        : { K: K, media: yol, inPoint: 0, dur: Number(sure) || 0, iptal: aktifIptal, onbellek: false, onIlerleme: ilerle });
      if (!r || r.iptal || !r.analiz) {
        if (r && r.neden) { senkronSonNeden = String(r.neden); K.log("[senkron] ses analizi yok: " + r.neden); }
        return null;
      }
      // sınır: sesin timeline sonu (klip sonu / dışa aktarılan sesin sonu); yaslanan kart çıkışı onu geçmez
      return SUI.kaynak(r.analiz, Number(t0) || 0, 0, (Number(t0) || 0) + (Number(sure) || 0));
    } catch (e) {
      K.log("[senkron] ses analizi hatası: " + (e && e.message ? e.message : e));
      return null;
    }
  }
  // go() sonu: analizler bu belgeye bağlanır ve hizalama uygulanır; olmadıysa rapor nedenini söyler
  // ekAtlama: toplu işte sese bakılmadan atlanan kliplerin SUI.KISA anahtarları (rapor "K klip doğrulanamadı" der)
  function senkronIsSonu(sesler, atlama, ekAtlama) {
    if (aktifIptal && aktifIptal.iptalEdildi) {
      senkronRaporGoster(null, "Senkron doğrulama iptal edildi: zamanlar motorun verdiği gibi");
      return;
    }
    sesler.forEach(function (k) { k.belge = senkronBelgeNo; senkronKaynakEkle(k); });
    if (!sesler.length) {
      senkronRaporGoster(null, atlama || SUI && SUI.ATLANDI.analizYok || "");
      return;
    }
    senkronUygula("sese yaslama", ekAtlama);
  }
  /*
   * Transkript önbelleği (gövde v3): motorun zamanı kalır, "altyazi" girdisinin kelimelerine sese yaslanmış zaman eklenir
   * (girdiyi okuyacak araçlar için). Konuşmadan kes bu girdiyi OKUMAZ: dolgu ipucuyla kendi "dolgu" girdisini ister
   * (js/transcript-cache.js istemler). Yaslama yapılmadıysa (aynı belge) yazılmaz. ofs: klibin timeline başı (kaynak
   * zamanı = sekans zamanı − ofs; hızı değişmiş klipte doğrulama zaten yapılmaz).
   * Kelime kelime / birikimli modda (k1 / kc) kartın kelimesi yoktur ve kart zamanı GÖSTERİM zamanıdır (ön pay, kuyruk,
   * en kısa ekran süresi, sonraki kartta kesilme): önbelleğe kelimenin kendisi yazılır — her kart tek kelimeli kart olarak
   * sese ayrıca yaslanır, kelimenin yaslanmış sınırı alınır.
   */
  function senkronOnbellegeYaz(meta, once, ofs) {
    try {
      var c = transcriptCache();
      if (!c || !c.senkronYaz || !meta || !SUI || !SUI.eslesmeCikar || once === segments) return -1;
      var sonra = segments;
      var kelimesiz = once.length && once.every(function (s) { return !(s && s.words && s.words.length); });
      if (kelimesiz) {
        once = once.map(function (s) { return { start: s.start, end: s.end, text: s.text, words: [{ start: s.start, end: s.end, text: s.text }] }; });
        sonra = SUI.hepsiniYasla(once, senkronBelgeKaynaklari(), { belge: senkronBelgeNo, ayar: senkronAyari() }).segments;
      }
      var n = c.senkronYaz(meta, SUI.eslesmeCikar(once, sonra, ofs));
      if (n > 0) K.log("[senkron] önbellek: " + n + " kelimenin sese yaslanmış zamanı yazıldı");
      return n;
    } catch (e) { return -1; }
  }
  /*
   * Belgenin bütün kartlarını sesine yaslar (tek geri al adımı). Değişiklik yoksa anlık görüntü alınmaz.
   * Döner: SUI.hepsiniYasla sonucu.
   */
  function senkronUygula(etiket, ekAtlama) {
    var r = SUI.hepsiniYasla(segments, senkronBelgeKaynaklari(), { belge: senkronBelgeNo, fps: senkronFps(), ayar: senkronAyari() });
    if (ekAtlama && ekAtlama.length) r.rapor.ekAtlama = ekAtlama.slice();
    if (JSON.stringify(r.segments) !== JSON.stringify(segments)) {
      snapshot(etiket);
      senkronGeriGirdisi = undoStack[undoStack.length - 1];
      segments = r.segments;
    } else senkronGeriGirdisi = null;
    senkronRaporGoster(r.rapor);
    return r;
  }
  function senkronRaporGoster(rapor, metin) {
    var kutu = el("cap-senkron-rapor"), yazi = el("cap-senkron-rapor-metin");
    if (!kutu || !yazi) return;
    var m = rapor && SUI ? SUI.raporMetni(rapor) : { metin: metin || "", ayrinti: "", ton: "uyari" };
    yazi.textContent = m.metin;
    kutu.title = m.ayrinti || "";
    kutu.setAttribute("data-ton", m.ton);
    kutu.hidden = !m.metin;
    senkronRaporBelge = senkronBelgeNo;
    senkronGeriDurumu();
  }
  function senkronRaporGizle() {
    var kutu = el("cap-senkron-rapor");
    if (kutu) kutu.hidden = true;
    senkronGeriGirdisi = null;
  }
  // refreshUndoUI'dan: rapor yalnız kendi belgesinde görünür; "Geri al" yalnız yığının tepesi doğrulamanın girdisiyken
  function senkronGeriDurumu() {
    var kutu = el("cap-senkron-rapor");
    if (kutu && !kutu.hidden && senkronRaporBelge !== senkronBelgeNo) kutu.hidden = true;
    var g = el("cap-senkron-geri");
    if (g) g.hidden = !(senkronGeriGirdisi && undoStack.length && undoStack[undoStack.length - 1] === senkronGeriGirdisi);
    var dg = el("cap-dalga-geri");
    if (dg) dg.disabled = !undoStack.length;
  }
  function senkronGeriAl() {
    if (!(senkronGeriGirdisi && undoStack[undoStack.length - 1] === senkronGeriGirdisi)) return;
    // Yinele düzeltmeyi geri getirirse rapor satırı da geri gelsin (yoksa "geri alındı" der, ekran yaslı olur)
    var y0 = el("cap-senkron-rapor-metin"), k0 = el("cap-senkron-rapor");
    var once = { metin: y0 ? y0.textContent : "", title: k0 ? k0.title : "", ton: k0 ? k0.getAttribute("data-ton") : "", etiket: senkronGeriGirdisi.etiket };
    senkronGeriGirdisi = null;
    undo();
    once.st = redoStack[redoStack.length - 1];
    senkronYineleGirdisi = once;
    var yazi = el("cap-senkron-rapor-metin");
    if (yazi) yazi.textContent = "Senkron düzeltmesi geri alındı";
    var kutu = el("cap-senkron-rapor");
    if (kutu) { kutu.title = ""; kutu.setAttribute("data-ton", "bilgi"); }
    senkronGeriDurumu();
  }
  // Editörün "Hepsini sese yasla"sı: belgenin sesi yoksa önce seçili klibin sesi analiz edilir
  async function senkronHepsiniYasla() {
    if (busy || senkronAnalizde || !SUI || !segments.length) return;
    if (!senkronBelgeKaynaklari().length && !(await senkronSecilenKlibiAnaliz())) return;
    var r = senkronUygula("sese yaslama");
    render();
    saveDraftNow();
    var m = SUI.raporMetni(r.rapor);
    KApp.toast(m.metin, m.ton === "iyi" ? "good" : "warn", 7000);
  }
  /*
   * Kaynağı olmayan belge (taslaktan kurtarılan, SRT, kesimden sonra uyarlanan): timeline'da seçili klibin sesi analiz
   * edilir, klibin timeline başı t0 olur. Hızı değişmiş klip reddedilir. Döner: kaynak | null.
   */
  async function senkronSecilenKlibiAnaliz() {
    if (senkronAnalizde || busy || !SZ || !SUI) return null;
    senkronAnalizde = true;
    var belge = senkronBelgeNo, yuzdeYazildi = false;
    // uzun klip: şeritteki düğme analiz sürerken İptal olur (js/senkron-ui.js), durum satırı yüzdeyi gösterir
    senkronAnalizIptal = K.iptalJetonu ? K.iptalJetonu() : null;
    if (senkronSerit) senkronSerit.ciz();
    try {
      var sc = await K.call("KS_getSelectedClips");
      var c = sc && sc.ok && sc.clips && sc.clips[0];
      if (!c && sc && sc.ok && Number(sc.nested) > 0) { KApp.toast(SENKRON_IC_SEKANS, "warn", 9000); return null; }
      // After Effects'te klipSekli (js/ae-plan.js) nedeni söyler: kompozisyon yok, Time Remap, ters, ön kompozisyon, ses yok
      if (!c || !c.mediaPath) {
        KApp.toast((sc && sc.ok === false && sc.error) || (K.hostKodu && K.hostKodu() === "AEFT" ? "Önce kompozisyonda altyazının ait olduğu katmanı seç." :
          "Önce timeline'da altyazının ait olduğu klibi seç."), "warn");
        return null;
      }
      var tl = Number(c.clipEnd) - Number(c.clipStart);
      var engel = senkronHizEngeli(c, Number(c.dur) > 0 && tl > 0 ? tl / Number(c.dur) : 1);
      if (engel) { KApp.toast(engel + ".", "warn"); return null; }
      var r = await SZ.sesZarfiCikar({ K: K, media: c.mediaPath, inPoint: Number(c.inPoint) || 0, dur: Number(c.dur) || 0,
        iptal: senkronAnalizIptal || undefined, onIlerleme: function (oran) { yuzdeYazildi = true; status("Ses dalgası analiz ediliyor… %" + Math.round(oran * 100)); } });
      if (r && r.iptal) { KApp.toast("Ses dalgası analizi iptal edildi.", "warn"); return null; }
      if (!r || !r.analiz) {
        if (r && r.neden) K.log("[senkron] klip sesi okunamadı: " + r.neden);
        KApp.toast(r && r.neden === "ffmpeg" ? "Ses dalgası için ffmpeg gerekli: Ayarlar › ffmpeg." : "Klibin sesi okunamadı.", "bad");
        return null;
      }
      if (belge !== senkronBelgeNo) return null;   // analiz sürerken belge değişti
      var k = SUI.kaynak(r.analiz, Number(c.clipStart) || 0, belge, Number(c.clipEnd));
      senkronKaynakEkle(k);
      return k;
    } catch (e) {
      KApp.toast("Klibin sesi okunamadı.", "bad");
      K.log("[senkron] analiz hatası: " + (e && e.message ? e.message : e));
      return null;
    } finally {
      senkronAnalizde = false;
      senkronAnalizIptal = null;
      if (yuzdeYazildi) status("");
      if (senkronSerit) senkronSerit.ciz();
    }
  }
  function senkronAnaliziIptalEt() { if (senkronAnalizIptal && senkronAnalizIptal.iptal) senkronAnalizIptal.iptal(); }
  // Şeritte sınır taşındı: ilk adımda anlık görüntü (tek Ctrl+Z bütün sürüklemeyi / tuş dizisini geri alır)
  function senkronSinirDegisti(ci, seg, b) {
    if (!segments[ci]) return;
    b = b || {};
    if (b.ilk) snapshot(b.etiket || "dalga ince ayarı");
    segments[ci] = seg;   // şerit kendini yeniden çizer (js/senkron-ui.js tasi)
    var row = el("cap-segments") && el("cap-segments").querySelector('.seg[data-i="' + ci + '"]');
    var zaman = row && row.querySelector(".seg-time");
    if (zaman) zaman.textContent = tc(seg.start, false).slice(3, 8) + "–" + tc(seg.end, false).slice(3, 8);
    if (b.bitti) {
      if (senkronRenderSaat) clearTimeout(senkronRenderSaat);
      senkronRenderSaat = setTimeout(function () { senkronRenderSaat = null; render(); }, 250);
      saveDraftSoon();
    }
  }
  // "Dinle": playhead kartın başına, Premiere oynatır; kart bitince durur. Oynatma işlevi yoksa playhead yine oradadır.
  async function senkronDinle(ci) {
    var s = segments[ci];
    if (!s) return;
    if (senkronDinleSaat) { clearTimeout(senkronDinleSaat); senkronDinleSaat = null; }
    var r = await K.call("KS_oynat", { sec: Number(s.start) || 0 }, 8000);
    if (!r || !r.ok) { KApp.toast((r && r.error) || "Premiere yanıt vermedi.", "bad"); return; }
    if (!r.oynadi) { KApp.toast("Playhead kartın başında: oynatmak için Premiere'de boşluk tuşuna bas.", "warn", 6000); return; }
    var sure = Math.max(0.3, Number(s.end) - Number(s.start)) + 0.25;
    senkronDinleSaat = setTimeout(function () { senkronDinleSaat = null; K.call("KS_oynatDurdur", {}, 8000); }, Math.round(sure * 1000));
  }
  // Şeridin "Seçili klibin sesini analiz et"i: seçili klip şeridin kartını kapsamıyorsa (başka klip seçili) bunu söyler;
  // yoksa analiz başarılı olur ama şerit "analiz edilmedi" demeyi sürdürürdü
  async function senkronSeritAnalizEt() {
    var k = await senkronSecilenKlibiAnaliz();
    var ci = selectedSegment >= 0 && selectedSegment < segments.length ? selectedSegment : 0, seg = segments[ci];
    if (k && seg && !SUI.kaynakBul([k], k.belge, Number(seg.start)))
      KApp.toast("Seçili klip #" + (ci + 1) + " altyazısını içermiyor: o kartın klibini seçip yeniden dene.", "warn", 7000);
    return k;
  }
  function senkronSeritKur() {
    if (!SUI || !el("cap-dalga")) return;
    senkronSerit = SUI.serit({
      belge: document,
      segments: function () { return segments; },
      secili: function () { return selectedSegment; },
      kaynak: function (seg) { return SUI.kaynakBul(senkronKaynaklar, senkronBelgeNo, Number(seg.start)); },
      fps: senkronFps,
      ae: function () { return !!(K.hostKodu && K.hostKodu() === "AEFT"); },
      degistir: senkronSinirDegisti,
      dinle: senkronDinle,
      hepsiniYasla: senkronHepsiniYasla,
      geriAl: undo,
      geriAlVar: function () { return undoStack.length > 0; },
      analizEt: senkronSeritAnalizEt,
      analizSuruyor: function () { return senkronAnalizde || busy; },
      analizIptal: senkronAnaliziIptalEt,
      analizIptalVar: function () { return !!senkronAnalizIptal; },
      // tutamak odaktayken oklar / Home / End Premiere'e gitmesin (tüm ilgiler js/arac-ara.js'te birleşir)
      tusTut: function (tut) {
        var AA = window.SufloAracAra;
        if (AA && typeof AA.tusIlgisiAyarla === "function") AA.tusIlgisiAyarla("dalga", tut ? SUI.tusIlgisi(!!(K && K.MAC)) : "");
      }
    });
    var cb = el("cap-senkron");
    if (cb) {
      cb.checked = senkronDogrulaAcik();
      cb.addEventListener("change", function () { K.settings().senkronDogrula = !!cb.checked; K.saveSettings(); });
    }
    if (el("cap-senkron-geri")) el("cap-senkron-geri").addEventListener("click", senkronGeriAl);
    window.addEventListener("resize", function () { if (senkronSerit && segments.length) senkronSerit.ciz(); });
  }
  // Kartın uyarı işaretine tıklayınca: kart seçilir, şerit onu gösterir ve ilk sınır odaklanır
  function senkronKartaGit(i) {
    selectedSegment = i;
    var box = el("cap-segments");
    if (box) {
      Array.prototype.forEach.call(box.querySelectorAll(".seg.selected"), function (x) { x.classList.remove("selected"); });
      var row = box.querySelector('.seg[data-i="' + i + '"]');
      if (row) row.classList.add("selected");
    }
    if (!senkronSerit) return;
    senkronSerit.ciz();
    var kok = el("cap-dalga");
    if (kok && kok.scrollIntoView) { try { kok.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    var ilk = el("cap-dalga-tutamaklar") && el("cap-dalga-tutamaklar").querySelector(".dalga-tutamak");
    if (ilk && ilk.focus) ilk.focus();
  }

  /* ---------------- 3.4 adım 8: kesimden sonra altyazıyı yeni kurguya uyarla ---------------- */

  function kesimEsleModulu() { return window.SufloKesimEsle || null; }

  // Ekrandaki belgeyi bir sekansa bağla. sira: belge bu kesim kaydına kadar güncel. kesimAdi: null ya da (kesimden sonra
  // uyarlanan / aktarılan belgede) o sekansın adı
  function belgeBagla(sekansId, sira, kesimAdi) {
    belgeSekansId = sekansId ? String(sekansId) : "";
    belgeSira = Number(sira) || 0;
    belgeKesimAdi = typeof kesimAdi === "string" ? kesimAdi : null;
    // yeni belge (transkript, SRT, kesimden sonra uyarlama…): önceki belgenin ses analizi bu zamanlara ait değil
    senkronBelgeNo = ++senkronBelgeSayac;
    senkronRaporGizle();
    belgeDegisti();
  }
  // Kesim kartlarındaki "Altyazıyı yeni kurguya uyarla" satırı (js/kesim-altyazi.js) belge değişince tazelenir
  function belgeDegisti() {
    try { document.dispatchEvent(new CustomEvent("suflo:altyazi-belge")); } catch (e) {}
  }

  /*
   * Otomatik Kesim / Konuşmadan kes: başarılı KS_applyCuts'ın kaydı (SufloKesimEsle.uyarlamaPlani çıktısı). Döner:
   * kaydın sırası (0: kaydedilmedi). Kayıtlar oturumluk (panel yeniden açılınca boşalır). Kesimleriyle en çok 40 kayıt
   * tutulur; daha eskisi silinmez, kesimleri atılmış bir yer tutucuya iner (atildi): yolu ondan geçen belgeye eksik bir
   * zincir sessizce uygulanmaz ("eksik"). Yer tutucular da 1000'i aşınca en eskisi unutulur (unutulanSira).
   */
  function kesimKaydet(k) {
    if (!k || !k.kaynak || !k.hedef || !k.cuts || !k.cuts.length || (k.mod !== "ripple" && k.mod !== "gap")) return 0;
    var kayit = { sira: ++kesimSayac, kaynak: String(k.kaynak), hedef: String(k.hedef), hedefAd: String(k.hedefAd || ""),
      mod: k.mod, cuts: k.cuts, kare: Number(k.kare) || 0, imza: String(k.imza || "") };
    if (typeof k.izOnce === "string" && k.izOnce) kayit.izOnce = k.izOnce;
    if (typeof k.izSonra === "string" && k.izSonra) kayit.izSonra = k.izSonra;
    if (k.eksik) kayit.eksik = true;
    kesimKayitlari.push(kayit);
    var tam = 0;
    for (var i = kesimKayitlari.length - 1; i >= 0; i--) {
      var x = kesimKayitlari[i];
      if (x.atildi) continue;
      if (++tam <= KESIM_KAYIT_SINIRI) continue;
      var yer = { sira: x.sira, kaynak: x.kaynak, hedef: x.hedef, hedefAd: x.hedefAd, mod: x.mod, cuts: [], kare: 0, imza: "", atildi: true };
      if (x.izOnce) yer.izOnce = x.izOnce;
      if (x.izSonra) yer.izSonra = x.izSonra;
      kesimKayitlari[i] = yer;
    }
    while (kesimKayitlari.length > KESIM_YER_TUTUCU_SINIRI) unutulanSira = Math.max(unutulanSira, kesimKayitlari.shift().sira);
    return kayit.sira;
  }

  /*
   * Ekrandaki belge hedef sekansın bugünkü kurgusuna uyarlanabilir mi? { ok, adim, satir, izli? } ya da { ok: false,
   * neden }: "yok" (modül / hedef yok), "mesgul" (transkripsiyon sürüyor), "bos", "sekans" (belge başka sekansın ya da
   * sekansı bilinmiyor), "guncel" (belge zaten bu kurguda), "eksik" (yoldaki bir kesim kısmen uygulandı ya da artık
   * hatırlanmıyor). Yol host'un kurgu izleriyle uzlaştırılır (Premiere'de geri alınıp yeniden uygulanan kesim bir kez);
   * izli: yolun sonunun izi var — uygulamadan önce taze izle denetlenebilir (KS_kurguIzi).
   */
  function kurguYolu(hedef) {
    hedef = String(hedef || "");
    var M = kesimEsleModulu();
    if (!M || !hedef) return { ok: false, neden: "yok" };
    if (busy) return { ok: false, neden: "mesgul" };
    if (!segments.length) return { ok: false, neden: "bos" };
    if (!belgeSekansId) return { ok: false, neden: "sekans" };
    var yol = M.yolBul(kesimKayitlari, { sekansId: belgeSekansId, sira: belgeSira }, hedef);
    if (!yol) return { ok: false, neden: "sekans" };
    if (yol.length && belgeSira < unutulanSira) return { ok: false, neden: "eksik" };
    var uz = M.yolUzlastir(yol);
    if (!uz.yol.length) return { ok: false, neden: "guncel" };
    if (uz.eksik) return { ok: false, neden: "eksik" };
    var d = { ok: true, adim: uz.yol.length, satir: segments.length, yol: uz.yol, uz: uz };
    if (uz.sonIz) d.izli = true;
    return d;
  }
  /*
   * Shorts belgesi (ayarlar.shortsAltyazi[eskiId]) kesilmiş kopyaya uyarlanırken kopyanın Shorts kaydı: özgün kaydın
   * kopyası (adı, aralığı), satırlarını hemen ardından shortsKaydiGuncelle yazar. Özgün kayıt artık yoksa (30 kayıt
   * sınırı) boş kayıt açılır. viral.js'teki gibi en yeni 30 kayıt tutulur. Döner: yeniId (shortsYuklenen olur).
   */
  function shortsKaydiKopyala(eskiId, yeniId) {
    var s = K.settings();
    var harita = s.shortsAltyazi || {};
    var kayit = harita[eskiId] ? JSON.parse(JSON.stringify(harita[eskiId])) : { ad: "", mod: segmentsMode, segs: [] };
    kayit.ts = Date.now();
    harita[yeniId] = kayit;
    var anahtarlar = Object.keys(harita).sort(function (x, y) { return (harita[y].ts || 0) - (harita[x].ts || 0); });
    anahtarlar.slice(30).forEach(function (k) { if (k !== yeniId) delete harita[k]; });
    s.shortsAltyazi = harita;
    return yeniId;
  }

  function kurguDurumu(hedef) {
    var d = kurguYolu(hedef);
    if (!d.ok) return d;
    var o = { ok: true, adim: d.adim, satir: d.satir };
    if (d.izli) o.izli = true;
    return o;
  }

  /*
   * Belgeyi hedef sekansın kurgusuna uyarla: yoldaki kesimler sırayla (SufloKesimEsle.zincirEsle), TEK geri alma adımı,
   * taslak güncellenir. Belge hedefe bağlanır; Shorts belgesi kopyaya geçince kopyanın kendi Shorts kaydına yazılır
   * (shortsKaydiKopyala: ana videonun taslağı ezilmez), rehber örneğinin belgesi kopyanın örneği olur.
   * o.guncelIz (KS_kurguIzi'nin taze izi) verilirse yol bugünkü kurguyla denetlenir (SufloKesimEsle.izliYol): sondaki
   * kesim Premiere'de geri alındıysa yalnız kalan önek; hepsi geri alındıysa { neden: "geriAlma" }; kurgu hiçbir
   * duruma uymuyorsa { neden: "degisti" } (kullanıcı "Yine de uyarla" derse o.guncelIz'siz yeniden çağrılır).
   * Kelime kelime / birikimli belgede kesilen kelime cue'su kelime kuralıyla düşer (segmentsMode → kelimeModu).
   */
  function kurguyaUyarla(hedef, o) {
    o = o || {};
    var d = kurguYolu(hedef);
    if (!d.ok) return d;
    var yol = d.yol;
    if (typeof o.guncelIz === "string" && o.guncelIz) {
      var iy = kesimEsleModulu().izliYol(d.uz, String(hedef), o.guncelIz);
      if (iy.durum === "guncel") return { ok: false, neden: "geriAlma" };
      if (iy.durum === "degisti") return { ok: false, neden: "degisti" };
      yol = iy.yol;
    }
    var ayar = CL.uzunlukAyari(uzunlukDegeri());
    var r = kesimEsleModulu().zincirEsle(segments, yol, { maxChars: ayar.maxChars || 42, kelimeModu: segmentsMode, dil: kirilimDili() });
    cancelDraft();
    snapshot("kesimden sonra uyarlama");
    var son = yol[yol.length - 1];
    segments = r.cues;
    belgeBagla(son.hedef, son.sira, son.hedefAd || "");
    // Shorts belgesi kopyaya geçti: özgün Shorts'un kaydı (kesilmemiş kurgusu) değişmez, kopya kendi kaydını alır ve
    // taslak oraya yazılır — Shorts satırları ana videonun taslağını (writeDraft → K.saveDraft) asla ezmez
    if (shortsYuklenen && shortsYuklenen !== belgeSekansId) {
      shortsYuklenen = shortsKaydiKopyala(shortsYuklenen, belgeSekansId);
      try { shortsDugmesi(KApp.ctx()); } catch (eS) {}
    }
    if (ornekBelge) ornekSekansId = belgeSekansId;
    el("cap-result").hidden = false;
    render();
    el("cap-result-info").textContent = segments.length + " satır · yeni kurguya uyarlandı";
    saveDraftNow();
    return { ok: true, satir: segments.length, dusen: r.dusen, kirpilan: r.kirpilan, adim: yol.length };
  }

  /*
   * Doğrudan uyarlama: bu kesimler seqId sekansına uygulandı (o.hedef: açılan kopya; o.kare, o.hedefAd). Belge o
   * sekansınsa yeni kurguya taşınır; aynı kesim (aynı imza) ikinci kez uygulanmaz.
   */
  function esleKesim(cuts, mod, seqId, o) {
    o = o || {};
    var M = kesimEsleModulu();
    if (!M) return { ok: false, neden: "yok" };
    if (mod !== "ripple" && mod !== "gap") return { ok: false, neden: "mod" };
    var kaynak = String(seqId || "");
    var hedef = String(o.hedef || kaynak);
    if (!kaynak) return { ok: false, neden: "sekans" };
    var im = M.imza(cuts, mod, o.kare);
    var kayitli = kesimKayitlari.some(function (k) { return k.kaynak === kaynak && k.hedef === hedef && k.imza === im; });
    if (!kayitli) kesimKaydet({ kaynak: kaynak, hedef: hedef, hedefAd: o.hedefAd, mod: mod, cuts: M.kesimleriDuzenle(cuts), kare: o.kare, imza: im });
    return kurguyaUyarla(hedef);
  }

  /*
   * Kelime listesinden yeni belge (Konuşmadan kes › Altyazıya aktar): satırlar mevcut satır kurucuyla (Satır uzunluğu
   * seçimi, CT.segmentleriKur). o: { sekansId, sira (kelimelerin eşlendiği kesim kaydı), sekansAd, dil, sonSinir }.
   * Ekranda iş varsa anlık görüntü: Ctrl+Z geri getirir.
   */
  function yukleKelimeler(words, o) {
    o = o || {};
    if (busy) return { ok: false, neden: "mesgul" };
    var M = kesimEsleModulu();
    var liste = (words || []).filter(function (w) { return w && isFinite(Number(w.start)) && String(w.text == null ? "" : w.text).trim(); });
    if (!liste.length || !M) return { ok: false, neden: "bos" };
    var kurulan;
    try { kurulan = CT.segmentleriKur(M.kelimelerdenSegment(liste), uzunlukDegeri(), kurSecenekleri(o.sonSinir)); }
    catch (eKur) { return { ok: false, neden: "kur", hata: eKur && eKur.message ? eKur.message : String(eKur) }; }
    if (!kurulan.segments.length) return { ok: false, neden: "bos" };
    cancelDraft();
    if (segments.length) snapshot("Konuşmadan kes aktarımı");
    else { undoStack.length = 0; redoStack.length = 0; }
    shortsYuklenen = "";
    ornekBelge = false;
    segments = kurulan.segments;
    segmentsMode = kurulan.mode;
    applyGlossary(segments);
    algilananDil = dilKodu(o.dil);
    belgeBagla(o.sekansId, Number(o.sira) || kesimSayac, typeof o.sekansAd === "string" ? o.sekansAd : "");
    clearRevert();
    hideRestore();
    uygulaEtiketiniSifirla();
    el("cap-result").hidden = false;
    render();
    el("cap-result-info").textContent = segments.length + " satır · Konuşmadan kes'ten";
    refreshUndoUI();
    renderHistory();
    saveDraftNow();
    return { ok: true, satir: segments.length };
  }

  /*
   * Başarılı transkript dinleyicileri (rehber: "ilk altyazı" adımı). Dinleyici
   * hatası altyazı akışını bozmasın diye her biri ayrı sarılır.
   */
  var sonucDinleyiciler = [];
  function onSonuc(fn) { if (typeof fn === "function") sonucDinleyiciler.push(fn); }
  function sonucBildir(bilgi) {
    sonucDinleyiciler.forEach(function (fn) {
      try { fn(bilgi); } catch (e) { K.log("[altyazı] sonuç dinleyicisi: " + (e && e.message ? e.message : e)); }
    });
  }

  /*
   * Rehberin hazır örnek transkripti (motor ya da anahtar henüz yokken): go() ile
   * AYNI satır kurma yolu (CT.segmentleriKur) ve aynı anlık görüntü/geri al akışı.
   *   veri: SufloOnboarding.ornekKelimeleri() çıktısı { lang, words, segments }
   *   offset: klibin sekanstaki başlangıcı (sn)
   *   sure (isteğe bağlı): örnek klibin süresi (sn); son satır klibin sonunu aşmaz
   */
  function ornekYukle(veri, offset, sure) {
    if (busy || !veri || !window.SufloOnboarding) return false;
    var lenVal = uzunlukDegeri();
    var girdi = window.SufloOnboarding.ornekGirdisi(veri, lenVal, offset);
    if (!girdi.length) return false;
    var ornekSonu = Number(sure) > 0 ? (Number(offset) || 0) + Number(sure) : 0;
    var kurulan = CT.segmentleriKur(girdi, lenVal, kurSecenekleri(ornekSonu));
    if (!kurulan.segments.length) return false;
    // Ekranda iş varsa üzerine yazmadan önce anlık görüntü: Ctrl+Z geri getirir
    // (anlık görüntü Shorts bayrağını taşır: sıfırlama ONDAN sonra)
    if (segments.length) snapshot("örnek transkript");
    else { undoStack.length = 0; redoStack.length = 0; }
    shortsYuklenen = "";
    segments = kurulan.segments;
    segmentsMode = kurulan.mode;
    applyGlossary(segments);
    algilananDil = veri.lang || "tr";
    belgeBagla(ornekSekansId || String(KApp.ctx().sequenceId || ""), kesimSayac, null);
    ornekBelge = true;         // taslak yazılmaz, "Kurtar" teklifi gizlenmez
    clearRevert();
    uygulaEtiketiniSifirla();
    el("cap-result").hidden = false;
    render();                                            // önce render, sonra etiket (render eziyor)
    el("cap-result-info").textContent = segments.length + " satır · örnek transkript";
    refreshUndoUI();
    renderHistory();
    saveDraftNow();
    sonucBildir({ kaynak: "ornekYukle", satir: segments.length });
    return true;
  }

  function setBusy(b) {
    el("cap-go").classList.toggle("busy", b);
    if (b) el("cap-go").disabled = true;
    el("cap-progress").hidden = !b;
    // iş sürerken "Altyazı oluştur" yerine "İptal"
    var iptal = el("cap-cancel");
    if (iptal) {
      el("cap-go").hidden = b;
      iptal.hidden = !b;
      iptal.disabled = false;
      iptal.title = IPTAL_IPUCU;
    }
    iptalAcilis = b ? Date.now() : 0;
    baslatAcilis = b ? 0 : Date.now();
    if (!b) refreshButton();
    if (typeof SufloAltyaziAkis !== "undefined" && SufloAltyaziAkis.guncelle) SufloAltyaziAkis.guncelle({ uretiliyor: !!b });
  }

  /* ---------------- Segment düzenleme ---------------- */

  function qualityOptions() {
    // "auto" kadraja göre çözülür: kalite sınırları satırların kurulduğu bütçeyle aynı
    var len = el("cap-maxlen") ? uzunlukDegeri() : "l42";
    var mc = /^[cl](\d+)(?:x(\d))?$/.exec(len);
    return {
      lang: (ceviriDili && ceviriVar() ? ceviriDili : "") || (cevrimdisiEn() ? "en" : "") || (el("cap-lang") && el("cap-lang").value) || algilananDil || arayuzDili(),
      maxChars: mc ? Number(mc[1]) : 42,
      maxLines: mc && mc[2] ? Number(mc[2]) : 1,
      wordMode: /^k/.test(len) || segmentsMode === "k1" || segmentsMode === "kc"
    };
  }

  function qualityReport() {
    if (!window.SufloCaptionQuality) return { rows: [], total: segments.length, words: 0, flagged: 0, avgCps: 0, score: 0, bad: 0, warn: 0 };
    return window.SufloCaptionQuality.analyze(segments, qualityOptions());
  }

  function updateQualityUI(report) {
    report = report || qualityReport();
    var score = el("cap-quality-score");
    if (score) {
      score.className = "caption-quality-score " + (report.score >= 90 ? "good" : (report.score >= 72 ? "warn" : "bad"));
      var strong = score.querySelector("strong");
      if (strong) strong.textContent = String(report.score);
    }
    if (el("cap-stat-lines")) el("cap-stat-lines").textContent = String(report.total);
    if (el("cap-stat-flags")) el("cap-stat-flags").textContent = String(report.flagged);
    if (el("cap-stat-speed")) el("cap-stat-speed").textContent = report.avgCps.toFixed(1);
    if (el("cap-stat-words")) el("cap-stat-words").textContent = String(report.words);
    if (el("cap-quality-label")) {
      el("cap-quality-label").textContent = !report.flagged
        ? "Tüm satırlar okunabilirlik ve zamanlama kontrolünden geçti."
        : report.flagged + " satır gözden geçirilmeli · " + report.bad + " kritik, " + report.warn + " uyarı";
    }
    if (el("cap-result-info")) el("cap-result-info").textContent = report.total + " satır · kalite " + report.score + "/100";
  }

  function applyEditorFilters() {
    var box = el("cap-segments");
    if (!box) return;
    var oldEmpty = box.querySelector(".editor-filter-empty");
    if (oldEmpty) oldEmpty.remove();
    var q = CT.aramaKatla(editorQuery || "");
    var visible = 0;
    Array.prototype.forEach.call(box.querySelectorAll(".seg"), function (row) {
      var i = Number(row.dataset.i);
      var textMatches = !q || CT.aramaKatla(segments[i] && segments[i].text || "").indexOf(q) !== -1;
      var show = textMatches && (!editorOnlyIssues || row.classList.contains("flagged"));
      row.classList.toggle("filtered", !show);
      if (show) visible++;
    });
    if (!visible) {
      var empty = document.createElement("div");
      empty.className = "empty editor-filter-empty";
      empty.textContent = editorOnlyIssues ? "Kontrol gerektiren satır kalmadı." : "Aramana uyan altyazı bulunamadı.";
      box.appendChild(empty);
    }
  }

  function historyTime(ts) {
    if (!ts) return "";
    try { return new Date(ts).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" }); }
    catch (e) { return ""; }
  }

  function restoreHistory(index) {
    var st = undoStack[index];
    if (!st) return;
    redoStack.push(durumAl("geçmişten önce"));
    durumYukle(st);
    undoStack = undoStack.slice(0, index);
    render();
    refreshUndoUI();
    saveDraftNow();
    var menu = el("cap-history-menu");
    if (menu) menu.hidden = true;
    KApp.toast("Geçmiş sürüm geri getirildi", "good");
  }

  function renderHistory() {
    var menu = el("cap-history-menu");
    if (!menu) return;
    menu.innerHTML = "";
    if (!undoStack.length) {
      var empty = document.createElement("button");
      empty.type = "button";
      empty.disabled = true;
      empty.textContent = "Henüz düzenleme geçmişi yok";
      menu.appendChild(empty);
      return;
    }
    for (var i = undoStack.length - 1; i >= Math.max(0, undoStack.length - 12); i--) {
      (function (idx) {
        var st = undoStack[idx];
        var b = document.createElement("button");
        b.type = "button";
        var label = document.createElement("span");
        label.textContent = st.etiket || "Düzenleme";
        var time = document.createElement("small");
        time.textContent = historyTime(st.ts);
        b.appendChild(label); b.appendChild(time);
        b.onclick = function () { restoreHistory(idx); };
        menu.appendChild(b);
      })(i);
    }
  }

  function correctionFromEdit(before, after) {
    // *vurgu* eklemek/kaldirmak yazim duzeltmesi degildir: sozluge onerilmez
    var a = CT.stripEmphasis(String(before || "")).trim().split(/\s+/);
    var b = CT.stripEmphasis(String(after || "")).trim().split(/\s+/);
    if (a.length !== b.length || a.length > 40) return null;
    var changed = [];
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) changed.push({ from: a[i], to: b[i] });
    if (changed.length !== 1) return null;
    var clean = function (x) { return String(x || "").replace(/^[\s"'“”‘’([{]+|[\s"'“”‘’.,!?;:)}\]]+$/g, ""); };
    var out = { from: clean(changed[0].from), to: clean(changed[0].to) };
    return out.from && out.to && out.from !== out.to ? out : null;
  }

  function showLastCorrection(correction) {
    lastCorrection = correction;
    var b = el("cap-learn-last");
    if (!b) return;
    b.hidden = !correction;
    b.textContent = correction ? "Bu düzeltmeyi öğren: “" + correction.from + "” → “" + correction.to + "”" : "";
  }

  function learnLastCorrection() {
    if (!lastCorrection) return;
    var s = K.settings();
    s.glossary = (s.glossary || []).filter(function (r) { return r.from !== lastCorrection.from; });
    s.glossary.push({ from: lastCorrection.from, to: lastCorrection.to });
    K.saveSettings();
    if (el("set-glossary")) el("set-glossary").value = glossaryText();
    KApp.toast("Suflo öğrendi: " + lastCorrection.from + " → " + lastCorrection.to, "good");
    showLastCorrection(null);
  }

  function qualityAutoFix() {
    if (!segments.length || !window.SufloCaptionQuality) return;
    var next = window.SufloCaptionQuality.autoFix(segments, qualityOptions());
    applyGlossary(next);
    if (JSON.stringify(next) === JSON.stringify(segments)) {
      KApp.toast("Altyazı zaten nizami görünüyor", "good");
      return;
    }
    snapshot("nizami otomatik düzeltme");
    segments = next;
    render(); saveDraftNow();
    KApp.toast("Metin, satır uzunluğu ve zamanlama düzeltildi", "good");
  }

  /*
   * Otomatik emoji seçenekleri: düğmenin yanındaki iki küçük menü (yoğunluk: seyrek / orta / yoğun,
   * yer: satır sonu / tetikleyen kelimeden sonra); Ayarlar'da hatırlanır (otoEmojiYogunluk, otoEmojiYer).
   */
  var OTO_EMOJI_YOGUNLUK = ["seyrek", "orta", "yogun"];
  function otomatikEmojiSecenekleri() {
    var s = {};
    try { s = K.settings() || {}; } catch (e) { s = {}; }
    var y = el("cap-auto-emoji-yogunluk") ? el("cap-auto-emoji-yogunluk").value : s.otoEmojiYogunluk;
    var yer = el("cap-auto-emoji-yer") ? el("cap-auto-emoji-yer").value : s.otoEmojiYer;
    return { yogunluk: OTO_EMOJI_YOGUNLUK.indexOf(y) !== -1 ? y : "seyrek", yer: yer === "kelime" ? "kelime" : "son" };
  }
  function otomatikEmojiAyarlariniBagla() {
    var s = {};
    try { s = K.settings() || {}; } catch (e) { s = {}; }
    var yg = el("cap-auto-emoji-yogunluk"), yer = el("cap-auto-emoji-yer");
    if (yg) {
      yg.value = OTO_EMOJI_YOGUNLUK.indexOf(s.otoEmojiYogunluk) !== -1 ? s.otoEmojiYogunluk : "seyrek";
      yg.addEventListener("change", function () { K.settings().otoEmojiYogunluk = otomatikEmojiSecenekleri().yogunluk; K.saveSettings(); });
    }
    if (yer) {
      yer.value = s.otoEmojiYer === "kelime" ? "kelime" : "son";
      yer.addEventListener("change", function () { K.settings().otoEmojiYer = otomatikEmojiSecenekleri().yer; K.saveSettings(); });
    }
  }

  /*
   * Dolguları çıkar (editör düğmesi; Ayarlar › Altyazı'daki anahtar yeni transkriptlerde aynısını yapar):
   * ııı / eee / hmm / um gibi tek başına dolgu sözcükleri metinden ve ölçülmüş kelimelerden atılır,
   * *vurgu* korunur. Ctrl+Z ile geri alınır.
   */
  function dolgulariCikar() {
    if (!segments.length) return;
    var r = CT.dolgulariAt(segments, styleLocale() || algilananDil);
    if (!r.sayi) {
      KApp.toast("Altyazıda dolgu sesi (ııı, eee, hmm) bulunamadı", "warn");
      return;
    }
    snapshot("dolguları çıkar");
    segments = r.segments;
    render(); saveDraftNow();
    KApp.toast(r.sayi + " dolgu sesi çıkarıldı · Ctrl+Z ile geri al", "good");
  }

  // Anlamina gore satir sonlarina emoji: seyrek, tekrarsiz, Ctrl+Z ile geri alinir
  function otomatikEmoji() {
    if (!segments.length || !window.SufloAutoEmoji) return;
    var dil = (ceviriDili && ceviriVar() ? ceviriDili : "") || (cevrimdisiEn() ? "en" : "") || algilananDil || (el("cap-lang") && el("cap-lang").value) || arayuzDili();
    var sec = otomatikEmojiSecenekleri();
    var oneriler = window.SufloAutoEmoji.suggest(segments, { lang: dil === "en" ? "en" : "tr", yogunluk: sec.yogunluk });
    if (!oneriler.length) {
      KApp.toast("Emojiye uygun satır bulunamadı", "warn");
      return;
    }
    snapshot("otomatik emoji");
    oneriler.forEach(function (o) {
      var sg = segments[o.index], once = sg.text;
      sg.text = window.SufloAutoEmoji.yerlestir(sg.text, o.emoji, o.kelime, sec.yer);
      kelimeleriYenidenHizala(sg, once);
    });
    render(); saveDraftNow();
    KApp.toast(oneriler.length + " satıra emoji eklendi · beğenmezsen Ctrl+Z", "good");
  }

  /*
   * Otomatik anahtar kelime vurgusu: sayilar (birimiyle) ve satir basina en
   * anlamli tek kelime *isaretlenir*. Altyazi Efektleri bunlari vurgu renginde
   * cizer. Kelime modunda 6'li pencereler satir gibi degerlendirilir.
   */
  function otomatikVurgu() {
    if (!segments.length) return;
    if (segmentsMode === "kc") {
      KApp.toast("Birikimli karaoke modunda vurgu yok; Kelime ya da Satır modunu kullan.", "warn");
      return;
    }
    var yeni = segments.map(function (s) { return s.text; });
    if (segmentsMode === "k1" || segmentsMode === "w") {
      for (var b = 0; b < segments.length; b += 6) {
        var pencere = yeni.slice(b, b + 6);
        if (pencere.some(CT.hasEmphasis)) continue;
        var tekSozcuk = pencere.every(function (w) { return !/\s/.test(String(w).trim()); });
        if (!tekSozcuk) continue;
        var sonuc = CT.autoEmphasis(pencere.join(" ")).split(/\s+/);
        if (sonuc.length !== pencere.length) continue;
        // pencere genelindeki "*a b*" araligi kelime basina "*a*" "*b*" olur
        var maske = CT.emphasisMask(sonuc.join(" "));
        sonuc.forEach(function (w, k) {
          yeni[b + k] = maske[k] ? CT.toggleWord(CT.stripEmphasis(w), 0) : w;
        });
      }
    } else {
      yeni = yeni.map(function (t) { return CT.autoEmphasis(t); });
    }
    var n = 0;
    yeni.forEach(function (t, i) { if (t !== segments[i].text) n++; });
    if (!n) {
      KApp.toast("Vurgulanacak yeni kelime bulunamadı (işaretli satırlara dokunulmaz).", "warn");
      return;
    }
    snapshot("otomatik vurgu");
    yeni.forEach(function (t, i) { segments[i].text = t; });
    render(); saveDraftNow();
    KApp.toast(n + " " + (segmentsMode === "k1" || segmentsMode === "w" ? "kelime" : "satır") +
      " vurgulandı · Altyazı Efektlerinde vurgu renginde görünür · Ctrl+Z ile geri al", "good");
  }

  async function proofreadAll() {
    if (!segments.length) return;
    var cfg = chatConfig();
    if (!cfg) {
      if (window.KOnboarding) KOnboarding.anahtarIste("AI metin kontrolü");
      else KApp.toast("AI metin kontrolü için Ayarlar > Bulut yedeği bölümüne bir anahtar ekle.", "warn");
      return;
    }
    var btn = el("cap-proofread");
    btn.disabled = true;
    try {
      var refs = segments.slice();
      var originals = refs.map(function (s) { return s.text; });
      var corrected = [];
      var BATCH = 50;
      for (var i = 0; i < originals.length; i += BATCH) {
        // *vurgu* isaretleri ve satir kirilimi modele gitmez (dusurur ya da markdown ekler); donuste geri konur
        var chunk = originals.slice(i, i + BATCH).map(function (t) { return CL.duzMetin(CT.stripEmphasis(t)); });
        status("AI metin kontrolü… " + Math.min(i + BATCH, originals.length) + "/" + originals.length);
        var json = await chatCall(cfg, {
          model: cfg.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "You proofread subtitle lines. Fix only clear spelling, Turkish punctuation, capitalization and obvious speech-recognition errors. Preserve meaning, tone, slang, names, line order and line count. Never merge, split, censor or rewrite. Reply ONLY as JSON {\"lines\":[...]}, with exactly " + chunk.length + " strings." },
            { role: "user", content: "Language: " + ((ceviriDili && ceviriVar() ? ceviriDili : "") || (cevrimdisiEn() ? "en" : "") || (el("cap-lang") && el("cap-lang").value) || algilananDil || "auto") + "\nKnown correct terms: " + glossaryPrompt() + "\nLines:\n" + JSON.stringify(chunk) }
          ]
        });
        var content = json.choices && json.choices[0] && json.choices[0].message.content;
        var parsed = JSON.parse(content || "{}");
        if (!parsed.lines || parsed.lines.length !== chunk.length) throw new Error("Kontrol satır sayısı değişti; mevcut metin korunarak işlem durduruldu.");
        corrected = corrected.concat(parsed.lines);
      }
      corrected = corrected.map(function (text, i2) {
        var t = String(text || "").trim();
        if (!t) return originals[i2];
        var geri = CT.reapplyEmphasis(originals[i2], t);
        if (geri === null) return originals[i2];   // kelime sayisi degistiyse vurgu kaybolmasin
        // 2 satirlik altyazinin kirilimi (kelime sayisi ayniysa) ayni kelimenin arasina geri gelir
        return CL.satirKiriklariniKoru(originals[i2], geri);
      });
      var changed = 0;
      corrected.forEach(function (text, i2) { if (text !== originals[i2]) changed++; });
      if (!changed) { status(""); KApp.toast("AI kontrolü tamamlandı; açık bir yazım hatası bulunmadı", "good"); return; }
      snapshot("AI metin kontrolü");
      refs.forEach(function (s, i3) {
        var eskiMetin = s.text;
        s.text = String(corrected[i3] || s.text).trim() || s.text;
        kelimeleriMetinleDogrula(s, eskiMetin);
        s.proofread = true;
      });
      applyGlossary(segments);
      status(""); render(); saveDraftNow();
      KApp.toast(changed + " satır ikinci kontrolden geçirildi", "good");
    } catch (e) {
      status("✕ " + K.hataYardimi(e), "bad");
    } finally {
      btn.disabled = false;
    }
  }

  function tc(sec, comma) {
    if (sec < 0) sec = 0;
    // önce toplam ms'e yuvarla ki ,999 üstü kesirler saniyeye doğru devretsin
    var total = Math.round(sec * 1000);
    var h = Math.floor(total / 3600000);
    var m = Math.floor((total % 3600000) / 60000);
    var s = Math.floor((total % 60000) / 1000);
    var ms = total % 1000;
    function p(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
    return p(h, 2) + ":" + p(m, 2) + ":" + p(s, 2) + (comma ? "," : ".") + p(ms, 3);
  }

  function render() {
    ceviriDugmeleriniGuncelle();   // geri al/yinele/taslak sonrasi da satirlarla tutarli
    vurguKutusuDurumu();           // satır modunda ölçülmüş kelime varsa karaoke dolgusu seçilebilir
    // Gerçek satırlar geldiğinde/değiştiğinde önizleme de onlardan beslensin
    onizlemeCiz();
    var box = el("cap-segments");
    box.innerHTML = "";
    var report = qualityReport();
    var q = CT.aramaKatla(editorQuery || "");
    var visible = 0;
    segments.forEach(function (s, i) {
      var rowQuality = report.rows[i] || { issues: [], cps: 0, duration: Math.max(0, s.end - s.start), flagged: false, bad: false, confidence: s.confidence };
      var row = document.createElement("div");
      row.className = "seg" + (rowQuality.flagged ? " flagged" : "") + (rowQuality.bad ? " bad" : "") + (selectedSegment === i ? " selected" : "");
      row.dataset.i = String(i);
      var textMatches = !q || CT.aramaKatla(s.text || "").indexOf(q) !== -1;
      if (!textMatches || (editorOnlyIssues && !rowQuality.flagged)) row.classList.add("filtered");
      else visible++;
      row.onclick = function (ev) {
        if (ev.target && ev.target.tagName === "BUTTON") return;
        selectedSegment = i;
        Array.prototype.forEach.call(box.querySelectorAll(".seg.selected"), function (x) { x.classList.remove("selected"); });
        row.classList.add("selected");
        if (senkronSerit) senkronSerit.ciz();
      };

      var meta = document.createElement("div");
      meta.className = "seg-meta";
      var number = document.createElement("span");
      number.className = "seg-index";
      number.textContent = "#" + String(i + 1);

      /* zaman: tek tık → playhead, çift tık → elle düzenle */
      var t = document.createElement("button");
      t.className = "seg-time mono jump";
      t.textContent = tc(s.start, false).slice(3, 8) + "–" + tc(s.end, false).slice(3, 8);
      t.title = "Tık: playhead'i götür · Çift tık: zamanı düzenle";
      t.onclick = function () { K.call("KS_setPlayerPosition", { sec: s.start }); };
      t.ondblclick = function () { editTime(i, t); };
      meta.appendChild(number); meta.appendChild(t);
      // senkron doğrulamanın "emin değil" işareti: tıklayınca ses dalgası şeridi bu kartı gösterir
      if (s.senkronUyari) {
        var su = document.createElement("button");
        su.type = "button";
        su.className = "seg-senkron-uyari";
        su.textContent = "⚠";
        su.title = s.senkronUyari === "sessizlik" ? "Bir kelimesi sessizliğe düşüyor: zamanı ses dalgasında kontrol et"
          : "Ses dalgasıyla tam eşleşmedi: zamanı ses dalgasında kontrol et";
        su.setAttribute("aria-label", su.title);
        su.onclick = function () { senkronKartaGit(i); };
        meta.appendChild(su);
      }

      var textWrap = document.createElement("div");
      textWrap.className = "seg-text-wrap";
      var inp = document.createElement("textarea");
      inp.rows = 1;
      inp.value = s.text;
      inp.dataset.i = String(i);
      function fit() { inp.style.height = "auto"; inp.style.height = Math.min(90, Math.max(30, inp.scrollHeight)) + "px"; }
      // odaklanırken satırın ölçülmüş kelimeleri: her tuşta yeni metne bunlardan hizalanır (kayma birikmez)
      var odakKelimeleri = s.words || null;
      inp.onfocus = function () {
        inp.dataset.before = inp.value;
        odakKelimeleri = segments[i] && segments[i].words || null;
        var degisti = selectedSegment !== i;
        selectedSegment = i; row.classList.add("selected");
        if (degisti && senkronSerit) senkronSerit.ciz();
      };
      inp.oninput = function () {
        segments[i].text = inp.value;
        // Ölçülmüş kelimeler yeni metne hizalanır (caption-layout.js kelimeleriHizala, LCS): değişmeyen
        // kelime kendi zamanını korur, eklenen / değiştirilen kelime komşularının arasına yerleşir,
        // silinen düşer. Yalnız *vurgu* ya da satır kırılımı değiştiyse zamanlar aynen kalır.
        if (odakKelimeleri) {
          var hiza = CL.kelimeleriHizala(odakKelimeleri, inp.value, segments[i].start, segments[i].end, styleLocale() || algilananDil);
          if (hiza.length) segments[i].words = hiza; else delete segments[i].words;
        } else delete segments[i].words;
        fit();
        updateQualityUI(qualityReport());
        saveDraftSoon();
      };
      inp.onblur = function () {
        // metin gerçekten değiştiyse geri alınabilir olsun
        if (inp.dataset.before !== undefined && inp.dataset.before !== inp.value) {
          var correction = correctionFromEdit(inp.dataset.before, inp.value);
          var eski = JSON.parse(JSON.stringify(segments));
          eski[i].text = inp.dataset.before;
          // geri al, düzenleme öncesi ölçülmüş kelimeleri de geri getirir
          if (odakKelimeleri) eski[i].words = JSON.parse(JSON.stringify(odakKelimeleri));
          else delete eski[i].words;
          undoStack.push({ segs: JSON.stringify(eski), etiket: "metin düzenleme", mode: segmentsMode, cevir: ceviriDili, dil: algilananDil, shorts: shortsYuklenen, ts: Date.now() });
          if (undoStack.length > UNDO_MAX) undoStack.shift();
          redoStack.length = 0;
          refreshUndoUI();
          renderHistory();
          if (correction) showLastCorrection(correction);
          inp.dataset.before = inp.value;
          odakKelimeleri = segments[i] && segments[i].words || null;
        }
      };
      // Enter: bol · Shift+Enter: satir icinde alt satira gec (2 satirlik altyazi) · Alt+Enter: alta satir ekle
      // Ctrl+Enter: sonraki satira gec · Ctrl/Cmd+B: imlecteki kelimeyi (ya da secimi) *vurgula* / vurguyu kaldir
      inp.onkeydown = function (e) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "B")) {
          e.preventDefault();
          var sonuc = CT.toggleRange(inp.value, inp.selectionStart, inp.selectionEnd);
          if (sonuc.text !== inp.value) {
            inp.value = sonuc.text;
            inp.setSelectionRange(sonuc.caret, sonuc.caret);
            inp.oninput();
          }
          return;
        }
        if (e.key !== "Enter") return;
        e.preventDefault();
        if (e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) { satirKir(inp); return; }
        if (e.altKey) { insertAfter(i); return; }
        if (e.ctrlKey || e.metaKey) {
          var next = box.querySelector('textarea[data-i="' + String(i + 1) + '"]');
          if (next) { next.focus(); next.select(); }
          return;
        }
        splitAt(i, inp.selectionStart);
      };
      textWrap.appendChild(inp);
      setTimeout(fit, 0);

      var actions = document.createElement("div");
      actions.className = "seg-actions";
      var spl = document.createElement("button");
      spl.className = "seg-x";
      spl.textContent = "⤸";
      spl.title = "İmleçten böl (Enter)";
      spl.onclick = function () { splitAt(i, inp.selectionStart || Math.floor(inp.value.length / 2)); };

      var mrg = document.createElement("button");
      mrg.className = "seg-x";
      mrg.textContent = "⨝";
      mrg.title = "Sonraki satırla birleştir";
      if (i === segments.length - 1) mrg.style.visibility = "hidden";
      mrg.onclick = function () {
        var nx = segments[i + 1];
        if (!nx) return;
        snapshot("birleştirme");
        // ölçülmüş kelimeler zamanla birleşir (iki tarafta da varsa; boş metinli taraf kelimesiz)
        var birlesik = WW.birlestirKelimeler(segments[i], nx);
        if (birlesik) segments[i].words = birlesik; else delete segments[i].words;
        var origBirlesik = (segments[i].origWords && nx.origWords) ? segments[i].origWords.concat(nx.origWords) : null;
        if (origBirlesik) segments[i].origWords = origBirlesik; else delete segments[i].origWords;
        // çeviri öncesi metinleri de birleştir, yoksa "çeviriyi geri al" bu satırı atlar
        if (typeof segments[i].orig === "string" || typeof nx.orig === "string") {
          segments[i].orig = ((segments[i].orig || segments[i].text) + " " +
            (nx.orig || nx.text)).replace(/\s+/g, " ").trim();
        }
        segments[i].text = (segments[i].text + " " + nx.text).replace(/\s+/g, " ").trim();
        segments[i].end = nx.end;
        if (isFinite(Number(segments[i].confidence)) && isFinite(Number(nx.confidence))) {
          segments[i].confidence = (Number(segments[i].confidence) + Number(nx.confidence)) / 2;
        }
        segments.splice(i + 1, 1);
        render(); saveDraftSoon();
      };

      var del = document.createElement("button");
      del.className = "seg-x";
      del.textContent = "×";
      del.title = "Satırı sil";
      del.onclick = function () {
        snapshot("satır silme");
        segments.splice(i, 1);
        render(); saveDraftSoon();
      };

      actions.appendChild(spl); actions.appendChild(mrg); actions.appendChild(del);

      var foot = document.createElement("div");
      foot.className = "seg-foot";
      var timing = document.createElement("span");
      timing.textContent = rowQuality.duration.toFixed(1) + " sn · " + rowQuality.cps.toFixed(1) + " kr/sn";
      foot.appendChild(timing);
      if (rowQuality.confidence !== null && rowQuality.confidence !== undefined && isFinite(rowQuality.confidence)) {
        var conf = document.createElement("span");
        conf.textContent = "%" + Math.round(rowQuality.confidence * 100) + " güven";
        foot.appendChild(conf);
      }
      rowQuality.issues.forEach(function (problem) {
        var badge = document.createElement("span");
        badge.className = "seg-issue " + problem.level;
        badge.textContent = problem.label;
        foot.appendChild(badge);
      });

      row.appendChild(meta); row.appendChild(textWrap); row.appendChild(actions); row.appendChild(foot);
      box.appendChild(row);
    });
    if (!visible) {
      var empty = document.createElement("div");
      empty.className = "empty editor-filter-empty";
      empty.textContent = editorOnlyIssues ? "Kontrol gerektiren satır kalmadı." : "Aramana uyan altyazı bulunamadı.";
      box.appendChild(empty);
    }
    updateQualityUI(report);
    renderHistory();
    if (senkronSerit) senkronSerit.ciz();
  }

  /*
   * Shift+Enter: imleçte satır içi kırılım ("\n"); kırılım çevresindeki boşluklar atılır, seçim varsa
   * yerine geçer. Kelimeler aynı kaldığı için ölçülmüş zamanlar değişmez (oninput hizalar).
   * Metnin başında ya da sonunda kırılım eklenmez.
   */
  function satirKir(inp) {
    var v = inp.value;
    var a = v.slice(0, inp.selectionStart).replace(/[ \t]+$/, "");
    var b = v.slice(inp.selectionEnd).replace(/^[ \t]+/, "");
    if (!a.trim() || !b.trim()) return;
    if (/\n$/.test(a) || /^\n/.test(b)) return;     // zaten satır başı: boş satır olmaz
    inp.value = a + "\n" + b;
    inp.setSelectionRange(a.length + 1, a.length + 1);
    inp.oninput();
  }

  // Boşluksuz yazı sistemleri (Japonca/Çince/Korece): kelime sınırı yok, her yerden bölünür
  var BOSLUKSUZ = new RegExp("[\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uAC00-\\uD7AF]");

  /* satırı imleç konumundan böl — süreyi karakter oranına göre paylaştır */
  function splitAt(i, pos) {
    var s = segments[i];
    if (!s) return;
    var text = s.text;
    if (pos === null || pos === undefined) pos = Math.floor(text.length / 2);
    // kelime ortasında bölmeyi engelle: en yakın boşluğa (satır kırılımı da boşluktur) kaydır
    if (pos > 0 && pos < text.length && !/\s/.test(text[pos])) {
      var sag = text.slice(pos).search(/\s/);
      if (sag !== -1) sag += pos;
      var sol = -1;
      for (var si = pos; si >= 0; si--) if (/\s/.test(text[si])) { sol = si; break; }
      if (sag === -1 && sol === -1) {
        // Metinde hiç boşluk yok. Boşluksuz yazı sistemlerinde (CJK) her karakter sınırı
        // geçerlidir; Latin/Kiril tek kelimesini ortadan kesmek ise her zaman hatadır
        // (karaoke ve "kelime kelime" modlarında her satır tek kelimedir).
        if (!BOSLUKSUZ.test(text)) {
          KApp.toast("Tek kelimelik satır bölünemez — metni düzenle ya da ⨝ ile birleştir.", "warn");
          return;
        }
      } else {
        pos = (sag !== -1 && (sol === -1 || sag - pos <= pos - sol)) ? sag : sol;
      }
    }
    var a = text.slice(0, pos).trim();
    var b = text.slice(pos).trim();
    if (!a || !b) { KApp.toast("Bölmek için imleci metnin ortasına koy.", "warn"); return; }
    snapshot("bölme");
    var dur = s.end - s.start;
    var oran = a.length / Math.max(1, a.length + b.length);
    var kesme = s.start + Math.max(0.3, dur * oran);
    if (kesme >= s.end - 0.15) kesme = s.start + dur / 2;
    // ölçülmüş kelimeler varsa kesme noktası b'nin ilk kelimesinin başı; kelimeler zamanla bölünür
    var bolum = WW.bolmeNoktasi(s, a, b, kesme);
    kesme = bolum.kesme;
    var ilkParca = { start: s.start, end: kesme, text: a, confidence: s.confidence };
    var ikinciParca = { start: kesme, end: s.end, text: b, confidence: s.confidence };
    // çevrimdışı İngilizce işareti iki parçada da kalır (tek satırlık belge bölününce İngilizce sayılmaya devam etsin)
    if (s.cikisDili) { ilkParca.cikisDili = s.cikisDili; ikinciParca.cikisDili = s.cikisDili; }
    if (bolum.a) ilkParca.words = bolum.a;
    if (bolum.b) ikinciParca.words = bolum.b;
    segments.splice(i, 1, ilkParca, ikinciParca);
    render(); saveDraftSoon();
    KApp.toast("Satır bölündü", "good");
  }

  /*
   * Zaman damgasını elle düzenle (çift tık). Alan "başlangıç – bitiş" gösterir:
   *   - tek zaman yazılırsa satır o ana TAŞINIR (süre aynı, ölçülmüş kelimeler aynı miktarda kayar)
   *   - iki zaman yazılırsa satırın başı ve sonu değişir, kelimeler yeni aralığa doğrusal ölçeklenir
   */
  function editTime(i, btn) {
    var s = segments[i];
    if (!s) return;
    var inp = document.createElement("input");
    inp.type = "text";
    inp.className = "seg-time-edit mono";
    inp.value = tc(s.start, false).slice(0, 12) + " – " + tc(s.end, false).slice(0, 12); // hh:mm:ss.mmm – hh:mm:ss.mmm
    inp.title = "Tek zaman: satırı taşı · başlangıç – bitiş: satırın sınırlarını değiştir";
    btn.replaceWith(inp);
    inp.focus();
    inp.select();
    function zamanOku(v) {
      // biçimi ÖNCE doğrula — tcParse tanımadığı girdide 0 döner, o sessizce 00:00 yapar
      v = String(v || "").trim();
      var gecerli = /^\d{1,2}:\d{1,2}(:\d{1,2})?[.,]\d{1,3}$/.test(v) ||
                    /^\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(v);
      return gecerli ? tcParse(v.indexOf(".") === -1 && v.indexOf(",") === -1 ? v + ".000" : v) : NaN;
    }
    function bitir(kaydet) {
      if (kaydet) {
        var parcalar = inp.value.trim().split(/\s*[–—]\s*|\s+-\s+/);
        var yeni = zamanOku(parcalar[0]);
        var yeniSon = parcalar.length === 2 ? zamanOku(parcalar[1]) : null;
        var gecerli = parcalar.length <= 2 && isFinite(yeni) && yeni >= 0 &&
          (yeniSon === null || (isFinite(yeniSon) && yeniSon >= yeni + 0.05));
        if (gecerli) {
          var eskiBas = segments[i].start, eskiSon = segments[i].end;
          var dur = eskiSon - eskiBas;
          // tek zaman ya da iki uç aynı miktarda kaydıysa taşıma; değilse sınır değişikliği
          var tasima = yeniSon === null || Math.abs((yeni - eskiBas) - (yeniSon - eskiSon)) < 0.0005;
          if (yeniSon === null) yeniSon = yeni + Math.max(0.3, dur);
          if (Math.abs(yeni - eskiBas) < 0.0005 && Math.abs(yeniSon - eskiSon) < 0.0005) { render(); return; }
          snapshot("zaman düzenleme");
          segments[i].start = yeni;
          segments[i].end = yeniSon;
          if (tasima) {
            // satır taşınınca ölçülmüş kelimeleri de aynı miktarda kayar
            var fark = yeni - eskiBas;
            if (segments[i].words) segments[i].words = WW.kelimeleriKaydir(segments[i].words, fark);
            if (segments[i].origWords) segments[i].origWords = WW.kelimeleriKaydir(segments[i].origWords, fark);
          } else {
            // başı / sonu değişti: kelimeler yeni aralığa doğrusal ölçeklenir
            if (segments[i].words) segments[i].words = CL.kelimeleriOlcekle(segments[i].words, eskiBas, eskiSon, yeni, yeniSon);
            if (segments[i].origWords) segments[i].origWords = CL.kelimeleriOlcekle(segments[i].origWords, eskiBas, eskiSon, yeni, yeniSon);
          }
          sortSegments();          // sıra bozulmasın: SRT komşu kontrolü sıralı liste ister
          saveDraftSoon();
        } else {
          KApp.toast("Zaman biçimi: dd:ss.mmm ya da dd:ss.mmm – dd:ss.mmm (örn. 01:23.500 – 01:25.000)", "warn");
        }
      }
      render();
    }
    inp.onblur = function () { bitir(true); };
    inp.onkeydown = function (e) {
      if (e.key === "Enter") { e.preventDefault(); bitir(true); }
      if (e.key === "Escape") { e.preventDefault(); bitir(false); }
    };
  }

  /* tüm satırları topluca kaydır (in/out kayması düzeltmesi) */
  function shiftAll(sec) {
    if (!segments.length || !sec) return;
    // TOPLU sınır: start ve end'i ayrı ayrı kırpmak cue sürelerini bozar ve kaydırmayı
    // tersine çevrilemez yapar. Tek bir miktar uygulanır, süreler aynen korunur.
    var minStart = segments[0].start;
    segments.forEach(function (s) { if (s.start < minStart) minStart = s.start; });
    var uyg = Math.max(sec, -minStart);
    if (Math.abs(uyg) < 0.001) {
      KApp.toast("Altyazılar sequence başında — daha geriye kaydırılamaz.", "warn");
      return;                        // snapshot YOK: boş tıklama undo geçmişini yemesin
    }
    snapshot("toplu kaydırma");
    segments.forEach(function (s) {
      s.start += uyg; s.end += uyg;
      if (s.words) s.words = WW.kelimeleriKaydir(s.words, uyg);
      if (s.origWords) s.origWords = WW.kelimeleriKaydir(s.origWords, uyg);
    });
    var msg = (uyg > 0 ? "+" : "") + uyg.toFixed(2) + " sn kaydırıldı";
    if (Math.abs(uyg - sec) > 0.001) msg += " (sequence başına dayandı)";
    render(); saveDraftSoon();
    KApp.toast(msg, Math.abs(uyg - sec) < 0.001 ? "good" : "warn");
  }

  /* araya yeni boş satır ekle */
  function insertAfter(i) {
    var s = segments[i];
    var nx = segments[i + 1];
    var start = s ? s.end + 0.05 : 0;
    var end = nx ? Math.min(nx.start - 0.05, start + 1.5) : start + 1.5;
    if (end <= start) end = start + 0.5;
    snapshot("satır ekleme");
    // orig ALANI YOK: bos dize de string oldugundan "orijinale don" bu satiri
    // bos metinle ezerdi; alan hic olmayinca revertTranslate dogru atlar.
    segments.splice(i + 1, 0, { start: start, end: end, text: "" });
    render(); saveDraftSoon();
  }

  /* ---------------- Çeviri (LLM) ---------------- */

  /*
   * Çeviri geri alma. Orijinal metin index dizisinde DEĞİL, segmentin kendisinde (s.orig)
   * taşınır: bölme/birleştirme/silme/sıralama index eşlemesini bozduğu için index tabanlı
   * saklama, geri alındığında metinleri yanlış satırlara yazıyordu.
   */
  /*
   * Ceviri durumu ayri bir bayrakta DEGIL, veride: s.orig tasiyan satir varsa
   * belge cevrilmistir. Bayrak geri al/yinele, taslak kurtarma ve yeni
   * transkriptten sonra satirlarla ayrisiyordu (dugmeler yanlis gorunuyordu).
   */
  var ceviriDili = "";     // son cevirinin hedef dili (buyuk harf ve kalite kurallari icin)
  function ceviriVar() {
    for (var i = 0; i < segments.length; i++) if (typeof segments[i].orig === "string") return true;
    return false;
  }
  function ceviriDugmeleriniGuncelle() {
    var var_ = ceviriVar();
    var b = el("cap-revert");
    if (b) b.hidden = !var_;
    var c = el("cap-cift-dil-sar");
    if (c) c.hidden = !var_;
  }
  function clearRevert() {
    ceviriDili = "";
    var b = el("cap-revert");
    if (b) b.hidden = true;
    var c = el("cap-cift-dil-sar");
    if (c) c.hidden = true;
  }

  // Çeviri sonrası "çift dilli": orijinal + çeviri alt alta (SRT/VTT/normal iz)
  function ciftDilAcik() {
    var c = el("cap-cift-dil");
    return !!(c && c.checked && ceviriVar());
  }

  var LANG_NAMES = {
    en: "English", tr: "Turkish", az: "Azerbaijani", ru: "Russian", de: "German", ar: "Arabic",
    es: "Spanish", fr: "French", pt: "Portuguese", it: "Italian", nl: "Dutch", ja: "Japanese"
  };

  /*
   * Metin modeli (js/ai-saglayici.js, SufloAI): Ayarlar › Yapay zekâ. aiProvider "auto" (varsayılan) eski
   * davranışın aynısı (Motor › Bulut yedeği'nin bağlantısı ve anahtarı). Dönüş biçimi tüm çağıranlar için
   * aynı: { url, model, key, … } ya da null; çağıranlar gövdeye model: cfg.model koyar.
   */
  function chatConfig() {
    return SufloAI.yapilandir(K.settings());
  }

  // Node yokken (tarayıcı önizlemesi) fetch ile; ağ hatası status 0 olur
  function fetchIstek(url, headers, bodyObj) {
    var h = {};
    for (var k in headers) if (headers.hasOwnProperty(k)) h[k] = headers[k];
    var secenek = { method: bodyObj ? "POST" : "GET", headers: h };
    if (bodyObj) { h["Content-Type"] = "application/json"; secenek.body = JSON.stringify(bodyObj); }
    return fetch(url, secenek).then(function (res) {
      return res.text().then(function (t) { return { status: res.status, body: t }; });
    }, function (e) { return { status: 0, body: String(e && e.message ? e.message : e) }; });
  }

  function aiDeps() {
    return {
      httpJson: K.nodeOK ? K.httpJson : fetchIstek,
      httpGet: K.nodeOK ? function (url, headers) { return K.httpGet(url, headers, { timeout: 20000 }); }
        : function (url, headers) { return fetchIstek(url, headers, null); },
      // Model kalktı, /models'tan yenisi seçildi: sağlayıcı (özel uçta adres) başına hatırla. Elle seçilen
      // model kalktıysa seçim Otomatik'e döner (her çağrıda önce ölü modeli denemesin).
      kaydet: function (model, cfg, eski) {
        var s = K.settings();
        if (!s.aiModelOto || typeof s.aiModelOto !== "object" || Array.isArray(s.aiModelOto)) s.aiModelOto = {};
        s.aiModelOto[cfg.otoAnahtar || cfg.saglayici] = model;
        if (s.aiModel && s.aiModel === eski) s.aiModel = "";
        K.saveSettings();
        K.log("[ai] " + (cfg.saglayici || "?") + ": " + eski + " kullanılamıyor, " + model + " seçildi");
        try { document.dispatchEvent(new CustomEvent("suflo:ai-model", { detail: { model: model } })); } catch (eE) {}
      }
    };
  }

  function chatCall(cfg, bodyObj) {
    return SufloAI.cagir(cfg, bodyObj, aiDeps());
  }

  /*
   * Metin dizisini hedef dile cevir (60'arlik parcalar, satir sayisi korunur).
   * *vurgu* isaretleri modelden korunmasi istenir. Doner: ceviri dizisi.
   */
  async function metinleriCevir(cfg, texts, target, ilerleme) {
    var out = [];
    var BATCH = 60;
    for (var i = 0; i < texts.length; i += BATCH) {
      if (ilerleme) ilerleme(Math.min(i + BATCH, texts.length), texts.length);
      var chunk = texts.slice(i, i + BATCH);
      var json = await chatCall(cfg, {
        model: cfg.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You translate subtitle lines for video. Reply ONLY with a JSON object {\"lines\": [...]} containing exactly " +
              chunk.length + " translated lines in the same order. Keep translations short and natural for subtitles. Do not merge or split lines. " +
              "Words wrapped in single asterisks (*word*) are highlighted: wrap the corresponding translated words in single asterisks too. Never add other asterisks or markdown."
          },
          {
            role: "user",
            content: "Translate to " + (LANG_NAMES[target] || target) + ":\n" + JSON.stringify(chunk)
          }
        ]
      });
      var content = json.choices && json.choices[0] && json.choices[0].message.content;
      var parsed = JSON.parse(String(content || "{}").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
      var lines = parsed.lines || parsed.Lines;
      if (!lines || lines.length !== chunk.length) {
        throw new Error("Çeviri satır sayısı tutmadı (" + (lines ? lines.length : 0) + "/" + chunk.length + ") — tekrar dene.");
      }
      out = out.concat(lines);
    }
    return out;
  }

  async function translateAll() {
    // Kelime kelime / birikimli / N kelime modunda her kelime (ya da önek) ayrı satır olarak çevrilirdi:
    // Türkçe sözdiziminde sözcük salatası, birikimli satırlar birbirini tutmaz, deneme hakkı boşa gider.
    // Çok dilli paketteki kuralın aynısı; kapıdan ÖNCE (deneme kurulmaz)
    if (segments.length && segmentsMode !== "plain") {
      KApp.toast("Çeviri satır modunda çalışır: kelime/karaoke modunda her kelime ayrı çevrilirdi. Satır uzunluğunu \"Satır\" yapıp yeniden oluştur.", "warn", 8000);
      return;
    }
    // Pro: ceviri (ucretsizde 3 deneme hakki; hak yalniz ceviri yazilinca duser)
    if (typeof Pro !== "undefined" && !Pro.gate("translate", { deneme: true, yeniden: translateAll })) return;
    if (segments.length === 0) return;
    var target = el("cap-translate").value;
    if (!target) { KApp.toast("Önce hedef dili seç.", "warn"); return; }
    var cfg = chatConfig();
    if (!cfg) {
      if (window.KOnboarding) KOnboarding.anahtarIste("Çeviri");
      else KApp.toast("Çeviri için ücretsiz bir Groq anahtarı gerekli — Ayarlar'dan gir.", "bad");
      return;
    }
    var btn = el("cap-translate-go");
    btn.disabled = true;
    try {
      // Ceviri surerken kullanici satir boler/silerse indeksler kayar ve
      // ceviriler yanlis satirlara yazilirdi. Referanslari simdiden yakala:
      // silinen segmentin cevirisi zararsizca dusar, kalanlar dogru esler.
      var segsRef = segments.slice();
      var texts = segsRef.map(function (s) { return s.text; });
      var out = await metinleriCevir(cfg, texts, target, function (n, top) { status("Çevriliyor… " + n + "/" + top); });
      snapshot("çeviri");
      // Ceviri surerken elle duzeltilen ya da yeni transkript/ice aktarmayla
      // ekrandan kalkan satirlarin uzerine yazma: kullanicinin isi kaybolmasin.
      var guncel = new Set(segments);
      var atlananDuzenleme = 0;
      segsRef.forEach(function (s, i2) {
        if (!guncel.has(s)) return;
        if (s.text !== texts[i2]) { atlananDuzenleme++; return; }
        if (typeof s.orig !== "string") {
          s.orig = texts[i2];   // zincir çeviride ilk orijinali koru
          // ölçülmüş kelimeler orijinal dile ait: çeviride saklanır, "orijinale dön" geri getirir
          if (s.words) s.origWords = s.words;
        }
        delete s.words;
        s.text = CT.normalizeEmphasis(String(out[i2] || "").trim()) || s.text;
      });
      ceviriDili = target;
      status("");
      el("cap-revert").hidden = false;
      if (el("cap-cift-dil-sar")) el("cap-cift-dil-sar").hidden = false;
      render(); saveDraftNow();
      KApp.toast(texts.length + " satır çevrildi" +
        (atlananDuzenleme ? " · çeviri sırasında düzenlenen " + atlananDuzenleme + " satıra dokunulmadı" : ""), "good");
      if (typeof Pro !== "undefined" && Pro.denemeHarca) Pro.denemeHarca("translate", KApp.toast);   // deneme: yalniz basarida
    } catch (e) {
      status("✕ " + K.hataYardimi(e), "bad");
    } finally {
      btn.disabled = false;
    }
  }

  /*
   * Cok dilli SRT paketi: secilen her dile cevirip ayri SRT yazar (YouTube'un cok
   * dilli altyazisi icin). Ekrandaki altyazi DEGISMEZ. Kaynak: ceviri yapilmissa
   * orijinal satirlar (s.orig), degilse ekrandaki metin. Zamanlar cueler() ile ayni.
   */
  async function cokDilliPaket() {
    if (typeof Pro !== "undefined" && !Pro.gate("translate", { deneme: true, yeniden: cokDilliPaket })) return;
    if (!segments.length) return;
    if (segmentsMode !== "plain") {
      KApp.toast("Çok dilli paket satır modunda çalışır: kelime/karaoke modunda her kelime ayrı çevrilirdi. Satır uzunluğunu \"Satır\" yapıp yeniden oluştur.", "warn", 8000);
      return;
    }
    var diller = Array.prototype.map.call(document.querySelectorAll(".cap-paket-dil:checked"), function (x) { return x.value; });
    if (!diller.length) { KApp.toast("En az bir dil seç.", "warn"); return; }
    var cfg = chatConfig();
    if (!cfg) {
      if (window.KOnboarding) KOnboarding.anahtarIste("Çok dilli SRT paketi");
      else KApp.toast("Çeviri için ücretsiz bir Groq anahtarı gerekli — Ayarlar'dan gir.", "bad");
      return;
    }
    var btn = el("cap-paket-go");
    btn.disabled = true;
    try {
      var kaynak = segments.map(function (s) {
        return { start: s.start, end: s.end, text: CT.stripEmphasis(typeof s.orig === "string" ? s.orig : s.text) };
      });
      var zaman = paketZamanlari(kaynak);
      var metinler = zaman.map(function (z) { return kaynak[z.i].text; });
      var klasor = K.path.join(K.os.homedir(), "Desktop");
      if (!K.fs.existsSync(klasor)) klasor = K.os.homedir();
      var t0 = new Date();
      function iki(n) { return (n < 10 ? "0" : "") + n; }
      // yerel saat, saniyeli: ayni dakikada iki paket birbirini ezmesin (Windows'ta ":" yok)
      klasor = K.path.join(klasor, "Suflo altyazilar " + t0.getFullYear() + "-" + iki(t0.getMonth() + 1) + "-" + iki(t0.getDate()) +
        " " + iki(t0.getHours()) + "." + iki(t0.getMinutes()) + "." + iki(t0.getSeconds()));
      K.fs.mkdirSync(klasor, { recursive: true });
      var kaynakDil = (cevrimdisiEn() ? "en" : "") || algilananDil || (el("cap-lang") && el("cap-lang").value) || "";
      if (!kaynakDil) kaynakDil = "kaynak";   // "Otomatik" ve taslaktan: dil bilinmiyor
      K.fs.writeFileSync(K.path.join(klasor, kaynakDil + ".srt"), "\uFEFF" + paketSrt(zaman, metinler, kaynakDil), "utf8");
      var yazilan = 1, hatalar = [];
      for (var d = 0; d < diller.length; d++) {
        var dil = diller[d];
        if (dil === kaynakDil) continue;
        try {
          var out = await metinleriCevir(cfg, metinler, dil, function (n, top) {
            status((LANG_NAMES[dil] || dil) + " · " + n + "/" + top + " (" + (d + 1) + "/" + diller.length + ")");
          });
          var temiz = out.map(function (t, i) { return CT.stripEmphasis(String(t || "").trim()) || metinler[i]; });
          K.fs.writeFileSync(K.path.join(klasor, dil + ".srt"), "\uFEFF" + paketSrt(zaman, temiz, dil), "utf8");
          yazilan++;
        } catch (eD) { hatalar.push((LANG_NAMES[dil] || dil) + ": " + K.hataYardimi(eD)); }
      }
      status(hatalar.length ? "Bazı diller atlandı: " + hatalar.join("; ").slice(0, 200) : "", hatalar.length ? "warn" : "");
      KApp.toast(yazilan + " SRT yazıldı → " + klasor, "good", 9000);
      // deneme: en az bir dile cevrildiyse (yalniz kaynak SRT yazildiysa hak dusmez)
      if (yazilan > 1 && typeof Pro !== "undefined" && Pro.denemeHarca) Pro.denemeHarca("translate", KApp.toast);
    } catch (e) {
      status("✕ " + K.hataYardimi(e), "bad");
    } finally {
      btn.disabled = false;
    }
  }

  // cueler() ile ayni zamanlama kurali (en az 0.3 sn, sonraki satirla cakisma yok); bos satir atlanir
  function paketZamanlari(list) {
    var out = [];
    list.forEach(function (s, i) {
      if (!String(s.text || "").trim()) return;
      var end = Math.max(s.end, s.start + 0.3);
      var next = list[i + 1];
      if (next && end > next.start) end = Math.max(next.start, s.start + 0.05);
      out.push({ i: i, start: s.start, end: end });
    });
    return out;
  }

  // styleText'in dile ozel hali: buyuk/kucuk harf kurali hedef dilden (de/en'de "i" -> "I")
  function paketStil(t, dil) {
    var mode = el("cap-case").value;
    var out = String(t || "");
    if (!el("cap-punct").checked) {
      out = out.replace(/[.,!?;:…»«""()\-–—\u060C\u061F\u061B]/g, " ").replace(/\s+/g, " ").trim();
    }
    var loc = { tr: "tr-TR", az: "az", ru: "ru" }[dil];
    if (mode === "upper") out = loc ? out.toLocaleUpperCase(loc) : out.toUpperCase();
    else if (mode === "lower") out = loc ? out.toLocaleLowerCase(loc) : out.toLowerCase();
    return out;
  }

  function paketSrt(zaman, metinler, dil) {
    var out = [], no = 0;
    zaman.forEach(function (z, k) {
      // bos satir SRT'yi bozar: once stil, bos kalani atla; metindeki bos satirlari kapat
      // Küfürleri maskele (Ayarlar › Altyazı): kaynak ve çevrilmiş SRT'ler de çıktıdır (çeviriye maskesiz metin gider)
      var metin = paketStil(kufurMaskele(String(metinler[k] || "").replace(/\r?\n\s*\n+/g, "\n").trim()), dil);
      if (!metin.trim()) return;
      out.push(String(++no));
      out.push(tc(z.start, true) + " --> " + tc(z.end, true));
      out.push(metin);
      out.push("");
    });
    return out.join("\r\n");
  }

  function revertTranslate() {
    if (!ceviriVar()) return;
    var atlanan = 0;
    snapshot("çeviriyi geri al");
    segments.forEach(function (s) {
      if (typeof s.orig === "string") {
        s.text = s.orig; delete s.orig;
        if (s.origWords) { s.words = s.origWords; delete s.origWords; }
      }
      else atlanan++;                    // orijinali olmayan (sonradan eklenen) satıra dokunma
    });
    clearRevert();
    render(); saveDraftNow();
    KApp.toast(atlanan
      ? "Orijinale dönüldü · " + atlanan + " satır yapısal düzenlendiği için çeviride kaldı"
      : "Orijinal metne dönüldü", atlanan ? "warn" : undefined);
  }

  /* ---------------- Bul & değiştir ---------------- */

  function findReplace() {
    var find = el("cap-find").value;
    if (!find) return;
    var rep = el("cap-replace").value;
    var ci = el("cap-fr-ci") && el("cap-fr-ci").checked;   // büyük/küçük harf duyarsız
    var n = 0;
    var yedek = JSON.stringify(segments);
    segments.forEach(function (s) {
      var before = s.text;
      if (ci) {
        s.text = trReplace(s.text, find, rep);        // Türkçe-duyarlı, kelime sınırlı
      } else if (s.text.indexOf(find) !== -1) {
        s.text = s.text.split(find).join(rep);
      }
      if (s.text !== before) { n++; kelimeSayisiniKoru(s, before); }
    });
    if (n) {
      undoStack.push({ segs: yedek, etiket: "bul & değiştir" });
      if (undoStack.length > UNDO_MAX) undoStack.shift();
      redoStack.length = 0;
      refreshUndoUI();     // yığını elle güncelledik: ↶/↷ düğmelerini de güncelle
      render(); saveDraftSoon();
    }
    KApp.toast(n ? n + " satırda değiştirildi" : "Eşleşme yok", n ? "good" : undefined);
  }

  // Bu düzeltmeyi kalıcı sözlüğe ekle — bir daha elle uğraşma
  function addToGlossary() {
    var from = el("cap-find").value.trim();
    var to = el("cap-replace").value.trim();
    if (!from) { KApp.toast("Önce 'bul' alanını doldur.", "warn"); return; }
    var s = K.settings();
    s.glossary = s.glossary || [];
    var mevcut = s.glossary.filter(function (r) { return r.from !== from; });
    mevcut.push({ from: from, to: to });
    s.glossary = mevcut;
    K.saveSettings();
    if (el("set-glossary")) el("set-glossary").value = glossaryText();
    KApp.toast("Sözlüğe eklendi: " + from + " → " + to, "good");
  }

  /* ---------------- SRT içe aktarma ---------------- */

  function parseSrt(text) {
    var out = [];
    var blocks = String(text).replace(/^﻿/, "").replace(/\r\n/g, "\n").split(/\n\s*\n/);
    blocks.forEach(function (b) {
      var lines = b.split("\n").filter(function (l) { return l.trim(); });
      var ti = -1;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf("-->") !== -1) { ti = i; break; }
      }
      if (ti === -1) return;
      var m = lines[ti].split("-->");
      var start = tcParse(m[0]);
      var end = tcParse(m[1]);
      var txt = temizleEtiket(lines.slice(ti + 1).join(" "));
      if (txt) out.push({ start: start, end: end, text: txt });
    });
    return out;
  }

  function importSrt() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".srt,.vtt";
    input.onchange = function () {
      if (!input.files.length) return;
      var dosya = input.files[0];

      function yerlestir(metin, kodlama) {
        var segs = parseSrt(metin);
        if (!segs.length) { KApp.toast("Dosyada altyazı bulunamadı.", "bad"); return; }
        segs.sort(function (a, b) { return a.start - b.start; }); // editor zaman sirasi varsayar; sirasiz SRT sureleri cokertiyordu
        /*
         * Ekranda iş varsa üzerine yazmadan önce anlık görüntü al: kullanıcı yanlış
         * dosya seçtiyse Ctrl+Z ile geri dönebilsin. Ekran boşsa yığını temizle, yoksa
         * geri alma eski bir dokümanın satırlarını geri getirir.
         */
        if (segments.length) snapshot("SRT içe aktarma");
        else { undoStack.length = 0; redoStack.length = 0; }
        shortsYuklenen = "";
        ornekBelge = false;
        segments = segs;
        segmentsMode = "plain";    // ice aktarilan SRT'de kelime zamani verisi yok
        algilananDil = "";         // dosyanin dili bilinmiyor: Altyazi › Dil secimine dusulur
        belgeBagla(String(KApp.ctx().sequenceId || ""), kesimSayac, null);   // acik sekansin altyazisi sayilir
        uygulaEtiketiniSifirla();  // yeni doküman: "yine de uygula" onayı geçersiz
        refreshUndoUI();
        clearRevert();
        hideRestore();
        el("cap-result").hidden = false;
        el("cap-result-info").textContent = segs.length + " satır · içe aktarıldı";
        render();
        saveDraftNow();
        KApp.toast(segs.length + " satır içe aktarıldı" +
          (kodlama ? " (" + kodlama + " olarak okundu)" : "") +
          " — düzenle, çevir, uygula", "good");
      }

      /*
       * Türkiye'de dolaşan SRT'lerin çoğu windows-1254 (Türkçe ANSI); UTF-8 sanıp
       * okursak bütün ş/ğ/ı/İ harfleri bozulur.
       *
       * Kodlamayı HAM BAYTTAN karar veriyoruz: TextDecoder'ı fatal kipte çalıştırınca
       * geçersiz UTF-8'de istisna atar, geçerlide atmaz. "Çıktıda bozuk karakter var mı"
       * diye bakmak işe YARAMAZ: windows-1254 tek baytlık bir kodlamadır, her bayt
       * dizisini sessizce kabul eder, yani o kontrol hiçbir zaman "hayır" demez.
       */
      var reader = new FileReader();
      reader.onload = function () {
        var buf = reader.result;
        var metin, kodlama = "";
        try {
          metin = new TextDecoder("utf-8", { fatal: true }).decode(buf);
        } catch (eU) {
          try {
            metin = new TextDecoder("windows-1254").decode(buf);
            kodlama = "Türkçe ANSI";
            K.log("[altyazı] gecerli UTF-8 degil, windows-1254 olarak okundu: " + dosya.name);
          } catch (eW) {
            KApp.toast("Dosyanın kodlaması çözülemedi.", "bad");
            return;
          }
        }
        yerlestir(metin, kodlama);
      };
      reader.onerror = function () { KApp.toast("Dosya okunamadı.", "bad"); };
      reader.readAsArrayBuffer(dosya);
    };
    input.click();
  }

  /* ---------------- SRT + uygulama ---------------- */

  // Cue metninde satir kirilimi (2 satir × 42, Shift+Enter) kalir; bos satir SRT/VTT'de cue'yu bitirirdi
  function satirlariTopla(t) {
    return String(t == null ? "" : t).split(/\r?\n/).map(function (x) { return x.trim(); })
      .filter(function (x) { return x.length > 0; }).join("\n");
  }

  /*
   * Stil uygulanmış, çakışması giderilmiş cue listesi.
   * TÜM dışa aktarma biçimleri bunu kullanır — biçimler arası davranış ayrışmasın.
   */
  // opts.ciftDil: ceviri yapilmis satirlarda ust satir orijinal, alt satir ceviri
  // (yalniz SRT/VTT ve normal caption izi; stilli yollar kelime gruplar, tek dil kalir)
  // opts.vurgu: *anahtar kelime* isaretleri korunur (yalniz stil motoru / Altyazi Efektleri cizer);
  // diger tum ciktilarda isaret kaldirilir
  /*
   * opts.kelimeler: satırın ölçülmüş kelimeleri (yerel -ojf) cue.words olarak eklenir;
   * Stil motoru (Altyazı Efektleri) kelime geçişlerini onlardan alır (sayı tutmazsa kendi yedeği).
   */
  function cueler(opts) {
    var out = [];
    var cift = !!(opts && opts.ciftDil);
    var vurguKoru = !!(opts && opts.vurgu);
    var kelimeli = !!(opts && opts.kelimeler);
    var maske = kufurMaskesiAcik();
    segments.forEach(function (s, i) {
      var txt = satirlariTopla(styleText(kufurMaskele(vurguKoru ? s.text : CT.stripEmphasis(s.text), vurguKoru, maske)));
      if (!txt) return; // stil sonrasi bos kalan cue yazilmaz
      if (cift && typeof s.orig === "string") {
        // cift dilde her dil tek satir: ust satir orijinal, alt satir ceviri (4 satirlik cue olmasin)
        var asil = CL.duzMetin(styleText(kufurMaskele(CT.stripEmphasis(s.orig), false, maske), true));
        var ceviri = CL.duzMetin(txt);
        if (asil && asil !== ceviri) txt = asil + "\n" + ceviri;
      }
      // minimum 0.3 sn gorunum — ama bir sonraki cue ile CAKISMA (karaoke'de kritik)
      var end = Math.max(s.end, s.start + 0.3);
      var next = segments[i + 1];
      if (next && end > next.start) end = Math.max(next.start, s.start + 0.05);
      var cue = { start: s.start, end: end, text: txt };
      if (kelimeli && !cift && s.words && s.words.length) {
        cue.words = maske ? s.words.map(function (w) {
          var y = {}; for (var k in w) if (Object.prototype.hasOwnProperty.call(w, k)) y[k] = w[k];
          y.text = kufurMaskele(w.text, false, true);
          return y;
        }) : s.words;
      }
      out.push(cue);
    });
    // "Emojileri bu katmanda atla": yalnız o render boyunca (overlayUygula), transkript değişmez
    if (emojisizCikti) out = CT.emojisizCueler(out);
    // stilli katmanın klasik ASS yolu (buildAss): render boyunca zamanlar katmanın karesine oturur
    return katmanKareHizi > 0 ? katmanCueleri(out, katmanKareHizi, 0) : out;
  }
  var katmanKareHizi = 0;
  // libass karesine tam oturan kopya (js/overlay-render.js kareZamanlari); modül yoksa aynen
  function katmanCueleri(cs, fps, ofs) {
    var R = window.SufloOverlayRender;
    return R && R.kareZamanlari ? R.kareZamanlari(cs, fps, ofs) : cs;
  }

  /*
   * Ayarlar › Altyazı › Küfürleri maskele (varsayılan kapalı): yalnız çıktı anında (cueler, TXT, önizleme);
   * editördeki metin değişmez. koruma: *vurgu* işaretini okuyan stil motoru yolu (js/kufur-maske.js).
   */
  function kufurMaskesiAcik() {
    try { return K.settings().kufurMaske === true && !!window.SufloKufurMaske; } catch (e) { return false; }
  }
  function kufurMaskele(t, koruma, acik) {
    if (acik === undefined) acik = kufurMaskesiAcik();
    return acik ? window.SufloKufurMaske.maskele(t, { koruma: !!koruma }) : t;
  }
  var emojisizCikti = false;

  // SRT: cue icindeki satir kirilimi da CRLF (Premiere caption izi iki satiri boyle okur)
  function buildSrt(opts) {
    var out = [];
    cueler(opts).forEach(function (c, i) {
      out.push(String(i + 1));
      out.push(tc(c.start, true) + " --> " + tc(c.end, true));
      out.push(c.text.split("\n").join("\r\n"));
      out.push("");
    });
    return out.join("\r\n");
  }

  // WebVTT — YouTube, web oynatıcılar ve sosyal platformların istediği biçim
  function buildVtt(opts) {
    var out = ["WEBVTT", ""];
    cueler(opts).forEach(function (c, i) {
      out.push(String(i + 1));
      out.push(tc(c.start, false) + " --> " + tc(c.end, false));
      out.push(c.text);
      out.push("");
    });
    return out.join("\n");
  }

  /* ---------------- ASS / SSA (stilli altyazı) ---------------- */

  // ASS zamanı: H:MM:SS.cc (santisaniye, tek haneli saat)
  function assTc(sec) {
    if (sec < 0) sec = 0;
    var cs = Math.round(sec * 100);
    var h = Math.floor(cs / 360000);
    var m = Math.floor((cs % 360000) / 6000);
    var s = Math.floor((cs % 6000) / 100);
    var c = cs % 100;
    function p(n) { return n < 10 ? "0" + n : String(n); }
    return h + ":" + p(m) + ":" + p(s) + "." + p(c);
  }

  // Süslü parantez ASS'te override bloğu açar; metindeki gerçek parantez kaçırılmalı
  function assMetin(t) {
    return String(t || "").replace(/\{/g, "\\{").replace(/\}/g, "\\}")
      .replace(/\r?\n/g, "\\N");
  }

  /*
   * Kelime modundaki cue'ları satırlara toplayıp karaoke (\k) etiketi üretir.
   * \k değeri SANTİSANİYE cinsindendir ve o kelimenin vurgulanma süresidir.
   */
  function assKaraokeSatirlari(cs, kelimeSiniri) {
    var satirlar = [], grup = [];
    var sinir = Math.max(1, parseInt(kelimeSiniri, 10) || 5);
    function bosalt() {
      if (grup.length) { satirlar.push(grup); grup = []; }
    }
    for (var i = 0; i < cs.length; i++) {
      grup.push(cs[i]);
      var son = cs[i], sonraki = cs[i + 1];
      var bosluk = sonraki ? sonraki.start - son.end : 99;
      // satırı kapat: stilin kelime sınırı doldu, araya sessizlik girdi ya da noktalama bitti
      if (grup.length >= sinir || bosluk > 0.7 || /[.!?…]$/.test(son.text)) bosalt();
    }
    bosalt();
    return satirlar;
  }

  /*
   * Satır modunda karaoke (\k / \kf): satırın ölçülmüş kelimeleri stilli metnin kelimelerine
   * caption-layout.js kelimeleriHizala ile eşlenir (BÜYÜK HARF ya da noktalamasız stilde de tutar);
   * her kelimenin dolgusu GERÇEK konuşma anında başlar ve bir sonraki kelimenin başına kadar sürer.
   * Kelimesi olmayan satırda süre karakter oranıyla paylaşılır. İlk kelimeden önceki sessizlik boş
   * hecedir; satır kırılımı \N. Süreler satır başından birikimli yuvarlanır: toplam satır süresi tutar.
   */
  function assSatirKaraoke(c, kTag, loc) {
    var hiza = CL.kelimeleriHizala(c.words || [], c.text, c.start, c.end, loc);
    function cs(t) { return Math.round((Math.max(c.start, Math.min(c.end, t)) - c.start) * 100); }
    var out = "", k = 0, harcanan = 0;
    if (hiza.length && cs(hiza[0].start) > 0) { harcanan = cs(hiza[0].start); out += "{" + kTag + harcanan + "}"; }
    String(c.text).split(/(\s+)/).forEach(function (p) {
      if (!p) return;
      if (!/\S/.test(p)) { out += /\n/.test(p) ? "\\N" : " "; return; }
      if (!p.replace(/\*/g, "").length || k >= hiza.length) { out += assMetin(p); return; }
      var sonraki = hiza[k + 1];
      var d = Math.max(0, cs(sonraki ? sonraki.start : c.end) - harcanan);
      out += "{" + kTag + d + "}" + assMetin(p);
      harcanan += d;
      k++;
    });
    return out;
  }

  /* ---------------- Canlı önizleme ---------------- */

  /*
   * Altyazının videoda nasıl duracağını panelde gösterir. ASS ile AYNI stil
   * nesnesini okur — burada güzel görünüp dışa aktarımda başka türlü çıkması
   * kullanıcının güvenini bitirecek tek şey olurdu.
   *
   * Ölçek: sahne genişliği / 1920. ASS 1920x1080 sahneye göre yazıldığı için
   * aynı oranı kullanınca panel görüntüsü gerçek çıktıyla aynı olur.
   */
  var onizlemeSaat = null;
  var onizlemeKare = null;      // playhead'den alınan gerçek kare (file:// URL)
  var onizlemeKareYol = null;
  var onizlemeRenderYol = null;
  var onizlemeRenderCalisiyor = false;
  /*
   * Önizleme nesli: her yeni gerçek çizim ve her durdurma (seçim / ayar değişti, şablon seçildi,
   * Durdur) artırır. Çizim bitince nesli değişmişse sonucu gösterilmez ve silinir: eski ayarın
   * videosu yeni seçimin (ya da MOGRT önizlemesinin) üstüne "seçili ayarlarla" diye çıkmaz.
   */
  var onizlemeNesil = 0;

  /*
   * Kullanıcının kendi görüntüsünü arka plan yap: altyazının GERÇEK sahnede
   * nasıl durduğunu düz bir zemin gösteremez. Premiere'in kare dışa aktarımı
   * belgelenmemiş ve her sürümde yok; başarısız olursa sessizce sinematik
   * zemine düşülür, özellik kaybolmaz.
   */
  async function kareTazele() {
    var not = el("cap-onizleme-not");
    var sahne = el("cap-sahne");
    if (!sahne || !K.nodeOK) return;
    try {
      if (not) not.textContent = "Timeline'dan kare alınıyor…";
      var yol = K.path.join(K.tmpDir(), "suflo-onizleme.png");
      try { K.fs.unlinkSync(yol); } catch (e0) {}

      var r = await K.call("KS_grabFrame", { path: yol }, 30000);
      if (!r.ok || !K.fs.existsSync(yol)) throw new Error(r.error || "kare alınamadı");

      // aynı dosya adı tarayıcıda önbelleklenir: sorgu ekiyle tazele
      onizlemeKare = dosyaUrl(yol) + "?t=" + Date.now();
      onizlemeKareYol = yol;
      sahne.style.backgroundImage = "url('" + onizlemeKare + "')";
      sahne.classList.add("kare-var");
      if (not) not.textContent = "Arka plan: timeline'daki kare · yenilemek için tekrar bas";
    } catch (e) {
      onizlemeKare = null;
      onizlemeKareYol = null;
      sahne.style.backgroundImage = "";
      sahne.classList.remove("kare-var");
      if (not) not.textContent = "Timeline'dan kare alınamadı — temsili zemin gösteriliyor";
    }
  }

  /*
   * Bağımlı kontrollerin durumu:
   * - Vurgu rengi yalnız karaoke/vurgu animasyonlarında iş görür.
   * - Kelime zamanlı animasyonlar kelime verisi ister (Satır uzunluğu → Karaoke);
   *   yoksa seçenekler kapatılır ve ipucu gösterilir. Kullanıcının seçimi
   *   değiştirilmez — buildAss zaten güvenle fade'e düşüyor.
   */
  function vurguKutusuDurumu() {
    var kelimeVar = kelimeModuAktif();
    var anim = el("cap-animasyon") ? el("cap-animasyon").value : "yok";

    var kutu = el("cap-renk-vurgu-kutu");
    // Altyazı Efektleri oluşturucusunun kontrolü: vurgu rengi hep seçilebilir (etkin kelime ve *anahtar kelime*);
    // dokunmak efekti seçer. Eski "Özel" kayıtta da etkileşimli kalır.
    if (kutu) kutu.classList.remove("pasif");

    // Satır modunda ölçülmüş kelimeler varsa karaoke / akıcı dolgu satır içinde gerçek zamanla çalışır
    // (buildAss → assSatirKaraoke); diğer kelimeli animasyonlar kelime modu ister
    var satirKelime = !kelimeVar && segments.some(function (s) { return s.words && s.words.length; });
    function satirDolgusu(v) { return satirKelime && (v === "karaoke" || v === "akici"); }
    var secici = el("cap-animasyon");
    if (secici) {
      Array.prototype.forEach.call(secici.options, function (o) {
        if (ANIMASYONLAR[o.value] && ANIMASYONLAR[o.value].kelimeli) o.disabled = !kelimeVar && !satirDolgusu(o.value);
      });
    }
    var ipucu = el("cap-animasyon-ipucu");
    if (ipucu) ipucu.hidden = kelimeVar || satirDolgusu(anim) || !(ANIMASYONLAR[anim] && ANIMASYONLAR[anim].kelimeli);
  }

  function onizlemeDurdur() {
    onizlemeNesil++;   // süren gerçek çizimin sonucu artık gösterilmez
    onizlemeCiziminiKes();   // ... ve ffmpeg'i de boşuna çizmesin
    if (onizlemeSaat) { clearTimeout(onizlemeSaat); onizlemeSaat = null; }
    var video = el("cap-render-onizleme");
    if (video) {
      try { video.pause(); } catch (e0) {}
      video.hidden = true;
      video.removeAttribute("src");
      try { video.load(); } catch (e1) {}
    }
    if (onizlemeRenderYol) {
      try { K.fs.unlinkSync(onizlemeRenderYol); } catch (e2) {}
      onizlemeRenderYol = null;
    }
    /*
     * CSS onizlemesi 16:9 sahnede calisir. Altyazı Efektleri'nde sahne sekansın oranında kalır: serbest konum
     * kadrajın %'si (sürüklerken / ok tuşunda 9:16 sahne 16:9'a çökmez), DOM yedeği de o kadrajda çizer.
     */
    var sahne = el("cap-sahne");
    if (sahne) {
      if (!secilenMogrt && secilenMotorStili === EFEKT) sahneOraniniAyarla(onizlemeBoyutu((window.KApp && KApp.ctx) ? KApp.ctx() : {}));
      else { sahne.style.aspectRatio = ""; sahne.classList.remove("dikey"); sahneYedekBoyut(sahne, null); }
    }
    var mogrtImg = el("cap-mogrt-onizleme");
    if (mogrtImg) mogrtImg.hidden = true;
    var metin = el("cap-onizleme-metin");
    if (metin) metin.hidden = false;
    var not = el("cap-onizleme-not");
    if (not) not.textContent = "Bir görünüm seç ya da ayarı değiştir; kendi karende görmek için \"Kare al\"";
    var b = el("cap-onizleme-oynat");
    if (b) b.textContent = "▶ Oynat";
  }

  function onizlemeCiz(vurguIndex) {
    var sahne = el("cap-sahne");
    var kutu = el("cap-onizleme-metin");
    if (!sahne || !kutu) return;

    var mogrtImg = el("cap-mogrt-onizleme");
    if (secilenMogrt) {
      kutu.hidden = true;
      if (mogrtImg) {
        if (secilenMogrt.thumb) mogrtImg.src = secilenMogrt.thumb;
        mogrtImg.hidden = !secilenMogrt.thumb;
      }
      var mogrtNot = el("cap-onizleme-not");
      if (mogrtNot) mogrtNot.textContent = temizMogrtAdi(secilenMogrt) + " · Premiere MOGRT önizlemesi";
      return;
    }
    if (mogrtImg) mogrtImg.hidden = true;
    kutu.hidden = false;

    var st = stil();
    var rec = stilRecetesi(st);
    var karaoke = kelimeModuAktif();
    // Altyazı Efektleri motor gibi kısa kenara göre ölçekler (9:16 sahnede de); 16:9'da ikisi aynı
    var olcek = st.aile === EFEKT ? efektDomOlcegi(sahne) : sahne.clientWidth / 1920;

    // Yerleşim: ASS Alignment 2/5/8 -> alt/orta/üst
    kutu.className = "onizleme-alt stil-" + rec.aile + " " +
      (st.konum === 8 ? "ust" : st.konum === 5 ? "orta" : "alt");
    // serbest konum yalnız Altyazı Efektleri'nin DOM önizlemesinde (efektDomCiz); başka stilde silinir
    kutu.style.left = "";
    kutu.style.top = "";
    // tırnaklı: "Exo 2" gibi rakamla başlayan kelimeli ad tırnaksız geçersiz CSS'tir (önizleme varsayılan fonta düşerdi)
    kutu.style.fontFamily = (SS && SS.cssFontFamily && SS.cssFontFamily(st.font)) || JSON.stringify(String(st.font || "Arial")) + ", sans-serif";
    kutu.style.fontSize = Math.max(7, st.boyut * olcek) + "px";
    kutu.style.fontWeight = rec.aile === "doc" ? "600" : "800";
    kutu.style.fontStyle = "normal";
    kutu.style.whiteSpace = "";
    kutu.style.color = st.renk;
    kutu.style.letterSpacing = (rec.spacing * olcek) + "px";
    kutu.style.background = st.kutu ? "rgba(5,8,13,.83)" : "transparent";
    kutu.style.padding = st.kutu ? Math.max(3, rec.boxPadding * olcek) + "px " +
      Math.max(6, rec.boxPadding * 1.5 * olcek) + "px" : "0";
    kutu.style.borderRadius = st.kutu ? Math.max(3, 7 * olcek) + "px" : "0";

    // Kontur: ASS'in outline'ı her yöne eşit; tarayıcıda dört yönlü gölgeyle taklit
    if (st.kontur > 0) {
      var k = Math.max(1, st.kontur * olcek);
      var golgeler = [
        k + "px 0 0 " + st.konturRenk, "-" + k + "px 0 0 " + st.konturRenk,
        "0 " + k + "px 0 " + st.konturRenk, "0 -" + k + "px 0 " + st.konturRenk,
        k + "px " + k + "px 0 " + st.konturRenk, "-" + k + "px -" + k + "px 0 " + st.konturRenk,
        k + "px -" + k + "px 0 " + st.konturRenk, "-" + k + "px " + k + "px 0 " + st.konturRenk
      ];
      if (rec.shadow) golgeler.push("0 " + Math.max(1, rec.shadow * olcek) + "px " +
        Math.max(2, rec.shadow * 1.6 * olcek) + "px rgba(0,0,0,.78)");
      kutu.style.textShadow = golgeler.join(",");
    } else {
      kutu.style.textShadow = st.kutu ? "none" : "0 " + Math.max(1, rec.shadow * olcek) +
        "px " + Math.max(2, rec.shadow * 1.7 * olcek) + "px rgba(0,0,0,.72)";
    }

    // Örnek metin: gerçek transkript varsa ondan, yoksa temsili bir cümle
    var ornek = onizlemeMetni();
    if (!ornek.kelimeler.length) {
      kutu.innerHTML = "";
      if (!sahne.querySelector(".onizleme-bos")) {
        var bos = document.createElement("div");
        bos.className = "onizleme-bos";
        bos.textContent = "Altyazı oluşturunca burada nasıl görüneceğini görürsün.";
        sahne.appendChild(bos);
      }
      return;
    }
    var bosEski = sahne.querySelector(".onizleme-bos");
    if (bosEski) bosEski.remove();
    if (st.aile === EFEKT) { efektDomCiz(kutu, st, ornek, vurguIndex); return; }

    /*
     * Kelimeleri animasyona göre diz. vurguIndex "şu an okunan kelime";
     * undefined ise durağan görünüm (oynatma yok).
     */
    var anim = st.animasyon || "yok";
    var kelimeli = karaoke && ANIMASYONLAR[anim] && ANIMASYONLAR[anim].kelimeli;
    var oynuyor = vurguIndex !== undefined;

    kutu.innerHTML = "";
    if (oynuyor && !kelimeli) {
      // satır animasyonları: ilk karede satırın tamamı efektle girer
      if (anim === "fade") kutu.classList.add("satir-fade");
      if (anim === "slide") kutu.classList.add("satir-slide");
      if (anim === "doc") kutu.classList.add("satir-doc");
    }

    if (oynuyor && anim === "premium") kutu.classList.add("satir-premium");
    var premiumVurgu = anim === "premium" ? vurguKelimesi(ornek.kelimeler.map(function (k) {
      return { text: k };
    })) : -1;
    var popPalet = [st.vurguRenk, "#45e6ff", st.renk, "#ff6b6b"];

    ornek.kelimeler.forEach(function (kelime, i) {
      // pop/bounce oynarken henüz sırası gelmeyen kelime hiç çizilmez
      if (oynuyor && anim === "pop" && rec.aile === "pop" && i !== vurguIndex) return;
      if (oynuyor && (anim === "pop" || anim === "bounce") && rec.aile !== "pop" && i > vurguIndex) return;

      var s = document.createElement("span");
      s.className = "kelime";
      s.textContent = kelime + (i < ornek.kelimeler.length - 1 ? " " : "");
      if (anim === "premium" && i === premiumVurgu) s.style.color = st.vurguRenk;
      if (anim === "pop" && rec.aile === "pop") {
        s.style.color = popPalet[i % popPalet.length];
        s.style.setProperty("--pop-rot", (i % 2 ? "4deg" : "-5deg"));
      }

      if (oynuyor && kelimeli) {
        if (anim === "karaoke") {
          if (i <= vurguIndex) s.style.color = st.vurguRenk;
        } else if (anim === "vurgu") {
          if (i === vurguIndex) {
            s.style.color = st.vurguRenk;
            s.classList.add("kelime-vurgu");
          }
        } else if (anim === "viral") {
          if (i === vurguIndex) {
            s.style.color = st.vurguRenk;
            s.classList.add("kelime-viral");
          }
        } else if (anim === "premium") {
          // Premium bütün satırı tek hareketle oynatır; kelime kelime zıplamaz.
        } else if (i === vurguIndex) {
          s.classList.add(anim === "bounce" ? "kelime-bounce" : "kelime-pop");
        }
      }
      kutu.appendChild(s);
    });
  }

  /*
   * Altyazı Efektleri'nin DOM önizlemesi (ffmpeg yokken ya da gerçek çizim hazırlanırken): kart en çok
   * "En çok kelime" kadar kelime, giriş animasyonu ilk karede, vurgu animasyonu konuşulan kelimede.
   * Gerçek görünüm libass çıktısıdır (motorOnizlemeOynat); bu yalnız yaklaşık bir yedek.
   */
  var EFEKT_GIRIS_SINIFI = { pop: "satir-efekt-pop", fade: "satir-fade", yukari: "satir-slide", asagi: "satir-efekt-asagi", zipla: "satir-efekt-zipla" };
  var EFEKT_AKTIF_SINIFI = { zipla: "kelime-efekt-zipla", titre: "kelime-efekt-titre", glitch: "kelime-efekt-glitch" };
  function hexRgba(hex, opak) {
    var h = String(hex || "#000000").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return "rgba(" + (parseInt(h.slice(0, 2), 16) || 0) + "," + (parseInt(h.slice(2, 4), 16) || 0) + "," + (parseInt(h.slice(4, 6), 16) || 0) + "," +
      Math.max(0, Math.min(1, Number(opak) / 100)) + ")";
  }
  // DOM yedeğinin ölçeği: sahnenin kısa kenarı / 1080 (stil motorunun olcekRef'i gibi)
  function efektDomOlcegi(sahne) {
    var w = sahne && sahne.clientWidth || 0, h = sahne && sahne.clientHeight || 0;
    if (!(w > 0)) return 0.25;
    return (h > 0 ? Math.min(w, h) : w * 9 / 16) / 1080;
  }
  /*
   * Kart sahneye sığsın (serbestKart'ın DOM karşılığı): ortası noktada, kenarlardan %1 içeride; sığmayan yönde ortada.
   * Sahne de kart da ölçülür (yerleşimden sonra) ve kartın sol üst köşesi piksel olarak yazılır ("olculu": translate yok;
   * giriş animasyonunun ölçek / kayma transform'u kartı yerinden oynatmaz, ortasından büyür). Ölçü yoksa (gizli sahne)
   * % + translate(-50%, -50%) yedeği kalır.
   */
  function efektKartiSigdir(kutu, sahne) {
    if (!kutu || !sahne || !kutu.classList.contains("serbest")) return;
    var sw = sahne.clientWidth, sh = sahne.clientHeight, w = kutu.offsetWidth, h = kutu.offsetHeight;
    if (!(sw > 0 && sh > 0 && w > 0 && h > 0)) { kutu.classList.remove("olculu"); return; }
    var pay = sw * 0.01;
    function sigdir(v, yarim, boy) { return yarim * 2 >= boy - 2 * pay ? boy / 2 : Math.max(pay + yarim, Math.min(boy - pay - yarim, v)); }
    var x = sigdir(parseFloat(kutu.style.left) / 100 * sw, w / 2, sw), y = sigdir(parseFloat(kutu.style.top) / 100 * sh, h / 2, sh);
    kutu.style.left = (x - w / 2).toFixed(1) + "px";
    kutu.style.top = (y - h / 2).toFixed(1) + "px";
    kutu.classList.add("olculu");
  }
  function efektDomCiz(kutu, st, ornek, vurguIndex) {
    // kalın kapalı: 400 (katmanın libass yüzü Montserrat-Regular; tek ağırlıklı fontlar zaten 400)
    kutu.style.fontWeight = st.kalin === false ? "400" : "800";
    kutu.style.fontStyle = st.italik ? "italic" : "normal";
    kutu.style.background = "transparent";
    kutu.style.padding = "0";
    kutu.style.borderRadius = "0";
    /*
     * 3.3 adım 17 (yaklaşık; gerçek görünüm libass çıktısı): kartın ortası motorun çizdiği noktada (hazır konumda da
     * kart ortası; serbest konum bu kadrajın bandına sığmış hâliyle), kart sahneye sığar (efektKartiSigdir); gölge
     * metin gölgesi (mesafe · cos 45°, yumuşaklık bulanıklık); kutu her kelimenin arkasında satır satır.
     */
    var sahne = el("cap-sahne");
    var olcek = efektDomOlcegi(sahne);
    var nokta = AE ? AE.konumNoktasi(efektAyari(st), konumOlcusu()) : null;
    kutu.classList.toggle("serbest", !!nokta);
    kutu.classList.remove("olculu");
    kutu.style.left = nokta ? nokta.x + "%" : "";
    kutu.style.top = nokta ? nokta.y + "%" : "";
    if (st.golge) {
      var gm = Math.max(0, st.golge.mesafe * 0.7071 * olcek), gy = Math.max(0, st.golge.yumusak * olcek);
      var dusen = gm.toFixed(1) + "px " + gm.toFixed(1) + "px " + gy.toFixed(1) + "px " + hexRgba(st.golge.renk, st.golge.opak);
      kutu.style.textShadow = (st.kontur > 0 && kutu.style.textShadow && kutu.style.textShadow !== "none" ? kutu.style.textShadow + ", " : "") + dusen;
    } else if (!(st.kontur > 0)) kutu.style.textShadow = "none";
    var kutuRengi = st.kutu ? hexRgba(st.kutuRenk, st.kutuOpak) : "";
    var oynuyor = vurguIndex !== undefined;
    var n = Math.max(1, Number(st.kelime) || 5);
    var bas = oynuyor ? Math.floor(vurguIndex / n) * n : 0;
    var kelimeler = ornek.kelimeler.slice(bas, bas + n);
    var etkin = oynuyor ? vurguIndex - bas : -1;
    // Yazı animasyonu seçiliyse DOM yedeği en yakın klasik giriş / vurgu çiftini oynatır (gerçek görünüm libass'te)
    var hareket = AE && AE.klasikAyar ? AE.klasikAyar(efektAyari(st)) : st;
    kutu.innerHTML = "";
    if (oynuyor && etkin === 0 && EFEKT_GIRIS_SINIFI[hareket.giris]) kutu.classList.add(EFEKT_GIRIS_SINIFI[hareket.giris]);
    if (Number(st.satir) === 1) kutu.style.whiteSpace = "nowrap";
    else kutu.style.whiteSpace = "";
    kelimeler.forEach(function (kelime, i) {
      var s = document.createElement("span");
      s.className = "kelime";
      s.textContent = kelime + (i < kelimeler.length - 1 ? " " : "");
      if (kutuRengi) { s.style.background = kutuRengi; s.style.padding = "0 .14em"; }
      if (i === etkin) {
        if (st.vurgu !== false) s.style.color = st.vurguRenk;
        if (EFEKT_AKTIF_SINIFI[hareket.aktif]) s.classList.add(EFEKT_AKTIF_SINIFI[hareket.aktif]);
      }
      kutu.appendChild(s);
    });
    efektKartiSigdir(kutu, sahne);
  }

  /*
   * Önizlemede gösterilecek kelimeler. Gerçek transkript varsa ORTASINDAN bir
   * satır alınır (baştaki satır çoğu videoda "merhaba" gibi kısa ve temsil etmez).
   */
  function onizlemeMetni() {
    if (!segments.length) {
      return { kelimeler: arayuzDili() === "en" ? ["This", "is", "your", "caption"] : ["Örnek", "altyazı", "böyle", "görünecek"], sureler: null };
    }
    var karaoke = kelimeModuAktif();
    if (karaoke) {
      var cs = cueler();
      if (!cs.length) return { kelimeler: [], sureler: null };
      var rec = stilRecetesi(stil());
      if (rec.aile === "pop") {
        var bas = Math.max(0, Math.floor(cs.length / 2) - 1);
        var popOrnek = cs.slice(bas, bas + Math.min(4, cs.length));
        return {
          kelimeler: popOrnek.map(function (c) { return styleText(c.text); }).filter(Boolean),
          sureler: popOrnek.map(function (c) { return Math.max(0.12, c.end - c.start); })
        };
      }
      var gruplar = assKaraokeSatirlari(cs, rec.maxWords);
      var g = gruplar[Math.floor(gruplar.length / 2)] || gruplar[0] || [];
      return {
        kelimeler: g.map(function (c) { return styleText(c.text); }).filter(Boolean),
        sureler: g.map(function (c) { return Math.max(0.12, c.end - c.start); })
      };
    }
    var orta = segments[Math.floor(segments.length / 2)] || segments[0];
    var metin = styleText(kufurMaskele(CT.stripEmphasis(orta.text || "")));
    return { kelimeler: metin ? metin.split(/\s+/) : [], sureler: null };
  }

  function motorOnizlemeCueleri(st) {
    var cs = cueler({ vurgu: true, kelimeler: true });
    if (!cs.length) {
      if (st.aile === "doc") return [{ start: 0.15, end: 2.7, text: "Hikâyenin başladığı yer." }];
      if (st.aile === EFEKT) {
        // Altyazı Efektleri: iki kart, ikinci kelimesi *anahtar kelime* (vurgu rengi hep görünür)
        var efektOrnek = arayuzDili() === "en" ? ["Don't", "*miss*", "this", "one", "today"] : ["Bunu", "*sakın*", "kaçırma", "arkadaşlar", "bugün"];
        return efektOrnek.map(function (k, i) {
          return { start: 0.15 + i * 0.62, end: 0.7 + i * 0.62, text: styleText(k) };
        });
      }
      var ornekler = st.aile === "pop" ? ["POP!", "ŞAK!", "VAY!"] :
        st.aile === "mrbeast" ? ["BU", "FİKİR", "PATLADI"] :
        st.aile === "capcut" ? ["daha", "hızlı", "edit"] :
        st.aile === "saas" ? ["Sade", "hızlı", "profesyonel"] :
        st.aile === "premium" ? ["DAHA", "AZ", "DAHA", "İYİ"] : ["BUNU", "SAKIN", "KAÇIRMA"];
      return ornekler.map(function (k, i) {
        return { start: 0.15 + i * 0.68, end: 0.72 + i * 0.68, text: styleText(k) };
      });
    }

    var adet = st.aile === "doc" ? 1 : 4;
    var bas = Math.max(0, Math.floor(cs.length / 2) - Math.floor(adet / 2));
    var secilen = cs.slice(bas, bas + adet);
    var ilk = secilen[0].start;
    // Podcast Modu: önizleme zamanı kaydırılır; konuşmacı kaydırmadan önce sekans zamanından alınır
    var MC = window.KMulticam && KMulticam.colorsEnabled && KMulticam.colorsEnabled() ? KMulticam : null;
    return secilen.map(function (c) {
      var o = { start: c.start - ilk + 0.15, end: c.end - ilk + 0.15, text: c.text };
      // ölçülmüş kelimeler de aynı kaydırmayla: önizleme gerçek kelime geçişlerini gösterir
      if (c.words) o.words = WW.kelimeleriKaydir(c.words, 0.15 - ilk);
      if (MC) o.speaker = MC.speakerFor(c.start, c.end);
      return o;
    });
  }

  /*
   * Onizleme boyutu sekansin oranini izler (yukseklik 540). Dikey (9:16)
   * sekansta Shorts/Reels/TikTok arayuzunun kapattigi bolgeler isaretlenebilir.
   */
  function onizlemeBoyutu(ctx) {
    var w = Number(ctx && ctx.width) || 0, h = Number(ctx && ctx.height) || 0;
    if (!(w > 0 && h > 0)) return { w: 960, h: 540, dikey: false };
    var oran = Math.max(0.4, Math.min(2.4, w / h));
    // kisa kenar en az 320 (stil motoru genisligi 320'ye sabitler; PlayRes video ile ayni kalsin)
    if (oran < 1) return { w: 320, h: Math.round(320 / oran / 2) * 2, dikey: h > w * 1.2 };
    return { w: Math.round(540 * oran / 2) * 2, h: 540, dikey: false };
  }

  // TikTok / Reels / Shorts ortak "kapali" bolgeleri: tek kaynak stil motoru (SufloStyleEngine.GUVENLI_ALAN)
  var GUVENLI_ALAN = (typeof window !== "undefined" && window.SufloStyleEngine && window.SufloStyleEngine.GUVENLI_ALAN) || [
    { x: 0, y: 0, w: 1, h: 0.07 },
    { x: 0.87, y: 0.35, w: 0.13, h: 0.43 },
    { x: 0, y: 0.78, w: 1, h: 0.22 }
  ];
  function guvenliAlanFiltresi(w, h) {
    return GUVENLI_ALAN.map(function (b) {
      var x = Math.round(b.x * w), y = Math.round(b.y * h), bw = Math.round(b.w * w), bh = Math.round(b.h * h);
      return "drawbox=x=" + x + ":y=" + y + ":w=" + bw + ":h=" + bh + ":color=0xff3b5c@0.22:t=fill," +
        "drawbox=x=" + x + ":y=" + y + ":w=" + bw + ":h=" + bh + ":color=0xff3b5c@0.7:t=1";
    }).join(",");
  }

  function sahneOraniniAyarla(ob) {
    var sahne = el("cap-sahne");
    if (!sahne) return;
    sahne.style.aspectRatio = ob.w + " / " + ob.h;
    sahne.classList.toggle("dikey", !!ob.dikey);
    sahneYedekBoyut(sahne, ob);
    var sar = el("cap-guvenli-sar");
    if (sar) sar.hidden = !ob.dikey;
  }

  /*
   * CEF 74 (Premiere 14.4-15.x) aspect-ratio'yu tanımaz: style.css'in @supports yedeği sahneyi sabit yükseklikte
   * (168 px) ve panel genişliğinde bırakır (~2,2:1). Gerçek önizleme (object-fit: cover) üstten / alttan kırpılır,
   * sürüklenen nokta kadrajla eşleşmezdi (Y %90'a bırakılan yazı kadrajın %90'ında, görünen sahnenin dışında çizilir).
   * Bu motorda sahne genişliğinden kadraj oranında yükseklik verilir (en çok CSS max-height; aşarsa genişlik daralır).
   * ob null: yedek boyut silinir. aspect-ratio olan motorda hiçbir şey yapılmaz.
   */
  var sahneYedekOb = null;
  function aspectRatioVar() {
    try { return !!(window.CSS && CSS.supports && CSS.supports("aspect-ratio", "1 / 1")); } catch (e) { return true; }
  }
  function sahneYedekBoyut(sahne, ob) {
    if (!sahne || !sahne.style || aspectRatioVar()) return;
    sahneYedekOb = ob || null;
    sahne.style.width = "";
    sahne.style.height = "";
    if (!ob || !(ob.w > 0 && ob.h > 0)) return;
    var cs = window.getComputedStyle ? window.getComputedStyle(sahne) : null;
    var enCok = cs ? parseFloat(cs.maxHeight) : NaN;
    if (!(enCok > 0)) enCok = ob.dikey ? 380 : 240;
    var kap = sahne.parentNode && sahne.parentNode.clientWidth ? sahne.parentNode.clientWidth : sahne.clientWidth;
    if (!(kap > 0)) return;
    var w = kap, h = w * ob.h / ob.w;
    if (h > enCok) { h = enCok; w = h * ob.w / ob.h; }
    sahne.style.width = Math.round(w) + "px";
    sahne.style.height = Math.round(h) + "px";
  }

  /*
   * Gerçek stil motoru çıktısını çiz ve oynat. Döner: true (oynuyor), "eski" (çizim bitmeden seçim ya
   * da ayar değişti; sonuç atıldı, DOM yedeğine düşülmez), false (ffmpeg yok / çizilemedi).
   * Her çizimin ASS, font ve logo kopyası kendi alt klasöründe: üst üste binen iki çizim birbirinin
   * fontunu silemez (libass sessizce başka fonta düşerdi).
   */
  /*
   * Süren önizleme çiziminin ffmpeg'i (iptal jetonu). Ayar değişince eski çizim nesille atılıyordu ama süreç
   * sonuna kadar çiziyordu: art arda değişikliklerde CPU'yu yeni çizimle paylaşıyordu. Artık öldürülür.
   */
  var onizlemeIptal = null;
  function onizlemeCiziminiKes() {
    var j = onizlemeIptal;
    onizlemeIptal = null;
    if (j && !j.iptalEdildi) j.iptal();
  }

  async function motorOnizlemeOynat() {
    var nesil = ++onizlemeNesil;
    var st = stil();
    if (!K.nodeOK || !motorStiliMi(st.aile)) return false;
    var ff = await K.findFfmpeg();
    if (!ff) return false;
    if (nesil !== onizlemeNesil) return "eski";

    var btn = el("cap-onizleme-oynat");
    var not = el("cap-onizleme-not");
    if (btn) { btn.disabled = true; btn.textContent = "Hazırlanıyor…"; }
    if (not) not.textContent = "Yeni stil motoru gerçek çıktıyı hazırlıyor…";

    var dizin = K.path.join(K.tmpDir(), "suflo-style-preview");
    var kimlik = Date.now() + "-" + nesil;
    var isDizini = K.path.join(dizin, "is-" + kimlik);
    K.fs.mkdirSync(isDizini, { recursive: true });
    if (onizlemeRenderYol) {
      try { K.fs.unlinkSync(onizlemeRenderYol); } catch (e0) {}
      onizlemeRenderYol = null;
    }
    var assYol = K.path.join(isDizini, "preview.ass");
    var cikti = K.path.join(dizin, "preview-" + kimlik + ".webm");
    var kopyalar = [];

    try {
      var cues = motorOnizlemeCueleri(st);
      // Sekansin en-boy oranında onizle: 9:16'da stil yerlesimi farklidir
      var ob = onizlemeBoyutu(KApp.ctx());
      var built = window.SufloStyleEngine.compile(konusmaciRenkleri({
        styleId: st.aile, intensity: st.yogunluk, cues: cues, width: ob.w, height: ob.h,
        cueKind: cueler().length ? motorCueTuru() : "words",
        overrides: motorAyarlari(st), dil: kirilimDili()
      }));
      K.fs.writeFileSync(assYol, built.ass, "utf8");
      // Katmanla aynı font dosyaları (Altyazı Efektleri'nde kalın kapalıysa Montserrat-Regular)
      (built.fontFiles || []).filter(Boolean).forEach(function (f) {
        var kaynak = K.path.join(uzantiDizini(), "fonts", f), hedef = K.path.join(isDizini, f);
        if (K.fs.existsSync(kaynak)) { K.fs.copyFileSync(kaynak, hedef); kopyalar.push(hedef); }
      });
      var son = cues[cues.length - 1];
      var sure = Math.max(2.2, (son ? son.end : 2) + 0.45);
      var guvenli = ob.dikey && el("cap-guvenli-alan") && el("cap-guvenli-alan").checked;
      // Marka Kiti logosu: katman render'ıyla aynı yerleşim ve aynı filtre (overlay-render.js)
      var kit = markaKiti();
      var logoKopya = kit && kit.logo.path ? window.SufloOverlayRender.logoHazirla(K, isDizini,
        { path: kit.logo.path, kose: kit.logo.kose, oran: kit.logo.oran, guvenli: st.guvenli }, ob.w, ob.h) : null;
      if (logoKopya) kopyalar.push(K.path.join(isDizini, logoKopya.name));
      var args = window.SufloOverlayRender.previewArgs({
        assName: K.path.basename(assYol), w: ob.w, h: ob.h, dur: sure, logo: logoKopya,
        kare: onizlemeKareYol && K.fs.existsSync(onizlemeKareYol) ? onizlemeKareYol : "",
        ekVf: guvenli ? guvenliAlanFiltresi(ob.w, ob.h) : "", out: cikti
      });
      var jeton = K.iptalJetonu ? K.iptalJetonu() : null;
      onizlemeIptal = jeton;
      var r = await K.run(ff, args, { timeout: 120000, cwd: isDizini, iptal: jeton || undefined });
      if (onizlemeIptal === jeton) onizlemeIptal = null;
      // Çizim sürerken seçim / ayar değişti (ya da MOGRT seçildi; ya da süreç bu yüzden öldürüldü): eski görünüm gösterilmez
      if (nesil !== onizlemeNesil || secilenMogrt || (r && r.iptal)) {
        try { K.fs.unlinkSync(cikti); } catch (eE) {}
        return "eski";
      }
      if (r.code !== 0 || !K.fs.existsSync(cikti)) return false;

      onizlemeRenderYol = cikti;
      var video = el("cap-render-onizleme");
      var metin = el("cap-onizleme-metin");
      if (!video) return false;
      if (metin) metin.hidden = true;
      video.src = dosyaUrl(cikti) + "?t=" + kimlik;
      video.hidden = false;
      sahneOraniniAyarla(ob);
      video.loop = true;
      await video.play();
      if (btn) { btn.disabled = false; btn.textContent = "■ Durdur"; }
      if (not) not.textContent = "Gerçek stil motoru çıktısı · seçili ayarlarla";
      return true;
    } catch (e) {
      K.log("[stil önizleme] " + e.message);
      return false;
    } finally {
      var temizle = function () {
        try { K.fs.unlinkSync(assYol); } catch (e1) {}
        kopyalar.forEach(function (f) { try { K.fs.unlinkSync(f); } catch (e2) {} });
        try { K.fs.rmdirSync(isDizini); } catch (e3) {}
      };
      temizle();
      // Windows'ta öldürülen ffmpeg dosyaları bir an kilitli tutabilir: bir kez daha dene
      if (K.fs.existsSync && K.fs.existsSync(isDizini)) setTimeout(temizle, 1500);
      if (btn && btn.disabled) btn.disabled = false;
    }
  }

  // Gerçek çizimi başlat; sürerken gelen istek (efektTekrar) bitince bir kez daha çizer
  function motorCizimiBaslat(domYedegi) {
    // Süren çizim eski ayarlarla: süreci öldür (sonucu "eski" döner), bitince yenisi bir kez çizilir
    if (onizlemeRenderCalisiyor) { efektTekrar = true; onizlemeCiziminiKes(); return; }
    if (onizlemeSaat) { clearTimeout(onizlemeSaat); onizlemeSaat = null; }
    onizlemeRenderCalisiyor = true;
    motorOnizlemeOynat().then(function (ok) {
      onizlemeRenderCalisiyor = false;
      if (efektTekrar) { efektTekrar = false; efektOnizlemeTazele(true); }
      else if (!ok && domYedegi()) onizlemeOynatDom();
    }, function () { onizlemeRenderCalisiyor = false; });
  }

  function onizlemeOynat() {
    var video = el("cap-render-onizleme");
    if (onizlemeRenderCalisiyor || (video && !video.hidden)) {
      // Durdur: süren çizim nesille atılır; bayrak çizim bitince iner (ikinci bir ffmpeg aynı anda başlamaz)
      efektTekrar = false;
      onizlemeDurdur();
      onizlemeCiz();
      return;
    }
    if (secilenMogrt) {
      var preview = secilenMogrt.previewVideo;
      var mogrtImg = el("cap-mogrt-onizleme");
      var mogrtNot = el("cap-onizleme-not");
      var mogrtBtn = el("cap-onizleme-oynat");
      if (!preview || !video) {
        if (mogrtNot) mogrtNot.textContent = "Animasyon timeline'a eklendiğinde gerçek zamanlamasıyla oynar.";
        return;
      }
      if (mogrtImg) mogrtImg.hidden = true;
      var metin = el("cap-onizleme-metin");
      if (metin) metin.hidden = true;
      video.src = preview;
      video.hidden = false;
      video.loop = true;
      video.play().catch(function () {});
      if (mogrtBtn) mogrtBtn.textContent = "■ Durdur";
      if (mogrtNot) mogrtNot.textContent = temizMogrtAdi(secilenMogrt) + " · gerçek MOGRT animasyonu";
      return;
    }
    var st = stil();
    if (K.nodeOK && /^(mrbeast|capcut|saas|viral|pop|doc|premium|efekt)$/.test(st.aile)) {
      motorCizimiBaslat(function () { return true; });
      return;
    }
    onizlemeOynatDom();
  }

  function onizlemeOynatDom() {
    var b = el("cap-onizleme-oynat");
    if (onizlemeSaat) { onizlemeDurdur(); onizlemeCiz(); return; }

    var veri = onizlemeMetni();
    if (!veri.kelimeler.length) return;

    var st = stil();
    var anim = st.animasyon || "yok";
    // Altyazı Efektleri her modda kelime kelime oynar (satır altyazısını motor kelimelere böler)
    var kelimeli = st.aile === EFEKT || (kelimeModuAktif() &&
                   ANIMASYONLAR[anim] && ANIMASYONLAR[anim].kelimeli);

    if (b) b.textContent = "■ Durdur";

    if (!kelimeli) {
      // satır animasyonu tek seferde oynar (fade/slide girişi), sonra durur
      onizlemeCiz(0);
      onizlemeSaat = setTimeout(function () { onizlemeDurdur(); onizlemeCiz(); }, 1600);
      return;
    }

    var i = 0;
    function adim() {
      onizlemeCiz(i);
      var sure = veri.sureler ? veri.sureler[i] * 1000 : 380;
      i++;
      if (i >= veri.kelimeler.length) {
        onizlemeSaat = setTimeout(function () {
          onizlemeDurdur();
          onizlemeCiz();
        }, Math.min(1200, sure));
        return;
      }
      onizlemeSaat = setTimeout(adim, Math.min(1500, sure));
    }
    adim();
  }

  /*
   * ---------------- Animasyon motoru ----------------
   *
   * Rakip paketler animasyonlu yazıyı hazır şablon olarak satıyor ve metni
   * kullanıcı elle yazıyor. Burada tersi yapılır: transkript zaten var,
   * animasyon ASS override etiketleriyle KOD tarafından üretilir.
   *
   * İki sınıf var:
   *   Kelime zamanlı (karaoke verisi ister): karaoke, vurgu, pop, bounce
   *   Satır bazlı  (her modda çalışır):      yok, fade, slide
   *
   * Kelime zamanlı animasyonlarda çakışma tuzağı: aynı hizada eşzamanlı iki
   * Dialogue olayı libass'te üst üste binmemek için KAYDIRILIR ve satır zıplar.
   * Bu yüzden pop/bounce/vurgu olayları hep ARDIŞIK pencereler halinde yazılır
   * (kelime_i.start → kelime_{i+1}.start): hiçbir an iki olay üst üste gelmez.
   */

  function stilRecetesi(st) {
    var aile = (st && st.aile) || "custom";
    var tumu = {
      custom:  { aile: "custom", maxWords: 5, spacing: 0, shadow: 2, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 80, marginV: 90 },
      viral:   { aile: "viral", maxWords: 3, spacing: 0, shadow: 4, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 110, marginV: 80 },
      pop:     { aile: "pop", maxWords: 1, spacing: 1, shadow: 5, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 90, marginV: 70 },
      doc:     { aile: "doc", maxWords: 9, spacing: 0.4, shadow: 0, boxAlpha: 0x2b,
                 boxPadding: 14, marginLR: 150, marginV: 82 },
      premium: { aile: "premium", maxWords: 4, spacing: 4, shadow: 3, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 150, marginV: 74 },
      mrbeast: { aile: "mrbeast", maxWords: 3, spacing: 0, shadow: 7, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 90, marginV: 72 },
      capcut:  { aile: "capcut", maxWords: 4, spacing: 0, shadow: 1, boxAlpha: 0x24,
                 boxPadding: 18, marginLR: 100, marginV: 80 },
      saas:    { aile: "saas", maxWords: 6, spacing: 0.5, shadow: 0, boxAlpha: 0x28,
                 boxPadding: 20, marginLR: 120, marginV: 86 },
      efekt:   { aile: "efekt", maxWords: Math.max(1, Number(st && st.kelime) || 5), spacing: 0, shadow: 0, boxAlpha: 0x40,
                 boxPadding: 0, marginLR: 90, marginV: 80 }
    };
    return tumu[aile] || tumu.custom;
  }

  function yogunlukCarpani(deger) {
    if (deger === "soft") return 0.72;
    if (deger === "hard") return 1.24;
    return 1;
  }

  // Premium stilde her kelimeyi boyamak yerine yalnız anlam taşıyan bir kelimeyi seç.
  function vurguKelimesi(grup) {
    var atla = /^(ve|ile|bir|bu|şu|o|da|de|mi|mı|mu|mü|için|ama|the|a|an|and|or|of|to)$/i;
    var enIyi = 0, puan = -1;
    for (var i = 0; i < grup.length; i++) {
      var ham = String(grup[i].text || "").replace(/[^0-9A-Za-zÇĞİÖŞÜçğıöşü]/g, "");
      var p = ham.length + (/\d/.test(ham) ? 8 : 0) - (atla.test(ham) ? 6 : 0);
      if (p > puan) { puan = p; enIyi = i; }
    }
    return enIyi;
  }

  var ANIMASYONLAR = {
    yok:     { ad: "Yok",            kelimeli: false },
    fade:    { ad: "Yumuşak geçiş",  kelimeli: false },
    slide:   { ad: "Alttan kayma",   kelimeli: false },
    doc:     { ad: "Belgesel bandı", kelimeli: false },
    karaoke: { ad: "Karaoke dolgu",  kelimeli: true },
    akici:   { ad: "Akıcı dolgu",    kelimeli: true },
    yazim:   { ad: "Daktilo",        kelimeli: true },
    vurgu:   { ad: "Aktif kelime",   kelimeli: true },
    viral:   { ad: "Viral vurgu",    kelimeli: true },
    pop:     { ad: "Pop",            kelimeli: true },
    bounce:  { ad: "Zıplama",        kelimeli: true },
    premium: { ad: "Premium",        kelimeli: true },
    mrbeast: { ad: "Creator Punch",  kelimeli: true },
    capcut:  { ad: "Clean Pill",   kelimeli: true },
    saas:    { ad: "SaaS Glass",     kelimeli: true }
  };

  // Konuma göre satırın çapa noktası (slide animasyonunun \move hedefi)
  function assCapa(konum, pw, ph, altBosluk) {
    if (konum === 8) return { x: Math.round(pw / 2), y: altBosluk + 20 };
    if (konum === 5) return { x: Math.round(pw / 2), y: Math.round(ph / 2) };
    return { x: Math.round(pw / 2), y: ph - altBosluk };
  }

  function buildAss(opts) {
    opts = opts || {};
    var st = opts.stil || stil();
    var rec = stilRecetesi(st);
    var hareket = yogunlukCarpani(st.yogunluk);
    var font = opts.font || st.font || "Arial";
    var boyut = opts.boyut || st.boyut || 72;
    var kelimeVerisi = !!opts.karaoke;      // segmentler kelime zamanlı mı

    /*
     * Animasyon seçimi. Geriye dönük uyum: eski çağrılar yalnız {karaoke:true}
     * geçiyordu, o durumda karaoke dolgusu korunur. Kelime zamanlı bir animasyon
     * istenip elde kelime verisi yoksa fade'e düşülür — bozuk çıktı üretmekten
     * ve olayları yanlış zamanlamaktan iyidir.
     */
    var anim = opts.animasyon || st.animasyon || (kelimeVerisi ? "karaoke" : "yok");
    if (!ANIMASYONLAR[anim]) anim = "yok";
    // satır cue'ları ölçülmüş kelimelerini taşır (satır modunda karaoke dolgusu onlardan)
    var cs = cueler({ kelimeler: true });
    /*
     * Satır modunda karaoke / akıcı dolgu: transkriptte ölçülmüş kelime zamanı varsa her satır kendi
     * içinde \k ile dolar (assSatirKaraoke). Hiç kelime zamanı yoksa (bulut satır modu, içe alınan
     * SRT) eskisi gibi fade'e düşülür; diğer kelimeli animasyonlar satır modunda fade kalır.
     */
    var satirKaraoke = !kelimeVerisi && (anim === "karaoke" || anim === "akici") &&
      cs.some(function (c) { return c.words && c.words.length; });
    if (ANIMASYONLAR[anim].kelimeli && !kelimeVerisi && !satirKaraoke) anim = "fade";
    // Pro: kelimeli animasyon (stilli katman denemesi kuruluyken de acik)
    if (ANIMASYONLAR[anim].kelimeli && typeof Pro !== "undefined" && !Pro.isPro() && !(Pro.denemeAcik && Pro.denemeAcik("overlay"))) anim = "fade";
    if (anim !== "karaoke" && anim !== "akici") satirKaraoke = false;

    /*
     * Renk yerleşimi animasyona göre değişir:
     * karaoke: \k soldurması Secondary'den Primary'ye akar → vurgu Primary'de.
     * vurgu/pop/bounce: taban metin normal renkte, aktif kelime satır içi
     * etiketle boyanır → Primary normal renk olmalı.
     */
    var birincil = (anim === "karaoke") ? assRenk(st.vurguRenk) : assRenk(st.renk);
    var ikincil = assRenk(st.renk);
    var kenarBicim = st.kutu ? 3 : 1;
    var arkaRenk = assRenk(rec.aile === "doc" ? "#05080d" : "#000000",
      st.kutu ? rec.boxAlpha : 0x80);
    var golge = st.kutu ? 0 : rec.shadow;
    var konturDegeri = st.kutu ? rec.boxPadding : st.kontur;
    var altBosluk = st.konum === 2 ? rec.marginV : 40;

    /*
     * PlayRes çıktı çözünürlüğüyle AYNI olmalı, yoksa font ölçeği kayar.
     * "YCbCr Matrix: None" olmadığında libass TV aralığı varsayıp saf beyazı
     * 255 yerine 235 çiziyor.
     */
    var pw = opts.genislik || 1920;
    var ph = opts.yukseklik || 1080;

    var bas = [
      "[Script Info]",
      "; Suflo ile üretildi — https://suflo.app",
      "ScriptType: v4.00+",
      "WrapStyle: 2",
      "ScaledBorderAndShadow: yes",
      "YCbCr Matrix: None",
      "PlayResX: " + pw,
      "PlayResY: " + ph,
      "",
      "[V4+ Styles]",
      "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour," +
        " Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline," +
        " Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
      "Style: Suflo," + font + "," + boyut + "," + birincil + "," + ikincil + "," +
        assRenk(st.konturRenk) + "," + arkaRenk + "," +
        "-1,0,0,0,100,100," + rec.spacing + ",0," + kenarBicim + "," + konturDegeri + "," + golge + "," +
        st.konum + "," + rec.marginLR + "," + rec.marginLR + "," + altBosluk + ",1",
      "",
      "[Events]",
      "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
    ];

    function olay(bas0, son0, metin) {
      bas.push("Dialogue: 0," + assTc(bas0) + "," + assTc(son0) + ",Suflo,,0,0,0,," + metin);
    }

    // Satır bazlı animasyon etiketi (satırın tamamına uygulanır)
    function satirEtiketi() {
      if (anim === "fade") return "{\\fad(180,180)}";
      if (anim === "slide") {
        var c = assCapa(st.konum, pw, ph, altBosluk);
        return "{\\move(" + c.x + "," + (c.y + 42) + "," + c.x + "," + c.y + ",0,220)\\fad(150,0)}";
      }
      if (anim === "doc") {
        var dc = assCapa(st.konum, pw, ph, altBosluk);
        var dY = Math.round(18 * hareket);
        var dMs = Math.round(320 / hareket);
        return "{\\move(" + dc.x + "," + (dc.y + dY) + "," + dc.x + "," + dc.y + ",0," + dMs + ")" +
          "\\fad(" + dMs + ",240)\\blur0.35}";
      }
      return "";
    }

    var vurguAss = assRenk(st.vurguRenk);

    if (satirKaraoke) {
      // satır modu: her satır tek olay, kelimeler gerçek konuşma anında dolar, satır kırılımı \N
      var skTag = anim === "akici" ? "\\kf" : "\\k";
      var skDil = styleLocale();
      cs.forEach(function (c) { olay(c.start, c.end, assSatirKaraoke(c, skTag, skDil)); });
    } else if (ANIMASYONLAR[anim].kelimeli) {
      assKaraokeSatirlari(cs, rec.maxWords).forEach(function (grup) {
        var sonBitis = grup[grup.length - 1].end;

        if (anim === "karaoke" || anim === "akici") {
          // akici: \kf kelimeyi soldan saga surekli boyar (kesikli \k yerine)
          var kTag = anim === "akici" ? "\\kf" : "\\k";
          var parcalar = grup.map(function (c, gi) {
            /*
             * \k sureleri ARDISIKTIR: kelimeler arasi duraklama onceki
             * kelimenin penceresine dahil edilmezse dolgu her duraklamada
             * gercek konusmadan biraz daha one kayar. Son kelime haric sure,
             * bir SONRAKI kelimenin baslangicina kadar sayilir.
             */
            var sonraki = grup[gi + 1];
            var sure = Math.max(1, Math.round(((sonraki ? sonraki.start : c.end) - c.start) * 100)); // santisaniye
            return "{" + kTag + sure + "}" + assMetin(c.text);
          });
          olay(grup[0].start, sonBitis, parcalar.join(" "));
          return;
        }

        if (anim === "premium") {
          // Premium hareket satırı parçalamaz: bütün ifade tek nefeste girer,
          // yalnızca anlam taşıyan bir kelime sıcak altınla vurgulanır.
          var pVurgu = vurguKelimesi(grup);
          var pGiris = Math.round(360 / hareket);
          var pScale = Math.max(93, 100 - Math.round(4 * hareket));
          var pMetin = grup.map(function (c, ci) {
            var k = assMetin(c.text);
            if (ci !== pVurgu) return k;
            return "{\\1c" + vurguAss + "}" + k + "{\\1c" + birincil + "}";
          }).join(" ");
          olay(grup[0].start, sonBitis,
            "{\\fad(" + pGiris + ",260)\\fscx" + pScale + "\\fscy" + pScale +
            "\\blur0.8\\t(0," + pGiris + ",0.65,\\fscx100\\fscy100\\blur0.15)}" + pMetin);
          return;
        }

        if (anim === "pop" && rec.aile === "pop") {
          // Pop ailesinde kelimeler birikmez; her vuruş temiz bir kart gibi
          // tek başına görünür. Renk ve açı kontrollü döner, ekran kirlenmez.
          var palet = [st.vurguRenk, "#45e6ff", st.renk, "#ff6b6b"];
          for (var pi = 0; pi < grup.length; pi++) {
            var popBas = grup[pi].start;
            var popSon = (pi + 1 < grup.length) ? grup[pi + 1].start : sonBitis;
            if (popSon - popBas < 0.01) popSon = popBas + 0.01;
            var popMs = Math.round(120 / hareket);
            var popAsma = Math.round(118 + 8 * hareket);
            var popAci = Math.round((pi % 2 ? 3.5 : -4.5) * hareket);
            var popRenk = assRenk(palet[pi % palet.length]);
            var popTag = "{\\1c" + popRenk + "\\3c" + assRenk(st.konturRenk) +
              "\\bord" + st.kontur + "\\shad" + rec.shadow + "\\frz" + popAci +
              "\\fscx18\\fscy18\\blur1.6\\t(0," + popMs + ",0.48,\\fscx" + popAsma +
              "\\fscy" + popAsma + "\\blur0)\\t(" + popMs + "," + (popMs + 90) +
              ",0.78,\\fscx100\\fscy100\\frz0)\\fad(0,70)}";
            olay(popBas, popSon, popTag + assMetin(grup[pi].text));
          }
          return;
        }

        /*
         * vurgu/pop/bounce: kelime başına BİR ardışık pencere.
         * Pencere i, kelime i'nin başından bir SONRAKİ kelimenin başına sürer
         * (son kelimede satırın bitişine). Olaylar hiç örtüşmediği için libass
         * çakışma kaydırması tetiklenmez, satır yerinde durur.
         */
        for (var i = 0; i < grup.length; i++) {
          var pBas = grup[i].start;
          var pSon = (i + 1 < grup.length) ? grup[i + 1].start : sonBitis;
          if (pSon - pBas < 0.01) pSon = pBas + 0.01;

          var parca = [];
          for (var j = 0; j < grup.length; j++) {
            var k = assMetin(grup[j].text);
            /*
             * \t'nin üçüncü parametresi ivme eğrisi: t^accel. accel<1 hızlı
             * başlayıp yumuşak oturur (ease-out) — "premium" hissin kaynağı
             * tam bu; doğrusal büyüme mekanik ve ucuz durur.
             */
            if (anim === "viral") {
              // Viral vurgu: bütün kısa ifade görünür, yalnız konuşulan kelime
              // sarı darbe alır. Büyük overshoot tek kelimede kaldığı için okunur.
              if (j === i) {
                var vMs = Math.round(125 / hareket);
                var vAsma = Math.round(118 + 7 * hareket);
                parca.push("{\\1c" + vurguAss + "\\3c" + assRenk(st.konturRenk) +
                  "\\bord" + (st.kontur + 1) + "\\shad" + rec.shadow +
                  "\\fscx62\\fscy62\\blur1.4\\t(0," + vMs + ",0.5,\\fscx" + vAsma +
                  "\\fscy" + vAsma + "\\blur0)\\t(" + vMs + "," + (vMs + 90) +
                  ",0.82,\\fscx100\\fscy100)}" + k + "{\\r}");
              } else {
                parca.push(k);
              }
            } else if (anim === "vurgu") {
              // satırın tamamı hep görünür; aktif kelime renk + hafif büyüme alır
              if (j === i) {
                parca.push("{\\1c" + vurguAss + "\\fscx114\\fscy114\\t(0,110,0.6,\\fscx100\\fscy100)}" + k + "{\\r}");
              } else {
                parca.push(k);
              }
            } else if (anim === "yazim") {
              /*
               * Daktilo: onceki kelimeler duruk, YENI kelime harf harf belirir.
               * Numara: ikincil renk alfasi tam seffaf ({\2a&HFF&}) + harf
               * basina \k — karaoke "henuz soylenmemis" harfleri gorunmez
               * kilar, \k sirasi geldikce harf "yazilir". Pencerenin ~%60'i
               * yazima harcanir, kalani okunur halde bekler.
               */
              if (j < i) parca.push(k);
              else if (j === i) {
                var harfler = String(grup[j].text).split("");
                var csTop = Math.max(4, Math.round((pSon - pBas) * 100));
                var per = Math.max(2, Math.min(8, Math.floor((csTop * 0.6) / Math.max(1, harfler.length))));
                var hp = "{\\2a&HFF&}";
                for (var hh = 0; hh < harfler.length; hh++) {
                  hp += "{\\k" + per + "}" + assMetin(harfler[hh]);
                }
                parca.push(hp);
              }
            } else if (j <= i) {
              // pop/bounce: kelimeler birikerek gelir; yalnız YENİ kelime animasyonlu
              if (j === i) {
                var giris = (anim === "pop")
                  ? "{\\fscx38\\fscy38\\t(0,90,0.55,\\fscx106\\fscy106)\\t(90,150,\\fscx100\\fscy100)}"
                  : "{\\fscx30\\fscy30\\t(0,85,0.5,\\fscx124\\fscy124)\\t(85,175,0.8,\\fscx100\\fscy100)}";
                parca.push(giris + k + "{\\r}");
              } else {
                parca.push(k);
              }
            }
          }
          olay(pBas, pSon, parca.join(" "));
        }
      });
    } else {
      var etiket = satirEtiketi();
      if (kelimeVerisi) {
        // kelime segmentleri var ama satır animasyonu istendi: satır olarak birleştir
        assKaraokeSatirlari(cs, rec.maxWords).forEach(function (grup) {
          var metin = grup.map(function (c) { return assMetin(c.text); }).join(" ");
          olay(grup[0].start, grup[grup.length - 1].end, etiket + metin);
        });
      } else {
        cs.forEach(function (c) {
          olay(c.start, c.end, etiket + assMetin(c.text));
        });
      }
    }
    return bas.join("\n") + "\n";
  }

  /*
   * Premiere'in createCaptionTrack'i HER çağrıda YENİ bir altyazı izi açar; var olanı
   * değiştirmenin betik yolu yok. Düzelt-uygula-düzelt döngüsünde kullanıcı farkında
   * olmadan üst üste izler biriktiriyor ve altyazılar çakışık görünüyor.
   * Çözüm: aynı sekansa ikinci kez uygulamadan önce açıkça onay iste.
   */
  var uygulananSekans = {};   // sekans adı -> son uygulama zamanı (oturum içi)
  var onayBekleyen = null;
  var kaliteOnayBekleyen = "";
  var UYGULA_ETIKET = "Normal altyazı izi ekle";

  /*
   * Stilli katman render'ı sürerken 3. adımda "İptal" (#cap-uygula-iptal; #cap-cancel düzeni): ffmpeg (parçalı
   * render'da bütün parça süreçleri) öldürülür, yarım çıktı ve geçici klasörler silinir, timeline'a dokunulmaz,
   * deneme hakkı düşmez (Pro.denemeHarca yalnız yerleştirmeden sonra). Render sürerken stil düğmesi kapalı:
   * ikinci tık ikinci render başlatmasın. katmanIptal: süren render'ın jetonu (yoksa null). katmanHazirlaniyor:
   * overlayUygula tıklamadan bitişe kadar (render başlamadan önceki KS_overlaySpec / ASS kurulumu dahil) süren iş:
   * çift tık ikinci render başlatmasın, İptal yalnız birini durdurup ötekini timeline'a koymasın.
   */
  var katmanIptal = null;
  var katmanHazirlaniyor = false;
  // 3.7 Suflo Asistan / köprü (mcpStilliEkle): overlayUygula sonucu döndürmez (düğmeler bildirimle söyler); son çalıştırmanın
  // sonucu burada tutulur: yerleşen katman { iz, satir, yeniIz, filigran, yerel } ya da yakalanan hata
  var sonKatman = null, sonKatmanHata = null;
  var katmanIptalAcilis = 0;   // düğmenin göründüğü an: çift tıkın ikinci tıkı işi hemen iptal etmesin
  function katmanIptalGoster(goster) {
    var b = el("cap-uygula-iptal");
    if (b) { b.hidden = !goster; b.disabled = false; }
    katmanIptalAcilis = goster ? Date.now() : 0;
    var st = el("cap-apply-style");
    if (goster && st) st.disabled = true;
    else if (!goster) uygulamaIpucunuGuncelle();
  }
  function katmanIptalEt(ev) {
    var j = katmanIptal;
    if (!j || j.iptalEdildi) return;
    if (K.iptalTikiGecerli && !K.iptalTikiGecerli(ev, katmanIptalAcilis)) return;
    var b = el("cap-uygula-iptal");
    if (b) b.disabled = true;
    if (K.log) K.log("[katman] kullanici iptal etti");
    uygulaDurumu("İptal ediliyor…", "warn");
    j.iptal();
  }
  /*
   * Stilli katmanın ilerlemesi / hatası: #cap-status (1. adım; MCP durumOku onu okur) ve 3. adımda düğmenin ve
   * İptal'in hemen altındaki #cap-uygula-durum (kullanıcı uygulamayı oradan başlatır; 1. adım ekranın çok üstünde).
   */
  function uygulaDurumu(m, c) {
    status(m, c);
    var d = el("cap-uygula-durum");
    if (d) { d.className = "inline-status" + (c ? " " + c : ""); d.textContent = m || ""; }
  }

  function uygulaEtiketiniSifirla() {
    onayBekleyen = null;
    kaliteOnayBekleyen = "";
    var b = el("cap-apply");
    if (b) { b.textContent = UYGULA_ETIKET; b.classList.remove("warn"); }
    var styleBtn = el("cap-apply-style");
    if (styleBtn) styleBtn.classList.remove("warn");
    // Stil dugmesinin metni/durumu tek yerde: MOGRT ve Altyazi Efektleri ayni kurala uyar
    uygulamaIpucunuGuncelle();
  }

  /* ---------------- Animasyonlu altyazı: timeline'a overlay ---------------- */

  function mogrtCueleri() {
    var cs = cueler();
    if (segmentsMode !== "k1" && segmentsMode !== "w") return cs;
    return assKaraokeSatirlari(cs, 5).map(function (grup) {
      return {
        start: grup[0].start,
        end: grup[grup.length - 1].end,
        text: grup.map(function (cue) { return cue.text; }).join(" ")
      };
    });
  }

  async function mogrtStiliniUygula() {
    if (!secilenMogrt || !secilenMogrt.path) throw new Error("Önce bir Premiere altyazı şablonu seç.");
    if (!K.nodeOK || !K.fs || !K.fs.existsSync(secilenMogrt.path)) throw new Error("Seçili MOGRT dosyası artık bulunamıyor.");
    var cs = mogrtCueleri();
    if (!cs.length) throw new Error("Yazılacak altyazı yok.");
    var batch = "cap-" + Date.now().toString(36);
    var prep = await K.call("KS_prepareCaptionMogrt", {
      path: secilenMogrt.path,
      start: cs[0].start,
      end: cs[cs.length - 1].end,
      batch: batch
    }, 30000);
    if (!prep || !prep.ok) throw new Error(prep && prep.error ? prep.error : "Altyazı katmanı hazırlanamadı.");

    var placed = 0;
    try {
      for (var i = 0; i < cs.length; i++) {
        status("MOGRT altyazıları yerleştiriliyor… " + (i + 1) + " / " + cs.length);
        var r = await K.call("KS_placeCaptionMogrt", {
          path: secilenMogrt.path,
          track: prep.track,
          batch: batch,
          start: cs[i].start,
          end: cs[i].end,
          text: cs[i].text
        }, 60000);
        if (!r || !r.ok) throw new Error((r && r.error ? r.error : "MOGRT altyazı yerleştirilemedi.") + " (satır " + (i + 1) + ")");
        placed++;
      }
    } catch (e) {
      status("Tamamlanamayan MOGRT altyazıları geri alınıyor…", "warn");
      await K.call("KS_removeCaptionMogrtBatch", { batch: batch }, 30000);
      throw e;
    }
    status("");
    KApp.toast(placed + " altyazı · " + temizMogrtAdi(secilenMogrt) + " · " + prep.trackName, "good", 8000);
    yildizIste();
  }

  /*
   * ---------------- Altyazı Efektleri › Premiere yerel (3.3 adım 21, Beta) ----------------
   * Oluşturucunun isteğe bağlı çıktısı (varsayılan Video katmanı; yerel yol gerçek Premiere'de henüz denenmedi, Beta):
   * TranscriptAI'ın altyazı şablonu (assets/mogrt/altyazi-efekt-v1.mogrt, yazarın izniyle
   * pakette; THIRD_PARTY_NOTICES.md) aktif sekansta boş bir video izine doğrudan konur. Render yok, kelimeler ve
   * zamanlar Premiere'de düzenlenebilir. Veri js/caption-mogrt-json.js (kartlar önizlemeyle aynı, ≤45 sn / ≤8 KB
   * parçalar), yerleştirme jsx/host.jsx KS_placeCaptionJsonMogrt (JSON_Input geri okunur). Yalnız Pro: deneme hakkı
   * filigranlı video katmanını koyar (düzenlenebilir bir şablonda filigran zorlanamaz). Premiere 2022 öncesi, şablon
   * açılamıyor ya da importMGT yoksa video katmanına (libass) düşülür. Premiere yalnız eklerken çağrılır.
   */
  var CMJ = window.SufloCaptionMogrtJson || null;
  var YEREL_ANAHTAR = "suflo.efektCikti", YEREL_KAYIT = "suflo.yerelAltyaziKayit";
  var yerelDesteklenmiyor = "";   // oturumda destek yoksa ("surum" | "api") seçenek gizlenir
  var yerelFontOnbellek = null;
  // Bu oturumda "Suflo fontlarını kur"un kopyaladığı dosyalar: Premiere onları ancak yeniden başlayınca görür
  var yerelBekleyenFontlar = [];

  function yerelPlatform() { return K.MAC ? "darwin" : (K.WIN ? "win32" : (typeof process !== "undefined" ? process.platform : "")); }
  function yerelEnv() { return typeof process !== "undefined" && process.env ? process.env : {}; }

  function yerelCiktiSecili() {
    var s = el("cap-efekt-cikti"), sar = el("cap-efekt-cikti-sar");
    return !!(CMJ && AE && s && s.value === "yerel" && sar && !sar.hidden);
  }

  // Ekleme gerçekten Premiere yerel mi: seçili VE Pro. Pro'suz (deneme hakkı) ekleme paketteki fontla çizilen filigranlı
  // video katmanıdır: "kurulu değil" notu ve "Suflo fontlarını kur" ona göre değil (overlayUygula'daki koşulla aynı)
  function yerelCiktiEtkin() {
    return yerelCiktiSecili() && (typeof Pro === "undefined" || Pro.isPro());
  }

  function yerelSecenekDurumu() {
    var sar = el("cap-efekt-cikti-sar");
    if (!sar) return;
    var app = "";
    try { app = String(((window.KApp && KApp.ctx && KApp.ctx()) || {}).app || ""); } catch (e) { app = ""; }
    var eski = !!(app && CMJ && CMJ.yerelDestek(app, null).neden === "surum");
    sar.hidden = !CMJ || !AE || !!yerelDesteklenmiyor || eski;
    yerelFontNotu();
    yerelKayitNotu();
  }

  /*
   * Adobe Fonts'un (Creative Cloud) etkin fontları: sayısal adlı dosyalar; Premiere onları PostScript adıyla görür.
   * Her dosyadan yalnız başlık, tablo dizini ve name tablosu okunur; ad "Montserrat-Bold.otf" gibi listeye girer.
   */
  function adobeFontAdlari() {
    var out = [];
    if (!K.fs || !K.fs.openSync || !CMJ.adobeFontKlasorleri) return out;
    var B = null;
    try { B = require("buffer").Buffer; } catch (e) { B = null; }
    if (!B) return out;
    CMJ.adobeFontKlasorleri(yerelPlatform(), yerelEnv()).forEach(function (d) {
      var dosyalar = [];
      try { dosyalar = K.fs.readdirSync(d); } catch (e) { return; }
      dosyalar.slice(0, 4000).forEach(function (f) {
        var fd = null;
        try {
          fd = K.fs.openSync(K.path.join(d, f), "r");
          CMJ.fontPostScriptAdlari(function (konum, uz) {
            if (!(konum >= 0) || !(uz > 0)) return B.alloc(0);
            var b = B.alloc(uz);
            return b.slice(0, K.fs.readSync(fd, b, 0, uz, konum));
          }).forEach(function (ps) { out.push(ps + ".otf"); });
        } catch (e) {}
        finally { if (fd !== null) { try { K.fs.closeSync(fd); } catch (eK) {} } }
      });
    });
    return out;
  }

  /*
   * Premiere'in görebildiği fontlar: işletim sisteminin font klasörlerindeki dosya adları + Adobe Fonts'un PostScript
   * adları (ilk istekte bir kez taranır). "Suflo fontlarını kur" önbelleği tazelemez: yeni kopyalanan dosyaları
   * Premiere yeniden başlayana kadar görmez (yerelBekleyenFontlar, fontSecimi "yeniden-baslat").
   */
  function sistemFontDosyalari(tazele) {
    if (yerelFontOnbellek && !tazele) return yerelFontOnbellek;
    if (!CMJ || !K.nodeOK || !K.fs) return null;
    var out = [];
    CMJ.fontKlasorleri(yerelPlatform(), yerelEnv()).forEach(function (d) {
      try { K.fs.readdirSync(d).forEach(function (f) { out.push(f); }); } catch (e) {}
    });
    try { out = out.concat(adobeFontAdlari()); } catch (eA) {}
    yerelFontOnbellek = out;
    return out;
  }

  function yerelFontNotu() {
    var not = el("cap-yerel-font-not");
    if (!not) return;
    if (!yerelCiktiEtkin() || secilenMogrt || secilenMotorStili !== EFEKT) { not.hidden = true; return; }
    var sec = CMJ.fontSecimi(efektAyari(), sistemFontDosyalari(), { bekleyen: yerelBekleyenFontlar });
    not.hidden = !sec.yedek && !sec.italikYok;
    if (not.hidden) return;
    var metin = el("cap-yerel-font-metin");
    if (metin) metin.textContent = sec.neden === "bilinmiyor"
      ? sec.aile + " Premiere yerel çıktıda yok: Arial kullanılır, önizleme ile sonuç farklı görünebilir."
      : sec.neden === "kurulu-degil"
        ? sec.aile + " bu bilgisayarda kurulu değil: Premiere Arial çizer, önizleme ile sonuç farklı görünebilir."
        : sec.neden === "yeniden-baslat"
          ? sec.aile + " kuruldu; Premiere yeniden başlatılana kadar görmez: o zamana kadar Arial çizilir."
          : "İtalik Premiere yerel çıktıda yok: " + sec.aile + " düz çizilir, önizleme ile sonuç farklı görünebilir.";
    var kur = el("cap-yerel-font-kur");
    if (kur) kur.hidden = sec.neden !== "kurulu-degil" || !CMJ.fontKurulumPlani(yerelPlatform(), yerelEnv(), [{ dosya: "x.ttf", kaynak: "x" }]).length;
  }

  /*
   * "Suflo fontlarını kur" (isteğe bağlı): paketteki fontlar kullanıcının font klasörüne kopyalanır (yönetici izni
   * gerekmez). Windows: %LOCALAPPDATA%\Microsoft\Windows\Fonts + HKCU Fonts kaydı (reg, args dizisiyle; kabuk yok;
   * Windows 10 1809+). macOS: ~/Library/Fonts. Premiere yeni fontu yeniden başlatınca görür.
   */
  async function yerelFontlariKur() {
    if (!CMJ || !K.nodeOK || !K.fs) return;
    var dizin = K.path.join(uzantiDizini(), "fonts");
    var paket = [];
    try { paket = K.fs.readdirSync(dizin); } catch (e) { paket = []; }
    var dosyalar = CMJ.paketFontlari(paket).map(function (ad) { return { dosya: ad, kaynak: K.path.join(dizin, ad) }; });
    var plan = CMJ.fontKurulumPlani(yerelPlatform(), yerelEnv(), dosyalar);
    if (!plan.length) { KApp.toast("Fontlar bu sistemde otomatik kurulamıyor; fonts klasöründeki dosyaları elle kur.", "warn", 9000); return; }
    var kurulan = 0, hata = "";
    // Premiere'in şu an gördüğü fontlar (kurulumdan ÖNCE): yeni dosyalar oturum boyunca "bekleyen" sayılır
    sistemFontDosyalari();
    status("Suflo fontları kuruluyor…");
    for (var i = 0; i < plan.length; i++) {
      var adim = plan[i];
      try {
        K.fs.mkdirSync(adim.dizin, { recursive: true });
        var yeni = !K.fs.existsSync(adim.hedef);
        if (yeni) K.fs.copyFileSync(adim.kaynak, adim.hedef);
        if (adim.reg) {
          var r = await K.run("reg", adim.reg);
          if (!r || r.code !== 0) throw new Error((r && r.stderr) || "reg");
        }
        if (yeni) yerelBekleyenFontlar.push(K.path.basename(adim.hedef));
        kurulan++;
      } catch (e) { hata = e && e.message ? e.message : String(e); }
    }
    status("");
    // Önbellek tazelenmez: Premiere yeni fontları ancak yeniden başlayınca görür (o zamana kadar Arial + not)
    yerelFontNotu();
    if (kurulan) KApp.toast(kurulan + " Suflo fontu kuruldu. Premiere'i yeniden başlatın; yeni fontlar ancak o zaman görünür.", "good", 12000);
    if (hata) KApp.toast("Bazı fontlar kurulamadı: " + hata, "warn", 9000);
  }

  function yerelKayitOku() {
    try { var k = JSON.parse(localStorage.getItem(YEREL_KAYIT) || "null"); return k && k.batch ? k : null; } catch (e) { return null; }
  }
  function yerelKayitYaz(k) {
    try { if (k) localStorage.setItem(YEREL_KAYIT, JSON.stringify(k)); else localStorage.removeItem(YEREL_KAYIT); } catch (e) {}
  }
  function yerelKayitNotu() {
    var sar = el("cap-yerel-kayit");
    if (!sar) return;
    var k = yerelKayitOku();
    var gizli = !!(el("cap-efekt-cikti-sar") && el("cap-efekt-cikti-sar").hidden);
    sar.hidden = !k || gizli;
    var m = el("cap-yerel-kayit-metin");
    if (k && m) m.textContent = "Son yerel altyazı: " + k.adet + " klip · " + k.iz + (k.sekans ? " · " + k.sekans : "");
  }
  // Son yerel altyazı grubunu kaldır (klip adı "Suflo Caption · <grup>"; kullanıcının kendi klipleri etkilenmez).
  // Kayıt sekans kimliğini taşıyorsa grup O sekanstan kaldırılır (başka sekans açık olsa da)
  async function yerelKaldir() {
    var k = yerelKayitOku();
    if (!k) return;
    var r = await K.call("KS_removeCaptionMogrtBatch", k.sekansId ? { batch: k.batch, seqId: k.sekansId } : { batch: k.batch }, 30000);
    if (!r || !r.ok) { KApp.toast("✕ " + (r && r.error ? r.error : "Kaldırılamadı."), "bad"); return; }
    if (r.removed) { yerelKayitYaz(null); yerelKayitNotu(); KApp.toast(r.removed + " yerel altyazı klibi kaldırıldı.", "good"); }
    else KApp.toast("Kaldırılacak klip bulunamadı: altyazıların eklendiği sekansı aç ya da klipler elle silinmiş.", "warn", 8000);
  }

  function yerelDus(mesaj) {
    status("");
    KApp.toast(mesaj, "warn", 9000);
  }

  /*
   * Döner: true = yerleşti; false = video katmanına düşülmeli (uyarı gösterildi). Şablon doğrulaması tutmazsa
   * (metin sınırı) parça boyu 8 → 4 → 2 KB küçültülüp yeniden denenir; yarım kalan grup her seferinde kaldırılır.
   */
  async function yerelAltyaziUygula() {
    var sablon = K.path.join(uzantiDizini(), "assets", "mogrt", "altyazi-efekt-v1.mogrt");
    if (!K.nodeOK || !K.fs || !K.fs.existsSync(sablon)) { yerelDus("Premiere yerel şablonu bulunamadı; video katmanı ekleniyor."); return false; }
    status("Premiere yoklanıyor…");
    var probe = await K.call("KS_captionJsonMogrtProbe", {}, 15000);
    if (!probe || !probe.ok) throw new Error(probe && probe.error ? probe.error : "Premiere yanıt vermedi.");
    var destek = CMJ.yerelDestek(probe.app, probe);
    if (!destek.ok) {
      if (destek.neden === "sekans") throw new Error("Aktif sekans yok.");
      yerelDesteklenmiyor = destek.neden;
      yerelSecenekDurumu();
      yerelDus("Bu Premiere sürümü yerel altyazı şablonunu desteklemiyor (Premiere 2022 ve üstü gerekir); video katmanı ekleniyor.");
      return false;
    }
    var cs = cueler({ vurgu: true, kelimeler: true });
    if (!cs.length) throw new Error("Yazılacak altyazı yok.");
    var ayar = efektAyari(), tur = motorCueTuru();
    var w = Number(probe.width) || 1920, h = Number(probe.height) || 1080;
    var fontSec = CMJ.fontSecimi(ayar, sistemFontDosyalari(), { bekleyen: yerelBekleyenFontlar });
    var guvenliYer = !!(el("cap-guvenli-yerlesim") && el("cap-guvenli-yerlesim").checked);
    var oran = AE.sablonKonumu(ayar, { w: w, h: h, guvenli: guvenliYer, ornek: { cues: cs, cueKind: tur, dil: kirilimDili() } });
    var yer = CMJ.yerlesim(w, h, oran, { ayar: ayar });
    // Video katmanının çizip yerel şablonun çizmediği: Marka Kiti logosu, Podcast Modu konuşmacı renkleri (bildirimde)
    var kit = markaKiti();
    var logoVar = !!(kit && kit.logo && kit.logo.path);
    var kr = konusmaciRenkleri({ cues: cs });
    var konusmaciVar = !!(kr && kr.speakerColors && (kr.cues || []).some(function (c) { return typeof c.speaker === "number" && c.speaker >= 0; }));
    // Tüm parçalar yoklanan sekansa: kullanıcı arada başka sekansa geçerse host "sekans" ile durur, grup oradan kaldırılır
    var seqId = String(probe.seqId || (KApp.ctx() || {}).sequenceId || "");
    var seqAd = String(probe.seqName || (KApp.ctx() || {}).sequence || "");
    var kademeler = CMJ.BAYT_KADEMELERI;
    for (var ki = 0; ki < kademeler.length; ki++) {
      // kadraj: şablon satırı sığdırmaz; kartlar önizlemedeki gibi kadraja sığdırılmış puntoyla (Arial'a düşülünce Arial'ın genişliğiyle)
      var plan = CMJ.build(cs, ayar, { cueKind: tur, fps: probe.fps, font: fontSec.ps, punto: yer.punto, bayt: kademeler[ki],
        kadraj: { w: w, h: h, guvenli: guvenliYer }, dil: kirilimDili() });
      if (!plan.parcalar.length) throw new Error("Yazılacak altyazı yok.");
      var batch = "efk-" + Date.now().toString(36);
      // Ayak izi: her parça önce 1 saatlik şablon olarak (overwrite) düşer; iz ilk parçadan son parça + 1 saate kadar boş
      var ayak = CMJ.izAraligi(plan.parcalar);
      var prep = await K.call("KS_prepareCaptionMogrt", { path: sablon, start: ayak.start, end: ayak.end, batch: batch, expectSeqId: seqId }, 30000);
      if (!prep || !prep.ok) throw new Error(prep && prep.error ? prep.error : "Altyazı katmanı hazırlanamadı.");
      var hata = null, konumYok = 0, olcekYok = 0, yerlesen = 0;
      for (var i = 0; i < plan.parcalar.length; i++) {
        var pc = plan.parcalar[i];
        status("Premiere yerel altyazı yerleştiriliyor… " + (i + 1) + " / " + plan.parcalar.length);
        var r = await K.call("KS_placeCaptionJsonMogrt", {
          path: sablon, track: prep.track, batch: batch, start: pc.start, end: pc.end, json: pc.json,
          konum: yer.konum, konumOran: yer.konumOran, olcek: yer.olcek, iz: CMJ.SABLON.sure, expectSeqId: seqId
        }, 60000);
        if (!r || !r.ok) { hata = r || { kod: "hata", error: "Premiere yanıt vermedi." }; break; }
        yerlesen++;
        if (!r.konum) konumYok++;
        if (!r.olcek) olcekYok++;
      }
      var kayit = { batch: batch, adet: plan.parcalar.length, iz: prep.trackName, sekans: seqAd, sekansId: seqId, zaman: Date.now() };
      if (!hata) {
        yerelKayitYaz(kayit);
        yerelKayitNotu();
        status("");
        var ek = CMJ.bildirimEkleri({ font: fontSec, vurguKaybi: plan.vurguKaybi, logo: logoVar, konusmaci: konusmaciVar, konumYok: konumYok || olcekYok,
          anim: CMJ.animasyonNotu ? CMJ.animasyonNotu(ayar) : "" });
        sonKatman = { iz: String(prep.trackName || ""), satir: plan.satirSayisi, yeniIz: false, filigran: false, yerel: true };
        KApp.toast(plan.satirSayisi + " altyazı kartı · " + plan.parcalar.length + " Premiere klibi · " + prep.trackName + " · render yok" +
          (ek.length ? " · " + ek.join(" · ") : ""), ek.length ? "warn" : "good", 9000);
        yildizIste();
        return true;
      }
      // Yarım grup yoklanan sekanstan kaldırılır (etkin sekans değişmiş olsa da); kaldırılamazsa "Kaldır" için kayıt kalır
      var rm = await K.call("KS_removeCaptionMogrtBatch", seqId ? { batch: batch, seqId: seqId } : { batch: batch }, 30000);
      if (yerlesen && (!rm || !rm.ok || !(rm.removed >= yerlesen))) {
        kayit.adet = yerlesen;
        yerelKayitYaz(kayit);
        yerelKayitNotu();
      }
      if (hata.kod === "dogrulama" && ki + 1 < kademeler.length) continue;
      if (hata.kod === "sekans") throw new Error("Etkin sekans değişti; yerel altyazı yerleştirilmedi. Altyazıların konacağı sekansı açıp yeniden ekle.");
      if (["ice-aktarma", "bilesen", "sozlesme", "dogrulama"].indexOf(hata.kod) !== -1) {
        yerelDus("Premiere yerel şablonu açılamadı (" + (hata.error || hata.kod) + "); video katmanı ekleniyor.");
        return false;
      }
      throw new Error(hata.error || "Yerel altyazı yerleştirilemedi.");
    }
    return false;
  }

  /*
   * Premiere'in caption izi kelime kelime vurgu yapamıyor (ExtendScript'ten
   * caption stiline erişim de yok). Bu yüzden altyazıyı ŞEFFAF bir video
   * katmanı olarak render edip kullanıcının sekansındaki boş bir video
   * kanalına koyuyoruz: kurgusuna dokunmadan CapCut görünümü elde ediyor.
   *
   * Codec qtrle (QuickTime Animation): ölçümde ProRes 4444'ten 12 kat küçük
   * (26 MB/dk'ya karşı 317) ve 4 kat hızlı, üstelik kayıpsız RGB. Sebebi
   * içerik: karenin neredeyse tamamı değişmeyen saydam piksel, RLE bunu
   * mükemmel sıkıştırıyor. Uyumsuzluk çıkarsa ProRes 4444 yedeği var.
   */
  async function overlayUygula() {
    // Katman zaten çiziliyor: ikinci tık ikinci render başlatmaz (İptal düğmesi görünür)
    if (katmanIptal || katmanHazirlaniyor) { uygulaDurumu("Altyazı katmanı zaten hazırlanıyor: bitmesini bekle ya da İptal'e bas.", "warn"); return; }
    // Pro: animasyonlu katman (ucretsizde kanca basligiyla ortak 3 deneme hakki; deneme ciktisi filigranli)
    // AutoCaptions koleksiyonu (görünüm ya da animasyon) yalnız Pro: deneme hakkı onda geçmez, ücretsizde yalnız önizlenir
    if (typeof Pro !== "undefined" && typeof Pro.isPro === "function" && !Pro.isPro() && typeof autoCaptionsIcerigi === "function" && autoCaptionsIcerigi()) { Pro.gate("yeniEfekt"); return; }
    if (typeof Pro !== "undefined" && !Pro.gate("overlay", { deneme: true, yeniden: function () { overlayUygula().then(uygulaEtiketiniSifirla); } })) return;
    // Deneme yalniz Altyazi Efektleri icin: tercihlerden geri yuklenen bir MOGRT stili deneme kapisindan sizmasin
    if (typeof Pro !== "undefined" && !Pro.isPro() && secilenMogrt) {
      uygulaDurumu("Deneme yalnız Altyazı Efektleri için. Bir efekt görünümü seç ya da Pro'ya geç.", "warn");
      KApp.toast("Deneme yalnız Altyazı Efektleri için.", "warn");
      return;
    }
    if (segments.length === 0) return;
    /*
     * Emoji bekçisi: libass emojiyi HİÇ çizemiyor (denendi — tofu bile değil,
     * boş). Sessizce emojisiz render etmek kullanıcıyı "neden kayboldu" diye
     * bırakır; dürüst olan burada durup yol göstermek.
     */
    var emojiAtla = emojiAtlaBirKez;
    emojiAtlaBirKez = false;
    emojiAtlaDugmesi(false);
    if (!secilenMogrt && !emojiAtla && emojiIceriyorMu()) {
      uygulaDurumu("Altyazıda emoji var. Stilli katman motoru emoji çizemiyor; " +
        "emojili altyazı için \"Sekansa uygula\"yı kullan (Premiere renkli çizer), " +
        "emojileri kaldır ya da \"Emojileri bu katmanda atla\" ile emojisiz ekle (transkript değişmez).", "warn");
      emojiAtlaDugmesi(true);
      return;
    }

    // Buradan bitişe kadar ikinci tık (çift tık, tek "Timeline'a uygula") ikinci işi başlatmaz
    katmanHazirlaniyor = true;
    var stilDugmesi = el("cap-apply-style");
    if (stilDugmesi) stilDugmesi.disabled = true;
    try {
      if (secilenMogrt) {
        await mogrtStiliniUygula();
        return;
      }
      // 3.3 adım 21: Çıktı = Premiere yerel (Beta) seçiliyse (yalnız Pro; deneme hakkı filigranlı katmanı koyar)
      if (yerelCiktiSecili() && (typeof Pro === "undefined" || Pro.isPro())) {
        if (await yerelAltyaziUygula()) return;
      } else if (yerelCiktiSecili()) {
        KApp.toast("Deneme hakkı filigranlı video katmanı ekler; Premiere yerel çıktı (render yok) Pro'da.", "warn", 8000);
      }
      uygulaDurumu("Sekans bilgisi alınıyor…");
      var spec = await K.call("KS_overlaySpec", {});
      if (!spec.ok) throw new Error(spec.error);

      var g = spec.width || 1920, y = spec.height || 1080;
      // ProRes 4:4:4 tek sayı boyut kabul etmez; qtrle için de zararsız
      if (g % 2) g++;
      if (y % 2) y++;
      var fps = spec.fps > 0 ? spec.fps : 25;

      /*
       * Overlay sekansın BAŞINDAN başlar (ya da in noktasından), bu yüzden
       * altyazı zamanları o başlangıca göre kaydırılmalı: ffmpeg'in ürettiği
       * videonun 0. saniyesi, timeline'da klibin konduğu ana denk gelir.
       */
      var baslangic = (scope === "inout" && spec.inPoint > 0) ? spec.inPoint : 0;
      // "Emojileri bu katmanda atla": ASS kurulana kadar (eşzamanlı) cueler emojisiz döner; finally'de kapanır
      emojisizCikti = emojiAtla;
      var cs = cueler();
      if (!cs.length) throw new Error("Yazılacak altyazı yok.");
      var st = stil();
      // Marka Kiti logosu yalnız Altyazı Efektleri katmanında; logo varken katman seçilen kapsamın
      // sonuna kadar sürer (tüm sekans: sekans sonu, In/Out: Out noktası, klip: altyazılar boyunca)
      var kit = motorStiliMi(st.aile) ? markaKiti() : null;
      var logo = kit && kit.logo.path ? { path: kit.logo.path, kose: kit.logo.kose, oran: kit.logo.oran, guvenli: !!st.guvenli } : null;
      var sonBitis = cs[cs.length - 1].end - baslangic;
      var logoKalan = logo ? CT.logoKatmanKalan(scope, spec, baslangic, sonBitis) : 0;
      var sure = logoKalan > 0 ? CT.katmanSuresi(sonBitis, logoKalan, fps, true)
        : CT.katmanSuresi(sonBitis, (Number(spec.end) || 0) - baslangic, fps, false);

      var stilDerlemesi = null;
      var ass;
      if (motorStiliMi(st.aile)) {
        stilDerlemesi = window.SufloStyleEngine.compile(konusmaciRenkleri({
          styleId: st.aile,
          intensity: st.yogunluk,
          cueKind: motorCueTuru(),
          // kareye tam oturan zamanlar (senkron doğrulamanın karesi katmanda da aynı karede açılır; overlay-render.js)
          cues: katmanCueleri(cueler({ vurgu: true, kelimeler: true }), fps, baslangic),
          offset: baslangic,
          width: g,
          height: y,
          overrides: motorAyarlari(st),
          // kalite motoru: kart / satır kırılımı önizlemeyle aynı dilde
          dil: kirilimDili()
        }));
        ass = stilDerlemesi.ass;
      } else {
        // Eski kayitli ozel sablonlar yalnız geriye donuk uyumluluk icin kalir.
        var karaoke = segmentsMode === "k1";
        // buildAss cueler() okur: zamanlar o render boyunca katmanın karesine oturur (kaydırılmış eksende, ofs 0)
        katmanKareHizi = fps;
        try {
          ass = buildAssKaydirilmis(baslangic,
            { karaoke: karaoke, animasyon: st.animasyon, genislik: g, yukseklik: y });
        } finally { katmanKareHizi = 0; }
      }
      emojisizCikti = false;

      /*
       * Deneme hakkıyla (Pro değil) üretilen katmana sağ üstte küçük suflo.app filigranı
       * eklenir; filigransız ASS satın alma sonrası temiz yeniden oluşturmak için saklanır.
       */
      var filigranli = typeof Pro !== "undefined" && !!Pro.filigranGerekli && Pro.filigranGerekli();
      var assTemiz = ass;
      if (filigranli) {
        if (!window.SufloFiligran) throw new Error("Deneme filigranı yüklenemedi.");
        ass = window.SufloFiligran.ekle(ass, { width: g, height: y });
      }

      /*
       * Render ortak modülde (js/overlay-render.js): ASS ve paket fontları geçici klasöre
       * yazılır, ffmpeg orada çalışır (altyazı filtresi mutlak yol kabul etmez, fontsdir=.).
       */
      var fontDosyalari = (stilDerlemesi ? stilDerlemesi.fontFiles : [FONTLAR[st.font]]).filter(Boolean);
      var cikti = K.path.join(K.srtDir(), "suflo-altyazi-" + Date.now() + ".mov");
      // İptal: render boyunca (yüzde ve kalan süreyle); yerleştirme başladıktan sonra iptal yok
      var jeton = K.iptalJetonu ? K.iptalJetonu() : null;
      katmanIptal = jeton || { iptalEdildi: false, iptal: function () {} };
      katmanIptalGoster(!!jeton);
      var katman;
      try {
        katman = await window.SufloOverlayRender.render(K, {
          ass: ass, fontFiles: fontDosyalari, g: g, y: y, fps: fps, sure: sure, cikti: cikti,
          fontDizini: K.path.join(uzantiDizini(), "fonts"), logo: logo, iptal: jeton || undefined,
          durum: function (m) { if (!jeton || !jeton.iptalEdildi) uygulaDurumu(m); }
        });
      } finally {
        katmanIptal = null;
        katmanIptalGoster(false);
      }
      // render bittiği anda basılan İptal: katman konmaz, dosya silinir (timeline'a dokunulmaz, hak düşmez)
      if (jeton && jeton.iptalEdildi) {
        try { K.fs.unlinkSync(cikti); } catch (eI) {}
        var eIptal = new Error("İptal edildi");
        eIptal.iptal = true;
        throw eIptal;
      }
      if (katman && katman.logoAtlandi) KApp.toast("Marka Kiti logosu bulunamadı; katman logosuz eklendi. Ayarlar › Marka Kiti'nden logoyu yeniden seç.", "warn", 9000);

      uygulaDurumu("Timeline'a yerleştiriliyor…");
      // Premiere'deki klip adı: Altyazı Efektleri katmanı; eski kimlikler (yarım kalmış eski iş) eski adıyla
      var katmanAdi = stilDerlemesi && stilDerlemesi.id === EFEKT ? "Suflo Altyazı Efekti" : "Suflo Stil · " + (stilDerlemesi ? stilDerlemesi.id : "Özel");
      var yer = await K.call("KS_placeOverlay", { path: cikti, scope: scope, name: katmanAdi }, 120000);
      if (!yer.ok) throw new Error(yer.error);
      if (typeof Pro !== "undefined" && Pro.denemeHarca) Pro.denemeHarca("overlay", KApp.toast);   // deneme: yalniz basarida
      if (filigranli && window.SufloOverlayRender.denemeKaydet) {
        await window.SufloOverlayRender.denemeKaydet(K, Pro, {
          tur: "altyazi", start: typeof yer.start === "number" ? yer.start : baslangic, path: cikti, ad: katmanAdi,
          assTemiz: assTemiz, fontFiles: fontDosyalari, g: g, y: y, fps: fps, sure: sure,
          logo: katman && katman.logo ? logo : null
        });
      }

      sonKatman = { iz: String(yer.trackName || ""), satir: cs.length, yeniIz: !!yer.newTrack, filigran: !!filigranli, yerel: false };
      var mb = (K.fs.statSync(cikti).size / 1048576).toFixed(1);
      uygulaDurumu("");
      KApp.toast("Altyazı " + yer.trackName + " katmanına eklendi" +
        (yer.newTrack ? " (yeni katman açıldı)" : "") + " · " + mb + " MB", "good", 8000);
      yildizIste();
    } catch (e) {
      sonKatmanHata = e || new Error("?");
      // 3. adımdaki satır ve bildirim: başarısız stilli ekleme sessiz kalmasın (apply() ve MOGRT gibi)
      if (e && e.iptal) { uygulaDurumu("İptal edildi", "warn"); KApp.toast("Altyazı katmanı iptal edildi; timeline'a dokunulmadı.", "warn", 6000); }
      else { var hm = "✕ " + K.hataYardimi(e); uygulaDurumu(hm, "bad"); KApp.toast(hm, "bad", 9000); }
    } finally {
      emojisizCikti = false;
      katmanHazirlaniyor = false;
      uygulamaIpucunuGuncelle();
    }
  }

  /*
   * Overlay videosu klibin konduğu andan başlar; bu yüzden ASS zamanları
   * o başlangıca göre sıfırlanır. buildAss doğrudan cueler() okuduğu için
   * segmentleri geçici olarak kaydırıp geri koyuyoruz.
   */
  function buildAssKaydirilmis(offset, opts) {
    if (!offset) return buildAss(opts);
    // ölçülmüş kelimeler de kayar: satır modu karaoke dolgusu (assSatirKaraoke) onları okur
    var yedek = segments.map(function (s) { return { start: s.start, end: s.end, words: s.words }; });
    try {
      segments.forEach(function (s) {
        s.start -= offset; s.end -= offset;
        if (s.words) s.words = WW.kelimeleriKaydir(s.words, -offset);
      });
      return buildAss(opts);
    } finally {
      segments.forEach(function (s, i) {
        s.start = yedek[i].start; s.end = yedek[i].end;
        if (yedek[i].words) s.words = yedek[i].words;
      });
    }
  }

  /*
   * Sonuç (Yapay zekâ köprüsü / MCP kullanır; düğmeler yok sayar), normal altyazı izi yolunda her dalda:
   *   { ok:true, captionTrack:true } | { ok:false, kod, mesaj, captionTrack? }
   *   kod: altyazi_yok | ornek_sekans | kesim_sekansi | kalite_onayi | onay_gerekli | iz_olusmadi | uygulanamadi
   * Stilli yollar (Altyazı Efektleri katmanı / MOGRT) kendi arayüzlerinde bildirir: { stil: true }.
   * secenek.mcp: köprüden gelen çağrı. İki tıklık korumalar ("Yine de yeni iz ekle", "N kritik sorunla
   * yine de uygula") köprü adına KURULMAZ ve GEÇİLMEZ: ikinci tık yalnız panelde kullanıcıdan gelir.
   */
  async function apply(stilIle, secenek) {
    var mcp = !!(secenek && secenek.mcp);
    if (segments.length === 0) return { ok: false, kod: "altyazi_yok", mesaj: "There are no captions in the Suflo editor." };
    stilIle = stilIle === true;
    // Rehberin örnek altyazısı yalnız kendi "Suflo Deneme" sekansına: başka sekans açıksa uygulama
    if (ornekBelge && ornekSekansId && KApp.ctx().sequenceId && String(KApp.ctx().sequenceId) !== ornekSekansId) {
      KApp.toast("Bu örnek altyazı Suflo Deneme sekansı için. Önce o sekansı aç, sonra uygula.", "warn", 8000);
      return { ok: false, kod: "ornek_sekans", mesaj: "These are the onboarding sample captions: they only go on the 'Suflo Deneme' sequence. Open that sequence first." };
    }
    // 3.4 adım 8: kesimden sonra uyarlanan / aktarılan belge yalnız o kurgunun sekansına (başka sekansta kayık çıkar)
    if (belgeKesimAdi !== null && belgeSekansId && KApp.ctx().sequenceId && String(KApp.ctx().sequenceId) !== belgeSekansId) {
      KApp.toast(belgeKesimAdi
        ? "Bu altyazı \"" + belgeKesimAdi + "\" sekansının kurgusuna göre uyarlandı. Önce o sekansı aç, sonra uygula."
        : "Bu altyazı kesilmiş başka bir sekansın kurgusuna göre uyarlandı. Önce o sekansı aç, sonra uygula.", "warn", 8000);
      // köprü de nedeni öğrensin (çıplak return MCP'de genel "Not applied." olurdu)
      return { ok: false, kod: "kesim_sekansi", mesaj: belgeKesimAdi
        ? "These captions were re-timed to the cut sequence \"" + belgeKesimAdi + "\". Open that sequence in Premiere first, then apply."
        : "These captions were re-timed to another cut sequence. Open that sequence in Premiere first, then apply." };
    }
    if (stilIle && !secilenMogrt && !secilenMotorStili) {
      KApp.toast("Önce Altyazı Efektleri'nden bir görünüm seç ya da bir Premiere şablonu seç.", "warn");
      return { stil: true };
    }
    var rapor = qualityReport();
    var kritik = Number(rapor.bad) || 0;
    var sekans = (KApp.ctx().sequenceId || KApp.ctx().sequence || "") || "?";
    var kaliteAnahtari = stilIle ? "style" : "normal";
    var kaliteMesaj = kritik + " critical caption issue(s): the red lines in the Suflo editor. Fix them first; applying anyway is only possible from the Suflo panel.";
    var yeniIzMesaj = "Captions were already applied to this sequence: Premiere would add a SECOND caption track. Only the user can confirm that in the Suflo panel.";
    // 3.7: köprü / asistan stilli katmanda da kalite uyarısının "yine de uygula" ikinci tıkını kuramaz ve geçemez
    if (mcp && (kritik > 0 || (!stilIle && uygulananSekans[sekans]))) {
      // Köprü: panelin aynı uyarısı gösterilir, düğmeler "yine de" durumuna KURULMAZ
      var mUyari = kritik > 0
        ? kritik + " kritik altyazı sorunu var. Önce kırmızı satırları kontrol et veya Nizami düzelt'i kullan."
        : "";
      if (!stilIle && uygulananSekans[sekans]) {
        mUyari += (mUyari ? " " : "") + "Bu sekansa zaten altyazı uygulandı; devam etmek yeni bir altyazı izi ekler.";
      }
      KApp.toast(mUyari, "warn", 9000);
      return kritik > 0 ? { ok: false, kod: "kalite_onayi", mesaj: kaliteMesaj } : { ok: false, kod: "onay_gerekli", mesaj: yeniIzMesaj };
    }
    var yeniIzOnayi = !stilIle && uygulananSekans[sekans] && onayBekleyen !== sekans;
    if ((kritik > 0 && kaliteOnayBekleyen !== kaliteAnahtari) || yeniIzOnayi) {
      if (kritik > 0) kaliteOnayBekleyen = kaliteAnahtari;
      if (yeniIzOnayi) onayBekleyen = sekans;
      var uyariBtn = el(stilIle ? "cap-apply-style" : "cap-apply");
      if (uyariBtn) {
        uyariBtn.textContent = yeniIzOnayi
          ? "Yine de yeni iz ekle" + (kritik > 0 ? " · " + kritik + " sorun" : "")
          : kritik + " kritik sorunla yine de uygula";
        uyariBtn.classList.add("warn");
      }
      var uyari = kritik > 0
        ? kritik + " kritik altyazı sorunu var. Önce kırmızı satırları kontrol et veya Nizami düzelt'i kullan."
        : "";
      if (yeniIzOnayi) {
        uyari += (uyari ? " " : "") + "Bu sekansa zaten altyazı uygulandı; devam etmek yeni bir altyazı izi ekler.";
      }
      KApp.toast(uyari, "warn", 9000);
      return yeniIzOnayi ? { ok: false, kod: "onay_gerekli", mesaj: yeniIzMesaj } : { ok: false, kod: "kalite_onayi", mesaj: kaliteMesaj };
    }
    if (stilIle && !secilenMogrt && secilenMotorStili) {
      await overlayUygula();             // Pro kapisi overlayUygula icinde
      uygulaEtiketiniSifirla();
      return { stil: true };
    }
    if (stilIle) {
      if (typeof Pro !== "undefined" && !Pro.gate("mogrt")) return { stil: true };
      try {
        await mogrtStiliniUygula();
        uygulaEtiketiniSifirla();
      } catch (eMogrt) {
        status("", "");
        KApp.toast("✕ " + (eMogrt && eMogrt.message ? eMogrt.message : eMogrt), "bad", 8000);
      }
      return { stil: true };
    }
    if (uygulananSekans[sekans] && onayBekleyen !== sekans) {
      onayBekleyen = sekans;
      var btn = el("cap-apply");
      btn.textContent = "Yine de yeni altyazı izi ekle";
      btn.classList.add("warn");
      KApp.toast("Bu sekansa zaten altyazı uyguladın. Premiere var olan izi güncelleyemiyor, " +
        "YENİ bir altyazı izi ekler — eskisini silmezsen ikisi üst üste görünür.", "warn");
      return { ok: false, kod: "onay_gerekli", mesaj: yeniIzMesaj };
    }
    try {
      var srt = buildSrt({ ciftDil: ciftDilAcik() });
      if (!srt) { KApp.toast("Yazılacak altyazı metni kalmadı.", "bad"); return { ok: false, kod: "altyazi_yok", mesaj: "No caption text left to write." }; }
      // Premiere içe aktardığı SRT'yi KOPYALAMAZ, diskteki yola referans verir. Bu yüzden
      // temp'e yazmak yasak (biz ya da Windows süpürünce projedeki altyazı kırılır):
      // proje klasörü varsa oraya, yoksa kalıcı srt klasörüne yaz.
      var dir = K.srtDir();
      try {
        var pr = await K.call("KS_projectDir", {});
        if (pr.ok && pr.dir && K.fs.existsSync(pr.dir)) {
          K.fs.accessSync(pr.dir, K.fs.constants.W_OK);   // yazılamıyorsa srtDir'de kal
          dir = pr.dir;
        }
      } catch (eD) {}
      var p = K.path.join(dir, "suflo_" + Date.now() + ".srt");
      K.fs.writeFileSync(p, "﻿" + srt, "utf8");
      var r = await K.call("KS_importSrtAsCaptions", { srtPath: p });
      if (r.ok) {
        uygulananSekans[sekans] = Date.now();
        uygulaEtiketiniSifirla();
        if (r.captionTrack) {
          // Yalnızca iş gerçekten sekansa yerleştiyse taslağı sil.
          // cancelDraft şart: 1,2 sn içinde bir tuş vuruşu olduysa zamanlayıcı taslağı diriltir.
          cancelDraft();
          // Shorts transkripti ya da rehberin örneği uygulandıysa ana videonun taslağı
          // (uygulanmamış iş olabilir) silinmez, "Kurtar" teklifi de kalır
          if (!shortsYuklenen && !ornekBelge) K.clearDraft();
          if (!ornekBelge) hideRestore();
          KApp.toast("Altyazı izi oluşturuldu", "good");
          yildizIste();
          return { ok: true, captionTrack: true };
        }
        // caption izi oluşmadı: düzenlenebilir tek kopya olan taslağı SİLME
        KApp.toast("SRT projeye alındı — proje panelinden timeline'a sürükle: " + p, "good");
        return { ok: false, kod: "iz_olusmadi", captionTrack: false,
          mesaj: "The SRT was imported into the Premiere project, but Premiere did not create a caption track: drag it from the Project panel onto the timeline. Do not apply again." };
      }
      KApp.toast(r.error, "bad");
      return { ok: false, kod: "uygulanamadi", mesaj: String(r.error || "Premiere could not import the captions.") };
    } catch (e) {
      KApp.toast(e.message, "bad");
      return { ok: false, kod: "uygulanamadi", mesaj: String(e && e.message ? e.message : e) };
    }
  }

  /*
   * Emoji bekçisinin tek tıklık yolu: "Emojileri bu katmanda atla" bir sonraki stilli uygulamayı emojisiz
   * render eder (caption-text.js emojisizCueler; yalnız o katman, transkript ve emojiler editörde kalır).
   */
  var emojiAtlaBirKez = false;
  function emojiAtlaDugmesi(goster) {
    var b = el("cap-emoji-atla");
    if (b) b.hidden = !goster;
  }
  function emojileriAtlaVeUygula() {
    emojiAtlaBirKez = true;
    emojiAtlaDugmesi(false);
    return overlayUygula().then(uygulaEtiketiniSifirla);
  }

  function emojiIceriyorMu() {
    for (var i = 0; i < segments.length; i++) {
      /*
       * Yalniz GERCEKTEN renkli cizilen karakterler (kume caption-text.js EMOJI'de; Shorts
       * paketi ayni kumeyle emojiyi atar). Eski genis ☀-➿ araligi ♪ ★ ✓ gibi siradan
       * sembolleri de emoji sayip stilli katmani gereksiz yere engelliyordu.
       */
      if (CT.emojiVar(segments[i].text)) return true;
    }
    return false;
  }

  /*
   * Ucuncu basarili uygulamadan sonra BIR KEZ yildiz iste.
   * Kurallar bilincli: (1) mutlu anda sorulur, isin ortasinda degil, (2) omurde tek sefer,
   * (3) kapatilabilir ve isi engellemez. Erken veya tekrarlayan istek uruna zarar verir.
   * Sayac yildizdan sonra da surer: 5. basarili uygulama davet seridinin anidir (js/davet.js;
   * yildiz seridi acikken ya da Premiere mesgulken cikmaz, 30 gunde en cok bir kez).
   */
  function yildizIste() {
    if (typeof SufloAltyaziAkis !== "undefined" && SufloAltyaziAkis.guncelle) SufloAltyaziAkis.guncelle({ uygulandi: true });   // başarılı uygulama: 3. adım "hazır ✓"
    var s = K.settings();
    s.basariliUygulama = (s.basariliUygulama || 0) + 1;
    K.saveSettings();
    if (!s.yildizSoruldu && s.basariliUygulama >= 3) {
      s.yildizSoruldu = true;
      K.saveSettings();
      // toast yerine kalici, kapatilabilir bir serit: kullanici hazir oldugunda tiklar
      var bar = el("star-bar");
      if (bar) bar.hidden = false;
      return;
    }
    if (window.KApp && KApp.davetAni) KApp.davetAni({ type: "apply", count: s.basariliUygulama });
  }

  function initYildizBar() {
    var bar = el("star-bar");
    if (!bar) return;
    el("star-go").addEventListener("click", function () {
      K.cs.openURLInDefaultBrowser("https://github.com/" + K.REPO);
      bar.hidden = true;
    });
    el("star-close").addEventListener("click", function () { bar.hidden = true; });
  }

  /*
   * Stilli ASS dışa aktarmada buildAss'in karaoke (segmentler kelime / parça cue'su) bilgisi: k1 ve wN
   * (kc hariç: ASS'te metin katlanıyordu). wN ölçülmüş kelime taşırken karaoke / akıcı dolgu, katman
   * yolundaki gibi (karaoke = k1) her cue'nun içinde gerçek kelime zamanıyla dolar (assSatirKaraoke);
   * N kelimelik parçalar tek \k birimi olarak dolmaz. Kelimesiz wN ve diğer animasyonlar eski yolda kalır.
   */
  function assKelimeVerisi(mod, animasyon, segs) {
    if (mod === "k1") return true;
    if (mod !== "w") return false;
    var satirDolgu = animasyon === "karaoke" || animasyon === "akici";
    return !(satirDolgu && (segs || []).some(function (s) { return s && s.words && s.words.length; }));
  }

  /*
   * Çeviri belgesinde dosya adına dil eki (suflo-altyazi.en.srt): çevrimdışı İngilizce (-tr) ya da
   * LLM çevirisinin hedef dili. Çift dilli dışa aktarmada ek yok (dosyada iki dil var).
   */
  function dosyaDilEki() {
    if (ciftDilAcik()) return "";
    var d = (ceviriDili && ceviriVar() ? ceviriDili : "") || (cevrimdisiEn() ? "en" : "");
    return /^[a-z]{2,3}$/.test(d) ? "." + d : "";
  }

  // yeni === true: aynı adlı dosyanın üzerine yazılmaz (ad-2, ad-3 …; 99'dan sonra zaman damgası)
  function saveToDesktop(name, content, yeni) {
    var dir = K.path.join(K.os.homedir(), "Desktop");
    if (!K.fs.existsSync(dir)) dir = K.os.homedir();
    if (yeni === true && K.fs.existsSync(K.path.join(dir, name))) {
      var nokta = name.indexOf("."), kok = nokta > 0 ? name.slice(0, nokta) : name, uz = nokta > 0 ? name.slice(nokta) : "";
      var aday = "";
      for (var i = 2; i < 100 && !aday; i++) if (!K.fs.existsSync(K.path.join(dir, kok + "-" + i + uz))) aday = kok + "-" + i + uz;
      name = aday || kok + "-" + Date.now() + uz;
    }
    var p = K.path.join(dir, name);
    K.fs.writeFileSync(p, content, "utf8");
    return p;
  }

  /*
   * Seçili biçimde dosyaya yaz. ASS'te BOM YAZILMAZ: libass/ffmpeg BOM'lu [Script Info]
   * başlığını tanımıyor. SRT/VTT/TXT'te BOM Türkçe karakterler için kalsın.
   */
  function saveAs() {
    try {
      var fmt = (el("cap-export-fmt") && el("cap-export-fmt").value) || "srt";
      var kelimeModu = segmentsMode === "k1" || segmentsMode === "w"; // kc haric: ASS'te metin katlaniyordu
      var icerik, ad, bom = "﻿";
      var ek = dosyaDilEki();
      if (fmt === "txt") {
        var lines = segments.map(function (s) { return CL.duzMetin(styleText(kufurMaskele(CT.stripEmphasis(s.text)))); }).filter(Boolean);
        if (!lines.length) { KApp.toast("Yazılacak metin yok.", "bad"); return; }
        icerik = lines.join("\r\n");
        ad = "suflo-transkript" + ek + ".txt";
      } else if (fmt === "vtt") {
        icerik = buildVtt({ ciftDil: ciftDilAcik() });
        ad = "suflo-altyazi" + ek + ".vtt";
      } else if (fmt === "ass") {
        if (typeof Pro !== "undefined" && !Pro.gate("assexport")) return;    // Pro: stilli ASS
        var assStil = stil();
        if (motorStiliMi(assStil.aile)) {
          icerik = window.SufloStyleEngine.compile(konusmaciRenkleri({
            styleId: assStil.aile, intensity: assStil.yogunluk, cues: cueler({ vurgu: true, kelimeler: true }), cueKind: motorCueTuru(),
            overrides: motorAyarlari(assStil), dil: kirilimDili()
          })).ass;
        } else {
          icerik = buildAss({ karaoke: assKelimeVerisi(segmentsMode, assStil.animasyon, segments), animasyon: assStil.animasyon });
        }
        ad = "suflo-altyazi" + ek + ".ass";
        bom = "";
      } else {
        icerik = buildSrt({ ciftDil: ciftDilAcik() });
        ad = "suflo-altyazi" + ek + ".srt";
      }
      if (!icerik) { KApp.toast("Yazılacak altyazı metni kalmadı.", "bad"); return; }
      var yol = saveToDesktop(ad, bom + icerik);
      var not = (fmt === "ass" && kelimeModu) ? " · karaoke etiketleriyle" : "";
      KApp.toast("Kaydedildi: " + yol + not, "good");
    } catch (e) {
      KApp.toast(e.message, "bad");
    }
  }

  /* ---------------- Yapay zekâ köprüsü (MCP, 3.4) ---------------- */
  // Altyazı sekmesindeki düğmelerin aynı işlevleri; köprü yalnız bunları çağırır.

  function durumOku() {
    var e = el("cap-status");
    return e ? { metin: e.textContent || "", kotu: /\bbad\b/.test(e.className) } : { metin: "", kotu: false };
  }

  // Seçimi kullanıcı değiştirmiş gibi: değer + "change" (önizleme, bağımlı kutular, tercih kaydı)
  function secimDegistir(sec, deger) {
    if (!sec || sec.value === deger) return;
    sec.value = deger;
    try { sec.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
  }

  /*
   * Kapsam / dil / mod düğmelerle aynı yoldan seçilir, sonra "Altyazı oluştur" (go).
   * Önce HEPSİ doğrulanır, sonra seçilir: geçersiz çağrı kullanıcının seçimlerine dokunmaz.
   * dil "auto" = paneldeki "Otomatik" (değeri ""). mod, kullanıcının satır düzenini aynı ailedeyse
   * korur (2 satır × 42, N kelime… "satir"da kalır; yalnız aile değişirse l42 / k1).
   */
  // geri.basladi(): go() işi gerçekten başlatınca (meşgule geçince) bir kez çağrılır; köprü iş
  // kimliğini o zaman verir, başlamadan dönen ret (pro_gerekli…) kendi koduyla hemen döner
  async function mcpOlustur(o, geri) {
    o = o || {};
    if (busy) return { ok: false, hata: "mesgul", mesaj: "Caption generation is already running." };
    var OT = window.SufloOtomasyon;
    var dil = OT && OT.dilDegeri ? OT.dilDegeri(o.dil) : (o.dil === undefined ? null : (o.dil === "auto" ? "" : o.dil));
    var sec = el("cap-lang");
    if (dil !== null && sec && !Array.prototype.some.call(sec.options, function (x) { return x.value === dil; })) {
      return { ok: false, hata: "dil", mesaj: "Language not offered by Suflo: " + o.dil };
    }
    var kapsamBtn = null;
    if (o.kapsam && el("cap-scope")) {
      kapsamBtn = el("cap-scope").querySelector('button[data-s="' + o.kapsam + '"]');
      if (!kapsamBtn) return { ok: false, hata: "gecersiz", mesaj: "Unknown scope: " + o.kapsam };
    }
    if (kapsamBtn && scope !== o.kapsam) kapsamBtn.click();
    if (dil !== null) secimDegistir(sec, dil);
    var ml = el("cap-maxlen");
    if (o.mod && ml && OT && OT.satirDegeri) secimDegistir(ml, OT.satirDegeri(o.mod, ml.value));
    var bilgi = {};
    if (geri && typeof geri.basladi === "function") bilgi.basladi = geri.basladi;
    var sonuc = await go({ mcp: bilgi });
    var d = durumOku();
    if (sonuc !== true || d.kotu) {
      return { ok: false, hata: bilgi.hata || "olusturulamadi", mesaj: bilgi.mesaj || d.metin || "Caption generation did not start." };
    }
    var r = { ok: true, satir: segments.length, durum: d.metin };
    if (bilgi.topluAtlandi) r.not = "Only the first selected clip was transcribed: multi-clip captions need Suflo Pro (" + bilgi.topluAtlandi + " clip(s) skipped).";
    return r;
  }

  /*
   * "Normal altyazı izi ekle" ile aynı işlev. Sonuç apply()'ın kendi dönüşünden (durum satırından
   * DEĞİL): onay isteyen durumlar (bu sekansa zaten uygulandı, kritik kalite sorunu) köprü adına
   * geçilmez ve kurulmaz; ok:false + nedeni döner, ikinci tık yalnız panelde kullanıcıdan gelir.
   */
  async function mcpKanala() {
    if (!segments.length) return { ok: false, hata: "altyazi_yok", mesaj: "There are no captions in the Suflo editor." };
    var satir = segments.length;
    var r = await apply(false, { mcp: true });
    if (!r || typeof r !== "object" || r.stil) return { ok: false, hata: "uygulanamadi", mesaj: "Not applied." };
    if (!r.ok) return { ok: false, hata: r.kod || "uygulanamadi", mesaj: r.mesaj || "Not applied." };
    return { ok: true, satir: satir, iz: true };
  }

  /*
   * 3.7 suflo_stilli_altyazi_ekle (Suflo Asistan ve köprü): "… ile ekle" (stilli Uygula) düğmesiyle aynı yol: apply(true, { mcp })
   * → overlayUygula, kendi kapılarıyla (yeni koleksiyon denemesiz Pro.gate("yeniEfekt"), "overlay" denemesi, emoji bekçisi,
   * render İptal'i). Yalnız Altyazı Efektleri görünümü: Premiere şablonu (MOGRT) seçiliyse ayrı kapısı ("mogrt") olduğundan
   * eklenmez, nedeni döner. Sonuç dosya yolu taşımaz: satır sayısı, iz adı, yeni iz açıldı mı, filigran.
   */
  async function mcpStilliEkle() {
    if (!segments.length) return { ok: false, hata: "altyazi_yok", mesaj: "There are no captions in the Suflo editor." };
    if (katmanIptal || katmanHazirlaniyor) return { ok: false, hata: "mesgul", mesaj: "A styled caption layer is already being prepared in Suflo." };
    if (secilenMogrt) return { ok: false, hata: "sablon_secili", mesaj: "A Premiere template (MOGRT) is selected in the Captions tab. Select a Caption Effects look first (suflo_gorunum_sec)." };
    if (!secilenMotorStili) return { ok: false, hata: "gorunum_yok", mesaj: "No Caption Effects look is selected. Select one first (suflo_gorunumler, suflo_gorunum_sec)." };
    sonKatman = null; sonKatmanHata = null;
    var r = await apply(true, { mcp: true });
    if (r && r.ok === false) return { ok: false, hata: r.kod || "uygulanamadi", mesaj: r.mesaj || "Not applied." };
    if (sonKatman) {
      var k = sonKatman;
      return { ok: true, satir: k.satir, iz: k.iz, yeni_iz: k.yeniIz, filigran: k.filigran, premiere_yerel: k.yerel };
    }
    if (sonKatmanHata) {
      if (sonKatmanHata.iptal) return { ok: false, hata: "iptal", mesaj: "The styled caption layer was cancelled; the timeline was not changed." };
      return { ok: false, hata: "uygulanamadi", mesaj: String(K.hataYardimi ? K.hataYardimi(sonKatmanHata) : (sonKatmanHata.message || sonKatmanHata)) };
    }
    // Kapıda / bekçide durdu (düğme gibi kendi penceresini ya da uyarısını gösterdi): nedeni çağırana
    var izin = typeof Pro !== "undefined" && Pro.izinVar ? Pro.izinVar : null;
    if (izin && autoCaptionsIcerigi() && !izin("yeniEfekt").ok) {
      return { ok: false, hata: "pro_gerekli", mesaj: "The selected look is from the New collection: adding it needs Suflo Pro (no free trial). Previewing stays free; pick another look to use a trial." };
    }
    if (izin && !izin("overlay").ok) return { ok: false, hata: "pro_gerekli", mesaj: "The styled caption layer needs Suflo Pro (no free trial credits left)." };
    if (el("cap-emoji-atla") && !el("cap-emoji-atla").hidden) {
      return { ok: false, hata: "emoji", mesaj: "The captions contain emoji, which the styled layer cannot draw. Use suflo_altyazi_kanala (Premiere draws emoji) or remove the emoji in the editor." };
    }
    var d = el("cap-uygula-durum");
    return { ok: false, hata: "uygulanamadi", mesaj: (d && d.textContent) || "Not applied." };
  }

  // Süren stilli katman render'ını durdur (asistanın Durdur'u; panelin İptal düğmesiyle aynı jeton). Render yoksa false
  function stilliIptal() {
    var j = katmanIptal;
    if (!j || j.iptalEdildi) return false;
    if (K.log) K.log("[katman] asistan durdurdu");
    uygulaDurumu("İptal ediliyor…", "warn");
    j.iptal();
    return true;
  }

  // SRT / VTT / TXT yalnız proje klasörüne (yol seçilemez); var olan dosyanın üstüne yazılmaz
  async function mcpDisari(bicim) {
    if (!segments.length) return { ok: false, hata: "altyazi_yok", mesaj: "There are no captions in the Suflo editor." };
    if (["srt", "vtt", "txt"].indexOf(bicim) === -1) return { ok: false, hata: "gecersiz", mesaj: "srt, vtt or txt" };
    var pd = await K.call("KS_projectDir");
    var dir = pd && pd.ok ? String(pd.dir || "") : "";
    if (!dir) return { ok: false, hata: "proje_kaydedilmemis", mesaj: "Save the Premiere project first: captions are written next to the project file." };
    var ek = dosyaDilEki(), icerik, ad;
    if (bicim === "txt") {
      icerik = segments.map(function (s) { return CL.duzMetin(styleText(kufurMaskele(CT.stripEmphasis(s.text)))); }).filter(Boolean).join("\r\n");
      ad = "suflo-transkript" + ek + ".txt";
    } else if (bicim === "vtt") {
      icerik = buildVtt({ ciftDil: ciftDilAcik() });
      ad = "suflo-altyazi" + ek + ".vtt";
    } else {
      icerik = buildSrt({ ciftDil: ciftDilAcik() });
      ad = "suflo-altyazi" + ek + ".srt";
    }
    if (!icerik) return { ok: false, hata: "altyazi_yok", mesaj: "No caption text to write." };
    // Proje klasörü yazılamıyorsa (salt okunur paylaşım / dolu disk) yol söylemeden dön
    try { K.fs.accessSync(dir, K.fs.constants.W_OK); }
    catch (eW) { return { ok: false, hata: "yazilamiyor", mesaj: "The Premiere project folder is not writable, so the captions could not be saved there." }; }
    var nokta = ad.lastIndexOf("."), kok = ad.slice(0, nokta), uz = ad.slice(nokta), hedef = ad;
    for (var i = 2; K.fs.existsSync(K.path.join(dir, hedef)) && i < 1000; i++) hedef = kok + "-" + i + uz;
    try { K.fs.writeFileSync(K.path.join(dir, hedef), "\uFEFF" + icerik, "utf8"); }
    catch (eY) { return { ok: false, hata: "yazilamiyor", mesaj: "Could not write " + hedef + " (" + String(eY && eY.code ? eY.code : "error") + ")." }; }
    return { ok: true, dosya: hedef };
  }

  /* ---------------- Başlat ---------------- */

  /*
   * Parti 4: üç adımlı akış (js/altyazi-akis.js). Bağlayıcı yalnız durumu okur; tek "Timeline'a uygula" düğmesi
   * #cap-apply-style / #cap-apply'ye (AE'de #ae-ekle-stil / #ae-ekle) tıklar, uygulama yolları ve Pro kapıları aynen kalır.
   * Bağlayıcının guncelle'si: stil değişince (uygulamaIpucunuGuncelle), iş başlayıp bitince (setBusy), başarılı uygulamada (yildizIste).
   */
  function akisBagla() {
    var A = window.SufloAltyaziAkis;
    if (!A || !A.bagla) return;
    A.bagla({
      belge: document,
      depo: function () { return window.localStorage; },
      durum: function () {
        // üretim durumu setBusy'den gelir (guncelle({ uretiliyor })), "busy" değil: başka araçların transkripsiyonu sayılmaz
        return { altyaziVar: segments.length > 0, stilSecili: !!secilenMotorStili && !secilenMogrt, mogrtSecili: !!secilenMogrt };
      },
      // tür değişince 3. adımın ipucu ("Düz altyazı izi" seçiliyken stilli yolu anlatmasın)
      turDegisti: function () { uygulamaIpucunuGuncelle(); }
    });
    onSonuc(function (bilgi) { A.sonucGeldi(bilgi); });
  }

  function init() {
    el("cap-go").addEventListener("click", go);
    if (el("cap-cancel")) el("cap-cancel").addEventListener("click", iptalEt);
    if (el("cap-uygula-iptal")) el("cap-uygula-iptal").addEventListener("click", katmanIptalEt);
    el("cap-apply").addEventListener("click", function () { apply(false); });
    el("cap-apply-style").addEventListener("click", function () { apply(true); });
    el("cap-save").addEventListener("click", saveAs);
    el("cap-import-srt").addEventListener("click", function (e) { e.preventDefault(); importSrt(); });
    el("cap-preset-save").addEventListener("click", saveUserPreset);
    el("cap-translate-go").addEventListener("click", translateAll);
    if (el("cap-paket-go")) el("cap-paket-go").addEventListener("click", cokDilliPaket);
    el("cap-revert").addEventListener("click", revertTranslate);
    el("cap-fr-go").addEventListener("click", findReplace);
    el("cap-fr-glossary").addEventListener("click", addToGlossary);
    el("cap-undo").addEventListener("click", undo);
    senkronSeritKur();
    el("cap-redo").addEventListener("click", redo);
    el("cap-shift-back").addEventListener("click", function () { shiftAll(-0.5); });
    el("cap-shift-fwd").addEventListener("click", function () { shiftAll(0.5); });
    el("cap-add-line").addEventListener("click", function () { insertAfter(segments.length - 1); });
    if (el("cap-editor-search")) el("cap-editor-search").addEventListener("input", function () {
      editorQuery = this.value || "";
      applyEditorFilters();
    });
    if (el("cap-filter-issues")) el("cap-filter-issues").addEventListener("click", function () {
      editorOnlyIssues = !editorOnlyIssues;
      this.classList.toggle("on", editorOnlyIssues);
      applyEditorFilters();
    });
    if (el("cap-auto-fix")) el("cap-auto-fix").addEventListener("click", qualityAutoFix);
    if (el("cap-auto-emoji")) el("cap-auto-emoji").addEventListener("click", otomatikEmoji);
    otomatikEmojiAyarlariniBagla();
    if (el("cap-dolgu-sil")) el("cap-dolgu-sil").addEventListener("click", dolgulariCikar);
    if (el("cap-emoji-atla")) el("cap-emoji-atla").addEventListener("click", emojileriAtlaVeUygula);
    if (el("cap-auto-vurgu")) el("cap-auto-vurgu").addEventListener("click", otomatikVurgu);
    if (el("cap-guvenli-alan")) el("cap-guvenli-alan").addEventListener("change", function () {
      var v = el("cap-render-onizleme");
      if (v && !v.hidden) { onizlemeDurdur(); motorCizimiBaslat(function () { return false; }); }
    });
    if (el("cap-proofread")) el("cap-proofread").addEventListener("click", proofreadAll);
    if (el("cap-learn-last")) el("cap-learn-last").addEventListener("click", learnLastCorrection);
    if (el("cap-history")) el("cap-history").addEventListener("click", function () {
      var menu = el("cap-history-menu");
      renderHistory();
      menu.hidden = !menu.hidden;
    });
    initYildizBar();
    efektAnimSeciminiDoldur();
    gorunumleriCiz();
    // Emoji seçici ayrı modülde (js/emoji-picker.js); altyazı durumuna bu arayüzle bağlanır
    if (window.KEmojiPicker) {
      KEmojiPicker.init({
        segments: function () { return segments; },
        kaydet: saveDraftSoon,
        onizle: onizlemeCiz,
        uzantiDizini: uzantiDizini
      });
    }
    // acilista secili sablonu kartlara yansit
    if (el("cap-preset") && el("cap-preset").value) stilKartiIsaretle(el("cap-preset").value);

    efektKontrolleriniBagla();
    yerelCiktiBagla();
    if (el("cap-onizleme-oynat")) el("cap-onizleme-oynat").addEventListener("click", onizlemeOynat);
    // 3.3 adım 17: önizlemede sürükleyerek konum (yalnız etkileşimde; açılışta çağrı yok)
    konumSurukleBagla();
    efektBagimliDurum();

    /* İnce ayar: paylaş, kod yapıştır, .suflo-stil, varsayılana dön, Marka Kiti */
    if (el("cap-stil-paylas")) el("cap-stil-paylas").addEventListener("click", stilPaylas);
    if (el("cap-stil-disa")) el("cap-stil-disa").addEventListener("click", stilDisaAktar);
    if (el("cap-stil-ice")) el("cap-stil-ice").addEventListener("click", stilIceAktar);
    if (el("cap-ia-varsayilan")) el("cap-ia-varsayilan").addEventListener("click", varsayilanaDon);
    if (el("cap-stil-kod-uygula")) el("cap-stil-kod-uygula").addEventListener("click", function () {
      if (stilKoduUygula(el("cap-stil-kod").value)) el("cap-stil-kod").value = "";
    });
    if (el("cap-stil-kod")) el("cap-stil-kod").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); if (stilKoduUygula(el("cap-stil-kod").value)) el("cap-stil-kod").value = ""; }
    });
    if (el("cap-stil-yazar")) {
      el("cap-stil-yazar").value = K.settings().stilYazar || "";
      el("cap-stil-yazar").addEventListener("change", function () {
        K.settings().stilYazar = String(el("cap-stil-yazar").value || "").trim().slice(0, 32);
        K.saveSettings();
      });
    }
    sonKit = kitHam();
    document.addEventListener("suflo:markaKiti", markaKitiDegisti);
    if (el("cap-onizleme-kare")) el("cap-onizleme-kare").addEventListener("click", kareTazele);

    // Satır uzunluğu karaoke'ye geçince vurgu rengi anlam kazanır: önizleme onu da yansıtsın
    if (el("cap-maxlen")) {
      el("cap-maxlen").addEventListener("change", function () {
        onizlemeDurdur();
        vurguKutusuDurumu();
        kelimeSiniriDurumu();
        motorSecenekDurumu();
        onizlemeCiz();
      });
    }
    // Kelime sınırı: 0 kapalı, 2..12 (1 yazılırsa 2 olur); tercihlerle saklanır, yeni transkriptte geçerli
    if (el("cap-kelime-siniri")) {
      el("cap-kelime-siniri").addEventListener("change", function () {
        this.value = String(kelimeSiniri());
        savePrefs();
      });
    }
    vurguKutusuDurumu();
    onizlemeCiz();
    // panel genişleyince ölçek değişir; önizleme yeniden çizilmeli (CEF 74'te sahnenin oranlı boyu da)
    window.addEventListener("resize", function () {
      if (sahneYedekOb) sahneYedekBoyut(el("cap-sahne"), sahneYedekOb);
      onizlemeCiz();
    });

    // Ctrl+Z / Ctrl+Y — metin alanında yazarken tarayıcının kendi geri alması çalışsın
    document.addEventListener("keydown", function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      var t = e.target;
      var yaziyor = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      var k = e.key.toLowerCase();
      if (k === "f" && el("cap-result") && !el("cap-result").hidden) {
        e.preventDefault(); el("cap-editor-search").focus(); el("cap-editor-search").select();
      }
      else if (k === "z" && !e.shiftKey && !yaziyor) { e.preventDefault(); undo(); }
      else if ((k === "y" || (k === "z" && e.shiftKey)) && !yaziyor) { e.preventDefault(); redo(); }
    });

    ensureUserPresetOption();

    // Yarım kalmış transkript varsa kurtarmayı öner
    try {
      var d = K.loadDraft();
      if (d) {
        setTimeout(function () {
          KApp.toast("Yarım kalmış transkript var (" + d.segments.length +
            " satır). Kurtarmak için Altyazı sekmesindeki düğmeye bas.", "good");
          var b = el("cap-restore");
          if (b) {
            b.hidden = false;
            b.textContent = "Kurtar: " + d.segments.length + " satır" +
              (d.sequence ? " · " + d.sequence : "");
            b.onclick = function () { restoreDraft(d); b.hidden = true; };
          }
        }, 1500);
      }
    } catch (eD) {}

    Array.prototype.forEach.call(el("cap-scope").querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(el("cap-scope").querySelectorAll("button"), function (x) {
          x.classList.remove("on");
        });
        b.classList.add("on");
        scope = b.dataset.s;
        el("cap-go-scope").textContent = b.textContent;
        renderTracks(KApp.ctx(), true);
        refreshButton();
      });
    });

    el("cap-groq-link").addEventListener("click", function (e) {
      e.preventDefault();
      K.cs.openURLInDefaultBrowser("https://console.groq.com/keys");
    });
    el("cap-local-install").addEventListener("click", function (ev) {
      // İptal'e çift tıkın ikinci tıkı kurulumu yeniden başlatmasın (app.js kurulumTikiGecerli)
      if (KApp.kurulumTikiGecerli && !KApp.kurulumTikiGecerli(ev)) return;
      // Rehber açıksa hızlı başlangıç: dile uygun küçük model, ffmpeg arkada, GPU sonra
      var rehber = window.KOnboarding && KOnboarding.kurulumSecenekleri ? KOnboarding.kurulumSecenekleri() : null;
      KApp.installLocalWhisper(el("cap-local-install"), rehber);
    });
    el("cap-key-save").addEventListener("click", function () {
      if (anahtarKaydet(el("cap-key-input").value)) KApp.toast("Anahtar kaydedildi", "good");
    });

    // şablon seçimi kontrolleri günceller; elle değişiklik şablonu "Özel"e düşürür
    el("cap-preset").addEventListener("change", function () {
      applyPreset(this.value);
      savePrefs();
    });
    digerDilleriEkle();
    ["cap-maxlen", "cap-case", "cap-punct", "cap-lang"].forEach(function (id) {
      el(id).addEventListener("change", function () {
        if (id !== "cap-lang") el("cap-preset").value = "";
        if (id === "cap-lang") { glifUyarisi(); motorSecenekDurumu(); }
        savePrefs();
      });
    });
    loadPrefs();
    // Yerel motor seçenekleri (3.2 adım 5): DTW ayarı Ayarlar'da saklanır (motor okur), çevrimdışı
    // İngilizce altyazı tercihiyle; değişiklikte yalnız ayar yazılır, Premiere çağrısı yok
    if (el("cap-dtw")) {
      el("cap-dtw").checked = K.settings().dtw === true;
      el("cap-dtw").addEventListener("change", function () {
        K.settings().dtw = this.checked;
        K.saveSettings();
        motorSecenekDurumu();
      });
    }
    if (el("cap-dtw-yeniden")) el("cap-dtw-yeniden").addEventListener("click", function (e) {
      if (e && e.preventDefault) e.preventDefault();
      var anahtar = aktifDtwAnahtari();
      var st = K.settings();
      if (anahtar && st.dtwKapali && typeof st.dtwKapali === "object") { delete st.dtwKapali[anahtar]; K.saveSettings(); }
      K.log("[altyazı] DTW otomatik kapatma kaydi silindi: " + anahtar);
      motorSecenekDurumu();
      KApp.toast("DTW bir sonraki transkriptte yeniden denenecek", "good");
    });
    if (el("cap-cevir-en")) el("cap-cevir-en").addEventListener("change", function () { motorSecenekDurumu(); savePrefs(); });
    if (el("cap-cevir-en-gec")) el("cap-cevir-en-gec").addEventListener("click", function (e) {
      if (e && e.preventDefault) e.preventDefault();
      ceviriModelineGec();
    });
    kelimeSiniriDurumu();
    motorSecenekDurumu();
    inceAyarDurumu();
    glifUyarisi();
    // Arayüz dili değişince (Ayarlar ya da ilk açılış seçicisi): örnek sözcükler ve kayıtlı
    // tercih yoksa altyazı dili (İngilizcede Otomatik) yeni dile uyar
    if (window.SufloI18n && SufloI18n.onChange) SufloI18n.onChange(function (l) {
      if (!K.settings().capPrefs && el("cap-lang")) { el("cap-lang").value = l === "en" ? "" : "tr"; glifUyarisi(); }
      gorunumleriCiz();
      onizlemeCiz();
    });
    vurguKutusuDurumu();
    onizlemeCiz();
    stilKartiIsaretle(el("cap-preset").value);
    uygulamaIpucunuGuncelle();
    akisBagla();

    if (el("cap-shorts-al")) el("cap-shorts-al").addEventListener("click", shortsAltyazisiAl);
    var sonSekans = null;
    KApp.onContext(function (ctx) {
      shortsDugmesi(ctx);
      // başka sekansa geçildiyse bekleyen "yine de ekle" onayı düşsün
      if (ctx.sequence !== sonSekans) { sonSekans = ctx.sequence; uygulaEtiketiniSifirla(); }
      refreshButton();
      renderTracks(ctx);
      var oncekiOran = sekansOrani();
      mogrtBaglam = { width: Number(ctx.width) || 0, height: Number(ctx.height) || 0 };
      if (oncekiOran !== sekansOrani()) mogrtStilleriniCiz();
      inceAyarDurumu();   // "Platform arayüzünden kaçın" yalnız 9:16 sekansta
    });
    refreshSetup();
  }

  /*
   * Suflo Shorts sekansi acikken: ana videonun transkriptinden o anin satirlari
   * (viral.js olustururken K.settings().shortsAltyazi'ya yazar) yeniden yaziya
   * dokmeden yuklenir.
   */
  var shortsYuklenen = "";
  function shortsKaydi(ctx) {
    var id = ctx && ctx.sequenceId;
    var harita = (K.settings().shortsAltyazi) || {};
    return id && harita[id] ? { id: String(id), kayit: harita[id] } : null;
  }
  // Shorts transkriptindeki duzenlemeler kendi kaydina (ayarlar) yazilir; ana taslak korunur
  function shortsKaydiGuncelle() {
    var s = K.settings();
    var harita = s.shortsAltyazi || {};
    if (!harita[shortsYuklenen]) return;
    // ölçülmüş kelimeler settings.json'a yazılmaz (her ayar kaydında dosya baştan yazılır)
    harita[shortsYuklenen].segs = WW.kelimesizKopya(segments);
    harita[shortsYuklenen].mod = segmentsMode;
    harita[shortsYuklenen].ceviriDili = ceviriDili;
    harita[shortsYuklenen].dil = algilananDil;
    harita[shortsYuklenen].ts = Date.now();
    K.saveSettings();
  }

  function shortsDugmesi(ctx) {
    var b = el("cap-shorts-al");
    if (!b) return;
    var k = shortsKaydi(ctx);
    var goster = !!k && k.kayit.segs && k.kayit.segs.length && shortsYuklenen !== k.id;
    b.hidden = !goster;
    if (goster) b.textContent = "Bu Shorts'un altyazısını ana videodan al (" + k.kayit.segs.length + " satır)";
  }
  function shortsAltyazisiAl() {
    var k = shortsKaydi(KApp.ctx());
    if (!k) return;
    cancelDraft();   // bekleyen ana-video taslak yazimi Shorts satirlariyla calismasin
    if (segments.length) snapshot("Shorts altyazısı");
    else { undoStack.length = 0; redoStack.length = 0; refreshUndoUI(); }
    segments = JSON.parse(JSON.stringify(k.kayit.segs));
    segmentsMode = k.kayit.mod || "plain";
    shortsYuklenen = k.id;
    belgeBagla(k.id, kesimSayac, null);   // Shorts sekansının belgesi
    ornekBelge = false;
    // ceviri bilgisi satirlarda (orig) kalir; hedef dil kayittan
    ceviriDili = k.kayit.ceviriDili || "";
    algilananDil = kayitDili(k.kayit.dil, segments);   // kaydın dili (ekrandaki belgeninki değil)
    hideRestore();
    el("cap-result").hidden = false;
    el("cap-result-info").textContent = segments.length + " satır · Shorts (ana videodan)";
    render();
    shortsDugmesi(KApp.ctx());
    KApp.toast("Altyazı yüklendi: " + segments.length + " satır · yeniden yazıya dökmeye gerek yok", "good");
  }

  /*
   * Bulut/AI anahtarını kaydet (altyazı kurulum kartı ve rehberin anahtar sihirbazı).
   * Sağlayıcı kuralı: yerel motor hazırsa "local" kalır (anahtar yalnız AI metin
   * özellikleri için kullanılır), değilse Groq bulut rotası açılır. secenek.saglayici
   * "groq" ise (sihirbaz Groq'ta doğruladı) OpenAI/özel ayarı Groq'a çevrilir.
   * Ayarlar'daki alanlara da yansıtılır: yoksa sonraki "Yedeği kaydet" anahtarı siler.
   */
  function anahtarKaydet(v, secenek) {
    v = String(v || "").trim();
    if (!v) return false;
    secenek = secenek || {};
    var s = K.settings();
    s.apiKey = v;
    if (s.provider === "local" || !s.provider) {
      if (!K.whisperLocal()) s.provider = "groq";
    } else if (secenek.saglayici === "groq") {
      s.provider = "groq";
    }
    K.saveSettings();
    var ak = document.getElementById("set-apikey");
    var sp = document.getElementById("set-provider");
    if (ak) ak.value = v;
    if (sp) {
      sp.value = s.provider || "local";
      var ozel = document.getElementById("set-custom-row");
      if (ozel) ozel.hidden = sp.value !== "custom";
    }
    refreshSetup();
    ayarDegisti("anahtar");
    return true;
  }

  /*
   * Anahtarı kaydetmek altyazı sesini buluta (Groq) gönderecek mi? anahtarKaydet yerel
   * motor yokken sağlayıcıyı "groq" yapar; go() yerel motor hazır değilse bulut rotasını
   * kullanır. Sihirbaz bu durumda açık onay satırını gösterir.
   */
  function anahtarSesiBulutaGonderir() {
    if (localEngineReady()) return false;
    var s = K.settings();
    if (s.provider === "local" || !s.provider) return !K.whisperLocal();
    return true;
  }

  // Ayar değişti: AI çipleri, rehber ve motor rotası tazelensin
  function ayarDegisti(neden) {
    try { document.dispatchEvent(new CustomEvent("suflo:ayar", { detail: { neden: neden || "" } })); } catch (e) {}
  }

  /*
   * Rehberin stil adımı: Creator Punch gibi bir Suflo stilini geçici dener.
   * Tercih KAYDEDİLMEZ; stilYedegi() ile alınan önceki durum adım kapanınca
   * stilYedeginiYukle() ile geri konur — ücretsiz kullanıcının varsayılanı
   * sessizce Pro stiline dönmesin.
   */
  // Altyazı Efektleri oluşturucusunun kontrolleri (değişiklik = efekti seç; rehber bilinçli seçim sayar)
  var EFEKT_KONTROLLERI = ["cap-efekt-anim", "cap-efekt-giris", "cap-efekt-aktif", "cap-efekt-vurgu", "cap-renk-vurgu", "cap-renk", "cap-renk-kontur",
    "cap-font", "cap-efekt-kalin", "cap-efekt-italik", "cap-boyut", "cap-kontur", "cap-efekt-satir", "cap-efekt-kelime", "cap-konum",
    "cap-guvenli-yerlesim",
    // 3.3 adım 17: gölge ve arka plan kutusu
    "cap-efekt-golge", "cap-efekt-golge-renk", "cap-efekt-golge-opak", "cap-efekt-golge-mesafe", "cap-efekt-golge-yumusak",
    "cap-kutu", "cap-kutu-renk", "cap-kutu-opak",
    // Parti 5: animasyonun ek renkleri
    "cap-efekt-vurgu-kutusu", "cap-efekt-vurgu2"];
  var EFEKT_ISARETLERI = ["cap-efekt-vurgu", "cap-efekt-kalin", "cap-efekt-italik", "cap-efekt-golge"];
  /*
   * Altyazı Efektleri kontrolleri: her değişiklik efekti seçer (Premiere şablonu seçiliyse bırakır),
   * hazır görünüm çipini kaldırır, DOM önizlemesini anında, gerçek motor önizlemesini kısa
   * sakinlikten sonra tazeler ve kaydeder. Gölge / Arka plan kutusu anahtarı alt kontrollerini açar
   * (efektSonrasi → efektBagimliDurum).
   */
  // 3.3 adım 21: çıktı seçimi (Video katmanı varsayılan / Premiere yerel Beta) tarayıcı deposunda; yalnız kullanıcının
  // açıkça seçtiği değer kaydedilir ve korunur. Premiere'e açılışta gidilmez
  function yerelCiktiBagla() {
    var s = el("cap-efekt-cikti");
    if (!s) return;
    try { var v = localStorage.getItem(YEREL_ANAHTAR); if (v === "yerel" || v === "katman") s.value = v; } catch (e) {}
    s.addEventListener("change", function () {
      try { localStorage.setItem(YEREL_ANAHTAR, s.value); } catch (e) {}
      yerelFontNotu();
      uygulamaIpucunuGuncelle();
    });
    if (el("cap-yerel-font-kur")) el("cap-yerel-font-kur").addEventListener("click", function () { yerelFontlariKur(); });
    if (el("cap-yerel-kaldir")) el("cap-yerel-kaldir").addEventListener("click", function () { yerelKaldir(); });
    // Pro durumu değişince (lisans girildi / bitti) font notu ve ekleme ipucu yeni yola göre tazelenir
    if (typeof Pro !== "undefined" && Pro.on) { try { Pro.on(function () { yerelFontNotu(); uygulamaIpucunuGuncelle(); }); } catch (e) {} }
    /*
     * Premiere sürümü bağlam yoklamasıyla gelir (ilk kullanıcı etkileşiminden sonra; açılışta Premiere'e gidilmez):
     * gelince Premiere 2022 öncesinde seçenek gizlenir, ipucu video katmanına döner (ilk eklemeyi beklemeden)
     */
    if (window.KApp && KApp.onContext) {
      try {
        KApp.onContext(function () {
          var sar = el("cap-efekt-cikti-sar"), once = sar ? sar.hidden : null;
          yerelSecenekDurumu();
          if (sar && sar.hidden !== once) uygulamaIpucunuGuncelle();
        });
      } catch (eC) {}
    }
    yerelSecenekDurumu();
  }

  /*
   * Animasyon motoru v2: "Animasyon" seçicisi (#cap-efekt-anim) katalogdan (js/yazi-animasyonlari.js) dolar: ilk seçenek
   * "Klasik (giriş + vurgu ayrı)" (değer "", index.html'de), sonra her kategori bir optgroup. Ad ve açıklama Türkçe;
   * İngilizcesi i18n/en.js'ten (i18n gözlemcisi optgroup label'ını ve seçenek metnini çevirir). Tekrar çağrılırsa dolmaz.
   */
  function efektAnimSeciminiDoldur() {
    var sel = el("cap-efekt-anim"), YA = window.SufloYaziAnimasyon;
    if (!sel || !YA || !YA.gruplar || sel.querySelector("optgroup[data-anim]")) return;
    // Yeni animasyonlar ("Yeni · Pro") "Klasik"in hemen ardından; veri sırası değişmez
    yeniOnce(YA.gruplar(), function (g) { return g.id === "autocaptions"; }).forEach(function (g) {
      var grup = document.createElement("optgroup");
      // AutoCaptions koleksiyonu Suflo Pro içeriği: grup adında söylenir (önizleme ücretsiz, eklemek Pro)
      grup.label = g.id === "autocaptions" ? g.ad + " · Pro" : g.ad;
      grup.setAttribute("data-anim", g.id);
      g.animasyonlar.forEach(function (a) {
        var o = document.createElement("option");
        o.value = a.id;
        o.textContent = a.ad;
        o.title = a.aciklama;
        grup.appendChild(o);
      });
      sel.appendChild(grup);
    });
  }

  function efektKontrolleriniBagla() {
    EFEKT_KONTROLLERI.forEach(function (id) {
      var e = el(id);
      if (!e) return;
      // renk seçicide "input" anlık, diğerlerinde "change" yeterli
      var olay = e.type === "color" ? "input" : "change";
      e.addEventListener(olay, function () {
        if (id === "cap-efekt-kelime") e.value = String(efektKelimeSayisi());
        // Gölge / kutu sayı kutuları aralığa (boşsa varsayılana) döner: kutuda görünen = çizilen
        if (EFEKT_SAYILARI[id]) e.value = String(efektSayi(id, EFEKT_SAYILARI[id][0], EFEKT_SAYILARI[id][1], EFEKT_SAYILARI[id][2]));
        // Parti 5 renk seçicisi elle değişti: artık türetilmez
        if (id === "cap-efekt-vurgu-kutusu" || id === "cap-efekt-vurgu2") e.removeAttribute("data-oto");
        // Hazır konum seçildi: serbest (sürüklenmiş) konum bırakılır
        if (id === "cap-konum") { if (el("cap-konum-x")) el("cap-konum-x").value = ""; if (el("cap-konum-y")) el("cap-konum-y").value = ""; }
        efekteGec();
        secilenGorunum = "";
        efektSonrasi();
        savePrefs();
        efektOnizlemeTazele();
      });
    });
  }
  /*
   * Parti 5 renk seçicileri: data-oto="1" iken renk elle seçilmemiştir (null; motor vurgu renginden türetir, seçici
   * türetilmiş rengi gösterir). Kullanıcı rengi değiştirince işaret kalkar; kayıt / kod / görünüm null verirse geri gelir.
   */
  var ANIM_RENKLERI = { vurguKutuRenk: "cap-efekt-vurgu-kutusu", vurguRenk2: "cap-efekt-vurgu2" };
  function animRengi(id) {
    var e = el(id);
    if (!e || e.getAttribute("data-oto") === "1") return null;
    var v = String(e.value || "").toLowerCase();
    return /^#[0-9a-f]{6}$/.test(v) ? v : null;
  }
  function animRengiYaz(id, v) {
    var e = el(id);
    if (!e) return;
    if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) { e.removeAttribute("data-oto"); e.value = v.toLowerCase(); }
    else e.setAttribute("data-oto", "1");
  }
  var STIL_ALANLARI = ["cap-preset", "cap-maxlen", "cap-case", "cap-style-family", "cap-yogunluk", "cap-font",
    "cap-boyut", "cap-renk", "cap-renk-kontur", "cap-renk-vurgu", "cap-kontur", "cap-konum", "cap-animasyon",
    "cap-efekt-anim", "cap-efekt-giris", "cap-efekt-aktif", "cap-efekt-satir", "cap-efekt-kelime",
    "cap-efekt-golge-renk", "cap-efekt-golge-opak", "cap-efekt-golge-mesafe", "cap-efekt-golge-yumusak", "cap-kutu-renk", "cap-kutu-opak",
    "cap-konum-x", "cap-konum-y", "cap-efekt-vurgu-kutusu", "cap-efekt-vurgu2"];
  function stilYedegi() {
    var y = {
      alan: {},
      punct: !!(el("cap-punct") && el("cap-punct").checked),
      kutu: !!(el("cap-kutu") && el("cap-kutu").checked),
      isaret: {},
      motor: secilenMotorStili, mogrt: secilenMogrt, bekleyen: bekleyenMogrtYolu,
      gorunum: secilenGorunum, gorunumTaban: sonGorunum, kredi: stilKrediAd,
      prefs: K.settings().capPrefs ? JSON.stringify(K.settings().capPrefs) : null
    };
    STIL_ALANLARI.forEach(function (id) { var e = el(id); if (e) y.alan[id] = e.value; });
    EFEKT_ISARETLERI.forEach(function (id) { var e = el(id); if (e) y.isaret[id] = !!e.checked; });
    // Parti 5 renk seçicilerinin "türetilir" işareti
    y.oto = {};
    Object.keys(ANIM_RENKLERI).forEach(function (k) { var e = el(ANIM_RENKLERI[k]); if (e) y.oto[ANIM_RENKLERI[k]] = e.getAttribute("data-oto") === "1"; });
    return y;
  }
  function stilYedeginiYukle(y) {
    if (!y || !y.alan) return;
    onizlemeDurdur();
    STIL_ALANLARI.forEach(function (id) {
      var e = el(id);
      if (e && y.alan[id] !== undefined) e.value = id === "cap-maxlen" ? uzunlukSecimi(y.alan[id]) : y.alan[id];
    });
    if (el("cap-punct")) el("cap-punct").checked = y.punct;
    if (el("cap-kutu")) el("cap-kutu").checked = y.kutu;
    if (y.isaret) EFEKT_ISARETLERI.forEach(function (id) { if (el(id) && typeof y.isaret[id] === "boolean") el(id).checked = y.isaret[id]; });
    if (y.oto) Object.keys(y.oto).forEach(function (id) {
      if (!el(id)) return;
      if (y.oto[id]) el(id).setAttribute("data-oto", "1"); else el(id).removeAttribute("data-oto");
    });
    secilenMotorStili = y.motor || "";
    secilenMogrt = y.mogrt || null;
    bekleyenMogrtYolu = y.bekleyen || "";
    secilenGorunum = y.gorunum || "";
    sonGorunum = y.gorunumTaban || "";
    /*
     * 3.2'de alınmış (rehberin stil adımında kalmış) yedek eski bir stil kimliği taşıyabilir: loadPrefs'teki
     * gibi en yakın görünüme taşınır (yedekteki yazı tipi, renkler, konum korunur). Seçimsiz yedek de
     * Altyazı Efektleri'ne düşer (stil düğmesi kapalı kalmaz).
     */
    if (!secilenMogrt && secilenMotorStili && secilenMotorStili !== EFEKT && AE && AE.eskiStilden(secilenMotorStili, stil())) {
      sonGorunum = AE.eskiGorunum(secilenMotorStili);
      stiliYaz(efektStili(AE.eskiStilden(secilenMotorStili, stil())));
      efekteGec();
      secilenGorunum = "";
    }
    efektVarsayilan(false);
    // denenen görünüm paylaşılan kodun yazar notunu silmişti: önceki yazar geri gelir
    stilKredisi(secilenMogrt ? "" : (y.kredi || ""));
    /*
     * Kayıtlı tercihte YALNIZ görünüm alanları önceki haline döner; deneme sırasında
     * kaydedilen başka tercihler (ör. altyazı dili) korunur. Önceden tercih yoksa
     * görünüm alanları silinir (açılışta varsayılan görünüm gelir), gerisi kalır.
     */
    var s = K.settings();
    var eski = null;
    try { eski = y.prefs ? JSON.parse(y.prefs) : null; } catch (eP) { eski = null; }
    var yeni = window.SufloOnboarding ? window.SufloOnboarding.stilTercihiGeriYukle(s.capPrefs, eski) : eski;
    if (yeni) s.capPrefs = yeni; else delete s.capPrefs;
    K.saveSettings();
    // geri konan gölge / kutu anahtarı ve serbest konum: alt kontrollerin açık / kapalı hâli ve Konum satırı
    efektBagimliDurum();
    vurguKutusuDurumu();
    kelimeSiniriDurumu();
    motorSecenekDurumu();
    onizlemeCiz();
    stilKartiIsaretle(secilenMogrt ? "" : (y.alan["cap-preset"] || secilenMotorStili));
    uygulamaIpucunuGuncelle();
  }
  function stilDene(id) {
    // 3.3: rehber bir hazır görünümü (ya da eski stil kimliğini, en yakın görünümüyle) dener; tercih yazılmaz
    var gorunumId = AE ? (AE.gorunum(id) ? id : AE.eskiGorunum(id)) : null;
    if (gorunumId) gorunumUygula(gorunumId, { oynatma: false, kaydet: false });
    else {
      if (!PRESETS[id]) return false;
      if (el("cap-preset")) el("cap-preset").value = id;
      applyPreset(id);
    }
    var hedef = el("cap-adim-stil") || el("cap-efekt") || el("cap-stil-grid");   // parti 4: 2. adım "Stil seç" (başından)
    if (hedef && hedef.scrollIntoView) {
      // "Hareketi azalt" açıksa kaydırma anında (adım çubuğu da öyle: js/altyazi-akis.js)
      var azalt = false;
      try { azalt = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (eM) { azalt = false; }
      try { hedef.scrollIntoView({ behavior: azalt ? "auto" : "smooth", block: hedef.id === "cap-adim-stil" ? "start" : "center" }); } catch (eS) { hedef.scrollIntoView(); }
    }
    // Gercek stil motoru onizlemesi ffmpeg ister; yoksa sessizce atla (DOM onizlemesi kalir)
    K.findFfmpeg().then(function (ff) {
      if (!ff || !motorStiliMi(stil().aile)) return;
      if (onizlemeSaat) onizlemeDurdur();
      motorCizimiBaslat(function () { return false; });
    }).catch(function () {});
    return true;
  }

  // Diger moduller (ornegin Akilli SFX) transkripti okuyabilsin; asil dizi
  // disaridan degistirilemesin diye yalnizca sade bir kopya verilir.
  // vurgu: kullanicinin *isaretledigi* ilk kelime ve tahmini ani (Zoom / Akilli SFX kullanir)
  function segmentsSnapshot() {
    return segments.map(function (s) {
      // diğer araçlar (bölümler, viral anlar, zoom, SFX) satır başına tek metin bekler: 2 satırlık altyazı düzlenir
      var o = { start: Number(s.start) || 0, end: Number(s.end) || 0, text: CT.stripEmphasis(String(s.text || "")).replace(/\s*\n\s*/g, " ") };
      var v = CT.emphasisInfo(s);
      if (v) o.vurgu = v;
      return o;
    });
  }

  return {
    init: init,
    refreshSetup: refreshSetup,
    motorSecenekDurumu: motorSecenekDurumu,
    // Rehber (js/onboarding.js): örnek klip, hazır transkript, anahtar, stil denemesi
    go: go,
    ornekYukle: ornekYukle,
    onSonuc: onSonuc,
    anahtarKaydet: anahtarKaydet,
    ayarDegisti: ayarDegisti,
    stilYedegi: stilYedegi,
    stilYedeginiYukle: stilYedeginiYukle,
    stilDene: stilDene,
    // Kullanıcının seçili bir animasyonlu stili (Suflo stili ya da MOGRT) var mı
    stilSecili: function () { return !!(secilenMogrt || secilenMotorStili); },
    // Seçili stil bir MOGRT mi (Pro kütüphanesi; Altyazı Efektlerinin aksine deneme hakkı yok)
    mogrtSecili: function () { return !!secilenMogrt; },
    // Bilinçli görünüm değişikliği sayılan kontroller (rehber: stil yedeğini bırakır)
    stilKontrolleri: function () { return STIL_ALANLARI.concat(["cap-punct", "cap-kutu"], EFEKT_ISARETLERI); },
    // Altyazı Efektleri (3.3): oluşturucu ayarı (Shorts paketi "Altyazı sekmesindeki görünüm" için) ve görünüm uygulama
    efektAyari: function () { return efektAyari(); },
    gorunumUygula: gorunumUygula,
    // Marka Kiti kartı "Şimdiki ayarlardan doldur" için paneldeki görünüm
    stilAyarlari: function () { return stil(); },
    stilKoduUygula: stilKoduUygula,
    // Rehberin örnek klibi: altyazı yalnız bu sekansa uygulanır ("" = bilinmiyor)
    ornekHedefi: function (seqId) { ornekSekansId = seqId ? String(seqId) : ""; },
    // 3.4 adım 8: kesimden sonra altyazıyı yeni kurguya uyarla (js/kesim-altyazi.js, js/kesim-esle.js)
    kesimKaydet: kesimKaydet,
    kurguDurumu: kurguDurumu,
    kurguyaUyarla: kurguyaUyarla,
    esleKesim: esleKesim,
    yukleKelimeler: yukleKelimeler,
    belgeBilgisi: function () { return { sekansId: belgeSekansId, sira: belgeSira, kesimAdi: belgeKesimAdi, satir: segments.length }; },
    anahtarSesiBulutaGonderir: anahtarSesiBulutaGonderir,
    applyStyled: function () { return apply(true); },
    hasSegments: function () { return segments.length > 0; },
    engineReady: engineReady,
    localEngineReady: localEngineReady,
    glossaryText: glossaryText,
    parseGlossary: parseGlossary,
    getSegments: segmentsSnapshot,
    translationLang: function () { return ceviriDili; },
    // ekrandaki belgenin kayıtlı dili (algılanan / çevrimdışı İngilizce; "" = bilinmiyor): Shorts kaydı onu saklar
    documentLang: function () { return algilananDil; },
    /*
     * After Effects (deneysel, js/ae-panel.js → js/ae-plan.js plan): kompozisyona yazılacak satırlar. stilli: Altyazı
     * Efektleri (video katmanının girdisiyle aynı: *vurgu* ve ölçülmüş kelimeler, kelime stillerinin cue türü, oluşturucu
     * ayarı, "Platform arayüzünden kaçın"); değilse SRT / caption izinin düz satırları.
     */
    aeVerisi: function (stilli) {
      if (!stilli) return { cues: cueler(), cueKind: "lines", ayar: null, guvenli: false, dil: kirilimDili() };
      return { cues: cueler({ vurgu: true, kelimeler: true }), cueKind: motorCueTuru(), ayar: efektAyari(),
        guvenli: !!(el("cap-guvenli-yerlesim") && el("cap-guvenli-yerlesim").checked), dil: kirilimDili() };
    },
    // Shorts sekanslari icin ham satirlar (*vurgu* ve orig korunur) ve mod
    rawSegments: function () { return JSON.parse(JSON.stringify(segments)); },
    mode: function () { return segmentsMode; },
    refreshEngineStyles: gorunumleriCiz,
    transcribeWords: transcribeWords,
    motorKimligi: motorKimligi,
    transcriptCache: transcriptCache,
    onbellegiTemizle: onbellegiTemizle,
    // Bulut LLM (Groq/OpenAI) — ceviri ile ayni ayar ve anahtar
    chatConfig: chatConfig,
    chatCall: chatCall,
    aiDeps: aiDeps,
    // Bolum/viral basliklari ekrandaki metnin dilinde: ceviri varsa hedef dil
    language: function () { return (ceviriDili && ceviriVar() ? ceviriDili : "") || (cevrimdisiEn() ? "en" : "") || algilananDil || (el("cap-lang") && el("cap-lang").value) || arayuzDili(); },
    refreshMogrtStyles: refreshMogrtStyles,
    // Podcast Modu: mikrofonları ayrı ayrı dışa aktarırken aynı gömülü WAV presetleri
    bundledEpr: bundledEpr,
    // Yapay zekâ köprüsü (MCP, 3.4)
    mcpOlustur: mcpOlustur,
    mcpKanala: mcpKanala,
    mcpDisari: mcpDisari,
    // 3.7 Suflo Asistan: stilli altyazı katmanı (Uygula ile aynı yol) ve süren render'ın iptali
    mcpStilliEkle: mcpStilliEkle,
    stilliIptal: stilliIptal,
    mesgulMu: function () { return busy; }
  };
})();
