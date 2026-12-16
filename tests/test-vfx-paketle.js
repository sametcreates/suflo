// Suflo testi: tools/vfx-paketle.js — ad / kimlik / kategori tablosu (gerçek Make Big Films dosya adları) ve
// sentetik ProRes 4444 (gerçek saydamlık) kaynaklarla uçtan uca: H.264 yuv420p ≤1920×1080 çift boyut, sessiz,
// saydam piksel siyah, opak renk korunur, katalog alanları dosyalarla tutarlı, ikinci çalıştırma atlar, YUKLEME.txt.
// ffmpeg'de prores_ks / libx264 / libvpx-vp9 / libwebp yoksa uçtan uca bölüm ATLA satırıyla geçilir.
var fs = require("fs");
var os = require("os");
var path = require("path");
var cp = require("child_process");
var crypto = require("crypto");

var KOK = path.join(__dirname, "..");
var ARAC = path.join(KOK, "tools", "vfx-paketle.js");
var P = require(ARAC);
var C = require(path.join(KOK, "js", "vfx-cekirdek.js"));
var gecen = 0, toplam = 0;
function ok(ad, k, ek) {
  toplam++; if (k) gecen++;
  console.log((k ? "PASS " : "FAIL ") + ad + (ek !== undefined && !k ? "   [" + String(ek).slice(0, 400) + "]" : ""));
}
function bitir() { console.log(gecen + "/" + toplam + " gecti"); process.exit(gecen === toplam ? 0 : 1); }

/* ---------------- 1) Saf işlevler: gerçek dosya adları ---------------- */
var TABLO = [
  ["Ultimate-Explosion-01.mov", "ultimate-explosion-01", "Ultimate Explosion 01", "Patlama"],
  ["Dust-Explosion-04.mov", "dust-explosion-04", "Dust Explosion 04", "Toz"],
  ["Atmospheric_Smoke_01.mov", "atmospheric-smoke-01", "Atmospheric Smoke 01", "Duman"],
  ["Central-Smoke_04.mov", "central-smoke-04", "Central Smoke 04", "Duman"],
  ["Sparks-01.mov", "sparks-01", "Sparks 01", "Kıvılcım"],
  ["Sparks-Ceiling-02.mov", "sparks-ceiling-02", "Sparks Ceiling 02", "Kıvılcım"],
  ["Sparks-Ground-02.mov", "sparks-ground-02", "Sparks Ground 02", "Kıvılcım"],
  ["Ground-Fire-03.mov", "ground-fire-03", "Ground Fire 03", "Ateş"],
  ["Ground-Fire-Start-01.mov", "ground-fire-start-01", "Ground Fire Start 01", "Ateş"],
  ["01-Gun-Front.mov", "gun-front-01", "Gun Front 01", "Namlu ateşi"],
  ["01-Gun-Front-Smoke.mov", "gun-front-01-smoke", "Gun Front 01 · Smoke", "Namlu ateşi"],
  ["07-Gun-Side.mov", "gun-side-07", "Gun Side 07", "Namlu ateşi"],
  ["07-Gun-Side-Smoke.mov", "gun-side-07-smoke", "Gun Side 07 · Smoke", "Namlu ateşi"],
  ["04-Rifle-Angle.mov", "rifle-angle-04", "Rifle Angle 04", "Namlu ateşi"],
  ["04-Rifle-Angle-Smoke.mov", "rifle-angle-04-smoke", "Rifle Angle 04 · Smoke", "Namlu ateşi"],
  ["C:\\Kaynak\\Ultimate-Explosion-01\\Ultimate-Explosion-01.MOV", "ultimate-explosion-01", "Ultimate Explosion 01", "Patlama"],
  ["Lens Flare 2.mov", "lens-flare-2", "Lens Flare 2", "Diğer"]
];
TABLO.forEach(function (t) {
  var b = P.adBilgisi(t[0]);
  ok("ad tablosu: " + t[0], b.id === t[1] && b.ad === t[2] && b.kategori === t[3], JSON.stringify(b));
});
ok("tüm kimlikler çekirdeğin kuralına uyar ([a-z0-9-], ≤60)", TABLO.every(function (t) { return /^[a-z0-9-]{1,60}$/.test(P.adBilgisi(t[0]).id); }) &&
  /^[a-z0-9-]{1,60}$/.test(P.adBilgisi("x".repeat(200) + ".mov").id));
