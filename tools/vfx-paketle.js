#!/usr/bin/env node
/*
 * Suflo — VFX paketleyici (ücretsiz VFX kütüphanesi, Make Big Films efektleri, izinle)
 *
 *   node tools/vfx-paketle.js <kaynak klasörü> [çıkış klasörü=dist/vfx-cdn/v1] [--yeniden] [--ffmpeg <yol>]
 *
 * Kaynak klasördeki .zip (içinde bir-iki .mov, bazen tanıtım PDF'i) ve .mov dosyalarını okur. Her .mov için:
 *   - ffprobe ile süre, boyut, piksel biçimi (alfa) okunur;
 *   - saydamlık SİYAH zemine bindirilir (efektler Premiere'de Screen / Ekran karışımıyla kullanılır), en çok
 *     1920×1080'e (oran korunur, çift boyut) küçültülür, kare hızı kaynaktaki gibi kalır; H.264 yuv420p,
 *     -crf 21 -preset slow -movflags +faststart, ses yok → media/<id>.mp4;
 *   - previews/<id>.webp (480×270 kapak, en parlak karede ya da %35'te; siyah ilk kare değil) ve
 *     previews/<id>.webm (VP9, 480×270, 12 fps, tepe çevresinde en çok 4 sn).
 * catalog.json, .htaccess ve YUKLEME.txt (Hostinger hPanel'e yükleme adımları) yazılır, sonunda özet tablo basılır.
 * Yeniden çalıştırmada kaynağının boyutu + değişiklik zamanı aynı ve çıktıları yerinde olan öğeler atlanır
 * (.paketle-durum.json); --yeniden hepsini baştan üretir.
 *
 * Kaynak dosyalar (~7 GB ProRes 4444) repoya girmez (.gitignore: vfx-kaynak/, dist/). Bağımlılık yok: Node + ffmpeg.
 * Saf işlevler (adBilgisi, kategoriBul, olcek, ...) testler için dışa açık: tests/test-vfx-paketle.js.
 */
"use strict";
var fs = require("fs");
var os = require("os");
var path = require("path");
var cp = require("child_process");
var crypto = require("crypto");

var KAYNAK_AD = "Make Big Films";
var KAYNAK_URL = "https://www.makebigfilms.com";
var CDN_ADRES = "https://assets.suflo.app/vfx/v1/catalog.json";
var DURUM_DOSYASI = ".paketle-durum.json";
var KATEGORI_SIRASI = ["Patlama", "Toz", "Duman", "Kıvılcım", "Ateş", "Namlu ateşi", "Diğer"];
var EN_GENIS = 1920, EN_YUKSEK = 1080;
var ONIZ_G = 480, ONIZ_Y = 270;

/* ---------------- Saf işlevler ---------------- */

function sluga(s) {
  return String(s || "").toLowerCase()
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-").slice(0, 60).replace(/-+$/g, "");
}

function kelimeler(dosyaAdi) {
  // Windows yolu Linux'ta da (ve tersi) ayrılsın: iki ayırıcı da
  var ad = String(dosyaAdi || "").replace(/^.*[\\\/]/, "").replace(/\.[^.]+$/, "");
  return ad.split(/[\s_\-.]+/).filter(Boolean);
}

function buyukHarf(k) {
  if (/^\d+$/.test(k)) return k;
  return k.charAt(0).toUpperCase() + k.slice(1).toLowerCase();
}

// Kategori adın kelimelerinden. Silah dosyaları ("01-Gun-Front-Smoke") önce: dumanları da namlu ateşinin parçası.
// "Dust-Explosion" bir toz patlaması: toz, patlamadan önce bakılır (yoksa Toz kategorisi hep boş kalırdı).
function kategoriBul(dosyaAdi) {
  var s = " " + kelimeler(dosyaAdi).join(" ").toLowerCase() + " ";
  if (/\s(gun|guns|rifle|shotgun|pistol|smg|muzzle)\s/.test(s)) return "Namlu ateşi";
  if (/\sdust\s/.test(s)) return "Toz";
  if (/\sexplosions?\s/.test(s)) return "Patlama";
  if (/\ssmoke\s/.test(s)) return "Duman";
  if (/\ssparks?\s/.test(s)) return "Kıvılcım";
  if (/\sfire\s/.test(s)) return "Ateş";
  return "Diğer";
}

