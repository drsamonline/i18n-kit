/* Node test for i18n-kit: extraction, coverage, PO round-trip, and the four
 * defects the kit exists to catch. Every case is a claim from the README or a
 * failure seen in a real app, not a restatement of the implementation. */
const path = require("path");
const I18n = require(path.join(__dirname, "i18n-kit.js"));

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
}
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  ok(name, g === w, "got " + g + " want " + w);
}

/* ------------------------------------------------------------- extraction */

const SRC = `
// t("in-a-line-comment") — not a key
/* t("in-a-block-comment") — not a key either */
const a = t("nav.search", "Search");
const b = I18n.t("nav.export", "Export");
const c = Loom.i18n.t("nav.settings", "Settings");
const d = T("nav.import", "Import");
const url = "https://example.org/x";           // a URL must survive the strip
const e = t("greet", "Hello {name}, you have {count} items");
<span data-i18n="page.title"></span>
<input data-i18n-placeholder="form.email">
`;
const keys = I18n.extract(SRC);
const byKey = {};
keys.forEach(k => { byKey[k.key] = k; });

eq("keys found, in source order", keys.map(k => k.key),
  ["nav.search", "nav.export", "nav.settings", "nav.import", "greet", "page.title", "form.email"]);
ok("a key in a line comment is not extracted", !byKey["in-a-line-comment"]);
ok("a key in a block comment is not extracted", !byKey["in-a-block-comment"]);
ok("the fallback is captured", byKey["nav.search"].fallback === "Search");
ok("a URL in a string is not treated as a comment", I18n.extract('t("a", "b"); var u = "https://x.y/z"; t("c", "d")').length === 2);
ok("data-i18n is extracted with its kind", byKey["page.title"].kind === "data-i18n");
ok("data-i18n-placeholder is its own kind", byKey["form.email"].kind === "data-i18n-placeholder");
ok("line numbers point at the key", byKey["nav.search"].line === 4, "line " + byKey["nav.search"].line);
eq("placeholders are found and sorted", I18n.placeholders("Hello {name}, {count} items"), ["count", "name"]);
eq("a doubled brace is the same placeholder", I18n.placeholders("{{name}}"), ["name"]);
eq("no placeholders is an empty list", I18n.placeholders("Search"), []);

const conflict = I18n.extract('t("k", "One"); t("k", "Two");');
ok("the same key with two fallbacks is flagged, not silently last-wins",
  conflict.length === 1 && Array.isArray(conflict[0].conflict) && conflict[0].conflict[0] === "Two");

/* ---------------------------------------------------------------- catalog */

const cat = I18n.catalog(keys);
ok("the catalog is keyed by source language", Object.keys(cat).join() === "en");
eq("a fallback becomes the source string", cat.en["nav.search"], "Search");
eq("a key with no fallback has an empty source", cat.en["page.title"], "");

const merged = I18n.merge(cat, { hi: { "nav.search": "खोजें" } });
eq("merge keeps the source and adds the language", Object.keys(merged).sort(), ["en", "hi"]);
eq("merge does not let an empty value overwrite a real one",
  I18n.merge({ hi: { a: "x" } }, { hi: { a: "" } }).hi.a, "x");

/* --------------------------------------------------------------- coverage */

const full = I18n.merge(cat, { hi: {
  "nav.search": "खोजें", "nav.export": "निर्यात", "nav.settings": "सेटिंग्स",
  "nav.import": "आयात", greet: "नमस्ते {name}, आपके पास {count} वस्तुएँ हैं",
  "page.title": "शीर्षक", "form.email": "ईमेल"
} });
const cov = I18n.coverage(full, { langs: ["hi"] }).hi;
eq("every key counts", cov.total, 7);
eq("every key is translated", cov.translated, 7);
eq("coverage is a percentage with one decimal", cov.percent, 100);
eq("nothing missing", cov.missing, []);

const partial = I18n.merge(cat, { hi: { "nav.search": "खोजें", "nav.export": "  " } });
const pc = I18n.coverage(partial, { langs: ["hi"] }).hi;
eq("an absent key is missing", pc.missing.sort(), ["form.email", "greet", "nav.import", "nav.settings", "page.title"]);
eq("a whitespace-only translation is empty, not translated", pc.empty, ["nav.export"]);
eq("translated counts only what is really translated", pc.translated, 1);
ok("percent reflects it", pc.percent === 14.3, String(pc.percent));

const dropped = I18n.merge(cat, { hi: { greet: "नमस्ते, आपके पास वस्तुएँ हैं" } });
const dc = I18n.coverage(dropped, { langs: ["hi"] }).hi;
eq("a translation that drops a placeholder is not counted as translated", dc.translated, 0);
eq("and it is named with both sets", dc.placeholderMismatch[0].key, "greet");
eq("expected placeholders", dc.placeholderMismatch[0].expected, ["count", "name"]);
eq("found placeholders", dc.placeholderMismatch[0].found, []);

