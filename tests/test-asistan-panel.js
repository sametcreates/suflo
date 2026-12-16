// Suflo testi: Suflo Asistan kartı — js/asistan-panel.js (sahte DOM / vm; gerçek otomasyon.js, otomasyon-panel.js,
// ai-saglayici.js, asistan-cekirdek.js). Araç hattı köprünün sırasıyla (doğrula → meşgul → Pro → onay → Pro → meşgul →
// yürüt → temizle → etkinlik "Asistan"); yıkıcıda onay kartı köprünün "onay" kutusu kapalıyken de açılır (mutasyonla
// fail-before); yazma eylemleri köprünün düzenleme izni kapalıyken çalışır; hak kalmamış Pro araçta pro_gerekli + tek
// Pro penceresi; deneme hakkı yalnız başarılı yazma isteğinde düşer; sağlayıcı yoksa ayar düğmesi; anahtar DOM'da /
// günlükte yok; After Effects'te gizli; uzun altyazı işi beklenir ve Durdur'la bırakılır; meşgul Premiere; iki onay
// kartı yarışı; XSS yok; betik sırası; İngilizce çeviriler; CSS'te flex gap yok.
var fs = require("fs"), path = require("path"), vm = require("vm");
var H = require("./_html-agac.js");
var KOK = path.join(__dirname, "..");
var gecen = 0, toplam = 0;
function ok(ad, k, ek) { toplam++; if (k) gecen++; console.log((k ? "PASS " : "FAIL ") + ad + (ek !== undefined && !k ? "   [" + String(ek).slice(0, 600) + "]" : "")); }
function js(x) { return JSON.stringify(x); }
function oku(f) { return fs.readFileSync(path.join(KOK, f), "utf8").replace(/\r\n/g, "\n"); }
function bekle(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var HTML = oku("index.html");

/* ---------------- küçük sahte DOM ---------------- */
function Elem(tag) {
  this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.attrs = {}; this.childNodes = []; this.parentNode = null;
  this.hidden = false; this.disabled = false; this.checked = false; this.value = ""; this.style = {}; this.dinle = {}; this.open = false;
  this.scrollTop = 0; this.scrollHeight = 0;
  var self = this;
  this.classList = {
    add: function (c) { var l = self._siniflar(); if (l.indexOf(c) === -1) l.push(c); self.className = l.join(" "); },
    remove: function (c) { self.className = self._siniflar().filter(function (x) { return x !== c; }).join(" "); },
    contains: function (c) { return self._siniflar().indexOf(c) !== -1; },
    toggle: function (c, v) { if (v === undefined) v = !this.contains(c); if (v) this.add(c); else this.remove(c); return v; }
  };
  this.className = "";
}
Elem.prototype._siniflar = function () { return String(this.className || "").split(/\s+/).filter(Boolean); };
Elem.prototype.setAttribute = function (k, v) { this.attrs[k] = String(v); if (k === "class") this.className = String(v); if (k === "id") this.id = String(v); };
Elem.prototype.getAttribute = function (k) { if (k === "class") return this.className; return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; };
Elem.prototype.hasAttribute = function (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); };
Elem.prototype.removeAttribute = function (k) { delete this.attrs[k]; };
Elem.prototype.appendChild = function (c) { if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); return c; };
Elem.prototype.remove = function () { var p = this.parentNode; if (!p) return; p.childNodes = p.childNodes.filter(function (x) { return x !== this; }, this); this.parentNode = null; };
Elem.prototype.addEventListener = function (ad, fn) { (this.dinle[ad] = this.dinle[ad] || []).push(fn); };
Elem.prototype.dispatch = function (ad, ev) { ev = ev || {}; ev.target = this; ev.preventDefault = ev.preventDefault || function () { ev.engellendi = true; }; (this.dinle[ad] || []).forEach(function (f) { f(ev); }); return ev; };
Elem.prototype.click = function () { if (this.disabled) return; this.dispatch("click", {}); };
Elem.prototype.focus = function () { Elem.odak = this; this.dispatch("focus", {}); };
Elem.prototype.scrollIntoView = function () {};
Object.defineProperty(Elem.prototype, "lastElementChild", { get: function () { var e = this.childNodes.filter(function (c) { return c.nodeType === 1; }); return e[e.length - 1] || null; } });
Object.defineProperty(Elem.prototype, "children", { get: function () { return this.childNodes.filter(function (c) { return c.nodeType === 1; }); } });
Object.defineProperty(Elem.prototype, "textContent", {
  get: function () { return this.childNodes.map(function (c) { return c.nodeType === 3 ? c.nodeValue : c.textContent; }).join(""); },
  set: function (v) { this.childNodes.forEach(function (c) { c.parentNode = null; }); this.childNodes = []; if (v !== "" && v !== null && v !== undefined) this.appendChild(new Metin(String(v))); }
});
Object.defineProperty(Elem.prototype, "innerHTML", { get: function () { return this.textContent; }, set: function (v) { Elem.innerHtmlYazildi = (Elem.innerHtmlYazildi || 0) + 1; this.textContent = v; } });
function Metin(v) { this.nodeType = 3; this.nodeValue = v; this.parentNode = null; }
Metin.prototype.remove = Elem.prototype.remove;