/*
 * "Ultimate-Explosion-01" → "Ultimate Explosion 01"; "01-Gun-Front-Smoke" → "Gun Front 01 · Smoke"
 * (silah dosyalarında baştaki numara adın sonuna, "Smoke" eki " · Smoke" olarak). id = adın slug'ı.
 */
function adBilgisi(dosyaAdi) {
  var k = kelimeler(dosyaAdi);
  var kategori = kategoriBul(dosyaAdi);
  var ek = "";
  if (kategori === "Namlu ateşi") {
    var no = "";
    if (k.length > 1 && /^\d+$/.test(k[0])) no = k.shift();
    if (k.length > 1 && /^smoke$/i.test(k[k.length - 1])) { k.pop(); ek = "Smoke"; }
    if (no) k.push(no);
  }
  var ad = k.map(buyukHarf).join(" ") || "VFX";
  if (ek) ad += " · " + ek;
  var id = sluga(ad.replace(/·/g, " ")) || "vfx";
  return { id: id, ad: ad.slice(0, 80), kategori: kategori };
}

// En çok 1920×1080, oran korunur, iki boyut da çift (H.264 yuv420p ister); küçük kaynak büyütülmez.
function olcek(w, h, enG, enY) {
  enG = enG || EN_GENIS; enY = enY || EN_YUKSEK;
  w = Number(w) || 0; h = Number(h) || 0;
  if (!(w > 0 && h > 0)) return { w: 0, h: 0 };
  var f = Math.min(1, enG / w, enY / h);
  var g = Math.max(2, Math.round(w * f / 2) * 2), y = Math.max(2, Math.round(h * f / 2) * 2);
  if (g > enG) g = enG - (enG % 2);
  if (y > enY) y = enY - (enY % 2);
  return { w: g, h: y };
}

function siraKarsilastir(a, b) {
  var ka = KATEGORI_SIRASI.indexOf(a.kategori), kb = KATEGORI_SIRASI.indexOf(b.kategori);
  if (ka !== kb) return ka - kb;
  var x = a.ad.toLowerCase(), y = b.ad.toLowerCase();
  if (x !== y) return x < y ? -1 : 1;
  return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
}

// Tekrarlanan id'ye -2, -3 eki (sıra kaynak yoluna göre: her çalıştırmada aynı)
function benzersizId(id, kullanilan) {
  var aday = id, n = 2;
  while (kullanilan[aday]) { aday = (id.slice(0, 56) + "-" + n).replace(/-{2,}/g, "-"); n++; }
  kullanilan[aday] = true;
  return aday;
}

function boyutMetni(b) {
  b = Number(b) || 0;
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
  if (b >= 1048576) return (b / 1048576).toFixed(1) + " MB";
  return Math.max(1, Math.round(b / 1024)) + " KB";
}

function sureMetni(s) { return (Number(s) || 0).toFixed(1) + " sn"; }

// "24000/1001" → 23.976; geçersizse 0
function kareHizi(r) {
  var m = /^(\d+)(?:\/(\d+))?$/.exec(String(r || ""));
  if (!m) return 0;
  var p = Number(m[1]), q = m[2] ? Number(m[2]) : 1;
  return q > 0 ? p / q : 0;
}

// signalstats çıktısı: "pts_time:1.25" ve "lavfi.signalstats.YAVG=83.2" satırları → [{ t, y }]
function parlaklikOku(metin) {
  var out = [], t = null;
  String(metin || "").split(/\r?\n/).forEach(function (s) {
    var a = /pts_time:\s*(-?[\d.]+)/.exec(s);
    if (a) t = Number(a[1]);
    var b = /lavfi\.signalstats\.YAVG=([\d.]+)/.exec(s);
    if (b && t !== null) { out.push({ t: t, y: Number(b[1]) }); t = null; }
  });
  return out;
}

// Kapak zamanı: en parlak kare; hepsi neredeyse siyahsa (YAVG < 20, sınırlı aralıkta siyah 16) %35
function tepeZamani(olcumler, sure) {
  var en = null;
  (olcumler || []).forEach(function (o) { if (!en || o.y > en.y) en = o; });
  var t = en && en.y >= 20 ? en.t : (Number(sure) || 0) * 0.35;
  return Math.max(0, Math.min(t, Math.max(0, (Number(sure) || 0) - 0.05)));
}

