# Security

## What this kit touches

Text files. It reads source files, writes JSON/PO/markdown/JS, and executes nothing it reads.

## The one risk worth naming

`I18n.runtime()` and `cli.js runtime` write a **JavaScript file** containing translated strings.
That file is executed by the app. A translated string is data, and a translation is the easiest
place in a codebase for a quotation mark or a backslash to become code:

- `runtime` emits `JSON.stringify`d values, so a quote or a newline is escaped and cannot close
  the literal.
- Nothing in this kit evaluates a catalogue. There is no `eval`, no `new Function` over input,
  and no template compilation — a translated string is never treated as markup or as code.

If your app inserts a translated string into `innerHTML`, that is your app's decision and its
risk; this kit's own consumers use `textContent`.

## Reporting

Email **sohilmomin2000@gmail.com** with the subject `[SECURITY] i18n-kit`. Please do not open a
public issue for a vulnerability.