ok("olcek: 4K → 1920×1080, 720p aynı, dikey 1080×1920 → 608×1080, tek boyut çifte",
  JSON.stringify(P.olcek(3840, 2160)) === '{"w":1920,"h":1080}' && JSON.stringify(P.olcek(1280, 720)) === '{"w":1280,"h":720}' &&
  JSON.stringify(P.olcek(1080, 1920)) === '{"w":608,"h":1080}' && JSON.stringify(P.olcek(1279, 719)) === '{"w":1280,"h":720}' &&
  JSON.stringify(P.olcek(4096, 2160)) === '{"w":1920,"h":1012}');
ok("kareHizi", P.kareHizi("24/1") === 24 && Math.abs(P.kareHizi("24000/1001") - 23.976) < 0.001 && P.kareHizi("x") === 0);
var olc = P.parlaklikOku("[Parsed_metadata_3 @ 0x1] frame:0 pts:0 pts_time:0\r\n[Parsed_metadata_3 @ 0x1] lavfi.signalstats.YAVG=16.0\n" +
  "[Parsed_metadata_3 @ 0x1] frame:1 pts:1 pts_time:0.25\n[Parsed_metadata_3 @ 0x1] lavfi.signalstats.YAVG=88.5\n" +
  "frame:2 pts:2 pts_time:0.5\nlavfi.signalstats.YAVG=40\n");
ok("parlaklikOku (CRLF dahil) + tepe: en parlak kare", olc.length === 3 && P.tepeZamani(olc, 10) === 0.25, JSON.stringify(olc));
ok("tepe: hepsi siyahsa %35", P.tepeZamani([{ t: 0, y: 16 }, { t: 1, y: 16.5 }], 10) === 3.5 && P.tepeZamani([], 4) === 1.4);
ok("önizleme penceresi ≤4 sn, klibin içinde", JSON.stringify(P.onizlemePenceresi(0.25, 10)) === '{"bas":0,"uz":4}' &&
  JSON.stringify(P.onizlemePenceresi(9, 10)) === '{"bas":6,"uz":4}' && JSON.stringify(P.onizlemePenceresi(1, 2)) === '{"bas":0,"uz":2}');
var sirali = TABLO.slice(0, 15).map(function (t) { return P.adBilgisi(t[0]); }).sort(P.siraKarsilastir);
ok("sıra: kategori sonra ad (belirlenimci)", sirali[0].kategori === "Patlama" &&
  sirali[sirali.length - 1].kategori === "Namlu ateşi" && sirali.map(function (x) { return x.kategori; }).join(",") ===
  "Patlama,Toz,Duman,Duman,Kıvılcım,Kıvılcım,Kıvılcım,Ateş,Ateş,Namlu ateşi,Namlu ateşi,Namlu ateşi,Namlu ateşi,Namlu ateşi,Namlu ateşi" &&
  sirali[2].ad === "Atmospheric Smoke 01", sirali.map(function (x) { return x.ad; }).join(" | "));
ok("varsayılan çıkış dist/vfx-cdn/v1", path.relative(KOK, P.argumanlar(["src"]).cikis).split(path.sep).join("/") === "dist/vfx-cdn/v1");

