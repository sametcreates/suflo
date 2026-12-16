/*
 * Suflo — VFX kütüphanesi saf çekirdeği (DOM'suz, ağsız; window.SufloVfx · module.exports)
 *
 * Ücretsiz VFX (Make Big Films efektleri, izinle; tools/vfx-paketle.js üretir) kataloğu güvenilmez veridir:
 * sunucu ele geçse ya da dosya bozulsa bile panel yalnız sabit https tabanının altındaki media/ ve previews/
 * dosyalarını açar, yalnız kendi önbellek klasörüne <id>-<sha256 ilk 8>.mp4 adıyla yazar.
 *
 *   katalogDogrula(raw)        raw: nesne ya da JSON metni. { ok, items, atilan, hata } döner, ASLA atmaz.
 *                              version 1, en çok 500 öğe; geçersiz öğe atılır (atilan sayısı), tekrarlı id'nin ilki kalır.
 *   tabanAdres(url)            "https://…/catalog.json" → "https://…/" (https, kimlik bilgisiz, sorgusuz); değilse "".
 *   adres(taban, goreli)       yalnız taban + "media/<ad>.mp4" | "previews/<ad>.webp|webm"; başka her şey "".
 *   kategoriler(items)         [{ ad, adet }] ilk görülme sırasıyla.
 *   ara(items, q, kategori)    Türkçe katlamalı, çok kelimeli arama; kategori "" = hepsi.
 *   boyutMetni(bayt)           "12 MB", "850 KB", "1,2 GB".
 *   hedefAd(item)              önbellek dosya adı: "<id>-<sha256 ilk 8>.mp4".
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SufloVfx = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  var VARSAYILAN_KATALOG = "https://assets.suflo.app/vfx/v1/catalog.json";
  var VARSAYILAN_TABAN = "https://assets.suflo.app/vfx/v1/";
  var EN_COK_OGE = 500;
  var EN_COK_BAYT = 300 * 1024 * 1024;
  var EN_COK_SURE = 600;
  var ID_RE = /^[a-z0-9-]{1,60}$/;
  var DOSYA_RE = /^media\/[a-z0-9-]+\.mp4$/;
  var POSTER_RE = /^previews\/[a-z0-9-]+\.webp$/;
  var VIDEO_RE = /^previews\/[a-z0-9-]+\.webm$/;
  var GORELI_RE = /^(media\/[a-z0-9-]+\.mp4|previews\/[a-z0-9-]+\.(webp|webm))$/;
  var SHA_RE = /^[a-f0-9]{64}$/;
  // denetim karakterleri, çift yönlü metin denetimleri ve satır ayırıcılar: ad / kategori düz tek satır olsun
  var DENETIM_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/;

  function duzMetin(v, enCok) {
    if (typeof v !== "string") return null;
    var s = v.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (!s || s.length > enCok || DENETIM_RE.test(s)) return null;
    return s;
  }

  function tamSayi(v, alt, ust) {
    var n = typeof v === "number" ? v : NaN;
    return isFinite(n) && Math.floor(n) === n && n >= alt && n <= ust ? n : null;
  }

  function ogeDogrula(r) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return null;
    var id = typeof r.id === "string" ? r.id : "";
    if (!ID_RE.test(id)) return null;
    var ad = duzMetin(r.ad, 80);
    if (!ad) return null;
    var kategori = r.kategori === undefined ? "Diğer" : duzMetin(r.kategori, 80);
    if (!kategori) return null;
    var dosya = typeof r.dosya === "string" ? r.dosya : "";
    if (!DOSYA_RE.test(dosya)) return null;
    var onizleme = typeof r.onizleme === "string" ? r.onizleme : "";
    if (!POSTER_RE.test(onizleme)) return null;
    var video = r.video === undefined || r.video === "" ? "" : (typeof r.video === "string" ? r.video : null);
    if (video === null || (video && !VIDEO_RE.test(video))) return null;
    var sha = typeof r.sha256 === "string" ? r.sha256.toLowerCase() : "";
    if (!SHA_RE.test(sha)) return null;
    var boyut = tamSayi(r.boyut, 1, EN_COK_BAYT);
    if (boyut === null) return null;
    var sure = typeof r.sure === "number" && isFinite(r.sure) && r.sure > 0 && r.sure <= EN_COK_SURE ? r.sure : null;
    if (sure === null) return null;
    var g = r.genislik === undefined ? 0 : tamSayi(r.genislik, 1, 8192);
    var y = r.yukseklik === undefined ? 0 : tamSayi(r.yukseklik, 1, 8192);
    if (g === null || y === null) return null;
    return {
      id: id, ad: ad, kategori: kategori, sure: sure, genislik: g, yukseklik: y, boyut: boyut, sha256: sha,
      dosya: dosya, onizleme: onizleme, video: video, karisim: r.karisim === "normal" ? "normal" : "screen"
    };
  }

  function katalogDogrula(raw) {
    try {
      var d = raw;
      if (typeof d === "string") {
        if (d.length > 2 * 1024 * 1024) return { ok: false, items: [], atilan: 0, hata: "buyuk" };
        d = JSON.parse(d);
      }
      if (!d || typeof d !== "object" || d.version !== 1 || !Array.isArray(d.items)) return { ok: false, items: [], atilan: 0, hata: "bicim" };
      if (d.items.length > EN_COK_OGE) return { ok: false, items: [], atilan: d.items.length, hata: "cok" };
      var out = [], gorulen = {}, atilan = 0;
      for (var i = 0; i < d.items.length; i++) {
        var o = null;
        try { o = ogeDogrula(d.items[i]); } catch (e1) { o = null; }
        if (!o || gorulen.hasOwnProperty(o.id)) { atilan++; continue; }
        gorulen[o.id] = true;
        out.push(o);
      }
      return { ok: true, items: out, atilan: atilan, hata: "" };
    } catch (e) {
      return { ok: false, items: [], atilan: 0, hata: "json" };
    }
  }

  function tabanAdres(url) {
    var s = typeof url === "string" ? url.replace(/^\s+|\s+$/g, "") : "";
    // elle denetim (CEF 74'te URL var ama test ortamından bağımsız kalsın): https://host[:port]/yol/catalog.json
    var m = /^https:\/\/([a-z0-9.-]+)(:\d{1,5})?(\/(?:[A-Za-z0-9._~-]+\/)*)catalog\.json$/.exec(s);
    if (!m || /(^|\.)\.|\.\.|^-|^\./.test(m[1]) || m[1].indexOf(".") === -1) return "";
    if (/\/\.\.?\//.test(m[3])) return "";
    return "https://" + m[1] + (m[2] || "") + m[3];
  }

  function adres(taban, goreli) {
    if (typeof taban !== "string" || typeof goreli !== "string") return "";
    if (tabanAdres(taban + "catalog.json") !== taban) return "";
    if (!GORELI_RE.test(goreli)) return "";
    return taban + goreli;
  }

  function katla(s) {
    return String(s == null ? "" : s).replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase()
      .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
      .replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
  }

  function kategoriler(items) {
    var sira = [], say = {};
    (items || []).forEach(function (it) {
      var k = it && it.kategori;
      if (!k) return;
      if (!say.hasOwnProperty(k)) { say[k] = 0; sira.push(k); }
      say[k]++;
    });
    return sira.map(function (k) { return { ad: k, adet: say[k] }; });
  }

  function ara(items, q, kategori) {
    var terimler = katla(q).split(" ").filter(Boolean);
    return (items || []).filter(function (it) {
      if (kategori && it.kategori !== kategori) return false;
      if (!terimler.length) return true;
      var hay = " " + katla(it.ad + " " + it.kategori + " " + it.id.replace(/-/g, " ")) + " ";
      for (var i = 0; i < terimler.length; i++) if (hay.indexOf(terimler[i]) === -1) return false;
      return true;
    });
  }

  function boyutMetni(bayt) {
    var b = Number(bayt) || 0;
    if (b >= 1073741824) return (Math.round(b / 107374182.4) / 10).toFixed(1).replace(".", ",") + " GB";
    if (b >= 1048576) return Math.max(1, Math.round(b / 1048576)) + " MB";
    return Math.max(1, Math.round(b / 1024)) + " KB";
  }

  function hedefAd(item) {
    if (!item || !ID_RE.test(String(item.id || "")) || !SHA_RE.test(String(item.sha256 || ""))) return "";
    return item.id + "-" + item.sha256.slice(0, 8) + ".mp4";
  }

  return {
    VARSAYILAN_KATALOG: VARSAYILAN_KATALOG,
    VARSAYILAN_TABAN: VARSAYILAN_TABAN,
    EN_COK_BAYT: EN_COK_BAYT,
    katalogDogrula: katalogDogrula,
    tabanAdres: tabanAdres,
    adres: adres,
    kategoriler: kategoriler,
    ara: ara,
    katla: katla,
    boyutMetni: boyutMetni,
    hedefAd: hedefAd
  };
});
