/*
 * Suflo — Suflo Asistan kartı (3.7): Yapay Zekâ sekmesinin üstünde, yazarak kurgu
 *
 * İnce yapıştırıcı. Döngü js/asistan-cekirdek.js'te (SufloAsistan), eylemler ve yürütücüleri js/otomasyon.js +
 * js/otomasyon-panel.js'te (köprüyle AYNI liste, AYNI yürütücüler). Burada:
 *  - araç hattı köprünün eylemCalistir'iyle aynı sırada, süreç içinde (HTTP yok, köprü kapalı kalır):
 *    doğrula → meşgul → Pro (erken ret) → yıkıcıda HER ZAMAN onay kartı (köprünün "Yıkıcı eylemlerde onay iste" kutusu
 *    asistanı etkilemez) → Pro (köprünün proDurumu / proYokHata'sı; deneme hakkı varsa baglam.deneme) → meşgul → yürüt → temizle →
 *    etkinlik listesi ("Asistan" etiketiyle). Yazma eylemleri köprünün "Düzenlemeye izin ver"ine bağlı DEĞİL:
 *    isteği kullanıcı panelde kendisi yazdı.
 *  - uzun iş: suflo_altyazi_olustur iş kimliği dönünce iş tablosu burada beklenir (en çok 30 dk, Durdur ile bırakılır),
 *    modele işin son durumu döner (ücretsiz LLM kotası yoklama turlarıyla harcanmasın)
 *  - kapı: Pro.gate("asistan", { deneme: true }); deneme hakkı yalnız en az bir yazma / yıkıcı eylem başarıyla
 *    bittiyse düşer (okuma soruları ve başarısız istekler hak harcamaz). İçerideki Pro araçlar kendi kapılarından geçer.
 *  - sohbet yalnız bellekte (panel yeniden yüklenince silinir), diske yazılmaz; API anahtarı hiçbir metne girmez.
 *    Kullanıcı ve model metni yalnız textContent ile, data-i18n-skip altında yazılır (çevrilmez, HTML olmaz).
 */