/* ---------------- 2) Uçtan uca (ffmpeg) ---------------- */
function calis(k, a, s) { return cp.spawnSync(k, a, Object.assign({ encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, s || {})); }
var enc = calis("ffmpeg", ["-hide_banner", "-encoders"]);
var gerekli = ["prores_ks", "libx264", "libvpx-vp9", "libwebp"];
var yok = enc.error || enc.status !== 0 ? gerekli : gerekli.filter(function (e) { return !new RegExp("\\s" + e + "\\s").test(enc.stdout); });
if (yok.length || calis("ffprobe", ["-version"]).status !== 0) {
  console.log("ATLA uçtan uca: ffmpeg/ffprobe yok ya da kodlayıcı eksik (" + yok.join(", ") + ")");
  bitir();
}

var TMP = fs.mkdtempSync(path.join(os.tmpdir(), "suflo-vfx-pak-"));
var KAY = path.join(TMP, "kaynak"), CIK = path.join(TMP, "cikis", "v1"), ARA = path.join(TMP, "ara");
fs.mkdirSync(KAY, { recursive: true }); fs.mkdirSync(ARA, { recursive: true });
function ff(argv) {
  var r = calis("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-loglevel", "error"].concat(argv));
  if (r.status !== 0) throw new Error("ffmpeg: " + r.stderr);
}
// 4K: saydam zemin üstünde opak kırmızı kutu (1000,600)-(1800,1200); 720p: saydam zeminde yeşil kutu
ff(["-f", "lavfi", "-i", "color=c=black@0:s=3840x2160:d=2:r=24,format=yuva444p10le,drawbox=x=1000:y=600:w=800:h=600:color=red@1:t=fill:replace=1",
  "-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuva444p10le", path.join(KAY, "Ultimate-Explosion-01.mov")]);
var kucuk = path.join(ARA, "Sparks-Ceiling-02.mov");
ff(["-f", "lavfi", "-i", "color=c=black@0:s=1280x720:d=1.5:r=24,format=yuva444p10le,drawbox=x=100:y=100:w=300:h=200:color=0x00FF00@1:t=fill:replace=1",
  "-c:v", "prores_ks", "-profile:v", "4", "-pix_fmt", "yuva444p10le", kucuk]);
var kaynakPix = calis("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt", "-of", "csv=p=0", path.join(KAY, "Ultimate-Explosion-01.mov")]).stdout.trim();
ok("sentetik kaynak gerçekten saydam (ProRes 4444 alfa)", /^yuva444p/.test(kaynakPix), kaynakPix);
fs.writeFileSync(path.join(ARA, "Promo.pdf"), "%PDF-1.4 sahte");
// Zip: içinde .mov + PDF. tar (bsdtar) ya da zip varsa; yoksa .mov doğrudan kaynağa konur
var zipOldu = false;
var z1 = calis("zip", ["-q", "-j", path.join(KAY, "Sparks-Ceiling-02.zip"), kucuk, path.join(ARA, "Promo.pdf")]);
if (!z1.error && z1.status === 0) zipOldu = true;
else {
  var z2 = calis("tar", ["-a", "-cf", path.join(KAY, "Sparks-Ceiling-02.zip"), "Sparks-Ceiling-02.mov", "Promo.pdf"], { cwd: ARA });
  zipOldu = !z2.error && z2.status === 0 && fs.existsSync(path.join(KAY, "Sparks-Ceiling-02.zip"));
  if (!zipOldu) { try { fs.unlinkSync(path.join(KAY, "Sparks-Ceiling-02.zip")); } catch (e) {} }
}
if (!zipOldu) { console.log("ATLA zip bölümü: zip / tar -a yok; .mov doğrudan kaynakta"); fs.copyFileSync(kucuk, path.join(KAY, "Sparks-Ceiling-02.mov")); }

// Aracın geçici klasörü testin içinde: temizlendiği kesin denetlenir (8.3 kısa adlı TEMP'te de)
var GEC = path.join(TMP, "gecici");
fs.mkdirSync(GEC, { recursive: true });
var ENV = Object.assign({}, process.env, { TMPDIR: GEC, TEMP: GEC, TMP: GEC });
var r1 = calis(process.execPath, [ARAC, KAY, CIK], { timeout: 170000, env: ENV });
ok("araç başarıyla bitti", r1.status === 0, (r1.stdout || "") + (r1.stderr || ""));
ok("özet tablo ve toplam basıldı", /Toplam: 2 efekt/.test(r1.stdout) && /Ultimate Explosion 01/.test(r1.stdout) && /YUKLEME\.txt/.test(r1.stdout), r1.stdout);
var kat = {};
try { kat = JSON.parse(fs.readFileSync(path.join(CIK, "catalog.json"), "utf8")); } catch (e) { kat = {}; }
ok("katalog başlığı", kat.version === 1 && kat.kaynak === "Make Big Films" && kat.kaynakUrl === "https://www.makebigfilms.com" && Array.isArray(kat.items) && kat.items.length === 2, JSON.stringify(kat).slice(0, 300));
var d = C.katalogDogrula(kat);
ok("katalog panel çekirdeğinin doğrulamasından eksiksiz geçer", d.ok && d.items.length === 2 && d.atilan === 0, JSON.stringify(d).slice(0, 300));
var itemlar = kat.items || [];
ok("sıra ve kimlikler: Patlama önce, Kıvılcım sonra", itemlar[0] && itemlar[0].id === "ultimate-explosion-01" && itemlar[1] && itemlar[1].id === "sparks-ceiling-02" &&
  itemlar[1].kategori === "Kıvılcım" && itemlar[1].ad === "Sparks Ceiling 02");
