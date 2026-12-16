// Suflo testi: ücretsiz VFX kütüphanesi — saf çekirdek (js/vfx-cekirdek.js), panel akışı (js/vfx.js, sahte DOM / ağ / host),
// host KS_setBlendMode (sahte Premiere nesneleri), Pro kapısı yokluğu, betik sırası, İngilizce metinler.
var fs = require("fs");
var os = require("os");
var path = require("path");
var vm = require("vm");
var crypto = require("crypto");

var KOK = path.join(__dirname, "..");
var gecen = 0, toplam = 0;
function ok(ad, k, ek) {
  toplam++; if (k) gecen++;
  console.log((k ? "PASS " : "FAIL ") + ad + (ek !== undefined && !k ? "   [" + String(ek).slice(0, 400) + "]" : ""));
}
function oku(f) { return fs.readFileSync(path.join(KOK, f), "utf8").replace(/\r\n/g, "\n"); }
function sha(b) { return crypto.createHash("sha256").update(b).digest("hex"); }
function bekle(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

var C = require(path.join(KOK, "js", "vfx-cekirdek.js"));

/* ---------------- 1) Çekirdek: katalog doğrulama ---------------- */
var H = "a".repeat(64);
function oge(ek) {
  var o = { id: "ultimate-explosion-01", ad: "Ultimate Explosion 01", kategori: "Patlama", sure: 4.5, genislik: 1920, yukseklik: 1080,
    boyut: 12 * 1048576, sha256: H, dosya: "media/ultimate-explosion-01.mp4", onizleme: "previews/ultimate-explosion-01.webp",
    video: "previews/ultimate-explosion-01.webm", karisim: "screen" };
  for (var k in ek) o[k] = ek[k];
  return o;
}
function tek(ek) { var d = C.katalogDogrula({ version: 1, items: [oge(ek)] }); return d.ok && d.items.length === 1; }

ok("geçerli öğe kabul edilir", tek({}));
var ret = [
  ["dosya: yol geçişi ../", { dosya: "media/../../evil.mp4" }],
  ["dosya: mutlak yol", { dosya: "/etc/passwd.mp4" }],
  ["dosya: Windows sürücü yolu", { dosya: "C:\\x\\a.mp4" }],
  ["dosya: ters bölü", { dosya: "media\\a.mp4" }],
  ["dosya: tam adres (başka sunucu)", { dosya: "https://evil.example/media/a.mp4" }],
  ["dosya: protokolsüz adres", { dosya: "//evil.example/a.mp4" }],
  ["dosya: yanlış klasör", { dosya: "previews/a.mp4" }],
  ["dosya: yanlış uzantı", { dosya: "media/a.exe" }],
  ["dosya: büyük harf / boşluk", { dosya: "media/A b.mp4" }],
  ["dosya: sorgu eki", { dosya: "media/a.mp4?x=1" }],
  ["önizleme: yol geçişi", { onizleme: "previews/../x.webp" }],
  ["önizleme: webm değil webp olmalı", { onizleme: "previews/a.webm" }],
  ["video: webp olamaz", { video: "previews/a.webp" }],
  ["video: javascript:", { video: "javascript:alert(1)" }],
  ["id: büyük harf", { id: "Ultimate" }],
  ["id: nokta / bölü", { id: "../x" }],
  ["id: 61 karakter", { id: "a".repeat(61) }],
  ["sha256: 63 karakter", { sha256: "a".repeat(63) }],
  ["sha256: hex değil", { sha256: "z".repeat(64) }],
  ["boyut: 0", { boyut: 0 }],
  ["boyut: 300 MB'tan büyük (disk doldurma)", { boyut: 300 * 1048576 + 1 }],
  ["boyut: kesirli", { boyut: 10.5 }],
  ["boyut: metin", { boyut: "100" }],
  ["süre: 600 sn'den uzun", { sure: 601 }],
  ["süre: 0", { sure: 0 }],
  ["ad: 81 karakter", { ad: "x".repeat(81) }],
  ["ad: boş", { ad: "  " }],
  ["ad: denetim karakteri", { ad: "a\u0007b" }],
  ["ad: yön değiştirici (RLO)", { ad: "a\u202eb" }],
  ["ad: nesne", { ad: { toString: function () { return "x"; } } }],
  ["kategori: 81 karakter", { kategori: "k".repeat(81) }]
];
ret.forEach(function (r) { ok("reddedilir — " + r[0], !tek(r[1])); });
ok("büyük harfli sha256 küçültülerek kabul edilir", (function () {
  var d = C.katalogDogrula({ version: 1, items: [oge({ sha256: "A".repeat(64) })] });
  return d.items[0] && d.items[0].sha256 === "a".repeat(64);
})());
ok("HTML içeren ad düz metin olarak kalır (çizim textContent ile)", (function () {
  var d = C.katalogDogrula({ version: 1, items: [oge({ ad: "<img src=x onerror=alert(1)>" })] });
  return d.items[0] && d.items[0].ad === "<img src=x onerror=alert(1)>";
})());
var dup = C.katalogDogrula({ version: 1, items: [oge({}), oge({ ad: "İkinci" }), oge({ id: "b", dosya: "media/b.mp4" }), null, 5, "x"] });
ok("tekrarlı id: ilki kalır, geçersizler atılır, atma yok", dup.ok && dup.items.length === 2 && dup.items[0].ad === "Ultimate Explosion 01" && dup.atilan === 4, JSON.stringify(dup));
var cok = []; for (var i = 0; i < 501; i++) cok.push(oge({ id: "x" + i }));
ok("500'den fazla öğe: katalog reddedilir", C.katalogDogrula({ version: 1, items: cok }).ok === false);
ok("500 öğe kabul", C.katalogDogrula({ version: 1, items: cok.slice(0, 500) }).items.length === 500);
ok("version 2 / items yok / bozuk JSON / null: ok=false, atmaz",
  !C.katalogDogrula({ version: 2, items: [] }).ok && !C.katalogDogrula({ version: 1 }).ok && !C.katalogDogrula("{bozuk").ok &&
  !C.katalogDogrula(null).ok && !C.katalogDogrula(undefined).ok);
ok("JSON metni de kabul edilir", C.katalogDogrula(JSON.stringify({ version: 1, items: [oge({})] })).items.length === 1);
ok("getter atan öğe katalogu düşürmez", (function () {
  var kotu = {}; Object.defineProperty(kotu, "id", { get: function () { throw new Error("x"); } });
  var d = C.katalogDogrula({ version: 1, items: [kotu, oge({})] });
  return d.ok && d.items.length === 1;
})());

/* ---------------- 2) Çekirdek: adres, arama, adlar ---------------- */
var T = C.VARSAYILAN_TABAN;
ok("varsayılan taban sabit https", T === "https://assets.suflo.app/vfx/v1/" && C.tabanAdres(C.VARSAYILAN_KATALOG) === T);
ok("adres: media ve previews tabanın altında", C.adres(T, "media/a-1.mp4") === T + "media/a-1.mp4" && C.adres(T, "previews/a.webm") === T + "previews/a.webm");
ok("adres: yol geçişi / mutlak / ters bölü / başka sunucu reddedilir",
  ["../x.mp4", "media/../x.mp4", "/media/a.mp4", "media\\a.mp4", "https://evil.example/media/a.mp4", "//evil/a.mp4", "media/a.mp4#x", ""].every(function (g) { return C.adres(T, g) === ""; }));
ok("adres: http / kimlik bilgili / sorgulu taban reddedilir",
  C.adres("http://assets.suflo.app/vfx/v1/", "media/a.mp4") === "" && C.adres("https://u:p@assets.suflo.app/vfx/v1/", "media/a.mp4") === "" &&
  C.adres("https://assets.suflo.app/vfx/v1/?x=", "media/a.mp4") === "" && C.adres("https://assets.suflo.app/a/../", "media/a.mp4") === "");
ok("tabanAdres: catalog.json ile bitmeli, https olmalı",
  C.tabanAdres("https://cdn.example.com/x/catalog.json") === "https://cdn.example.com/x/" && C.tabanAdres("http://cdn.example.com/catalog.json") === "" &&
  C.tabanAdres("https://cdn.example.com/x/list.json") === "" && C.tabanAdres("https://user@cdn.example.com/catalog.json") === "" &&
  C.tabanAdres("https://cdn.example.com/../catalog.json") === "" && C.tabanAdres("javascript:alert(1)//catalog.json") === "");

var liste = C.katalogDogrula({ version: 1, items: [
  oge({}),
  oge({ id: "central-smoke-04", ad: "Central Smoke 04", kategori: "Duman", dosya: "media/central-smoke-04.mp4" }),
  oge({ id: "sparks-ceiling-02", ad: "Sparks Ceiling 02", kategori: "Kıvılcım", dosya: "media/sparks-ceiling-02.mp4" }),
  oge({ id: "atmospheric-smoke-01", ad: "Atmospheric Smoke 01", kategori: "Duman", dosya: "media/atmospheric-smoke-01.mp4" })
] }).items;
ok("kategoriler: ilk görülme sırası ve adet", JSON.stringify(C.kategoriler(liste)) === JSON.stringify([{ ad: "Patlama", adet: 1 }, { ad: "Duman", adet: 2 }, { ad: "Kıvılcım", adet: 1 }]));
ok("ara: kategori süzgeci", C.ara(liste, "", "Duman").length === 2);
ok("ara: çok kelime + Türkçe katlama (kivilcim → Kıvılcım)", C.ara(liste, "kivilcim tavan", "").length === 0 && C.ara(liste, "KIVILCIM ceiling", "").length === 1 && C.ara(liste, "smoke 04", "").length === 1);
ok("ara: boş sorgu hepsi", C.ara(liste, "  ", "").length === 4);
ok("boyutMetni", C.boyutMetni(12 * 1048576) === "12 MB" && C.boyutMetni(870 * 1024) === "870 KB" && C.boyutMetni(1.25 * 1073741824) === "1,3 GB" && C.boyutMetni(0) === "1 KB");
ok("hedefAd: <id>-<sha256 ilk 8>.mp4; geçersizde boş", C.hedefAd(oge({ sha256: "0123456789" + "a".repeat(54) })) === "ultimate-explosion-01-01234567.mp4" &&
  C.hedefAd({ id: "../x", sha256: H }) === "" && C.hedefAd({ id: "a", sha256: "x" }) === "");

/* ---------------- 3) Panel akışı (sahte DOM, ağ, indirme, host) ---------------- */
function FakeEl(tag, id) {
  this.tagName = String(tag || "div").toUpperCase(); this.id = id || ""; this.children = []; this.parentNode = null;
  this.attrs = {}; this.style = {}; this.hidden = false; this.disabled = false; this._text = ""; this.className = "";
  this.listeners = {}; this.value = "";
}
Object.defineProperty(FakeEl.prototype, "textContent", {
  get: function () { return this._text + this.children.map(function (c) { return c.textContent; }).join(""); },
  set: function (v) { this._text = String(v); this.children.forEach(function (c) { c.parentNode = null; }); this.children = []; }
});
FakeEl.prototype.appendChild = function (c) {
  if (c.frag) { var self = this; c.children.slice().forEach(function (x) { self.appendChild(x); }); c.children = []; return c; }
  c.parentNode = this; this.children.push(c); return c;
};
FakeEl.prototype.insertBefore = function (c, ref) {
  c.parentNode = this; var i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c;
};
FakeEl.prototype.removeChild = function (c) { var i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; };
FakeEl.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); };
FakeEl.prototype.getAttribute = function (k) { return this.attrs.hasOwnProperty(k) ? this.attrs[k] : null; };
FakeEl.prototype.removeAttribute = function (k) { delete this.attrs[k]; if (k === "src") this.src = ""; };
FakeEl.prototype.addEventListener = function (t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); };
FakeEl.prototype.fire = function (t) { var self = this; (this.listeners[t] || []).forEach(function (f) { f({ stopPropagation: function () {}, preventDefault: function () {}, target: self }); }); };
FakeEl.prototype.play = function () { this.playing = true; return Promise.resolve(); };
FakeEl.prototype.pause = function () { this.playing = false; };
FakeEl.prototype.load = function () {};
FakeEl.prototype.click = function () { this.fire("click"); };
function hepsi(n, f, out) { out = out || []; n.children.forEach(function (c) { if (f(c)) out.push(c); hepsi(c, f, out); }); return out; }
function sinifli(n, s) { return hepsi(n, function (c) { return (" " + c.className + " ").indexOf(" " + s + " ") !== -1; }); }

