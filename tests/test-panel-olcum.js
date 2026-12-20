"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const src = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
const app = src("js/app.js");
const scope = { window: { crypto: require("crypto").webcrypto }, SufloPricing: require("../js/pricing.js") };
vm.runInNewContext(app.slice(app.indexOf("function arayuzDili()"), app.indexOf("function odemeSayfasiniAc(")), scope);
const checkout = consent => new URL(scope.proCheckoutUrl("settings", consent));
const id = "checkout[custom][event_id]";
for (const value of [false, undefined, null, 1, "true"]) assert(!checkout(value).searchParams.has(id));
const u = checkout(true);
assert(/^panel_[0-9a-f]{32}$/.test(u.searchParams.get(id)));
assert.notStrictEqual(u.searchParams.get(id), checkout(true).searchParams.get(id));
u.searchParams.delete(id);
assert.strictEqual(u.href, checkout(false).href);
scope.window.crypto = undefined;
assert(!checkout(true).searchParams.has(id));
for (const [file, key] of [["index.html","settings"],["js/pro.js","offer"]]) {
  const element = src(file).match(new RegExp('<input[^>]*id="pro-measure-' + key + '"[^>]*>'))[0];
  assert(!/checked/.test(element) && element.includes('type="checkbox"'));
}
assert(app.includes('opt.checked = false'));
console.log("Panel checkout consent tests passed");