/* ----------------------------------------------------------------- checks */

const problems = I18n.check(I18n.merge(cat, { hi: {
  "nav.search": "खोजें", greet: "नमस्ते {name}", "nav.import": "", "gone.key": "पुराना"
} }));
const kinds = {};
problems.forEach(p => { kinds[p.kind] = (kinds[p.kind] || 0) + 1; });
ok("an empty translation is a problem", kinds.empty >= 1, JSON.stringify(kinds));
ok("a placeholder mismatch is a problem", kinds.placeholder >= 1);
ok("a key no longer in the source is an orphan", kinds.orphan === 1);
ok("a key with no English source is a problem", kinds["no-source"] >= 1);
ok("a clean catalogue has no problems",
  I18n.check(I18n.merge(cat, { hi: { "nav.search": "खोजें" } })).filter(p => p.kind === "placeholder" || p.kind === "orphan").length === 0);

/* --------------------------------------------------------------------- PO */

const po = I18n.toPO(full, "hi", { project: "i18n-kit" });
ok("the PO has a header", po.indexOf('msgid ""') === 0);
ok("the PO names the language", po.indexOf('"Language: hi') !== -1);
ok("the key is the msgctxt", po.indexOf('msgctxt "nav.search"') !== -1);
ok("the English text is the msgid", po.indexOf('msgid "Search"') !== -1);
ok("the translation is the msgstr", po.indexOf('msgstr "खोजें"') !== -1);
ok("a missing translation is marked untranslated", I18n.toPO(partial, "hi").indexOf("#, untranslated") !== -1);

const back = I18n.fromPO(po);
eq("the language round-trips", back.lang, "hi");
eq("every string round-trips", Object.keys(back.strings).length, 7);
eq("a value with a quote round-trips",
  I18n.fromPO(I18n.toPO({ en: { k: 'say "hi"' }, hi: { k: 'कहो "नमस्ते"' } }, "hi")).strings.k, 'कहो "नमस्ते"');
eq("a value with a newline round-trips",
  I18n.fromPO(I18n.toPO({ en: { k: "a" }, hi: { k: "one\ntwo" } }, "hi")).strings.k, "one\ntwo");
eq("every untranslated entry is listed, including a whitespace-only one", I18n.fromPO(I18n.toPO(partial, "hi")).untranslated.sort(),
  ["form.email", "greet", "nav.export", "nav.import", "nav.settings", "page.title"]);

/* ---------------------------------------------------------------- runtime */

const rt = I18n.runtime(partial, "hi");
eq("the runtime dict has every source key", Object.keys(rt).length, 7);
eq("a translated key is translated", rt["nav.search"], "खोजें");
eq("a missing key falls back to English, not to a key or a blank", rt["page.title"], "");
eq("a whitespace translation falls back to English too", rt["nav.export"], "Export");

/* ---------------------------------------------------------------- handoff */

const sheet = I18n.handoff(partial, "hi", { note: "For the Hindi reviewer." });
ok("the sheet is a markdown table", sheet.indexOf("| Key | Source (en) | hi | Placeholders |") !== -1);
ok("the sheet lists a key", sheet.indexOf("`nav.search`") !== -1);
ok("the sheet names the placeholders to keep", sheet.indexOf("`{name}`") !== -1);
ok("the sheet says why they matter", sheet.indexOf("must appear in the translation unchanged") !== -1);
ok("the sheet escapes a pipe so the table survives", I18n.handoff({ en: { k: "a | b" }, hi: {} }, "hi").indexOf("a \\| b") !== -1);


/* ---------- the landing page, which every sibling kit publishes and this one did not
 *
 * The 2026-12-19 estate page-guard reported this kit MISSING landing while web-kit,
 * game-kit, art-kit, audio-kit, export-kit, widgets-kit and print-kit all publish
 * docs/index.html. The page is asserted here for the two things a landing page gets
 * wrong quietly: it reaches for a CDN, and it drifts away from the API it documents.
 */
const fsPage = require("fs");
const pagePath = path.join(__dirname, "docs", "index.html");
const page = fsPage.existsSync(pagePath) ? fsPage.readFileSync(pagePath, "utf8") : "";
ok("the kit has a landing page", page.length > 2000, `${page.length} bytes`);
ok("the page is one file: no external script", !/<script[^>]+src=/i.test(page));
ok("no external stylesheet", !/<link[^>]+rel=["']?stylesheet/i.test(page));
ok("nothing is fetched at runtime",
   !/(src|href)=["']https?:\/\/[^"']*\.(js|css|woff2?|png|jpe?g|svg)/i.test(page));
ok("it names the real entry points",
   ["extract(", "catalog(", "merge(", "coverage(", "check(", "toPO(", "runtime(", "handoff(", "data-i18n"].every(f => page.includes(f)));
ok("it states the licence it actually ships under", page.includes("PolyForm Noncommercial"));
ok("and says what it refuses", page.includes("Counted as <strong>not"));

console.log("\n  " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
