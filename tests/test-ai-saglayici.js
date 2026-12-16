// Suflo testi: js/ai-saglayici.js (SufloAI) — metin modeli sağlayıcısı, model seçimi, hata sınıfı,
// tek yeniden denemeli çağrı; js/captions.js chatConfig/chatCall kablolaması; Ayarlar › Yapay zekâ arayüzü
var fs = require("fs"), path = require("path");
var KOK = path.join(__dirname, "..");
var AI = require(path.join(KOK, "js", "ai-saglayici.js"));
var I18N = require(path.join(KOK, "js", "i18n.js")), EN = require(path.join(KOK, "i18n", "en.js"));
I18N.setDictionary(EN);
var gecen = 0, toplam = 0;
function ok(ad, k, ek) { toplam++; if (k) gecen++; console.log((k ? "PASS " : "FAIL ") + ad + (ek !== undefined ? "   [" + String(ek).slice(0, 300) + "]" : "")); }
function J(x) { return JSON.stringify(x); }

/* ---------------- ön ayarlar ---------------- */
var P = AI.SAGLAYICILAR;
ok("ön ayarlar: altı sağlayıcı ve taban adresleri", P.groq.taban === "https://api.groq.com/openai/v1" &&
  P.gemini.taban === "https://generativelanguage.googleapis.com/v1beta/openai" && P.openrouter.taban === "https://openrouter.ai/api/v1" &&
  P.ollama.taban === "http://localhost:11434/v1" && P.openai.taban === "https://api.openai.com/v1" && P.custom.taban === "" &&
  J(AI.SIRA) === J(["auto", "groq", "gemini", "openrouter", "ollama", "openai", "custom"]));
ok("ön ayarlar: bugünkü varsayılanlar tercih listesinin başında", P.groq.tercih[0] === "llama-3.3-70b-versatile" && P.openai.tercih[0] === "gpt-4o-mini" &&
  P.custom.tercih[0] === "llama-3.3-70b-versatile" && P.ollama.anahtar === false);
ok("tabanAdres: /audio/transcriptions… ve /chat/completions atılır", AI.tabanAdres("https://x.io/v1/audio/transcriptions") === "https://x.io/v1" &&
  AI.tabanAdres("https://x.io/v1/chat/completions/") === "https://x.io/v1" && AI.tabanAdres(" http://localhost:1234/v1/ ") === "http://localhost:1234/v1");