var IDLER = ["tab-vfx", "vfx-ara", "vfx-yenile", "vfx-kategoriler", "vfx-kaynak", "vfx-is", "vfx-is-metin", "vfx-iptal", "vfx-is-cubuk",
  "vfx-durum", "vfx-durum-baslik", "vfx-durum-metin", "vfx-yeniden", "vfx-grid", "vfx-sayac"];
var dom = {};
IDLER.forEach(function (id) { dom[id] = new FakeEl(id === "vfx-ara" ? "input" : "div", id); });
var document = {
  getElementById: function (id) { return dom[id] || null; },
  createElement: function (t) { return new FakeEl(t); },
  createTextNode: function (s) { var n = new FakeEl("#text"); n._text = String(s); return n; },
  createDocumentFragment: function () { var f = new FakeEl("#frag"); f.frag = true; return f; }
};

var TMP = fs.mkdtempSync(path.join(os.tmpdir(), "suflo-vfx-test-"));
var VFXDIR = path.join(TMP, "vfx");
var settings = {};
var toastlar = [], cagrilar = [], indirmeler = [], acilanlar = [], sekmeler = {};
var icerik = Buffer.from("SAHTE-MP4-" + "x".repeat(5000));
var dogruOge = { id: "ultimate-explosion-01", ad: "Ultimate Explosion 01", kategori: "Patlama", sure: 4.5, genislik: 1920, yukseklik: 1080,
  boyut: icerik.length, sha256: sha(icerik), dosya: "media/ultimate-explosion-01.mp4", onizleme: "previews/ultimate-explosion-01.webp",
  video: "previews/ultimate-explosion-01.webm", karisim: "screen" };