// Hareketli önizleme penceresi: tepeden 1.5 sn önce başlar, en çok 4 sn, klibin içinde kalır
function onizlemePenceresi(tepe, sure) {
  sure = Number(sure) || 0;
  var uz = Math.min(4, sure);
  var bas = Math.max(0, Math.min((Number(tepe) || 0) - 1.5, sure - uz));
  return { bas: Math.round(bas * 1000) / 1000, uz: Math.round(uz * 1000) / 1000 };
}

/* ---------------- Dosya ve süreç yardımcıları ---------------- */

function sil(p) {
  try {
    if (fs.rmSync) fs.rmSync(p, { recursive: true, force: true });
    else if (fs.existsSync(p)) {
      if (fs.statSync(p).isDirectory()) {
        fs.readdirSync(p).forEach(function (f) { sil(path.join(p, f)); });
        fs.rmdirSync(p);
      } else fs.unlinkSync(p);
    }
  } catch (e) {}
}

// Ctrl+C: ffmpeg aynı süreç grubunda ölür; spawnSync dönünce iş durdurulur, geçici dosyalar finally'de silinir
var kesildi = false;
function kesintiHatasi() { var e = new Error("Kullanıcı durdurdu (Ctrl+C)."); e.kesinti = true; return e; }

function calistir(komut, argv, secenek) {
  secenek = secenek || {};
  if (kesildi) throw kesintiHatasi();
  var r = cp.spawnSync(komut, argv, {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    timeout: secenek.timeout || 0, cwd: secenek.cwd
  });
  if (kesildi || r.signal === "SIGINT" || r.signal === "SIGTERM") { kesildi = true; throw kesintiHatasi(); }
  return { kod: r.error ? -1 : r.status, cikti: String(r.stdout || ""), hata: String(r.stderr || "") + (r.error ? String(r.error) : "") };
}

