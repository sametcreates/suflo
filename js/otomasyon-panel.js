/*
 * Suflo — Yapay zekâ köprüsü (MCP) Ayarlar kartı ve eylem yürütücüleri (3.4)
 *
 * İnce yapıştırıcı: kurallar js/otomasyon.js (eylem listesi, doğrulama, temizlik) ve
 * js/otomasyon-sunucu.js'te (127.0.0.1 sunucusu). Burada yalnız:
 *  - Yapay Zekâ sekmesindeki kart (3.4.2'ye kadar Ayarlar'daydı): Aç/Kapat (yalnız Pro, deneme hakkı yok: kurucu kademesi "köprüyü açmak Pro
 *    gerektirir"; Pro ile açılan köprü lisans gidince hemen kapanır), Düzenlemeye izin ver (kapatılınca
 *    bekleyen onay kartı da kapanır), Yıkıcı eylemlerde onay iste, Yeni jeton, etkinlik listesi,
 *    Claude kopyala düğmeleri, Node denetimi
 *  - her eylem panel düğmelerinin çağırdığı AYNI işlevi çağırır (aynı doğrulama, kapı,
 *    deneme hakkı, kopya sekans); Pro eylemde ücretsiz kullanıcının hakkı varsa deneme
 *    kurulur (Pro.denemeBaslat), hak yalnız başarıda düşer (modülün kendi denemeHarca'sı)
 *  - yıkıcı eylemlerde panel içi onay kartı (Onayla / Reddet, 60 sn)
 *
 * Panel açılışında sunucu AÇILMAZ, Premiere'e / ağa gidilmez; açık durum kaydedilmez,
 * panel yeniden yüklenince kapanır. Kalmış bağlantı dosyası (çökme) açılışta silinir; aynı Kesit
 * klasörünü paylaşan başka bir Premiere sürümünün açık köprüsünün dosyası (süreci yaşıyor) silinmez.
 */