var bozukOge = { id: "dust-explosion-04", ad: "Dust Explosion 04", kategori: "Toz", sure: 3, boyut: icerik.length, sha256: "b".repeat(64),
  dosya: "media/dust-explosion-04.mp4", onizleme: "previews/dust-explosion-04.webp", video: "", karisim: "screen" };
var iptalOge = { id: "sparks-01", ad: "Sparks 01", kategori: "Kıvılcım", sure: 2, boyut: icerik.length, sha256: sha(icerik),
  dosya: "media/sparks-01.mp4", onizleme: "previews/sparks-01.webp", karisim: "screen" };
var katalogYaniti = { status: 200, body: JSON.stringify({ version: 1, kaynak: "Make Big Films", items: [dogruOge, bozukOge, iptalOge, { id: "../kotu" }] }) };
var httpIstekleri = [];
var indirmeDavranisi = "tam";
var blendSonucu = { ok: true, set: false };

// bridge.js'teki jetonun kopyası (aynı sözleşme)
function iptalJetonu() {
  var d = [];
  var j = { iptalEdildi: false,
    iptal: function () { if (j.iptalEdildi) return; j.iptalEdildi = true; var l = d.slice(); d.length = 0; l.forEach(function (f) { f(); }); },
    dinle: function (fn) { if (j.iptalEdildi) { fn(); return function () {}; } d.push(fn); return function () { var k = d.indexOf(fn); if (k !== -1) d.splice(k, 1); }; } };
  return j;
}

