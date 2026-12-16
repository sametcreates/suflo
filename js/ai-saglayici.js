/*
 * Suflo — Yapay zekâ (metin modeli) sağlayıcısı
 *
 * Çeviri, viral anlar, bölümler, B-roll fikirleri, kanca başlığı, metinden kesim yardımı,
 * Shorts paketi ve rehberin AI denetimi tek bir OpenAI uyumlu sohbet ucundan geçer
 * (js/captions.js chatConfig / chatCall). Önceden tek bir 2024 modeli sabit yazılıydı: sağlayıcı
 * modeli emekliye ayırınca bütün AI özellikleri birden bozuluyordu. Bu modül:
 *   - sağlayıcı ön ayarları (Groq, Gemini, OpenRouter, Ollama, OpenAI, özel uç),
 *   - ayarlardan yapılandırma (aiProvider "auto" = eski davranışın birebir aynısı),
 *   - /models listesinden genel sohbet modeli seçimi (modelSec),
 *   - hata sınıflandırma (hataSinifi) ve
 *   - tek yeniden denemeli çağrı (cagir: model kalktıysa listeden yenisini seçip hatırlar;
 *     JSON kipi desteklenmiyorsa response_format'sız bir kez daha) sağlar.
 *
 * Saf modül: DOM'a, dosyaya dokunmaz; ağ isteği çağıranın verdiği deps ile yapılır
 * (CEF 74 / Node 12 ve Node 18+ uyumlu ES5, async/await yok). API anahtarı hiçbir iletiye yazılmaz.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.SufloAI = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  var ESKI_MODEL = "llama-3.3-70b-versatile";   // 2024'ten beri Groq / özel uç varsayılanı (auto'da aynen)

  /*
   * tercih: sıralı liste; dize birebir eşleşir, RegExp kalıbına uyanlar arasında sürümü/boyutu
   * büyük olan seçilir. Bugünkü varsayılan her listenin başında: o model durdukça hiçbir şey değişmez.
   */
  var SAGLAYICILAR = {
    groq: {
      ad: "Groq", taban: "https://api.groq.com/openai/v1", anahtar: true, ucretsiz: true,
      varsayilan: ESKI_MODEL,
      tercih: [ESKI_MODEL, /^llama-3\.\d+-70b/, /^meta-llama\/llama-4-maverick/, /^openai\/gpt-oss-120b$/,
        /^moonshotai\/kimi-k2/, /^meta-llama\/llama-4-scout/, /^qwen\/qwen3-32b$/, /^openai\/gpt-oss-20b$/,
        /^llama-3\.\d+-8b-instant$/]
    },
    gemini: {
      ad: "Google Gemini", taban: "https://generativelanguage.googleapis.com/v1beta/openai", anahtar: true, ucretsiz: true,
      varsayilan: "gemini-2.5-flash",
      tercih: ["gemini-2.5-flash", /^gemini-\d+(\.\d+)?-flash$/, /^gemini-flash-latest$/, /^gemini-\d+(\.\d+)?-flash-lite$/,
        /^gemini-\d+(\.\d+)?-pro$/, /^gemini-\d+(\.\d+)?-flash/, /^gemma-\d+(-\d+b)?/]
    },
    openrouter: {
      ad: "OpenRouter", taban: "https://openrouter.ai/api/v1", anahtar: true, ucretsiz: true,
      varsayilan: "meta-llama/llama-3.3-70b-instruct:free",
      tercih: ["meta-llama/llama-3.3-70b-instruct:free", /^meta-llama\/llama-3\.\d+-70b-instruct:free$/,
        /^deepseek\/deepseek-(chat|v3)[^:]*:free$/, /^google\/gemini-[\d.]+-flash[^:]*:free$/, /^qwen\/qwen[\d.]*-\d+b[^:]*:free$/,
        /^meta-llama\/llama-4-maverick:free$/, /^mistralai\/[^:]+:free$/, /^google\/gemma-[^:]+:free$/, /:free$/]
    },
    ollama: {
      ad: "Ollama", taban: "http://localhost:11434/v1", anahtar: false, yerel: true,
      varsayilan: "llama3.2",
      tercih: [/^llama3\.3(:|$)/, /^qwen3(:|$)/, /^qwen2\.5(:|$)/, /^gemma3(:|$)/, /^llama3\.\d(:|$)/, /^llama3(:|$)/,
        /^mistral(-nemo|-small)?(:|$)/, /^phi4(:|$)/]
    },
    openai: {
      ad: "OpenAI", taban: "https://api.openai.com/v1", anahtar: true,
      varsayilan: "gpt-4o-mini",
      tercih: ["gpt-4o-mini", /^gpt-4\.1-mini$/, /^gpt-4o$/, /^gpt-4\.1$/, /^gpt-5(\.\d+)?-mini$/, /^gpt-5(\.\d+)?$/]
    },
    custom: {
      ad: "Özel endpoint", taban: "", anahtar: false,
      varsayilan: ESKI_MODEL,
      tercih: [ESKI_MODEL, /^llama-3\.\d+-70b/, /llama-?3\.\d.*70b.*instruct/i, /qwen.*instruct/i, /instruct|chat/i]
    }
  };
  var SIRA = ["auto", "groq", "gemini", "openrouter", "ollama", "openai", "custom"];

  // Sohbet modeli olmayanlar: konuşma tanıma, ses, görsel, gömme, güvenlik sınıflandırıcıları
  var HARIC = /whisper|tts|speech|guard|embed|rerank|vision|image|imagen|audio|moderation|transcri|realtime|dall-e|sora|veo|aqa|ocr|computer-use|playai|-live\b|native-audio|search-preview|distil/i;

  function metin(x) { return x === undefined || x === null ? "" : String(x); }

  /* ---------------- uç adresi ---------------- */

  // Kullanıcının uç adresi: sondaki /, /audio/transcriptions… ve /chat/completions atılır (taban kalır)
  function tabanAdres(endpoint) {
    var e = metin(endpoint).trim().replace(/\/+$/, "");
    e = e.replace(/\/audio\/transcriptions.*$/, "").replace(/\/chat\/completions$/, "").replace(/\/+$/, "");
    return e;
  }
  function modelsAdresi(url) {
    var u = metin(url).replace(/\/+$/, "");
    if (/\/chat\/completions$/.test(u)) u = u.replace(/\/chat\/completions$/, "");
    return u + "/models";
  }
  function yerelMi(url) {
    var m = /^https?:\/\/(\[[^\]]+\]|[^\/:?#]+)/i.exec(metin(url));
    if (!m) return false;
    var h = m[1].toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  }

  /* ---------------- yapılandırma ---------------- */

  function otoAnahtari(saglayici, url) {
    return saglayici === "custom" ? "custom " + modelsAdresi(url).replace(/\/models$/, "") : saglayici;
  }

  // Seçilen model > otomatik seçilip hatırlanan > ön ayar varsayılanı
  function modelBul(s, saglayici, url, varsayilan) {
    var secim = metin(s.aiModel).trim();
    if (secim) return { model: secim, kaynak: "secim" };
    var oto = s.aiModelOto && typeof s.aiModelOto === "object" ? metin(s.aiModelOto[otoAnahtari(saglayici, url)]).trim() : "";
    if (oto) return { model: oto, kaynak: "oto" };
    return { model: varsayilan, kaynak: "varsayilan" };
  }

  function sonuc(s, saglayici, url, key, varsayilan, oto) {
    var p = SAGLAYICILAR[saglayici];
    var m = modelBul(s, saglayici, url, varsayilan || p.varsayilan);
    return {
      saglayici: saglayici, ad: p.ad, url: url, modelsUrl: modelsAdresi(url), model: m.model, modelKaynak: m.kaynak,
      key: key, yerel: saglayici === "ollama" || yerelMi(url), oto: !!oto, otoAnahtar: otoAnahtari(saglayici, url)
    };
  }

  /*
   * settings → { saglayici, ad, url (…/chat/completions), modelsUrl (…/models), model, key, yerel, … } ya da null.
   * aiProvider "auto" (varsayılan): eski chatConfig'in aynısı — Motor › Bulut yedeği'ndeki provider / apiKey /
   * endpoint; OpenAI → gpt-4o-mini, özel uç → endpoint'in /chat/completions'ı, anahtar varsa Groq.
   */
  function yapilandir(settings) {
    var s = settings || {};
    var secim = metin(s.aiProvider).trim() || "auto";
    if (secim !== "auto" && !SAGLAYICILAR[secim]) secim = "auto";
    var apiKey = metin(s.apiKey);
    if (secim === "auto") {
      if (s.provider === "openai" && apiKey) {
        return sonuc(s, "openai", "https://api.openai.com/v1/chat/completions", apiKey, "gpt-4o-mini", true);
      }
      if (s.provider === "custom" && s.endpoint && apiKey) {
        return sonuc(s, "custom", metin(s.endpoint).replace(/\/audio\/transcriptions.*$/, "/chat/completions"), apiKey, ESKI_MODEL, true);
      }
      // local dahil: anahtar varsa Groq'un ücretsiz LLM'i
      if (apiKey) return sonuc(s, "groq", "https://api.groq.com/openai/v1/chat/completions", apiKey, ESKI_MODEL, true);
      return null;
    }
    var p = SAGLAYICILAR[secim];
    var key = metin(s.aiKey).trim();
    if (!key && (secim === "groq" || secim === "openai")) key = apiKey.trim();
    if (secim === "custom") {
      var uc = metin(s.aiEndpoint).trim();
      if (!uc && s.provider === "custom") { uc = metin(s.endpoint).trim(); if (!key) key = apiKey.trim(); }
      var taban = tabanAdres(uc);
      if (!/^https?:\/\/[^\/]/i.test(taban)) return null;
      return sonuc(s, "custom", taban + "/chat/completions", key);
    }
    if (p.anahtar && !key) return null;
    return sonuc(s, secim, p.taban + "/chat/completions", key);
  }

  /* ---------------- model seçimi ---------------- */

  // /models gövdesi (metin ya da nesne) ya da dizi → model kimlikleri
  function listeOku(govde) {
    var j = govde;
    if (typeof j === "string") { try { j = JSON.parse(j); } catch (e) { return []; } }
    var dizi = Array.isArray(j) ? j : (j && Array.isArray(j.data) ? j.data : (j && Array.isArray(j.models) ? j.models : []));
    var out = [];
    for (var i = 0; i < dizi.length; i++) {
      var x = dizi[i];
      var id = typeof x === "string" ? x : (x ? metin(x.id || x.name || x.model) : "");
      id = id.trim().replace(/^models\//, "");
      if (id && out.indexOf(id) === -1) out.push(id);
    }
    return out;
  }

  // Sohbete uygun kimlikler (ses/görsel/gömme modelleri atılır; OpenRouter'da ücretsiz varsa yalnız ücretsizler)
  function metinModelleri(saglayici, ids) {
    var liste = listeOku(ids).filter(function (id) { return !HARIC.test(id); });
    if (saglayici === "openrouter") {
      var bedava = liste.filter(function (id) { return /:free$/.test(id); });
      if (bedava.length) liste = bedava;
    }
    return liste;
  }

  // Sıralama puanı: sürüm (gemini-2.5 > 2.0, llama-3.3 > 3.1) ve parametre boyutu (70b > 8b)
  function surum(id) {
    var m = /(?:^|[^\d.])(\d+(?:\.\d+)?)(?=-|:|$)/.exec(id.replace(/\d+(\.\d+)?b\b/ig, ""));
    return m ? Number(m[1]) : 0;
  }
  function boyut(id) {
    var m = /(\d+(?:\.\d+)?)b\b/i.exec(id);
    return m ? Number(m[1]) : 0;
  }
  function enIyi(adaylar, liste) {
    return adaylar.slice().sort(function (a, b) {
      return (surum(b) - surum(a)) || (boyut(b) - boyut(a)) || (liste.indexOf(a) - liste.indexOf(b));
    })[0];
  }

  /*
   * /models listesinden genel sohbet modeli: önce sağlayıcının tercih listesi (ilk eşleşen kalıp kazanır),
   * yoksa "instruct/chat" adlı büyük model, o da yoksa kalan ilk kimlik. haric: denenip olmayan modeller.
   */
  function modelSec(saglayici, modelIds, haric) {
    var p = SAGLAYICILAR[saglayici] || SAGLAYICILAR.custom;
    haric = haric || [];
    var liste = metinModelleri(saglayici, modelIds).filter(function (id) { return haric.indexOf(id) === -1; });
    if (!liste.length) return "";
    for (var i = 0; i < p.tercih.length; i++) {
      var t = p.tercih[i];
      if (typeof t === "string") { if (liste.indexOf(t) !== -1) return t; continue; }
      var uyan = liste.filter(function (id) { return t.test(id); });
      if (uyan.length) return enIyi(uyan, liste);
    }
    var genel = liste.filter(function (id) { return /instruct|chat|versatile/i.test(id); });
    if (genel.length) return genel.slice().sort(function (a, b) { return (boyut(b) - boyut(a)) || (liste.indexOf(a) - liste.indexOf(b)); })[0];
    return liste[0];
  }

  /* ---------------- hata sınıfı ---------------- */

  function hataMetni(govde) {
    var t = metin(govde);
    try {
      var j = JSON.parse(t);
      var e = j && (j.error !== undefined ? j.error : j);
      if (Array.isArray(e)) e = e[0] && e[0].error ? e[0].error : e[0];
      if (typeof e === "string") return e;
      if (e && typeof e === "object") {
        return [metin(e.message), metin(e.code), metin(e.type), metin(e.status)].join(" ").replace(/\s+/g, " ").trim() || t;
      }
    } catch (x) {}
    return t;
  }

  /*
   * → "model_yok" | "json_modu" | "kota" | "anahtar" | "baglanti" | "diger"
   * Sıra önemli: Gemini geçersiz anahtarı 400 ile döner; JSON kipi hatası da "not supported" içerir.
   */
  function hataSinifi(status, bodyText) {
    status = Number(status) || 0;
    if (status === 0) return "baglanti";
    var t = hataMetni(bodyText).toLowerCase() + " " + metin(bodyText).toLowerCase();
    if (status === 429 || status === 402 || /rate[_ ]?limit|quota|resource_exhausted|too many requests|insufficient[_ ]credits/.test(t)) return "kota";
    if (status === 401 || status === 403 || /invalid[_ ]api[_ ]key|api key not valid|incorrect api key|api_key_invalid|unauthorized/.test(t)) return "anahtar";
    if (status >= 400 && status < 500 && /response_format|json_object|json mode|json_validate_failed/.test(t)) return "json_modu";
    // "tool calling / temperature … is not supported with this model" model kalktı demek DEĞİL: başka modele geçilmez
    var parametre = /tool|function|parameter|temperature|max_tokens|max_completion_tokens|stream|top_p|logprobs/.test(t);
    if ((status === 400 || status === 404 || status === 410 || status === 422) &&
        (/model_not_found|model_decommissioned/.test(t) ||
         (/model/.test(t) && /decommissioned|does not exist|not found|no longer supported|not a valid model|invalid model|unknown model|no endpoints found/.test(t)) ||
         (/model/.test(t) && !parametre && /not supported|is not available|deprecated/.test(t)))) return "model_yok";
    return "diger";
  }

  /* ---------------- iletiler (anahtar asla yazılmaz) ---------------- */

  function temizle(s, key) {
    var m = metin(s);
    if (key && String(key).length >= 4) m = m.split(String(key)).join("***");
    return m.replace(/\b(gsk_|sk-|sk_|AIza|or-)[A-Za-z0-9_\-]{8,}/g, "***").replace(/Bearer\s+\S+/gi, "Bearer ***");
  }

  function hataYap(sinif, cfg, r, model) {
    cfg = cfg || {};
    var ad = cfg.ad || "Yapay zekâ";
    var p = SAGLAYICILAR[cfg.saglayici] || {};
    var status = r ? Number(r.status) || 0 : 0;
    var ayrinti = temizle(hataMetni(r ? r.body : ""), cfg.key).replace(/\s+/g, " ").trim().slice(0, 160);
    var m;
    if (sinif === "kota") {
      m = p.ucretsiz
        ? ad + " ücretsiz kotası doldu; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç."
        : ad + " kotası doldu ya da istek sınırına takıldın; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç.";
    } else if (sinif === "anahtar") {
      m = ad + " API anahtarını kabul etmedi; Ayarlar › Yapay zekâ'dan anahtarı kontrol et ya da yeni bir anahtar oluştur.";
    } else if (sinif === "baglanti") {
      m = cfg.saglayici === "ollama"
        ? "Ollama'ya bağlanılamadı: Ollama çalışmıyor. Ollama'yı başlat (kurulu değilse ollama.com'dan kur ve bir model indir, ör. ollama pull llama3.2), sonra tekrar dene."
        : ad + " sunucusuna bağlanılamadı (" + (ayrinti || "yanıt yok") + "); internet bağlantını ya da vekil sunucu ayarını kontrol et.";
    } else if (sinif === "model_yok") {
      m = cfg.saglayici === "ollama"
        ? "Ollama'da kullanılabilir bir metin modeli yok (" + temizle(model, cfg.key) + "); terminalde ollama pull llama3.2 ile bir model indir, sonra tekrar dene."
        : ad + " bu modeli sunmuyor (" + temizle(model, cfg.key) + ") ve yerine geçecek bir metin modeli bulunamadı; Ayarlar › Yapay zekâ › Modelleri getir ile bir model seç.";
    } else if (sinif === "yanit") {
      m = ad + " yanıtı okunamadı: " + (temizle(metin(r && r.body), cfg.key).slice(0, 120) || "boş yanıt");
    } else {
      m = ad + " hata verdi (HTTP " + status + "): " + (ayrinti || "ayrıntı yok");
    }
    var e = new Error(m);
    e.sinif = sinif;
    e.status = status;
    e.saglayici = cfg.saglayici || "";
    e.govde = temizle(r ? r.body : "", cfg.key).slice(0, 2000);   // yeniden deneme beklemesi için (Shorts paketi)
    e.aiHatasi = true;
    return e;
  }

  /* ---------------- çağrı ---------------- */

  function basliklar(cfg) {
    var h = {};
    if (cfg && cfg.key) h.Authorization = "Bearer " + cfg.key;
    return h;
  }
  function kopya(o) {
    var c = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k];
    return c;
  }

  /*
   * cfg: yapilandir() sonucu. body: OpenAI sohbet gövdesi; tüm alanlar (tools, tool_choice, stream dışı her şey)
   * olduğu gibi gider, yalnız model eksikse cfg.model konur. deps:
   *   httpJson(url, headers, bodyObj) → Promise<{status, body}>
   *   httpGet(url, headers)           → Promise<{status, body}>   (model kalktığında /models)
   *   kaydet(model, cfg, eskiModel)   isteğe bağlı: otomatik seçilen modeli hatırla
   * Döner: Promise<ayrıştırılmış JSON yanıt>. Model kalktıysa (model_yok) listeden yenisi seçilir, cfg.model
   * güncellenir, bir kez yeniden denenir; JSON kipi desteklenmiyorsa response_format'sız bir kez daha.
   */
  function cagir(cfg, body, deps) {
    deps = deps || {};
    if (!cfg || !cfg.url) return Promise.reject(hataYap("diger", cfg, { status: 0, body: "yapılandırma yok" }));
    var ilk = kopya(body || {});
    if (!ilk.model) ilk.model = cfg.model;

    function tur(govde, modelDenendi, jsonDenendi) {
      var istek;
      try { istek = Promise.resolve(deps.httpJson(cfg.url, basliklar(cfg), govde)); }
      catch (e0) { istek = Promise.reject(e0); }
      return istek.then(function (r) {
        r = r || { status: 0, body: "" };
        var status = Number(r.status) || 0;
        if (status >= 200 && status < 300) {
          if (r.body && typeof r.body === "object") return r.body;
          try { return JSON.parse(r.body); }
          catch (eP) { throw hataYap("yanit", cfg, r, govde.model); }
        }
        var sinif = hataSinifi(status, r.body);
        if (sinif === "model_yok" && !modelDenendi && typeof deps.httpGet === "function") {
          return yeniModel(govde.model).then(function (yeni) {
            if (!yeni) throw hataYap("model_yok", cfg, r, govde.model);
            var eski = govde.model;
            cfg.model = yeni;
            cfg.modelKaynak = "oto";
            if (typeof deps.kaydet === "function") { try { deps.kaydet(yeni, cfg, eski); } catch (eK) {} }
            var g2 = kopya(govde);
            g2.model = yeni;
            return tur(g2, true, jsonDenendi);
          });
        }
        if (sinif === "json_modu" && !jsonDenendi && govde.response_format) {
          var g3 = kopya(govde);
          delete g3.response_format;
          return tur(g3, modelDenendi, true);
        }
        throw hataYap(sinif, cfg, r, govde.model);
      }, function (e) {
        throw hataYap("baglanti", cfg, { status: 0, body: metin(e && e.message ? e.message : e) }, govde.model);
      });
    }

    function yeniModel(eski) {
      var g;
      try { g = Promise.resolve(deps.httpGet(cfg.modelsUrl, basliklar(cfg))); }
      catch (e1) { g = Promise.reject(e1); }
      return g.then(function (lr) {
        if (!lr || !(lr.status >= 200 && lr.status < 300)) return "";
        return modelSec(cfg.saglayici, lr.body, [eski]);
      }, function () { return ""; });
    }

    return tur(ilk, false, false);
  }

  // Ayarlar › Modelleri getir: sohbete uygun kimlikler (hata: sınıflı Error)
  function modelleriGetir(cfg, deps) {
    deps = deps || {};
    if (!cfg) return Promise.reject(hataYap("diger", cfg, { status: 0, body: "yapılandırma yok" }));
    var g;
    try { g = Promise.resolve(deps.httpGet(cfg.modelsUrl, basliklar(cfg))); }
    catch (e0) { g = Promise.reject(e0); }
    return g.then(function (r) {
      r = r || { status: 0, body: "" };
      if (r.status >= 200 && r.status < 300) return metinModelleri(cfg.saglayici, r.body);
      throw hataYap(hataSinifi(r.status, r.body), cfg, r, cfg.model);
    }, function (e) {
      throw hataYap("baglanti", cfg, { status: 0, body: metin(e && e.message ? e.message : e) }, cfg.model);
    });
  }

  // Ayarlar › Bağlantıyı sına: tek, küçük bir sohbet çağrısı → { ad, model }
  function sina(cfg, deps) {
    // max_tokens / temperature yok: akıl yürüten modeller (gpt-5 vb.) bunları reddediyor
    return cagir(cfg, { model: cfg && cfg.model,
      messages: [{ role: "user", content: "Reply with: ok" }] }, deps).then(function () {
      return { ad: cfg.ad, model: cfg.model, saglayici: cfg.saglayici };
    });
  }

  return {
    SAGLAYICILAR: SAGLAYICILAR, SIRA: SIRA.slice(), ESKI_MODEL: ESKI_MODEL, HARIC: HARIC,
    tabanAdres: tabanAdres, modelsAdresi: modelsAdresi, yerelMi: yerelMi, otoAnahtari: otoAnahtari,
    yapilandir: yapilandir, listeOku: listeOku, metinModelleri: metinModelleri, modelSec: modelSec,
    hataSinifi: hataSinifi, hataYap: hataYap, temizle: temizle,
    cagir: cagir, modelleriGetir: modelleriGetir, sina: sina
  };
});