window.KAsistan = (function () {
  "use strict";

  var A = window.SufloAsistan;
  var O = window.SufloOtomasyon;
  var gecmis = [];              // OpenAI iletileri (yalnız bellek)
  var calisiyor = false;
  var iptal = false;
  var onayBende = false;        // açık onay kartı bu asistanın mı (Durdur yalnız onu kapatır)
  var stilliBende = false;      // stilli katman render'ını bu asistan mı başlattı
  var upsellAcilan = {};        // bu istekte Pro penceresi açılan özellikler (bir kez)
  var AYAR = { onaySuresi: 60000, mesgulBekleme: 30000, mesgulAralik: 200, isAralik: 1000, isSiniri: 30 * 60000, girdiSiniri: 2000 };

  function el(id) { return document.getElementById(id); }
  function KO() { return window.KOtomasyon || null; }
  function toast(m, t, sure, eylem) { try { if (window.KApp && KApp.toast) KApp.toast(m, t, sure, eylem); } catch (e) {} }

  function cfg() {
    try { return window.KCaptions && KCaptions.chatConfig ? KCaptions.chatConfig() : null; } catch (e) { return null; }
  }
  function aeMod() {
    try {
      if (window.SufloAePanel && SufloAePanel.aktif && SufloAePanel.aktif()) return true;
      return !!(document.body && document.body.classList && document.body.classList.contains("host-ae"));
    } catch (e) { return false; }
  }
  function dil() {
    try { return window.SufloI18n && SufloI18n.getLang ? SufloI18n.getLang() : "tr"; } catch (e) { return "tr"; }
  }

  // Hata metinlerinde anahtar ve mutlak yol kalmaz (SufloAI.temizle + köprünün temizliği)
  function temizMetin(m) {
    var t = String(m === undefined || m === null ? "" : m);
    var c = cfg();
    try { if (window.SufloAI && SufloAI.temizle) t = SufloAI.temizle(t, c && c.key); } catch (e) {}
    try { t = String(O.temizle(t) || ""); } catch (e2) {}
    return t.slice(0, 600);
  }

  /* ---------------- araç hattı (köprünün eylemCalistir'iyle aynı sıra) ---------------- */

  function proYokHata(f) { return { hata: "pro_gerekli", mesaj: "This action needs Suflo Pro (no free trial credits left for '" + f + "')." }; }
  function proDurumu(f) {
    var p = { ok: false };
    try { p = KO().proIzin(f) || { ok: false }; } catch (e) { p = { ok: false }; }
    return p;
  }

  // Premiere / altyazı motoru başka bir işteyken yazma eylemi bekler (köprünün mesgulBitsin'i gibi; okuma beklemez)
  function mesgulBekle(e) {
    return new Promise(function (resolve, reject) {
      if (e.sinif === "oku") { resolve(); return; }
      var bas = Date.now();
      (function bak() {
        if (iptal) { reject({ hata: "durduruldu", mesaj: "The user stopped the assistant." }); return; }
        var m = false;
        try { m = !!KO().mesgulMu(); } catch (er) { m = false; }
        if (!m) { resolve(); return; }
        if (Date.now() - bas > AYAR.mesgulBekleme) { reject({ hata: "premiere_mesgul", mesaj: "Premiere is busy with another Suflo task. Try again later." }); return; }
        setTimeout(bak, AYAR.mesgulAralik);
      })();
    });
  }

  function onayAl(e, args) {
    if (e.sinif !== "yikici") return Promise.resolve(true);
    // Panelde aynı anda tek kart: köprünün bekleyen kartı değiştirilmez, kullanıcının oradaki Onayla'sı bunu onaylamasın
    if (KO().onayBekliyorMu()) {
      return Promise.reject({ hata: "onay_bekliyor", mesaj: "Another destructive action is already waiting for the user's confirmation in Suflo. Tell the user to answer it first." });
    }
    onayBende = true;
    var p;
    try { p = Promise.resolve(KO().onayIste(e.ad, args, O.ozet(e.ad, args), AYAR.onaySuresi)); } catch (er) { p = Promise.resolve(false); }
    return p.then(function (v) { onayBende = false; return v === true; }, function () { onayBende = false; return false; });
  }

  function upsell(f) {
    if (upsellAcilan[f]) return;
    upsellAcilan[f] = true;
    // hak kalmadı: normal Pro penceresi (deneme düğmesi yok), bu istekte bir kez
    try { if (typeof Pro !== "undefined" && Pro.gate) Pro.gate(f); } catch (e) {}
  }

  // Uzun iş: iş tablosunu yokla, ilerleme metni, Durdur ile bırak, 30 dk sınırı
  function isBekle(id) {
    return new Promise(function (resolve) {
      var bas = Date.now();
      (function bak() {
        var k = null;
        try { k = KO().isDurumu(id); } catch (e) { k = null; }
        if (!k) { resolve({ ok: false, hata: "bilinmeyen_is", mesaj: "The caption job is no longer known." }); return; }
        if (k.durum === "bitti") { resolve({ ok: true, is: id, durum: "bitti", sonuc: k.sonuc }); return; }
        if (k.durum === "hata") { resolve({ ok: false, hata: k.kod || "is_hatasi", mesaj: "Caption generation failed: " + (k.hata || "unknown error") }); return; }
        if (iptal) {
          // asistan yalnız beklemeyi bırakır: iş Altyazı sekmesinde sürer (kullanıcı bilsin)
          not("Altyazı oluşturma Altyazı sekmesinde sürüyor; durdurmak için oradaki İptal'i kullan.", "warn");
          resolve({ ok: false, hata: "durduruldu", mesaj: "The user stopped the assistant; caption generation keeps running in the Captions tab." });
          return;
        }
        var gecen = Date.now() - bas;
        if (gecen > AYAR.isSiniri) {
          resolve({ ok: false, hata: "zaman_asimi", mesaj: "Caption generation is still running after 30 minutes; the user can follow it in the Captions tab." });
          return;
        }
        var sn = Math.floor(gecen / 1000);
        durum("Altyazı oluşturuluyor… " + Math.floor(sn / 60) + ":" + (sn % 60 < 10 ? "0" : "") + (sn % 60));
        setTimeout(bak, AYAR.isAralik);
      })();
    });
  }

  function aracCalistir(ad, args) {
    var bas = Date.now();
    var d = O.dogrula(ad, args);
    function logla(sonuc, kod) {
      try { KO().kaydet({ zaman: Date.now(), ad: d.ok ? ad : (O.eylem(ad) ? ad : "?"), sonuc: sonuc, kod: kod || "", sure: Date.now() - bas, istemci: "Asistan" }); } catch (e) {}
    }
    if (!d.ok) { logla("hata", d.hata); return Promise.resolve({ ok: false, hata: d.hata, mesaj: temizMetin(d.mesaj) }); }
    var e = d.eylem;
    return mesgulBekle(e).then(function () {
      // köprü gibi: hak kalmamış Pro araçta kullanıcıya boşuna onay sorulmaz (onaydan sonra yeniden denetlenir)
      if (e.pro && !proDurumu(e.pro).ok) { upsell(e.pro); throw proYokHata(e.pro); }
      return onayAl(e, d.args);
    }).then(function (onay) {
      if (iptal) throw { hata: "durduruldu", mesaj: "The user stopped the assistant." };
      if (!onay) throw { hata: "reddedildi", mesaj: "The user did not confirm this destructive action in Suflo (denied or timed out)." };
      var deneme = false;
      if (e.pro) {
        var p = proDurumu(e.pro);
        if (!p.ok) { upsell(e.pro); throw proYokHata(e.pro); }
        deneme = p.deneme === true;
      }
      // onay kartı açıkken başlamış bir iş olabilir: yürütmeden hemen önce yeniden bak
      return mesgulBekle(e).then(function () {
        if (iptal) throw { hata: "durduruldu", mesaj: "The user stopped the assistant." };
        if (e.ad === "suflo_stilli_altyazi_ekle") stilliBende = true;
        return KO().yurut(e.ad, d.args, { deneme: deneme });
      });
    }).then(function (sonuc) {
      stilliBende = false;
      if (e.ad === "suflo_altyazi_olustur" && sonuc && sonuc.ok === true && sonuc.is) return isBekle(sonuc.is);
      return sonuc;
    }).then(function (sonuc) {
      var t = O.temizle(sonuc, e.ad === "suflo_altyazi_oku" ? { diziSiniri: O.ALTYAZI_SINIRI } : null);
      if (t && typeof t === "object" && t.ok === false) {
        var h = t.hata ? String(t.hata).slice(0, 40) : "eylem_hatasi";
        logla("hata", h);
        return { ok: false, hata: h, mesaj: temizMetin(t.mesaj || t.error || "Action failed.") };
      }
      logla("ok");
      return { ok: true, sonuc: t };
    }, function (er) {
      stilliBende = false;
      var h = er && er.hata ? String(er.hata).slice(0, 40) : "eylem_hatasi";
      var m = er && er.mesaj ? er.mesaj : ((er && er.message) || (typeof er === "string" ? er : "Action failed."));
      logla("hata", h);
      return { ok: false, hata: h, mesaj: temizMetin(m) };
    });
  }

  /* ---------------- arayüz ---------------- */

  function durum(m, cls) {
    var x = el("asistan-durum");
    if (!x) return;
    x.className = "inline-status" + (cls ? " " + cls : "");
    x.textContent = m || "";
  }

  function logKaydir() {
    var l = el("asistan-log");
    if (l) { try { l.scrollTop = l.scrollHeight; } catch (e) {} }
  }

  // Kullanıcı / model metni: çevrilmez, HTML değildir
  function balon(kim, metin) {
    var l = el("asistan-log");
    if (!l) return null;
    var d = document.createElement("div");
    d.className = "asistan-balon " + (kim === "kullanici" ? "asistan-kullanici" : "asistan-yanit");
    d.setAttribute("data-i18n-skip", "");
    d.textContent = String(metin || "");
    l.appendChild(d);
    l.hidden = false;
    logKaydir();
    return d;
  }

  // Suflo'nun kendi Türkçe notu (sınır, durdurma, hata): arayüz metni, çevrilir
  function not(metin, cls) {
    var l = el("asistan-log");
    if (!l) return null;
    var d = document.createElement("div");
    d.className = "asistan-not-satir" + (cls ? " " + cls : "");
    d.textContent = String(metin || "");
    l.appendChild(d);
    l.hidden = false;
    logKaydir();
    return d;
  }

  var NEDEN = { reddedildi: "onaylanmadı", pro_gerekli: "Pro gerekli", durduruldu: "durduruldu", onay_bekliyor: "başka onay bekliyor",
    premiere_mesgul: "Premiere meşgul", gecersiz: "geçersiz istek", bilinmeyen_arac: "bilinmeyen araç", iptal: "iptal edildi",
    zaman_asimi: "zaman aşımı", sinir: "sınır" };

  function adimCiz(o) {
    if (!o || o.tur !== "adim") {
      if (o && o.tur === "dusun") durum("Düşünüyor…");
      if (o && o.tur === "basla") durum("Çalışıyor: " + O.trAd(o.ad));
      return;
    }
    var l = el("asistan-log");
    if (!l) return;
    var d = document.createElement("div");
    d.className = "asistan-adim " + (o.sonuc === "tamam" ? "asistan-adim-ok" : "asistan-adim-hata");
    var i = document.createElement("span");
    i.className = "asistan-adim-ikon";
    i.setAttribute("aria-hidden", "true");
    i.textContent = o.sonuc === "tamam" ? "✓" : "✕";
    var a = document.createElement("span");
    a.textContent = O.trAd(o.ad);
    d.appendChild(i);
    d.appendChild(a);
    if (o.sonuc !== "tamam") {
      var n = document.createElement("span");
      n.className = "dim";
      n.textContent = "— " + (NEDEN[o.sonuc === "reddedildi" ? "reddedildi" : o.kod] || "olmadı");
      d.appendChild(n);
    }
    l.appendChild(d);
    l.hidden = false;
    logKaydir();
    durum("");
  }

  function saglayiciCiz() {
    var c = cfg();
    var yok = el("asistan-saglayici-yok"), giris = el("asistan-giris"), gz = el("asistan-gizlilik");
    if (yok) yok.hidden = !!c;
    if (giris) giris.hidden = !c;
    if (!gz) return;
    gz.textContent = "";
    if (!c) return;
    var ad = document.createElement("b");
    ad.setAttribute("data-i18n-skip", "");
    ad.textContent = String(c.ad || "") + (c.model ? " · " + String(c.model) : "");
    if (c.yerel) {
      gz.appendChild(document.createTextNode("Yapay zekâ bu bilgisayarda çalışıyor, hiçbir şey bilgisayarından çıkmaz. Model: "));
      gz.appendChild(ad);
    } else {
      gz.appendChild(document.createTextNode("Yalnız metin (isteğin, altyazı metni, klip ve sekans adları) seçtiğin sağlayıcıya gider; ses ve görüntü bilgisayarından çıkmaz. Sağlayıcı: "));
      gz.appendChild(ad);
    }
  }

  function arayuz() {
    var g = el("asistan-gonder"), s = el("asistan-durdur"), t = el("asistan-temizle"), gi = el("asistan-girdi");
    if (g) g.disabled = calisiyor;
    if (s) { s.hidden = !calisiyor; s.disabled = !calisiyor || iptal; }
    if (t) t.disabled = calisiyor;
    if (gi) gi.setAttribute("aria-busy", calisiyor ? "true" : "false");
    var cips = document.querySelectorAll ? document.querySelectorAll("#asistan-ornekler .asistan-cip") : [];
    Array.prototype.forEach.call(cips || [], function (b) { b.disabled = calisiyor; });
  }

  function ayarlaraGit() {
    try { if (window.KApp && KApp.goster) KApp.goster("settings"); } catch (e) {}
    var g = el("grp-ai");
    if (!g) return;
    for (var p = g; p && p.tagName; p = p.parentNode) if (p.tagName === "DETAILS" && !p.open) p.open = true;
    try { g.scrollIntoView({ block: "start" }); } catch (e2) {}
    var ilk = g.querySelector ? g.querySelector("select, input, button") : null;
    if (ilk && ilk.focus) { try { ilk.focus(); } catch (e3) {} }
  }

  /* ---------------- gönder / durdur ---------------- */

  // Döngü: sohbet seçili sağlayıcıya (KCaptions.chatCall: model yedeği, anahtar başlıkta), araçlar aynı hattan
  function calistir(c, istek) {
    var p;
    try {
      p = A.calistir({
        mesajlar: gecmis, istek: istek, otomasyon: O, dil: dil(),
        chat: function (govde) { return KCaptions.chatCall(c, govde); },
        arac: aracCalistir, adim: adimCiz, iptalMi: function () { return iptal; }
      });
    } catch (e0) { p = Promise.reject(e0); }
    return Promise.resolve(p);
  }

  function gonder(hazir) {
    if (calisiyor || !A || !O || !KO()) return;
    if (aeMod()) return;
    var gi = el("asistan-girdi");
    var istek = String(typeof hazir === "string" ? hazir : (gi ? gi.value : "")).replace(/^\s+|\s+$/g, "");
    if (!istek) { if (gi && gi.focus) gi.focus(); return; }
    if (istek.length > AYAR.girdiSiniri) istek = istek.slice(0, AYAR.girdiSiniri);
    var c = cfg();
    if (!c) { saglayiciCiz(); return; }
    // Pro (3 deneme hakkı); "Ücretsiz dene" aynı isteği yeniden gönderir
    if (typeof Pro !== "undefined" && !Pro.gate("asistan", { deneme: true, yeniden: function () { gonder(istek); } })) return;
    if (gi) gi.value = "";
    calisiyor = true; iptal = false; upsellAcilan = {}; stilliBende = false;
    balon("kullanici", istek);
    arayuz();
    durum("Düşünüyor…");
    return calistir(c, istek).then(function (s) {
      s = s || {};
      if (Array.isArray(s.mesajlar)) gecmis = s.mesajlar;
      if (s.metin) balon("asistan", s.metin);
      if (s.not) not(s.not, "warn");
      if (s.hata) not(temizMetin(s.hata), "bad");
      // deneme hakkı yalnız en az bir yazma / yıkıcı eylem başarıyla bittiyse (okuma ve başarısız istek bedava)
      if (s.yazdi && typeof Pro !== "undefined" && Pro.denemeHarca) Pro.denemeHarca("asistan", toast);
      // kullanıcı asistanın açtığı başka bir sekmedeyse yanıt orada da görünsün
      var mcp = el("tab-mcp");
      if (mcp && mcp.classList && !mcp.classList.contains("active") && (s.metin || s.not || s.hata)) {
        toast("Suflo Asistan yanıt verdi", s.hata ? "bad" : "good", 8000, { metin: "Asistana dön", fn: function () { if (window.KApp && KApp.goster) KApp.goster("mcp"); } });
      }
    }, function (e) {
      not(temizMetin(e && e.message ? e.message : e) || "Asistan durdu.", "bad");
    }).then(function () {
      calisiyor = false; iptal = false; onayBende = false; stilliBende = false;
      durum("");
      arayuz();
      if (gi && gi.focus) { try { gi.focus(); } catch (e2) {} }
    });
  }

  function durdur() {
    if (!calisiyor || iptal) return;
    iptal = true;
    durum("Durduruluyor…", "warn");
    // bu asistanın açtığı onay kartı "Reddet" sayılır; süren stilli katman render'ı panelin İptal'i gibi durur
    if (onayBende) { try { KO().onayKapat(); } catch (e) {} }
    if (stilliBende && window.KCaptions && KCaptions.stilliIptal) { try { KCaptions.stilliIptal(); } catch (e2) {} }
    arayuz();
  }

  function temizle() {
    if (calisiyor) return;
    gecmis = [];
    var l = el("asistan-log");
    if (l) { l.textContent = ""; l.hidden = true; }
    durum("");
  }

  function init() {
    var kart = el("grp-asistan");
    if (!kart || !A || !O) return;
    if (aeMod()) { kart.hidden = true; return; }
    var gi = el("asistan-girdi");
    if (el("asistan-gonder")) el("asistan-gonder").addEventListener("click", function () { gonder(); });
    if (el("asistan-durdur")) el("asistan-durdur").addEventListener("click", durdur);
    if (el("asistan-temizle")) el("asistan-temizle").addEventListener("click", temizle);
    if (el("asistan-ayar")) el("asistan-ayar").addEventListener("click", ayarlaraGit);
    if (gi) gi.addEventListener("keydown", function (e) {
      // Enter gönderir, Shift+Enter yeni satır (IME birleştirmesi sürerken değil)
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); gonder(); }
      else if (e.key === "Escape" && calisiyor) { e.preventDefault(); durdur(); }
    });
    var cips = document.querySelectorAll ? document.querySelectorAll("#asistan-ornekler .asistan-cip") : [];
    Array.prototype.forEach.call(cips || [], function (b) {
      b.addEventListener("click", function () {
        if (!gi || calisiyor) return;
        // çipin görünen metni (arayüz dilinde): gönderilmez, kullanıcı düzenleyip Enter'a basar
        gi.value = String(b.textContent || "").replace(/^\s+|\s+$/g, "");
        try { gi.focus(); } catch (e) {}
      });
    });
    if (window.KApp && KApp.onTab) KApp.onTab("mcp", saglayiciCiz);
    try { document.addEventListener("suflo:ai-model", saglayiciCiz); } catch (e) {}
    if (gi) gi.addEventListener("focus", saglayiciCiz);
    saglayiciCiz();
    arayuz();
  }

  return {
    init: init,
    gonder: gonder,
    durdur: durdur,
    temizle: temizle,
    calisiyorMu: function () { return calisiyor; },
    // testler
    _aracCalistir: aracCalistir,
    _gecmis: function () { return gecmis.slice(); },
    _ayarla: function (o) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) AYAR[k] = o[k]; },
    _saglayiciCiz: saglayiciCiz
  };
})();
