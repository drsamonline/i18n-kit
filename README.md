# i18n-kit

<!-- visual:start -->
<p align="center">
  <img src="assets/readme/card.svg" alt="i18n-kit: Offline-first, open source - no account, no telemetry." width="100%">
</p>
<!-- visual:end -->

[![test](https://github.com/drsamonline/i18n-kit/actions/workflows/test.yml/badge.svg)](https://github.com/drsamonline/i18n-kit/actions/workflows/test.yml)
<a href="LICENSE"><img alt="licence: PolyForm NC 1.0.0" src="docs/assets/badge-licence.svg"></a>
<img alt="tests: 82 passing" src="docs/assets/badge-tests.svg">
<img alt="deps: 0 runtime" src="docs/assets/badge-deps.svg">

<!-- The CI badge above is GitHub's own live status and stays a remote image, because it is data.
     The three here are claims about this repository, so they are drawn locally by badge-kit:
     an offline-first kit whose README asks an image service to describe it has broken its own
     promise on the first screen. -->

**The gettext pipeline a browser app actually needs.** Zero dependencies, one file, works
offline in Node and in a page.

The fleet already had translation *storage*: web-kit's `Loom.i18n` holds
`{en:{…}, hi:{…}}` and answers `t(key, fallback)`. What it did not have is the part between
writing the app and handing the strings to a translator — finding the keys, keeping the
catalogues in one shape, proving a language is really covered, and catching the defect that
breaks a screen at run time: **a translation that drops a `{placeholder}`**.

## Use it

```js
const I18n = require("./i18n-kit.js");

const keys = I18n.extract(source);              // t("key", "Fallback"), data-i18n="key"
const cat  = I18n.catalog(keys);                // { en: { "nav.search": "Search" } }
const hi   = I18n.merge(cat, { hi: { "nav.search": "खोजें" } });

I18n.coverage(hi, { langs: ["hi"] });           // { hi: { total, translated, percent, missing… } }
I18n.check(hi);                                 // [] when shippable, a list of defects otherwise
I18n.toPO(hi, "hi");                            // translator handoff
I18n.fromPO(poText);                            // …and back
I18n.runtime(hi, "hi");                         // the flat dict Loom.i18n reads
I18n.handoff(hi, "hi");                         // a markdown sheet for a reviewer
```

```sh
node cli.js extract  src/ --out catalog.json
node cli.js coverage catalog.json --langs hi,gu
node cli.js check    catalog.json          # exit 1 on any defect, so CI can gate on it
node cli.js po       catalog.json --lang hi -o hi.po
node cli.js from-po  hi.po -o hi.json
node cli.js handoff  catalog.json --lang hi -o hi.md
node cli.js runtime  catalog.json --lang hi -o hi.js
```

## What it extracts, and nothing else

| Form | Example | Fallback taken |
|---|---|---|
| a call | `t("nav.search", "Search")` · `I18n.t(…)` · `Loom.i18n.t(…)` · `T(…)` | the second argument |
| an attribute | `<span data-i18n="nav.search">Search</span>` | the element's text, when it has one |
| an attribute on an input | `<input data-i18n-placeholder="form.email">` | none — reported as no-source |

A key inside a comment is **not** a key, and a `://` in a string is not a comment. Both are
tested, because a scanner that reports a commented-out string sends a translator to translate a
sentence no user will ever see, and a naive comment strip breaks every URL in the file.

## The four defects it refuses to hide

| Defect | Why it matters |
|---|---|
| A translation that drops `{name}` | The screen shows `Hello , you have items` — or the app throws. Counted as **not translated**, not as done |
| A whitespace-only translation | Ships as a blank label. Counted as **empty**, never as translated |
| A key with no English source | A translator has nothing to translate *from*. Reported, and it still round-trips through PO so somebody can fix it |
| A key that is no longer in the source | An **orphan**: translated text nobody will see, and a catalogue that grows forever |

`check` exits 1 on any of them, which is what makes it usable as a gate rather than a report.

## Verified

```
node test-node.js     54 passed, 0 failed     # the library
node test-cli.js      28 passed, 0 failed     # the CLI, driven as a binary in a temp dir
```

Both run on every push. The PDF-free claim here is the one that matters: **every rule above is
an assertion**, including the two defects this kit's own first version had — a PO round-trip
that silently dropped no-source keys, and a `-o` that wrote nothing because `-o` is one dash.

## Consumers

- **web-kit** — `I18n.runtime(cat, lang)` emits exactly the `{key: text}` dict `Loom.i18n` reads.
- **abhilekh** — six standard packs, every block translated into Hindi, Marathi and Gujarati;
  `coverage` is how that claim is checked rather than asserted.
- Any app that already calls `t(key, fallback)`: extraction needs no change to the app.

## Honest limits

- One placeholder syntax: `{name}` (`{{name}}` is accepted and normalised). Three conventions
  in one kit is how a translator gets a string with the wrong braces.
- Extraction is a scanner, not a parser. A key built at run time — `t("nav." + which)` — is
  invisible to it, and no static tool can see it. Say the keys out loud in the source.
- PO support covers `msgctxt`, `msgid`, `msgstr` and the `untranslated` flag. Plurals
  (`msgid_plural`), contexts beyond the key and fuzzy matching are not implemented; they are
  refused rather than half-read.
- `identical` translations (source text copied into a language) are reported separately from
  missing ones. Sometimes a borrowed word is correct; sometimes it is an untranslated row.

## Licence

PolyForm Noncommercial 1.0.0. (c) 2026 Dr Sohil Momin.