/* ---------------- auto = eski chatConfig (birebir) ---------------- */
// Değişiklikten önceki js/captions.js chatConfig (2024 sabit modeli) — karşılaştırma için aynen
function eskiChatConfig(s) {
  if (s.provider === "openai" && s.apiKey) {
    return { url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", key: s.apiKey };
  }
  if (s.provider === "custom" && s.endpoint && s.apiKey) {
    return { url: s.endpoint.replace(/\/audio\/transcriptions.*$/, "/chat/completions"), model: "llama-3.3-70b-versatile", key: s.apiKey };
  }
  if (s.apiKey) return { url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", key: s.apiKey };
  return null;
}
var eskiAyarlar = [];
["local", "groq", "openai", "custom", undefined, "bilinmeyen"].forEach(function (pr) {
  ["", "gsk_abcdefgh12345678"].forEach(function (k) {
    ["", "https://my.host/v1/audio/transcriptions", "https://my.host/v1/chat/completions", "https://my.host/v1"].forEach(function (e) {
      eskiAyarlar.push({ provider: pr, apiKey: k, endpoint: e });
    });
  });
});
var farkli = [];
eskiAyarlar.forEach(function (s) {
  [s, Object.assign({ aiProvider: "auto" }, s), Object.assign({ aiProvider: "" }, s), Object.assign({ aiProvider: "yok-boyle" }, s)].forEach(function (s2) {
    var a = eskiChatConfig(s2), b = AI.yapilandir(s2);
    var bKisa = b ? { url: b.url, model: b.model, key: b.key } : null;
    if (J(a) !== J(bKisa)) farkli.push(J(s2) + " eski=" + J(a) + " yeni=" + J(bKisa));
  });
});
ok("auto: " + eskiAyarlar.length * 4 + " eski ayar bileşiminde url/model/key eskisinin aynısı", farkli.length === 0, farkli.slice(0, 2).join(" | "));
var oto = AI.yapilandir({ provider: "local", apiKey: "gsk_x" });
ok("auto: sağlayıcı ve models adresi de verilir", oto.saglayici === "groq" && oto.modelsUrl === "https://api.groq.com/openai/v1/models" && oto.oto === true && oto.yerel === false);
var otoCustom = AI.yapilandir({ provider: "custom", apiKey: "k", endpoint: "https://my.host/v1/audio/transcriptions" });
ok("auto + özel uç: models adresi tabandan", otoCustom.saglayici === "custom" && otoCustom.modelsUrl === "https://my.host/v1/models", otoCustom.modelsUrl);
ok("auto: hatırlanan model (aiModelOto) yalnız eski model kalkınca yazılır, yazıldıysa kullanılır",
  AI.yapilandir({ apiKey: "k", aiModelOto: { groq: "llama-4-x" } }).model === "llama-4-x" &&
  AI.yapilandir({ apiKey: "k", aiModelOto: { openai: "gpt-x" } }).model === "llama-3.3-70b-versatile");
ok("auto: elle seçilen model (aiModel) öncelikli", AI.yapilandir({ apiKey: "k", aiModel: "qwen/qwen3-32b", aiModelOto: { groq: "z" } }).model === "qwen/qwen3-32b");

/* ---------------- açık sağlayıcılar ---------------- */
var g = AI.yapilandir({ aiProvider: "gemini", aiKey: "AIzaSyTestKey123456" });
ok("gemini: taban + /chat/completions, aiKey", g.url === "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" &&
  g.modelsUrl === "https://generativelanguage.googleapis.com/v1beta/openai/models" && g.key === "AIzaSyTestKey123456" && g.model === "gemini-2.5-flash");
ok("gemini/openrouter: anahtar yoksa null (apiKey'e düşmez)", AI.yapilandir({ aiProvider: "gemini", apiKey: "gsk_x" }) === null &&
  AI.yapilandir({ aiProvider: "openrouter", apiKey: "gsk_x" }) === null);
ok("groq/openai: aiKey boşsa apiKey kullanılır", AI.yapilandir({ aiProvider: "groq", apiKey: "gsk_x" }).key === "gsk_x" &&
  AI.yapilandir({ aiProvider: "openai", apiKey: "sk-x" }).key === "sk-x" && AI.yapilandir({ aiProvider: "openai", apiKey: "sk-x", aiKey: "sk-y" }).key === "sk-y");
var ol = AI.yapilandir({ aiProvider: "ollama" });
ok("ollama: anahtarsız, yerel, http://localhost", ol && ol.key === "" && ol.yerel === true && ol.url === "http://localhost:11434/v1/chat/completions");
var cu = AI.yapilandir({ aiProvider: "custom", aiEndpoint: "http://127.0.0.1:1234/v1/chat/completions" });
ok("custom: uç normalleşir, anahtarsız olabilir, localhost yerel", cu && cu.url === "http://127.0.0.1:1234/v1/chat/completions" && cu.modelsUrl === "http://127.0.0.1:1234/v1/models" && cu.yerel === true);
ok("custom: uç yoksa null; transkripsiyon özel ucu varsa ona düşer", AI.yapilandir({ aiProvider: "custom" }) === null &&
  AI.yapilandir({ aiProvider: "custom", provider: "custom", endpoint: "https://h/v1/audio/transcriptions", apiKey: "k" }).url === "https://h/v1/chat/completions");
ok("custom: hatırlanan model uç adresine göre", AI.yapilandir({ aiProvider: "custom", aiEndpoint: "http://localhost:1234/v1", aiModelOto: { "custom http://localhost:1234/v1": "m1" } }).model === "m1" &&
  AI.yapilandir({ aiProvider: "custom", aiEndpoint: "http://localhost:9999/v1", aiModelOto: { "custom http://localhost:1234/v1": "m1" } }).model === "llama-3.3-70b-versatile");

/* ---------------- modelSec ---------------- */
var GROQ_2026 = ["whisper-large-v3", "whisper-large-v3-turbo", "distil-whisper-large-v3-en", "playai-tts", "llama-guard-4-12b",
  "meta-llama/llama-prompt-guard-2-86m", "llama-3.1-8b-instant", "meta-llama/llama-4-scout-17b-16e-instruct",
  "meta-llama/llama-4-maverick-17b-128e-instruct", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3-32b", "groq/compound"];
ok("modelSec groq: llama-3.3 kalkınca ses/guard atlanır, maverick seçilir", AI.modelSec("groq", GROQ_2026) === "meta-llama/llama-4-maverick-17b-128e-instruct", AI.modelSec("groq", GROQ_2026));
ok("modelSec groq: bugünkü model listedeyse o", AI.modelSec("groq", GROQ_2026.concat(["llama-3.3-70b-versatile"])) === "llama-3.3-70b-versatile");
ok("modelSec groq: yeni 3.x 70b sürümü tercih edilir", AI.modelSec("groq", GROQ_2026.concat(["llama-3.4-70b-versatile", "llama-3.1-70b-x"])) === "llama-3.4-70b-versatile");
ok("modelSec: haric listesi (az önce olmayan model) seçilmez", AI.modelSec("groq", ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"], ["llama-3.3-70b-versatile"]) === "llama-3.1-8b-instant");
ok("modelSec: /models gövdesi (metin) de okunur", AI.modelSec("groq", J({ object: "list", data: GROQ_2026.map(function (id) { return { id: id, object: "model" }; }) })) ===
  "meta-llama/llama-4-maverick-17b-128e-instruct");
var OR = ["openai/gpt-4o", "anthropic/claude-x", "meta-llama/llama-3.3-70b-instruct", "google/gemini-2.0-flash-exp:free",
  "deepseek/deepseek-chat-v3-0324:free", "mistralai/mistral-small-3.1-24b-instruct:free", "openai/whisper-1"];
ok("modelSec openrouter: yalnız :free; llama-3.3 free yoksa deepseek-chat free", AI.modelSec("openrouter", OR) === "deepseek/deepseek-chat-v3-0324:free", AI.modelSec("openrouter", OR));
ok("modelSec openrouter: llama-3.3-70b free varsa o", AI.modelSec("openrouter", OR.concat(["meta-llama/llama-3.3-70b-instruct:free"])) === "meta-llama/llama-3.3-70b-instruct:free");
ok("metinModelleri openrouter: ücretli modeller listelenmez (ücretsiz varken)", AI.metinModelleri("openrouter", OR).every(function (id) { return /:free$/.test(id); }));
var GEM = ["models/embedding-001", "models/text-embedding-004", "models/gemini-2.0-flash", "models/gemini-2.5-flash-image",
  "models/gemini-2.5-pro", "models/gemini-3-flash", "models/gemini-2.5-flash-lite", "models/imagen-4.0-generate-001", "models/gemini-2.5-flash-preview-tts"];
ok("modelSec gemini: models/ öneki atılır, en yeni flash", AI.modelSec("gemini", GEM) === "gemini-3-flash", AI.modelSec("gemini", GEM));
ok("modelSec gemini: 2.5-flash duruyorsa o (bugünkü varsayılan)", AI.modelSec("gemini", GEM.concat(["models/gemini-2.5-flash"])) === "gemini-2.5-flash");
var OLL = ["nomic-embed-text:latest", "llava:7b", "qwen2.5:7b", "qwen2.5:14b", "llama3.2:latest"];
ok("modelSec ollama: gömme atlanır, qwen2.5 içinde büyük olan", AI.modelSec("ollama", OLL) === "qwen2.5:14b", AI.modelSec("ollama", OLL));
ok("modelSec ollama: yalnız gömme modeli → boş", AI.modelSec("ollama", ["nomic-embed-text:latest", "mxbai-embed-large"]) === "");
ok("modelSec openai: gpt-4o-mini, yoksa gpt-4.1-mini; tts/whisper/dall-e/moderation atlanır",
  AI.modelSec("openai", ["tts-1", "whisper-1", "dall-e-3", "omni-moderation-latest", "gpt-4.1-mini", "gpt-4o-mini"]) === "gpt-4o-mini" &&
  AI.modelSec("openai", ["tts-1", "whisper-1", "gpt-4o-realtime-preview", "gpt-4.1-mini", "gpt-5"]) === "gpt-4.1-mini");
ok("modelSec custom: tercih yoksa instruct/chat büyük olan, o da yoksa ilk",
  AI.modelSec("custom", ["foo-7b-base", "bar-8b-instruct", "baz-32b-chat"]) === "baz-32b-chat" && AI.modelSec("custom", ["foo", "bar"]) === "foo" &&
  AI.modelSec("custom", []) === "" && AI.modelSec("bilinmeyen", ["x"]) === "x");

/* ---------------- hataSinifi ---------------- */
var TABLO = [
  [400, J({ error: { message: "The model `llama-3.3-70b-versatile` has been decommissioned and is no longer supported.", type: "invalid_request_error", code: "model_decommissioned" } }), "model_yok"],
  [404, J({ error: { message: "The model `x` does not exist or you do not have access to it.", code: "model_not_found" } }), "model_yok"],
  [404, J({ error: { message: "model \"llama3.2\" not found, try pulling it first", type: "api_error" } }), "model_yok"],
  [404, J([{ error: { code: 404, message: "models/gemini-1.0-pro is not found for API version v1beta, or is not supported for generateContent.", status: "NOT_FOUND" } }]), "model_yok"],
  [400, J({ error: { message: "foo/bar is not a valid model ID", code: 400 } }), "model_yok"],
  [404, "404 page not found", "diger"],
  [400, J({ error: { message: "response_format `json_object` is not supported with this model", type: "invalid_request_error" } }), "json_modu"],
  [400, J({ error: { message: "Failed to generate JSON", code: "json_validate_failed" } }), "json_modu"],
  [429, J({ error: { message: "Rate limit reached. Please try again in 20ms." } }), "kota"],
  [429, J([{ error: { code: 429, message: "Quota exceeded", status: "RESOURCE_EXHAUSTED" } }]), "kota"],
  [402, J({ error: { message: "Insufficient credits" } }), "kota"],
  [401, J({ error: { message: "Invalid API Key", code: "invalid_api_key" } }), "anahtar"],
  [403, "Forbidden", "anahtar"],
  [400, J([{ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }]), "anahtar"],
  [0, "connect ECONNREFUSED 127.0.0.1:11434", "baglanti"],
  [500, "Internal Server Error", "diger"],
  [400, J({ error: { message: "context_length_exceeded" } }), "diger"],
  [400, J({ error: { message: "tool calling is not supported with this model", type: "invalid_request_error" } }), "diger"],
  [400, J({ error: { message: "Unsupported value: 'temperature' does not support 0.2 with this model. Only the default (1) value is supported.", code: "unsupported_value" } }), "diger"],
  [400, J({ error: { message: "The model `old-model` is not supported anymore" } }), "model_yok"]
];
var yanlis = TABLO.filter(function (t) { return AI.hataSinifi(t[0], t[1]) !== t[2]; }).map(function (t) { return t[0] + " " + t[1].slice(0, 60) + " → " + AI.hataSinifi(t[0], t[1]); });
ok("hataSinifi: " + TABLO.length + " satırlık tablo", yanlis.length === 0, yanlis.join(" | "));

/* ---------------- cagir (sahte ağ) ---------------- */
var KEY = "gsk_GizliAnahtar1234567890";
function sahte(cevaplar, liste) {
  var d = { istekler: [], getler: [], kaydedilen: [] };
  d.httpJson = function (url, h, govde) {
    d.istekler.push({ url: url, h: h, govde: JSON.parse(JSON.stringify(govde)) });
    var c = cevaplar[d.istekler.length - 1] || cevaplar[cevaplar.length - 1];
    return Promise.resolve(typeof c === "function" ? c(govde) : c);
  };
  d.httpGet = function (url, h) { d.getler.push({ url: url, h: h }); return Promise.resolve(liste || { status: 200, body: J({ data: GROQ_2026.map(function (id) { return { id: id }; }) }) }); };
  d.kaydet = function (m, cfg, eski) { d.kaydedilen.push([m, cfg.saglayici, eski]); };
  return d;
}
var BASARI = { status: 200, body: J({ choices: [{ message: { content: "{\"lines\":[\"a\"]}" } }] }) };
var EMEKLI = { status: 400, body: J({ error: { message: "The model `llama-3.3-70b-versatile` has been decommissioned and is no longer supported.", code: "model_decommissioned" } }) };
var islemler = [];

islemler.push((function () {
  var cfg = AI.yapilandir({ provider: "groq", apiKey: KEY });
  var d = sahte([EMEKLI, BASARI]);
  var govde = { model: cfg.model, temperature: 0.2, response_format: { type: "json_object" }, messages: [{ role: "user", content: "x" }],
    tools: [{ type: "function", "function": { name: "f", parameters: {} } }], tool_choice: "auto" };
  return AI.cagir(cfg, govde, d).then(function (json) {
    ok("cagir model_yok: /models'tan seçer, hatırlar, yeni modelle BİR kez yeniden dener",
      json.choices[0].message.content === "{\"lines\":[\"a\"]}" && d.istekler.length === 2 && d.getler.length === 1 &&
      d.getler[0].url === "https://api.groq.com/openai/v1/models" && d.istekler[1].govde.model === "meta-llama/llama-4-maverick-17b-128e-instruct" &&
      J(d.kaydedilen) === J([["meta-llama/llama-4-maverick-17b-128e-instruct", "groq", "llama-3.3-70b-versatile"]]) && cfg.model === "meta-llama/llama-4-maverick-17b-128e-instruct",
      J(d.istekler.map(function (x) { return x.govde.model; })) + J(d.kaydedilen));
    ok("cagir: tools / tool_choice / response_format ve diğer alanlar olduğu gibi gider; çağıranın gövdesi değişmez",
      J(d.istekler[0].govde.tools) === J(govde.tools) && d.istekler[1].govde.tool_choice === "auto" && d.istekler[0].govde.temperature === 0.2 &&
      d.istekler[1].govde.response_format.type === "json_object" && govde.model === "llama-3.3-70b-versatile");
    ok("cagir: Authorization: Bearer anahtarla", d.istekler[0].h.Authorization === "Bearer " + KEY);
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ provider: "groq", apiKey: KEY });
  var d = sahte([EMEKLI, EMEKLI, BASARI]);
  return AI.cagir(cfg, { model: cfg.model, messages: [] }, d).then(function () { ok("cagir: yeni model de kalktıysa ikinci kez denenmez", false); }, function (e) {
    ok("cagir: yeni model de kalktıysa ikinci kez denenmez (2 istek, 1 liste), anlaşılır ileti", d.istekler.length === 2 && d.getler.length === 1 && e.sinif === "model_yok" &&
      /Groq bu modeli sunmuyor/.test(e.message) && /Modelleri getir/.test(e.message) && e.message.indexOf(KEY) === -1, e.message);
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ aiProvider: "groq", aiKey: KEY });
  var d = sahte([EMEKLI], { status: 200, body: J({ data: [{ id: "whisper-large-v3" }, { id: "playai-tts" }] }) });
  return AI.cagir(cfg, { messages: [] }, d).then(function () { ok("cagir: listede metin modeli yok", false); }, function (e) {
    ok("cagir: listede metin modeli yoksa yeniden denemez, model_yok iletisi; gövdede model yoksa cfg.model konur",
      d.istekler.length === 1 && d.istekler[0].govde.model === "llama-3.3-70b-versatile" && e.sinif === "model_yok" && d.kaydedilen.length === 0, e.message);
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ aiProvider: "ollama" });
  var d = sahte([{ status: 404, body: J({ error: { message: "model \"llama3.2\" not found, try pulling it first" } }) }, BASARI],
    { status: 200, body: J({ object: "list", data: [{ id: "qwen2.5:7b" }, { id: "nomic-embed-text:latest" }] }) });
  return AI.cagir(cfg, { model: cfg.model, messages: [] }, d).then(function () {
    ok("cagir ollama: kurulu modele geçer, Authorization başlığı yok", d.istekler[1].govde.model === "qwen2.5:7b" && !d.istekler[0].h.Authorization &&
      d.getler[0].url === "http://localhost:11434/v1/models" && d.kaydedilen[0][0] === "qwen2.5:7b");
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ aiProvider: "openrouter", aiKey: "sk-or-v1-abcdefabcdefabcdef" });
  var d = sahte([{ status: 400, body: J({ error: { message: "JSON mode is not supported: response_format json_object" } }) }, BASARI]);
  return AI.cagir(cfg, { model: cfg.model, response_format: { type: "json_object" }, messages: [] }, d).then(function () {
    ok("cagir json_modu: response_format'sız bir kez daha, liste istenmez", d.istekler.length === 2 && d.istekler[0].govde.response_format &&
      !("response_format" in d.istekler[1].govde) && d.getler.length === 0);
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ aiProvider: "openrouter", aiKey: "sk-or-v1-abcdefabcdefabcdef" });
  var JM = { status: 400, body: J({ error: { message: "response_format is not supported" } }) };
  var d = sahte([JM, JM, JM]);
  return AI.cagir(cfg, { model: cfg.model, response_format: { type: "json_object" }, messages: [] }, d).then(null, function (e) {
    ok("cagir json_modu: yalnız bir kez yeniden denenir", d.istekler.length === 2 && e.sinif === "json_modu", e.message);
  });
})());

function hataIletisi(ad, ayar, cevap, beklenen, ek) {
  var cfg = AI.yapilandir(ayar);
  var d = sahte([cevap]);
  return AI.cagir(cfg, { model: cfg.model, messages: [] }, d).then(function () { ok(ad, false, "hata bekleniyordu"); }, function (e) {
    var anahtar = String(ayar.aiKey || ayar.apiKey || "");
    var cevrildi = I18N.translate(e.message);
    ok(ad, beklenen.test(e.message) && e.aiHatasi === true && (!anahtar || e.message.indexOf(anahtar) === -1) &&
      (!anahtar || String(e.govde).indexOf(anahtar) === -1) && d.istekler.length === 1 && cevrildi !== e.message && !/[ıİşŞğĞ]/.test(cevrildi) && (!ek || ek(e)),
      e.message + " → " + cevrildi);
  });
}
islemler.push(hataIletisi("kota (Groq): ücretsiz kotası doldu + başka sağlayıcı seç; EN çevirisi var; anahtar iletide yok",
  { provider: "groq", apiKey: KEY }, { status: 429, body: J({ error: { message: "Rate limit reached for key " + KEY } }) },
  /^Groq ücretsiz kotası doldu; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç\.$/, function (e) { return e.status === 429; }));
islemler.push(hataIletisi("kota (OpenAI): ücretli sağlayıcıda 'ücretsiz' denmez",
  { provider: "openai", apiKey: "sk-proj-Abcdefghijklmnop" }, { status: 429, body: "{\"error\":{\"message\":\"You exceeded your current quota\"}}" }, /^OpenAI kotası doldu/));
islemler.push(hataIletisi("anahtar: 401 → anahtarı kontrol et (sağlayıcı adıyla)", { aiProvider: "gemini", aiKey: "AIzaSyGizli1234567890" },
  { status: 400, body: J([{ error: { message: "API key not valid. Please pass a valid API key. AIzaSyGizli1234567890" } }]) }, /^Google Gemini API anahtarını kabul etmedi/));
islemler.push(hataIletisi("baglanti (Ollama): çalışmıyor, başlat / kur + model indir", { aiProvider: "ollama" },
  { status: 0, body: "Error: connect ECONNREFUSED 127.0.0.1:11434" }, /^Ollama'ya bağlanılamadı: Ollama çalışmıyor/));
islemler.push(hataIletisi("baglanti (Groq): sunucuya bağlanılamadı + ayrıntı; anahtar sızmaz", { provider: "groq", apiKey: KEY },
  { status: 0, body: "getaddrinfo ENOTFOUND api.groq.com Bearer " + KEY }, /^Groq sunucusuna bağlanılamadı \(getaddrinfo ENOTFOUND api\.groq\.com Bearer \*\*\*\)/));
islemler.push(hataIletisi("diger: HTTP kodu ve sağlayıcının iletisi (anahtar ***)", { provider: "groq", apiKey: KEY },
  { status: 500, body: J({ error: { message: "upstream failed for " + KEY } }) }, /^Groq hata verdi \(HTTP 500\): upstream failed for \*\*\*/));

islemler.push((function () {
  var cfg = AI.yapilandir({ provider: "groq", apiKey: KEY });
  var d = { httpJson: function () { return Promise.reject(new Error("socket hang up")); } };
  return AI.cagir(cfg, { messages: [] }, d).then(null, function (e) {
    ok("cagir: httpJson reddederse baglanti hatası", e.sinif === "baglanti" && /socket hang up/.test(e.message));
  });
})());

islemler.push((function () {
  var cfg = AI.yapilandir({ aiProvider: "ollama" });
  var d = sahte([BASARI], { status: 200, body: J({ data: [{ id: "nomic-embed-text" }, { id: "llama3.2:latest" }] }) });
  return AI.modelleriGetir(cfg, d).then(function (ids) {
    ok("modelleriGetir: sohbete uygun kimlikler", J(ids) === J(["llama3.2:latest"]) && d.getler[0].url === "http://localhost:11434/v1/models");
    return AI.sina(cfg, d);
  }).then(function (r) {
    ok("sina: tek küçük çağrı, sağlayıcı + model döner", r.ad === "Ollama" && r.model === "llama3.2" && d.istekler.length === 1 &&
      !("max_tokens" in d.istekler[0].govde) && !("temperature" in d.istekler[0].govde));
  });
})());

/* ---------------- js/captions.js kablolaması + regresyon (önce / sonra) ---------------- */
var csrc = fs.readFileSync(path.join(KOK, "js", "captions.js"), "utf8").replace(/\r\n/g, "\n");
function kes(imza) { var i = csrc.indexOf(imza); if (i < 0) throw new Error("yok: " + imza); return csrc.slice(i, csrc.indexOf("\n  }\n", i) + 4); }
function ortam(ayar, cevaplar, liste) {
  var d = sahte(cevaplar, liste);
  var kayit = 0, gunluk = [];
  var K = { nodeOK: true, settings: function () { return ayar; }, saveSettings: function () { kayit++; return true; }, log: function (m) { gunluk.push(m); },
    httpJson: d.httpJson, httpGet: function (u, h, o) { d.getOpt = o; return d.httpGet(u, h); } };
  var f = new Function("K", "SufloAI", "document", "CustomEvent", [kes("function chatConfig()"), kes("function fetchIstek("), kes("function aiDeps()"), kes("function chatCall("),
    "return { chatConfig: chatConfig, chatCall: chatCall };"].join("\n"))(K, AI, { dispatchEvent: function () {} }, function () {});
  f.d = d; f.kayit = function () { return kayit; }; f.gunluk = gunluk;
  return f;
}
// Değişiklikten önceki chatCall (2024): sabit model, hata → apiError
function eskiChatCall(K, cfg, bodyObj) {
  return K.httpJson(cfg.url, { "Authorization": "Bearer " + cfg.key }, bodyObj).then(function (r) {
    if (r.status === 0) throw new Error("Bağlantı hatası: " + String(r.body).slice(0, 140));
    if (r.status < 200 || r.status >= 300) throw new Error("API " + r.status + ": " + String(r.body).slice(0, 160));
    return JSON.parse(r.body);
  });
}
islemler.push((function () {
  var ayar = { provider: "local", apiKey: KEY };
  var onceD = sahte([EMEKLI, BASARI]);
  var cfg0 = eskiChatConfig(ayar);
  return eskiChatCall({ httpJson: onceD.httpJson }, cfg0, { model: cfg0.model, messages: [] }).then(function () { return "geçti"; }, function (e) { return e.message; }).then(function (onceSonuc) {
    var C = ortam(ayar, [EMEKLI, BASARI]);
    var cfg = C.chatConfig();
    return C.chatCall(cfg, { model: cfg.model, messages: [] }).then(function (json) {
      ok("REGRESYON önce: eski chatCall emekli modelde atar (bütün AI özellikleri bozulurdu)", /^API 400: .*decommissioned/.test(onceSonuc), onceSonuc);
      ok("REGRESYON sonra: yeni chatCall yeni modele geçip yanıt döner", !!(json && json.choices) && C.d.istekler.length === 2);
      ok("captions: seçilen model ayarlara yazılır (aiModelOto.groq) ve kaydedilir; günlükte anahtar yok",
        ayar.aiModelOto && ayar.aiModelOto.groq === "meta-llama/llama-4-maverick-17b-128e-instruct" && C.kayit() === 1 && C.gunluk.join(" ").indexOf(KEY) === -1 &&
        C.d.getOpt && C.d.getOpt.timeout > 0, J(ayar.aiModelOto));
      var cfg2 = C.chatConfig();
      ok("captions: sonraki chatConfig hatırlanan modeli verir (ölü modeli bir daha denemez)", cfg2.model === "meta-llama/llama-4-maverick-17b-128e-instruct" &&
        cfg2.url === "https://api.groq.com/openai/v1/chat/completions" && cfg2.key === KEY);
    });
  });
})());
islemler.push((function () {
  var ayar = { aiProvider: "groq", aiKey: KEY, aiModel: "llama-3.3-70b-versatile" };
  var C = ortam(ayar, [EMEKLI, BASARI]);
  var cfg = C.chatConfig();
  return C.chatCall(cfg, { model: cfg.model, messages: [] }).then(function () {
    ok("captions: elle seçilen model kalktıysa seçim Otomatik'e döner", ayar.aiModel === "" && ayar.aiModelOto.groq === "meta-llama/llama-4-maverick-17b-128e-instruct");
  });
})());
ok("captions: chatConfig/chatCall SufloAI'ye devreder, eski sabit model kodu yok, fetch yedeği duruyor",
  /return SufloAI\.yapilandir\(K\.settings\(\)\)/.test(csrc) && /return SufloAI\.cagir\(cfg, bodyObj, aiDeps\(\)\)/.test(csrc) &&
  !/model: "llama-3\.3-70b-versatile", key: s\.apiKey/.test(csrc) && /httpJson: K\.nodeOK \? K\.httpJson : fetchIstek/.test(csrc) && /aiDeps: aiDeps/.test(csrc));
var bsrc = fs.readFileSync(path.join(KOK, "js", "bridge.js"), "utf8");
ok("bridge: httpJson/httpGet http:// (Ollama localhost) için http modülünü kullanır", /function httpJson[\s\S]{0,400}require\(u\.protocol === "http:" \? "http" : "https"\)/.test(bsrc) &&
  /function httpGet[\s\S]{0,1500}require\(u\.protocol === "http:" \? "http" : "https"\)/.test(bsrc));
ok("bridge: hataYardimi metin modeli hatasına transkripsiyon ipucu eklemez", /e\.aiHatasi\) return m;/.test(bsrc));
var spsrc = fs.readFileSync(path.join(KOK, "js", "shorts-paket.js"), "utf8");
ok("Shorts paketi: KCaptions.chatCall üzerinden (model yedeği), 429 beklemesi hata status/govde ile", /await KCaptions\.chatCall\(cfg, body\)/.test(spsrc) && /P\.retryDelay\(eA && eA\.status, eA && eA\.govde, deneme\)/.test(spsrc));

/* ---------------- Ayarlar › Yapay zekâ arayüzü ---------------- */
var html = fs.readFileSync(path.join(KOK, "index.html"), "utf8");
var grp = html.slice(html.indexOf('id="grp-ai"'), html.indexOf('id="grp-altyazi"'));
ok("arayüz: #grp-ai kontrolleri (sağlayıcı, anahtar password, endpoint, model, Modelleri getir, Bağlantıyı sına, durum)",
  ["set-ai-provider", "set-ai-key", "set-ai-endpoint", "set-ai-model", "set-ai-models", "set-ai-test", "set-ai-status", "set-ai-key-row", "set-ai-endpoint-row"].every(function (id) { return grp.indexOf('id="' + id + '"') !== -1; }) &&
  /id="set-ai-key" type="password"/.test(grp) && /<option value="">Otomatik \(önerilen\)<\/option>/.test(grp), grp.length);
ok("arayüz: yedi sağlayıcı seçeneği (auto ilk)", AI.SIRA.every(function (p) { return grp.indexOf('<option value="' + p + '">') !== -1; }) && grp.indexOf('value="auto"') < grp.indexOf('value="groq"'));
ok("arayüz: ipuçları — kullanan özellikler, yalnız metin gider, Gemini istem kullanımı, Ollama yerel + kurulum", /Viral anlar, çeviri, bölümler, B-roll fikirleri ve kanca başlığı/.test(grp) &&
  /ses ve video asla gönderilmez/.test(grp) && /data-ai-ipucu="gemini"[^>]*>[^<]*istemleri ürünlerini geliştirmek/.test(grp) &&
  /data-ai-ipucu="ollama"[^>]*>Hiçbir şey bilgisayarından çıkmaz[^<]*ollama pull/.test(grp));
ok("arayüz: transkripsiyon seçici #set-provider değişmedi (dört seçenek, grp-motor içinde)", /<select id="set-provider">\s*<option value="local">[^<]*<\/option>\s*<option value="groq">[^<]*<\/option>\s*<option value="openai">OpenAI<\/option>\s*<option value="custom">Özel endpoint<\/option>\s*<\/select>/.test(html) &&
  html.indexOf('id="set-provider"') < html.indexOf('id="grp-ai"'));
var sAI = html.indexOf('<script src="js/ai-saglayici.js"></script>'), sCap = html.indexOf('<script src="js/captions.js"></script>'), sApp = html.indexOf('<script src="js/app.js"></script>');
ok("betik sırası: ai-saglayici.js → captions.js → app.js", sAI > 0 && sAI < sCap && sCap < sApp);
var css = fs.readFileSync(path.join(KOK, "css", "style.css"), "utf8");
var aiCss = css.slice(css.indexOf("/* Ayarlar › Yapay zekâ (metin modeli)"));
ok("CSS (yapay zekâ): flex gap yok, dar panelde min-width:0 (CEF 74)", aiCss.length > 20 && /\.ai-saglayici select,\s*\.ai-saglayici input \{ min-width: 0; \}/.test(aiCss) && !/\bgap\s*:/.test(aiCss));
var app = fs.readFileSync(path.join(KOK, "js", "app.js"), "utf8");
ok("app.js: ayarlar anında kaydedilir; sağlayıcı değişince model Otomatik'e döner; mevcut anahtarlar korunur",
  /st\.aiProvider = saglayici\(\);\s*st\.aiModel = "";/.test(app) && /K\.settings\(\)\.aiKey = this\.value\.trim\(\)/.test(app) &&
  /K\.settings\(\)\.aiEndpoint = this\.value\.trim\(\)/.test(app) && /K\.settings\(\)\.aiModel = this\.value/.test(app) && /aiSaglayiciAyarlari\(s\);/.test(app) &&
  /st\.provider = el\("set-provider"\)\.value;/.test(app) && /st\.apiKey = el\("set-apikey"\)\.value\.trim\(\);/.test(app));
var vr = fs.readFileSync(path.join(KOK, "tools", "verify-release.ps1"), "utf8");
ok("verify-release ai-saglayici.js'i zorunlu tutar", /js\/ai-saglayici\\\.js\$/.test(vr));

/* ---------------- EN çevirileri ---------------- */
var cevrilmeyen = [];
function bak(s) { if (I18N.translate(s) === s && EN.keep.indexOf(s) === -1) cevrilmeyen.push(s); }
// index.html grubundaki metin düğümleri ve placeholder/title
grp.replace(/<!--[\s\S]*?-->/g, "").replace(/>([^<]+)</g, function (m, t) { t = t.replace(/\s+/g, " ").trim(); if (/[A-Za-zÀ-ɏ]{2}/.test(t)) bak(t); return m; })
  .replace(/\s(title|placeholder)="([^"]+)"/g, function (m, a, v) { if (/[ıİşŞğĞçÇöÖüÜ]/.test(v)) bak(v); return m; });
["Ayarlar › Yapay zekâ", "Önce Motor › Bulut yedeği'nde API anahtarı gir ya da yukarıdan bir sağlayıcı seç.", "Önce endpoint adresini yaz.", "Önce API anahtarını gir.",
  "Modeller getiriliyor…", "12 metin modeli bulundu (Groq)", "Sağlayıcı hiç metin modeli listelemedi (Ollama)", "Bağlantı sınanıyor…", "Bağlantı tamam: Groq · llama-3.3-70b-versatile",
  "Özel endpoint hata verdi (HTTP 0): yapılandırma yok", "Ollama'da kullanılabilir bir metin modeli yok (llama3.2); terminalde ollama pull llama3.2 ile bir model indir, sonra tekrar dene.",
  "OpenRouter bu modeli sunmuyor (x) ve yerine geçecek bir metin modeli bulunamadı; Ayarlar › Yapay zekâ › Modelleri getir ile bir model seç.",
  "Groq yanıtı okunamadı: boş yanıt", "Groq sunucusuna bağlanılamadı (yanıt yok); internet bağlantını ya da vekil sunucu ayarını kontrol et."].forEach(bak);
ok("EN: yeni arayüz metinleri ve hata iletilerinin hepsi çevrilir", cevrilmeyen.length === 0, cevrilmeyen.join(" | "));
ok("EN örnek: grup başlığı ve kota iletisi", I18N.translate("Yapay zekâ (metin modeli)") === "AI (text model)" &&
  I18N.translate("Groq ücretsiz kotası doldu; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç.") ===
  "Groq free quota is used up; try again in a few minutes or pick another provider in Settings › AI.",
  I18N.translate("Groq ücretsiz kotası doldu; birkaç dakika sonra dene ya da Ayarlar › Yapay zekâ'dan başka sağlayıcı seç."));

Promise.all(islemler).then(function () {
  console.log(gecen + "/" + toplam + " gecti");
  process.exit(gecen === toplam ? 0 : 1);
}, function (e) { console.log("FAIL beklenmeyen hata: " + (e && e.stack || e)); process.exit(1); });