window.KOtomasyon = (function () {
  "use strict";

  var O = window.SufloOtomasyon;
  var S = window.SufloOtomasyonSunucu;
  var sunucu = null;
  var etkinlik = [];
  var isler = O ? O.isTablosu() : null;
  var izin = { duzenleme: false, onay: true };   // bellekte: her açılışta güvenli varsayılan
  var bekleyenOnay = null;                         // { coz, kaynak: "kopru" | "asistan" }
  var mesgul = false;
  var temaslar = {};                               // istemci nabızları: { desktop|code|diger: { son, veda } }
  var istemciSaati = null;

  function el(id) { return document.getElementById(id); }
  function toast(m, t, sure, eylem) { try { if (window.KApp && KApp.toast) KApp.toast(m, t, sure, eylem); } catch (e) {} }
  function durum(msg, cls) {
    var e = el("mcp-durum");
    if (!e) return;
    e.className = "inline-status" + (cls ? " " + cls : "");
    e.textContent = msg || "";
  }

  function baglantiDosyasi() {
    try { var p = K.settingsPath(); return p ? K.path.join(K.path.dirname(p), "otomasyon.json") : ""; } catch (e) { return ""; }
  }
  function shimYolu() {
    var ext = "";
    try { ext = K.extensionPath(); } catch (e) {}
    return ext ? K.path.join(ext, "mcp", "suflo-mcp.js") : "<Suflo>/mcp/suflo-mcp.js";
  }

  /* ---------------- Yürütücüler: düğmelerin aynı işlevleri ---------------- */

  // Modül işlevinin açık sonucu ({ ok, hata, mesaj, … }); sonuç nesnesi yoksa (beklenmeyen erken dönüş)
  // başarı SAYILMAZ, durum satırının metni yalnız açıklama olarak eklenir
  function sonucla(r, durumId) {
    if (r && typeof r === "object" && typeof r.ok === "boolean") return r;
    var e = el(durumId);
    var metin = e ? (e.textContent || "") : "";
    return { ok: false, hata: "uygulanamadi", mesaj: metin || "Not applied." };
  }

  function markerGrubu(markerlar) {
    var gruplar = {}, sira = [];
    markerlar.forEach(function (m) {
      var ad = m.ad ? String(m.ad) : "Suflo";
      if (!Object.prototype.hasOwnProperty.call(gruplar, ad)) { gruplar[ad] = []; sira.push(ad); }
      gruplar[ad].push(m.saniye);
    });
    return sira.map(function (ad) { return { name: ad, times: gruplar[ad] }; });
  }

  var YURUT = {
    suflo_baglam: function () { return K.call("KS_getContext", undefined, 20000); },
    suflo_izler: function () { return K.call("KS_getTrackLayout", undefined, 20000); },
    suflo_secim: function () { return K.call("KS_getSelectedClips", undefined, 20000); },
    suflo_altyazi_oku: function (a) {
      var segs = window.KCaptions && window.KCaptions.getSegments ? (window.KCaptions.getSegments() || []) : [];
      var bas = a.baslangic || 0, adet = a.adet || O.ALTYAZI_SINIRI;
      return {
        ok: true, toplam: segs.length, baslangic: bas,
        satirlar: segs.slice(bas, bas + adet).map(function (s) {
          return { baslangic: Number(s.start) || 0, bitis: Number(s.end) || 0, metin: String(s.text || "") };
        })
      };
    },
    // Biten ama başarısız iş ok:false + işin kendi hata kodunu döner (pro_gerekli dahil): shim onu
    // isError yapar, asistan "bitti" sanmaz
    suflo_is_durumu: function (a) {
      var k = isler.oku(a.is);
      if (!k) return { ok: false, hata: "bilinmeyen_is", mesaj: "Unknown or expired job id." };
      if (k.durum === "hata") return { ok: false, hata: k.kod || "is_hatasi", mesaj: "Job " + k.is + " failed: " + (k.hata || "unknown error") };
      return k;
    },
    suflo_doktor: async function () {
      var p = await K.call("KS_apiProbe", undefined, 30000);
      var cap = window.KCaptions || {};
      return {
        ok: true, surum: K.VERSION, premiere: p,
        motor: { hazir: !!(cap.engineReady && cap.engineReady()), yerel: !!(cap.localEngineReady && cap.localEngineReady()) },
        ffmpeg: !!(K.ffmpegKurulu && K.ffmpegKurulu())
      };
    },
    suflo_oynatma_kafasi: function (a) { return K.call("KS_setPlayerPosition", { sec: a.saniye }, 20000); },
    suflo_marker_ekle: async function (a) {
      if (a.bolum) {
        return K.call("KS_addChapterMarkers", { chapters: a.markerlar.map(function (m) { return { time: m.saniye, name: m.ad || "Bölüm" }; }) }, 60000);
      }
      var eklenen = 0, hatalar = [];
      var gruplar = markerGrubu(a.markerlar);
      for (var i = 0; i < gruplar.length; i++) {
        var r = await K.call("KS_addMarkers", gruplar[i], 60000);
        if (r && r.ok) eklenen += Number(r.added) || 0;
        else hatalar.push(r && r.error ? r.error : "?");
      }
      return eklenen > 0 ? { ok: true, eklenen: eklenen } : { ok: false, hata: "marker", mesaj: hatalar[0] || "No marker added." };
    },
    /*
     * İş kimliği yalnız iş GERÇEKTEN başlayınca verilir (go() meşgule geçince "basladi" çağrılır).
     * Başlamadan reddedilen çağrı (çevrimdışı çeviri seçili ve Pro / hak yok -> pro_gerekli, klip
     * seçili değil, model yok) kendi kodu ve mesajıyla hemen döner; "iş başladı" denip sonra kodsuz
     * bir hata kaydına dönmez. Başladıktan sonraki hata işe kodu ve mesajıyla yazılır.
     */
    suflo_altyazi_olustur: function (a) {
      if (!window.KCaptions || !window.KCaptions.mcpOlustur) return { ok: false, hata: "yok", mesaj: "Captions module unavailable." };
      if (window.KCaptions.mesgulMu && window.KCaptions.mesgulMu()) return { ok: false, hata: "premiere_mesgul", mesaj: "Caption generation is already running." };
      return new Promise(function (resolve) {
        var id = "";
        function basladi() {
          if (id) return;
          id = isler.ekle("altyazi");
          resolve({ ok: true, is: id, durum: "suruyor" });
        }
        function bitti(r) {
          if (!id) {
            // başlamadan bitti: çoğunlukla ret; sonuç nesnesi yoksa başarı sayılmaz
            resolve(r && typeof r === "object" && typeof r.ok === "boolean" ? r : { ok: false, hata: "olusturulamadi", mesaj: "Caption generation did not start." });
            return;
          }
          if (r && r.ok) isler.bitir(id, true, O.temizle(r));
          else isler.bitir(id, false, { hata: (r && r.hata) || "olusturulamadi", mesaj: (r && r.mesaj) || "Caption generation failed." });
        }
        var p;
        try { p = Promise.resolve(window.KCaptions.mcpOlustur(a, { basladi: basladi })); }
        catch (e) { p = Promise.reject(e); }
        p.then(bitti, function (e) {
          var m = e && e.message ? e.message : String(e);
          if (!id) resolve({ ok: false, hata: "olusturulamadi", mesaj: m });
          else isler.bitir(id, false, { hata: "olusturulamadi", mesaj: m });
        });
      });
    },
    suflo_altyazi_kanala: function () { return window.KCaptions.mcpKanala(); },
    suflo_altyazi_disari: function (a) { return window.KCaptions.mcpDisari(a.bicim); },
    suflo_sessizlik_analiz: function (a) { return window.KCut.mcpAnaliz(a); },
    // Zoom ve Hız Rampası işlevleri sonucu açıkça döner: modül meşgulken (ffmpeg analizi, rampa
    // sürüyor) hiçbir şey yapmadan dönen çağrı "başarılı" sayılmasın (durum satırı o an eski işi gösterir)
    suflo_zoom: async function () {
      if (!window.KZoom || !window.KZoom.calistir) return { ok: false, hata: "yok", mesaj: "Auto Zoom unavailable." };
      return sonucla(await window.KZoom.calistir(), "zoom-status");
    },
    // 3.4 adım 10: Eğri sekmesinin Uygula düğmesiyle aynı işlev (işaretli çiftler, sekmedeki eğri; Geri al panelde)
    suflo_egri_uygula: async function () {
      if (!window.KEgri || !window.KEgri.uygula) return { ok: false, hata: "yok", mesaj: "Curves unavailable." };
      return sonucla(await window.KEgri.uygula(), "egri-status");
    },
    // 3.7 Suflo Asistan: Altyazı Efektleri görünümleri. Yeni koleksiyonun kategorisi kullanıcıya "Yeni" görünür (kimliği "yeni")
    suflo_gorunumler: function () {
      var AE = window.SufloAltyaziEfekt;
      if (!AE || !AE.GORUNUMLER) return { ok: false, hata: "yok", mesaj: "Caption Effects unavailable." };
      var katAd = {};
      (AE.KATEGORILER || []).forEach(function (k) { katAd[k.id] = k.ad; });
      function kat(g) { return g.koleksiyon === "autocaptions" || g.kategori === "autocaptions" ? "yeni" : String(g.kategori || ""); }
      return {
        ok: true,
        kategoriler: (AE.KATEGORILER || []).map(function (k) { return { id: k.id === "autocaptions" ? "yeni" : k.id, ad: k.id === "autocaptions" ? "Yeni" : k.ad }; }),
        gorunumler: AE.GORUNUMLER.map(function (g) {
          var k = kat(g);
          return { id: g.id, ad: String(g.ad || ""), kategori: k, kategori_adi: k === "yeni" ? "Yeni" : (katAd[k] || k), yalniz_pro: g.koleksiyon === "autocaptions" };
        })
      };
    },
    // Görünüm çipine tıklamakla aynı yol (captions.js gorunumUygula: kontroller, önizleme, tercih)
    suflo_gorunum_sec: function (a) {
      var AE = window.SufloAltyaziEfekt, C = window.KCaptions;
      if (!AE || !C || !C.gorunumUygula) return { ok: false, hata: "yok", mesaj: "Caption Effects unavailable." };
      var g = AE.gorunum(a.id);
      if (!g) return { ok: false, hata: "bilinmeyen_gorunum", mesaj: "Unknown look id. Call suflo_gorunumler for the list." };
      if (!C.gorunumUygula(g.id)) return { ok: false, hata: "uygulanamadi", mesaj: "The look could not be selected." };
      return { ok: true, id: g.id, ad: String(g.ad || ""), yalniz_pro: g.koleksiyon === "autocaptions" };
    },
    suflo_stilli_altyazi_ekle: function () {
      if (!window.KCaptions || !window.KCaptions.mcpStilliEkle) return { ok: false, hata: "yok", mesaj: "Captions module unavailable." };
      return window.KCaptions.mcpStilliEkle();
    },
    // Sol menü girdisine tıklamakla aynı (Yazı sekmesinin kategorisi dahil); After Effects'te gizli sekme açılmaz
    suflo_sekme_ac: function (a) {
      if (O.SEKMELER.indexOf(a.sekme) === -1) return { ok: false, hata: "gecersiz", mesaj: "Unknown tab." };
      var b = null;
      try { b = document.querySelector('.yan-menu .ky-oge[data-tab="' + a.sekme + '"]'); } catch (e) { b = null; }
      var pane = el("tab-" + a.sekme);
      if (!pane || (pane.hasAttribute && pane.hasAttribute("data-ae-gizli"))) return { ok: false, hata: "sekme_yok", mesaj: "This tab is not available here." };
      if (b && typeof b.click === "function") b.click();
      else if (window.KApp && KApp.goster) KApp.goster(a.sekme);
      return { ok: true, sekme: a.sekme };
    },
    suflo_sessizlik_kes: function () { return window.KCut.mcpKes(); },
    suflo_metinden_kes: function () { return window.KTextCut.mcpKes(); },
    suflo_hiz_rampasi: async function () {
      if (!window.KHizRampasi || !window.KHizRampasi.uygula) return { ok: false, hata: "yok", mesaj: "Speed Ramp unavailable." };
      return sonucla(await window.KHizRampasi.uygula(), "hiz-status");
    }
  };

  // Sunucunun çağırdığı tek giriş: eylem listede ve yürütücüsü var
  function yurut(ad, args, baglam) {
    var e = O.eylem(ad);
    if (!e || !Object.prototype.hasOwnProperty.call(YURUT, ad)) return Promise.resolve({ ok: false, hata: "bilinmeyen_eylem", mesaj: "Unknown action." });
    // Ücretsiz kullanıcının deneme hakkı: düğmedeki "Ücretsiz dene" gibi kurulur, modülün kapısı geçer,
    // hak yalnız işlem başarıyla bitince modülün kendi denemeHarca'sıyla düşer
    if (e.pro && baglam && baglam.deneme && typeof Pro !== "undefined" && Pro.denemeBaslat) Pro.denemeBaslat(e.pro);
    try { return Promise.resolve(YURUT[ad](args || {})); }
    catch (er) { return Promise.reject(er); }
  }

  /* ---------------- Onay kartı ---------------- */

  // Onay kartı Yapay Zekâ sekmesinde (#tab-mcp, 3.4.2'ye kadar Ayarlar'daydı): kullanıcı başka sekmedeyken
  // .tabpane gizli olduğundan kart da görünmezdi. Yapay Zekâ sekmesine geçilir ve kart ortalanır.
  function kartiGoster() {
    try { if (window.KApp && KApp.goster) KApp.goster("mcp"); } catch (e) {}
    var kart = el("mcp-onay-kart");
    try { if (kart) kart.scrollIntoView({ block: "center" }); } catch (e2) {}
  }

  var ONAY_KILIDI = 800;   // kart belirdiği anda o noktaya düşen tık "Onayla" sayılmasın

  // kaynak: "asistan" = paneldeki Suflo Asistan (bildirim metni ona göre); yoksa köprü
  function onayIste(ad, args, ozet, sure, kaynak) {
    return new Promise(function (resolve) {
      var kart = el("mcp-onay-kart");
      if (!kart) { resolve(false); return; }
      // Bekleyen kart başka bir eylemle DEĞİŞTİRİLMEZ (sunucu ikinci yıkıcı isteğe zaten 409 döner):
      // kullanıcının A için bastığı Onayla B'yi onaylamasın, A da kullanıcı yerine reddedilmesin
      if (bekleyenOnay) { resolve(false); return; }
      sure = sure || 60000;
      var bitis = Date.now() + sure;
      el("mcp-onay-ozet").textContent = ozet;
      kart.hidden = false;
      var onayla = el("mcp-onayla");
      if (onayla) {
        onayla.disabled = true;
        setTimeout(function () { if (bekleyenOnay && bekleyenOnay.coz === coz) onayla.disabled = false; }, ONAY_KILIDI);
      }
      function sayac() {
        var k = Math.max(0, Math.ceil((bitis - Date.now()) / 1000));
        el("mcp-onay-sure").textContent = k + " sn";
        if (k <= 0) coz(false);
      }
      var saat = setInterval(sayac, 500);
      var bildirim = null;
      function coz(v) {
        if (!bekleyenOnay || bekleyenOnay.coz !== coz) return;
        clearInterval(saat);
        bekleyenOnay = null;
        kart.hidden = true;
        if (onayla) onayla.disabled = false;
        // yanıtlanan onayın bildirimi ekranda kalmasın
        if (bildirim) { try { bildirim.remove(); } catch (e3) {} bildirim = null; }
        resolve(v === true);
      }
      bekleyenOnay = { coz: coz, kaynak: kaynak === "asistan" ? "asistan" : "kopru" };
      sayac();
      kartiGoster();
      // Kullanıcı kartı görmeden başka sekmeye geçerse: bildirim süre boyunca kalır, düğmesi karta götürür
      var bildirimMetni = kaynak === "asistan" ? "Suflo Asistan onay bekliyor: " + ozet : "Yapay zekâ köprüsü onay bekliyor: " + ozet;
      toast(bildirimMetni, "warn", sure, { metin: "Onay kartını göster", fn: kartiGoster });
      try {
        var kutu = el("toasts");
        bildirim = kutu && kutu.lastElementChild ? kutu.lastElementChild : null;
      } catch (e4) { bildirim = null; }
    });
  }

  /* ---------------- Etkinlik listesi ---------------- */

  function iki(n) { return (n < 10 ? "0" : "") + n; }
  function etkinlikCiz() {
    var ul = el("mcp-etkinlik");
    if (!ul) return;
    ul.textContent = "";
    if (!etkinlik.length) {
      var bos = document.createElement("li");
      bos.className = "dim";
      bos.textContent = "Henüz çağrı yok.";
      ul.appendChild(bos);
      return;
    }
    etkinlik.slice().reverse().forEach(function (k) {
      var li = document.createElement("li");
      var d = new Date(k.zaman);
      var zaman = document.createElement("span");
      zaman.className = "dim";
      zaman.textContent = iki(d.getHours()) + ":" + iki(d.getMinutes()) + ":" + iki(d.getSeconds());
      var ad = document.createElement("b");
      ad.textContent = O.trAd(k.ad);
      var s = document.createElement("span");
      s.className = k.sonuc === "ok" ? "mcp-ok" : "mcp-hata";
      s.textContent = k.sonuc === "ok" ? "✓" : "✕ " + k.kod;
      li.appendChild(zaman); li.appendChild(ad); li.appendChild(s);
      // 3.7: Suflo Asistan'ın çağrıları ayrı etiketle (köprü çağrıları etiketsiz)
      if (k.istemci) {
        var ist = document.createElement("span");
        ist.className = "dim mcp-istemci-etiket";
        ist.textContent = k.istemci;
        li.appendChild(ist);
      }
      ul.appendChild(li);
    });
  }
  function kaydet(k) {
    etkinlik = O.etkinlikEkle(etkinlik, k);
    etkinlikCiz();
  }

  /* ---------------- İstemci bağlantısı ---------------- */

  function temasAl(kod, tur) {
    if (!sunucu || !sunucu.acikMi()) return;
    temaslar[kod] = { son: Date.now(), veda: tur === "veda" };
    istemciCiz();
  }
  function saatMetni(ms) {
    var d = new Date(ms);
    return iki(d.getHours()) + ":" + iki(d.getMinutes()) + ":" + iki(d.getSeconds());
  }
  function istemciCiz() {
    var e = el("mcp-istemci");
    if (!e || !O) return;
    var acik = !!(sunucu && sunucu.acikMi());
    var d = O.istemciDurumu(temaslar, acik, Date.now());
    e.hidden = d.durum === "kapali";
    if (d.durum === "bagli") {
      e.className = "inline-status mcp-istemci good";
      e.textContent = d.adlar.length
        ? "● Claude bağlı: " + d.adlar.join(", ") + " · son iletişim " + saatMetni(d.son)
        : "● Bir MCP istemcisi bağlı · son iletişim " + saatMetni(d.son);
    } else if (d.durum === "koptu") {
      e.className = "inline-status mcp-istemci warn";
      e.textContent = "Claude bağlantısı kesildi · son iletişim " + saatMetni(d.son) +
        ". Bu bilgisayarda Claude Desktop'u ya da Claude Code'u yeniden aç.";
    } else if (d.durum === "bekliyor") {
      e.className = "inline-status mcp-istemci warn";
      e.textContent = "Köprü açık, Claude henüz bağlanmadı. Bu bilgisayarda Claude Desktop'u ya da Claude Code'u aç " +
        "(ayarı ekledikten sonra yeniden başlat). claude.ai web sohbetleri ve bulut oturumları bu bilgisayardaki Premiere'e bağlanamaz.";
    } else {
      e.className = "inline-status mcp-istemci";
      e.textContent = "";
    }
  }

  /* ---------------- Aç / kapat ---------------- */

  function arayuz() {
    var acik = !!(sunucu && sunucu.acikMi());
    var b = el("mcp-ac");
    if (b) { b.textContent = acik ? "Köprüyü kapat" : "Köprüyü aç"; b.classList.toggle("primary", !acik); b.disabled = mesgul; }
    if (el("mcp-jeton")) el("mcp-jeton").disabled = !acik;
    if (el("mcp-acik-rozet")) el("mcp-acik-rozet").hidden = !acik;
    // Kapalı köprüde eski bağlantı bilgisi kalmaz; açıkken 15 sn'de bir tazelenir (nabız gelmezse "kesildi")
    if (!acik) temaslar = {};
    if (acik && !istemciSaati) istemciSaati = setInterval(istemciCiz, 15000);
    if (!acik && istemciSaati) { clearInterval(istemciSaati); istemciSaati = null; }
    istemciCiz();
  }

  // Premiere / altyazı motoru meşgul mü (köprü ve Suflo Asistan aynı denetimi kullanır)
  function mesgulMu() {
    return !!((K.hostMesgul && K.hostMesgul()) || (window.KCaptions && window.KCaptions.mesgulMu && window.KCaptions.mesgulMu()));
  }

  // Etkileşimsiz Pro denetimi (köprü ve asistan): { ok, deneme }
  function proIzin(f) {
    if (typeof Pro === "undefined" || !Pro.izinVar) return { ok: true, deneme: false };
    return Pro.izinVar(f);
  }

  function sunucuKur() {
    return S.olustur({
      otomasyon: O,
      dosya: baglantiDosyasi(),
      yurut: yurut,
      mesgulMu: mesgulMu,
      izinler: function () { return { duzenleme: izin.duzenleme, onay: izin.onay }; },
      onayIste: onayIste,
      onayMesgul: function () { return !!bekleyenOnay; },
      proIzin: proIzin,
      kayit: kaydet,
      temas: temasAl,
      gunluk: function (m) { try { K.log(m); } catch (e) {} },
      onKapandi: function (neden) {
        if (bekleyenOnay && bekleyenOnay.kaynak === "kopru") bekleyenOnay.coz(false);
        if (neden === "bosta") { durum("30 dakika çağrı gelmedi: köprü kapandı.", "warn"); toast("Yapay zekâ köprüsü kapandı (30 dakika boşta)", "warn"); }
        if (neden === "pro") { durum("Pro lisansı artık etkin değil: köprü kapandı.", "warn"); toast("Yapay zekâ köprüsü kapandı: Pro lisansı etkin değil", "warn"); }
        arayuz();
      }
    });
  }

  async function nodeDenetle() {
    var e = el("mcp-node");
    if (e) e.textContent = "Node aranıyor…";
    var r = null;
    try { r = await K.run("node", ["--version"], { timeout: 8000 }); } catch (er) { r = null; }
    var surum = r && r.code === 0 ? String(r.stdout || "").trim() : "";
    var ana = Number((/^v(\d+)/.exec(surum) || [])[1] || 0);
    if (e) {
      if (!surum) e.textContent = "Node bulunamadı: Claude Desktop ya da Claude Code köprüyü \"node\" ile başlatır. nodejs.org'dan Node 18 ya da üstünü kur.";
      else if (ana < 18) e.textContent = "Node " + surum + " eski: köprü için Node 18 ya da üstü gerekir.";
      else e.textContent = "Node " + surum + " hazır.";
    }
    return ana >= 18;
  }

  async function ac(ev) {
    if (mesgul || (sunucu && sunucu.acikMi())) return;
    if (!O || !S || !K.nodeOK) { durum("Bu ortamda köprü açılamaz (Node yok).", "bad"); return; }
    // Köprüyü açmak yalnız Pro (kurucu kademesi: "enabling the bridge requires Pro"); deneme hakkı yok,
    // Shorts Paketi / Podcast Modu gibi. Her eylem ayrıca kendi Pro kapısından geçer.
    if (typeof Pro !== "undefined" && !Pro.gate("mcp")) return;
    mesgul = true;
    arayuz();
    durum("Köprü açılıyor…");
    if (!sunucu) sunucu = sunucuKur();
    var sonuc = await sunucu.baslat().then(function (r) { return { ok: true, port: r.port }; },
      function (e) { return { ok: false, hata: e && e.message ? e.message : String(e) }; });
    mesgul = false;
    if (sonuc.ok) {
      durum("Köprü açık: yalnız bu bilgisayardan (127.0.0.1), 30 dakika boşta kalırsa kapanır.", "good");
      nodeDenetle();
      proDegisti();   // açılış beklenirken lisans gittiyse hemen uygulanır
    } else {
      durum("✕ Köprü açılamadı: " + sonuc.hata, "bad");
    }
    arayuz();
  }

  // Pro durumu köprü açıkken de izlenir (Pro.on): lisans gidince (iade, koltuk taşıma /
  // Pro.deactivate) köprü hemen kapanır.
  function proDegisti() {
    if (!sunucu || !sunucu.acikMi() || typeof Pro === "undefined" || typeof Pro.isPro !== "function") return;
    if (!Pro.isPro()) sunucu.durdur("pro");
  }

  function kapat() {
    if (sunucu) sunucu.durdur("kapat");
    if (bekleyenOnay && bekleyenOnay.kaynak === "kopru") bekleyenOnay.coz(false);
    durum("Köprü kapalı.");
    arayuz();
  }

  function panoya(metin, mesaj) {
    var ta = document.createElement("textarea");
    ta.value = metin;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    ta.remove();
    toast(ok ? mesaj : "Kopyalanamadı", ok ? "good" : "bad");
  }

  /*
   * Çökmüş oturumdan kalan bağlantı dosyası: yalnız dosya sistemi, ağ yok. Tüm Suflo panelleri
   * (aynı anda açık iki Premiere sürümü dahil) aynı Kesit klasörünü paylaşır: dosyayı yazan süreç
   * hâlâ yaşıyorsa (başka bir Premiere'deki açık köprü) dosya SİLİNMEZ. Yalnız süreci ölmüş
   * (ESRCH), bu sürecin kendisinin (panel yeniden yüklendi; açık durum kaydedilmez) ya da
   * okunamayan / pid'siz dosya silinir.
   */
  function surecYasiyor(pid) {
    if (typeof pid !== "number" || !(pid > 0) || Math.floor(pid) !== pid) return false;
    if (typeof process === "undefined" || !process || typeof process.kill !== "function") return false;
    if (pid === process.pid) return false;
    try { process.kill(pid, 0); return true; }
    catch (e) { return !(e && e.code === "ESRCH"); }   // EPERM: süreç var (başka kullanıcı)
  }
  function kalanDosyayiSil() {
    try {
      var f = baglantiDosyasi();
      if (!f || !K.fs.existsSync(f)) return;
      var b = null;
      try { b = JSON.parse(K.fs.readFileSync(f, "utf8")); } catch (e1) { b = null; }
      if (b && typeof b === "object" && surecYasiyor(b.pid)) return;
      K.fs.unlinkSync(f);
    } catch (e) {}
  }

  // "Yeni jeton": dosya yazılamazsa sunucu köprüyü kapatır; sonuç kullanıcıya söylenir, istisna
  // tıklama işleyicisinden kaçmaz (eskiden yeşil "AÇIK" rozeti kimsenin bilmediği jetonla kalıyordu)
  function jetonYenile() {
    if (!sunucu || !sunucu.acikMi()) return;
    var r;
    try { r = sunucu.jetonYenile(); }
    catch (e) { r = { ok: false, hata: e && e.code ? e.code : (e && e.message ? e.message : String(e)) }; }
    if (r && r.ok === true) { toast("Yeni jeton oluşturuldu: eski jeton artık geçmez", "good"); return; }
    var neden = String((r && r.hata) || "?").slice(0, 80);
    // sunucu kapanmadıysa (beklenmeyen istisna) güvenli tarafta kal: köprü kapanır
    if (sunucu.acikMi()) { try { sunucu.durdur("dosya"); } catch (e2) {} }
    durum("✕ Jeton yenilenemedi (" + neden + "): köprü kapandı. Yeniden açmayı dene.", "bad");
    toast("Jeton yenilenemedi: köprü kapandı", "bad");
    arayuz();
  }

  function init() {
    if (!el("mcp-ac") || !O || !S) return;
    kalanDosyayiSil();
    el("mcp-ac").addEventListener("click", function (ev) {
      if (sunucu && sunucu.acikMi()) kapat(); else ac(ev);
    });
    var d = el("mcp-duzenleme"), o = el("mcp-onay");
    if (d) {
      d.checked = false;
      d.addEventListener("change", function () {
        izin.duzenleme = !!d.checked;
        // izin kapandı: köprünün bekleyen yıkıcı eylem kartı açık kalmasın (sunucu isteğe 403 izin_yok döner);
        // Suflo Asistan'ın kartı bu izne bağlı değil (kullanıcı isteği panelde kendisi yazdı)
        if (!izin.duzenleme && bekleyenOnay && bekleyenOnay.kaynak === "kopru") bekleyenOnay.coz(false);
      });
    }
    if (o) { o.checked = true; o.addEventListener("change", function () { izin.onay = !!o.checked; }); }
    if (el("mcp-jeton")) el("mcp-jeton").addEventListener("click", jetonYenile);
    if (el("mcp-kopyala-desktop")) el("mcp-kopyala-desktop").addEventListener("click", function () {
      panoya(O.claudeDesktopJson(shimYolu()), "Claude Desktop ayarı kopyalandı");
    });
    if (el("mcp-kopyala-code")) el("mcp-kopyala-code").addEventListener("click", function () {
      panoya(O.claudeCodeKomutu(shimYolu()), "Claude Code komutu kopyalandı");
    });
    if (el("mcp-node-denetle")) el("mcp-node-denetle").addEventListener("click", nodeDenetle);
    if (el("mcp-guvenlik-link")) el("mcp-guvenlik-link").addEventListener("click", function (e) {
      e.preventDefault();
      try { K.cs.openURLInDefaultBrowser("https://suflo.app/mcp-guvenlik"); } catch (er) {}
    });
    if (el("mcp-onayla")) el("mcp-onayla").addEventListener("click", function () { if (bekleyenOnay) bekleyenOnay.coz(true); });
    if (el("mcp-reddet")) el("mcp-reddet").addEventListener("click", function () { if (bekleyenOnay) bekleyenOnay.coz(false); });
    // Panel yeniden yüklenir / Premiere kapanırken köprü kapanır, bağlantı dosyası silinir
    window.addEventListener("beforeunload", function () { if (sunucu) sunucu.durdur("panel"); });
    window.addEventListener("unload", function () { if (sunucu) sunucu.durdur("panel"); });
    // yalnız dinleyici kaydı (ağ / Premiere yok): köprü kapalıyken hiçbir şey yapmaz
    if (typeof Pro !== "undefined" && typeof Pro.on === "function") Pro.on(proDegisti);
    etkinlikCiz();
    arayuz();
  }

  return {
    init: init,
    acikMi: function () { return !!(sunucu && sunucu.acikMi()); },
    /*
     * 3.7 Suflo Asistan (js/asistan-panel.js) için küçük, açık API: köprüyle AYNI yürütücüler, onay kartı, etkinlik
     * listesi, iş tablosu, meşgul ve Pro denetimi. YURUT kopyalanmaz; köprünün izin anahtarları (Düzenlemeye izin ver,
     * Yıkıcı eylemlerde onay iste) buraya girmez: asistan yıkıcı eylemde kartı HER ZAMAN açar.
     */
    yurut: yurut,
    onayIste: function (ad, args, ozet, sure) { return onayIste(ad, args, ozet, sure, "asistan"); },
    onayBekliyorMu: function () { return !!bekleyenOnay; },
    // yalnız kendi açtığı kart için (Durdur): bekleyen kart "Reddet" sayılır
    onayKapat: function () { if (bekleyenOnay && bekleyenOnay.kaynak === "asistan") bekleyenOnay.coz(false); },
    kaydet: kaydet,
    isDurumu: function (id) { return isler ? isler.oku(id) : null; },
    mesgulMu: mesgulMu,
    proIzin: proIzin,
    // testler
    _yurut: yurut,
    _YURUT: YURUT,
    _onayIste: onayIste,
    _izin: izin,
    _ac: ac,
    _sunucu: function () { return sunucu; },
    _kalanDosyayiSil: kalanDosyayiSil,
    _etkinlik: function () { return etkinlik.slice(); },
    _temasAl: temasAl,
    _temaslar: function () { return temaslar; },
    _istemciCiz: istemciCiz
  };
})();
