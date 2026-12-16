/*
 * Suflo — Tek Tık Shorts Paketi (panel ve Premiere bağlantısı)
 *
 * "Pakete al" işaretli viral anlardan bitmiş Shorts:
 *   1. evre: her an için alt sekans + 9:16 Auto Reframe (KS_makeShorts, an başına ayrı çağrı)
 *   2. evre: her Short için Premiere'de o sekans açılır (KS_openSequenceById), sonra sırayla
 *      altyazı katmanı → kanca başlığı → "Çerçeve" (ilerleme çubuğu + CTA + logo, tek render)
 *      → paylaşım metni (tek LLM çağrısı, yoksa yedek)
 * Plan, metin ve iş durumu js/shorts-paket-plan.js'te (saf, testli); buradaki her Premiere
 * adımı runJob'a bağımlılık olarak verilir. İş her adımdan sonra ayarlara yazılır: panel
 * kapansa ya da Premiere yanıt vermese de "Devam et" kaldığı yerden sürer. Sonunda paylaşım
 * paketi .txt + .csv olarak proje klasörüne (yoksa Suflo çıktı klasörüne) yazılır.
 */
window.KShortsPaket = (function () {
  "use strict";

  var P = window.SufloShortsPlan, EK = window.SufloShortsEkler, SE = window.SufloStyleEngine;
  // Altyazı Efektleri (3.3): paketin altyazısı Altyazı sekmesindeki efekt ya da bir hazır görünüm
  var AE = window.SufloAltyaziEfekt || null;
  var CT = window.SufloCaptionText, OR = window.SufloOverlayRender, MK = window.SufloMarkaKiti;
  var calisiyorMu = false, iptalIstendi = false, sonKlasor = "";
  /*
   * Katman render'larının (altyazı, kanca, çerçeve) iptal jetonu: İptal süren ffmpeg'i hemen öldürür. O adım
   * "bekliyor" kalır (hata sayılmaz), yarım dosya silinir; "Devam et" o adımdan sürer. Premiere adımları
   * (sekans oluşturma) bölünemez: onlar eskisi gibi sıradaki adımdan önce durur.
   */
  var katmanJetonu = null;
  function yeniKatmanJetonu() { katmanJetonu = K.iptalJetonu ? K.iptalJetonu() : null; return katmanJetonu; }
  function katmanIptali() { return katmanJetonu || undefined; }
  // Paketin başladığı Viral anlar aramasının nesli: yalnız o arama hâlâ ekrandaysa kaynak sekansa
  // bağlanır ("Devam et" ya da yeni arama sonrası null / farklı: bağlanmaz)
  var bagNesli = null;

  var ADIM_ETIKET = { sekans: "sekans", altyazi: "altyazı", kanca: "kanca", cerceve: "çerçeve", metin: "metin" };
  var DURUM_ETIKET = { bekliyor: "sırada", tamam: "tamam", hata: "hata", atlandi: "atlandı", calisiyor: "çalışıyor" };
  // Çipte durum yalnız renkle anlatılmasın (renk körlüğü, ekran okuyucu)
  var DURUM_IMI = { bekliyor: "", tamam: "✓ ", hata: "✕ ", atlandi: "– ", calisiyor: "… " };

  function el(id) { return document.getElementById(id); }
  function T(s) { var I = window.SufloI18n; return I && I.tr ? I.tr(s) : s; }
  function uiMetni(s) { return T(s); }   // diyalog metni arayüz dilinde (test-arayuz denetler)
  function arayuzDili() { var I = window.SufloI18n; return I && I.getLang ? I.getLang() : "tr"; }

  function durum(msg, cls) {
    var e = el("cap-paket-durum");
    if (!e) return;
    e.className = "inline-status" + (cls ? " " + cls : "");
    e.textContent = msg || "";
  }

  function nedenMetni(kod) { return P.NEDEN[kod] || String(kod || ""); }

  function uzantiDizini() {
    try { return decodeURI(K.extensionPath()); } catch (e) { return K.extensionPath(); }
  }

  // Kayıtlı Marka Kiti (yalnız açıksa)
  function markaKiti() {
    try {
      if (!MK) return null;
      var kit = MK.normalize(K.settings().markaKiti, { styleIds: function (id) { return !!(SE && SE.has(id)); } }).kit;
      return kit.on ? kit : null;
    } catch (e) { return null; }
  }

  function ciftBoyut(n, varsayilan) {
    n = Math.round(Number(n) || 0);
    if (!(n > 0)) n = varsayilan;
    return n + (n % 2);
  }

  /* ---------------- seçim (kutular) ---------------- */

  /*
   * Paketin altyazı görünümü: "panel" Altyazı sekmesindeki Altyazı Efektleri ayarı (orada eski bir
   * stil kaydı varsa en yakın görünümü), ya da bir hazır görünüm. Eski seçim (stil kimliği) en yakın
   * görünüme taşınır. Döner: { gorunum, efekt (oluşturucu ayarı) }
   */
  function efektSecimi(deger) {
    var g = deger || "panel";
    if (AE && g !== "panel" && !AE.gorunum(g)) g = AE.eskiGorunum(g) || "panel";
    if (AE && g !== "panel") return { gorunum: g, efekt: AE.gorunum(g).ayar };
    var C = window.KCaptions;
    var st = C && C.stilAyarlari ? C.stilAyarlari() : null;
    var eski = AE && st && st.aile && st.aile !== "efekt" ? AE.eskiStilden(st.aile, st) : null;
    var efekt = eski || (C && C.efektAyari ? C.efektAyari() : null) || (AE ? AE.VARSAYILAN : null);
    return { gorunum: "panel", efekt: AE && efekt ? AE.normalize(efekt) : efekt };
  }

  function secimOku() {
    function c(id, d) { var e = el(id); return e ? !!e.checked : d; }
    function v(id, d) { var e = el(id); return e && e.value ? e.value : d; }
    var ef = efektSecimi(v("cap-paket-stil", "panel"));
    return {
      stilId: "efekt",
      gorunum: ef.gorunum,
      efekt: ef.efekt,
      altyazi: c("cap-paket-altyazi", true),
      kanca: c("cap-paket-kanca", true),
      ilerleme: c("cap-paket-ilerleme", true),
      ilerlemeKonum: v("cap-paket-ilerleme-konum", "ust"),
      ilerlemeStil: v("cap-paket-ilerleme-stil", "ince"),
      ilerlemeRenk: v("cap-paket-ilerleme-renk", "#8b7cf6"),
      cta: c("cap-paket-cta", true),
      ctaSecim: v("cap-paket-cta-metin", "takip"),
      ctaOzel: el("cap-paket-cta-ozel") ? el("cap-paket-cta-ozel").value : "",
      logo: c("cap-paket-logo", false),
      metin: c("cap-paket-metin", true),
      kredi: c("cap-paket-kredi", false)
    };
  }

  function secimKaydet() {
    var s = K.settings();
    s.shortsPaketSecim = secimOku();
    K.saveSettings();
  }

  function secimYukle() {
    var kit = markaKiti();
    var s = P.secimNormalize(K.settings().shortsPaketSecim, kit);
    function c(id, v) { if (el(id)) el(id).checked = !!v; }
    function v(id, x) { if (el(id) && x !== undefined) el(id).value = x; }
    c("cap-paket-altyazi", s.altyazi); c("cap-paket-kanca", s.kanca); c("cap-paket-ilerleme", s.ilerleme);
    v("cap-paket-ilerleme-konum", s.ilerlemeKonum); v("cap-paket-ilerleme-stil", s.ilerlemeStil); v("cap-paket-ilerleme-renk", s.ilerlemeRenk);
    c("cap-paket-cta", s.cta); v("cap-paket-cta-metin", s.ctaSecim); v("cap-paket-cta-ozel", s.ctaOzel);
    c("cap-paket-logo", s.logo); c("cap-paket-metin", s.metin); c("cap-paket-kredi", s.kredi);
    ozelAlan();
    return s;
  }

  function ozelAlan() {
    if (el("cap-paket-cta-ozel")) el("cap-paket-cta-ozel").hidden = !(el("cap-paket-cta-metin") && el("cap-paket-cta-metin").value === "ozel");
  }

  /*
   * Stil seçimi: Altyazı Efektleri. "Altyazı sekmesindeki efekt" (varsayılan) ya da bir hazır görünüm.
   * Eski kayıttaki stil kimliği (3.2: Creator Punch, Bold Box…) en yakın görünüme taşınır.
   */
  function stilleriCiz() {
    var sel = el("cap-paket-stil");
    if (!sel || !SE) return;
    var kayit = K.settings().shortsPaketSecim || {};
    var mogrt = !!(window.KCaptions && KCaptions.mogrtSecili && KCaptions.mogrtSecili());
    sel.innerHTML = "";
    function secenek(kap, id, ad) {
      var o = document.createElement("option");
      o.value = id;
      o.textContent = ad;
      kap.appendChild(o);
    }
    secenek(sel, "panel", "Altyazı sekmesindeki efekt");
    /*
     * Stil kütüphanesi (parti 3): hazır görünümler kategori başına <optgroup> içinde (değerler görünüm kimliği, sayı
     * 1 + GORUNUMLER aynı). Kategorisiz eski model (gruplar yok) düz liste.
     */
    var gruplar = AE && typeof AE.gruplar === "function" ? AE.gruplar() : null;
    if (gruplar) {
      gruplar.forEach(function (gr) {
        var og = document.createElement("optgroup");
        og.label = gr.ad;
        if (og.setAttribute) og.setAttribute("label", gr.ad);
        gr.gorunumler.forEach(function (x) { secenek(og, x.id, x.ad); });
        sel.appendChild(og);
      });
    } else if (AE) AE.GORUNUMLER.forEach(function (g) { secenek(sel, g.id, g.ad); });
    var secilen = kayit.gorunum === "panel" || (AE && AE.gorunum(kayit.gorunum)) ? kayit.gorunum :
      (AE && AE.eskiGorunum(kayit.stilId)) || "panel";
    sel.value = secilen;
    if (el("cap-paket-mogrt-not")) el("cap-paket-mogrt-not").hidden = !mogrt;
  }

  function logoNotu() {
    var kit = markaKiti();
    var var_ = !!(kit && kit.logo && kit.logo.path);
    if (el("cap-paket-logo-not")) el("cap-paket-logo-not").hidden = var_;
  }

  /* ---------------- durum gösterimi ---------------- */

  function kayitliIs() {
    var j = K.settings().shortsPaketIs;
    return P.devamEdilebilir(j) ? j : null;
  }

  // Düğmeler ve "Paketi oluştur (N Shorts)"
  function guncelle() {
    var btn = el("cap-paket-olustur");
    if (!btn) return;
    var n = window.KViral && KViral.paketAnlari ? KViral.paketAnlari().length : 0;
    btn.textContent = "Paketi oluştur (" + n + " Shorts)";
    btn.disabled = calisiyorMu || n === 0;
    if (el("cap-paket-iptal")) el("cap-paket-iptal").hidden = !calisiyorMu;
    if (el("cap-paket-devam")) el("cap-paket-devam").hidden = calisiyorMu || !kayitliIs();
    if (el("cap-paket-klasor")) el("cap-paket-klasor").hidden = calisiyorMu || !sonKlasor;
  }

  var aktifAdim = null;   // { i, adim } — çip "çalışıyor" görünür

  function listeCiz(job) {
    var kutu = el("cap-paket-liste");
    if (!kutu) return;
    kutu.innerHTML = "";
    if (!job) return;
    job.kisalar.forEach(function (k, i) {
      var satir = document.createElement("div");
      satir.className = "paket-kisa";
      var ad = document.createElement("div");
      ad.className = "paket-kisa-ad";
      ad.textContent = k.ad;   // AI metni: yalnız textContent
      ad.title = k.ad;
      if (ad.setAttribute) ad.setAttribute("data-i18n-skip", "");   // anın başlığı kullanıcı içeriği: arayüz çevirisine girmez
      satir.appendChild(ad);
      var cipler = document.createElement("div");
      cipler.className = "paket-cipler";
      var notlar = [];
      P.ADIMLAR.forEach(function (a) {
        var d = k.adimlar[a];
        var simdi = aktifAdim && aktifAdim.i === i && aktifAdim.adim === a && calisiyorMu && d === "bekliyor";
        var gorunen = simdi ? "calisiyor" : d;
        var c = document.createElement("span");
        c.className = "paket-cip " + gorunen;
        c.textContent = (DURUM_IMI[gorunen] || "") + T(ADIM_ETIKET[a]);
        var aciklama = T(DURUM_ETIKET[gorunen] || d);
        if (d === "hata" && k.hatalar[a]) aciklama += ": " + k.hatalar[a];
        if (d === "atlandi" && k.notlar[a]) aciklama += ": " + T(nedenMetni(k.notlar[a]));
        c.title = aciklama;
        if (c.setAttribute) c.setAttribute("aria-label", T(ADIM_ETIKET[a]) + ": " + aciklama);
        cipler.appendChild(c);
        if (d === "hata" && k.hatalar[a]) notlar.push({ m: T(ADIM_ETIKET[a]) + ": " + k.hatalar[a], hata: true });
        // kullanıcının kapatmadığı bir katman atlandıysa gerekçesi görünür (ipucuna gömülü kalmaz)
        if (d === "atlandi" && k.notlar[a] && k.notlar[a] !== "kapali" && k.notlar[a] !== "cerceve-bos") {
          notlar.push({ m: T(ADIM_ETIKET[a]) + ": " + T(nedenMetni(k.notlar[a])), hata: !!P.YETENEK_NEDENI[k.notlar[a]] });
        }
      });
      ["cta", "ctaDil", "altyaziMiras", "sekans9x16", "kancaMiras", "logo", "metinAi"].forEach(function (n) {
        if (k.notlar[n]) notlar.push({ m: T(nedenMetni(k.notlar[n])), hata: false });
      });
      satir.appendChild(cipler);
      notlar.slice(0, 4).forEach(function (n) {
        var e = document.createElement("div");
        e.className = "paket-kisa-not" + (n.hata ? " hata" : "");
        e.textContent = n.m;
        satir.appendChild(e);
      });
      kutu.appendChild(satir);
    });
  }

  /* ---------------- yetenekler ---------------- */

  async function yetenekler() {
    var probe = await K.call("KS_apiProbe", undefined, 20000);
    var ff = null;
    try { ff = await K.findFfmpeg(); } catch (e) { ff = null; }
    return {
      autoReframe: probe && probe.ok ? probe.autoReframe !== false : true,
      subsequence: probe && probe.ok ? probe.subsequence !== false : true,
      ffmpeg: !!ff,
      libass: !!ff && !(K.libassUyarisi && K.libassUyarisi()),
      groq: !!(window.KCaptions && KCaptions.chatConfig && KCaptions.chatConfig())
    };
  }

  /* ---------------- LLM (yeniden denemeli) ---------------- */

  function bekle(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // K.httpJson başlık döndürmez: bekleme süresi gövdeden okunur (P.retryDelay)
  async function llm(cfg, body) {
    for (var deneme = 0; ; deneme++) {
      var r;
      // Ayarlar › Yapay zekâ (js/ai-saglayici.js): model kalktıysa yenisini seçer, JSON kipi yoksa onsuz dener;
      // 429 / 5xx beklemesi burada kalır (hata status ve gövdeyi taşır)
      if (window.KCaptions && KCaptions.chatCall && window.SufloAI) {
        try {
          var jsonA = await KCaptions.chatCall(cfg, body);
          return jsonA.choices && jsonA.choices[0] && jsonA.choices[0].message ? jsonA.choices[0].message.content : "";
        } catch (eA) {
          var msA = P.retryDelay(eA && eA.status, eA && eA.govde, deneme);
          if (msA < 0 || iptalIstendi) throw eA;
          K.log("[shorts-paket] LLM " + eA.status + ", " + msA + " ms sonra tekrar");
          await bekle(msA);
          continue;
        }
      }
      if (K.nodeOK) {
        r = await K.httpJson(cfg.url, { "Authorization": "Bearer " + cfg.key }, body);
      } else {
        try {
          var res = await fetch(cfg.url, { method: "POST", headers: { "Authorization": "Bearer " + cfg.key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
          r = { status: res.status, body: await res.text() };
        } catch (eF) { r = { status: 0, body: String(eF) }; }
      }
      if (r.status >= 200 && r.status < 300) {
        var json = JSON.parse(r.body);
        return json.choices && json.choices[0] && json.choices[0].message ? json.choices[0].message.content : "";
      }
      var ms = P.retryDelay(r.status, r.body, deneme);
      if (ms < 0 || iptalIstendi) {
        throw new Error(r.status === 0 ? "Bağlantı hatası: " + String(r.body).slice(0, 120) : "API " + r.status + ": " + String(r.body).slice(0, 140));
      }
      K.log("[shorts-paket] LLM " + r.status + ", " + ms + " ms sonra tekrar");
      await bekle(ms);
    }
  }

  function krediMetni(lang) {
    var dil = lang === "tr" || lang === "az" ? "tr" : "en";
    return window.SufloReferral && SufloReferral.creditLine ? SufloReferral.creditLine(dil) : (dil === "tr" ? "Altyazılar: Suflo · suflo.app" : "Captions: Suflo · suflo.app");
  }

  /* ---------------- Premiere adımları ---------------- */

  function shortsKaydi(k) {
    var harita = K.settings().shortsAltyazi || {};
    return harita[k.dikeyId] || harita[k.seqId] || null;
  }

  function cikti(tur, k) {
    return K.path.join(K.srtDir(), "suflo-paket-" + tur + "-" + Date.now() + "-" + k.no + ".mov");
  }
  function sil(p) { try { if (p && K.fs.existsSync(p)) K.fs.unlinkSync(p); } catch (e) {} }

  function isKaydet(j) {
    try { K.settings().shortsPaketIs = j; K.saveSettings(); } catch (e) { K.log("[shorts-paket] iş kaydedilemedi: " + e.message); }
  }

  // ExtendScript kuyruğu tektir: Auto Reframe sürerken sorgu onun bitmesini bekler (uzun süre)
  var ARAMA_SURESI = 300000;

  function bagimliliklar(job) {
    var kit = markaKiti();

    function bilinenIdler() {
      var b = [];
      job.kisalar.forEach(function (x) { if (x.seqId) b.push(x.seqId); if (x.dikeyId) b.push(x.dikeyId); });
      return b;
    }

    // Bu Short için daha önce oluşmuş sekans (yanıtı kaybolan / zaman aşımına uğrayan çağrıdan):
    // başka Short'ların ve paketten önce aynı adla var olanların kimlikleri hariç
    async function oncekiSekans(k, sure) {
      var once = k.sekansOnce || { yat: [], dik: [] };
      var haric = bilinenIdler().concat(once.yat || [], once.dik || []);
      var yat = await K.call("KS_findSequenceByName", { name: k.ad, haric: haric }, sure);
      if (!yat || !yat.ok || !yat.id) return null;
      var dik = job.dikey ? await K.call("KS_findSequenceByName", { name: k.ad + " 9x16", haric: haric }, sure) : null;
      return { id: yat.id, dikeyId: dik && dik.ok ? dik.id : "" };
    }

    return {
      makeShorts: async function (k) {
        var it = null, r = null;
        if (!k.sekansOnce) {
          // ilk deneme: aynı adla zaten var olan sekanslar (eski paket) not edilir, yeniden denemede alınmaz
          var y0 = await K.call("KS_findSequenceByName", { name: k.ad, haric: [] }, 30000);
          var d0 = job.dikey ? await K.call("KS_findSequenceByName", { name: k.ad + " 9x16", haric: [] }, 30000) : { ok: true, ids: [] };
          if (!y0 || !y0.ok || !d0 || !d0.ok) return { ok: false, hata: (y0 && y0.error) || (d0 && d0.error) || nedenMetni("sekans-yok") };
          k.sekansOnce = { yat: y0.ids || [], dik: d0.ids || [] };
          isKaydet(job);   // KS_makeShorts'un yanıtı kaybolsa da "Devam et" bu listeyi bilir
        } else {
          // önceki deneme sekansı oluşturmuş olabilir: aynı Short ikinci kez yapılmaz
          it = await oncekiSekans(k, ARAMA_SURESI);
        }
        if (!it) {
          r = await K.call("KS_makeShorts", { ranges: [{ start: k.start, end: k.end, name: k.ad }], dikey: job.dikey, sourceId: job.kaynakId }, 600000);
          if (r && r.ok && r.items && r.items.length) {
            it = r.items[0];
            (r.errors || []).forEach(function (h) { if (/9:16/.test(h)) k.notlar.sekans9x16 = "9x16-yok"; });
          } else if (r && /zaman aşımı|yanıt vermedi/i.test(String(r.error || ""))) {
            // 600 sn doldu ama Auto Reframe bitmiş (ya da hâlâ sürüyor) olabilir: sekansları adıyla geri al
            it = await oncekiSekans(k, ARAMA_SURESI);
          }
        }
        if (!it || !it.id) return { ok: false, hata: (r && r.error) || nedenMetni("sekans-yok") };
        if (job.dikey && !it.dikeyId) k.notlar.sekans9x16 = "9x16-yok";
        // altyazı kaydı işin kendi transkriptinden (o an yüklü olan başka videonun olabilir);
        // eski işte yoksa boş: kayıt yazılmaz, altyazı adımı nedenini söyler
        if (window.KViral && KViral.shortsKaydet) {
          KViral.shortsKaydet([it], { start: k.start, end: k.end, title: k.baslik }, k.kaynakSegs instanceof Array ? k.kaynakSegs : [],
            P.kaynakModu(job), typeof job.kaynakDil === "string" ? job.kaynakDil : undefined);
        }
        if (bagNesli !== null && window.KViral && KViral.sekansiBagla) KViral.sekansiBagla(job.kaynakId, bagNesli);
        return { ok: true, id: it.id, dikeyId: it.dikeyId || "" };
      },

      activate: async function (k) {
        var id = k.dikeyId || k.seqId;
        var r = await K.call("KS_openSequenceById", { id: id }, 60000);
        if (!r || !r.ok) return { ok: false, hata: (r && r.error) || nedenMetni("sekans-acilmadi") };
        var l = await K.call("KS_sequenceSufloLayers", { id: id }, 30000);
        var miras = l && l.ok ? l : null, kapatilan = 0;
        if (miras && miras.kanca > 0) k.notlar.kancaMiras = "kanca-miras";
        // 9:16'da kaynaktan gelen altyazı katmanı 16:9 boyunda ve kırpık: kapatılır, yerine Short boyunda yenisi
        if (miras && miras.altyazi > 0 && k.adimlar.altyazi === "bekliyor" && Number(r.height) > Number(r.width) * 1.2) {
          var kp = await K.call("KS_disableSufloCaptions", { id: id }, 30000);
          kapatilan = kp && kp.ok ? Number(kp.kapatilan) || 0 : 0;
          if (kapatilan) k.notlar.altyaziMiras = "miras-kapatildi";
        }
        return { ok: true, id: String(r.id || id), width: r.width, height: r.height, end: r.end, fps: r.fps,
          paket: r.paket || [], miras: miras, mirasKapatilan: kapatilan };
      },

      altyazi: async function (k, ctx) {
        var kayit = shortsKaydi(k);
        if (!kayit || !kayit.segs || !kayit.segs.length) return { ok: false, hata: T("Bu Short'un altyazı kaydı yok: Shorts sekansını Altyazı sekmesinde yazıya dökebilirsin.") };
        // Altyazı Efektleri: yazım biçimi ve noktalama oluşturucu ayarından (Altyazı sekmesi ya da hazır görünüm;
        // yoksa stilin kendi kuralı). Panelde "Noktalama" kapalıysa Short da noktalamasız (3.2'deki gibi).
        var ef = job.secim.efekt || {};
        var cc = P.captionCues(kayit, { styleId: job.secim.stilId, lang: job.lang, kase: ef.kase,
          punct: typeof ef.punct === "boolean" ? ef.punct : undefined });
        if (!cc.cues.length) return { atla: "altyazi-bos" };
        var W = ciftBoyut(ctx.width, 1080), H = ciftBoyut(ctx.height, 1920), fps = Number(ctx.fps) > 0 ? Number(ctx.fps) : 30;
        var sa = P.stilAyarlari(job.secim.stilId, kit, H > W * 1.2, job.secim.efekt, job.secim.gorunum === "panel");
        // dil: kalite motorunun kart / satır kırılım dili (Short'un dili; Altyazı Efektleri'nde Türkçe-duyarlı)
        // zamanlar Short sekansının karesine tam oturur (libass santisaniyesi kareyi geçmesin; js/overlay-render.js)
        var kareCue = OR.kareZamanlari ? OR.kareZamanlari(cc.cues, fps, 0) : cc.cues;
        var der = SE.compile({ styleId: job.secim.stilId, cueKind: cc.cueKind, cues: kareCue, offset: 0, width: W, height: H, overrides: sa.overrides,
          dil: typeof job.lang === "string" ? job.lang : undefined });
        var sure = CT.katmanSuresi(cc.cues[cc.cues.length - 1].end, Number(ctx.end) || 0, fps, false);
        var yol = cikti("altyazi", k);
        await OR.render(K, { ass: der.ass, fontFiles: der.fontFiles, g: W, y: H, fps: fps, sure: sure, cikti: yol,
          onek: "overlay-paket-", fontDizini: K.path.join(uzantiDizini(), "fonts"), timeout: 1800000, iptal: katmanIptali() });
        var yer = await K.call("KS_placeOverlay", { path: yol, at: 0, name: P.KATMAN.altyazi, expectSeqId: ctx.id }, 120000);
        if (!yer || !yer.ok) { sil(yol); return { ok: false, hata: (yer && yer.error) || "?" }; }
        return { ok: true };
      },

      kanca: async function (k, ctx) {
        if (!window.KKanca) return { ok: false, hata: "Kanca modülü yüklenemedi." };
        var r = await KKanca.ekle({ text: k.kanca, at: 0, stil: job.kancaStil, dur: job.kancaSure, expectSeqId: ctx.id, ad: P.KATMAN.kanca, sessiz: true,
          iptal: katmanIptali() });
        if (r && r.iptal) return { ok: false, iptal: true, hata: "İptal edildi" };
        return r && r.ok ? { ok: true } : { ok: false, hata: (r && r.hata) || "Kanca başlığı eklenemedi." };
      },

      cerceve: async function (k, ctx) {
        var W = ciftBoyut(ctx.width, 1080), H = ciftBoyut(ctx.height, 1920), fps = Number(ctx.fps) > 0 ? Number(ctx.fps) : 30;
        var dur = Number(ctx.end) > 0 ? Number(ctx.end) : Math.max(1, k.end - k.start);
        var sa = P.stilAyarlari(job.secim.stilId, kit, H > W * 1.2, job.secim.efekt, job.secim.gorunum === "panel");
        var hk = kit && MK ? MK.mergeHook({}, kit) : {};
        var cp = P.cercevePlani({ W: W, H: H, dur: dur, secim: job.secim, kit: kit, logoAcik: job.logoAcik,
          hookDur: k.adimlar.kanca === "tamam" || k.adimlar.kanca === "bekliyor" ? job.kancaSure : 0,
          altyaziKonum: sa.konum, altyaziY: sa.konumY, altyaziAcik: k.adimlar.altyazi === "tamam", lang: job.lang,
          font: hk.font, renk: hk.renk, vurguRenk: hk.vurguRenk, ctaStil: kit && kit.kanca && kit.kanca.stil ? kit.kanca.stil : "serit" });
        if (cp.ctaNeden) k.notlar.cta = cp.ctaNeden;
        if (cp.ctaDilNot) k.notlar.ctaDil = cp.ctaDilNot;
        if (cp.bos) return { atla: cp.ctaNeden || "cerceve-bos" };
        var ass = EK.composeFrameAss({ W: W, H: H, ctaAss: cp.cta ? cp.cta.ass : "", ctaStart: cp.cta ? cp.cta.start : 0, progress: cp.progress });
        var yol = cikti("cerceve", k);
        var katman = await OR.render(K, { ass: ass, fontFiles: cp.cta ? cp.cta.fontFiles : [], g: W, y: H, fps: fps,
          sure: CT.katmanSuresi(dur, Number(ctx.end) || 0, fps, true), cikti: yol, assAd: "cerceve.ass", onek: "overlay-paket-",
          fontDizini: K.path.join(uzantiDizini(), "fonts"), logo: cp.logo, timeout: 1800000, iptal: katmanIptali() });
        if (katman && katman.logoAtlandi) k.notlar.logo = "logo-yok";
        var yer = await K.call("KS_placeOverlay", { path: yol, at: 0, name: P.KATMAN.cerceve, expectSeqId: ctx.id }, 120000);
        if (!yer || !yer.ok) { sil(yol); return { ok: false, hata: (yer && yer.error) || "?" }; }
        return { ok: true };
      },

      metin: async function (k) {
        var kredi = job.secim.kredi ? krediMetni(job.lang) : "";
        var parsed = null;
        var cfg = job.metinAI && window.KCaptions && KCaptions.chatConfig ? KCaptions.chatConfig() : null;
        if (cfg) {
          var kayit = shortsKaydi(k);
          var segs = kayit && kayit.segs && kayit.segs.length ? kayit.segs : [{ start: 0, end: 1, text: k.neden || k.baslik }];
          var pr = P.packPrompt(segs, { lang: job.lang, genre: job.tur, title: k.baslik, hook: k.kanca });
          try {
            var icerik = await llm(cfg, { model: cfg.model, temperature: 0.7, response_format: { type: "json_object" },
              messages: [{ role: "system", content: pr.system }, { role: "user", content: pr.user }] });
            parsed = P.parsePack(icerik);
            if (!parsed.youtube && !parsed.tiktok && !parsed.reels) k.notlar.metinAi = "ai-bozuk";
          } catch (e) {
            K.log("[shorts-paket] paylaşım metni: " + (e && e.message ? e.message : e));
            k.notlar.metinAi = "ai-hata";
            parsed = null;
          }
        }
        return { ok: true, paylasim: P.paketMetni(parsed, k, { lang: job.lang, kredi: kredi }) };
      },

      kaydet: isKaydet,
      ilerleme: function (j, i, adim) {
        aktifAdim = { i: i, adim: adim };
        listeCiz(j);
        var k = j.kisalar[i];
        if (k && calisiyorMu) durum(T("Short") + " " + k.no + "/" + j.kisalar.length + " · " + T(ADIM_ETIKET[adim]) + "…");
      },
      iptalMi: function () { return iptalIstendi; },
      anaSekansaDon: async function (j) {
        if (j.kaynakId) await K.call("KS_openSequenceById", { id: j.kaynakId }, 60000);
      }
    };
  }

  /* ---------------- paylaşım paketi dosyaları ---------------- */

  async function dosyalariYaz(job) {
    var kisalar = job.kisalar.filter(function (k) { return k.paylasim || k.adimlar.sekans === "tamam"; });
    if (!kisalar.length) return null;
    var dir = "";
    try {
      var pd = await K.call("KS_projectDir", undefined, 15000);
      dir = pd && pd.ok && pd.dir ? String(pd.dir) : "";
    } catch (e) { dir = ""; }
    var ad = P.paketDosyaAdi(new Date(job.ts));
    var dil = arayuzDili();
    var tarih = new Date(job.ts).toLocaleString(dil === "en" ? "en-US" : "tr-TR");
    var txt = P.paylasimTxt(kisalar, { lang: dil, kaynak: job.kaynakAd, tarih: tarih });
    var csv = P.paylasimCsv(kisalar, { lang: dil });
    var adaylar = [dir, K.srtDir()].filter(Boolean);
    for (var i = 0; i < adaylar.length; i++) {
      try {
        K.fs.mkdirSync(adaylar[i], { recursive: true });
        var t = K.path.join(adaylar[i], ad + ".txt"), c = K.path.join(adaylar[i], ad + ".csv");
        K.fs.writeFileSync(t, txt, "utf8");
        K.fs.writeFileSync(c, csv, "utf8");
        return { dir: adaylar[i], txt: t, csv: c };
      } catch (e) { K.log("[shorts-paket] paket yazılamadı (" + adaylar[i] + "): " + e.message); }
    }
    return null;
  }

  function klasoruAc() {
    if (!sonKlasor) return;
    K.run(K.MAC ? "open" : "explorer", [sonKlasor]).catch(function () {});
  }

  /* ---------------- çalıştırma ---------------- */

  // iptalIstendi burada sıfırlanmaz: hazırlık sırasında basılan İptal geçerli kalır (olustur / devam sıfırlar)
  async function calistir(job) {
    calisiyorMu = true;
    sonKlasor = "";
    guncelle();
    listeCiz(job);
    var dosyalar = null;
    try {
      await P.runJob(job, bagimliliklar(job));
      if (job.secim.metin || job.kisalar.some(function (k) { return k.adimlar.sekans === "tamam"; })) dosyalar = await dosyalariYaz(job);
    } catch (e) {
      durum("✕ " + K.hataYardimi(e), "bad");
    } finally {
      calisiyorMu = false;
      aktifAdim = null;
      listeCiz(job);
      if (dosyalar) sonKlasor = dosyalar.dir;
      guncelle();
    }
    var oz = P.ozet(job);
    var mesaj = (job.durum === "iptal" ? T("Paket durduruldu") : T("Shorts Paketi hazır")) + ": " + oz.bitenKisa + "/" + oz.kisa + " " + T("Short tamam") +
      (oz.eksikKisa ? " · " + oz.eksikKisa + " " + T("katmansız Short (ffmpeg / libass yok)") : "") +
      (oz.hata ? " · " + oz.hata + " " + T("adım hatalı (Devam et ile yeniden dene)") : "") +
      (dosyalar ? " · " + T("paylaşım paketi klasörde") : "");
    var uyar = oz.hata || oz.eksikKisa || job.durum === "iptal";
    durum(mesaj, uyar ? "warn" : "good");
    KApp.toast(mesaj, uyar ? "warn" : "good", 10000, dosyalar ? { metin: T("Klasörü aç"), fn: klasoruAc } : null);
    if (oz.bitenKisa && KApp.davetAni) KApp.davetAni("shorts");
  }

  async function olustur() {
    if (calisiyorMu || !P) return;
    // Pro (deneme hakkı yok: tek seferde çok sayıda katman ve sekans üretir)
    if (typeof Pro !== "undefined" && !Pro.gate("shortsPaket")) return;
    if (window.KViral && KViral.mesgul && KViral.mesgul()) { durum(T("Viral anlar şu an meşgul, birazdan tekrar dene."), "warn"); return; }
    var anlar = window.KViral && KViral.paketAnlari ? KViral.paketAnlari() : [];
    if (!anlar.length) { durum(T(nedenMetni("secim-yok")), "warn"); return; }
    var secim0 = secimOku();
    if (secim0.cta && secim0.ctaSecim === "ozel" && !String(secim0.ctaOzel || "").trim()) {
      durum(T("Kendi CTA metnini yaz ya da hazır bir metin seç."), "warn");
      return;
    }
    // yarım iş sessizce silinmesin: yeni paket onun "Devam et" kaydının yerine geçer
    if (kayitliIs()) {
      var degistir = window.confirm ? window.confirm(uiMetni("Yarım kalan bir Shorts Paketi var. Yeni paket başlarsa onun kalan adımları artık sürdürülemez (oluşan sekanslar projede kalır). Yeni paket başlasın mı?")) : false;
      if (!degistir) { durum(T("Yarım paket korundu: kaldığı yerden sürdürmek için Devam et."), "warn"); guncelle(); return; }
    }
    calisiyorMu = true;   // ilk await'ten ÖNCE: çift tıklama iki paket başlatmasın
    iptalIstendi = false;
    yeniKatmanJetonu();
    bagNesli = null;
    guncelle();
    var basladi = false;
    function durdu() {
      if (!iptalIstendi) return false;
      durum(T("Paket durduruldu") + ": " + T("hiçbir sekans oluşturulmadı."), "warn");
      return true;
    }
    try {
      durum(T("Hazırlanıyor…"));
      var nesil = KViral.nesil ? KViral.nesil() : null;
      var d = await KViral.sekansDenetle();
      if (durdu()) return;
      if (d.uyari) { durum(T(d.uyari), "warn"); return; }
      var yet = await yetenekler();
      if (durdu()) return;
      if (!yet.subsequence) { durum(T("Bu Premiere sürümü alt sekans oluşturmayı desteklemiyor."), "warn"); return; }
      var secim = secimOku();
      secimKaydet();
      if (!yet.autoReframe) {
        var onay = window.confirm ? window.confirm(uiMetni("Bu Premiere sürümünde Auto Reframe yok: 9:16 Shorts yapılamaz. Paket yatay sekanslarla hazırlansın mı?")) : false;
        if (!onay) { durum(T(nedenMetni("reframe-yok")), "warn"); return; }
        secim.yatay = true;
      }
      var kit = markaKiti();
      var plan = P.planla({ anlar: anlar, kit: kit, secim: secim, yetenek: yet });
      if (plan.hata) { durum(T(nedenMetni(plan.hata)), "warn"); return; }
      var ctx = window.KApp && KApp.ctx ? KApp.ctx() : {};
      var job = P.newJob({ plan: plan, kaynakId: d.sekans, kaynakAd: String(ctx.sequence || ""),
        lang: window.KCaptions && KCaptions.language ? KCaptions.language() : "tr", ts: Date.now() });
      job.tur = KViral.tur ? KViral.tur() : "";
      job.kancaStil = kit && kit.kanca.stil ? kit.kanca.stil : (el("kanca-stil") ? el("kanca-stil").value : "kutu");
      job.kancaSure = kit ? kit.kanca.sure : (Number(el("kanca-sure") ? el("kanca-sure").value : 3) || 3);
      plan.uyarilar.forEach(function (u) { K.log("[shorts-paket] " + nedenMetni(u)); });
      // altyazı kayıtları işin kendi transkriptinden: her Short'a kendi aralığı (Devam et'te de bu kullanılır)
      // bölümleme modu da aynı yerden (kelime kelimeye geçilse bile satırlar satır kalır)
      var kaynakSegs = KViral.kaynakSegs ? KViral.kaynakSegs() : null;
      var kaynakMod = kaynakSegs && KViral.kaynakMod ? KViral.kaynakMod() : null;
      var kaynakDil = kaynakSegs && KViral.kaynakDil ? KViral.kaynakDil() : null;
      if (!kaynakSegs && window.KCaptions && KCaptions.rawSegments) {
        kaynakSegs = KCaptions.rawSegments();
        kaynakMod = KCaptions.mode ? KCaptions.mode() : "plain";
        kaynakDil = KCaptions.documentLang ? KCaptions.documentLang() : null;
      }
      P.kaynakEkle(job, kaynakSegs || [], kaynakMod);
      // transkriptin belge dili: Shorts altyazı kaydına yazılır (Altyazı'ya yüklenince belgenin dili)
      if (typeof kaynakDil === "string") job.kaynakDil = kaynakDil;
      if (durdu()) return;
      // atlanacak katmanlar ve uyarılar baştan söylenir (iş bitince değil)
      var onceden = P.atlamaOzeti(plan).map(function (g) {
        return g.adimlar.map(function (a) { return T(ADIM_ETIKET[a]); }).join(", ") + " " + T("atlanacak") + ": " + T(nedenMetni(g.neden));
      }).concat(plan.uyarilar.map(function (u) { return T(nedenMetni(u)); }));
      if (onceden.length) KApp.toast(onceden.join(" · "), "warn", 12000);
      bagNesli = nesil;
      basladi = true;
      calisiyorMu = false;   // calistir yeniden kurar
      await calistir(job);
    } catch (e) {
      durum("✕ " + K.hataYardimi(e), "bad");
    } finally {
      if (!basladi) { calisiyorMu = false; guncelle(); }
    }
  }

  async function devam() {
    if (calisiyorMu) return;
    if (typeof Pro !== "undefined" && !Pro.gate("shortsPaket")) return;
    var job = kayitliIs();
    if (!job) { guncelle(); return; }
    P.resumeJob(job);
    iptalIstendi = false;
    yeniKatmanJetonu();
    // ekrandaki arama bu işin olmayabilir: kaynak sekansa bağlanmaz; altyazı kaydı işin kendi transkriptinden
    bagNesli = null;
    await calistir(job);
  }

  function iptal() {
    if (!calisiyorMu) return;
    iptalIstendi = true;
    if (katmanJetonu) katmanJetonu.iptal();   // süren katman render'ı hemen durur
    durum(T("Sıradaki adımdan önce durduruluyor…"), "warn");
  }

  function init() {
    if (!P || !el("cap-paket")) return;
    stilleriCiz();
    secimYukle();
    logoNotu();
    el("cap-paket-olustur").addEventListener("click", olustur);
    el("cap-paket-iptal").addEventListener("click", iptal);
    el("cap-paket-devam").addEventListener("click", devam);
    el("cap-paket-klasor").addEventListener("click", klasoruAc);
    ["cap-paket-stil", "cap-paket-altyazi", "cap-paket-kanca", "cap-paket-ilerleme", "cap-paket-ilerleme-konum", "cap-paket-ilerleme-stil",
      "cap-paket-ilerleme-renk", "cap-paket-cta", "cap-paket-cta-metin", "cap-paket-cta-ozel", "cap-paket-logo", "cap-paket-metin", "cap-paket-kredi"].forEach(function (id) {
      if (el(id)) el(id).addEventListener("change", function () { ozelAlan(); secimKaydet(); });
    });
    // Paneli açınca: Altyazı sekmesindeki stil ve Marka Kiti logosu değişmiş olabilir
    el("cap-paket").addEventListener("toggle", function () {
      if (!el("cap-paket").open || calisiyorMu) return;
      var sec = el("cap-paket-stil").value;
      stilleriCiz();
      if (sec === "panel" || (AE && AE.gorunum(sec))) el("cap-paket-stil").value = sec;
      logoNotu();
      var j = kayitliIs();
      if (j && !el("cap-paket-liste").childNodes.length) listeCiz(j);
      guncelle();
    });
    // panel yeniden açıldıysa ekranda an yoktur: yarım iş varsa kutu yine görünür (Devam et için)
    var yarim = kayitliIs();
    if (yarim) { el("cap-paket").hidden = false; listeCiz(yarim); }
    guncelle();
  }

  return { init: init, guncelle: guncelle, calisiyor: function () { return calisiyorMu; },
    yarimIsVar: function () { try { return calisiyorMu || !!kayitliIs(); } catch (e) { return false; } } };
})();
