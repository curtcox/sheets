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
- URL precedence: CID, document fragment (`#v1.`, then the older `#project=` and `#src=`),
  query source, `?url=`, example, starter. Preserve complete source/format/view/profile on shares. Compression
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
[Tasklines](https://github.com/curtcox/todo/blob/v0.2.0/docs/formats/tasklines.md) list:
the record of what is being done and what is left. todospace.org holds its unfinished tasks
too, in the queue `sheets` of the owner's organization, and gives them out; a sync copies
changes each way. The limitation ledger (`docs/compatibility.json`) stays the record of what
Sheets supports; a task closes only as the roadmap's release checklist says. Run the command
line as `npx tasklines` (below as `tl`). Use it instead of editing the list by hand when it can
make the change: its edits are read back and refused if anything else would change.

The owner's machine has todospace's command line signed in as `../todospace-instance/ts` (below as
`ts`; `ts help OPERATION` shows its flags).

1. See that nobody here holds a task: `ts leases`. Sessions on one machine share a sign-in, and it
   holds one task at a time. Then take one, offering only what an agent can do:
   `ts ask --queues sheets --input '{"status":{"capabilities":["js","tests","docs"]}}'`.
   `tl show REF` explains a task, and `tl next --who claude` (a hook prints it) lists what there is.
   Don't claim it with `tl start`: the sync marks it in progress.
   It gives out the compatibility queue in the list's order, but first what other tasks wait for.
   Working from the list alone, take that queue in order.
2. Send `ts heartbeat` at least every 20 minutes while you work. Give back what has to wait, or
   needs the owner, with `ts release --reason "…"`, and don't ask again in that session: it may be
   given to you again.
3. Add a note for the next session only when there is something it needs:
   `tl note REF "…"`, one line.
4. Finish with evidence: commit the work, naming the task's `^id` in the message, then
   `ts report_done` with that commit and a short note. The note goes into TASKS.md, which is public.
5. Sync before you push: `ts sync "$PWD/TASKS.md" --queue sheets`. Look at the diff, and commit TASKS.md with
   `TASKS.md.sync.json`. It exits with 1 while it lists tasks it can't send; that is no failure.
   When both sides changed something, ask the owner rather than choose with `--prefer`.
6. New work found along the way: `tl add "Title" [fields]`, with `after:` or `needs:` if it
   waits on something, and a tier tag (`#P0`–`#P3`); the sync sends it. Don't start it unless asked.

Without that sign-in, when todospace.org can't be reached, or for a task the sync lists as not
reported, work from the list alone: `tl start REF --who claude`, committed on its own, then
`tl done REF --note "…"` in the commit with the work, or `tl release REF --who claude --note "…"`.
Say that it is still to be synced.

- When the owner answers a decision task in a session, tick it and quote the answer. "Not now"
  is an answer too: `tl defer REF --until DATE`, or `--after NAME` for what it waits for.
- `[/]` means someone is working on it now. When work stops, release it and say what is left.
- Put notes in single quotes, or the shell replaces `$` and backquotes.
- Never finish a task assigned to someone else, or tagged `#external`, in either place; add a note instead.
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

- **§10.5, §8.3.3** The Google Docs export holds a Google Drive OAuth access token on the app origin.
  Approved by the owner on 2026-12-16 as an optional Google integration (§3.1.3): a token is
  requested only when the reader starts that export, and nothing else in the app needs it.

Not yet audited: §5.5 (format parsers), §6.2, §7.6 (export losses), §10.1 (CDN destinations), §11.