var K = {
  nodeOK: true, fs: fs, path: path, os: os,
  settingsPath: function () { return path.join(TMP, "settings.json"); },
  settings: function () { return settings; },
  saveSettings: function () { return true; },
  log: function () {},
  iptalJetonu: iptalJetonu,
  httpGet: function (url) { httpIstekleri.push(url); return Promise.resolve(typeof katalogYaniti === "function" ? katalogYaniti() : katalogYaniti); },
  download: function (url, dest, onProgress, r, resume, meta) {
    indirmeler.push({ url: url, dest: dest, meta: meta });
    var part = dest + ".part";
    if (indirmeDavranisi === "bekle") {
      fs.writeFileSync(part, icerik.slice(0, 100));
      fs.writeFileSync(dest + ".part.json", "{}");
      return new Promise(function (coz) {
        onProgress(0.3, 100);
        meta.iptal.dinle(function () { coz({ ok: false, iptal: true, error: "İptal edildi", kept: 100 }); });
      });
    }
    return new Promise(function (coz) {
      setTimeout(function () {
        fs.writeFileSync(part, icerik);
        onProgress(1, icerik.length);
        fs.renameSync(part, dest);
        coz({ ok: true, bytes: icerik.length });
      }, 5);
    });
  },
  call: function (fn, arg) {
    cagrilar.push({ fn: fn, arg: arg });
    if (fn === "KS_placeMotionBG") return Promise.resolve({ ok: true, track: 2, trackName: "V3", start: 12.5, dur: arg.dur });
    if (fn === "KS_setBlendMode") return Promise.resolve(blendSonucu);
    return Promise.resolve({ ok: false, error: "?" });
  },
  cs: { openURLInDefaultBrowser: function (u) { acilanlar.push(u); } }
};
var KApp = {
  toast: function (m, t) { toastlar.push({ m: String(m), t: t || "" }); },
  onTab: function (ad, f) { sekmeler[ad] = f; }
};
var ctx = { window: null, document: document, K: K, KApp: KApp, console: console, Promise: Promise, setTimeout: setTimeout, clearTimeout: clearTimeout,
  require: require, Buffer: Buffer, Date: Date, Math: Math, JSON: JSON };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(oku("js/vfx-cekirdek.js"), ctx, { filename: "js/vfx-cekirdek.js" });
vm.runInContext(oku("js/vfx.js"), ctx, { filename: "js/vfx.js" });
var V = ctx.KVfx;

function kartlar() { return sinifli(dom["vfx-grid"], "vfx-kart"); }
function kartBul(ad) { return kartlar().filter(function (k) { return k.attrs["aria-label"] === ad; })[0]; }
function ekleDugmesi(ad) { var k = kartBul(ad); return k ? sinifli(k, "vfx-ekle")[0] : null; }
function vfxDosyalari() { try { return fs.readdirSync(VFXDIR).sort(); } catch (e) { return []; } }
function sonToast() { return toastlar[toastlar.length - 1] || { m: "" }; }
async function bitmesiniBekle() { for (var i = 0; i < 200 && V._test.mesgul(); i++) await bekle(10); }