function sha256Dosya(p) {
  var h = crypto.createHash("sha256");
  var fd = fs.openSync(p, "r"), buf = Buffer.alloc(4 * 1024 * 1024), n;
  try {
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(n === buf.length ? buf : buf.slice(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest("hex");
}

function movBul(dizin, derinlik) {
  var out = [];
  if (derinlik < 0) return out;
  var adlar = [];
  try { adlar = fs.readdirSync(dizin); } catch (e) { return out; }
  adlar.sort().forEach(function (f) {
    // macOS arşiv artığı (__MACOSX, ._Ad.mov) gerçek video değil
    if (f === "__MACOSX" || f.indexOf("._") === 0) return;
    var tam = path.join(dizin, f), st;
    try { st = fs.statSync(tam); } catch (e1) { return; }
    if (st.isDirectory()) out = out.concat(movBul(tam, derinlik - 1));
    else if (/\.mov$/i.test(f)) out.push(tam);
  });
  return out;
}

// Zip'i geçici klasöre aç: tar (Windows 10+ / macOS bsdtar zip açar) → unzip → (Windows) PowerShell Expand-Archive
function zipAc(zip, hedef) {
  var denemeler = [
    ["tar", ["-xf", zip, "-C", hedef]],
    ["unzip", ["-o", "-qq", zip, "-d", hedef]]
  ];
  if (process.platform === "win32") {
    denemeler.push(["powershell", ["-NoProfile", "-NonInteractive", "-Command",
      "Expand-Archive -LiteralPath '" + zip.replace(/'/g, "''") + "' -DestinationPath '" + hedef.replace(/'/g, "''") + "' -Force"]]);
  }
  var hatalar = [];
  for (var i = 0; i < denemeler.length; i++) {
    var r = calistir(denemeler[i][0], denemeler[i][1]);
    if (r.kod === 0 && movBul(hedef, 6).length) return true;
    hatalar.push(denemeler[i][0] + ": " + (r.hata.split(/\r?\n/).filter(Boolean)[0] || "kod " + r.kod));
    // yarım açılmış dosyalar bir sonraki denemeye karışmasın
    try { fs.readdirSync(hedef).forEach(function (f) { sil(path.join(hedef, f)); }); } catch (e) {}
  }
  throw new Error("Zip açılamadı: " + path.basename(zip) + " (tar, unzip" + (process.platform === "win32" ? ", PowerShell" : "") +
    " denendi; içinde .mov yok ya da araç yok). " + hatalar.join(" | ") +
    " — Çözüm: zip'i elle aç ve .mov dosyalarını kaynak klasöre koy.");
}

function ffprobeOku(ffprobe, dosya) {
  var r = calistir(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries",
    "stream=width,height,pix_fmt,r_frame_rate,avg_frame_rate,codec_name:format=duration", "-of", "json", dosya]);
  if (r.kod !== 0) throw new Error("ffprobe okuyamadı: " + path.basename(dosya) + " — " + r.hata.trim().split(/\r?\n/)[0]);
  var j = JSON.parse(r.cikti || "{}");
  var s = (j.streams || [])[0] || {};
  var sure = Number(j.format && j.format.duration) || 0;
  var fps = kareHizi(s.r_frame_rate) || kareHizi(s.avg_frame_rate) || 24;
  if (fps > 120) fps = kareHizi(s.avg_frame_rate) || 24;
  return {
    genislik: Number(s.width) || 0, yukseklik: Number(s.height) || 0, pixFmt: String(s.pix_fmt || ""),
    alfa: /^(yuva|rgba|bgra|argb|abgr|gbrap|ya)/.test(String(s.pix_fmt || "")), sure: sure,
    fps: fps, fpsMetni: /^\d+(\/\d+)?$/.test(String(s.r_frame_rate || "")) && kareHizi(s.r_frame_rate) <= 120 ? String(s.r_frame_rate) : String(Math.round(fps * 1000) / 1000)
  };
}

function ffmpegYap(ffmpeg, argv, ne) {
  var r = calistir(ffmpeg, ["-hide_banner", "-nostdin", "-y", "-loglevel", "error"].concat(argv));
  if (r.kod !== 0) throw new Error(ne + " başarısız: " + r.hata.trim().split(/\r?\n/).slice(-3).join(" "));
}

function kodla(ffmpeg, kaynak, bilgi, hedef) {
  var o = olcek(bilgi.genislik, bilgi.yukseklik);
  if (!o.w) throw new Error("Video boyutu okunamadı: " + path.basename(kaynak));
  var gecici = hedef + ".part";
  // Saydamlık siyaha: siyah renk kaynağı + düz (straight) alfa ile overlay. Opak kaynakta da aynı sonuç.
  var filtre = "color=c=black:s=" + o.w + "x" + o.h + ":r=" + bilgi.fpsMetni + "[zemin];" +
    "[0:v]scale=" + o.w + ":" + o.h + ":flags=lanczos,format=yuva444p,setsar=1[on];" +
    "[zemin][on]overlay=shortest=1:format=yuv444,format=yuv420p[v]";
  try {
    ffmpegYap(ffmpeg, ["-i", kaynak, "-filter_complex", filtre, "-map", "[v]", "-an", "-sn", "-dn",
      "-map_metadata", "-1", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "21", "-preset", "slow",
      "-movflags", "+faststart", "-f", "mp4", gecici], "H.264 kodlama");
  } catch (e) { sil(gecici); throw e; }
  sil(hedef);
  fs.renameSync(gecici, hedef);
  return o;
}

function tepeBul(ffmpeg, mp4, sure) {
  // Saniyede 4 kare, küçük boy: hızlı. Ölçüm siyaha bindirilmiş çıktıda (saydam bölgeler artık siyah)
  var r = calistir(ffmpeg, ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "info", "-i", mp4, "-an",
    "-vf", "fps=4,scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"]);
  return tepeZamani(parlaklikOku(r.hata + "\n" + r.cikti), sure);
}

function onizlemeFiltresi(ek) {
  return (ek ? ek + "," : "") + "scale=" + ONIZ_G + ":" + ONIZ_Y + ":force_original_aspect_ratio=decrease:flags=lanczos," +
    "pad=" + ONIZ_G + ":" + ONIZ_Y + ":(ow-iw)/2:(oh-ih)/2:black,setsar=1";
}

function onizlemeler(ffmpeg, mp4, sure, webp, webm) {
  var tepe = tepeBul(ffmpeg, mp4, sure);
  try {
    ffmpegYap(ffmpeg, ["-ss", String(tepe), "-i", mp4, "-frames:v", "1", "-vf", onizlemeFiltresi(""),
      "-c:v", "libwebp", "-quality", "80", "-f", "webp", webp + ".part"], "Kapak (webp)");
    sil(webp); fs.renameSync(webp + ".part", webp);
    var p = onizlemePenceresi(tepe, sure);
    ffmpegYap(ffmpeg, ["-ss", String(p.bas), "-t", String(p.uz), "-i", mp4, "-an", "-vf", onizlemeFiltresi("fps=12"),
      "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "42", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1",
      "-pix_fmt", "yuv420p", "-f", "webm", webm + ".part"], "Önizleme (webm)");
    sil(webm); fs.renameSync(webm + ".part", webm);
  } catch (e) { sil(webp + ".part"); sil(webm + ".part"); throw e; }
  return tepe;
}

/* ---------------- Çıktı metinleri ---------------- */

function htaccess() {
  return [
    "Options -Indexes",
    "AddType video/mp4 .mp4",
    "AddType video/webm .webm",
    "AddType image/webp .webp",
    "<IfModule mod_headers.c>",
    "  Header set X-Content-Type-Options \"nosniff\"",
    "  <FilesMatch \"\\.(mp4|webm|webp)$\">",
    "    Header set Cache-Control \"public, max-age=86400, no-transform\"",
    "  </FilesMatch>",
    "  <FilesMatch \"catalog\\.json$\">",
    "    Header set Cache-Control \"no-cache, max-age=0\"",
    "  </FilesMatch>",
    "</IfModule>",
    "<FilesMatch \"^(\\.paketle-durum\\.json|YUKLEME\\.txt)$\">",
    "  Require all denied",
    "</FilesMatch>", ""
  ].join("\n");
}

function yuklemeMetni(katalog, toplamBayt, dosyaSayisi) {
  // BOM: eski Not Defteri de Türkçe harfleri doğru göstersin; satır sonları Windows'taki gibi CRLF
  return "\uFEFF" + [
    "SUFLO VFX KÜTÜPHANESİ — YÜKLEME ADIMLARI",
    "========================================",
    "",
    "Bu klasör (" + katalog.items.length + " efekt), Suflo panelindeki ücretsiz VFX bölümünün içeriği.",
    "Yüklenecek: " + dosyaSayisi + " dosya, toplam " + boyutMetni(toplamBayt) + ".",
    "",
    "1. Hostinger hPanel'e gir: Web siteleri › assets.suflo.app › Dosya Yöneticisi.",
    "2. public_html içinde vfx klasörünü, onun içinde v1 klasörünü aç (yoksa oluştur): public_html/vfx/v1/",
    "3. Bu klasördeki şu dosya ve klasörleri vfx/v1/ içine yükle (klasör yapısı aynı kalsın):",
    "     catalog.json",
    "     .htaccess        (gizli dosya: Dosya Yöneticisi'nde \"gizli dosyaları göster\" açık olsun)",
    "     media/           (efekt videoları, .mp4)",
    "     previews/        (kapak .webp ve hareketli önizleme .webm)",
    "   YUKLEME.txt ve .paketle-durum.json dosyalarını yükleme; yalnız bu bilgisayarda gerekli.",
    "   Büyük dosyalarda Dosya Yöneticisi yavaş kalırsa FTP (FileZilla) kullan; hedef yine vfx/v1/.",
    "4. Tarayıcıda şu adresi aç; JSON metni görünmeli:",
    "     " + CDN_ADRES,
    "   Örnek dosya: https://assets.suflo.app/vfx/v1/" + (katalog.items[0] ? katalog.items[0].dosya : "media/<id>.mp4"),
    "5. Suflo panelinde Kütüphane › VFX bölümünü aç; efektler listelenir.",
    "   Paketi sonradan yenilersen media/ ve previews/ klasörlerini catalog.json ile birlikte yükle:",
    "   panel her dosyayı SHA-256 ile doğrular, katalogla uyuşmayan dosyayı kullanmaz.",
    "",
    "ÖNEMLİ: Bu efektler Make Big Films'in (" + KAYNAK_URL + ", © BIGFILMS, LLC) izniyle yalnız",
    "Suflo içinde dağıtılır. Dosyaları başka bir yerde paylaşma, satma ya da ayrı bir indirme olarak yayınlama.",
    ""
  ].join("\r\n");
}

/* ---------------- Ana akış ---------------- */

function argumanlar(argv) {
  var o = { kaynak: "", cikis: "", yeniden: false, ffmpeg: process.env.FFMPEG || "ffmpeg", ffprobe: process.env.FFPROBE || "" };
  var serbest = [];
  for (var i = 0; i < argv.length; i++) {
    var a = argv[i];
    if (a === "--yeniden") o.yeniden = true;
    else if (a === "--ffmpeg") o.ffmpeg = argv[++i] || o.ffmpeg;
    else if (a === "--ffprobe") o.ffprobe = argv[++i] || "";
    else if (a === "-h" || a === "--help" || a === "--yardim") o.yardim = true;
    else serbest.push(a);
  }
  o.kaynak = serbest[0] || "";
  o.cikis = serbest[1] || path.join(__dirname, "..", "dist", "vfx-cdn", "v1");
  if (!o.ffprobe) {
    // ffmpeg tam yol verildiyse ffprobe aynı klasörde aranır
    var d = path.dirname(o.ffmpeg), ext = path.extname(o.ffmpeg);
    o.ffprobe = d && d !== "." && o.ffmpeg !== "ffmpeg" ? path.join(d, "ffprobe" + ext) : "ffprobe";
  }
  return o;
}

function kaynaklariBul(kok) {
  var out = [];
  fs.readdirSync(kok).sort().forEach(function (f) {
    var tam = path.join(kok, f), st;
    if (f.indexOf("._") === 0) return;
    try { st = fs.statSync(tam); } catch (e) { return; }
    if (st.isFile() && /\.(zip|mov)$/i.test(f)) out.push({ yol: tam, ad: f, tur: /\.zip$/i.test(f) ? "zip" : "mov", boyut: st.size, mtime: Math.round(st.mtimeMs) });
    else if (st.isDirectory()) {
      // Açılmış zip klasörleri: içindeki .mov'lar ayrı kaynak
      movBul(tam, 4).forEach(function (m) {
        var s2 = fs.statSync(m);
        out.push({ yol: m, ad: path.relative(kok, m).replace(/\\/g, "/"), tur: "mov", boyut: s2.size, mtime: Math.round(s2.mtimeMs) });
      });
    }
  });
  return out;
}

function ciktilarYerinde(cikis, item) {
  return [item.dosya, item.onizleme, item.video].every(function (r) {
    try { return fs.statSync(path.join(cikis, r)).size > 0; } catch (e) { return false; }
  }) && fs.statSync(path.join(cikis, item.dosya)).size === item.boyut;
}

function main(argv) {
  var o = argumanlar(argv || process.argv.slice(2));
  if (o.yardim || !o.kaynak) {
    console.log("Kullanım: node tools/vfx-paketle.js <kaynak klasörü> [çıkış klasörü=dist/vfx-cdn/v1] [--yeniden] [--ffmpeg <yol>]");
    return o.yardim ? 0 : 2;
  }
  var kok = path.resolve(o.kaynak), cikis = path.resolve(o.cikis);
  if (!fs.existsSync(kok) || !fs.statSync(kok).isDirectory()) { console.error("Kaynak klasör bulunamadı: " + kok); return 2; }
  var v = calistir(o.ffmpeg, ["-hide_banner", "-encoders"]);
  if (v.kod !== 0) { console.error("ffmpeg çalıştırılamadı (" + o.ffmpeg + "). PATH'e ekle ya da --ffmpeg <yol> ver."); return 2; }
  var eksik = ["libx264", "libvpx-vp9", "libwebp"].filter(function (e) { return !new RegExp("\\s" + e + "\\s").test(v.cikti); });
  if (eksik.length) { console.error("ffmpeg şu kodlayıcılar olmadan derlenmiş: " + eksik.join(", ") + ". Tam (full/GPL) bir ffmpeg kullan."); return 2; }
  if (calistir(o.ffprobe, ["-version"]).kod !== 0) { console.error("ffprobe çalıştırılamadı (" + o.ffprobe + ")."); return 2; }

  fs.mkdirSync(path.join(cikis, "media"), { recursive: true });
  fs.mkdirSync(path.join(cikis, "previews"), { recursive: true });
  var durumYolu = path.join(cikis, DURUM_DOSYASI);
  var durum = { surum: 1, kaynaklar: {} };
  try { var d0 = JSON.parse(fs.readFileSync(durumYolu, "utf8")); if (d0 && d0.kaynaklar) durum = d0; } catch (e) {}

  var kaynaklar = kaynaklariBul(kok);
  if (!kaynaklar.length) { console.error("Kaynak klasörde .zip ya da .mov yok: " + kok); return 2; }
  var kullanilan = {}, items = [], satirlar = [], yeniDurum = { surum: 1, kaynaklar: {} };
  var geciciKok = fs.mkdtempSync(path.join(os.tmpdir(), "suflo-vfx-"));
  function temizle() { sil(geciciKok); }
  function kes() { kesildi = true; }
  process.on("SIGINT", kes);
  var hataSayisi = 0;
  try {
    kaynaklar.forEach(function (k, ki) {
      if (kesildi) throw kesintiHatasi();
      var onceki = durum.kaynaklar[k.ad];
      if (!o.yeniden && onceki && onceki.boyut === k.boyut && onceki.mtime === k.mtime && onceki.items && onceki.items.length &&
          onceki.items.every(function (it) { return !kullanilan[it.id] && ciktilarYerinde(cikis, it); })) {
        onceki.items.forEach(function (it) {
          kullanilan[it.id] = true;
          items.push(it);
          satirlar.push({ ad: it.ad, sure: it.sure, kaynak: it._kaynakBoyut || 0, cikti: it.boyut, durum: "atlandı" });
        });
        yeniDurum.kaynaklar[k.ad] = onceki;
        console.log("[" + (ki + 1) + "/" + kaynaklar.length + "] " + k.ad + ": değişmemiş, atlandı");
        return;
      }
      var movlar = [], acik = "";
      try {
        if (k.tur === "zip") {
          acik = path.join(geciciKok, "z" + ki);
          fs.mkdirSync(acik, { recursive: true });
          console.log("[" + (ki + 1) + "/" + kaynaklar.length + "] " + k.ad + ": açılıyor…");
          zipAc(k.yol, acik);
          movlar = movBul(acik, 6).map(function (m) { return { yol: m, boyut: fs.statSync(m).size }; });
        } else movlar = [{ yol: k.yol, boyut: k.boyut }];
        var kaynakItems = [];
        movlar.forEach(function (m) {
          var bilgi = adBilgisi(m.yol);
          var id = benzersizId(bilgi.id, kullanilan);
          console.log("[" + (ki + 1) + "/" + kaynaklar.length + "] " + bilgi.ad + " (" + boyutMetni(m.boyut) + "): kodlanıyor…");
          var pr = ffprobeOku(o.ffprobe, m.yol);
          var mp4 = path.join(cikis, "media", id + ".mp4");
          var boyutlar = kodla(o.ffmpeg, m.yol, pr, mp4);
          var cp2 = ffprobeOku(o.ffprobe, mp4);
          var sure = Math.round((cp2.sure || pr.sure) * 1000) / 1000;
          onizlemeler(o.ffmpeg, mp4, sure, path.join(cikis, "previews", id + ".webp"), path.join(cikis, "previews", id + ".webm"));
          var bayt = fs.statSync(mp4).size;
          var it = {
            id: id, ad: bilgi.ad, kategori: bilgi.kategori, sure: sure,
            genislik: boyutlar.w, yukseklik: boyutlar.h, boyut: bayt, sha256: sha256Dosya(mp4),
            dosya: "media/" + id + ".mp4", onizleme: "previews/" + id + ".webp", video: "previews/" + id + ".webm",
            karisim: "screen", _kaynakBoyut: m.boyut
          };
          kaynakItems.push(it);
          items.push(it);
          satirlar.push({ ad: it.ad, sure: sure, kaynak: m.boyut, cikti: bayt, durum: pr.alfa ? "alfa→siyah" : "opak" });
        });
        if (!kaynakItems.length) throw new Error(k.ad + " içinde .mov yok");
        yeniDurum.kaynaklar[k.ad] = { boyut: k.boyut, mtime: k.mtime, items: kaynakItems };
      } catch (e) {
        if (e && e.kesinti) throw e;
        hataSayisi++;
        console.error("  HATA " + k.ad + ": " + (e && e.message ? e.message : e));
      } finally {
        if (acik) sil(acik);
      }
    });
  } catch (eK) {
    if (!(eK && eK.kesinti)) throw eK;
    console.error("Durduruldu. Geçici dosyalar silindi; yeniden çalıştırınca bitmiş efektler atlanır.");
    // bitmiş kaynaklar durum dosyasına yazılır ki sonraki çalıştırma onları atlasın
    Object.keys(durum.kaynaklar).forEach(function (ad) { if (!yeniDurum.kaynaklar[ad]) yeniDurum.kaynaklar[ad] = durum.kaynaklar[ad]; });
    try { fs.writeFileSync(durumYolu, JSON.stringify(yeniDurum, null, 2) + "\n", "utf8"); } catch (eY) {}
    return 130;
  } finally { temizle(); process.removeListener("SIGINT", kes); }

  // Artık kaynağı olmayan eski çıktılar silinir (yanlışlıkla yüklenmesinler)
  var gecerli = {};
  items.forEach(function (it) { gecerli[it.dosya] = gecerli[it.onizleme] = gecerli[it.video] = true; });
  Object.keys(durum.kaynaklar).forEach(function (ad) {
    ((durum.kaynaklar[ad] || {}).items || []).forEach(function (it) {
      [it.dosya, it.onizleme, it.video].forEach(function (r) {
        if (r && !gecerli[r] && /^(media|previews)\/[a-z0-9-]+\.(mp4|webp|webm)$/.test(r)) sil(path.join(cikis, r));
      });
    });
  });

  items.sort(siraKarsilastir);
  var katalog = {
    version: 1, kaynak: KAYNAK_AD, kaynakUrl: KAYNAK_URL,
    items: items.map(function (it) {
      return { id: it.id, ad: it.ad, kategori: it.kategori, sure: it.sure, genislik: it.genislik, yukseklik: it.yukseklik,
        boyut: it.boyut, sha256: it.sha256, dosya: it.dosya, onizleme: it.onizleme, video: it.video, karisim: it.karisim };
    })
  };
  fs.writeFileSync(path.join(cikis, "catalog.json"), JSON.stringify(katalog, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(cikis, ".htaccess"), htaccess(), "utf8");
  fs.writeFileSync(durumYolu, JSON.stringify(yeniDurum, null, 2) + "\n", "utf8");
  var toplam = 0, dosyaSayisi = 2;
  items.forEach(function (it) {
    [it.dosya, it.onizleme, it.video].forEach(function (r) { try { toplam += fs.statSync(path.join(cikis, r)).size; dosyaSayisi++; } catch (e) {} });
  });
  toplam += fs.statSync(path.join(cikis, "catalog.json")).size + fs.statSync(path.join(cikis, ".htaccess")).size;
  fs.writeFileSync(path.join(cikis, "YUKLEME.txt"), yuklemeMetni(katalog, toplam, dosyaSayisi), "utf8");

  // Özet tablo
  function pad(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : s + new Array(n - s.length + 1).join(" "); }
  function lpad(s, n) { s = String(s); return s.length >= n ? s : new Array(n - s.length + 1).join(" ") + s; }
  console.log("");
  console.log(pad("Efekt", 34) + lpad("Süre", 9) + lpad("Kaynak", 12) + "  →" + lpad("Çıktı", 11) + "  Durum");
  console.log(new Array(80).join("-"));
  var kt = 0, ct = 0;
  satirlar.sort(function (a, b) { return a.ad < b.ad ? -1 : (a.ad > b.ad ? 1 : 0); }).forEach(function (s) {
    kt += s.kaynak; ct += s.cikti;
    console.log(pad(s.ad, 34) + lpad(sureMetni(s.sure), 9) + lpad(s.kaynak ? boyutMetni(s.kaynak) : "?", 12) + "  →" + lpad(boyutMetni(s.cikti), 11) + "  " + s.durum);
  });
  console.log(new Array(80).join("-"));
  console.log(pad("Toplam: " + items.length + " efekt", 43) + lpad(kt ? boyutMetni(kt) : "?", 12) + "  →" + lpad(boyutMetni(ct), 11));
  console.log("Yüklenecek: " + dosyaSayisi + " dosya, " + boyutMetni(toplam) + " → " + cikis);
  console.log("Adımlar: " + path.join(cikis, "YUKLEME.txt"));
  if (hataSayisi) console.error(hataSayisi + " kaynak işlenemedi (yukarıdaki HATA satırları).");
  return hataSayisi ? 1 : 0;
}

module.exports = {
  adBilgisi: adBilgisi, kategoriBul: kategoriBul, sluga: sluga, olcek: olcek, kareHizi: kareHizi,
  parlaklikOku: parlaklikOku, tepeZamani: tepeZamani, onizlemePenceresi: onizlemePenceresi,
  siraKarsilastir: siraKarsilastir, boyutMetni: boyutMetni, argumanlar: argumanlar, yuklemeMetni: yuklemeMetni,
  KATEGORI_SIRASI: KATEGORI_SIRASI, main: main
};

if (require.main === module) process.exit(main(process.argv.slice(2)));