itemlar.forEach(function (it) {
  var mp4 = path.join(CIK, it.dosya);
  var var1 = fs.existsSync(mp4) && fs.existsSync(path.join(CIK, it.onizleme)) && fs.existsSync(path.join(CIK, it.video));
  ok(it.id + ": mp4, webp, webm var", var1);
  if (!var1) return;
  var buf = fs.readFileSync(mp4);
  ok(it.id + ": boyut ve sha256 dosyayla aynı", it.boyut === buf.length && it.sha256 === crypto.createHash("sha256").update(buf).digest("hex"));
  ok(it.id + ": karisim screen, dosya yolları kimlikten", it.karisim === "screen" && it.dosya === "media/" + it.id + ".mp4" &&
    it.onizleme === "previews/" + it.id + ".webp" && it.video === "previews/" + it.id + ".webm");
  var pr = JSON.parse(calis("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", mp4]).stdout || "{}");
  var vs = (pr.streams || []).filter(function (s) { return s.codec_type === "video"; });
  var as = (pr.streams || []).filter(function (s) { return s.codec_type === "audio"; });
  var v = vs[0] || {};
  ok(it.id + ": h264 yuv420p, ≤1920×1080, çift boyut, ses yok", vs.length === 1 && as.length === 0 && v.codec_name === "h264" && v.pix_fmt === "yuv420p" &&
    v.width <= 1920 && v.height <= 1080 && v.width % 2 === 0 && v.height % 2 === 0 && v.width === it.genislik && v.height === it.yukseklik, JSON.stringify(v).slice(0, 200));
  ok(it.id + ": kare hızı kaynaktaki gibi (24)", /^24\/1$/.test(v.r_frame_rate) && Math.abs(Number(pr.format.duration) - it.sure) < 0.1, v.r_frame_rate + " " + it.sure);
  var faststart = buf.indexOf("moov") > 0 && buf.indexOf("moov") < buf.indexOf("mdat");
  ok(it.id + ": +faststart (moov mdat'tan önce)", faststart);
  var wp = JSON.parse(calis("ffprobe", ["-v", "error", "-show_streams", "-of", "json", path.join(CIK, it.onizleme)]).stdout || "{}").streams || [];
  var wm = JSON.parse(calis("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path.join(CIK, it.video)]).stdout || "{}");
  var wv = (wm.streams || [])[0] || {};
  ok(it.id + ": kapak 480×270 webp, önizleme 480×270 vp9 ≤4 sn", wp[0] && wp[0].codec_name === "webp" && wp[0].width === 480 && wp[0].height === 270 &&
    wv.codec_name === "vp9" && wv.width === 480 && wv.height === 270 && Number(wm.format && wm.format.duration) <= 4.2, JSON.stringify([wp[0], wv]).slice(0, 300));
});
function piksel(dosya, x, y) {
  var r = cp.spawnSync("ffmpeg", ["-v", "error", "-i", dosya, "-frames:v", "1", "-vf", "format=rgb24,crop=2:2:" + x + ":" + y, "-f", "rawvideo", "-"], { maxBuffer: 1 << 20 });
  var b = r.stdout || Buffer.alloc(0);
  return b.length >= 3 ? [b[0], b[1], b[2]] : null;
}
var buyuk = path.join(CIK, "media", "ultimate-explosion-01.mp4");
if (fs.existsSync(buyuk)) {
  // 4K → 1920×1080 (yarı): kutu (500,300)-(900,600)
  var siyah = piksel(buyuk, 100, 100), kirmizi = piksel(buyuk, 700, 450);
  ok("saydam piksel siyah oldu", siyah && siyah[0] < 8 && siyah[1] < 8 && siyah[2] < 8, JSON.stringify(siyah));
  ok("opak kırmızı korunur", kirmizi && kirmizi[0] > 230 && kirmizi[1] < 25 && kirmizi[2] < 25, JSON.stringify(kirmizi));
  var kapak = piksel(path.join(CIK, "previews", "ultimate-explosion-01.webp"), 175, 110);
  ok("kapak siyah kare değil (en parlak kare)", kapak && kapak[0] > 150, JSON.stringify(kapak));
}
var yesil = path.join(CIK, "media", "sparks-ceiling-02.mp4");
if (fs.existsSync(yesil)) {
  var g = piksel(yesil, 200, 150), s0 = piksel(yesil, 1000, 600);
  ok((zipOldu ? "zip'ten " : "") + "720p: boyut korunur, yeşil korunur, saydam siyah", g && g[1] > 220 && g[0] < 40 && s0 && s0[0] < 8 && s0[1] < 8, JSON.stringify([g, s0]));
}
var dosyalar = fs.readdirSync(path.join(CIK, "media")).concat(fs.readdirSync(path.join(CIK, "previews")));
ok("PDF ve geçici dosya çıktıya karışmadı", dosyalar.every(function (f) { return /^[a-z0-9-]+\.(mp4|webp|webm)$/.test(f); }) && dosyalar.length === 6, dosyalar.join(","));
var tmpKalan = fs.readdirSync(GEC);
ok("geçici zip klasörü silindi", tmpKalan.length === 0, tmpKalan.join(","));
var yuk = fs.existsSync(path.join(CIK, "YUKLEME.txt")) ? fs.readFileSync(path.join(CIK, "YUKLEME.txt"), "utf8") : "";
ok("YUKLEME.txt: hPanel adımı, adres, boyut, izin satırı (CRLF)", /hPanel/.test(yuk) && /https:\/\/assets\.suflo\.app\/vfx\/v1\/catalog\.json/.test(yuk) &&
  /vfx\/v1\//.test(yuk) && /Yüklenecek: \d+ dosya, toplam /.test(yuk) && /Make Big Films/.test(yuk) && /başka bir yerde paylaşma/.test(yuk) && /\r\n/.test(yuk), yuk.slice(0, 300));
ok(".htaccess yazıldı, durum dosyası sunucuda erişilemez", /AddType video\/mp4/.test(fs.readFileSync(path.join(CIK, ".htaccess"), "utf8")) &&
  /paketle-durum/.test(fs.readFileSync(path.join(CIK, ".htaccess"), "utf8")));

// İkinci çalıştırma: değişmeyen kaynak atlanır, katalog aynı
var mt = fs.statSync(buyuk).mtimeMs;
var r2 = calis(process.execPath, [ARAC, KAY, CIK], { timeout: 60000, env: ENV });
var kat2 = {};
try { kat2 = JSON.parse(fs.readFileSync(path.join(CIK, "catalog.json"), "utf8")); } catch (e) {}
ok("ikinci çalıştırma: atlandı, dosya yeniden kodlanmadı, katalog aynı", r2.status === 0 && (r2.stdout.match(/atlandı/g) || []).length >= 2 &&
  fs.statSync(buyuk).mtimeMs === mt && JSON.stringify(kat2) === JSON.stringify(kat), r2.stdout + r2.stderr);
// --yeniden: hepsini baştan üretir
var r3 = calis(process.execPath, [ARAC, KAY, CIK, "--yeniden"], { timeout: 170000, env: ENV });
ok("--yeniden: yeniden kodlar", r3.status === 0 && !/değişmemiş, atlandı/.test(r3.stdout), r3.stdout + r3.stderr);
// Kaynak klasörü yoksa açık hata
var r4 = calis(process.execPath, [ARAC, path.join(TMP, "yok")], { timeout: 20000 });
ok("kaynak yoksa çıkış kodu 2 ve açık mesaj", r4.status === 2 && /Kaynak klasör bulunamadı/.test(r4.stderr));

try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
bitir();
