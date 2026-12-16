/* Node test for the CLI: the pipeline a person actually runs.
 *
 * The library tests cannot catch an argument that is parsed but never used — the
 * first version of `po -o hi.po` wrote nothing, because `-o` is one dash and the
 * parser only read `--o`. So this drives the real binary in a temp directory and
 * reads the files it says it wrote. */
const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const CLI = path.join(__dirname, "cli.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-cli-"));
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
}
function run(args) {
  const r = spawnSync(process.execPath, [CLI].concat(args), { cwd: dir, encoding: "utf8" });
  return { code: r.status, out: r.stdout || "", err: r.stderr || "" };
}

fs.mkdirSync(path.join(dir, "src"));
fs.writeFileSync(path.join(dir, "src", "app.js"),
  'const a = t("nav.search", "Search");\n' +
  'const b = t("greet", "Hello {name}");\n' +
  '// t("commented.out", "not a key")\n');
fs.writeFileSync(path.join(dir, "src", "page.html"),
  '<span data-i18n="nav.search">Search</span>\n' +
  '<input data-i18n-placeholder="form.email">\n');

let r = run(["extract", "src/", "--out", "cat.json"]);
ok("extract exits 0", r.code === 0, r.err);
ok("extract reports what it read", /2 file\(s\), 3 key\(s\)/.test(r.err), r.err);
const cat = JSON.parse(fs.readFileSync(path.join(dir, "cat.json"), "utf8"));
ok("the catalogue has the source language", !!cat.en);
ok("a call fallback is the source string", cat.en["nav.search"] === "Search");
ok("a key in a comment is not in the catalogue", cat.en["commented.out"] === undefined);
ok("an empty HTML placeholder is kept, with no source", cat.en["form.email"] === "");

r = run(["extract", "src/", "--out", "messages.pot"]);
ok("a .pot is written", fs.existsSync(path.join(dir, "messages.pot")));
ok("the .pot has no translations", /msgstr ""/.test(fs.readFileSync(path.join(dir, "messages.pot"), "utf8")));

r = run(["coverage", "cat.json"]);
ok("a single-language catalogue says there is nothing to measure", /no languages besides en/.test(r.out), r.out);

fs.writeFileSync(path.join(dir, "cat2.json"), JSON.stringify({
  en: { a: "Hello {name}", b: "Search", c: "" },
  hi: { a: "नमस्ते", b: "", c: "x" }
}));
r = run(["coverage", "cat2.json"]);
ok("coverage prints a table", /\| Language \| Translated \|/.test(r.out), r.out);
/* c's source is empty and its translation is not: that is one translated row,
 * so the figure is 1 of 3 — and the placeholder and empty columns still count
 * the two keys that are not shippable. */
ok("coverage counts a dropped placeholder and an empty row",
  /\| hi \| 1 \| 3 \| 33\.3% \| 0 \| 1 \| 1 \|/.test(r.out), r.out);

r = run(["check", "cat2.json"]);
ok("check fails on a defective catalogue", r.code === 1, String(r.code));
ok("check names the placeholder defect", /placeholder\s+hi\s+a/.test(r.err), r.err);
ok("check names the empty translation", /empty\s+hi\s+b/.test(r.err), r.err);

r = run(["check", "cat.json"]);
ok("check passes a catalogue with nothing wrong but a no-source key… ", r.code === 1, "form.email has no source");
ok("…and names that key", /no-source\s+en\s+form\.email/.test(r.err), r.err);

r = run(["po", "cat2.json", "--lang", "hi", "-o", "hi.po"]);
ok("po -o actually writes the file", fs.existsSync(path.join(dir, "hi.po")), r.err);
ok("the PO carries the language", /Language: hi/.test(fs.readFileSync(path.join(dir, "hi.po"), "utf8")));
ok("the PO keeps the placeholder in its msgid", /msgid "Hello \{name\}"/.test(fs.readFileSync(path.join(dir, "hi.po"), "utf8")));

r = run(["from-po", "hi.po", "-o", "hi.json"]);
ok("from-po -o writes the file", fs.existsSync(path.join(dir, "hi.json")), r.err);
const back = JSON.parse(fs.readFileSync(path.join(dir, "hi.json"), "utf8"));
ok("the round-trip keeps the translation", back.a === "नमस्ते", JSON.stringify(back));
ok("from-po reports the language it found", /language hi/.test(r.err), r.err);

r = run(["handoff", "cat2.json", "--lang", "hi", "-o", "hi.md"]);
ok("handoff -o writes the sheet", fs.existsSync(path.join(dir, "hi.md")), r.err);
ok("the sheet is a table", /\| Key \| Source \(en\) \| hi \|/.test(fs.readFileSync(path.join(dir, "hi.md"), "utf8")));

r = run(["runtime", "cat2.json", "--lang", "hi", "-o", "hi.js"]);
ok("runtime -o writes a JS dict", fs.existsSync(path.join(dir, "hi.js")), r.err);
ok("the runtime dict is the shape Loom.i18n reads", /window\.I18N\["hi"\]/.test(fs.readFileSync(path.join(dir, "hi.js"), "utf8")));
const runtimeSrc = fs.readFileSync(path.join(dir, "hi.js"), "utf8");
const sandbox = { window: {} };
new Function("window", runtimeSrc)(sandbox.window);
ok("the runtime falls back to English for a missing key", sandbox.window.I18N.hi.b === "Search", JSON.stringify(sandbox.window.I18N.hi));

r = run(["nonsense"]);
ok("an unknown command exits 2", r.code === 2, String(r.code));

fs.rmSync(dir, { recursive: true, force: true });
console.log("\n  " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
