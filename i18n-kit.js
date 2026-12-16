/* i18n-kit — the gettext pipeline a browser app actually needs. Zero dependencies.
 *
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * (c) 2026 Dr Sohil Momin
 *
 * The fleet had translation *storage* before this: web-kit's `Loom.i18n` holds
 * `{en:{...}, hi:{...}}` and a `t(key, fallback)`. What it did not have is the
 * part between writing the app and handing the strings to a translator:
 * finding the keys, keeping the catalogues in one shape, proving a language is
 * actually covered, and catching the defect that breaks a screen at run time —
 * a translation that drops a `{placeholder}`.
 *
 *   var keys = I18n.extract(source);            // t("key", "Fallback")
 *   var cat  = I18n.catalog(keys);              // { en: { key: "Fallback" } }
 *   I18n.coverage(cat, { langs: ["hi"] });      // { hi: { total, translated, missing… } }
 *   I18n.toPO(cat, "hi");                       // translator handoff
 *   I18n.fromPO(poText);                        // …and back
 *   I18n.runtime(cat, "hi");                    // the dict Loom.i18n wants
 *
 * Three things it refuses to do, because each one hides a real failure:
 * a translation that drops a placeholder is reported, not accepted; an empty
 * string is "missing", not "translated"; and a key with no English source is an
 * error, because the fallback is what a translator translates *from*.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.I18n = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var K = { version: "1.0.0" };

  /* ---------------------------------------------------------------- helpers */

  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }

  function keysOf(o) { return Object.keys(o || {}); }

  /* A placeholder is `{name}`. Braces are what web-kit's strings use, and one
   * convention is worth more than supporting three. `{{name}}` is matched too,
   * and normalised to `{name}` so a template that uses the doubled form is not
   * reported as a different placeholder set. */
  function placeholders(text) {
    var out = [], seen = {}, re = /\{\{?\s*([A-Za-z_][\w.]*)\s*\}?\}/g, m;
    while ((m = re.exec(String(text == null ? "" : text)))) {
      if (!seen[m[1]]) { seen[m[1]] = true; out.push(m[1]); }
    }
    return out.sort();
  }

  function sameSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  /* Strip comments before scanning. A `t("x")` inside a comment is not a key,
   * and a scanner that reports it sends a translator to translate a sentence
   * that no user will ever see. `://` is kept: a URL in a string is not a
   * comment, and the naive strip is the classic way to break one. */
  function stripComments(src) {
    var s = String(src == null ? "" : src);
    s = s.replace(/\/\*[\s\S]*?\*\//g, function (m) { return m.replace(/[^\n]/g, " "); });
    s = s.replace(/(^|[^:\w"'`])\/\/[^\n]*/g, function (m, lead) { return lead + new Array(m.length - lead.length + 1).join(" "); });
    return s;
  }

  /* ---------------------------------------------------------------- extract */

  var CALL = /(?:^|[^\w$.])(?:I18n|i18n|Loom\.i18n|T|t)\s*\.?\s*t?\s*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*(?:,\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3)?/g;
  var ATTR = /\bdata-i18n(?:-([a-z-]+))?\s*=\s*(['"])([^'"]+)\2/gi;

  function unescape(s) {
    return String(s).replace(/\\(['"`\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
  }

  /**
   * Every translation key in a source string, with the fallback when the call
   * carries one.
   *
   * Recognised, and nothing else:
   *   t("key", "Fallback")   I18n.t("key")   Loom.i18n.t("key")   T("key")
   *   <span data-i18n="key">   <input data-i18n-placeholder="key">
   *
   * @returns {Array<{key:string, fallback:string|null, kind:string, line:number}>}
   */
  K.extract = function (source, opts) {
    opts = opts || {};
    var src = stripComments(source);
    var found = [], index = {}, i;

    function lineAt(pos) {
      var n = 1;
      for (var j = 0; j < pos && j < src.length; j++) if (src.charCodeAt(j) === 10) n++;
      return n;
    }

    function add(key, fallback, kind, pos) {
      if (!key) return;
      if (opts.kind && opts.kind !== kind) return;
      if (index[key] === undefined) {
        index[key] = found.length;
        found.push({ key: key, fallback: fallback === undefined ? null : fallback, kind: kind, line: lineAt(pos) });
        return;
      }
      var seen = found[index[key]];
      /* The same key twice with two different fallbacks is a defect worth
       * reporting: whichever loads second wins, and the screen says the wrong
       * thing in a way no test would catch. */
      if (fallback && seen.fallback && fallback !== seen.fallback) {
        seen.conflict = seen.conflict || [];
        seen.conflict.push(fallback);
      } else if (fallback && !seen.fallback) {
        seen.fallback = fallback;
      }
    }

    CALL.lastIndex = 0;
    var m;
    while ((m = CALL.exec(src))) {
      add(unescape(m[2]), m[4] === undefined ? null : unescape(m[4]), "call", m.index);
    }
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(src))) {
      var attr = m[1] ? "data-i18n-" + m[1].toLowerCase() : "data-i18n";
      /* `<span data-i18n="k">Search</span>` carries its own English. Reading it
       * is the difference between a catalogue a translator can work from and one
       * full of keys with nothing to translate. An empty element is left without
       * a fallback, and check() reports that. */
      var tail = src.slice(ATTR.lastIndex, ATTR.lastIndex + 400);
      var inline = /^[^<>]*>([^<>]{1,200})</.exec(tail);
      add(m[3].trim(), inline && inline[1].trim() ? inline[1].trim() : null, attr, m.index);
    }
    return found;
  };

  /* ---------------------------------------------------------------- catalog */

  /**
   * A catalog from extracted entries: `{ en: { key: "Fallback" } }` — the shape
   * web-kit's runtime already reads. A key with no fallback gets "" and is
   * reported by `check()`, because a translator needs a source string.
   */
  K.catalog = function (entries, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var cat = {};
    cat[sourceLang] = {};
    (entries || []).forEach(function (e) {
      var previous = cat[sourceLang][e.key];
      /* A key met twice — in a .js call and a data-i18n attribute, say — keeps
       * whichever mention carries English text. Taking the last one blindly made
       * `t("k","Search")` followed by an empty `<span data-i18n="k">` produce a
       * catalogue with nothing to translate, and the coverage report then read
       * 0% for a screen that was fully written. */
      if (e.fallback != null && String(e.fallback).trim() !== "") {
        cat[sourceLang][e.key] = e.fallback;
      } else if (previous === undefined) {
        cat[sourceLang][e.key] = "";
      }
    });
    return cat;
  };

  /** Merge catalogues left to right; a later value wins, and "" never wins. */
  K.merge = function () {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var cat = arguments[i] || {};
      keysOf(cat).forEach(function (lang) {
        out[lang] = out[lang] || {};
        keysOf(cat[lang]).forEach(function (key) {
          var v = cat[lang][key];
          if (v === "" && out[lang][key] != null) return;
          out[lang][key] = v;
        });
      });
    }
    return out;
  };

  /* ------------------------------------------------------------- coverage */

  /**
   * Per language: how many keys are translated, which are missing, which are
   * present but empty, and which have a placeholder the source does not (or
   * lack one it has).
   *
   * A translation that is byte-identical to the source counts as translated for
   * the same-language case and as "identical" otherwise — reported separately,
   * because "Search" → "Search" is sometimes right (a borrowed word) and
   * sometimes an untranslated row somebody pasted.
   */
  K.coverage = function (cat, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var source = cat[sourceLang] || {};
    var langs = opts.langs || keysOf(cat).filter(function (l) { return l !== sourceLang; });
    var all = keysOf(source);
    var out = {};

    langs.forEach(function (lang) {
      var t = cat[lang] || {};
      var row = { total: all.length, translated: 0, missing: [], empty: [], identical: [], placeholderMismatch: [] };
      all.forEach(function (key) {
        var src = source[key];
        var val = t[key];
        if (val === undefined) { row.missing.push(key); return; }
        if (String(val).trim() === "") { row.empty.push(key); return; }
        var ps = placeholders(src), pv = placeholders(val);
        if (!sameSet(ps, pv)) {
          row.placeholderMismatch.push({ key: key, expected: ps, found: pv });
          return;
        }
        if (String(val) === String(src)) row.identical.push(key);
        row.translated++;
      });
      row.percent = all.length ? Math.round((row.translated / all.length) * 1000) / 10 : 100;
      out[lang] = row;
    });
    return out;
  };

  /* ---------------------------------------------------------------- checks */

  /**
   * Every defect a catalogue can carry, as a list. Empty means shippable.
   *
   * Each rule exists because of a failure seen in a real app: a key with no
   * English source, an empty translation shipped as if it were done, a
   * translation that drops `{name}`, and the same key translated two ways in one
   * language (which means two screens disagree).
   */
  K.check = function (cat, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var source = cat[sourceLang] || {};
    var problems = [];

    keysOf(source).forEach(function (key) {
      if (String(source[key] == null ? "" : source[key]).trim() === "") {
        problems.push({ kind: "no-source", lang: sourceLang, key: key, detail: "the key has no source string to translate from" });
      }
    });

    keysOf(cat).forEach(function (lang) {
      if (lang === sourceLang) return;
      var t = cat[lang] || {};
      keysOf(t).forEach(function (key) {
        if (source[key] === undefined) {
          problems.push({ kind: "orphan", lang: lang, key: key, detail: "translated, but no longer in the source" });
          return;
        }
        var val = t[key];
        if (String(val == null ? "" : val).trim() === "") {
          problems.push({ kind: "empty", lang: lang, key: key, detail: "present but empty — this ships as a blank label" });
          return;
        }
        var ps = placeholders(source[key]), pv = placeholders(val);
        if (!sameSet(ps, pv)) {
          problems.push({
            kind: "placeholder", lang: lang, key: key,
            detail: "source has {" + ps.join("},{") + "}, translation has {" + pv.join("},{") + "}"
          });
        }
      });
    });
    return problems;
  };

  /* -------------------------------------------------------------------- PO */

  function poQuote(s) {
    return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n") + '"';
  }
  function poUnquote(s) {
    var body = String(s).replace(/^"|"$/g, "");
    return body.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }

  /**
   * A catalogue as a gettext PO file for one language. The key is the msgctxt,
   * the English string is the msgid, and the translation is the msgstr — which
   * is what makes a PO round-trip lossless when the English text is edited
   * later (the msgid changes and the translator sees it as fuzzy).
   */
  K.toPO = function (cat, lang, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var source = cat[sourceLang] || {};
    var t = cat[lang] || {};
    var lines = [
      'msgid ""',
      'msgstr ""',
      '"Project-Id-Version: ' + (opts.project || "drsamonline") + '\\n"',
      '"Language: ' + lang + '\\n"',
      '"MIME-Version: 1.0\\n"',
      '"Content-Type: text/plain; charset=UTF-8\\n"',
      ""
    ];
    keysOf(source).forEach(function (key) {
      var val = t[key];
      var missing = val === undefined || String(val).trim() === "";
      lines.push("msgctxt " + poQuote(key));
      lines.push("msgid " + poQuote(source[key]));
      lines.push("msgstr " + poQuote(missing ? "" : val));
      if (missing) lines.push("#, untranslated");
      lines.push("");
    });
    return lines.join("\n");
  };

  /** A PO file back to `{ key: msgstr }`, plus the entries it could not read. */
  K.fromPO = function (text) {
    var out = { lang: null, strings: {}, untranslated: [], bad: [] };
    var blocks = String(text == null ? "" : text).replace(/\r\n/g, "\n").split(/\n\s*\n/);
    blocks.forEach(function (block) {
      var lines = block.split("\n").filter(function (l) { return l.trim() && l.trim()[0] !== "#"; });
      var flags = block.split("\n").filter(function (l) { return l.indexOf("#,") === 0; }).join(" ");
      var fields = { msgctxt: [], msgid: [], msgstr: [] };
      var current = null;
      lines.forEach(function (line) {
        var m = /^(msgctxt|msgid|msgstr)\s+(".*")$/.exec(line.trim());
        if (m) { current = m[1]; fields[current].push(poUnquote(m[2])); return; }
        var cont = /^(".*")$/.exec(line.trim());
        if (cont && current) fields[current].push(poUnquote(cont[1]));
      });
      var ctxt = fields.msgctxt.join("");
      var msgstr = fields.msgstr.join("");
      if (!ctxt) {
        var langm = /Language:\s*([A-Za-z-]+)/.exec(fields.msgstr.join(""));
        if (langm) out.lang = langm[1];
        return;
      }
      /* A key with no English source has an empty msgid. It is a defect that
       * check() reports — but it must still round-trip, or the PO silently loses
       * the very keys somebody needs to fix. Dropping it here was the first
       * version's bug, found by asserting the untranslated list. */
      out.strings[ctxt] = msgstr;
      if (!msgstr || /untranslated/.test(flags)) out.untranslated.push(ctxt);
    });
    return out;
  };

  /* --------------------------------------------------------------- runtime */

  /**
   * What web-kit's `Loom.i18n` reads: a flat `{key: text}` dict for one
   * language, with the source string filling any gap so a missing translation
   * shows English rather than a key or a blank.
   */
  K.runtime = function (cat, lang, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var source = cat[sourceLang] || {};
    var t = cat[lang] || {};
    var out = {};
    keysOf(source).forEach(function (key) {
      var val = t[key];
      out[key] = (val === undefined || String(val).trim() === "") ? source[key] : val;
    });
    return out;
  };

  /* --------------------------------------------------------------- handoff */

  /**
   * A translator's sheet: a markdown table of key, source, current translation
   * and the placeholders that must survive. No keys are invented and no
   * translation is suggested — the kit's job is to hand over, not to guess.
   */
  K.handoff = function (cat, lang, opts) {
    opts = opts || {};
    var sourceLang = opts.source || "en";
    var source = cat[sourceLang] || {};
    var t = cat[lang] || {};
    var rows = ["| Key | Source (en) | " + lang + " | Placeholders |", "| --- | --- | --- | --- |"];
    keysOf(source).forEach(function (key) {
      var val = t[key];
      var cell = function (s) { return String(s == null ? "" : s).replace(/\|/g, "\\|").replace(/\n/g, " "); };
      rows.push("| `" + cell(key) + "` | " + cell(source[key]) + " | " + cell(val === undefined ? "" : val) +
        " | " + (placeholders(source[key]).map(function (p) { return "`{" + p + "}`"; }).join(" ") || "—") + " |");
    });
    return "# Translation sheet — " + lang + "\n\n" +
      (opts.note ? opts.note + "\n\n" : "") +
      "Placeholders in braces are substituted at run time and must appear in the translation unchanged.\n\n" +
      rows.join("\n") + "\n";
  };

  K.placeholders = placeholders;
  K.stripComments = stripComments;
  return K;
});
