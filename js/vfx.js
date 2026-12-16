/*
 * Suflo — VFX kütüphanesi (ÜCRETSİZ; Make Big Films'in ücretsiz efektleri, sitenin sahibinin izniyle)
 *
 * Patlama, duman, kıvılcım, ateş, namlu ateşi… Siyah zeminli H.264 efektler (tools/vfx-paketle.js üretir)
 * https://assets.suflo.app/vfx/v1/catalog.json kataloğundan listelenir. Karta basınca efekt bir kez
 * <Suflo veri klasörü>/vfx/ altına iner (boyut + SHA-256 doğrulanır, atomik ad değişimi), playhead'de boş bir
 * üst video katmanına yerleşir (host: KS_placeMotionBG, Motion BG ile aynı yol) ve karışım modu Screen'e
 * çekilmeye çalışılır (host: KS_setBlendMode, en iyi çaba). Pro kapısı YOK: herkese ücretsiz (sahibinin kararı).
 *
 * Katalog güvenilmez veridir: doğrulama js/vfx-cekirdek.js'te (SufloVfx). Kullanıcıya görünen her metin
 * textContent ile yazılır; katalogdaki ad / kategori asla HTML olarak yorumlanmaz.
 * Önbellek kendiliğinden budanmaz: inen efekt kullanıcının Premiere projesinde medya olarak durur, silinirse
 * proje "çevrimdışı medya" olur. Disk kullanımı kullanıcının tıklamalarıyla sınırlı (öğe başına en çok 300 MB).
 * Gelişmiş: settings.json'daki vfxKatalogUrl (https, .../catalog.json) varsayılan kataloğun yerine geçer.
 */
