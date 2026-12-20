/*
 * Kesit — uygulama kabuğu
 * Sekmeler, bağlam yoklaması (seçili klip otomatik algılanır), toast bildirimleri,
 * ayarlar ve ffmpeg denetimi.
 */
window.KApp = (function () {
  "use strict";

  // Tarayıcı penceresi / Premiere iletişim kutusu DOM değil: çevirmen göremez, metin burada çevrilir
  function uiMetni(s) { return window.SufloI18n ? SufloI18n.tr(s) : s; }
  // Bir düğümün özgün (Türkçe) metni; önbelleğe alınan arayüz etiketleri bununla okunur
  function uiOzgun(n) { return window.SufloI18n && SufloI18n.orig ? SufloI18n.orig(n) : (n ? n.textContent || "" : ""); }

  function el(id) { return document.getElementById(id); }

  // Ödeme bağlantısı js/pricing.js'te: gösterilen fiyatla aynı para birimi (USD varyantı
  // yokken İngilizce arayüz de TRY ödemesini açar)
  function arayuzDili() {
    try { return window.SufloI18n ? SufloI18n.getLang() : "tr"; } catch (e) { return "tr"; }
  }
  function proCheckoutUrl(feature, consent) {
    var surum = window.K && K.VERSION ? K.VERSION : "unknown";
    // Arkadaşından aldığı davet kodunu kaydettiyse indirim ödeme sayfasına kendiliğinden gelir
    var kod = window.KDavet && KDavet.odemeKodu ? KDavet.odemeKodu() : "";
    var url = SufloPricing.checkoutUrl(arayuzDili(), feature, surum, kod);
    if (consent !== true) return url;
    // İzin tek sipariş içindir. Rastgele kimlik üretilemezse ölçümsüz ödeme devam eder.
    try {
      var bytes = new Uint8Array(16), id = "panel_";
      window.crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) id += ("0" + bytes[i].toString(16)).slice(-2);
      return url + "&checkout%5Bcustom%5D%5Bevent_id%5D=" + id;
    } catch (err) { return url; }
  }

  /*
   * Ödeme / Pro sayfasını varsayılan tarayıcıda aç. CEP'in openURLInDefaultBrowser'ı hata vermeden hiçbir şey
   * açmayabilir (kurumsal politika, varsayılan tarayıcı yok): kullanıcı boşlukta kalmasın diye her açılışta
   * kısa bir bildirim yolu söyler; çağrı istisna atarsa adres panoya kopyalanır (kopyalanamazsa bildirimde yazar).
   */
  function odemeSayfasiniAc(url) {
    var acildi = false;
    try { if (K.cs && typeof K.cs.openURLInDefaultBrowser === "function") { K.cs.openURLInDefaultBrowser(url); acildi = true; } }
    catch (e) { acildi = false; }
    if (acildi) {
      toast("Ödeme sayfası tarayıcında açılıyor. Açılmazsa: suflo.app/pro", "good", 7000);
      return true;
    }
    url = url.replace(/&checkout%5Bcustom%5D%5Bevent_id%5D=panel_[0-9a-f]{32}$/, "");
    var kopya = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(url); kopya = true; } } catch (e2) {}
    toast(kopya ? "Tarayıcı açılamadı; ödeme adresi panoya kopyalandı, tarayıcına yapıştır." : "Tarayıcı açılamadı; suflo.app/pro adresinden devam et.", "warn", 10000);
    return false;
  }

  // Davet şeridi anı: ilk kesim (magiccut.js), ilk Shorts (viral.js), 5. başarılı uygulama (captions.js)
  function davetAni(olay) {
    try { if (window.KDavet && KDavet.ani) KDavet.ani(olay); } catch (e) { K.log("davet: " + (e && e.message ? e.message : e)); }
  }

  var ctx = { hasSeq: false, sel: null, sequence: "" };
  var ctxListeners = [];
  var polling = false;

  /* ---------------- Toast ---------------- */

  // eylem (isteğe bağlı): { metin, fn } — bildirimde tek düğme (ör. "Klasörü aç")
  function toast(msg, kind, sure, eylem) {
    var box = el("toasts");
    var t = document.createElement("div");
    t.className = "toast" + (kind ? " " + kind : "");
    // DOM düğümü de olabilir: kullanıcı adları (klip, sekans) data-i18n-skip içinde çevrilmeden kalır
    if (msg && typeof msg === "object" && msg.nodeType) t.appendChild(msg);
    else t.textContent = msg;
    if (eylem && eylem.metin && typeof eylem.fn === "function") {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "btn tiny toast-eylem";
      b.textContent = eylem.metin;
      b.addEventListener("click", function () { try { eylem.fn(); } catch (e) {} });
      t.appendChild(document.createTextNode(" "));
      t.appendChild(b);
    }
    box.appendChild(t);
    setTimeout(function () {
      t.classList.add("out");
      setTimeout(function () { t.remove(); }, 300);
    }, sure || (kind === "bad" ? 5200 : 3200));
  }

  /* ---------------- Bağlam ---------------- */

  function onContext(fn) { ctxListeners.push(fn); }
  // Her başarılı yoklamada çağrılır (seçim anahtarı değişmese de): playhead, In/Out, seçili klibin yeri
  // gibi sık değişen alanlara bakan dinleyici (Hız Rampası önizlemesi) kendi anahtarını karşılaştırır
  var pollListeners = [];
  function onPoll(fn) { pollListeners.push(fn); }

  var CLAP_IC = '<svg class="ctx-ic" viewBox="0 0 16 16"><path d="M1.8 6.2 h12.4 v6.4 a1.4 1.4 0 0 1 -1.4 1.4 h-9.6 a1.4 1.4 0 0 1 -1.4-1.4 z" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="M2.2 6.2 L3.4 3.3 L14.2 4.6 L13.4 6.2" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/><path d="M6.4 3.7 L5.4 6.2 M9.9 4.1 L8.9 6.2" stroke="currentColor" stroke-width="1.1"/></svg>';

  // Klip ve sekans adı kullanıcı içeriği: İngilizce arayüzde "Giriş.mp4" "Intro.mp4" olmasın
  // (sel-name span'ı data-i18n-skip taşır)
  function renderContext() {
    var elx = el("ctx-text");
    var dot = el("host-dot");
    var strip = el("context-strip");
    // After Effects (deneysel): sekans yerine kompozisyon, klip yerine katman
    var ae = !!(window.SufloAePanel && SufloAePanel.aktif());
    if (!ctx.connected) {
      dot.className = "host-dot off";
      strip.innerHTML = CLAP_IC + '<span id="ctx-text" class="dim">' +
        (K.nodeOK ? (ae ? "After Effects'e bağlanılamadı" : "Premiere'e bağlanılamadı") : "önizleme modu — Premiere dışında") + "</span>";
      return;
    }
    dot.className = "host-dot ok";
    if (!ctx.hasSeq) {
      strip.innerHTML = CLAP_IC + (ae ? '<span id="ctx-text" class="dim">Kompozisyon yok</span><span class="pill">bir kompozisyon aç</span>'
        : '<span id="ctx-text" class="dim">Sequence yok</span><span class="pill">bir sequence aç</span>');
    } else if (ctx.sel) {
      var pill = (ctx.selCount > 1)
        ? (ae ? ctx.selCount + " katman seçili" : ctx.selCount + " klip seçili")
        : ctx.sel.dur.toFixed(1) + " sn";
      strip.innerHTML = CLAP_IC + '<span id="ctx-text" class="sel-name" data-i18n-skip></span>' +
        '<span class="pill live"></span>';
      strip.querySelector(".sel-name").textContent = ctx.sel.name;
      strip.querySelector(".pill").textContent = pill;
    } else {
      strip.innerHTML = CLAP_IC + '<span id="ctx-text" class="sel-name" data-i18n-skip></span>' +
        (ae ? '<span class="pill">Katman seçilmedi</span>' : '<span class="pill">Klip seçilmedi</span>');
      strip.querySelector(".sel-name").textContent = ctx.sequence;
    }
  }

  function esc(s) {
    var d = document.createElement("i");
    d.textContent = s || "";
    return d.innerHTML;
  }

  /*
   * Bağlam yoklaması. `polling` kilidi eşzamanlı çağrıyı engeller, ama takılı kalırsa panel
   * seçili klibi bir daha hiç görmez — bu yüzden bekçi var: makul süreyi aşan yoklama
   * terk edilmiş sayılır ve kilit açılır. K.call zaten kendi zaman aşımıyla sonuçlanıyor;
   * bu ikinci savunma katmanı.
   */
  var pollBasladi = 0;
  var POLL_BEKCI = 30000;

  async function pollContext() {
    // Premiere hala onceki bir cagriyla mesgul: yeni yoklama kuyruga girip birikmesin
    if (K.hostMesgul && K.hostMesgul()) return;
    if (polling) {
      if (Date.now() - pollBasladi < POLL_BEKCI) return;
      K.log("baglam yoklamasi takildi (" + Math.round((Date.now() - pollBasladi) / 1000) + " sn), kilit aciliyor");
      polling = false;
    }
    polling = true;
    pollBasladi = Date.now();
    try {
      var r = await K.call("KS_getContext", undefined, 20000);
      var prev = JSON.stringify({ s: ctx.sel && ctx.sel.mediaPath, n: ctx.selCount, q: ctx.sequence, qi: ctx.sequenceId, c: ctx.connected });
      if (r.ok) {
        ctx = r;
        ctx.connected = true;
      } else {
        ctx = { connected: false, hasSeq: false, sel: null, sequence: "" };
      }
      var now = JSON.stringify({ s: ctx.sel && ctx.sel.mediaPath, n: ctx.selCount, q: ctx.sequence, qi: ctx.sequenceId, c: ctx.connected });
      renderContext();
      if (prev !== now) ctxListeners.forEach(function (fn) { fn(ctx); });
      if (ctx.connected) pollListeners.forEach(function (fn) { try { fn(ctx); } catch (eP) {} });
    } finally {
      polling = false;
    }
  }

  var contextPollingBasladi = false;
  function contextPollingBaslat() {
    // 26.3'te ilk pointer olayi bazi macOS/CEP kombinasyonlarinda panele
    // ulasmiyor. Yoklama daha once baslamissa bile gercek bir kullanici
    // etkilesimi, baglam takili kalmisken anlik yeniden deneme yapabilsin.
    if (contextPollingBasladi) {
      if (!ctx.connected) guvenli("bağlam", pollContext);
      return;
    }
    contextPollingBasladi = true;
    guvenli("bağlam", pollContext);
    setInterval(function () {
      // Gizli/dock'ta pasif panel Premiere'e gereksiz host komutu gondermesin.
      if (!document.hasFocus || document.hasFocus()) pollContext();
    }, 2500);
  }

  // Kullanıcı eyleminden sonra (ör. rehber örnek klibi yeni sekansta açtı) bağlamı
  // beklemeden tazele. Yalnız tıklama işleyicilerinden çağrılır.
  function pollNow() {
    if (!contextPollingBasladi) { contextPollingBaslat(); return; }
    guvenli("bağlam", pollContext);
  }

  function contextEtkilesim() {
    // Arka planda host yoklamasi yapma: yalniz kullanici panelle gercekten
    // etkilesmisse baslat/yeniden dene. `click`, pointerdown'in Mac CEP'te
    // kayboldugu durumu; keydown ise klavye kullananlari kapsar.
    if (!ctx.connected) contextPollingBaslat();
  }

  /* ---------------- Görünüm: Altyazı ↔ Ayarlar ---------------- */

  /*
   * Suflo yalnizca altyazi yapar. Panelde iki gorunum var: Altyazi ve Ayarlar;
   * disli ikisi arasinda gidip gelir. (Sekme cubugu kaldirildi — SFX/Kesim/Motion
   * modulleri urunden cikarildi, tek modul icin sekme gostermek gurultu.)
   */
  var tabListeners = {};
  function onTab(name, fn) { tabListeners[name] = fn; }

  function goster(ad) {
    Array.prototype.forEach.call(document.querySelectorAll(".tabpane"), function (p) {
      p.classList.remove("active");
    });
    var hedef = el("tab-" + ad);
    if (hedef) hedef.classList.add("active");
    // sekme çubuğu + dişli: aktif işareti tek yerden
    Array.prototype.forEach.call(document.querySelectorAll(".tab[data-tab]"), function (b) {
      b.classList.toggle("active", b.dataset.tab === ad);
    });
    // sol menu: ayni sekmeye birden fazla girdi varsa (Yazi/Favoriler) ilkini isaretle
    var yanAktif = document.querySelector('.yan-menu .ky-oge.on[data-tab="' + ad + '"]');
    if (!yanAktif) {
      Array.prototype.forEach.call(document.querySelectorAll(".yan-menu .ky-oge"), function (x) {
        x.classList.toggle("on", x.dataset.tab === ad && !yanAktif && (yanAktif = x));
      });
    }
    if (tabListeners[ad]) tabListeners[ad]();
  }

  function ayarlardanCik() { goster("captions"); }

  function initTabs() {
    if (el("set-back")) el("set-back").addEventListener("click", ayarlardanCik);

    // Esc: ayarlar açıkken ve bir alana yazmıyorken çıkar
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (el("tab-settings").classList.contains("active")) { e.preventDefault(); ayarlardanCik(); }
    });

    // Sekmeler: dişli aç/kapa gibi davranır, diğerleri doğrudan geçer
    Array.prototype.forEach.call(document.querySelectorAll(".tab[data-tab]"), function (b) {
      b.addEventListener("click", function () {
        var ad = b.dataset.tab;
        if (ad === "settings" && el("tab-settings").classList.contains("active")) ad = "captions";
        goster(ad);
      });
    });

    // Sol menu: tum bolumler solda (Rush duzeni). data-kat tasiyanlar
    // Yazi sekmesini ilgili kategoriyle acar (Yazi Animasyonlari / Favoriler).
    Array.prototype.forEach.call(document.querySelectorAll(".yan-menu .ky-oge[data-tab]"), function (b) {
      b.addEventListener("click", function () {
        goster(b.dataset.tab);
        var kat = b.getAttribute("data-kat");
        if (kat && window.KLib && KLib.setKategori) KLib.setKategori(kat);
        Array.prototype.forEach.call(document.querySelectorAll(".yan-menu .ky-oge"), function (x) {
          x.classList.toggle("on", x === b);
        });
      });
    });
    yanMenuDaraltKur();
  }

  // Sol menü daralt / genişlet (3.4.2): ikon rayına iner; tercih bu bilgisayarda hatırlanır.
  // Dar modda her girdinin adı ipucu (title) olur. localStorage yoksa ya da bozuksa geniş açılır.
  var YAN_MENU_ANAHTAR = "suflo.yanMenuDar";
  function yanMenuDarAyarla(dar) {
    var m = el("yan-menu"), d = el("ky-daralt");
    if (!m) return;
    m.classList.toggle("dar", !!dar);
    if (d) {
      d.setAttribute("aria-expanded", dar ? "false" : "true");
      d.title = dar ? "Menüyü genişlet" : "Menüyü daralt";
    }
    Array.prototype.forEach.call(m.querySelectorAll(".ky-oge"), function (b) {
      var ad = b.querySelector(".ky-metin b");
      if (dar && ad) b.title = (ad.firstChild && ad.firstChild.nodeValue ? ad.firstChild.nodeValue : ad.textContent).trim();
      else b.removeAttribute("title");
    });
  }
  function yanMenuDaraltKur() {
    var d = el("ky-daralt");
    if (!d) return;
    var dar = false;
    try { dar = window.localStorage.getItem(YAN_MENU_ANAHTAR) === "1"; } catch (e) { dar = false; }
    yanMenuDarAyarla(dar);
    d.addEventListener("click", function () {
      var m = el("yan-menu");
      var yeni = !(m && m.classList.contains("dar"));
      yanMenuDarAyarla(yeni);
      try { window.localStorage.setItem(YAN_MENU_ANAHTAR, yeni ? "1" : "0"); } catch (e) {}
    });
  }

  /* ---------------- Araç ara (Ctrl+K / ⌘K) — 3.4 adım 20 ---------------- */

  /*
   * Saf mantık js/arac-ara.js'te (SufloAracAra): Türkçe katlama, puanlama, kayıt, favori / son kullanılan,
   * kısayol ve CEP tuş ilgisi. Burada yalnız ince DOM katmanı: #arac-ara penceresi ve üst çubuktaki #arac-ara-ac.
   * Seçim yalnız gezinir: araç satırı sol menüdeki girdiye tıklar; eylem satırı sekmeyi açar, düğmeyi bulur, odaklar
   * ve vurgular, ÇALIŞTIRMAZ (Pro kapısı, onay ve seçim denetimi aracın kendi düğmesinde). Premiere'e çağrı yok;
   * favoriler ve son kullanılanlar yalnız bu bilgisayarın localStorage'ında. Ücretsiz.
   */
  var AA = window.SufloAracAra || null;
  var arama = { acik: false, kayit: [], sonuclar: [], aktif: 0, durum: null, onceki: null, vurgu: null, vurguSaat: null,
    tutulan: null, tutulanBirak: null };
  // aramaIlgisi: ilk etkileşim oldu (ilgi kurulabilir). aramaMacTuslari: macOS'ta ⌘K için tutulan fiziksel tuşlar (e.code;
  // düzen öğrenildikçe değişir ve bu bilgisayarda saklanır: panel yeniden yüklenince ya da Premiere yeniden açılınca ilk ⌘K
  // yine Premiere'e gitmesin; inceleme 3). aramaIlgisiSon: CEP'e en son verilen liste (aynısı yeniden verilmez).
  var aramaIlgisi = false, aramaMacTuslari = AA && AA.macTuslariOku ? AA.macTuslariOku(aramaDepo()) : ["KeyK"], aramaIlgisiSon = null;

  function aramaDepo() { try { return window.localStorage || null; } catch (e) { return null; } }
  function aramaAcik() { return arama.acik; }
  // Pro rozeti yalnız bilgi: pro.js yapılandırılmadıysa (isPro true) rozet yok, markLocked ile aynı
  function proAcik() { var P = window.Pro; try { return !P || typeof P.isPro !== "function" || P.isPro(); } catch (e) { return true; } }

  /*
   * Pro penceresi, AI anahtar sihirbazı, yenilikler, YouTube onayı, preset paketi rehberi (#preset-pack-guide) ya da
   * görünen başka bir aria-modal pencere açıkken palet üstlerine açılmaz (çoğunun z-index'i paletinkinden yüksek: palet
   * arkada görünmeden açılır, odağı ve yazılanları alırdı)
   */
  function baskaPencereAcik() {
    var anahtar = el("onb-anahtar"), yt = el("yt-onay");
    if (document.querySelector(".pro-upsell-backdrop") || document.querySelector(".yenilik-arka") || document.querySelector("#preset-pack-guide") ||
      (anahtar && !anahtar.hidden) || (yt && !yt.hidden)) return true;
    var palet = el("arac-ara"), modallar = document.querySelectorAll('[aria-modal="true"]');
    for (var i = 0; i < modallar.length; i++) {
      var m = modallar[i];
      if ((palet && palet.contains(m)) || (m.closest && m.closest("[hidden]"))) continue;
      if (gorunur(m)) return true;
    }
    return false;
  }

  /*
   * CEP: Ctrl+K / ⌘K panelde tutulur (yoksa Premiere'e de gider: Kes / Add Edit). Panel açılışında değil, panel
   * ilk kez odak / tıklama / tuş alınca; önizleme sahnesinin konum tuşlarıyla birleşik tek kayıt.
   * Odak altyazı düzenleyicisinde bir düğmedeyken (AA.tusIlgisiBirakilsinMi: palet orada açılmaz) ilgi bırakılır,
   * Ctrl+K eskisi gibi Premiere'in Kes'ine gider; odak çıkınca geri kurulur (inceleme 2, aramaOdakIlgisi).
   * macOS klavye düzeni (kurucu 20.K3): ⌘ + tutulan fiziksel tuş K olmayan bir harf yazıyorsa (Türkçe F: fiziksel K = M,
   * ⌘M = Export Media) o tuş bırakılır; ⌘K tutulmayan bir tuştan geldiyse (Türkçe F: fiziksel J) o tuş eklenir: ilk
   * basış Premiere'e de gitmiş olabilir, sonrakiler panelde kalır.
   */
  function aramaIlgisiUygula() {
    if (!AA || !aramaIlgisi) return;
    var liste = [];
    try { if (!(AA.tusIlgisiBirakilsinMi && AA.tusIlgisiBirakilsinMi(document.activeElement))) liste = AA.tusIlgisi(!!K.MAC, aramaMacTuslari); }
    catch (x) { liste = []; }
    var anahtar = JSON.stringify(liste);
    if (anahtar === aramaIlgisiSon) return;
    aramaIlgisiSon = anahtar;
    try { AA.tusIlgisiAyarla("arac-ara", liste.length ? liste : ""); } catch (x2) {}
  }

  function aramaTusIlgisi(e) {
    if (!AA) return;
    aramaIlgisi = true;
    if (e && e.type === "keydown" && K.MAC) {
      var yeni = AA.yeniKisayolTusu ? AA.yeniKisayolTusu(e, true, aramaMacTuslari) : "";
      if (AA.tusDuzeniUyumsuz(e, true, aramaMacTuslari)) {
        aramaMacTuslari = aramaMacTuslari.filter(function (k) { return k !== e.code; });
        if (AA.macTuslariYaz) AA.macTuslariYaz(aramaDepo(), aramaMacTuslari);
        K.log("arac ara: Cmd+K tus ilgisi birakildi (" + e.code + " bu duzende '" + e.key + "')");
      } else if (yeni) {
        aramaMacTuslari = aramaMacTuslari.concat([yeni]);
        if (AA.macTuslariYaz) AA.macTuslariYaz(aramaDepo(), aramaMacTuslari);
        K.log("arac ara: Cmd+K bu duzende " + yeni + " tusunda, tus ilgisine eklendi");
      }
    }
    aramaIlgisiUygula();
  }

  // Odak değişti: düzenleyicinin düğmesine girdiyse ilgi bırakılır, çıktıysa geri kurulur. focusout'ta odak bir öğeye
  // geçiyorsa (relatedTarget) focusin halleder; boşluğa (gövdeye) düştüyse burada.
  function aramaOdakIlgisi(e) {
    if (e && e.type === "focusout" && e.relatedTarget) return;
    aramaIlgisiUygula();
  }

  /*
   * Seçimden sonra odak aracın düğmesinde (eylem) ya da sol menü girdisinde (araç) ve kullanıcıya "Enter'a bir kez daha
   * bas" deniyor. Odak metin kutusunda değilken CEP tuşları Premiere'e de gönderir (Enter = Render Effects In to Out,
   * Boşluk = oynat / durdur): odak o öğede kaldıkça Enter ve Boşluk panelde tutulur (AA.hedefTusIlgisi), odak gidince
   * bırakılır. Metin kutusu ve açılır liste zaten Premiere'e tuş göndermez: orada tutulmaz.
   */
  function hedefTuslariniTut(x) {
    hedefTuslariniBirak();
    if (!AA || !x || !x.addEventListener || document.activeElement !== x || AA.yaziAlaniMi(x)) return;
    var birak = function () { if (arama.tutulan === x) hedefTuslariniBirak(); };
    arama.tutulan = x;
    arama.tutulanBirak = birak;
    x.addEventListener("blur", birak);
    try { AA.tusIlgisiAyarla("arac-ara-hedef", AA.hedefTusIlgisi(!!K.MAC)); } catch (e) {}
  }

  function hedefTuslariniBirak() {
    var x = arama.tutulan;
    if (!x) return;
    if (x.removeEventListener && arama.tutulanBirak) x.removeEventListener("blur", arama.tutulanBirak);
    arama.tutulan = null;
    arama.tutulanBirak = null;
    try { AA.tusIlgisiAyarla("arac-ara-hedef", ""); } catch (e) {}
  }

  // Sol menü girdisinin özgün (Türkçe) adı; "YENİ" rozeti (em.ky-yeni) ada katılmaz
  function navAdi(b) {
    if (!b) return "";
    var s = "";
    Array.prototype.forEach.call(b.childNodes, function (n) {
      if (n.nodeType === 1 && n.classList && n.classList.contains("ky-yeni")) return;
      s += uiOzgun(n);
    });
    return s.replace(/\s+/g, " ").trim();
  }

  function navDugmesi(tab, kat) {
    var adaylar = document.querySelectorAll(".yan-menu .ky-oge[data-tab]");
    for (var i = 0; i < adaylar.length; i++) {
      if (adaylar[i].getAttribute("data-tab") === tab && (adaylar[i].getAttribute("data-kat") || "") === (kat || "")) return adaylar[i];
    }
    return null;
  }

  function aramaKaydi() {
    var navlar = [];
    Array.prototype.forEach.call(document.querySelectorAll(".yan-menu .ky-oge[data-tab]"), function (b) {
      // After Effects (deneysel): gizlenen Premiere araçları aranmaz (js/ae-panel.js data-ae-gizli)
      if (b.hasAttribute && b.hasAttribute("data-ae-gizli")) return;
      var ad = b.querySelector(".ky-metin b"), alt = b.querySelector(".ky-metin i");
      navlar.push({ tab: b.getAttribute("data-tab"), kat: b.getAttribute("data-kat") || "", ad: navAdi(ad),
        alt: alt ? uiOzgun(alt).replace(/\s+/g, " ").trim() : "", pro: !!b.querySelector("[data-kilit]") });
    });
    // sekmesi panelde olmayan eylem listelenmez (3.4'te hepsinin sekmesi var; test-arac-ara denetler)
    var kayit = AA.kayitKur(navlar, { mevcut: function (e) {
      var t = el("tab-" + e.tab);
      return !!t && !(t.hasAttribute && t.hasAttribute("data-ae-gizli"));
    } });
    kayit.forEach(function (o) {
      o.adGoster = uiMetni(o.ad);
      o.altGoster = o.alt ? uiMetni(o.alt) : "";
    });
    return kayit;
  }

  function aramaIkonu(o) {
    var b = navDugmesi(o.tab, o.kat) || navDugmesi(o.tab, "");
    var svg = b ? b.querySelector(".ky-ikon svg") : null;
    var s = document.createElement("span");
    s.className = "arac-ara-ikon" + (o.tur === "eylem" ? " eylem" : "");
    s.setAttribute("aria-hidden", "true");
    if (svg) s.appendChild(svg.cloneNode(true));
    return s;
  }

  // Ad, eşleşen parçası <mark> içinde (metin düğümleriyle; innerHTML yok)
  function aramaAdi(o, sorgu) {
    var b = document.createElement("b"), ad = o.adGoster || o.ad, m = AA.eslesme(ad, sorgu);
    if (!m) { b.textContent = ad; return b; }
    if (m.bas > 0) b.appendChild(document.createTextNode(ad.slice(0, m.bas)));
    var isaret = document.createElement("mark");
    isaret.textContent = ad.slice(m.bas, m.son);
    b.appendChild(isaret);
    if (m.son < ad.length) b.appendChild(document.createTextNode(ad.slice(m.son)));
    return b;
  }

  function aramaCiz() {
    var liste = el("arac-ara-liste"), girdi = el("arac-ara-girdi");
    var sorgu = girdi ? girdi.value : "";
    arama.sonuclar = AA.ara(arama.kayit, sorgu, arama.durum);
    if (arama.aktif >= arama.sonuclar.length) arama.aktif = 0;
    while (liste.firstChild) liste.removeChild(liste.firstChild);
    var pro = proAcik(), sonBolum = "";
    arama.sonuclar.forEach(function (r, i) {
      if (r.bolum && r.bolum !== sonBolum) {
        var bas = document.createElement("div");
        bas.className = "arac-ara-bolum";
        bas.setAttribute("role", "presentation");
        bas.textContent = uiMetni(AA.BOLUMLER[r.bolum] || "");
        liste.appendChild(bas);
      }
      sonBolum = r.bolum;
      var o = r.oge, satir = document.createElement("div");
      satir.className = "arac-ara-satir";
      satir.id = "arac-ara-s" + i;
      satir.setAttribute("role", "option");
      satir.setAttribute("aria-selected", "false");
      satir.appendChild(aramaIkonu(o));
      var metin = document.createElement("span");
      metin.className = "arac-ara-metin";
      metin.appendChild(aramaAdi(o, sorgu));
      if (o.altGoster) { var alt = document.createElement("i"); alt.textContent = o.altGoster; metin.appendChild(alt); }
      satir.appendChild(metin);
      if (o.pro && !pro) {
        var kilit = document.createElement("span");
        kilit.className = "arac-ara-kilit";
        kilit.textContent = "PRO";
        // tarafsız: deneme hakkı her Pro araçta yok (SFX, Motion Presetleri, Podcast, B-roll…; inceleme 2)
        kilit.title = uiMetni("Suflo Pro özelliği");
        satir.appendChild(kilit);
      }
      var yildiz = document.createElement("button");
      yildiz.type = "button";
      yildiz.className = "arac-ara-yildiz" + (r.fav ? " on" : "");
      yildiz.tabIndex = -1;
      yildiz.textContent = r.fav ? "★" : "☆";
      yildiz.setAttribute("aria-pressed", r.fav ? "true" : "false");
      yildiz.title = uiMetni(r.fav ? "Favorilerden çıkar" : "Favorilere ekle");
      yildiz.setAttribute("aria-label", yildiz.title);
      yildiz.addEventListener("click", function (e) { e.stopPropagation(); aramaFavori(i); });
      satir.appendChild(yildiz);
      satir.addEventListener("mousemove", function () { if (arama.aktif !== i) aramaAktif(i, false); });
      satir.addEventListener("click", function () { aramaSec(i); });
      liste.appendChild(satir);
    });
    var bos = el("arac-ara-bos");
    if (bos) bos.hidden = arama.sonuclar.length > 0;
    aramaAktif(arama.aktif, true);
  }

  function aramaAktif(i, kaydir) {
    var n = arama.sonuclar.length, girdi = el("arac-ara-girdi");
    if (!n) { if (girdi) girdi.removeAttribute("aria-activedescendant"); return; }
    i = ((i % n) + n) % n;
    var eski = el("arac-ara-s" + arama.aktif);
    if (eski) { eski.classList.remove("aktif"); eski.setAttribute("aria-selected", "false"); }
    arama.aktif = i;
    var s = el("arac-ara-s" + i);
    if (!s) return;
    s.classList.add("aktif");
    s.setAttribute("aria-selected", "true");
    if (girdi) girdi.setAttribute("aria-activedescendant", s.id);
    if (kaydir && s.scrollIntoView) { try { s.scrollIntoView({ block: "nearest" }); } catch (e) { s.scrollIntoView(false); } }
  }

  function aramaFavori(i) {
    var r = arama.sonuclar[i];
    if (!r) return;
    arama.durum = AA.favoriDegistir(arama.durum, r.oge.id);
    AA.durumYaz(aramaDepo(), arama.durum);
    var id = r.oge.id;
    aramaCiz();
    // boş sorguda satır Favoriler bölümüne taşınır: imleç aynı öğede kalsın
    for (var k = 0; k < arama.sonuclar.length; k++) if (arama.sonuclar[k].oge.id === id) { aramaAktif(k, true); break; }
    var girdi = el("arac-ara-girdi");
    if (girdi) girdi.focus();
  }

  function aramaAc() {
    if (!AA || arama.acik) return;
    var kutu = el("arac-ara"), girdi = el("arac-ara-girdi");
    if (!kutu || !girdi) return;
    aramaTusIlgisi();
    hedefTuslariniBirak();
    arama.onceki = document.activeElement;
    arama.durum = AA.durumOku(aramaDepo());
    arama.kayit = aramaKaydi();
    arama.aktif = 0;
    girdi.value = "";
    kutu.hidden = false;
    arama.acik = true;
    var ac = el("arac-ara-ac");
    if (ac) ac.setAttribute("aria-expanded", "true");
    // liste data-i18n-skip (satırlar zaten arayüz dilinde çizilir): kendi aria-label'ı çevirmene girmez, burada verilir
    var liste = el("arac-ara-liste");
    if (liste) liste.setAttribute("aria-label", uiMetni("Araçlar ve eylemler"));
    aramaCiz();
    try { girdi.focus(); } catch (e) {}
  }

  // geriOdak: Esc / dışarı tıklama → odak paletten önceki öğeye döner; seçimde odak hedefe gider
  function aramaKapat(geriOdak) {
    if (!arama.acik) return;
    arama.acik = false;
    var kutu = el("arac-ara");
    if (kutu) kutu.hidden = true;
    var ac = el("arac-ara-ac");
    if (ac) ac.setAttribute("aria-expanded", "false");
    var onceki = arama.onceki;
    arama.onceki = null;
    if (geriOdak && onceki && onceki.focus && document.body.contains(onceki)) { try { onceki.focus(); } catch (e) {} }
  }

  function gorunur(x) { return !!(x && (x.offsetParent !== null || (x.getClientRects && x.getClientRects().length))); }

  function aramaVurgula(x) {
    if (arama.vurgu) arama.vurgu.classList.remove("arac-ara-vurgu");
    if (arama.vurguSaat) clearTimeout(arama.vurguSaat);
    arama.vurgu = x;
    // aynı öğe ikinci kez seçilirse animasyon yeniden başlasın
    void x.offsetWidth;
    x.classList.add("arac-ara-vurgu");
    arama.vurguSaat = setTimeout(function () { x.classList.remove("arac-ara-vurgu"); arama.vurgu = null; arama.vurguSaat = null; }, 2600);
  }

  function aramaKaydir(x) {
    if (!x.scrollIntoView) return;
    try { x.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) { x.scrollIntoView(); }
  }

  function aracaGit(o) {
    var b = navDugmesi(o.tab, o.kat);
    if (b) { b.click(); try { b.focus(); } catch (e) {} hedefTuslariniTut(b); }
    else goster(o.tab);
  }

  function eylemeGit(o) {
    var b = navDugmesi(o.tab, "");
    if (b) b.click(); else goster(o.tab);
    var hedef = null, ilk = null, i;
    for (i = 0; i < o.hedef.length; i++) {
      var x = el(o.hedef[i]);
      if (!x) continue;
      if (!ilk) ilk = x;
      // kapalı <details> içindeyse aç (Bölümler, Viral anlar…)
      for (var p = x.parentNode; p && p.tagName; p = p.parentNode) if (p.tagName === "DETAILS" && !p.open) p.open = true;
      if (gorunur(x)) { hedef = x; break; }
    }
    if (!hedef) {
      // düğme henüz görünmüyor (ör. transkript yok): ipucu + görünen en yakın kap vurgulanır
      if (o.gerekli) toast(o.gerekli, "warn");
      var kap = ilk;
      while (kap && kap.parentNode && !gorunur(kap)) kap = kap.parentNode;
      if (kap && kap.classList && kap !== document.body && !kap.classList.contains("tabpane")) { aramaKaydir(kap); aramaVurgula(kap); }
      return;
    }
    aramaKaydir(hedef);
    aramaVurgula(hedef);
    if (!hedef.disabled && hedef.focus) {
      try { hedef.focus({ preventScroll: true }); } catch (e) { try { hedef.focus(); } catch (e2) {} }
      // "Enter'a bir kez daha bas": o Enter (ve Boşluk) Premiere'e gitmesin
      hedefTuslariniTut(hedef);
    }
  }

  function aramaSec(i) {
    var r = arama.sonuclar[i];
    if (!r) return;
    arama.durum = AA.sonEkle(arama.durum, r.oge.id);
    AA.durumYaz(aramaDepo(), arama.durum);
    aramaKapat(false);
    try { if (r.oge.tur === "eylem") eylemeGit(r.oge); else aracaGit(r.oge); }
    catch (e) { K.log("arac ara: " + (e && e.message ? e.message : e)); }
  }

  // Paletin arama kutusu: ↑↓ / Tab seç, Enter aç, Esc kapat, Ctrl+D (⌘D) favori, Ctrl+K (⌘K) kapat
  function aramaGirdiTusu(e) {
    var n = arama.sonuclar.length;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); aramaKapat(true); return; }
    if (AA.kisayolMu(e, !!K.MAC)) { e.preventDefault(); e.stopPropagation(); aramaKapat(true); return; }
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) { e.preventDefault(); if (n) aramaAktif(arama.aktif + 1, true); return; }
    if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) { e.preventDefault(); if (n) aramaAktif(arama.aktif - 1, true); return; }
    if (e.key === "Enter") { e.preventDefault(); if (n) aramaSec(arama.aktif); return; }
    var mod = K.MAC ? (e.metaKey && !e.ctrlKey) : (e.ctrlKey && !e.metaKey);
    if (mod && !e.altKey && !e.shiftKey && (e.key === "d" || e.key === "D")) { e.preventDefault(); if (n) aramaFavori(arama.aktif); }
  }

  /*
   * Palet açıkken tuş arama kutusundan başka bir yerden geldiyse (odak bir yolla kutudan çıktı): odak kutuya döner ve tuş
   * paletin olur (Esc kapatır, ↑↓ / Enter / Ctrl+D çalışır). Yakalama evresinde durdurulur: belgenin diğer kısayolları
   * (Ayarlar açıkken Esc ile çıkış…) paletin arkasındaki sekmede çalışmaz. Yazılan harf de odağı alan kutuya gider.
   */
  function aramaDisTusu(e) {
    if (!arama.acik) return;
    var girdi = el("arac-ara-girdi");
    if (!girdi || e.target === girdi) return;
    e.stopPropagation();
    try { girdi.focus(); } catch (x) {}
    aramaGirdiTusu(e);
  }

  /*
   * Belge kısayolu: Ctrl+K (⌘K) paleti açar ya da açıksa kapatır. Metin kutusunda, açılır listede, contenteditable'da
   * ve altyazı düzenleyicisinde (#cap-segments, #tc-words) hiç bağlanmaz (AA.yaziAlaniMi): orada tuş yazının
   * kendisine kalır. Başka bir pencere (Pro, AI anahtarı, yenilikler) açıkken de açılmaz.
   */
  function aracAraTusu(e) {
    if (!AA || !AA.kisayolMu(e, !!K.MAC)) return false;
    if (aramaAcik()) { e.preventDefault(); aramaKapat(true); return true; }
    if (AA.yaziAlaniMi(e.target)) return false;
    if (baskaPencereAcik()) return false;
    e.preventDefault();
    aramaAc();
    return true;
  }

  function aracAramaBaslat() {
    if (!AA) return;
    var ac = el("arac-ara-ac"), kutu = el("arac-ara"), girdi = el("arac-ara-girdi");
    var kisayol = AA.kisayolMetni(!!K.MAC);
    if (ac) {
      ac.title = "Araç ara (" + kisayol + ")";
      ac.setAttribute("aria-keyshortcuts", K.MAC ? "Meta+K" : "Control+K");
      var kt = ac.querySelector(".arac-ara-kisayol");
      if (kt) kt.textContent = kisayol;
      ac.addEventListener("click", function () { if (arama.acik) aramaKapat(true); else aramaAc(); });
    }
    var favTus = el("arac-ara-fav-tus");
    if (favTus) favTus.textContent = K.MAC ? "⌘D" : "Ctrl+D";
    if (girdi) {
      girdi.addEventListener("keydown", aramaGirdiTusu);
      girdi.addEventListener("input", function () { arama.aktif = 0; aramaCiz(); });
    }
    /*
     * Pencerede odağı yalnız arama kutusu alır: liste satırı / yıldız, başlıktaki büyüteç, Esc rozeti, alt bilgi ya da
     * "Eşleşen araç yok" satırı tıklanınca odak kutuda kalır. Yoksa odak gövdeye düşer: tuşlar paletin olmaz ve CEP
     * onları (metin kutusunda değil diye) Premiere'e de gönderir (oklar oynatma kafasını, Ctrl+D geçişi, Enter render).
     * Karartılmış alana basış paleti kapatır.
     */
    if (kutu) kutu.addEventListener("mousedown", function (e) {
      if (e.target === kutu) { e.preventDefault(); aramaKapat(true); }
      else if (e.target !== girdi) e.preventDefault();
    });
    document.addEventListener("keydown", aramaDisTusu, true);
    document.addEventListener("keydown", aracAraTusu);
    // CEP tuş ilgisi: panel ilk kez odak / tıklama / tuş alınca (açılışta değil)
    window.addEventListener("focus", aramaTusIlgisi);
    document.addEventListener("pointerdown", aramaTusIlgisi, true);
    document.addEventListener("keydown", aramaTusIlgisi, true);
    // Ctrl+K ilgisi odağı izler: altyazı düzenleyicisinin düğmelerinde bırakılır (tuş Premiere'in Kes'ine gider)
    document.addEventListener("focusin", aramaOdakIlgisi, true);
    document.addEventListener("focusout", aramaOdakIlgisi, true);
    // seçimden sonra tutulan Enter / Boşluk: odak başka bir öğeye geçince bırakılır (öğe DOM'dan kalkıp blur gelmese de)
    document.addEventListener("focusin", function (e) { if (arama.tutulan && e.target !== arama.tutulan) hedefTuslariniBirak(); }, true);
  }

  /* ---------------- Ayarlar ---------------- */



  /* ---------------- Yerel Whisper kurulumu ---------------- */

  var installingLocal = false;
  // Süren kurulumun iptal jetonu (K.iptalJetonu): motor/model/ffmpeg indirmesi kesilir, .part korunur
  var kurulumJetonu = null;
  // İptal düğmelerinin göründüğü an: Ayarlar'da "İptal" "İndir & kur"un yerinde belirir,
  // çift tıklamanın ikinci tıkı yeni başlayan kurulumu iptal etmesin (K.iptalTikiGecerli)
  var kurulumIptalAcilis = 0;
  // Ters yön: kurulum bitince (İptal ya da kendiliğinden) "İndir & kur" İptal'in yerinde yeniden belirir;
  // İptal'e çift tıkın ikinci tıkı kurulumu yeniden başlatmasın (K.baslatTikiGecerli)
  var kurulumBaslatAcilis = 0;

  // Ayarlar'daki ve Altyazı kurulum kartındaki "İptal" düğmeleri yalnız kurulum sürerken görünür
  function kurulumIptalDugmeleri(acik) {
    ["set-local-cancel", "cap-local-cancel"].forEach(function (id) {
      var b = el(id);
      if (!b) return;
      b.hidden = !acik;
      b.disabled = false;
    });
    kurulumIptalAcilis = acik ? Date.now() : 0;
    kurulumBaslatAcilis = acik ? 0 : Date.now();
  }

  // "İndir & kur" tıkı (Ayarlar ve Altyazı kurulum kartı): programla çağrı (olaysız) her zaman geçerli
  /*
   * Ayarlar › Altyazı › metin temizliği (ikisi de varsayılan kapalı):
   *   dolguSil:   yeni transkriptte ııı / eee / hmm / um atılır (captions.js kurSecenekleri → caption-text.js dolgulariAt)
   *   kufurMaske: yalnız çıktı anında maske (captions.js cueler → js/kufur-maske.js); transkript değişmez
   */
  function metinTemizlikAyarlari(s) {
    [["set-dolgu-sil", "dolguSil"], ["set-kufur-maske", "kufurMaske"]].forEach(function (a) {
      var e = el(a[0]);
      if (!e) return;
      e.checked = s[a[1]] === true;
      e.addEventListener("change", function () {
        K.settings()[a[1]] = this.checked;
        K.saveSettings();
      });
    });
  }

  /*
   * Ayarlar › Yapay zekâ (metin modeli): js/ai-saglayici.js. Ayarlar değişince hemen kaydedilir:
   *   aiProvider "auto" | groq | gemini | openrouter | ollama | openai | custom (auto = Motor › Bulut yedeği)
   *   aiKey, aiEndpoint (yalnız custom), aiModel ("" = otomatik), aiModelOto (js/captions.js aiDeps.kaydet)
   * Motor › Bulut yedeği (#set-provider) transkripsiyon içindir, burası ona dokunmaz.
   */
  function aiSaglayiciAyarlari(s) {
    var sec = el("set-ai-provider");
    if (!sec || !window.SufloAI) return;
    var keyIn = el("set-ai-key"), ucIn = el("set-ai-endpoint"), modelSec = el("set-ai-model"), durum = el("set-ai-status");
    function saglayici() { return SufloAI.SAGLAYICILAR[sec.value] ? sec.value : "auto"; }
    function yaz(m, tur) {
      if (!durum) return;
      durum.hidden = !m;
      durum.className = "inline-status ai-durum" + (tur ? " " + tur : "");
      durum.textContent = m || "";
    }
    function modelSecenekleri(ids, secili) {
      while (modelSec.options.length > 1) modelSec.remove(1);
      var liste = (ids || []).slice();
      if (secili && liste.indexOf(secili) === -1) liste.unshift(secili);
      liste.forEach(function (id) {
        var o = document.createElement("option");
        o.value = id; o.textContent = id;
        modelSec.appendChild(o);
      });
      modelSec.value = secili || "";
    }
    function gorunum() {
      var p = saglayici();
      var anahtarli = p !== "auto" && p !== "ollama";
      el("set-ai-key-row").hidden = !anahtarli;
      el("set-ai-endpoint-row").hidden = p !== "custom";
      Array.prototype.forEach.call(document.querySelectorAll("[data-ai-ipucu]"), function (x) {
        x.hidden = x.getAttribute("data-ai-ipucu") !== p;
      });
    }
    function kaydet() {
      K.saveSettings();
      if (window.KCaptions && KCaptions.ayarDegisti) KCaptions.ayarDegisti("ayarlar");   // AI çipleri ve rehber
    }
    function yapilandirma() {
      var cfg = window.KCaptions && KCaptions.chatConfig ? KCaptions.chatConfig() : null;
      if (!cfg) {
        yaz(saglayici() === "auto" ? "Önce Motor › Bulut yedeği'nde API anahtarı gir ya da yukarıdan bir sağlayıcı seç." :
          saglayici() === "custom" ? "Önce endpoint adresini yaz." : "Önce API anahtarını gir.", "warn");
      }
      return cfg;
    }

    sec.value = SufloAI.SAGLAYICILAR[s.aiProvider] ? s.aiProvider : "auto";
    if (keyIn) keyIn.value = s.aiKey || "";
    if (ucIn) ucIn.value = s.aiEndpoint || "";
    modelSecenekleri([], String(s.aiModel || ""));
    gorunum();

    sec.addEventListener("change", function () {
      var st = K.settings();
      st.aiProvider = saglayici();
      st.aiModel = "";              // model kimlikleri sağlayıcıya özgü
      modelSecenekleri([], "");
      yaz("");
      gorunum();
      kaydet();
    });
    if (keyIn) keyIn.addEventListener("change", function () { K.settings().aiKey = this.value.trim(); yaz(""); kaydet(); });
    if (ucIn) ucIn.addEventListener("change", function () { K.settings().aiEndpoint = this.value.trim(); yaz(""); kaydet(); });
    modelSec.addEventListener("change", function () { K.settings().aiModel = this.value; kaydet(); });
    // çağrı sırasında model kalkıp yenisi seçildiyse (elle seçim Otomatik'e döndüyse) seçici de görsün
    document.addEventListener("suflo:ai-model", function () {
      var st = K.settings();
      if (!st.aiModel && modelSec.value) modelSec.value = "";
    });

    el("set-ai-models").addEventListener("click", function () {
      var cfg = yapilandirma();
      if (!cfg) return;
      var b = this;
      b.disabled = true;
      yaz("Modeller getiriliyor…");
      SufloAI.modelleriGetir(cfg, KCaptions.aiDeps()).then(function (ids) {
        modelSecenekleri(ids, String(K.settings().aiModel || ""));
        if (ids.length) yaz(ids.length + " metin modeli bulundu (" + cfg.ad + ")", "good");
        else yaz("Sağlayıcı hiç metin modeli listelemedi (" + cfg.ad + ")", "warn");
      }, function (e) {
        yaz("✕ " + K.hataYardimi(e), "bad");
      }).then(function () { b.disabled = false; });
    });
    el("set-ai-test").addEventListener("click", function () {
      var cfg = yapilandirma();
      if (!cfg) return;
      var b = this;
      b.disabled = true;
      yaz("Bağlantı sınanıyor…");
      SufloAI.sina(cfg, KCaptions.aiDeps()).then(function (r) {
        yaz("Bağlantı tamam: " + r.ad + " · " + r.model, "good");
      }, function (e) {
        yaz("✕ " + K.hataYardimi(e), "bad");
      }).then(function () { b.disabled = false; });
    });
  }

  /*
   * Ayarlar › Altyazı: satır modlarında (32 / 42 karakter, 2 satır × 42) en kısa / en uzun ekran
   * süresi ve kısa parça birleştirme (caption-text.js segmentleriKur). Geçersiz değer sınıra çekilir;
   * en uzun süre en kısa sürenin altına inemez. Yeni transkriptlerde geçerli.
   */
  function altyaziSureAyarlari(s) {
    var mn = el("set-min-sure"), mx = el("set-max-sure"), br = el("set-kisa-birlestir");
    function sinirla(v, a, b, varsayilan) { var n = Number(v); return isFinite(n) && v !== "" ? Math.min(b, Math.max(a, n)) : varsayilan; }
    if (mn) mn.value = String(sinirla(s.altyaziMinSure, 0.3, 3, 0.8));
    if (mx) mx.value = String(sinirla(s.altyaziMaxSure, 2, 15, 6));
    if (br) br.checked = s.kisaBirlestir !== false;
    function kaydet() {
      var st = K.settings();
      var a = sinirla(mn ? mn.value : 0.8, 0.3, 3, 0.8);
      var b = sinirla(mx ? mx.value : 6, 2, 15, 6);
      if (b < a + 0.5) b = Math.min(15, a + 0.5);
      a = Math.round(a * 10) / 10;
      b = Math.round(b * 10) / 10;
      if (mn) mn.value = String(a);
      if (mx) mx.value = String(b);
      st.altyaziMinSure = a;
      st.altyaziMaxSure = b;
      K.saveSettings();
    }
    if (mn) mn.addEventListener("change", kaydet);
    if (mx) mx.addEventListener("change", kaydet);
    if (br) br.addEventListener("change", function () {
      K.settings().kisaBirlestir = this.checked;
      K.saveSettings();
    });
  }

  function kurulumTikiGecerli(ev) {
    return !K.baslatTikiGecerli || K.baslatTikiGecerli(ev, kurulumBaslatAcilis);
  }

  function kurulumuIptalEt(ev) {
    if (!installingLocal || !kurulumJetonu) return;
    if (K.iptalTikiGecerli && !K.iptalTikiGecerli(ev, kurulumIptalAcilis)) return;
    ["set-local-cancel", "cap-local-cancel"].forEach(function (id) { if (el(id)) el(id).disabled = true; });
    kurulumJetonu.iptal();
  }

  function refreshEngineRoute() {
    var out = el("set-engine-route");
    if (!out) return;
    var s = K.settings();
    var local = !!KEngine.activeModel() && !!K.whisperLocal();
    var cloud = s.provider !== "local" && !!s.apiKey;
    var names = { groq: "Groq", openai: "OpenAI", custom: "özel bağlantı" };
    if (local && cloud) out.textContent = "Önce yerel yüksek doğruluk · sorun olursa " + (names[s.provider] || "bulut") + " yedeği";
    else if (local) out.textContent = "Yerel, çevrimdışı ve sınırsız · bulut yedeği kapalı";
    else if (cloud) out.textContent = "Yerel çekirdek kurulu değil · " + (names[s.provider] || "bulut") + " rotası kullanılacak";
    else out.textContent = "Motor hazır değil · yerel çekirdeği kur veya bulut yedeği ekle";
  }

  function refreshLocalStatus() {
    var box = el("set-local-status");
    var btn = el("set-local-install");
    var m = KEngine.activeModel();
    var gpu = KEngine.gpuInfo();
    var derleme = KEngine.installedBuild();
    var hw = derleme === "cuda"
      ? "GPU" + (gpu && gpu.name ? " (" + gpu.name.replace(/NVIDIA\s*/i, "") + ")" : "")
      : (derleme === "metal" ? "Metal (Apple GPU)" : "CPU");
    // 3.4 adım 19: içe aktarılan model motor kurulmadan da diskte olabilir (kurumsal ağ): ✓ yalnız
    // motor (whisper-cli) da varken; yalnız model varsa motorun eksik olduğu söylenir, düğme kurar
    var motorVar = false;
    try { motorVar = !!(K.whisperLocal && K.whisperLocal({ skipModel: true })); } catch (eW) { motorVar = false; }
    var ad = m ? (KEngine.modelKisaAdi ? KEngine.modelKisaAdi(m) : m.label.split(" —")[0]) : "";
    var d = window.SufloModelIceAktar && SufloModelIceAktar.yerelDurum ? SufloModelIceAktar.yerelDurum({
      ad: ad, motorVar: motorVar, donanim: hw, vad: !!KEngine.vadPath(),
      dogrulanmadi: !!(m && KEngine.dogrulanmadiMi && KEngine.dogrulanmadiMi(m))
    }) : (m ? { sinif: "good", metin: "✓ " + ad + " · " + hw, dugme: "Değiştir" } : { sinif: "", metin: "kurulu değil", dugme: "İndir & kur" });
    var hazir = d.dugme === "Değiştir";
    // kurulum sürerken ilerleme satırı ezilmez (hazır durum dışında)
    var ilerleme = installingLocal && !hazir;
    box.className = "inline-status" + (d.sinif && !ilerleme ? " " + d.sinif : "");
    box.textContent = ilerleme ? box.textContent : d.metin;
    btn.textContent = d.dugme;
    btn.hidden = hazir ? false : installingLocal;
    refreshModelPicker();
    refreshEngineRoute();
  }

  // Ayarlar'daki model listesi: kurulu olanlar işaretli, seçim kalıcı
  function refreshModelPicker() {
    var sel = el("set-model");
    if (!sel) return;
    var inst = KEngine.installedModels().map(function (m) { return m.id; });
    var active = KEngine.activeModel();
    sel.innerHTML = "";
    var degerler = [];
    KEngine.MODELS.forEach(function (m) {
      var o = document.createElement("option");
      o.value = m.id;
      var kurulu = inst.indexOf(m.id) !== -1;
      // 3.4 adım 19: çevrimdışı içe aktarılıp SHA-256'sı denetlenmemiş model listede ayrışır
      var dogrulanmadi = kurulu && KEngine.dogrulanmadiMi && KEngine.dogrulanmadiMi(m);
      o.textContent = (kurulu ? "✓ " : "") + m.label + " — " + KEngine.fmtMB(m.sizeMB) + (dogrulanmadi ? " · doğrulanmadı" : "");
      sel.appendChild(o);
      degerler.push(m.id);
    });
    // 3.4 adım 19: içe aktarılmış özel modeller (yalnız diskte duranlar)
    KEngine.installedModels().forEach(function (m) {
      if (!m.ozel) return;
      var o2 = document.createElement("option");
      o2.value = m.id;
      o2.textContent = "✓ " + m.label + " — " + KEngine.fmtMB(m.sizeMB);
      sel.appendChild(o2);
      degerler.push(m.id);
    });
    // seçim listede yoksa (dosyası silinmiş Özel model) liste boş görünmesin: varsayılana düş
    var secim = active ? active.id : (K.settings().model || "turbo");
    sel.value = degerler.indexOf(secim) !== -1 ? secim : "turbo";
  }

  /*
   * opts (isteğe bağlı, rehber): { modelId, useGpu, ffmpegArkada }
   *   modelId      Ayarlar'daki seçim yerine bu model (rehber: Türkçe için Small)
   *   useGpu       true/false: GPU kararını zorla (rehber: ilk kurulumda cuBLAS İNMEZ)
   *   ffmpegArkada ffmpeg motordan sonra arka planda insin (ilk altyazı beklemesin)
   * Döner: kurulum sonucu (KEngine.install) ya da hata/iptalde null.
   */
  async function installLocalWhisper(progressEl, opts) {
    opts = opts || {};
    if (installingLocal) return null;
    if (!K.nodeOK) { toast("Bu ortamda kurulamaz — Premiere içinde dene", "bad"); return null; }
    installingLocal = true;
    kurulumJetonu = K.iptalJetonu ? K.iptalJetonu() : null;
    kurulumIptalDugmeleri(true);
    var box = el("set-local-status");
    var kurulumHatasi = null, kurulumIptal = "";
    var sonuc = null;
    // ilerleme metnini yazdığımız öğenin kendi etiketi: iş bitince geri konur,
    // yoksa kurulum kartındaki düğme "Motor iniyor… %62" yazısında donup kalıyor
    var progressEski = progressEl ? progressEl.textContent : null;
    el("set-local-install").hidden = true;
    function say(msg) {
      box.className = "inline-status";
      box.textContent = msg;
      if (progressEl) progressEl.textContent = msg;
    }
    try {
      say("Donanım kontrol ediliyor…");
      var gpu = await KEngine.detectGpu(true);
      var useGpu = typeof opts.useGpu === "boolean" ? (opts.useGpu && gpu.kind === "cuda")
        : (gpu.kind === "cuda" && el("set-gpu") ? el("set-gpu").checked : (gpu.kind === "cuda"));
      var modelId = opts.modelId || (el("set-model") && el("set-model").value) || K.settings().model || "turbo";

      var res = await KEngine.install({
        modelId: modelId, useGpu: useGpu, onStatus: say, ffmpegArkada: !!opts.ffmpegArkada, iptal: kurulumJetonu,
        onFfmpeg: function (m) {
          var fb = el("set-ffmpeg-status");
          if (fb) { fb.className = "inline-status"; fb.textContent = m; }
        }
      });
      sonuc = res;
      if (res.ffmpegIsi) {
        // ffmpeg arka planda iniyor: bittiğinde Ayarlar'daki durum ve kurulum notu tazelensin
        res.ffmpegIsi.then(function () {
          checkFfmpeg();
          KCaptions.refreshSetup();
        });
      }

      var donanim = res.build === "cuda" ? " · GPU hızlandırmalı"
        : (res.build === "metal" ? " · Metal hızlandırmalı" : " · CPU");
      toast("Hazır: " + (KEngine.modelKisaAdi ? KEngine.modelKisaAdi(res.model) : res.model.label.split(" —")[0]) + donanim +
        (res.vad ? " · sessizlik atlama açık" : ""), "good");
    } catch (e) {
      if (e && e.iptal) {
        // kullanıcı iptal etti: hata değil; inen kısım korunur, yeniden kurunca kaldığı yerden devam eder
        kurulumIptal = e.message || "İptal edildi";
        toast(kurulumIptal, "warn", 8000);
      } else {
        // kurulum hatası en kritik an: çözüm önerisiyle ve uzun süre göster
        kurulumHatasi = K.hataYardimi(e);
        toast(kurulumHatasi, "bad", 12000);
      }
    } finally {
      installingLocal = false;
      kurulumJetonu = null;
      kurulumIptalDugmeleri(false);
      if (progressEl && progressEski !== null) progressEl.textContent = progressEski;
      refreshLocalStatus();
      KCaptions.refreshSetup();
      // refreshLocalStatus kutuyu ezdiği için hata ondan SONRA basılır
      if (kurulumHatasi) {
        box.className = "inline-status bad";
        box.textContent = "✕ " + kurulumHatasi;
      } else if (kurulumIptal) {
        box.className = "inline-status warn";
        box.textContent = kurulumIptal;
      }
    }
    return sonuc;
  }


  /*
   * 3.4 adım 19 — çevrimdışı model içe aktarma. Dosya seçici .bin süzgeçli; denetim, SHA-256 ve
   * kopyalama KEngine.modelIceAktar'da. Onaylar (Özel model, üzerine yazma, doğrulanmadı) burada
   * sorulur: hiçbiri varsayılan olarak kabul edilmez.
   */
  var modelIceAktariliyor = false;
  async function modelDosyasiIceAktar() {
    if (modelIceAktariliyor) return;
    if (!K.nodeOK || !KEngine.modelIceAktar) { toast("Bu ortamda kurulamaz — Premiere içinde dene", "bad"); return; }
    if (installingLocal) { toast("Motor kurulumu sürüyor; bitince içe aktar.", "warn"); return; }
    var yol = null;
    if (window.cep && window.cep.fs && window.cep.fs.showOpenDialogEx) {
      var r = window.cep.fs.showOpenDialogEx(false, false, uiMetni("Whisper model dosyasını seç (.bin)"), "", ["bin"]);
      if (r && r.data && r.data.length) yol = r.data[0];
    }
    if (!yol) return;
    var box = el("set-local-status"), btn = el("set-model-ice");
    modelIceAktariliyor = true;
    if (btn) btn.disabled = true;
    var hata = null;
    try {
      var sonuc = await KEngine.modelIceAktar(yol, {
        say: function (m) { box.className = "inline-status"; box.textContent = m; },
        onayla: function (tur, metin) { return Promise.resolve(!!(window.confirm && window.confirm(uiMetni(metin)))); }
      });
      if (sonuc && sonuc.ok) {
        // Özel modelin etiketi "Özel model — <dosya>": kısa ad dosya adıdır (hangisi olduğu belli olsun)
        var ad = (sonuc.model && KEngine.modelKisaAdi ? KEngine.modelKisaAdi(sonuc.model) : "") || sonuc.file;
        if (sonuc.durum === "dogrulandi") toast("Model içe aktarıldı ve doğrulandı: " + ad, "good");
        else if (sonuc.durum === "dogrulanmadi") toast("Model içe aktarıldı (doğrulanmadı): " + ad, "warn", 8000);
        else toast("Özel model eklendi: " + ad, "warn", 8000);
      }
    } catch (e) {
      hata = K.hataYardimi(e);
      toast(hata, "bad", 12000);
    } finally {
      modelIceAktariliyor = false;
      if (btn) btn.disabled = false;
      refreshLocalStatus();
      if (window.KCaptions && KCaptions.refreshSetup) KCaptions.refreshSetup();
      if (hata) { box.className = "inline-status bad"; box.textContent = "✕ " + hata; }
    }
  }

  /* ---------------- Suflo Pro lisans UI ---------------- */

  // Pro durumunu arayüze yansıt: ayar kartları + sekme/buton rozetleri.
  // pro.js yapılandırılmadıysa (lansman öncesi) markLocked hiçbir şey yapmaz.
  function reflectPro() {
    if (!window.Pro) return;
    var s = Pro.status();

    var locked = el("pro-locked-card"), active = el("pro-active-card");
    if (locked && active) {
      locked.hidden = !!s.pro;
      active.hidden = !s.pro;
      var em = el("pro-email");
      if (em) em.textContent = s.email ? "· " + s.email : "";
      var rc = el("pro-recheck");
      if (rc) rc.hidden = !s.needsRecheck;
    }
    denemeListesiniCiz(s);
    temizKartiniCiz(s);

    // Pro'ya kilitli girişler: sekmeler + tekil butonlar
    Pro.markLocked(document.querySelector('.tab[data-tab="cut"]'), !s.pro);
    Pro.markLocked(document.querySelector('.tab[data-tab="beat"]'), !s.pro);
    Pro.markLocked(document.querySelector('.ky-oge[data-tab="podcast"]'), !s.pro);
    Pro.markLocked(document.querySelector('.ky-oge[data-tab="hiz"]'), !s.pro);
    // Eğri (3.4): düzenleyici ve önizleme ücretsiz; anahtar karelere uygulamak Pro ('curves', 3 deneme hakkı;
    // Uygula düğmesi kilidi kendisi gösterir: js/egri.js dugmeCiz)
    Pro.markLocked(document.querySelector('.ky-oge[data-tab="egri"]'), !s.pro);
    Pro.markLocked(document.querySelector('.ky-oge[data-tab="mcp"]'), !s.pro);
    Pro.markLocked(document.querySelector('.ky-oge[data-tab="youtube"]'), !s.pro);
    // SFX satirinin kendi ky-kilit rozeti var; ikinci bir ::after rozeti ekleme.
    // Emoji Assets UCRETSIZ (Samet karari) — kilit rozeti yok.
    Pro.markLocked(el("cap-translate-go"), !s.pro);
    Array.prototype.forEach.call(document.querySelectorAll("[data-kilit]"), function (badge) {
      badge.hidden = !!s.pro;
    });
    var styleUpsell = el("cap-style-upsell");
    if (styleUpsell) styleUpsell.hidden = !!s.pro;

    // Kilitli secenekler (karaoke modlari, kelimeli animasyonlar) acilir
    // listede " — PRO" ekiyle gorunsun: kullanici neyin ucretli oldugunu
    // secmeyi denemeden once gorur
    Array.prototype.forEach.call(document.querySelectorAll("option[data-pro]"), function (o) {
      // temel her zaman özgün Türkçe metin: İngilizce açılışta önbelleğe İngilizce girerse
      // EN → TR geçişinde geri dönmez (çeviri katmanı " — PRO" ekli metni kendisi çevirir)
      if (!o.dataset.temel) o.dataset.temel = uiOzgun(o);
      o.textContent = s.pro ? o.dataset.temel : o.dataset.temel + " — PRO";
    });
    // Stil kartlari ucretsiz kullanicida canli onizlenebilir; ancak her kart
    // timeline ciktisinin Pro oldugunu acik bir kilitle anlatir.
    Array.prototype.forEach.call(document.querySelectorAll(".stil-sec"), function (card) {
      card.classList.toggle("pro-preview", !s.pro);
      var ad = card.querySelector(".ss-bilgi b");
      var aciklama = card.querySelector(".ss-bilgi i");
      var etiket = ad ? uiOzgun(ad).trim() : "Stil";
      if (aciklama && uiOzgun(aciklama).trim()) etiket += " — " + uiOzgun(aciklama).trim();
      card.setAttribute("aria-label", etiket + (s.pro ? "" : " · Pro önizleme, timeline çıktısı kilitli"));
    });

    // Header PRO chip: ucretsizde satis, Pro'da statu
    var chip = el("pro-chip");
    if (chip) chip.classList.toggle("aktif", !!s.pro);

    // Kilitli sekme tanitim kartlari: Pro'da gizli
    // (emoji tanitimi yok: Emoji Assets ucretsiz, karti HTML'den kaldirildi)
    ["yazi-tanitim", "preset-tanitim", "sfx-tanitim", "motionbg-tanitim", "cut-tanitim", "beat-tanitim", "zoom-tanitim", "gecis-tanitim", "hiz-tanitim", "egri-tanitim", "kanca-tanitim", "podcast-tanitim", "yt-tanitim"].forEach(function (id) {
      var t = el(id);
      if (t) t.hidden = !!s.pro;
    });

    // MOGRT kartlarindaki PRO rozetleri tazelensin
    if (window.KLib && el("mogrt-grid") && el("mogrt-grid").children.length) KLib.tara();
    if (window.KPresets && el("preset-grid")) KPresets.render();
    if (window.KSfx && el("sfx-list") && el("sfx-list").children.length) KSfx.tara();
    if (window.KEmojiAssets && el("emoji-assets-grid") && el("emoji-assets-grid").children.length) KEmojiAssets.tara();
  }

  /* ---------------- Pro'yu dene: kalan haklar + satın alma sonrası temiz yeniden oluşturma ---------------- */

  // Ücretsizde her aracın kalan deneme hakkı ("Otomatik kesim 2/3"); Pro'da gizli
  function denemeListesiniCiz(s) {
    var kart = el("pro-deneme-kart"), liste = el("pro-deneme-liste");
    if (!kart || !liste) return;
    var d = s.deneme;
    kart.hidden = !!s.pro || !d || !d.ozellikler;
    if (kart.hidden) return;
    liste.innerHTML = "";
    d.ozellikler.forEach(function (o) {
      var li = document.createElement("li");
      if (o.kalan <= 0) li.className = "bitti";
      var ad = document.createElement("span");
      ad.textContent = o.ad;
      var n = document.createElement("b");
      n.textContent = o.kalan + "/" + o.hak;
      li.appendChild(ad);
      li.appendChild(n);
      liste.appendChild(li);
    });
  }

  var temizMesgul = false;
  function tarihEtiketi(ts) {
    var t = new Date(Number(ts) || 0);
    if (!ts || isNaN(t.getTime())) return "";
    function iki(n) { return (n < 10 ? "0" : "") + n; }
    return iki(t.getDate()) + "." + iki(t.getMonth() + 1) + " " + iki(t.getHours()) + ":" + iki(t.getMinutes());
  }

  // Pro'da, deneme hakkıyla üretilmiş (filigranlı) çıktı kaldıysa listele
  function temizKartiniCiz(s) {
    var kart = el("pro-temiz-kart"), liste = el("pro-temiz-liste");
    if (!kart || !liste || !Pro.denemeCiktilari) return;
    var kayitlar = s.pro ? Pro.denemeCiktilari() : [];
    kart.hidden = kayitlar.length === 0;
    if (temizMesgul) return;   // iş sürerken düğmeler yerinde kalsın
    liste.innerHTML = "";
    kayitlar.slice().reverse().forEach(function (k) {
      var satir = document.createElement("div");
      satir.className = "pro-temiz-satir";
      var bilgi = document.createElement("span");
      var tur = document.createElement("b");
      tur.textContent = k.tur === "kanca" ? "Kanca başlığı" : "Stilli altyazı";
      bilgi.appendChild(tur);
      // sekans adı kullanıcı içeriği: arayüz çevirisine girmesin
      var sekansAdi = document.createElement("span");
      sekansAdi.setAttribute("data-i18n-skip", "");
      sekansAdi.textContent = String(k.sekans || k.sequenceId);
      bilgi.appendChild(document.createTextNode(" · "));
      bilgi.appendChild(sekansAdi);
      if (k.ts) bilgi.appendChild(document.createTextNode(" · " + tarihEtiketi(k.ts)));
      var yap = document.createElement("button");
      yap.type = "button";
      yap.className = "btn tiny primary";
      yap.textContent = "Temiz oluştur";
      yap.addEventListener("click", function () { denemeyiTemizle(k, yap); });
      var cikar = document.createElement("button");
      cikar.type = "button";
      cikar.className = "btn tiny";
      cikar.textContent = "Listeden çıkar";
      cikar.title = "Bu çıktıyı yeniden oluşturmayacaksan listeden kaldırır (timeline'a dokunmaz)";
      cikar.addEventListener("click", function () { if (!temizMesgul) Pro.denemeCiktisiSil(k.path); });
      satir.appendChild(bilgi);
      satir.appendChild(yap);
      satir.appendChild(cikar);
      liste.appendChild(satir);
    });
  }

  async function denemeyiTemizle(k, btn) {
    if (temizMesgul || !window.SufloOverlayRender) return;
    if (!Pro.isPro()) { Pro.gate("overlay"); return; }
    var durum = el("pro-temiz-durum");
    function yaz(m, c) { if (durum) { durum.textContent = m || ""; durum.className = "inline-status" + (c ? " " + c : ""); } }
    temizMesgul = true;
    btn.disabled = true;
    try {
      var r = await SufloOverlayRender.temizYenidenOlustur(K, k, { durum: function (m) { yaz(m); } });
      // elle: deneme klibi düzenlenmiş ve yerinde değiştirilemedi; timeline'a dokunulmadı, kayıt listede kalır
      if (!r.ok) { yaz(r.sekansAc || r.elle ? r.hata : "✕ " + r.hata, r.sekansAc || r.elle ? "warn" : "bad"); return; }
      Pro.denemeCiktisiSil(k.path);
      var son = SufloOverlayRender.sonucMesaji(r);
      // uyarı satırı kartta kalsın (bildirim kaybolur; içinde dosya yolu olabilir)
      yaz(son.tur === "warn" ? son.metin : "", son.tur === "warn" ? "warn" : "");
      toast(son.metin, son.tur, 9000);
    } catch (e) {
      yaz("✕ " + K.hataYardimi(e), "bad");
    } finally {
      temizMesgul = false;
      btn.disabled = false;
      reflectPro();
    }
  }

  // Tanıtım kartından kurulan deneme: aracın asıl düğmesinin adını söyle ve onu göster
  function denemeyeYonlendir(feature) {
    var ip = window.SufloDeneme && SufloDeneme.tanitimIpucu ? SufloDeneme.tanitimIpucu(feature) : null;
    if (!ip) return;
    toast(ip.mesaj, "good", 7000);
    var hedef = ip.hedef ? el(ip.hedef) : null;
    if (!hedef) return;
    try { hedef.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { try { hedef.scrollIntoView(); } catch (e2) {} }
    if (!hedef.disabled && hedef.tagName === "BUTTON") { try { hedef.focus({ preventScroll: true }); } catch (e3) {} }
  }

  function initPro() {
    if (!window.Pro || !el("pro-activate")) return;

    el("pro-activate").addEventListener("click", function () {
      var key = el("pro-key").value;
      var msg = el("pro-msg");
      msg.textContent = "Etkinleştiriliyor…";
      msg.className = "inline-status";
      Pro.activate(key, function (r) {
        if (r.ok) {
          msg.textContent = "";
          toast("Suflo Pro aktif — iyi kurgular! 🎬", "good");
          reflectPro();
          // deneme hakkıyla üretilmiş filigranlı çıktı varsa bir kez hatırlat (kart Ayarlar > Suflo Pro'da)
          if (Pro.denemeCiktilari && Pro.denemeCiktilari().length) {
            toast("Deneme çıktılarını temiz yeniden oluştur: Suflo Pro kartındaki listeden filigransız hale getir.", "good", 10000);
          }
          // Bir kez "Bizi nereden duydun?" ve davet kodunu hemen iste (sunucu kapalıysa sessizce geçer)
          if (window.KDavet) {
            try { KDavet.kaynakSor(); KDavet.kodGetir(true); } catch (eD) {}
          }
        } else {
          msg.textContent = r.error || "Etkinleştirilemedi.";
          msg.className = "inline-status bad";
        }
      });
    });

    el("pro-deactivate").addEventListener("click", function () {
      Pro.deactivate(function () {
        toast("Lisans bu makineden kaldırıldı.");
        reflectPro();
      });
    });

    var chipBtn = el("pro-chip");
    if (chipBtn) chipBtn.addEventListener("click", function () {
      if (Pro.isPro()) { goster("settings"); return; }
      Pro.gate("pro"); // upsell modali — oradaki "Anahtarim var" Ayarlar'a goturur
    });

    Array.prototype.forEach.call(document.querySelectorAll(".pro-ac-btn, #yazi-proya-gec"), function (b) {
      b.addEventListener("click", function () {
        var feature = b.getAttribute("data-pro-feature") || (b.id === "yazi-proya-gec" ? "mogrt" : "pro");
        // Deneme zaten kuruluysa satın alma penceresi: kurulu deneme kapıyı sessizce geçirip bu
        // düğmeyi (satın alma yolunu) ölü bırakmasın
        if (Pro.denemeAcik && Pro.denemeAcik(feature)) { Pro.gate(feature); return; }
        // Deneme listesindeki araçlarda (kesim, zoom, ritim, geçiş, kanca) pencere "Ücretsiz dene" de sunar;
        // kurulunca aracın asıl düğmesine yönlendirir. Kütüphaneler denemesiz (pro.js süzer).
        Pro.gate(feature, { deneme: true, yeniden: function () { denemeyeYonlendir(feature); } });
      });
    });

    var styleUpsell = el("cap-style-upsell");
    if (styleUpsell) styleUpsell.addEventListener("click", function () { Pro.gate("captionStyles"); });

    el("pro-buy").addEventListener("click", function (e) {
      e.preventDefault();
      // Lemon Squeezy checkout (fiyat ve para birimi: js/pricing.js)
      var opt = el("pro-measure-settings");
      var consent = !!opt && opt.checked === true;
      if (opt) opt.checked = false;
      odemeSayfasiniAc(proCheckoutUrl("settings", consent));
    });
  }

  function arayuzDiliniBaslat() {
    if (!window.SufloI18n) return;
    SufloI18n.configure({
      load: K.settings,
      save: function () { K.saveSettings(); },
      settingsExisted: K.ayarDosyasiVardi
    });
    if (SufloI18n.getLang() === "en") SufloI18n.start();
  }

  // Bir Whisper/ffmpeg işi sürüyor mu (dil değişimi o sırada kapalı)
  function isSuruyor() {
    try { return !!(K.surecSayisi && K.surecSayisi() > 0); } catch (e) { return false; }
  }

  // Ayarlar > Destek > Arayüz dili: yeniden yüklemeden geçer (EN → TR özgün metinleri geri koyar)
  function initDilSecici() {
    var sec = el("set-ui-lang");
    if (!sec || !window.SufloI18n) return;
    sec.value = SufloI18n.getLang();
    sec.addEventListener("change", function () {
      if (isSuruyor()) {
        sec.value = SufloI18n.getLang();
        toast("Bir iş sürüyor; arayüz dilini iş bitince değiştir.", "warn");
        return;
      }
      SufloI18n.switchLang(sec.value, { busy: isSuruyor });
    });
    SufloI18n.onChange(function (l) {
      sec.value = l;
      // EN → TR: Pro ekli seçenek ve stil kartı etiketleri özgün metinden yeniden kurulsun
      try { reflectPro(); } catch (e) {}
    });
    // İş sürerken seçici kapalı (ucuz yoklama: yalnız disabled bayrağı)
    setInterval(function () {
      var mesgul = isSuruyor();
      if (sec.disabled !== mesgul) sec.disabled = mesgul;
    }, 1500);
  }

  function initSettings() {
    initPro();
    initDilSecici();
    // Pro karşılaştırmasındaki fiyat tek kaynaktan (js/pricing.js); İngilizcede çevirmen değiştirir
    if (el("set-pro-fiyat") && window.SufloPricing) el("set-pro-fiyat").textContent = SufloPricing.settingsRow("tr");

    // ---- Pro icerik bulutu: lisans bir kez, MOGRT + SFX otomatik ----
    (function initProSyncUI() {
      if (!window.ProSync) return;
      var runBtn = el("set-prosync-run"), openBtn = el("set-prosync-open");
      var progress = el("set-prosync-progress"), bar = el("set-prosync-bar");
      var title = el("set-prosync-title"), detail = el("set-prosync-detail");
      var badge = el("set-prosync-badge"), status = el("set-prosync-status");
      function bytes(n) {
        n = Number(n) || 0;
        if (n < 1048576) return Math.round(n / 1024) + " KB";
        return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB";
      }
      function draw(s) {
        s = s || ProSync.status();
        var pro = Pro.isPro();
        var working = s.phase === "checking" || s.phase === "syncing";
        if (runBtn) {
          runBtn.disabled = working;
          runBtn.textContent = working ? (s.phase === "checking" ? "Kontrol ediliyor…" : "Eşitleniyor…") : (pro ? "Şimdi kontrol et" : "Pro ile otomatik kur");
        }
        if (openBtn) openBtn.hidden = !(s.path && K.fs && K.fs.existsSync(s.path));
        if (progress) progress.hidden = !working;
        if (bar) bar.style.width = Math.max(2, Math.round((s.progress || 0) * 100)) + "%";
        if (badge) {
          badge.className = "pro-sync-badge " + (s.phase === "ready" ? "ready" : (s.phase === "error" ? "error" : ""));
          badge.textContent = s.phase === "ready" ? (s.offline ? "OFFLINE HAZIR" : "GÜNCEL") : (working ? "SYNC" : "AUTO");
        }
        if (title) title.textContent = !pro ? "Pro içerikleri tek tıkla otomatik kurulur" : (s.phase === "ready" ? "Pro kütüphanen hazır" : (working ? "Kütüphanen hazırlanıyor" : "Bir kez etkinleştir, hep güncel kal"));
        if (detail) {
          if (s.phase === "syncing") detail.textContent = (s.detail || "İçerikler eşitleniyor") + (s.bytesTotal ? " · " + bytes(s.bytesDone) + " / " + bytes(s.bytesTotal) : "");
          else if (s.phase === "ready") detail.textContent = "267 animasyon + 1.076 SFX + 30 Motion BG + preset paketi hazır" + (s.version ? " · içerik " + s.version : "") + ". Yeni içerikler arka planda kontrol edilir.";
          else if (s.phase === "error") detail.textContent = "Kurulu içeriklerin etkilenmedi. Bağlantı geldiğinde yeniden deneyebilirsin.";
          else detail.textContent = pro ? "Suflo açıldığında yeni içerikleri kontrol eder; yalnız değişen dosyaları indirir." : "Pro lisansını etkinleştirince 31 altyazı stili, 267 animasyon, 1.076 SFX, 30 Motion BG ve preset paketi otomatik kurulur. Yeni içerikler geldiğinde yalnız değişen dosyalar indirilir.";
        }
        if (status) {
          status.className = "inline-status" + (s.phase === "error" ? " bad" : (s.phase === "ready" ? " good" : ""));
          status.textContent = s.phase === "error" ? ("✕ " + s.error) : (s.phase === "ready" ? (s.offline ? "✓ Çevrimdışı çalışmaya hazır" : "✓ Otomatik güncelleme açık") : "");
        }
      }
      ProSync.on(draw);
      if (runBtn) runBtn.addEventListener("click", function () {
        if (!Pro.isPro()) { Pro.gate("propack"); return; }
        ProSync.sync({ force: true }).then(function (r) {
          if (r && r.ok) toast(r.current ? "Pro içerikleri zaten güncel." : "Pro içerikleri hazır.", "good");
          else if (r && r.error) toast(r.error, "bad", 9000);
        });
      });
      if (openBtn) openBtn.addEventListener("click", function () { ProSync.openFolder(); });
      if (typeof Pro !== "undefined") Pro.on(function () { draw(ProSync.status()); });
    })();

    // ---- Suflo Pro Paketi (LS'ten indirilen resmi icerik; tek klasor = MOGRT + SFX) ----
    function reflectProPack() {
      var durum = el("set-propack-durum");
      var kaldir = el("set-propack-kaldir");
      var pack = String(K.settings().proPackKlasor || "").trim();
      var varMi = pack && K.fs && K.fs.existsSync(pack);
      if (kaldir) kaldir.hidden = !pack;
      if (!durum) return;
      if (varMi) {
        durum.className = "inline-status good";
        durum.textContent = "✓ Pro paketi bağlı: " + pack;
      } else if (pack) {
        durum.className = "inline-status bad";
        durum.textContent = "Paket klasörü bulunamadı: " + pack;
      } else {
        durum.className = "inline-status";
        durum.textContent = Pro.isPro()
          ? "Otomatik içerik bulutunu kullanıyorsan bu alana gerek yok. Eski ZIP paketin varsa elle bağlayabilirsin."
          : "Bu alan yalnız eski ZIP paketi olan Pro kullanıcıları için yedektir.";
      }
    }
    function proPakYukle() {
      if (!Pro.isPro()) { Pro.gate("propack"); return; }
      var yol = null;
      if (window.cep && window.cep.fs && window.cep.fs.showOpenDialogEx) {
        var r = window.cep.fs.showOpenDialogEx(false, true, uiMetni("Suflo Pro paketi klasörünü seç"), null, null);
        if (r && r.data && r.data.length) yol = r.data[0];
      }
      if (!yol) return;
      K.settings().proPackKlasor = yol;
      // Pakette emoji/ varsa Emoji Assets'i de otomatik bagla. Kullanicinin
      // kendi sectigi klasoru ezmeyiz; yalnizca bos ise ya da onceki baglanti
      // yine paketten otomatik geldiyse guncelleriz.
      try {
        var emojiAlt = K.path.join(yol, "emoji");
        if (K.fs.existsSync(emojiAlt) && K.fs.statSync(emojiAlt).isDirectory()) {
          var s = K.settings();
          if (!s.emojiAssetsKlasor || s.emojiAssetsPackAuto) {
            s.emojiAssetsKlasor = emojiAlt;
            s.emojiAssetsPackAuto = true;
            var ei = el("set-emoji-assets-klasor"); if (ei) ei.value = emojiAlt;
            if (window.KEmojiAssets) KEmojiAssets.tara();
          }
        }
      } catch (ePack) {}
      K.saveSettings();
      reflectProPack();
      if (window.KLib) KLib.tara();
      if (window.KSfx) KSfx.tara();
      toast("Suflo Pro paketi bağlandı — kütüphaneler tarandı.", "good");
    }
    var legacyPackBtn = el("set-propack-yukle");
    if (legacyPackBtn) legacyPackBtn.addEventListener("click", proPakYukle);
    Array.prototype.forEach.call(document.querySelectorAll("#yazi-propack-yukle, #sfx-propack-yukle"), function (b) {
      b.addEventListener("click", function () {
        if (!Pro.isPro()) { Pro.gate("propack"); return; }
        if (!window.ProSync) { goster("settings"); return; }
        b.disabled = true;
        ProSync.sync({ force: true }).then(function (r) {
          b.disabled = false;
          if (r && r.ok) toast(r.current ? "Pro içerikleri zaten güncel." : "Pro içerikleri kullanıma hazır.", "good");
          else if (r && r.error) toast(r.error, "bad", 9000);
        });
      });
    });
    var ppKaldir = el("set-propack-kaldir");
    if (ppKaldir) ppKaldir.addEventListener("click", function () {
      var s = K.settings();
      s.proPackKlasor = "";
      // Emoji klasoru paketten otomatik baglandiysa onu da temizle
      if (s.emojiAssetsPackAuto) {
        s.emojiAssetsKlasor = "";
        s.emojiAssetsPackAuto = false;
        var ei = el("set-emoji-assets-klasor"); if (ei) ei.value = "";
        if (window.KEmojiAssets) KEmojiAssets.tara();
      }
      K.saveSettings();
      reflectProPack();
      if (window.KLib) KLib.tara();
      if (window.KSfx) KSfx.tara();
      toast("Pro paketi bağlantısı kaldırıldı.");
    });
    if (typeof Pro !== "undefined") Pro.on(function () { reflectProPack(); });
    reflectProPack();

    // Yazi kutuphanesi ek klasoru
    var mk = el("set-mogrt-klasor");
    if (mk) {
      mk.value = K.settings().mogrtEkKlasor || "";
      el("set-mogrt-kaydet").addEventListener("click", function () {
        var yol = mk.value.trim().replace(/^"|"$/g, ""); // yapistirilan tirnaklari temizle
        var durum = el("set-mogrt-durum");
        if (yol && !K.fs.existsSync(yol)) {
          durum.className = "inline-status bad";
          durum.textContent = "Klasör bulunamadı: " + yol;
          return;
        }
        K.settings().mogrtEkKlasor = yol;
        K.saveSettings();
        durum.className = "inline-status good";
        durum.textContent = yol ? "✓ Kaydedildi — kütüphane bu klasörü de tarayacak" : "Ek klasör kaldırıldı";
        if (window.KLib) KLib.tara();
      });
    }

    // SFX kutuphanesi ek klasoru
    var sk = el("set-sfx-klasor");
    if (sk) {
      sk.value = K.settings().sfxEkKlasor || "";
      el("set-sfx-kaydet").addEventListener("click", function () {
        var yol = sk.value.trim().replace(/^"|"$/g, "");
        var durum = el("set-sfx-durum");
        if (yol && !K.fs.existsSync(yol)) {
          durum.className = "inline-status bad";
          durum.textContent = "Klasör bulunamadı: " + yol;
          return;
        }
        K.settings().sfxEkKlasor = yol;
        K.saveSettings();
        durum.className = "inline-status good";
        durum.textContent = yol ? "✓ Kaydedildi — SFX kütüphanesi bu klasörü tarayacak" : "Ek SFX klasörü kaldırıldı";
        if (window.KSfx) KSfx.tara();
      });
    }

    // Emoji Assets uzak katalogu: Hostinger'daki catalog.json -> yerel onbellek -> timeline.
    var eu = el("set-emoji-assets-url");
    if (eu) {
      eu.value = K.settings().emojiAssetsCatalogUrl || "";
      el("set-emoji-assets-url-kaydet").addEventListener("click", function () {
        var durum = el("set-emoji-assets-url-durum");
        var ok = window.KEmojiAssets && KEmojiAssets.saveRemoteUrl(eu.value);
        durum.className = "inline-status " + (ok ? "good" : "bad");
        durum.textContent = ok
          ? (eu.value.trim() ? "✓ Katalog kaydedildi — Emoji Assets sekmesinde bağlantı kuruluyor" : "Emoji CDN kaldırıldı")
          : "Geçerli bir HTTPS catalog.json adresi gir";
      });
    }

    // Emoji Assets yerel klasoru (ucretsiz ozellik)
    var ek = el("set-emoji-assets-klasor");
    if (ek) {
      ek.value = K.settings().emojiAssetsKlasor || "";
      el("set-emoji-assets-kaydet").addEventListener("click", function () {
        var yol = ek.value.trim().replace(/^"|"$/g, "");
        var durum = el("set-emoji-assets-durum");
        if (yol && (!K.fs.existsSync(yol) || !K.fs.statSync(yol).isDirectory())) {
          durum.className = "inline-status bad";
          durum.textContent = "Klasör bulunamadı: " + yol;
          return;
        }
        K.settings().emojiAssetsKlasor = yol;
        if (yol) K.settings().emojiAssetsCatalogUrl = "";
        K.saveSettings();
        if (eu && yol) eu.value = "";
        durum.className = "inline-status good";
        durum.textContent = yol ? "✓ Kaydedildi — Emoji Assets bu klasörü tarayacak" : "Emoji klasörü kaldırıldı";
        if (window.KEmojiAssets) KEmojiAssets.tara();
      });
    }

    var s = K.settings();
    // Ayarlar › Altyazı › Ses etiketlerini koru (varsayılan kapalı; yeni transkriptlerde geçerli)
    if (el("set-ses-etiket")) {
      el("set-ses-etiket").checked = s.sesEtiketKoru === true;
      el("set-ses-etiket").addEventListener("change", function () {
        K.settings().sesEtiketKoru = this.checked;
        K.saveSettings();
      });
    }
    // Ayarlar › Altyazı › Dolgu seslerini altyazıdan çıkar (yeni transkriptler) ve Küfürleri maskele (yalnız çıktı)
    metinTemizlikAyarlari(s);
    // Ayarlar › Altyazı › en kısa / en uzun süre ve kısa parçaları birleştir (satır modları, 3.2 adım 4)
    altyaziSureAyarlari(s);
    // Ayarlar › Yapay zekâ (metin modeli): sağlayıcı, anahtar, model (js/ai-saglayici.js)
    aiSaglayiciAyarlari(s);
    el("set-provider").value = s.provider || "groq";
    el("set-apikey").value = s.apiKey || "";
    el("set-endpoint").value = s.endpoint || "";
    el("set-custom-row").hidden = s.provider !== "custom";

    el("set-provider").addEventListener("change", function () {
      el("set-custom-row").hidden = this.value !== "custom";
      refreshEngineRoute();
    });

    el("set-local-install").addEventListener("click", function (ev) { if (kurulumTikiGecerli(ev)) installLocalWhisper(); });
    // 3.4 adım 19: Ayarlar › Motor › Model dosyası içe aktar (ücretsiz, çevrimdışı kurulum)
    if (el("set-model-ice")) el("set-model-ice").addEventListener("click", modelDosyasiIceAktar);
    // İptal: Ayarlar'da ve Altyazı kurulum kartında (indirme kesilir, .part korunur)
    if (el("set-local-cancel")) el("set-local-cancel").addEventListener("click", kurulumuIptalEt);
    if (el("cap-local-cancel")) el("cap-local-cancel").addEventListener("click", kurulumuIptalEt);
    if (el("set-model")) {
      el("set-model").addEventListener("change", function () {
        var st2 = K.settings();
        var inst = KEngine.installedModels().map(function (m) { return m.id; });
        st2.model = this.value;
        K.saveSettings();
        if (inst.indexOf(this.value) === -1) {
          el("set-local-status").className = "inline-status warn";
          el("set-local-status").textContent = "bu model kurulu değil — indirmek için düğmeye bas";
          el("set-local-install").textContent = "İndir & kur";
          el("set-local-install").hidden = false;
        } else {
          refreshLocalStatus();
          KCaptions.refreshSetup();
        }
      });
    }
    // Ayarlar › Çözme (3.2 adım 5): yerel motor En doğru (-bs 5) ya da Hızlı (-bs 1 -bo 1); varsayılan
    // Türkçe kıyas yapılana dek En doğru (js/whisper-args.js VARSAYILAN_COZME). Açılışta yazılmaz.
    if (el("set-cozme")) {
      var WAR = window.SufloWhisperArgs;
      el("set-cozme").value = WAR ? WAR.cozmeModu(s.cozme) : "dogru";
      el("set-cozme").addEventListener("change", function () {
        K.settings().cozme = WAR ? WAR.cozmeModu(this.value) : this.value;
        K.saveSettings();
        K.log("[ayarlar] cozme modu: " + K.settings().cozme);
      });
    }
    // GPU tespiti arka planda: kutuyu ancak NVIDIA varsa göster
    KEngine.detectGpu().then(function (g) {
      var row = el("set-gpu-row");
      if (!row) return;
      if (g.kind === "cuda") {
        row.hidden = false;
        el("set-gpu-name").textContent = g.name.replace(/NVIDIA\s*/i, "");
        if (el("set-gpu")) el("set-gpu").checked = K.settings().engineBuild !== "cpu";
      } else {
        row.hidden = true;
      }
      refreshLocalStatus();
    });
    refreshLocalStatus();
    // Rehber (anahtar sihirbazı, "Daha doğru model") ayar değiştirdiyse Ayarlar da görsün
    document.addEventListener("suflo:ayar", function () { refreshLocalStatus(); });

    el("set-save").addEventListener("click", function () {
      var st = K.settings();
      st.provider = el("set-provider").value;
      st.apiKey = el("set-apikey").value.trim();
      st.endpoint = el("set-endpoint").value.trim();
      if (K.saveSettings()) toast("Ayarlar kaydedildi", "good");
      else toast("Ayarlar kaydedilemedi", "bad");
      KCaptions.refreshSetup();
      refreshEngineRoute();
      // AI "anahtar gerekli" çipleri ve rehber yeni anahtarı görsün
      if (KCaptions.ayarDegisti) KCaptions.ayarDegisti("ayarlar");
    });

    el("lnk-groq").addEventListener("click", function (e) {
      e.preventDefault();
      K.cs.openURLInDefaultBrowser("https://console.groq.com/keys");
    });


    el("set-ffmpeg-recheck").addEventListener("click", function (ev) { if (ffmpegTikiGecerli(ev)) checkFfmpeg(true); });
    el("set-ffmpeg-install").addEventListener("click", function (ev) { if (ffmpegTikiGecerli(ev)) installFfmpeg(); });
    if (el("set-ffmpeg-cancel")) el("set-ffmpeg-cancel").addEventListener("click", ffmpegKurulumunuIptalEt);
    // macOS'ta winget yok — dugme ne yapiyorsa onu yazsin
    // mac'te Homebrew varsa onunla, yoksa dogrudan indirmeyle kurulur
    if (K.MAC && K.brewYolu()) el("set-ffmpeg-install").textContent = "Homebrew ile kur";

    // Elle ffmpeg yolu: paket yoneticisi kurmak istemeyenler icin (tek dosya indirip gosterir)
    if (el("set-ffmpeg-path")) {
      el("set-ffmpeg-path").value = s.ffmpeg || "";
      el("set-ffmpeg-path").addEventListener("change", async function () {
        var st = K.settings();
        st.ffmpeg = this.value.trim();
        K.saveSettings();
        var ff = await K.findFfmpeg(true);      // onbellegi tazele, gercekten calisiyor mu bak
        if (ff) toast("ffmpeg bulundu: " + ff, "good");
        else if (st.ffmpeg) toast("Bu yolda çalışan bir ffmpeg bulunamadı.", "bad");
        checkFfmpeg(true);
      });
    }

    // terim sözlüğü
    if (el("set-glossary")) {
      el("set-glossary").value = KCaptions.glossaryText();
      el("set-glossary-save").addEventListener("click", function () {
        var st = K.settings();
        st.glossary = KCaptions.parseGlossary(el("set-glossary").value);
        K.saveSettings();
        el("set-glossary-info").textContent = st.glossary.length + " kural kayıtlı";
        toast(st.glossary.length + " sözlük kuralı kaydedildi", "good");
      });
      var gl = K.settings().glossary || [];
      if (gl.length) el("set-glossary-info").textContent = gl.length + " kural kayıtlı";
    }

    // Konuşmadan kes: kullanıcının ek dolgu sözcükleri ("tr: yani yani") + transkript önbelleği
    if (el("set-fillers")) {
      var dolguSay = function (metin) {
        var p = window.SufloTextCut ? SufloTextCut.parseExtraFillers(metin) : {};
        var n = 0;
        Object.keys(p).forEach(function (k) { n += p[k].length; });
        return n;
      };
      el("set-fillers").value = String(s.extraFillers || "");
      var dolguBilgi = function () {
        var n = dolguSay(K.settings().extraFillers);
        el("set-fillers-info").textContent = n ? n + " dolgu kayıtlı" : "";
      };
      dolguBilgi();
      el("set-fillers-save").addEventListener("click", function () {
        var st = K.settings();
        st.extraFillers = String(el("set-fillers").value || "").slice(0, 4000);
        if (K.saveSettings()) toast(dolguSay(st.extraFillers) + " dolgu kaydedildi", "good");
        else toast("Ayarlar kaydedilemedi", "bad");
        dolguBilgi();
        document.dispatchEvent(new CustomEvent("suflo:dolgu"));
      });
    }
    if (el("set-tcache-clear")) {
      var onbBilgi = function () {
        var c = KCaptions.transcriptCache && KCaptions.transcriptCache();
        var st2 = c ? c.stats() : { entries: 0, bytes: 0 };
        el("set-tcache-info").textContent = st2.entries ? st2.entries + " transkript · " + (st2.bytes / 1048576).toFixed(1) + " MB" : "";
      };
      onbBilgi();
      el("set-tcache-clear").addEventListener("click", function () {
        var n = KCaptions.onbellegiTemizle ? KCaptions.onbellegiTemizle() : 0;
        toast(n ? "Transkript önbelleği temizlendi" : "Önbellek zaten boş", n ? "good" : "");
        onbBilgi();
      });
    }

    // vekil sunucu — kurumsal ağda indirmeler buradan geçer
    if (el("set-proxy")) {
      el("set-proxy").value = s.proxyUrl || "";
      el("set-noproxy").value = s.noProxy || "";
      ["set-proxy", "set-noproxy"].forEach(function (id) {
        el(id).addEventListener("change", function () {
          var st = K.settings();
          st.proxyUrl = el("set-proxy").value.trim();
          st.noProxy = el("set-noproxy").value.trim();
          K.saveSettings();
          toast(st.proxyUrl ? "Vekil sunucu kaydedildi" : "Vekil sunucu kapatıldı");
        });
      });
    }

    function gunlukKopyala() {
      var txt = K.logText();
      var ta = document.createElement("textarea");
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      return ok ? txt.split("\n").length : 0;
    }

    el("set-copy-log").addEventListener("click", function () {
      var n = gunlukKopyala();
      if (n) toast("Günlük panoya kopyalandı (" + n + " satır)", "good");
      else toast("Kopyalanamadı", "bad");
    });

    // Tek tikla sorun bildirimi: gunluk panoya, tarayicida onceden doldurulmus
    // issue formu. Gunluk URL'ye konmaz (uzunluk + kisisel yol iceriyor olabilir).
    el("set-report").addEventListener("click", function () {
      var sistem = "Windows";
      if (K.MAC) {
        var arm = false;
        try { arm = require("os").arch() === "arm64"; } catch (e) {}
        sistem = arm ? "macOS (Apple Silicon: M1/M2/M3/M4)" : "macOS (Intel)";
      }
      var ppro = "";
      try { ppro = JSON.parse(window.__adobe_cep__.getHostEnvironment()).appVersion || ""; } catch (e) {}
      var u = "https://github.com/" + K.REPO + "/issues/new?template=hata-bildirimi.yml" +
        "&title=" + encodeURIComponent("[Hata] v" + K.VERSION + ": ") +
        "&sistem=" + encodeURIComponent(sistem);
      if (ppro) u += "&premiere=" + encodeURIComponent(ppro);
      var n = gunlukKopyala();
      K.cs.openURLInDefaultBrowser(u);
      toast(n
        ? "Günlük kopyalandı. Açılan sayfada \"Panel günlüğü\" alanına yapıştır (Ctrl+V)."
        : "Bildirim sayfası açıldı. Günlüğü \"Günlüğü kopyala\" ile ekleyebilirsin.", "good", 9000);
    });

  }

  // mac: düğme ne yapacaksa onu yazar (son checkFfmpeg sonucundan); boşsa HTML'deki etiket kalır
  var ffmpegDugmeEtiketi = "";
  async function checkFfmpeg() {
    var box = el("set-ffmpeg-status");
    box.className = "inline-status";
    box.textContent = "kontrol ediliyor…";
    var ff = await K.findFfmpeg(true);
    var libassYok = !!ff && K.ffmpegLibass && K.ffmpegLibass() === false;
    // libass'siz ffmpeg (Homebrew'un sade ffmpeg'i): yazıya dökme çalışır ama Altyazı Efektleri / kanca /
    // Shorts Paketi çizemez; yeşil ✓ yerine uyarı ve düğme Suflo'nun ffmpeg'ini kurar (brew değil)
    ffmpegDugmeEtiketi = K.MAC ? (libassYok ? "Suflo'nun ffmpeg'ini kur" : (K.brewYolu() && !ff ? "Homebrew ile kur" : "ffmpeg’i indir ve kur")) : "";
    var kurDugme = el("set-ffmpeg-install");
    if (kurDugme && ffmpegDugmeEtiketi && !ffmpegKuruluyor) kurDugme.textContent = ffmpegDugmeEtiketi;
    if (ff && libassYok) {
      box.className = "inline-status warn";
      box.textContent = "⚠ " + ff + " · " + K.libassUyarisi();
    } else if (ff) {
      box.className = "inline-status good";
      box.textContent = "✓ " + ff;
    } else {
      box.className = "inline-status bad";
      // ffmpeg olmadan HEM yerel HEM bulut altyazi calismaz: sebebi ve cikis yolunu soyle
      box.textContent = "✕ bulunamadı — altyazı çalışmaz. Aşağıdaki düğmeye bas, " +
        "panel indirip kursun (bir kerelik, yaklaşık 100 MB).";
    }
    return ff;
  }

  /*
   * ffmpeg kurulumu. Paket yoneticisi (winget/brew) DENENMEZ oncelikli yol olarak:
   * winget her makinede yok, kurumsal makinede kapali olabiliyor ve kurulum
   * basarili olsa bile PATH'i CALISAN Premiere surecine yansitmiyor. Bunun yerine
   * ikiliyi dogrudan indirip panelin kendi klasorune koyuyoruz.
   * macOS'ta Homebrew varsa once o denenir: kullanicinin sistemiyle uyumlu kalir.
   */
  var ffmpegKuruluyor = false;
  // Doğrudan indirmenin iptal jetonu: istek kesilir, .part korunur (Homebrew kurulumu yarıda kesilmez)
  var ffmpegJetonu = null, ffmpegIptalAcilis = 0;
  // İptal gizlenince "Yeniden dene" onun yerine kayar: çift tıkın ikinci tıkı "İptal edildi"yi
  // "bulunamadı" hatasıyla ezmesin, yeniden kurulum da başlatmasın
  var ffmpegBaslatAcilis = 0;

  function ffmpegIptalDugmesi(acik) {
    var b = el("set-ffmpeg-cancel");
    if (!b) return;
    var gorunuyordu = !b.hidden;
    b.hidden = !acik;
    b.disabled = false;
    ffmpegIptalAcilis = acik ? Date.now() : 0;
    if (!acik && gorunuyordu) ffmpegBaslatAcilis = Date.now();
  }

  function ffmpegTikiGecerli(ev) {
    return !K.baslatTikiGecerli || K.baslatTikiGecerli(ev, ffmpegBaslatAcilis);
  }

  function ffmpegKurulumunuIptalEt(ev) {
    if (!ffmpegKuruluyor || !ffmpegJetonu || ffmpegJetonu.iptalEdildi) return;
    if (K.iptalTikiGecerli && !K.iptalTikiGecerli(ev, ffmpegIptalAcilis)) return;
    if (el("set-ffmpeg-cancel")) el("set-ffmpeg-cancel").disabled = true;
    ffmpegJetonu.iptal();
  }

  async function installFfmpeg() {
    if (ffmpegKuruluyor) return;
    ffmpegKuruluyor = true;
    var box = el("set-ffmpeg-status");
    var btn = el("set-ffmpeg-install");
    var eskiEtiket = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; }
    box.className = "inline-status";

    function say(m) { box.textContent = m; }

    try {
      // Homebrew'un sade ffmpeg'i libass'siz: Altyazı Efektleri, kanca, Shorts Paketi onunla çizilemez.
      // Brew yalnız hiç ffmpeg yokken denenir ve sonucu ancak libass'liyse kabul edilir; libass'siz ffmpeg
      // varken (libassUyarisi buraya yönlendirir) doğrudan Suflo'nun ffmpeg'i iner (KEngine.installFfmpeg)
      var oncekiFf = K.MAC ? await K.findFfmpeg(true) : null;
      var bk = K.MAC && !oncekiFf && K.brewKomutu ? K.brewKomutu(["install", "ffmpeg"]) : null;
      if (bk) {
        say("brew install ffmpeg… (birkaç dakika sürebilir)");
        await K.run(bk.exe, bk.args, { timeout: 1800000 });
        if (await K.findFfmpeg(true) && K.ffmpegLibass() === true) {
          toast("ffmpeg kuruldu", "good");
          await checkFfmpeg();
          return;
        }
        say("Homebrew'un ffmpeg'i altyazı çizemiyor ya da kurulamadı, Suflo'nun ffmpeg'i indiriliyor…");
      }

      ffmpegJetonu = K.iptalJetonu ? K.iptalJetonu() : null;
      ffmpegIptalDugmesi(!!ffmpegJetonu);
      await KEngine.installFfmpeg(say, ffmpegJetonu);
      var ff = await K.findFfmpeg(true);
      if (ff) {
        toast("ffmpeg hazır — altyazı alabilirsin", "good");
        await checkFfmpeg();
        KCaptions.refreshSetup();
      } else {
        throw new Error("kurulum sonrası doğrulanamadı");
      }
    } catch (e) {
      if (e && e.iptal) {
        // kullanıcı iptal etti: hata değil; inen kısım korunur, yeniden kurunca kaldığı yerden devam eder
        var mi = e.message || "İptal edildi";
        box.className = "inline-status warn";
        box.textContent = mi;
        toast(mi, "warn", 8000);
        K.log("ffmpeg kurulumu iptal edildi");
      } else {
        var m = K.hataYardimi(e);
        box.className = "inline-status bad";
        box.textContent = "✕ " + m;
        toast(m, "bad", 12000);
        K.log("ffmpeg kurulumu basarisiz: " + (e && e.message ? e.message : e));
      }
    } finally {
      ffmpegKuruluyor = false;
      ffmpegJetonu = null;
      ffmpegIptalDugmesi(false);
      if (btn) { btn.disabled = false; btn.textContent = ffmpegDugmeEtiketi || eskiEtiket; }
    }
  }

  /* ---------------- Başlat ---------------- */

  /* ---------------- Güncelleme kontrolü ---------------- */

  /*
   * Guncelleme. ZXP IMZALI oldugu icin panel kendi dosyalarini degistiremez —
   * degistirirse imza bozulur ve Premiere eklentiyi hic yuklemez. Yani "sessizce
   * guncelle" mumkun degil; yapabilecegimiz en iyi sey kullaniciyi tek tiklamayla
   * indirilmis .zxp dosyasinin onune getirmek.
   */
  var guncelleme = null;   // { surum, url, ad, not }
  var updateGizliBuOturum = false;  // ✕ artik KALICI gizlemez: yalniz bu oturum, sonraki acilista tekrar hatirlatir

  function surumDahaYeni(yeni, mevcut) {
    var a = String(yeni).split(".").map(Number);
    var b = String(mevcut).split(".").map(Number);
    for (var i = 0; i < 3; i++) {
      if ((a[i] || 0) > (b[i] || 0)) return true;
      if ((a[i] || 0) < (b[i] || 0)) return false;
    }
    return false;
  }

  function guncelDurum(msg, cls) {
    var e = el("set-guncelleme-durum");
    if (e) { e.textContent = msg; e.className = "inline-status" + (cls ? " " + cls : ""); }
  }

  async function checkUpdate(manuel) {
    if (!K.nodeOK) {
      if (manuel) { guncelDurum("Bu ortamda denetlenemiyor", "warn"); toast("Güncelleme denetimi Premiere içinde çalışır", "warn"); }
      return;
    }
    if (manuel) guncelDurum("Denetleniyor…");
    try {
      var r = await K.httpGet("https://api.github.com/repos/" + K.REPO + "/releases/latest");
      if (r.status !== 200) {
        if (manuel) { guncelDurum("Şu an denetlenemedi", "bad"); toast("Güncelleme denetlenemedi — sonra dene", "bad"); }
        return;
      }
      var j = JSON.parse(r.body);
      var tag = String(j.tag_name || "").replace(/^v/, "");
      if (!tag || !surumDahaYeni(tag, K.VERSION)) {
        if (manuel) { guncelDurum("Güncelsin ✓ (v" + K.VERSION + ")", "good"); toast("En güncel sürümdesin ✓", "good"); }
        return;
      }

      // ✕ ile kapatildiysa bu oturumda tekrar acma — ama SONRAKI panel acilisinda
      // yeniden hatirlat (kalici gizleme yok: eski surumde kalmak donusum kaybi).
      if (!manuel && updateGizliBuOturum) { return; }

      /*
       * Asıl dağıtım v1.9'dan beri Kurulum ZIP'i; .zxp yalnız ZXP Installer
       * kullananlar için duruyor. Eskiden burada YALNIZ .zxp aranıyordu —
       * ZIP'li bir release'te düğme sessizce devre dışı kalıyordu (yaşandı,
       * v2.2.0). Sıra: Kurulum ZIP > .zxp > release sayfası.
       */
      var varliklar = j.assets || [];
      var zip = varliklar.filter(function (a) { return /-Kurulum\.zip$/i.test(a.name); })[0];
      var zxp = varliklar.filter(function (a) { return /\.zxp$/i.test(a.name); })[0];
      var paket = zip || zxp;
      // Surum notunun ilk anlamli satiri: neden guncellesin, bir cumleyle
      var ilkSatir = String(j.body || "").split("\n").map(function (s) {
        return s.replace(/^[#*\->\s]+/, "").trim();
      }).filter(function (s) { return s.length > 12; })[0] || "";

      guncelleme = {
        surum: tag,
        url: paket ? paket.browser_download_url : ("https://github.com/" + K.REPO + "/releases/latest"),
        // Ad dosya yoluna ve "cmd /c start" satirina gider: cmd'nin yeniden
        // yorumladigi & ^ % gibi karakterler hic iceri girmesin.
        ad: (paket ? paket.name : "Suflo-" + tag + "-Kurulum.zip").replace(/[^A-Za-z0-9._-]/g, "_"),
        // GitHub her release dosyasi icin "sha256:<hex>" ozeti yayinlar: indirilen
        // dosya bununla dogrulanmadan otomatik kurulum yapilmaz. Ozet yoksa ("") panel
        // hic indirmez; kullanici surum sayfasina yonlendirilir (guncellemeyiIndir)
        sha256: paket && /^sha256:[0-9a-f]{64}$/i.test(String(paket.digest || "")) ? String(paket.digest).slice(7).toLowerCase() : "",
        zip: !!zip,
        not: ilkSatir.slice(0, 90)
      };
      K.log("guncelleme mevcut: v" + tag);

      el("update-baslik").textContent = "🎁 Güncelle — yeni özellikler var (v" + tag + ")";
      el("update-not").textContent = guncelleme.not ||
        "Otomatik zoom, yeni altyazı stilleri, kesim ve dahası — eski sürümde göremezsin.";
      el("update-indir").disabled = !paket;
      el("update-bar").hidden = false;
      if (manuel) { guncelDurum("Yeni sürüm hazır: v" + tag, "good"); toast("Yeni sürüm v" + tag + " hazır — üstteki şeritten indir", "good"); }
    } catch (e) {
      if (manuel) { guncelDurum("Denetlenemedi", "bad"); }
    }
  }

  // Indirilen dosyayi kullanicinin onune getir: once dosyayi acmayi dene
  // (ZXP Installer kuruluysa devrali), olmazsa klasoru ac.
  async function dosyayiGoster(yol) {
    var klasor = K.path.dirname(yol);
    if (K.MAC) {
      var r = await K.run("/usr/bin/open", [yol], { timeout: 20000 });
      if (r.code !== 0) await K.run("/usr/bin/open", ["-R", yol], { timeout: 20000 });
    } else {
      // cmd /c start yolu yeniden yorumlar: "Ali&Veli" gibi kullanici adinda bolunuyordu.
      // explorer dosyayi varsayilan uygulamayla acar (ZXP Installer / zip); cikis kodu
      // basarida bile 1 olabildigi icin ona bakilmaz.
      await K.run("explorer", [yol], { timeout: 20000 });
    }
    return klasor;
  }

  /*
   * Tek tık güncelleme: ZIP'i panel kendisi açar ve panel/ içeriğini CEP
   * klasörünün üstüne kopyalar — "ayıkla + kur dosyasına çift tıkla" adımı
   * kalkar, kullanıcıya yalnız "Premiere'i yeniden başlat" kalır.
   * Herhangi bir adım tutmazsa false döner; eski elle-kur akışına düşülür.
   */
  async function otomatikKur(zipYolu, surum) {
    var acilan = K.path.join(K.tmpDir(), "guncelleme-" + surum);
    K.rmrf(acilan);
    if (!(await K.unzip(zipYolu, acilan))) return false;

    // panel/ doğrudan ya da tek alt klasörün içinde olabilir
    var kaynak = K.path.join(acilan, "panel");
    if (!K.fs.existsSync(K.path.join(kaynak, "index.html"))) {
      var altlar = K.fs.readdirSync(acilan);
      for (var i = 0; i < altlar.length; i++) {
        var aday = K.path.join(acilan, altlar[i], "panel");
        if (K.fs.existsSync(K.path.join(aday, "index.html"))) { kaynak = aday; break; }
      }
    }
    if (!K.fs.existsSync(K.path.join(kaynak, "index.html")) ||
        !K.fs.existsSync(K.path.join(kaynak, "CSXS", "manifest.xml"))) {
      K.log("[güncelleme] ZIP içinde panel/ bulunamadı — elle kuruluma düşülüyor");
      return false;
    }

    var cepHedef = K.MAC
      ? K.path.join(K.os.homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions", "com.sametcreates.kesit")
      : K.path.join(process.env.APPDATA || "", "Adobe", "CEP", "extensions", "com.sametcreates.kesit");
    // klasör yoksa kurulum başka yolla (ZXP Installer'ın kendi dizini) yapılmış
    // olabilir — yanlış yere kurmaktansa elle akışa düş
    if (!K.fs.existsSync(cepHedef)) return false;

    var hata = 0;
    (function kopyala(src, dst) {
      try { K.fs.mkdirSync(dst, { recursive: true }); } catch (eM) {}
      K.fs.readdirSync(src).forEach(function (ad) {
        var s2 = K.path.join(src, ad), d2 = K.path.join(dst, ad);
        try {
          if (K.fs.statSync(s2).isDirectory()) kopyala(s2, d2);
          else K.fs.copyFileSync(s2, d2);
        } catch (eK) { hata++; K.log("[güncelleme] kopyalanamadı: " + ad + " — " + (eK && eK.message)); }
      });
    })(kaynak, cepHedef);

    // doğrulama: hedefteki manifest yeni sürümü taşımalı
    try {
      var mf = K.fs.readFileSync(K.path.join(cepHedef, "CSXS", "manifest.xml"), "utf8");
      if (mf.indexOf(surum) === -1) return false;
    } catch (eV) { return false; }
    return hata === 0;
  }

  function dosyaOzeti(yol) {
    return new Promise(function (resolve) {
      try {
        var h = require("crypto").createHash("sha256");
        var s = K.fs.createReadStream(yol);
        s.on("data", function (c) { h.update(c); });
        s.on("end", function () { resolve(h.digest("hex")); });
        s.on("error", function () { resolve(""); });
      } catch (e) { resolve(""); }
    });
  }

  // Doğrulama özeti olmayan sürüm: panel indirmez / kurmaz; sürüm sayfası elle indirmek için açılır
  function ozetsizGuncelleme() {
    var sayfa = "https://github.com/" + K.REPO + "/releases/latest";
    el("update-not").textContent = "Bu sürümün dosyası doğrulama özeti (SHA-256) taşımıyor; güvenlik için otomatik kurulum yapılmadı. " +
      "Sürüm sayfasından elle indir: github.com/" + K.REPO + "/releases/latest";
    toast("Otomatik kurulum yapılmadı: dosya doğrulanamıyor — github.com/" + K.REPO + "/releases sayfasından elle indir", "warn");
    K.log("[güncelleme] v" + guncelleme.surum + " dosyasında SHA-256 özeti yok — otomatik kurulum reddedildi");
    try { K.cs.openURLInDefaultBrowser(sayfa); } catch (eAc) {}
  }

  async function guncellemeyiIndir() {
    if (!guncelleme) return;
    var b = el("update-indir");
    if (!guncelleme.sha256) { ozetsizGuncelleme(); return; }
    b.disabled = true;
    var eski = uiOzgun(b);   // özgün Türkçe: iş sürerken dil değişse de doğru dile döner
    b.textContent = "İniyor…";
    try {
      var indirilenler = K.path.join(K.os.homedir(), "Downloads");
      if (!K.fs.existsSync(indirilenler)) indirilenler = K.os.homedir();
      var hedef = K.path.join(indirilenler, guncelleme.ad);
      var d = await K.download(guncelleme.url, hedef, function (f) {
        b.textContent = "%" + Math.round(f * 100);
      }, 0, undefined, { key: "zxp:" + guncelleme.surum });
      if (!d.ok) throw new Error(d.error || "indirilemedi");
      // Özet zorunlu (ozetsizGuncelleme yukarıda durdurur): doğrulanmamış dosya açılmaz / kurulmaz
      b.textContent = "Doğrulanıyor…";
      var ozet = await dosyaOzeti(hedef);
      if (!guncelleme.sha256 || ozet !== guncelleme.sha256) {
        try { K.fs.unlinkSync(hedef); } catch (eSil) {}
        K.log("[güncelleme] SHA-256 uyuşmadı: " + ozet + " != " + guncelleme.sha256);
        throw new Error("indirilen dosya doğrulanamadı (bozuk ya da değiştirilmiş)");
      }

      // Önce tek tık kurulumu dene — başarırsa kullanıcıya yalnız yeniden başlatma kalır
      if (guncelleme.zip) {
        b.textContent = "Kuruluyor…";
        var kuruldu = false;
        try { kuruldu = await otomatikKur(hedef, guncelleme.surum); }
        catch (eOto) { K.log("[güncelleme] oto kurulum hatası: " + (eOto && eOto.message)); }
        if (kuruldu) {
          el("update-baslik").textContent = "v" + guncelleme.surum + " kuruldu ✓";
          el("update-not").textContent = "Premiere'i kapatıp yeniden aç — yeni sürüm hazır.";
          b.textContent = "Kuruldu ✓";
          toast("v" + guncelleme.surum + " kuruldu — Premiere'i yeniden başlatman yeter.", "good");
          return;
        }
      }

      await dosyayiGoster(hedef);
      // ZIP'in İÇİNDEN çalıştırılan .bat panel dosyalarını bulamaz — önce ayıklatmak şart
      el("update-not").textContent = guncelleme.zip
        ? "İndirildi. ZIP'i aç (sağ tık > Tümünü ayıkla), kur dosyasına çift tıkla, Premiere'i yeniden başlat."
        : "İndirildi. Dosyaya çift tıkla, sonra Premiere'i yeniden başlat.";
      b.textContent = "İndirildi ✓";
      toast("v" + guncelleme.surum + " indirildi: " + hedef, "good");
    } catch (e) {
      b.textContent = eski;
      b.disabled = false;
      toast("İndirilemedi: " + e.message + " — github.com/" + K.REPO + "/releases", "bad");
      K.cs.openURLInDefaultBrowser("https://github.com/" + K.REPO + "/releases/latest");
    }
  }

  /*
   * Her adımı izole çalıştır: tek bir modül yüklenemezse (ör. eski CEF'te ayrıştırılamayan
   * bir dosya) panelin tamamı boş açılmasın. Hata sessiz kalmasın diye günlüğe düşer.
   */
  function guvenli(ad, fn) {
    try { fn(); } catch (e) {
      K.log("init " + ad + " hata: " + (e && e.message ? e.message : e));
      toast(ad + " bölümü yüklenemedi — Ayarlar > Destek'ten günlüğü gönder.", "bad");
    }
  }

  function init() {
    // Global hata yakalayıcı: aksi halde bir arıza tamamen sessiz kalıyor
    window.addEventListener("error", function (ev) {
      try { K.log("js hata: " + (ev.message || "") + " @ " + (ev.filename || "") + ":" + (ev.lineno || 0)); } catch (e) {}
    });

    // Arayüz dili EN ÖNCE: bağlam yoklamasından ve her pencereden önce. Dil settings.json'da
    // (uiLang); eski kurulumlar Türkçe kalır, taze kurulumda rehberin 0. adımı sorar
    guvenli("Dil", arayuzDiliniBaslat);
    // After Effects (deneysel): Premiere'e özgü araçlar gizlenir, AE betiği yüklenir. Premiere'de hiçbir şey yapmaz
    guvenli("After Effects", function () { if (window.SufloAePanel) SufloAePanel.init(); });

    // Sürüm etiketleri tek kaynaktan (bridge.js VERSION) beslenir: elle yazılan
    // "v1.7" her yayında geride kalıyor, kullanıcı hangi sürümde olduğunu bilemiyordu
    ["brand-ver", "hakkinda-ver", "set-ver"].forEach(function (id) {
      var e = el(id);
      if (e) e.textContent = "v" + K.VERSION;
    });
    // Aktif "Güncel misin?" denetimi: Ayarlar butonu + tıklanabilir sürüm rozeti
    if (el("set-guncelleme-denetle")) el("set-guncelleme-denetle").addEventListener("click", function () { checkUpdate(true); });
    if (el("brand-ver")) {
      el("brand-ver").style.cursor = "pointer";
      el("brand-ver").title = "Güncellemeleri denetle";
      el("brand-ver").addEventListener("click", function () {
        var gear = document.querySelector('.tab[data-tab="settings"]');
        if (gear) gear.click();
        checkUpdate(true);
      });
    }

    // Premiere 26.3'te arka plandaki periyodik evalScript yoklamasi, ozellikle
    // proje/workspace acilirken ana uygulamayi kilitleyebiliyor. Panelin acilmasi
    // icin host baglami zorunlu degil. Premiere onceki calisma alaninda Suflo'yu
    // aktif birakmissa `focus` olayi da proje acilisinda gelir; bu nedenle yalniz
    // kullanicinin panel icindeki ilk gercek etkilesiminde yoklamayi baslat.
    // Yalniz pointerdown'a guvenmiyoruz: Premiere 26.3.2 + macOS'ta bu olay
    // bazen CEP paneline dusmuyor ve arayuz sonsuza kadar "baglaniyor" kaliyor.
    guvenli("ffmpeg", checkFfmpeg);
    document.addEventListener("pointerdown", contextEtkilesim, true);
    document.addEventListener("click", contextEtkilesim, true);
    document.addEventListener("keydown", contextEtkilesim, true);

    // Pro lisans durumu EN ÖNCE: modüller isPro()'yu init sırasında okuyabilsin
    guvenli("Pro", function () {
      Pro.init();
      Pro.onUpgrade(function (feature, intent, consent) {
        if (intent === "buy") {
          odemeSayfasiniAc(proCheckoutUrl(feature, consent));
          return;
        }
        if (intent === "demo") {
          K.cs.openURLInDefaultBrowser(SufloPricing.proPageUrl(arayuzDili()));
          return;
        }
        goster("settings");
        var k = el("pro-key"); if (k) k.focus();
      });
      Pro.on(reflectPro);
    });

    guvenli("sekmeler", initTabs);
    // Araç ara (Ctrl+K): yalnız DOM ve kısayol; Premiere'e / ağa gitmez
    guvenli("Araç ara", aracAramaBaslat);
    guvenli("ayarlar", initSettings);
    guvenli("Altyazı", function () { KCaptions.init(); });
    guvenli("Kesim", function () { KCut.init(); });
    guvenli("Konuşmadan kes", function () { if (window.KTextCut) KTextCut.init(); });
    guvenli("Bölümler", function () { if (window.KChapters) KChapters.init(); });
    guvenli("Geçişler", function () { if (window.KGecis) KGecis.init(); });
    guvenli("Hız rampası", function () { if (window.KHizRampasi) KHizRampasi.init(); });
    guvenli("Eğri", function () { if (window.KEgri) KEgri.init(); });
    // Panel açılışında Premiere'e / ağa gitmez: proje klasörü sekme açılınca, yt-dlp yalnız düğmelerde
    guvenli("YouTube indirici", function () { if (window.KYoutube) KYoutube.init(); });
    guvenli("Sahne algılama", function () { if (window.KSahne) KSahne.init(); });
    guvenli("Viral anlar", function () { if (window.KViral) KViral.init(); });
    guvenli("B-roll", function () { if (window.KBroll) KBroll.init(); });
    guvenli("Kanca başlığı", function () { if (window.KKanca) KKanca.init(); });
    guvenli("Shorts Paketi", function () { if (window.KShortsPaket) KShortsPaket.init(); });
    guvenli("Podcast Modu", function () { if (window.KMulticam) KMulticam.init(); });
    guvenli("Marka Kiti", function () { if (window.KMarkaKiti) KMarkaKiti.init(); });
    guvenli("Sesi iyileştir", function () { if (window.KSes) KSes.init(); });
    guvenli("Ritim", function () { KBeat.init(); });
    guvenli("Yazı", function () { if (window.KLib) KLib.init(); });
    guvenli("Motion Presetleri", function () { if (window.KPresets) KPresets.init(); });
    guvenli("Otomatik Zoom", function () { if (window.KZoom) KZoom.init(); });
    guvenli("SFX", function () { if (window.KSfx) KSfx.init(); });
    guvenli("Motion BG", function () { if (window.KMotionBG) KMotionBG.init(); });
    guvenli("Emoji Assets", function () { if (window.KEmojiAssets) KEmojiAssets.init(); });
    guvenli("VFX", function () { if (window.KVfx) KVfx.init(); });
    guvenli("Kütüphane kontrolü", function () { if (window.KLibraryHealth) KLibraryHealth.init(); });
    guvenli("Pro içerik", function () { if (window.ProSync) ProSync.init(); });
    // İlk açılış rehberi: yalnız Node gerçeklerini okur, kullanıcı tıklamadan
    // Premiere'e (evalScript) hiçbir şey göndermez
    guvenli("Onboarding", function () { if (window.KOnboarding) KOnboarding.init(); });
    guvenli("Davet", function () { if (window.KDavet) KDavet.init(); });
    // Yapay zekâ köprüsü (MCP, 3.4): açılışta sunucu açılmaz, ağa/Premiere'e gidilmez
    guvenli("Yapay zekâ köprüsü", function () { if (window.KOtomasyon) KOtomasyon.init(); });
    // Suflo Asistan (3.7): açılışta yapay zekâya / Premiere'e gidilmez; yalnız kart kurulur (AE'de gizli)
    guvenli("Suflo Asistan", function () { if (window.KAsistan) KAsistan.init(); });
    guvenli("Pro-UI", reflectPro);

    if (el("update-indir")) el("update-indir").addEventListener("click", guncellemeyiIndir);
    if (el("update-kapat")) {
      el("update-kapat").addEventListener("click", function () {
        el("update-bar").hidden = true;
        updateGizliBuOturum = true;   // yalniz bu oturum; panel yeniden acilinca tekrar hatirlatir
      });
    }

    setTimeout(checkUpdate, 4000);
    // Panel günlerce açık kalabiliyor; tek açılış kontrolü yeni sürümü hiç göstermezdi
    setInterval(checkUpdate, 6 * 3600 * 1000);
    // eski geçici ses dosyalarını süpür (disk sessizce dolmasın)
    setTimeout(function () { try { K.sweepTemp(); } catch (e) {} }, 6000);
    // Rehberin tam kartı açıksa "yenilikler" penceresi üstüne binmesin (taze kurulum
    // zaten yeniliklerGoruldu alır; takılı kullanıcıya rehber yeter)
    setTimeout(function () {
      try {
        var rehber = window.KOnboarding && KOnboarding.karar ? KOnboarding.karar() : "yok";
        // After Effects'te yeniliklerin maddeleri (Eğri, Kesim, Hız Rampası) gizli sekmelere gider: gösterilmez
        var aeMod = window.SufloAePanel && SufloAePanel.aktif();
        if (rehber !== "tam" && !aeMod) yenilikleriGoster();
      } catch (eY) {}
    }, 900);
  }

  /*
   * "Suflo 3.5'te yeni": surum basina bir kez. Yeni ozellikler sekmelerin
   * derinliginde (senkron dogrulama Gelismis ayarlar katinda, metin temizligi Ayarlar'da);
   * gosterilmezse kullanici guncellemenin ne getirdigini hic gormeden gecer.
   * Eski surumden yukselten kullanicida yeniliklerGoruldu eski surum oldugundan pencere bir kez acilir.
   * eylem: "aracAra" sekme yerine Arac ara paletini acar (KApp.aracAra).
   */
  var YENILIKLER = {
    surum: "3.7",
    alt: "Yazarak kurgu, yeni yapay zekâ modelleri, ücretsiz VFX",
    maddeler: [
      { ikon: "✦", baslik: "Suflo Asistan", metin: "Ne yapmak istediğini yaz, Suflo kendi araçlarıyla yapsın: altyazı, sessizlik kesimi, marker. 3 ücretsiz deneme (Pro).", sekme: "mcp", hedef: "asistan-gizlilik" },
      { ikon: "◎", baslik: "Yeni yapay zekâ modelleri", metin: "Groq, Gemini, OpenRouter ya da bilgisayarında internetsiz çalışan Ollama; model eskirse Suflo kendisi yenisine geçer.", sekme: "settings", hedef: "grp-ai" },
      { ikon: "✹", baslik: "Ücretsiz VFX", metin: "Patlama, duman, kıvılcım ve ateş efektleri tek tıkla timeline'da. Herkese ücretsiz.", sekme: "vfx", hedef: "vfx-grid" },
      { ikon: "✧", baslik: "Yeni efektler", metin: "19 yeni altyazı efekti ve 12 animasyon: Altyazı Efektleri › Yeni'den birini seç, altyazın o efektle yazılsın (Pro).", sekme: "captions", hedef: "cap-yeni-efekt-bant" },
      { ikon: "∿", baslik: "Sesle senkron doğrulama", metin: "Kelimeler ve kartlar ses dalgasına oturur; raporla kontrol et, tek tıkla geri al.", sekme: "captions", acilir: "cap-gelismis", hedef: "cap-senkron-sar" }
    ]
  };

  function yenilikleriGoster() {
    var s = K.settings();
    if (s.yeniliklerGoruldu === YENILIKLER.surum) return;
    var arka = document.createElement("div");
    arka.className = "yenilik-arka";
    arka.setAttribute("role", "dialog");
    arka.setAttribute("aria-label", "Suflo " + YENILIKLER.surum + " yenilikleri");
    var kutu = document.createElement("div");
    kutu.className = "yenilik-kutu";
    var bas = document.createElement("div");
    bas.className = "yenilik-bas";
    bas.innerHTML = "<span>YENİ</span><b>Suflo " + YENILIKLER.surum + "</b><i>" + YENILIKLER.alt + "</i>";
    kutu.appendChild(bas);
    function kapat() {
      try { s.yeniliklerGoruldu = YENILIKLER.surum; K.saveSettings(); } catch (e) {}
      if (arka.parentNode) arka.parentNode.removeChild(arka);
    }
    YENILIKLER.maddeler.forEach(function (m) {
      var satir = document.createElement("button");
      satir.type = "button";
      satir.className = "yenilik-satir";
      var ik = document.createElement("span"); ik.className = "yenilik-ikon"; ik.textContent = m.ikon;
      var yazi = document.createElement("span"); yazi.className = "yenilik-yazi";
      var b = document.createElement("b"); b.textContent = m.baslik;
      var t = document.createElement("i"); t.textContent = m.metin;
      yazi.appendChild(b); yazi.appendChild(t);
      var git = document.createElement("span"); git.className = "yenilik-git"; git.textContent = "Göster →";
      satir.appendChild(ik); satir.appendChild(yazi); satir.appendChild(git);
      satir.addEventListener("click", function () {
        kapat();
        if (m.eylem === "aracAra") { aramaAc(); return; }
        goster(m.sekme);
        if (m.acilir && el(m.acilir)) { el(m.acilir).open = true; }
        var odak = el(m.hedef || m.acilir);
        if (odak && odak.scrollIntoView) { try { odak.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (eS) { odak.scrollIntoView(); } }
      });
      kutu.appendChild(satir);
    });
    var tamam = document.createElement("button");
    tamam.type = "button";
    tamam.className = "btn primary yenilik-tamam";
    tamam.textContent = "Başlayalım";
    tamam.addEventListener("click", kapat);
    kutu.appendChild(tamam);
    arka.appendChild(kutu);
    arka.addEventListener("click", function (e) { if (e.target === arka) kapat(); });
    document.addEventListener("keydown", function esc(e) {
      if (e.key === "Escape") { document.removeEventListener("keydown", esc); kapat(); }
    });
    document.body.appendChild(arka);
  }

  document.addEventListener("DOMContentLoaded", init);

  return {
    toast: toast,
    goster: goster,
    onContext: onContext,
    onPoll: onPoll,
    onTab: onTab,
    ctx: function () { return ctx; },
    refreshContext: contextPollingBaslat,
    pollNow: pollNow,
    yenilikSurumu: function () { return YENILIKLER.surum; },
    davetAni: davetAni,
    proCheckoutUrl: proCheckoutUrl,
    installLocalWhisper: installLocalWhisper,
    kurulumTikiGecerli: kurulumTikiGecerli,
    checkUpdate: checkUpdate,
    // 3.4 adım 20: Araç ara penceresini açar (ör. yenilikler maddesinden)
    aracAra: aramaAc
  };
})();
