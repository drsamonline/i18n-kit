#!/usr/bin/env node
/* cli.js — the pipeline, over a directory of source files.
 *
 *   node cli.js extract  src/ --out messages.pot
 *   node cli.js coverage catalog.json --langs hi,gu
 *   node cli.js check    catalog.json          # exit 1 on any defect
 *   node cli.js po       catalog.json --lang hi -o hi.po
 *   node cli.js from-po  hi.po -o hi.json
 *   node cli.js handoff  catalog.json --lang hi -o hi.md
 *   node cli.js runtime  catalog.json --lang hi -o hi.js
 *
 * A catalogue is `{ "en": { "key": "Text" }, "hi": { … } }` — the shape web-kit's
 * Loom.i18n already reads. Exit codes: 0 ok, 1 the catalogue has defects,
 * 2 bad usage or unreadable input.
 */
const fs = require("fs");
const path = require("path");
const I18n = require("./i18n-kit.js");

const SKIP = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", "vendor"]);
const EXTS = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".html", ".htm", ".svelte", ".vue"]);

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  if (i === -1) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}
function flag(name) { return process.argv.includes("--" + name); }
/* `-o file` is one dash, which arg() does not read; every kit that forgot this
 * has written its output to nowhere once. */
function outFile() {
  const i = process.argv.indexOf("-o");
  if (i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("-")) return process.argv[i + 1];
  return arg("out", null) || arg("o", null);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".well-known") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP.has(entry.name)) continue;
      walk(full, out);
    } else if (EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function readCatalog(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error("i18n-kit: cannot read catalogue " + file + ": " + e.message);
    process.exit(2);
  }
}

function langsList(cat, source) {
  const listed = arg("langs", null);
  if (listed) return String(listed).split(",").map(s => s.trim()).filter(Boolean);
  return Object.keys(cat).filter(l => l !== source);
}

function main() {
  const cmd = process.argv[2];
  const target = process.argv[3];
  const source = String(arg("source", "en"));

  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(fs.readFileSync(__filename, "utf8").split("*/")[0].split("\n").slice(1).join("\n").replace(/^ \* ?/gm, ""));
    return 0;
  }

  if (cmd === "extract") {
    if (!target) { console.error("i18n-kit: give a directory to scan"); return 2; }
    const files = fs.statSync(target).isDirectory() ? walk(target) : [target];
    let all = [];
    for (const file of files) {
      const found = I18n.extract(fs.readFileSync(file, "utf8"));
      found.forEach(f => { f.file = path.relative(process.cwd(), file); });
      all = all.concat(found);
    }
    const cat = I18n.catalog(all, { source });
    const out = outFile();
    if (flag("json") || (out && String(out).endsWith(".json"))) {
      const body = JSON.stringify(cat, null, 2) + "\n";
      if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    } else {
      /* A .pot is a PO with empty msgstr — what xgettext would emit, and what a
       * translator's tool expects. */
      const body = I18n.toPO(cat, source, { project: path.basename(path.resolve(target)) })
        .split("\n").map(l => l.startsWith("msgstr ") && l !== 'msgstr ""' ? 'msgstr ""' : l).join("\n");
      if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    }
    /* Unique keys, not mentions: the same key met in a .js call and a data-i18n
     * attribute is one key, and a count that says 4 when there are 3 makes the
     * next person hunt for a duplicate that is not there. */
    console.error(files.length + " file(s), " + Object.keys(cat[source]).length + " key(s)");
    const conflicts = all.filter(k => k.conflict);
    if (conflicts.length) {
      conflicts.forEach(k => console.error("conflict: " + k.key + " has fallbacks " +
        JSON.stringify([k.fallback].concat(k.conflict))));
      return 1;
    }
    return 0;
  }

  if (cmd === "coverage") {
    if (!target) { console.error("i18n-kit: give a catalogue JSON file"); return 2; }
    const cat = readCatalog(target);
    const report = I18n.coverage(cat, { source, langs: langsList(cat, source) });
    const langs = Object.keys(report);
    if (!langs.length) { console.log("no languages besides " + source); return 0; }
    console.log("| Language | Translated | Total | Coverage | Missing | Empty | Placeholder |");
    console.log("|---|---:|---:|---:|---:|---:|---:|");
    for (const lang of langs) {
      const r = report[lang];
      console.log("| " + lang + " | " + r.translated + " | " + r.total + " | " + r.percent + "% | " +
        r.missing.length + " | " + r.empty.length + " | " + r.placeholderMismatch.length + " |");
    }
    if (flag("json")) console.log("\n" + JSON.stringify(report, null, 2));
    return 0;
  }

  if (cmd === "check") {
    if (!target) { console.error("i18n-kit: give a catalogue JSON file"); return 2; }
    const problems = I18n.check(readCatalog(target), { source });
    if (!problems.length) { console.log("i18n-kit: no defects"); return 0; }
    for (const p of problems) console.error(p.kind + "  " + p.lang + "  " + p.key + "  — " + p.detail);
    console.error("\n" + problems.length + " defect(s). A dropped {placeholder} is a broken screen, not a typo.");
    return 1;
  }

  if (cmd === "po") {
    const lang = arg("lang", null);
    if (!target || !lang) { console.error("i18n-kit: give a catalogue and --lang hi"); return 2; }
    const body = I18n.toPO(readCatalog(target), String(lang), { source, project: path.basename(target, ".json") });
    const out = outFile();
    if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    return 0;
  }

  if (cmd === "from-po") {
    if (!target) { console.error("i18n-kit: give a .po file"); return 2; }
    const parsed = I18n.fromPO(fs.readFileSync(target, "utf8"));
    const body = JSON.stringify(parsed.strings, null, 2) + "\n";
    const out = outFile();
    if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    console.error(parsed.lang ? "language " + parsed.lang : "no Language header in the PO");
    if (parsed.untranslated.length) console.error(parsed.untranslated.length + " untranslated");
    return 0;
  }

  if (cmd === "handoff") {
    const lang = arg("lang", null);
    if (!target || !lang) { console.error("i18n-kit: give a catalogue and --lang hi"); return 2; }
    const body = I18n.handoff(readCatalog(target), String(lang), { source, note: arg("note", "") || undefined });
    const out = outFile();
    if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    return 0;
  }

  if (cmd === "runtime") {
    const lang = arg("lang", null);
    if (!target || !lang) { console.error("i18n-kit: give a catalogue and --lang hi"); return 2; }
    const dict = I18n.runtime(readCatalog(target), String(lang), { source });
    const body = "/* generated by i18n-kit — the dict Loom.i18n reads */\n" +
      "window.I18N = window.I18N || {};\nwindow.I18N[" + JSON.stringify(String(lang)) + "] = " +
      JSON.stringify(dict, null, 2) + ";\n";
    const out = outFile();
    if (out) fs.writeFileSync(String(out), body); else process.stdout.write(body);
    return 0;
  }

  console.error("i18n-kit: unknown command '" + cmd + "' (try --help)");
  return 2;
}

try {
  process.exit(main());
} catch (e) {
  console.error("i18n-kit: " + (e && e.message ? e.message : String(e)));
  process.exit(2);
}
