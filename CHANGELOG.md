# Changelog

## Unreleased — 2026-12-19

**The kit has the landing page every sibling already published, and the suite holds it.**

- `docs/index.html` — one file, drawn from this README, fetching nothing: no external
  script, no external stylesheet, no remote image. The estate page-guard reported this
  repository MISSING landing while web-kit, game-kit, art-kit, audio-kit, export-kit,
  widgets-kit and print-kit all publish one.
- `test-node.js` — 7 assertions on the page, so a deletion or a CDN reference turns the
  kit's own suite red rather than being found by the next estate sweep.

## 1.0.0 — 2026-12-16

**The gettext pipeline the fleet was missing, in one zero-dependency file.**

- `extract` — `t("key", "Fallback")`, `I18n.t`, `Loom.i18n.t`, `T`, `data-i18n` and
  `data-i18n-*` attributes. A key inside a comment is not a key; a `://` in a string is not a
  comment. An inline `<span data-i18n="k">Text</span>` gives its own fallback.
- `catalog` / `merge` — the `{lang: {key: text}}` shape web-kit's `Loom.i18n` already reads.
  A key met twice keeps the mention that carries English text.
- `coverage` — per language: translated, missing, empty, identical, and placeholder mismatches,
  with a percentage. `check` turns the same facts into a list of defects and an exit code.
- `toPO` / `fromPO` — gettext, with the key as `msgctxt` and the English as `msgid`, so an
  edited English string shows up as a changed msgid rather than silently orphaning a translation.
- `runtime` — the flat dict for the browser. `handoff` — a markdown sheet for a reviewer.
- `cli.js` — seven commands; `check` exits 1, so CI can gate on it.

### Fixed during the build, before 1.0.0

| Defect | Found by |
|---|---|
| A PO round-trip silently dropped every key with no English source — the very keys somebody needed to fix | asserting the untranslated list, not the translated one |
| `catalog()` let an empty mention overwrite a real fallback, so `t("k","Search")` plus an empty `<span data-i18n="k">` produced a catalogue with nothing to translate | running the CLI over two files instead of one |
| `po -o hi.po` wrote nothing: `-o` is one dash and the parser read `--o` | driving the CLI as a binary in a temp directory |
| `extract` reported 4 keys when there were 3, because it counted mentions | reading the CLI's own output |