function gez(e, f) { f(e); (e.childNodes || []).forEach(function (c) { if (c.nodeType === 1) gez(c, f); }); }
// Basit seçici: "#id", ".sinif", "etiket", "[k=\"v\"]" parçaları ve boşlukla iç içe
function uyar(e, parca) {
  var m, re = /(#[\w-]+)|(\.[\w-]+)|(\[[\w-]+(?:="[^"]*")?\])|([a-zA-Z][\w-]*)/g;
  while ((m = re.exec(parca))) {
    if (m[1] && e.id !== m[1].slice(1)) return false;
    if (m[2] && !e.classList.contains(m[2].slice(1))) return false;
    if (m[3]) { var a = /\[([\w-]+)(?:="([^"]*)")?\]/.exec(m[3]); if (!e.hasAttribute(a[1]) || (a[2] !== undefined && e.getAttribute(a[1]) !== a[2])) return false; }
    if (m[4] && e.tagName !== m[4].toUpperCase()) return false;
  }
  return true;
}
function sec(kok, secici) {
  var parcalar = secici.trim().split(/\s+/), out = [];
  gez(kok, function (e) {
    if (e === kok || !uyar(e, parcalar[parcalar.length - 1])) return;
    var i = parcalar.length - 2, p = e.parentNode;
    while (i >= 0 && p) { if (uyar(p, parcalar[i])) i--; p = p.parentNode; }
    if (i < 0) out.push(e);
  });
  return out;
}

function agactanDom(d) {
  if (d.tag === "#metin") return new Metin(d.text.replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<"));
  var e = new Elem(d.tag);
  Object.keys(d.attrs).forEach(function (k) { e.setAttribute(k, d.attrs[k]); });
  if (e.hasAttribute("hidden")) e.hidden = true;
  if (e.hasAttribute("checked")) e.checked = true;
  if (e.hasAttribute("disabled")) e.disabled = true;
  d.children.forEach(function (c) { e.appendChild(agactanDom(c)); });
  if (d.tag === "textarea") e.value = d.text || "";
  return e;
}

/* ---------------- kurulum ---------------- */
function kur(o) {
  o = o || {};
  var c = { sira: [], call: [], toast: [], gate: [], harca: [], baslat: [], goster: [], log: [], chat: [], yurut: [] };
  var govde = new Elem("body");
  var bolum = H.bul(H.agac(HTML), "tab-mcp");
  govde.appendChild(agactanDom(bolum));
  var grpAi = new Elem("div"); grpAi.setAttribute("id", "grp-ai"); govde.appendChild(grpAi);
  var tst = new Elem("div"); tst.setAttribute("id", "toasts"); govde.appendChild(tst);
  if (o.ae) govde.classList.add("host-ae");
  var document = {
    body: govde,
    getElementById: function (id) { var r = null; gez(govde, function (e) { if (!r && e.id === id) r = e; }); return r; },
    createElement: function (t) { return new Elem(t); },
    createTextNode: function (v) { return new Metin(v); },
    querySelectorAll: function (s) { return sec(govde, s); },
    querySelector: function (s) { return sec(govde, s)[0] || null; },
    addEventListener: function () {}, dispatchEvent: function () {}
  };
  var cfg = o.cfg === undefined ? { saglayici: "groq", ad: "Groq", model: "llama-3.3-70b-versatile", key: "gsk_GIZLIANAHTAR1234567890", url: "https://api.groq.com/openai/v1/chat/completions", yerel: false } : o.cfg;
  var sb = {
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
    Promise: Promise, JSON: JSON, Date: Date, Math: Math, Object: Object, Array: Array, String: String, Number: Number, RegExp: RegExp, Error: Error,
    document: document, require: require, process: process, Buffer: Buffer,
    K: {
      nodeOK: true, VERSION: "3.7.0",
      call: function (fn, arg) { c.call.push([fn, arg]); c.sira.push("call:" + fn); return Promise.resolve({ ok: true, added: arg && arg.times ? arg.times.length : 0 }); },
      settingsPath: function () { return "/tmp/Kesit-asistan-test/settings.json"; }, extensionPath: function () { return "/ext"; },
      path: path, fs: { existsSync: function () { return false; }, unlinkSync: function () {} },
      hostMesgul: function () { c.sira.push("mesgul"); return typeof o.mesgul === "function" ? o.mesgul() : !!o.mesgul; },
      log: function (m) { c.log.push(String(m)); }, run: function () { return Promise.resolve({ code: 0, stdout: "v20.0.0" }); }
    },
    Pro: {
      _pro: o.pro !== undefined ? o.pro : true,
      _hak: o.hak !== undefined ? o.hak : 3,
      _kurulu: {},
      isPro: function () { return sb.Pro._pro; },
      izinVar: function (f) { c.sira.push("pro:" + f); if (sb.Pro._pro) return { ok: true, deneme: false }; return sb.Pro._hak > 0 ? { ok: true, deneme: true, kalan: sb.Pro._hak } : { ok: false, deneme: false }; },
      denemeBaslat: function (f) { c.baslat.push(f); sb.Pro._kurulu[f] = true; return true; },
      denemeHarca: function (f) { c.harca.push(f); return 2; },
      gate: function (f, op) {
        c.gate.push([f, op && op.deneme ? "deneme" : "denemesiz"]);
        if (sb.Pro._pro) return true;
        return !!(op && op.deneme && sb.Pro._hak > 0 && (o.kurulu !== false));
      },
      on: function () {}
    },
    KApp: {
      toast: function (m, t, sure, eylem) { c.toast.push({ m: m, t: t, eylem: eylem }); var x = new Elem("div"); x.textContent = m; tst.appendChild(x); },
      goster: function (ad) { c.goster.push(ad); var p = document.getElementById("tab-mcp"); if (p) p.classList.toggle("active", ad === "mcp"); },
      onTab: function () {}
    },
    KCaptions: {
      chatConfig: function () { return cfg; },
      chatCall: function (cf, body) { c.chat.push(body); return o.chat ? o.chat(body, c.chat.length) : Promise.resolve({ choices: [{ message: { role: "assistant", content: "tamam" } }] }); },
      mesgulMu: function () { return false; },
      getSegments: function () { return [{ start: 0, end: 1, text: "Merhaba" }]; },
      mcpOlustur: o.mcpOlustur || function (a, geri) { return new Promise(function (r) { geri.basladi(); setTimeout(function () { r({ ok: true, satir: 12 }); }, 60); }); },
      gorunumUygula: function (id) { c.sira.push("gorunum:" + id); return true; }
    },
    KCut: {
      mcpAnaliz: function () { return Promise.resolve({ ok: true, araliklar: [[1, 2]] }); },
      mcpKes: function () { c.sira.push("kes"); return Promise.resolve({ ok: true, kesilen: 3, sekans: "Röportaj (Suflo kopya)" }); }
    }
  };
  sb.window = sb;
  sb.window.addEventListener = function () {};
  if (o.ae) sb.SufloAePanel = { aktif: function () { return true; } };
  vm.createContext(sb);
  ["js/otomasyon.js", "js/otomasyon-sunucu.js", "js/otomasyon-panel.js", "js/ai-saglayici.js", "js/altyazi-efekt.js", "js/asistan-cekirdek.js"].forEach(function (f) {
    vm.runInContext(oku(f), sb, { filename: f });
  });
  // sıra kaydı: doğrulama ve temizlik (gerçek işlevler sarılır)
  var O = sb.SufloOtomasyon, dg = O.dogrula, tm = O.temizle;
  O.dogrula = function (ad, a) { c.sira.push("dogrula"); return dg(ad, a); };
  O.temizle = function (x, s) { c.sira.push("temizle"); return tm(x, s); };
  vm.runInContext(o.panelKaynak || oku("js/asistan-panel.js"), sb, { filename: "asistan-panel.js" });
  var KO = sb.KOtomasyon;
  var yurutG = KO.yurut, onayG = KO.onayIste, kaydetG = KO.kaydet;
  KO.yurut = function (ad, a, b) { c.sira.push("yurut:" + ad); c.yurut.push([ad, a, b]); return yurutG(ad, a, b); };
  KO.onayIste = function () { c.sira.push("onay"); return onayG.apply(null, arguments); };
  KO.kaydet = function (k) { c.sira.push("kaydet:" + (k.istemci || "-") + ":" + k.sonuc + (k.kod ? ":" + k.kod : "")); return kaydetG(k); };
  KO.init();
  sb.KAsistan.init();
  sb.KAsistan._ayarla({ mesgulAralik: 10, mesgulBekleme: 120, isAralik: 10 });
  return { sb: sb, c: c, KA: sb.KAsistan, KO: KO, O: O, dom: document, el: document.getElementById };
}

function domMetni(dom) { return dom.body.textContent; }
async function onayla(t) { await bekle(870); t.el("mcp-onayla").click(); }

async function main() {
  /* ---------------- 1) araç hattı sırası (köprünün sırası), onay köprü kutusu kapalıyken de ---------------- */
  var t = kur();
  var onayKutusu = t.el("mcp-onay"), duzenleme = t.el("mcp-duzenleme");
  onayKutusu.checked = false; onayKutusu.dispatch("change");
  ok("başlangıç: köprünün 'Düzenlemeye izin ver'i kapalı, 'onay' kutusu kapatıldı (asistanı etkilememeli)", t.KO._izin.duzenleme === false && t.KO._izin.onay === false);
  t.c.sira = [];
  var p = t.KA._aracCalistir("suflo_sessizlik_kes", {});
  await bekle(20);
  var kartAcik = !t.el("mcp-onay-kart").hidden, yurutmedi = t.c.yurut.length === 0;
  await onayla(t);
  var r = await p;
  ok("yıkıcı eylem: köprünün 'onay' kutusu kapalıyken de onay kartı açılır, onaylanmadan yürütülmez", kartAcik && yurutmedi && r.ok === true, js([kartAcik, yurutmedi, r]));
  var SIRA = ["dogrula", "mesgul", "pro:cut", "onay", "pro:cut", "mesgul", "yurut:suflo_sessizlik_kes", "kes", "temizle", "kaydet:Asistan:ok"];
  ok("hat sırası köprünün eylemCalistir'iyle aynı: doğrula → meşgul → Pro → onay → Pro → meşgul → yürüt → temizle → etkinlik (Asistan)",
    js(t.c.sira) === js(SIRA), js(t.c.sira));
  ok("etkinlik listesinde 'Asistan' etiketiyle (köprü listesiyle aynı liste)", t.KO._etkinlik().slice(-1)[0].istemci === "Asistan" && t.KO._etkinlik().slice(-1)[0].ad === "suflo_sessizlik_kes" &&
    /Asistan/.test(t.el("mcp-etkinlik").textContent), js(t.KO._etkinlik()));
  ok("sonuç temizlenmiş biçimde (köprü yanıtı gibi { ok, sonuc })", r.sonuc && r.sonuc.kesilen === 3 && r.sonuc.sekans === "Röportaj (Suflo kopya)", js(r));
  ok("onay bildirimi asistanın adıyla", t.c.toast.some(function (x) { return /^Suflo Asistan onay bekliyor: Sessizlikleri kes \(kopyada\)/.test(x.m); }), js(t.c.toast));

  // fail-before: onay adımı çıkarılmış (köprü kutusuna uyan / atlayan) bir yapıştırıcı bu testi KALIR
  var mutant = oku("js/asistan-panel.js").replace('if (e.sinif !== "yikici") return Promise.resolve(true);', 'if (true) return Promise.resolve(true);');
  var tm = kur({ panelKaynak: mutant });
  var pm = tm.KA._aracCalistir("suflo_sessizlik_kes", {});
  await bekle(20);
  var mKart = !tm.el("mcp-onay-kart").hidden, mYurut = tm.c.yurut.length;
  await pm;
  ok("fail-before (mutasyon): onaysız yapıştırıcıda kart açılmaz ve yıkıcı eylem yürür → yukarıdaki test bunu yakalar", mutant !== oku("js/asistan-panel.js") && !mKart && mYurut === 1, js([mKart, mYurut]));

  // reddet: yürütülmez, reddedildi modele döner, etkinlikte kayıt
  t.c.sira = []; t.c.yurut = [];
  p = t.KA._aracCalistir("suflo_hiz_rampasi", {});
  await bekle(900);
  t.el("mcp-reddet").click();
  r = await p;
  ok("Reddet: yürütülmez, sonuç reddedildi, etkinlikte Asistan:hata:reddedildi", r.ok === false && r.hata === "reddedildi" && t.c.yurut.length === 0 &&
    t.c.sira.indexOf("kaydet:Asistan:hata:reddedildi") !== -1, js([r, t.c.sira]));

  /* ---------------- 2) yazma eylemi köprünün düzenleme izni kapalıyken ---------------- */
  t.c.sira = []; t.c.call = [];
  r = await t.KA._aracCalistir("suflo_marker_ekle", { markerlar: [{ saniye: 3, ad: "Giriş" }] });
  ok("yazma eylemi köprünün 'Düzenlemeye izin ver'i kapalıyken çalışır (onay kartı yok, aynı yürütücü KS_addMarkers)",
    duzenleme.checked === false && r.ok === true && t.c.call.some(function (x) { return x[0] === "KS_addMarkers"; }) && t.c.sira.indexOf("onay") === -1, js([r, t.c.sira]));
  r = await t.KA._aracCalistir("suflo_marker_ekle", { markerlar: [{ saniye: -1 }] });
  ok("geçersiz bağımsız değişken: doğrulamada durur, yürütülmez, etkinlikte gecersiz", r.ok === false && r.hata === "gecersiz" && /must be >= 0/.test(r.mesaj));
  r = await t.KA._aracCalistir("execute_extendscript", { code: "x" });
  ok("bilinmeyen eylem: bilinmeyen_eylem, etkinlikte '?'", r.hata === "bilinmeyen_eylem" && t.KO._etkinlik().slice(-1)[0].ad === "?");

  /* ---------------- 3) Pro: hak yok → pro_gerekli + tek pencere; hak var → deneme kurulur ---------------- */
  var tf = kur({ pro: false, hak: 0 });
  r = await tf.KA._aracCalistir("suflo_sessizlik_analiz", {});
  var r2 = await tf.KA._aracCalistir("suflo_sessizlik_analiz", {});
  ok("ücretsiz, hak yok: pro_gerekli (köprünün iletisi), yürütülmez", r.ok === false && r.hata === "pro_gerekli" && /needs Suflo Pro \(no free trial credits left for 'cut'\)/.test(r.mesaj) &&
    tf.c.yurut.length === 0, js(r));
  ok("ücretsiz, hak yok: aracın normal Pro penceresi bu istekte BİR kez (denemesiz Pro.gate('cut'))", js(tf.c.gate) === js([["cut", "denemesiz"]]) && r2.hata === "pro_gerekli", js(tf.c.gate));
  tf.c.sira = [];
  r = await tf.KA._aracCalistir("suflo_sessizlik_kes", {});
  ok("ücretsiz, hak yok, yıkıcı: kart açılmadan pro_gerekli (köprü gibi erken Pro denetimi)", r.hata === "pro_gerekli" && tf.c.sira.indexOf("onay") === -1, js(tf.c.sira));
  var td = kur({ pro: false, hak: 2 });
  r = await td.KA._aracCalistir("suflo_sessizlik_analiz", {});
  ok("ücretsiz, hak var: yurut'a baglam.deneme = true gider, deneme kurulur (hak modülün başarı dalında düşer)", r.ok === true && td.c.yurut[0][2].deneme === true &&
    js(td.c.baslat) === js(["cut"]) && td.c.harca.length === 0, js([td.c.yurut, td.c.baslat]));

  /* ---------------- 4) gönder: kapı ve deneme hakkı ---------------- */
  function betik(adimlar) {
    return function (body, n) { var a = adimlar[Math.min(n - 1, adimlar.length - 1)]; return a instanceof Error ? Promise.reject(a) : Promise.resolve({ choices: [{ message: a }] }); };
  }
  function cagri(id, ad, a) { return { id: id, type: "function", "function": { name: ad, arguments: JSON.stringify(a || {}) } }; }
  var tg = kur({ pro: false, hak: 3, chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_marker_ekle", { markerlar: [{ saniye: 1 }] })] }, { role: "assistant", content: "1 marker ekledim." }]) });
  tg.el("asistan-girdi").value = "1. saniyeye marker koy";
  await tg.KA.gonder();
  ok("gönder: Pro.gate('asistan', { deneme: true, yeniden }) ile", js(tg.c.gate[0]) === js(["asistan", "deneme"]));
  ok("deneme hakkı: istek başarılı bir yazma eylemiyle bitti → Pro.denemeHarca('asistan') bir kez", js(tg.c.harca) === js(["asistan"]), js(tg.c.harca));
  ok("sohbet: kullanıcı balonu, adım satırı (✓ Marker ekle), yanıt; girdi temizlendi", /1\. saniyeye marker koy/.test(tg.el("asistan-log").textContent) && /✓Marker ekle/.test(tg.el("asistan-log").textContent) &&
    /1 marker ekledim\./.test(tg.el("asistan-log").textContent) && tg.el("asistan-girdi").value === "", tg.el("asistan-log").textContent);
  var tr = kur({ pro: false, hak: 3, chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_baglam", {})] }, { role: "assistant", content: "Sekans X." }]) });
  await tr.KA.gonder("Hangi sekans?");
  ok("okuma sorusu hak harcamaz", tr.c.harca.length === 0 && /Sekans X\./.test(tr.el("asistan-log").textContent));
  var tb = kur({ pro: false, hak: 3, chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_marker_ekle", { markerlar: [{ saniye: -5 }] })] }, { role: "assistant", content: "Olmadı." }]) });
  await tb.KA.gonder("marker");
  ok("başarısız yazma isteği hak harcamaz; adım satırı ✕ ve neden", tb.c.harca.length === 0 && /✕Marker ekle— geçersiz istek/.test(tb.el("asistan-log").textContent), tb.el("asistan-log").textContent);
  var tk = kur({ pro: false, hak: 0, kurulu: false });
  await tk.KA.gonder("bir şey yap");
  ok("ücretsiz ve asistan hakkı yok: kapı geçmez, modele hiçbir şey gitmez", tk.c.chat.length === 0 && tk.c.gate[0][0] === "asistan");

  /* ---------------- 5) sağlayıcı yok; anahtar hiçbir yerde ---------------- */
  var ty = kur({ cfg: null });
  ok("sağlayıcı yok: giriş gizli, Ayarlar › Yapay zekâ düğmesi görünür", ty.el("asistan-giris").hidden === true && ty.el("asistan-saglayici-yok").hidden === false);
  ty.el("asistan-ayar").click();
  ok("ayar düğmesi Ayarlar'ı açar (#grp-ai)", js(ty.c.goster) === js(["settings"]));
  await ty.KA.gonder("merhaba");
  ok("sağlayıcı yokken gönder modele gitmez", ty.c.chat.length === 0);
  var tsag = kur();
  ok("sağlayıcı varken: giriş görünür, gizlilik satırı sağlayıcıyı ve modeli adlandırır (data-i18n-skip)", tsag.el("asistan-giris").hidden === false &&
    /Sağlayıcı: Groq · llama-3\.3-70b-versatile/.test(tsag.el("asistan-gizlilik").textContent) && tsag.el("asistan-gizlilik").children[0].hasAttribute("data-i18n-skip"), tsag.el("asistan-gizlilik").textContent);
  var tol = kur({ cfg: { saglayici: "ollama", ad: "Ollama", model: "qwen3", key: "", yerel: true } });
  ok("Ollama: hiçbir şeyin bilgisayardan çıkmadığı söylenir", /bu bilgisayarda çalışıyor, hiçbir şey bilgisayarından çıkmaz/.test(tol.el("asistan-gizlilik").textContent));
  var ANAHTAR = "gsk_GIZLIANAHTAR1234567890";
  var tan = kur({ chat: function () { var e = new Error("Groq hata verdi (HTTP 400): bad request for key " + ANAHTAR); e.sinif = "diger"; return Promise.reject(e); } });
  await tan.KA.gonder("dene");
  ok("anahtar DOM'da, etkinlikte ve günlükte yok (hata metni temizlenir)", domMetni(tan.dom).indexOf(ANAHTAR) === -1 && /\*\*\*/.test(tan.el("asistan-log").textContent) &&
    tan.c.log.join(" ").indexOf(ANAHTAR) === -1 && js(tan.KO._etkinlik()).indexOf(ANAHTAR) === -1, tan.el("asistan-log").textContent);

  // tur ortasında kota: sağlayıcının Türkçe iletisi, geçmiş korunur
  var kota = "Groq ücretsiz kotası doldu; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç.";
  var ek = new Error(kota); ek.sinif = "kota";
  var tq = kur({ chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_baglam", {})] }, ek]) });
  await tq.KA.gonder("bağlam");
  ok("kota hatası: sağlayıcının Türkçe iletisi gösterilir, geçmiş (yapılan adımlar dahil) bellekte kalır", tq.el("asistan-log").textContent.indexOf(kota) !== -1 &&
    tq.KA._gecmis().some(function (m) { return m.role === "tool"; }) && tq.KA._gecmis()[0].content === "bağlam", js(tq.KA._gecmis()));

  /* ---------------- 6) XSS ve kullanıcı metni ---------------- */
  var zararli = "<img src=x onerror=alert(1)> Ayşe'nin videosu";
  var tx = kur({ chat: betik([{ role: "assistant", content: "<b>kalın</b> " + zararli }]) });
  Elem.innerHtmlYazildi = 0;
  await tx.KA.gonder(zararli);
  var balonlar = sec(tx.dom.body, ".asistan-balon");
  ok("kullanıcı ve model metni textContent (HTML olmaz), data-i18n-skip altında; innerHTML yazılmaz", balonlar.length === 2 && balonlar[0].textContent === zararli &&
    balonlar[1].textContent === "<b>kalın</b> " + zararli && balonlar.every(function (b) { return b.hasAttribute("data-i18n-skip") && b.children.length === 0; }) && !Elem.innerHtmlYazildi &&
    !/innerHTML|insertAdjacentHTML|outerHTML/.test(oku("js/asistan-panel.js").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")), js(balonlar.map(function (b) { return b.textContent; })));

  /* ---------------- 7) After Effects ---------------- */
  var ta = kur({ ae: true, chat: function () { throw new Error("çağrılmamalı"); } });
  await ta.KA.gonder("merhaba");
  ok("After Effects: kart gizli, gönder hiçbir şey yapmaz", ta.el("grp-asistan").hidden === true && ta.c.chat.length === 0);
  ok("After Effects: kart data-yalniz-premiere (CSS gizler) ve AE'de tüm Yapay Zekâ sekmesi zaten gizli", /id="grp-asistan" data-yalniz-premiere/.test(HTML) &&
    /body\.host-ae \[data-yalniz-premiere\]/.test(oku("css/style.css")) && /var AE_SEKMELERI = \["captions", "settings"\];/.test(oku("js/ae-panel.js")));

  /* ---------------- 8) uzun altyazı işi: beklenir, Durdur ile bırakılır ---------------- */
  var tl = kur();
  r = await tl.KA._aracCalistir("suflo_altyazi_olustur", { kapsam: "clip", dil: "tr" });
  ok("suflo_altyazi_olustur: iş kimliği dönünce yapıştırıcı işi bekler, modele SON durum döner (yoklama turu yok)", r.ok === true && r.sonuc.durum === "bitti" &&
    r.sonuc.sonuc && r.sonuc.sonuc.satir === 12 && /^is_/.test(r.sonuc.is), js(r));
  ok("etkinlik: uzun iş bitince tek satır (ok)", tl.KO._etkinlik().filter(function (k) { return k.ad === "suflo_altyazi_olustur"; }).length === 1);
  var tlh = kur({ mcpOlustur: function (a, g) { return new Promise(function (res) { g.basladi(); setTimeout(function () { res({ ok: false, hata: "model_yok", mesaj: "No model" }); }, 30); }); } });
  r = await tlh.KA._aracCalistir("suflo_altyazi_olustur", {});
  ok("uzun iş hata ile biterse: işin kodu ve mesajı (başarı sayılmaz)", r.ok === false && r.hata === "model_yok" && /failed: No model/.test(r.mesaj), js(r));
  var tli = kur({
    mcpOlustur: function (a, g) { return new Promise(function () { g.basladi(); }); },
    chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_altyazi_olustur", {})] }, { role: "assistant", content: "x" }])
  });
  var pg = tli.KA.gonder("altyazı");
  await bekle(80);
  var surerken = tli.el("asistan-durum").textContent, durdurGorunur = !tli.el("asistan-durdur").hidden;
  tli.el("asistan-durdur").click();
  await pg;
  ok("uzun iş sürerken ilerleme metni ve Durdur görünür; Durdur beklemeyi bırakır, model yeniden çağrılmaz", /^Altyazı oluşturuluyor… 0:0\d$/.test(surerken) && durdurGorunur &&
    tli.c.chat.length === 1 && /Durduruldu\./.test(tli.el("asistan-log").textContent) && tli.KA.calisiyorMu() === false &&
    /Altyazı sekmesinde sürüyor/.test(tli.el("asistan-log").textContent), js([surerken, tli.c.chat.length, tli.el("asistan-log").textContent]));

  /* ---------------- 9) meşgul Premiere, iki onay kartı yarışı, köprü anahtarları ---------------- */
  var tm2 = kur({ mesgul: true });
  r = await tm2.KA._aracCalistir("suflo_marker_ekle", { markerlar: [{ saniye: 1 }] });
  ok("Premiere meşgul: yazma eylemi bekler, süre dolunca premiere_mesgul, yürütülmez", r.hata === "premiere_mesgul" && tm2.c.yurut.length === 0, js(r));
  r = await tm2.KA._aracCalistir("suflo_baglam", {});
  ok("Premiere meşgulken okuma eylemi beklemez (köprü gibi)", r.ok === true);

  var tc = kur();
  var kopru = tc.KO._onayIste("suflo_hiz_rampasi", {}, "Hız rampası uygula", 5000);
  r = await tc.KA._aracCalistir("suflo_sessizlik_kes", {});
  ok("köprünün kartı beklerken asistanın yıkıcı eylemi kartı DEĞİŞTİRMEZ: onay_bekliyor, kart köprünün özetiyle kalır", r.hata === "onay_bekliyor" &&
    tc.el("mcp-onay-ozet").textContent === "Hız rampası uygula" && !tc.el("mcp-onay-kart").hidden && tc.c.yurut.length === 0, js(r));
  await bekle(850); tc.el("mcp-reddet").click(); await kopru;
  p = tc.KA._aracCalistir("suflo_sessizlik_kes", {});
  await bekle(20);
  ok("asistanın kartı açıkken köprü sunucusu kartı dolu görür (onayMesgul → 409 onay_bekliyor)", /onayMesgul: function \(\) \{ return !!bekleyenOnay; \}/.test(oku("js/otomasyon-panel.js")) &&
    /if \(onayGerek && \(onaySahibi \|\| kartDolu\)\)/.test(oku("js/otomasyon-sunucu.js")) && tc.KO.onayBekliyorMu() === true);
  tc.el("mcp-duzenleme").checked = true; tc.el("mcp-duzenleme").dispatch("change");
  tc.el("mcp-duzenleme").checked = false; tc.el("mcp-duzenleme").dispatch("change");
  ok("köprünün 'Düzenlemeye izin ver'ini kapatmak asistanın kartını kapatmaz", !tc.el("mcp-onay-kart").hidden);
  tc.KO.onayKapat();
  r = await p;
  ok("onayKapat yalnız asistanın kartını Reddet sayar", r.hata === "reddedildi");
  var kopru2 = tc.KO._onayIste("suflo_hiz_rampasi", {}, "Hız rampası uygula", 5000), kv = "bekliyor";
  kopru2.then(function (v) { kv = v; });
  tc.KO.onayKapat();
  await bekle(10);
  ok("onayKapat köprünün kartına dokunmaz (Durdur köprünün isteğini reddetmez)", kv === "bekliyor" && !tc.el("mcp-onay-kart").hidden);
  await bekle(850); tc.el("mcp-reddet").click(); await kopru2;

  // Durdur onay beklerken: asistanın kartı kapanır, sonuç durduruldu
  var tdo = kur({ chat: betik([{ role: "assistant", content: "", tool_calls: [cagri("1", "suflo_sessizlik_kes", {})] }, { role: "assistant", content: "x" }]) });
  var pd = tdo.KA.gonder("kes");
  await bekle(40);
  var acikti = !tdo.el("mcp-onay-kart").hidden;
  tdo.KA.durdur();
  await pd;
  ok("onay beklerken Durdur: kart kapanır, yürütülmez, sohbet 'Durduruldu'", acikti && tdo.el("mcp-onay-kart").hidden && tdo.c.yurut.length === 0 && /Durduruldu\./.test(tdo.el("asistan-log").textContent));

  /* ---------------- 10) klavye, örnekler, temizle ---------------- */
  var tk2 = kur({ chat: betik([{ role: "assistant", content: "ok" }]) });
  var gi = tk2.el("asistan-girdi");
  gi.value = "satır";
  var ev = gi.dispatch("keydown", { key: "Enter", shiftKey: true });
  ok("Shift+Enter göndermez (yeni satır)", !ev.engellendi && tk2.c.chat.length === 0);
  ev = gi.dispatch("keydown", { key: "Enter", shiftKey: false });
  await bekle(20);
  ok("Enter gönderir", ev.engellendi === true && tk2.c.chat.length === 1);
  var cipler = sec(tk2.dom.body, "#asistan-ornekler .asistan-cip");
  cipler[0].click();
  ok("4 örnek çip (düğme, klavyeyle erişilir); tıklayınca girdiye yazar, göndermez", cipler.length === 4 && cipler.every(function (b) { return b.tagName === "BUTTON" && b.getAttribute("type") === "button"; }) &&
    gi.value === "Seçili klibe Türkçe altyazı oluştur" && tk2.c.chat.length === 1, js(cipler.map(function (b) { return b.textContent; })));
  tk2.el("asistan-temizle").click();
  ok("Sohbeti temizle: günlük ve bellekteki geçmiş silinir", tk2.el("asistan-log").textContent === "" && tk2.KA._gecmis().length === 0);
  var src = oku("js/asistan-panel.js");
  ok("sohbet yalnız bellekte: dosya / localStorage / ayar yazımı yok", !/localStorage|sessionStorage|writeFileSync|saveSettings|K\.fs/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
  ok("örnekler yapılabilir işler: altyazı oluştur, sessizlik bul + kes, bölüm marker'ı, görünümle stilli altyazı (eylemler kayıtta)",
    ["suflo_altyazi_olustur", "suflo_sessizlik_analiz", "suflo_sessizlik_kes", "suflo_altyazi_oku", "suflo_marker_ekle", "suflo_gorunum_sec", "suflo_stilli_altyazi_ekle"].every(function (a) { return !!t.O.eylem(a); }) &&
    !!require(path.join(KOK, "js", "altyazi-efekt.js")).GORUNUMLER.filter(function (g) { return g.ad === "Vurucu"; }).length);

  /* ---------------- 11) yeni yürütücüler ---------------- */
  var tv = kur();
  r = await tv.KA._aracCalistir("suflo_gorunumler", {});
  var gl = r.sonuc && r.sonuc.gorunumler;
  ok("suflo_gorunumler: id / ad / kategori; yeni koleksiyon 'yeni' (Yeni) ve yalniz_pro; 'AutoCaptions' kelimesi çıktıda yok",
    gl && gl.length > 40 && gl.every(function (g) { return /^[a-z0-9-]+$/.test(g.id) && g.ad && g.kategori; }) && gl.some(function (g) { return g.kategori === "yeni" && g.kategori_adi === "Yeni" && g.yalniz_pro; }) &&
    !/autocaptions/i.test(js(r)), js(r).slice(0, 300));
  r = await tv.KA._aracCalistir("suflo_gorunum_sec", { id: "vurucu" });
  ok("suflo_gorunum_sec: çipin işlevi (KCaptions.gorunumUygula) çağrılır", r.ok === true && tv.c.sira.indexOf("gorunum:vurucu") !== -1);
  r = await tv.KA._aracCalistir("suflo_gorunum_sec", { id: "yok-boyle" });
  ok("suflo_gorunum_sec: bilinmeyen id hata, çip işlevi çağrılmaz", r.ok === false && r.hata === "bilinmeyen_gorunum" && tv.c.sira.indexOf("gorunum:yok-boyle") === -1);

  r = await tv.KA._aracCalistir("suflo_sekme_ac", { sekme: "mcp" });
  ok("suflo_sekme_ac: var olan sekme açılır", r.ok === true && tv.c.goster.indexOf("mcp") !== -1, js(r));
  r = await tv.KA._aracCalistir("suflo_sekme_ac", { sekme: "settings" });
  ok("suflo_sekme_ac: Ayarlar açılamaz (şemada yok)", r.ok === false && r.hata === "gecersiz");

  /* ---------------- 11b) captions.js: stilli katman yolu (gerçek işlev gövdeleri) ---------------- */
  var capSrc = oku("js/captions.js");
  function govdeC(imza) { var i = capSrc.indexOf(imza); if (i < 0) throw new Error("yok: " + imza); return capSrc.slice(i, capSrc.indexOf("\n  }\n", i) + 4); }
  function stilli(d) {
    var kayit = [];
    var f = new Function("Pro", "K", "el", "d", "kayit",
      "var segments = d.segs || [{ start: 0, end: 1, text: 'a' }], katmanIptal = null, katmanHazirlaniyor = false, secilenMogrt = d.mogrt || null, secilenMotorStili = d.motor === undefined ? 'efekt' : d.motor;\n" +
      "var EFEKT = 'efekt', sonKatman = null, sonKatmanHata = null;\n" +
      "function autoCaptionsIcerigi() { return !!d.yeni; }\n" +
      "async function apply(stilIle, sec) { kayit.push(['apply', stilIle, !!(sec && sec.mcp)]); if (d.apply) return d.apply(function (k) { sonKatman = k; }, function (e) { sonKatmanHata = e; }); return { stil: true }; }\n" +
      govdeC("async function mcpStilliEkle(") + "\nreturn mcpStilliEkle;")(
      d.Pro, { hataYardimi: function (e) { return e.message; } }, function (id) { return d.dom && d.dom[id] || null; }, d, kayit);
    return f().then(function (r) { return { r: r, kayit: kayit }; });
  }
  var proU = { izinVar: function () { return { ok: true, deneme: false }; } }, proYok = { izinVar: function (f) { return { ok: f !== "yeniEfekt" }; } };
  var s1 = await stilli({ Pro: proU, apply: function (yerles) { yerles({ iz: "V3", satir: 12, yeniIz: true, filigran: false, yerel: false }); return { stil: true, efekt: true }; } });
  ok("mcpStilliEkle: Uygula'nın stilli yolu (apply(true, { mcp })); sonuç satır / iz / yeni iz, dosya yolu yok", s1.r.ok === true && s1.r.iz === "V3" && s1.r.satir === 12 && s1.r.yeni_iz === true &&
    js(s1.kayit) === js([["apply", true, true]]) && !/path|\//.test(js(s1.r)), js(s1));
  var s2 = await stilli({ Pro: proYok, yeni: true });
  ok("mcpStilliEkle: yeni koleksiyon görünümü, Pro yok → pro_gerekli (denemesiz; pencereyi overlayUygula'nın kendi kapısı açar)", s2.r.ok === false && s2.r.hata === "pro_gerekli" && /New collection/.test(s2.r.mesaj) && !/autocaptions/i.test(s2.r.mesaj), js(s2.r));
  var s3 = await stilli({ Pro: proU, apply: function (y, hata) { var e = new Error("İptal edildi"); e.iptal = true; hata(e); return { stil: true }; } });
  ok("mcpStilliEkle: render İptal'i → hata 'iptal', timeline değişmedi", s3.r.hata === "iptal" && /not changed/.test(s3.r.mesaj));
  var s4 = await stilli({ Pro: proU, mogrt: { path: "x.mogrt" } });
  ok("mcpStilliEkle: Premiere şablonu seçiliyse eklenmez (ayrı 'mogrt' kapısı), apply çağrılmaz", s4.r.hata === "sablon_secili" && s4.kayit.length === 0);
  var s5 = await stilli({ Pro: proU, apply: function () { return { ok: false, kod: "kalite_onayi", mesaj: "2 critical" }; } });
  ok("mcpStilliEkle: apply'ın nedeni (kalite_onayi) aynen döner", s5.r.hata === "kalite_onayi");
  var s6 = await stilli({ Pro: proU, motor: "" });
  ok("mcpStilliEkle: görünüm seçili değilse gorunum_yok", s6.r.hata === "gorunum_yok" && s6.kayit.length === 0);
  // apply: köprü / asistan stilli yolda kalite uyarısının "yine de" ikinci tıkını kuramaz ve geçemez
  var apl = new Function("Pro", "K", "KApp", "el", "kayit",
    "var segments = [{ start: 0, end: 1, text: 'a' }], ornekBelge = null, ornekSekansId = '', belgeKesimAdi = null, belgeSekansId = '', shortsYuklenen = false;\n" +
    "var uygulananSekans = {}, onayBekleyen = null, kaliteOnayBekleyen = '', secilenMogrt = null, secilenMotorStili = 'efekt';\n" +
    "function qualityReport() { return { bad: 2 }; } function uygulaEtiketiniSifirla() {} function status() {}\n" +
    "async function overlayUygula() { kayit.push('overlay'); } function mogrtStiliniUygula() { kayit.push('mogrt'); }\n" +
    govdeC("async function apply(") + "\nreturn apply;");
  var akay = [], aT = [];
  var applyF = apl({}, {}, { ctx: function () { return { sequenceId: "s1" }; }, toast: function (m) { aT.push(m); } }, function () { return { classList: { add: function () {} } }; }, akay);
  var a1 = await applyF(true, { mcp: true }), a2 = await applyF(true, { mcp: true });
  ok("apply(true, { mcp }): kritik sorunda iki çağrı da kalite_onayi, stilli katman hiç çizilmez (eskiden ikinci çağrı geçerdi)",
    a1.kod === "kalite_onayi" && a2.kod === "kalite_onayi" && akay.length === 0 && aT.every(function (m) { return !/zaten altyazı uygulandı/.test(m); }), js([a1, a2, akay, aT]));
  var a3 = await applyF(true), a4 = await applyF(true);
  ok("panelde (mcp yok) iki tıklık uyarı aynen: ilk tık uyarır, ikinci tık uygular", a3.kod === "kalite_onayi" && akay.length === 1 && akay[0] === "overlay" && a4 && a4.stil === true, js([a3, a4, akay]));

  /* ---------------- 12) paket, sıra, çeviri, CSS ---------------- */
  var sira = ["js/captions.js", "js/otomasyon.js", "js/otomasyon-panel.js", "js/asistan-cekirdek.js", "js/asistan-panel.js", "js/app.js"].map(function (f) { return HTML.indexOf('<script src="' + f + '"></script>'); });
  ok("index.html betik sırası: captions → otomasyon → otomasyon-panel → asistan-cekirdek → asistan-panel → app", sira.every(function (x, i) { return x > 0 && (i === 0 || x > sira[i - 1]); }), sira.join(","));
  ok("app.js kartı kurar; verify-release iki dosyayı zorunlu tutar", /KAsistan\.init\(\)/.test(oku("js/app.js")) && /js\/asistan-cekirdek\\\.js\$/.test(oku("tools/verify-release.ps1")) &&
    /js\/asistan-panel\\\.js\$/.test(oku("tools/verify-release.ps1")));
  ok("kart Yapay Zekâ sekmesinin en üstünde (köprü kartından önce)", HTML.indexOf('id="grp-asistan"') > HTML.indexOf('id="tab-mcp"') && HTML.indexOf('id="grp-asistan"') < HTML.indexOf('id="grp-mcp"'));
  var kap = require(path.join(KOK, "tools", "i18n-coverage.js")).rapor();
  var eksik = kap.js.eksik.filter(function (x) { return /asistan/.test(x.file); });
  ok("İngilizce: index.html %100, asistan dosyalarındaki her Türkçe metin çevrili", kap.html.yuzde === 100 && eksik.length === 0, js(eksik.map(function (x) { return x.text; })) + " " + kap.html.yuzde);
  var I = require(path.join(KOK, "js", "i18n.js"));
  I.setDictionary(require(path.join(KOK, "i18n", "en.js")));
  ok("İngilizce: adım satırları, notlar ve onay bildirimi", I.translate("Stilli altyazı ekle") === "Add styled captions" && I.translate("— onaylanmadı") === "— not approved" &&
    I.translate("Suflo Asistan onay bekliyor: Sessizlikleri kes (kopyada)") === "Suflo Assistant is waiting for approval: Cut silences (on a copy)" &&
    I.translate("Altyazı oluşturuluyor… 1:05") === "Generating captions… 1:05" && I.translate("Suflo Asistan: yazarak kurgu") === "Suflo Assistant: edit by typing" &&
    I.translate("Adım sınırına ulaşıldı (istek başına en çok 8 model turu, 12 araç çağrısı); iş yarım kalmış olabilir. İsteği daha küçük parçalara bölerek yeniden dene.").indexOf("Step limit reached") === 0);
  var css = oku("css/style.css").replace(/\/\*[\s\S]*?\*\//g, ""), kurallar = [], m, re = /([^{}]+)\{([^{}]*)\}/g;
  while ((m = re.exec(css))) if (/asistan/.test(m[1])) kurallar.push({ secici: m[1].trim(), govde: m[2] });
  var sorun = kurallar.filter(function (k) { return /(^|[;\s])(row-|column-)?gap:/.test(k.govde) || /overflow-wrap:\s*anywhere/.test(k.govde) || /:focus-visible/.test(k.secici); });
  ok("CSS (CEF 74): asistan kurallarında flex gap, overflow-wrap:anywhere, :focus-visible yok; dar panelde kırılan metin ve box-sizing",
    kurallar.length >= 15 && sorun.length === 0 && /\.asistan-girdi \{[^}]*width: 100%[^}]*box-sizing: border-box/.test(css) && /\.asistan-balon \{[^}]*word-break: break-word/.test(css), kurallar.length + " " + js(sorun));
  ok("CEF 74 / ES5: asistan-panel.js'te ?. ?? => let const async class yok", !/\?\.|\?\?|=>|\blet\s|\bconst\s|\basync\s|\bclass\s/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
  ok("Araç ara: Suflo Asistan girdisi (Yapay Zekâ sekmesi, Pro 'asistan')", (function () {
    var AA = require(path.join(KOK, "js", "arac-ara.js"));
    var k = AA.kayitKur([{ tab: "mcp", ad: "Yapay Zekâ", alt: "", pro: true }], { mevcut: function () { return true; } });
    var x = k.filter(function (o) { return o.id === "eylem:asistan"; })[0];
    var bul = AA.ara(k, "asistan", {});
    return !!x && x.pro === "asistan" && x.tab === "mcp" && bul.length > 0 && bul[0].oge.id === "eylem:asistan";
  })());

  console.log(gecen + "/" + toplam + " gecti");
  process.exit(gecen === toplam ? 0 : 1);
}
main().catch(function (e) { console.log("FAIL istisna " + (e && e.stack || e)); process.exit(1); });
