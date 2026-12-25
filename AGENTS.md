# Project map

Sheets is a buildless static ES-module app. Read PLAN.md and plan/ for scope,
TASKS.md for open work, and README.md for commands. Keep served code browser-native.

- `src/app.js` wires ACE, URL state, scheduler, view modes, sharing and HashBin.
- `src/formats/catalog.js` is the only list of formats and what each can do: detection
  rules, profiles, what the Insert dialog can write, workbook support, verified inputs.
  Core modules ask for an ability (`canInsert(id, "table")`,
  `formatInfo(id).needsVerifiedInputs`), never for an id. `registry.js` detects and loads.
  A new format is a catalog entry, `src/formats/<id>/`, a guide in `docs/formats/`, and
  examples; `tests/unit/format-catalog.test.js` fails on whichever is missing.
- Every plugin (built with the registry's `plugin()`) exports
  `{id,label,extensions,aceMode,detect,load,render,docs}`. `render` returns `{html,diagnostics}`; diagnostic lines are one-based.
- `eslint.config.mjs` enforces the module boundaries and is part of `npm run check`:
  core modules name no format and enter `src/formats/` only through `catalog.js` and
  `registry.js`; engines are DOM-free and import no app or UI module; generated HTML and
  SVG, including any async diagram post-pass, reaches the page only through
  `src/sanitize.js`. Fix a violation rather than disabling the rule.
- `npm run check:copies` (also in the check) fails on new copied code. After removing
  old copies, shrink its baseline with `npm run check:copies -- --update-baseline`.
- Worker jobs have an AbortSignal and deadline. Terminate cancelled jobs; never
  apply a stale result. Keep shared interpreter state within one render only.
- URL precedence: CID, project fragment, source fragment, query source, example,
  starter. Preserve complete source/format/view/profile on shares. Compression
  decoding is size-bounded.
- Vendored files are generated. Change the scripts, pin versions/commits, rebuild,
  retain licenses, and update documentation rather than editing bundles by hand.
- `scripts/public-assets.mjs` is the complete deployment allowlist used by
  `scripts/stage.mjs` and the offline manifest. Tests and scripts must not
  become public deployment assets. After changing public assets, run
  `npm run offline`.

File sizes are limited per type in `scripts/file-size-limits.mjs`. Split
oversized files rather than raising the limits or recording them in the ratchet
baseline. After you shrink a baselined file, run
`node scripts/check-file-sizes.mjs --tighten`.

Run `npm run check`, `npm test`, `npm run test:conformance`, and browser tests
appropriate to changes. Real Python tests need network access to jsDelivr.
For Org/Beancount changes, run the independent reference checks in README.md.
Review recorded conformance changes; do not blindly update expected results.
Keep format guides candid about supported subsets and known differences.

Shared URL, Publish, QR, drafts, mobile and offline contracts are documented in
vendor/fragment-kit-v0.12.1/docs/contracts.md. Run node scripts/test-contracts.mjs
with the app server running; the opt-in offline contract uses its own process.
Application calculation engines, sanitization, project schema and execution isolation remain app-owned.

## Work tracking

Work is tracked in [TASKS.md](TASKS.md), a
[Tasklines](https://github.com/curtcox/todo/blob/v0.1.0/docs/formats/tasklines.md) list:
the only record of what is being done and what is left. Take the compatibility queue in
order. The limitation ledger (`docs/compatibility.json`) stays the record of what Sheets
supports; a task closes only as the roadmap's release checklist says. Run the command line
as `npx tasklines` (below as `tl`). Use it instead of editing the list by hand when it can
make the change: its edits are read back and refused if anything else would change.

1. At the start, `tl next --who claude` lists what you can do (a hook prints it).
   `tl show REF` explains a task.
2. Before working on a listed task, claim it: `tl start REF --who claude`. Commit the claim
   on its own.
3. Add a note for the next session only when there is something it needs:
   `tl note REF "…"`, one line.
4. Finish with evidence, in the commit with the work: `tl done REF --note "…"`. Or give it
   back with a reason: `tl release REF --who claude --note "…"`. Name the task's `^id` in the
   commit message.
5. New work found along the way: `tl add "Title" [fields]`, with `after:` or `needs:` if it
   waits on something, and a tier tag (`#P0`–`#P3`). Don't start it unless asked.

- Never tick a task assigned to someone else, or tagged `#external`; add a note instead.
- Never use `--force` to get past a refusal without saying why in a note.
- Steps within one session stay in the session's own todo list, not here.
- Never put secrets in the list. Name what is needed: `needs:"npm token"`.
- `npm run check` runs `tl check --strict`, and so does CI, so the list must stay free of
  warnings.

## Ecosystem principles

This repository is part of the 256t ecosystem and follows
[PRINCIPLES.md](https://github.com/curtcox/Tools-for-pages-with-state-in-URL-fragments/blob/main/PRINCIPLES.md).
Where these instructions and the principles disagree, the principles win unless a deviation below
says otherwise. Do not add an undeclared deviation: if a task needs one, ask the owner, and record
it here once approved (PRINCIPLES.md §13).

### Deviations

From the first audit against the default branch on 2026-12-09. Each entry is backed by evidence in
this repository; rules not yet checked are listed separately. Remove an entry when it is fixed.

- **§8.3.2, §12.1.1** `src/sandbox.js` imports `https://hashbin.org/sdk/v0.4.0/hashbin.js` at runtime,
  without SRI, although kit 0.8.1 vendors that SDK. Plan: import the kit's vendored,
  integrity-tracked copy. Task: `^vendored-sdk`.
- **§5.1, §5.2** `legacyWriter` writes new links with the document in the query (`?compressed=` or
  `?doc=`) instead of the `#v1.` fragment. Plan: remove `legacyWriter`, since the fleet's 0.8.1
  readers accept `#v1.` (docs/contracts.md "legacyWriter").
  Here the writer also puts `format` and `profile` in the query, and moves source to `#src=` only
  above 7,000 characters. Task: `^drop-legacy-writer`.
- **§6.4** The 256t provider is hard-coded in `src/formats/org/inputs.js`, `src/attachments.js` and
  `src/pictures.js` (reads are verified). Plan: take it from config, which needs kit support. Task: `^provider-config`.
- **§3.2.1** `src/exports/pages.js` hard-codes `https://pages.hashbin.page/` for "Open in Pages".
  Plan: use config or the app registry (§7.9.2). Task: `^pages-origin`.
- **§3.2.1, §12.1.1** `domain-migration.js` hard-codes a fleet-wide origin map (`curtcox.github.io/*`
  to `*.hashbin.page`), and the same copy is kept in several apps. Plan: build the map from config, or
  move the module into the kit, or retire it when the migration window ends (owner to decide). Task:
  `^domain-migration`.
- **§10.5, §8.3.3** The Google Docs export holds a Google Drive OAuth access token on the app origin.
  Plan: owner to decide. Either declare this as allowed optional Google integration (§3.1.3), or
  move token handling to a separate origin. Task: `^google-token`.

Not yet audited: §5.5 (format parsers), §6.2, §7.6 (export losses), §10.1 (CDN destinations), §11.