window.KVfx = (function () {
  "use strict";

  var C = window.SufloVfx;
  var KAYNAK_SAYFA = "https://www.makebigfilms.com";
  var IPUCU = "Efekt siyah zeminli gelir: görünmüyorsa Effect Controls › Opacity › Blend Mode'u Screen (Ekran) yap.";

  var items = [];
  var durum = "bos";          // bos | yukleniyor | hata | hazir
  var istekNo = 0;
  var kategori = "";
  var sorgu = "";
  var is = null;              // { id, jeton, asama: "indir"|"dogrula"|"ekle", oran, bayt }
  var dogrulanmis = {};       // oturum içinde doğrulanmış önbellek dosyaları: yol → "boyut|mtime"
  var ipucuGosterildi = false;
  var aktifOnizlemeDurdur = null;

  function el(id) { return document.getElementById(id); }
  function toast(m, tur, sure) { if (window.KApp && KApp.toast) KApp.toast(m, tur, sure); }
  function log(m) { try { K.log("[vfx] " + m); } catch (e) {} }
  function hataMetni(e) { return e && e.message ? e.message : String(e || ""); }

  /* ---------------- Adresler ve klasör ---------------- */

  function katalogUrl() {
    var ozel = "";
    try { ozel = String(K.settings().vfxKatalogUrl || "").replace(/^\s+|\s+$/g, ""); } catch (e) {}
    return ozel && C.tabanAdres(ozel) ? ozel : C.VARSAYILAN_KATALOG;
  }
  function taban() { return C.tabanAdres(katalogUrl()) || C.VARSAYILAN_TABAN; }

  function vfxKlasoru() {
    if (!K.nodeOK || !K.fs || !K.path) return "";
    var sp = K.settingsPath ? K.settingsPath() : null;
    var kok = sp ? K.path.dirname(sp) : (K.os ? K.path.join(K.os.homedir(), "Suflo") : "");
    if (!kok) return "";
    var dir = K.path.join(kok, "vfx");
    try { if (!K.fs.existsSync(dir)) K.fs.mkdirSync(dir, { recursive: true }); } catch (e) { return ""; }
    return dir;
  }

  /* ---------------- Katalog ---------------- */

  async function yukle() {
    var no = ++istekNo;
    durum = "yukleniyor";
    ciz();
    var r = null;
    try {
      r = await K.httpGet(katalogUrl(), { "Cache-Control": "no-cache" }, { timeout: 20000, sistemKokleri: true });
    } catch (e) { r = { status: 0, body: hataMetni(e) }; }
    if (no !== istekNo) return;
    if (r && r.status === 404) {
      // katalog henüz yüklenmedi: hata değil, "Yakında"
      items = [];
      durum = "hazir";
    } else if (!r || r.status !== 200) {
      log("katalog alinamadi: HTTP " + (r ? r.status : 0) + " " + String(r && r.body || "").slice(0, 120));
      durum = "hata";
    } else {
      var d = C.katalogDogrula(r.body);
      if (!d.ok) { log("katalog gecersiz: " + d.hata); durum = "hata"; }
      else {
        if (d.atilan) log(d.atilan + " gecersiz oge atildi");
        items = d.items;
        durum = "hazir";
      }
    }
    if (kategori && !items.some(function (it) { return it.kategori === kategori; })) kategori = "";
    ciz();
  }

  /* ---------------- Çizim ---------------- */

  function yap(etiket, sinif, metin) {
    var n = document.createElement(etiket);
    if (sinif) n.className = sinif;
    if (metin !== undefined) n.textContent = metin;
    return n;
  }

  function onizlemeyiDurdur() { if (aktifOnizlemeDurdur) aktifOnizlemeDurdur(); }

  function kart(it) {
    var k = yap("div", "vfx-kart" + (is && is.id === it.id ? " busy" : ""));
    k.setAttribute("role", "group");
    k.setAttribute("aria-label", it.ad);
    var resim = yap("span", "vfx-resim");
    var poster = document.createElement("img");
    poster.alt = "";
    poster.loading = "lazy";
    var posterUrl = C.adres(taban(), it.onizleme);
    if (posterUrl) poster.src = posterUrl;
    resim.appendChild(poster);
    resim.appendChild(yap("span", "vfx-rozet", "ÜCRETSİZ"));
    k.appendChild(resim);

    var videoUrl = it.video ? C.adres(taban(), it.video) : "";
    if (videoUrl) {
      var vid = null;
      // Premiere CEP aynı anda çok sayıda WebM çözücü açınca kilitlenebiliyor (js/library.js): tek seferde bir tane
      var durdur = function () {
        if (vid) {
          try { vid.pause(); vid.removeAttribute("src"); vid.load(); vid.parentNode.removeChild(vid); } catch (e0) {}
          vid = null;
        }
        poster.style.display = "";
        if (aktifOnizlemeDurdur === durdur) aktifOnizlemeDurdur = null;
      };
      var baslat = function () {
        if (aktifOnizlemeDurdur && aktifOnizlemeDurdur !== durdur) aktifOnizlemeDurdur();
        if (!vid) {
          vid = document.createElement("video");
          vid.className = "vfx-video";
          vid.muted = true; vid.loop = true; vid.playsInline = true; vid.preload = "none";
          vid.setAttribute("aria-hidden", "true");
          vid.addEventListener("error", durdur);
          vid.src = videoUrl;
          poster.style.display = "none";
          resim.insertBefore(vid, resim.firstChild);
        }
        aktifOnizlemeDurdur = durdur;
        var oynat = vid.play();
        if (oynat && oynat.catch) oynat.catch(function () {});
      };
      k.addEventListener("mouseenter", baslat);
      k.addEventListener("mouseleave", durdur);
      k.addEventListener("focusin", baslat);
      k.addEventListener("focusout", durdur);
    }

    var govde = yap("span", "vfx-govde");
    govde.appendChild(yap("b", "vfx-ad", it.ad));
    var alt = yap("span", "vfx-alt");
    alt.appendChild(yap("span", "vfx-kat", it.kategori));
    alt.appendChild(document.createTextNode(" · "));
    alt.appendChild(yap("span", "vfx-boyut", C.boyutMetni(it.boyut)));
    govde.appendChild(alt);
    var ekle = yap("button", "btn tiny vfx-ekle", is && is.id === it.id ? "Ekleniyor…" : "Timeline'a ekle");
    ekle.type = "button";
    ekle.disabled = !!is;
    ekle.addEventListener("click", function (e) { e.stopPropagation(); ekleIste(it); });
    govde.appendChild(ekle);
    k.appendChild(govde);
    return k;
  }

  function cipler() {
    var kutu = el("vfx-kategoriler");
    if (!kutu) return;
    kutu.textContent = "";
    var liste = C.kategoriler(items);
    kutu.hidden = liste.length < 2;
    var hepsi = [{ ad: "", adet: items.length }].concat(liste);
    hepsi.forEach(function (c) {
      var b = yap("button", "vfx-cip" + (kategori === c.ad ? " on" : ""), c.ad || "Tümü");
      b.type = "button";
      b.setAttribute("aria-pressed", kategori === c.ad ? "true" : "false");
      b.addEventListener("click", function () { kategori = c.ad; ciz(); });
      kutu.appendChild(b);
    });
  }

  function durumKutusu(baslik, metin, yenidenDugmesi) {
    var kutu = el("vfx-durum");
    if (!kutu) return;
    kutu.hidden = !baslik;
    if (el("vfx-durum-baslik")) el("vfx-durum-baslik").textContent = baslik || "";
    if (el("vfx-durum-metin")) el("vfx-durum-metin").textContent = metin || "";
    if (el("vfx-yeniden")) el("vfx-yeniden").hidden = !yenidenDugmesi;
  }

  function isCubugu() {
    var kutu = el("vfx-is");
    if (!kutu) return;
    kutu.hidden = !is;
    if (!is) return;
    var m = el("vfx-is-metin"), c = el("vfx-is-cubuk"), iptal = el("vfx-iptal");
    var oran = Math.max(0, Math.min(1, is.oran || 0));
    if (m) {
      m.textContent = is.asama === "ekle" ? "Timeline'a ekleniyor…"
        : (is.asama === "dogrula" ? "Doğrulanıyor…" : "İndiriliyor… %" + Math.round(oran * 100));
    }
    if (c) c.style.width = (is.asama === "indir" ? Math.round(oran * 100) : 100) + "%";
    if (iptal) iptal.hidden = is.asama === "ekle";
  }

  function ciz() {
    var grid = el("vfx-grid");
    if (!grid) return;
    onizlemeyiDurdur();
    grid.textContent = "";
    var sayac = el("vfx-sayac");
    if (sayac) { sayac.textContent = String(items.length); sayac.hidden = durum !== "hazir" || !items.length; }
    cipler();
    isCubugu();
    if (durum === "yukleniyor") { durumKutusu("VFX listesi yükleniyor…", "", false); return; }
    if (durum === "hata") {
      durumKutusu("VFX listesi alınamadı; internet bağlantını denetle", "Bağlantı gelince yeniden dene.", true);
      return;
    }
    if (durum === "hazir" && !items.length) {
      durumKutusu("Yakında", "Ücretsiz VFX efektleri çok yakında burada olacak.", true);
      return;
    }
    var liste = C.ara(items, sorgu, kategori);
    if (!liste.length) { durumKutusu("Aramayla eşleşen efekt yok.", "", false); return; }
    durumKutusu("", "", false);
    var frag = document.createDocumentFragment();
    liste.forEach(function (it) { frag.appendChild(kart(it)); });
    grid.appendChild(frag);
  }

  /* ---------------- İndirme + doğrulama ---------------- */

  function sha256Dosya(yol) {
    return new Promise(function (coz, red) {
      var h;
      try { h = require("crypto").createHash("sha256"); } catch (e) { red(e); return; }
      var akis = K.fs.createReadStream(yol);
      akis.on("data", function (d) { h.update(d); });
      akis.on("error", red);
      akis.on("end", function () { coz(h.digest("hex")); });
    });
  }

  function sil(yol) {
    try { if (K.fs.existsSync(yol)) K.fs.unlinkSync(yol); return true; } catch (e) { return false; }
  }
  // İptalde yazma akışı yeni kapanmış olabilir: Windows dosyayı kısa süre kilitli tutar, bir kez daha denenir
  function yarimlariSil(gecici) {
    var hepsi = [gecici, gecici + ".part", gecici + ".part.json"];
    var kalan = hepsi.filter(function (p) { return !sil(p); });
    if (kalan.length) setTimeout(function () { kalan.forEach(sil); }, 1500);
  }

  function imza(yol) {
    try { var st = K.fs.statSync(yol); return st.size + "|" + st.mtimeMs; } catch (e) { return ""; }
  }

  async function dogruMu(yol, it) {
    var st;
    try { st = K.fs.statSync(yol); } catch (e) { return false; }
    if (st.size !== it.boyut) return false;
    if (dogrulanmis[yol] && dogrulanmis[yol] === imza(yol)) return true;
    var h = await sha256Dosya(yol);
    if (h !== it.sha256) return false;
    dogrulanmis[yol] = imza(yol);
    return true;
  }

  function iptalHatasi() { var e = new Error("İndirme iptal edildi."); e.iptal = true; return e; }

  function asama(jeton, a, oran) {
    if (!is || is.jeton !== jeton) return;
    is.asama = a;
    if (oran !== undefined) is.oran = oran;
    isCubugu();
  }

  async function hazirla(it, jeton) {
    var dir = vfxKlasoru();
    var ad = C.hedefAd(it);
    if (!dir || !ad) throw new Error("VFX klasörü hazırlanamadı.");
    var hedef = K.path.join(dir, ad);
    if (K.fs.existsSync(hedef)) {
      asama(jeton, "dogrula");
      if (await dogruMu(hedef, it)) {
        try { var simdi = new Date(); K.fs.utimesSync(hedef, simdi, simdi); dogrulanmis[hedef] = imza(hedef); } catch (eT) {}
        return hedef;
      }
      log("onbellekteki dosya bozuk, yeniden indiriliyor: " + ad);
      sil(hedef);
      delete dogrulanmis[hedef];
    }
    var url = C.adres(taban(), it.dosya);
    if (!url) throw new Error("Efekt adresi geçersiz.");
    var gecici = hedef + ".indir";
    asama(jeton, "indir", 0);
    var r = await K.download(url, gecici, function (oran) { asama(jeton, "indir", oran); }, 0, undefined, { key: "vfx:" + it.id + ":" + it.sha256, expectedMB: it.boyut / 1048576, enAzBayt: Math.min(it.boyut, 1024), iptal: jeton });
    if (jeton.iptalEdildi || (r && r.iptal)) { yarimlariSil(gecici); throw iptalHatasi(); }
    if (!r || !r.ok || !K.fs.existsSync(gecici)) {
      yarimlariSil(gecici);
      throw new Error("Efekt indirilemedi: " + (r && r.error ? r.error : "bilinmeyen hata"));
    }
    asama(jeton, "dogrula");
    var gecerli = false;
    try { gecerli = await dogruMu(gecici, it); } catch (eH) { gecerli = false; }
    delete dogrulanmis[gecici];
    if (!gecerli) {
      yarimlariSil(gecici);
      throw new Error("Efekt dosyası doğrulanamadı (boyut ya da SHA-256 tutmadı); silindi.");
    }
    if (jeton.iptalEdildi) { yarimlariSil(gecici); throw iptalHatasi(); }
    sil(hedef);
    K.fs.renameSync(gecici, hedef);
    dogrulanmis[hedef] = imza(hedef);
    return hedef;
  }

  /* ---------------- Timeline'a ekle ---------------- */

  function ipucu() {
    if (ipucuGosterildi) return;
    ipucuGosterildi = true;
    setTimeout(function () { toast(IPUCU, "warn", 9000); }, 400);
  }

  async function ekleIste(it) {
    if (is) { toast("Önce süren efekt işlemi bitsin.", "warn"); return; }
    var jeton = K.iptalJetonu ? K.iptalJetonu() : { iptalEdildi: false, iptal: function () { this.iptalEdildi = true; }, dinle: function () { return function () {}; } };
    is = { id: it.id, jeton: jeton, asama: "dogrula", oran: 0 };
    ciz();
    try {
      var yol = await hazirla(it, jeton);
      if (jeton.iptalEdildi) throw iptalHatasi();
      asama(jeton, "ekle");
      var r = await K.call("KS_placeMotionBG", { path: yol, name: it.ad, dur: it.sure, bin: "Suflo VFX" }, 60000);
      if (!r || !r.ok) throw new Error((r && r.error) || "Efekt eklenemedi");
      var b = null;
      if (it.karisim === "screen") {
        try { b = await K.call("KS_setBlendMode", { track: r.track, start: r.start, path: yol, mode: "screen" }, 20000); }
        catch (eB) { b = null; }
      }
      var ekran = !!(b && b.ok && b.set);
      toast(it.ad + " → " + (r.trackName || "V?") + ", playhead" + (ekran ? " · Screen" : ""), "good");
      var s = K.settings();
      var ilk = !s.vfxIlkEkleme;
      if (ilk) { s.vfxIlkEkleme = true; try { K.saveSettings(); } catch (eS) {} }
      if ((it.karisim === "screen" && !ekran) || ilk) ipucu();
    } catch (e) {
      if (e && e.iptal) toast("İndirme iptal edildi.", "warn");
      else toast("✕ " + hataMetni(e), "bad");
    } finally {
      if (is && is.jeton === jeton) is = null;
      ciz();
    }
  }

  function iptalEt() {
    if (!is || is.asama === "ekle") return;
    try { is.jeton.iptal(); } catch (e) {}
  }

  /* ---------------- Başlat ---------------- */

  function kaynagiAc() {
    try { if (K.cs && typeof K.cs.openURLInDefaultBrowser === "function") { K.cs.openURLInDefaultBrowser(KAYNAK_SAYFA); return; } } catch (e) {}
    toast("Tarayıcı açılamadı: makebigfilms.com", "warn");
  }

  function init() {
    if (!el("tab-vfx") || !C) return;
    var a = el("vfx-ara");
    if (a) a.addEventListener("input", function () { sorgu = a.value; ciz(); });
    if (el("vfx-yenile")) el("vfx-yenile").addEventListener("click", yukle);
    if (el("vfx-yeniden")) el("vfx-yeniden").addEventListener("click", yukle);
    if (el("vfx-iptal")) el("vfx-iptal").addEventListener("click", iptalEt);
    if (el("vfx-kaynak")) el("vfx-kaynak").addEventListener("click", kaynagiAc);
    // Katalog yalnız bölüm ilk açıldığında istenir (açılışta ağ yok)
    if (window.KApp && KApp.onTab) KApp.onTab("vfx", function () { if (durum === "bos" || durum === "hata") yukle(); });
    ciz();
  }

  return {
    init: init,
    yukle: yukle,
    ekle: ekleIste,
    iptal: iptalEt,
    durum: function () { return durum; },
    sayisi: function () { return items.length; },
    _test: { katalogUrl: katalogUrl, taban: taban, IPUCU: IPUCU, mesgul: function () { return !!is; } }
  };
})();