(async function () {
  try {
    V.init();
    ok("açılışta ağ yok: katalog yalnız sekme açılınca", httpIstekleri.length === 0 && typeof sekmeler.vfx === "function");
    sekmeler.vfx();
    ok("yükleniyor durumu", V.durum() === "yukleniyor" && dom["vfx-durum-baslik"].textContent === "VFX listesi yükleniyor…");
    await bekle(5);
    ok("katalog sabit https adresinden", httpIstekleri[0] === "https://assets.suflo.app/vfx/v1/catalog.json", httpIstekleri[0]);
    ok("katalog → ızgara: geçerli 3 kart (geçersiz öğe atıldı)", V.durum() === "hazir" && kartlar().length === 3, kartlar().length);
    var k1 = kartBul("Ultimate Explosion 01");
    var img = hepsi(k1, function (c) { return c.tagName === "IMG"; })[0];
    ok("kart: kapak sabit tabanın altında, ÜCRETSİZ rozeti, kategori ve boyut",
      img && img.src === "https://assets.suflo.app/vfx/v1/previews/ultimate-explosion-01.webp" &&
      sinifli(k1, "vfx-rozet")[0].textContent === "ÜCRETSİZ" && sinifli(k1, "vfx-kat")[0].textContent === "Patlama" &&
      /^\d+ KB$/.test(sinifli(k1, "vfx-boyut")[0].textContent), img && img.src);
    ok("sayaç katalog sayısını gösterir", dom["vfx-sayac"].textContent === "3" && !dom["vfx-sayac"].hidden);
    var cipler = dom["vfx-kategoriler"].children.map(function (c) { return c.textContent; });
    ok("kategori çipleri: Tümü + kategoriler", JSON.stringify(cipler) === JSON.stringify(["Tümü", "Patlama", "Toz", "Kıvılcım"]), JSON.stringify(cipler));
    dom["vfx-kategoriler"].children[3].click();
    ok("çip: yalnız Kıvılcım", kartlar().length === 1 && kartlar()[0].attrs["aria-label"] === "Sparks 01");
    dom["vfx-kategoriler"].children[0].click();
    dom["vfx-ara"].value = "dust"; dom["vfx-ara"].fire("input");
    ok("arama: dust → 1 kart", kartlar().length === 1 && kartlar()[0].attrs["aria-label"] === "Dust Explosion 04");
    dom["vfx-ara"].value = "yokboyle"; dom["vfx-ara"].fire("input");
    ok("arama eşleşmezse bilgi satırı", kartlar().length === 0 && dom["vfx-durum-baslik"].textContent === "Aramayla eşleşen efekt yok.");
    dom["vfx-ara"].value = ""; dom["vfx-ara"].fire("input");

    // Önizleme: tek seferde tek video çözücü
    var ka = kartBul("Ultimate Explosion 01"), kb = kartBul("Sparks 01");
    ka.fire("mouseenter");
    var va = hepsi(ka, function (c) { return c.tagName === "VIDEO"; });
    ok("üzerine gelince webm önizleme oynar", va.length === 1 && va[0].src === "https://assets.suflo.app/vfx/v1/previews/ultimate-explosion-01.webm" && va[0].playing && va[0].muted);
    kb.fire("mouseenter");
    ok("önizleme videosu olmayan kartta çözücü açılmaz", hepsi(kb, function (c) { return c.tagName === "VIDEO"; }).length === 0);
    kartBul("Dust Explosion 04").fire("mouseenter");
    ok("video alanı boş öğede önizleme yok", hepsi(kartBul("Dust Explosion 04"), function (c) { return c.tagName === "VIDEO"; }).length === 0);
    ka.fire("mouseleave");
    ok("ayrılınca çözücü serbest", hepsi(ka, function (c) { return c.tagName === "VIDEO"; }).length === 0);

    // Kaynak bağlantısı
    dom["vfx-kaynak"].click();
    ok("makebigfilms.com varsayılan tarayıcıda", acilanlar[0] === "https://www.makebigfilms.com");

    // Yanlış hash: reddedilir, dosya silinir, timeline'a hiçbir şey gitmez
    ekleDugmesi("Dust Explosion 04").click();
    await bitmesiniBekle();
    ok("yanlış SHA-256: indirme reddedildi, hata bildirimi", sonToast().t === "bad" && /doğrulanamadı/.test(sonToast().m), sonToast().m);
    ok("yanlış SHA-256: dosya ve yarım dosyalar silindi", vfxDosyalari().length === 0, vfxDosyalari().join(","));
    ok("yanlış SHA-256: host çağrılmadı", cagrilar.length === 0);
    ok("indirme adresi tabanın altında + iptal jetonu + beklenen boyut", indirmeler[0].url === "https://assets.suflo.app/vfx/v1/media/dust-explosion-04.mp4" &&
      indirmeler[0].meta.iptal && indirmeler[0].meta.expectedMB > 0 && /\.indir$/.test(indirmeler[0].dest));

    // Doğru dosya: indir, doğrula, atomik ad, ekle, karışım modu
    var once = toastlar.length;
    ekleDugmesi("Ultimate Explosion 01").click();
    // aynı anda ikinci tık (çift tık) ikinci indirmeyi başlatmaz
    V.ekle(V._test ? { id: "sparks-01", ad: "Sparks 01" } : null);
    await bitmesiniBekle();
    await bekle(450);
    var hedefAd = "ultimate-explosion-01-" + dogruOge.sha256.slice(0, 8) + ".mp4";
    ok("çift tık: ikinci istek reddedildi, tek indirme", toastlar.slice(once).some(function (t) { return t.m === "Önce süren efekt işlemi bitsin."; }) && indirmeler.length === 2, indirmeler.length);
    ok("önbellek: <id>-<sha8>.mp4, geçici dosya kalmadı", JSON.stringify(vfxDosyalari()) === JSON.stringify([hedefAd]), vfxDosyalari().join(","));
    var yer = cagrilar.filter(function (c) { return c.fn === "KS_placeMotionBG"; })[0];
    ok("KS_placeMotionBG önbellekteki yolla, süre ve VFX bin'i ile", yer && yer.arg.path === path.join(VFXDIR, hedefAd) && yer.arg.dur === 4.5 &&
      yer.arg.bin === "Suflo VFX" && yer.arg.name === "Ultimate Explosion 01", JSON.stringify(yer));
    var bl = cagrilar.filter(function (c) { return c.fn === "KS_setBlendMode"; })[0];
    ok("KS_setBlendMode yerleşen klibin izi / başı / yolu ile", bl && bl.arg.track === 2 && bl.arg.start === 12.5 && bl.arg.path === yer.arg.path && bl.arg.mode === "screen", JSON.stringify(bl));
    var basari = toastlar.slice(once).filter(function (t) { return t.t === "good"; })[0];
    ok("başarı bildirimi izi adlandırır", basari && basari.m === "Ultimate Explosion 01 → V3, playhead", basari && basari.m);
    ok("set:false → Effect Controls ipucu", toastlar.slice(once).some(function (t) { return t.m === V._test.IPUCU; }));
    ok("ilk ekleme ayarda işaretlendi", settings.vfxIlkEkleme === true);

    // Önbellekteki dosya ağsız yeniden kullanılır
    var indirmeSayisi = indirmeler.length;
    blendSonucu = { ok: true, set: true };
    once = toastlar.length;
    ekleDugmesi("Ultimate Explosion 01").click();
    await bitmesiniBekle();
    await bekle(450);
    var yer2 = cagrilar.filter(function (c) { return c.fn === "KS_placeMotionBG"; })[1];
    ok("önbellek: ikinci eklemede indirme yok, aynı yol", indirmeler.length === indirmeSayisi && yer2 && yer2.arg.path === yer.arg.path);
    ok("set:true → bildirimde Screen, ipucu tekrar yok", toastlar.slice(once).some(function (t) { return t.m === "Ultimate Explosion 01 → V3, playhead · Screen"; }) &&
      !toastlar.slice(once).some(function (t) { return t.m === V._test.IPUCU; }), JSON.stringify(toastlar.slice(once)));

    // Önbellekteki dosya bozulduysa yeniden indirilir
    fs.writeFileSync(path.join(VFXDIR, hedefAd), Buffer.alloc(icerik.length, 1));
    var t0 = Date.now() / 1000 + 5; fs.utimesSync(path.join(VFXDIR, hedefAd), t0, t0);
    ekleDugmesi("Ultimate Explosion 01").click();
    await bitmesiniBekle();
    ok("bozulmuş önbellek dosyası yeniden indirildi ve doğrulandı", indirmeler.length === indirmeSayisi + 1 &&
      sha(fs.readFileSync(path.join(VFXDIR, hedefAd))) === dogruOge.sha256);

    // İptal: yarım dosya silinir
    indirmeDavranisi = "bekle";
    var cagriSayisi = cagrilar.length;
    ekleDugmesi("Sparks 01").click();
    await bekle(20);
    ok("indirme sırasında ilerleme ve İptal görünür", !dom["vfx-is"].hidden && /^İndiriliyor… %30$/.test(dom["vfx-is-metin"].textContent) && !dom["vfx-iptal"].hidden,
      dom["vfx-is-metin"].textContent);
    ok("indirme sürerken diğer kartların düğmesi kapalı", ekleDugmesi("Ultimate Explosion 01").disabled === true);
    dom["vfx-iptal"].click();
    await bitmesiniBekle();
    ok("iptal: bildirim ve yarım dosyalar silindi", sonToast().m === "İndirme iptal edildi." &&
      vfxDosyalari().filter(function (f) { return /sparks/.test(f); }).length === 0, vfxDosyalari().join(","));
    ok("iptal: host çağrılmadı, iş çubuğu gizlendi", cagrilar.length === cagriSayisi && dom["vfx-is"].hidden);
    indirmeDavranisi = "tam";

    // Çevrimdışı ve boş katalog
    katalogYaniti = { status: 0, body: "Error: getaddrinfo ENOTFOUND", kod: "ENOTFOUND" };
    dom["vfx-yenile"].click();
    await bekle(5);
    ok("çevrimdışı: dostça hata + Yeniden dene", V.durum() === "hata" && dom["vfx-durum-baslik"].textContent === "VFX listesi alınamadı; internet bağlantını denetle" &&
      !dom["vfx-yeniden"].hidden && !dom["vfx-durum"].hidden);
    katalogYaniti = { status: 200, body: "{bozuk json" };
    dom["vfx-yeniden"].click();
    await bekle(5);
    ok("bozuk katalog: hata durumu, atma yok", V.durum() === "hata");
    katalogYaniti = { status: 404, body: "Not Found" };
    dom["vfx-yeniden"].click();
    await bekle(5);
    ok("katalog henüz yok (404): Yakında", V.durum() === "hazir" && dom["vfx-durum-baslik"].textContent === "Yakında" && kartlar().length === 0);
    katalogYaniti = { status: 200, body: JSON.stringify({ version: 1, items: [] }) };
    dom["vfx-yeniden"].click();
    await bekle(5);
    ok("boş katalog: Yakında", dom["vfx-durum-baslik"].textContent === "Yakında");

    // Gelişmiş ayar: yalnız https .../catalog.json kabul
    settings.vfxKatalogUrl = "http://evil.example/catalog.json";
    ok("ayar: http katalog adresi yok sayılır", V._test.katalogUrl() === "https://assets.suflo.app/vfx/v1/catalog.json");
    settings.vfxKatalogUrl = "https://staging.suflo.app/vfx/v2/catalog.json";
    ok("ayar: https katalog adresi ve tabanı", V._test.katalogUrl() === settings.vfxKatalogUrl && V._test.taban() === "https://staging.suflo.app/vfx/v2/");
    delete settings.vfxKatalogUrl;
  } catch (e) {
    ok("panel akışı istisnasız", false, e && e.stack);
  }

  /* ---------------- 4) Host: KS_setBlendMode (sahte Premiere) ---------------- */
  function liste_(a) { var o = { numItems: a.length }; a.forEach(function (x, i) { o[i] = x; }); return o; }
  function prop(m, d, v, kabul) {
    return { matchName: m, displayName: d, value: v, yazilan: [], getValue: function () { return this.value; },
      setValue: function (x) { this.yazilan.push(x); if (kabul !== false) this.value = x; } };
  }
  function klip(yol, bas, bilesenler) {
    return { start: { seconds: bas }, end: { seconds: bas + 4 }, projectItem: { getMediaPath: function () { return yol; } }, components: bilesenler };
  }
  var MEDYA = "C:\\Users\\u\\AppData\\Roaming\\Kesit\\vfx\\a-12345678.mp4";
  var seq = { videoTracks: liste_([{ clips: liste_([]) }, { clips: liste_([]) }, { clips: liste_([]) }]) };
  seq.videoTracks.numTracks = 3;
  var hctx = { app: { project: { activeSequence: seq } }, Time: function () {}, decodeURIComponent: decodeURIComponent, encodeURIComponent: encodeURIComponent,
    isFinite: isFinite, Math: Math, String: String, Number: Number, Error: Error, File: function () {}, Folder: function () {} };
  vm.createContext(hctx);
  vm.runInContext(oku("jsx/host.jsx"), hctx, { filename: "jsx/host.jsx" });
  function bm(arg) { return JSON.parse(hctx.KS_setBlendMode(encodeURIComponent(JSON.stringify(arg)))); }
  var SC = hctx.KS_VFX_KARISIM_SCREEN;
  var arg = { track: 2, start: 12.5, path: MEDYA.replace(/\\/g, "/"), mode: "screen" };

  var opak = prop("ADBE Opacity", "Opacity", 100), karisim = prop("ADBE Blend Mode", "Blend Mode", 0);
  seq.videoTracks[2].clips = liste_([klip("C:\\başka.mp4", 12.5, liste_([])), klip(MEDYA, 12.5, liste_([
    { matchName: "AE.ADBE Motion", displayName: "Motion", properties: liste_([prop("ADBE Position", "Position", [0.5, 0.5])]) },
    { matchName: "AE.ADBE Opacity", displayName: "Opacity", properties: liste_([opak, karisim]) }
  ]))]);
  var r1 = bm(arg);
  ok("host: Blend Mode yazıldı ve geri okundu (set:true), Opacity'ye dokunulmadı", r1.ok && r1.set === true && karisim.value === SC && opak.yazilan.length === 0 && opak.value === 100, JSON.stringify(r1));
  ok("host: Screen değeri tek adlı sabitte ve DOGRULANMADI notuyla", /DOGRULANMADI[\s\S]{0,400}var KS_VFX_KARISIM_SCREEN = \d+;/.test(oku("jsx/host.jsx")) && typeof SC === "number");

  var reddeden = prop("ADBE Blend Mode", "Karışım Modu", 0, false);
  seq.videoTracks[2].clips = liste_([klip(MEDYA, 12.5, liste_([{ matchName: "AE.ADBE Opacity", displayName: "Opaklık", properties: liste_([prop("x", "Opaklık", 100), reddeden]) }]))]);
  var r2 = bm(arg);
  ok("host: değer tutmazsa set:false (atmaz), Türkçe Premiere adları da bulunur", r2.ok && r2.set === false && reddeden.yazilan[0] === SC && r2.neden === "geriOkuma", JSON.stringify(r2));

  var yalnizOpak = prop("ADBE Opacity", "Opacity", 100);
  seq.videoTracks[2].clips = liste_([klip(MEDYA, 12.5, liste_([{ matchName: "AE.ADBE Opacity", displayName: "Opacity", properties: liste_([yalnizOpak]) }]))]);
  var r3 = bm(arg);
  ok("host: Blend Mode özelliği yoksa Opacity'ye ASLA yazılmaz", r3.ok && r3.set === false && yalnizOpak.yazilan.length === 0 && r3.neden === "ozellik", JSON.stringify(r3));

  seq.videoTracks[2].clips = liste_([klip(MEDYA, 12.5, undefined)]);
  var r4 = bm(arg);
  ok("host: components yok → set:false", r4.ok && r4.set === false, JSON.stringify(r4));
  seq.videoTracks[2].clips = liste_([{ start: null, projectItem: null }]);
  var r5 = bm(arg);
  ok("host: bozuk klip nesnesi → set:false, neden klip", r5.ok && r5.set === false && r5.neden === "klip", JSON.stringify(r5));
  var r6 = bm({ track: 9, start: 1, path: "x", mode: "screen" });
  var r7 = bm({ track: 2, start: 12.5, path: MEDYA, mode: "multiply" });
  ok("host: geçersiz iz / başka mod → set:false", r6.ok && !r6.set && r7.ok && !r7.set && r7.neden === "mod");
  var atan = { matchName: "AE.ADBE Opacity", displayName: "Opacity", properties: liste_([{ get matchName() { throw new Error("x"); }, displayName: "Blend Mode", getValue: function () { throw new Error("y"); }, setValue: function () { throw new Error("z"); } }]) };
  seq.videoTracks[2].clips = liste_([klip(MEDYA, 12.5, liste_([atan]))]);
  var r8 = bm(arg);
  ok("host: atan özellik nesnesi → set:false, istisna dışarı çıkmaz", r8.ok && r8.set === false, JSON.stringify(r8));
  hctx.app.project.activeSequence = null;
  var r9 = bm(arg);
  ok("host: aktif sekans yok → set:false", r9.ok && r9.set === false && r9.neden === "sekans");
  ok("host: KS_placeMotionBG yalnız iki bin adını kabul eder", /p\.bin === "Suflo VFX" \? "Suflo VFX" : "Suflo Motion BG"/.test(oku("jsx/host.jsx")));

  /* ---------------- 5) Statik: Pro kapısı yok, betik sırası, AE, palet, çeviri ---------------- */
  var vsrc = oku("js/vfx.js"), csrc = oku("js/vfx-cekirdek.js");
  ok("js/vfx.js ve çekirdek: Pro kapısı / isPro / deneme yok (herkese ücretsiz)",
    !/\bPro\s*\.\s*(gate|isPro|denemeAcik|on)\b|\bisPro\b|data-kilit/.test(vsrc) && !/\bPro\s*\./.test(csrc));
  ok("js/vfx.js: kullanıcı metni innerHTML ile yazılmaz", !/innerHTML/.test(vsrc) && !/insertAdjacentHTML|outerHTML|document\.write/.test(vsrc));
  ok("js/vfx.js: Node 12 / CEF 74 dışı sözdizimi yok (?. ?? flex gap)", !/\?\.[A-Za-z_(]|\?\?/.test(vsrc + csrc));
  var html = oku("index.html");
  var iCek = html.indexOf('<script src="js/vfx-cekirdek.js"></script>'), iVfx = html.indexOf('<script src="js/vfx.js"></script>'),
    iApp = html.indexOf('<script src="js/app.js"></script>'), iBr = html.indexOf('<script src="js/bridge.js"></script>');
  ok("betik sırası: bridge < vfx-cekirdek < vfx < app", iBr >= 0 && iBr < iCek && iCek < iVfx && iVfx < iApp, [iBr, iCek, iVfx, iApp].join(","));
  ok("sol menüde VFX girdisi kilitsiz (PRO rozeti yok), bölüm var", /<button class="ky-oge" data-tab="vfx">(?:(?!<\/button>)[\s\S])*<\/button>/.test(html) &&
    !/data-tab="vfx">(?:(?!<\/button>)[\s\S])*data-kilit/.test(html) && /<section id="tab-vfx" class="tabpane">/.test(html));
  ok("app.js KVfx.init çağırır", /KVfx\.init\(\)/.test(oku("js/app.js")));
  ok("After Effects'te gizli (AE sekme listesinde değil)", /AE_SEKMELERI = \["captions", "settings"\]/.test(oku("js/ae-panel.js")));
  ok("Araç ara: VFX anahtar kelimeleri", /"tab:vfx": "vfx efekt patlama/.test(oku("js/arac-ara.js")));
  var vcss = oku("css/style.css"), vkur = [], vre = /([^{}]*vfx-[^{}]*)\{([^{}]*)\}/g, vm2;
  while ((vm2 = vre.exec(vcss))) vkur.push({ s: vm2[1].replace(/\/\*[\s\S]*?\*\//g, "").trim(), g: vm2[2] });
  ok("VFX CSS: flex gap, aspect-ratio, overflow-wrap:anywhere yok (CEF 74)", vkur.length >= 15 &&
    vkur.every(function (k) { return !/(^|[;\s])(row-|column-)?gap:/.test(k.g) && !/aspect-ratio|overflow-wrap:\s*anywhere|:focus-visible/.test(k.g + k.s); }),
    vkur.filter(function (k) { return /(^|[;\s])gap:|aspect-ratio/.test(k.g); }).map(function (k) { return k.s; }).join(" | "));
  var EN = require(path.join(KOK, "i18n", "en.js"));
  var I = require(path.join(KOK, "js", "i18n.js"));
  I.configure({ load: function () { return { uiLang: "en" }; }, save: function () {} });
  var metinler = ["VFX listesi alınamadı; internet bağlantını denetle", "Yakında", "ÜCRETSİZ", "Timeline'a ekle", "Efektler: Make Big Films · izinle",
    "4K ve saydam sürümler: makebigfilms.com", V._test.IPUCU, "İndirme iptal edildi.", "VFX listesi yükleniyor…", "Doğrulanıyor…",
    "Timeline'a ekleniyor…", "Önce süren efekt işlemi bitsin.", "Efekt dosyası doğrulanamadı (boyut ya da SHA-256 tutmadı); silindi.",
    "patlama · duman · kıvılcım · ücretsiz", "Toz", "Duman", "Kıvılcım", "Ateş", "Namlu ateşi", "Patlama", "Diğer", "Tümü", "Yeniden dene", "İptal"];
  var eksik = metinler.filter(function (m) { return !EN.strings.hasOwnProperty(m); });
  ok("İngilizce sözlükte VFX metinleri", eksik.length === 0, eksik.join(" | "));
  var cevir = I.tr ? I.tr("İndiriliyor… %42") : "";
  ok("İngilizce: ilerleme kalıbı", !I.tr || cevir === "Downloading… 42%", cevir);
  ok("README ve üçüncü taraf bildiriminde VFX / Make Big Films", /VFX \(ücretsiz\)/.test(oku("README.md")) && /Make Big Films/.test(oku("THIRD_PARTY_NOTICES.md")) &&
    /BIGFILMS, LLC/.test(oku("THIRD_PARTY_NOTICES.md")));
  ok(".gitignore: vfx-kaynak/ ve paket çıktısı (dist/)", /^vfx-kaynak\/$/m.test(oku(".gitignore")) && /^dist\/$/m.test(oku(".gitignore")));

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  console.log(gecen + "/" + toplam + " gecti");
  process.exit(gecen === toplam ? 0 : 1);
})();
