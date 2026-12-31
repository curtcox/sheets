# Sheets: work

The work list for this repository, in [Tasklines](https://github.com/curtcox/todo/blob/v0.2.0/docs/formats/tasklines.md):
the only record of what is being done and what is left. Agents: see "Work tracking" in
[AGENTS.md](AGENTS.md).

What Sheets supports, and each limitation's status, is the limitation ledger
(`docs/compatibility.json`, published as [Limitations](docs/limitations.md)); tasks cite its
IDs (`ORG-02`). How work is classified and prioritized, the runtime designs and the release
checklist are in the [compatibility roadmap](plan/compatibility-roadmap.md); designs are in
`design/`. A task closes only as the roadmap's release checklist says: an independent
reference or a specified behavioral test passes, old links and exports still work, and the
ledger, guides and examples agree.

Tags give each task's tier (`#P0` highest to `#P3`) and kind (`#field-report`).

- @curt Owner can:decide,review,release,secrets,ops
- @claude Coding agent can:js,tests,docs
- @fragmentkit Fragment Kit, in ../Tools-for-pages-with-state-in-URL-fragments

## Compatibility queue

Take tasks in order. A delivered slice does not close its whole format.

- [x] LEDGER-1: classify every audit entry in the ledger ^LEDGER-1 #P0 who:claude done:2026-12-16
  Ledger: all 31 audit entries. Size M, one commit per format.
  Split each compound entry into retained policy/upstream statements with evidence and atomic open gaps with a reproducer, expected behavior, priority and slice.
  Order by risk of hiding a result difference: ORG-01/03/04 (mathjs vs Calc on empty cells, integers, ranges), CALCA-01/05 (floating point and displayed digits), BEAN-01/02/03/05 (link existing native fixtures), then NUM-02/04, HUR-01/03, CF-01/03/04, QT-03–08, GFM-03 and SHARED-01–04.
  Done when: zero audit entries; regenerated pages pass drift tests; every new open item has a task here. A wrong result found here becomes a P0 task.
  Classified all 31 audit entries across 9 formats (99 entries: 30 resolved, 37 retained, 32 open, 0 audit); drift, check, unit and conformance tests pass.
- [ ] CALCA-V: verify Calca behavior against the native app ^CALCA-V #P0
  Ledger: CALCA-03, CALCA-04. Equation selection, child redefinition, deferred binding, conflict presentation and Setext headings.
  Done when: matches become fixtures; mismatches become a new profile. Does not block later tasks.
  - [x] Write design/calca-verification.md with minimal documents and Sheets' output ^CALCA-V-prep who:claude done:2026-12-16
    Wrote design/calca-verification.md with 23 minimal Calca documents (V01-V23) covering CALCA-03/04/05 and machine-verified Sheets outputs.
  - [ ] Get a Calca licence ^calca-licence who:curt #external start:2027-07-01
    Owner 2026-12-31 (asked in session): not now; look again 2027-07-01.
  - [ ] Record the licensed app's results in design/calca-verification.md ^CALCA-V-run after:calca-licence,CALCA-V-prep who:curt start:2027-07-01
    Owner 2026-12-31 (asked in session): not now; look again 2027-07-01.
  Also covers CALCA-05 (floating-point precision, 12-digit display and 64-epsilon relation tolerance).
- [x] SHARE-URL: load raw source from a ?url= link ^SHARE-URL #P2 #field-report who:claude done:2026-12-16
  Ledger: SHARED-07. Size M. Bounded fetching, CORS/fetch failures, redirects and conversion into an embedded source snapshot.
  Done when: existing single-document links are unchanged; failures and bounds are tested.
  Implemented bounded anonymous ?url= raw-source loader (src/remote-source.js, design/share-url.md), resolved SHARED-07; check, 469 unit tests, and 14 Chromium/WebKit browser tests pass.
- [x] ORG-MONEY-1: opt-in thousands grouping in Org tables ^ORG-MONEY-1 #P2 #field-report who:claude done:2026-12-16
  Ledger: ORG-02 formatting. Size S–M. Including grouped currency display, without feeding decorated strings back into calculation or changing ;%.2f values.
  Done when: recalculation, source copy and export tests pass.
  Added opt-in presentation-only #+SHEETS_FORMAT: thousands grouping and currency display (ORG-20, design/org-money-format.md); Emacs 31.1/Org 9.8.7 reference, check, unit, workbook and Chromium/WebKit browser tests pass.
- [ ] What-if slices ^what-if #P3 #field-report
  Ledger: ORG-04. Size M each, as specified in design/what-if-controls.md (CTRL-1 is delivered).
  Done when: each slice's "Done when" in that design holds.
  - [x] ORG-DATE-1 ^ORG-DATE-1 who:claude done:2026-12-16
    Implemented Org Calc timestamps, date arithmetic/comparisons and ;T/;t/;U duration modes (ORG-21); 33 Emacs 31.1/Org 9.8.7 reference fixtures, check, all unit tests and conformance pass.
  - [x] CTRL-1D ^CTRL-1D after:ORG-DATE-1 who:claude done:2026-12-16
    Implemented Org constant date controls (<input type=date>) with active/inactive bracket preservation, proleptic Gregorian weekday serialization, extracted src/control-ui.js, Emacs-verified controls-date.org fixture, unit and Chromium/WebKit browser tests.
  - [x] CTRL-2 ^CTRL-2 after:CTRL-1D who:claude done:2026-12-16
    Implemented Org table-field controls (@r$c, @r$name, $field, @r$c..@r$c text ranges), inline input cell styling, formula/special-row/shared-input diagnostics, and Emacs org-table-align realignment on write; updated ORG-04 disclosure; 35 Emacs fixtures, check, unit, conformance and 8/8 Chromium/WebKit browser tests pass.
  - [x] CTRL-3 ^CTRL-3 after:CTRL-2 who:claude done:2026-12-16
    Implemented Numbat #: controls (slider with unit conversion via value_of(bound -> unit_of(x)), checkbox, date, string/numeric text) validated by pinned Numbat 1.24.0 WASM and warm reusable worker (runWarmWorker) preserving fresh contexts and abort termination; measured 6-step drag latency 723 ms Chromium / 938 ms WebKit (10/10 browser tests, 48/48 unit tests, check and conformance pass).
  - [x] WHATIF-1 ^WHATIF-1 after:CTRL-3 who:claude done:2026-12-16
    Implemented shared src/what-if.js, whatIf.evaluate on Org and Numbat plugins, #+SHEETS_WATCH:/#+SHEETS_SCENARIO: and #: watch/#: scenario with side-by-side comparison tables, one-undo-step scenario apply, static HTML export, limits and AbortSignal cancellation; 36 Emacs fixtures, check, all unit tests, conformance and 4/4 Chromium/WebKit browser tests pass.
  - [x] WHATIF-2 ^WHATIF-2 after:WHATIF-1 who:claude done:2026-12-16
    Implemented declarative one-input sweeps (#+SHEETS_SWEEP: for Org, #: sweep for Numbat with unit conversion) using shared CHART-1 SVG line charts and tables, enforcing 200-point limit, deadline and AbortSignal; check, all unit tests, conformance, 36 Emacs fixtures and 6/6 Chromium/WebKit browser tests pass.
  - [ ] WHATIF-3 ^WHATIF-3 after:WHATIF-2
    Released 2026-12-27: claimed for 11 days with no work recorded. Look for unfinished work before starting
- [ ] CALCA-3A: multiline definitions, named arguments and local bindings ^CALCA-3A #P1
  Ledger: CALCA-07, CALCA-01. Size M. Indented multiline definitions, named arguments, multiple statements per line, calls to later functions, local bindings, safe indexing and ranges.
  Done when: public reference cases (plus CALCA-V results) pass in a new profile; existing profiles unchanged.
- [ ] QT-2B: rich R tables, inline expressions and asis output in Quarto ^QT-2B #P1
  Ledger: QT-02, QT-05, QT-06. Size M. Rich R data-frame tables; inline {python} and {r} expressions; sanitized output: asis; separate message control.
  Done when: pinned Quarto 1.10.19/knitr/Jupyter reference documents pass, plus sanitization, export, cancellation and skipped-cell fixtures.
- [ ] NUM-2 and HUR-1: output the Numbat and Hurmet adapters drop ^NUM-2-HUR-1 #P1
  Ledger: NUM-02, NUM-04, HUR-01, HUR-03. Size M. Found by auditing the pinned APIs, ASTs and upstream examples.
  Done when: parity fixtures pass against the pinned interpreters; worker, sanitizer and cancellation boundaries unchanged.
  Audit found NUM-04/HUR-03 narrow currency-trigger regex drops non-G5 ECB currencies (e.g. CAD->AUD) and NUM-02 omits Numbat try_run_command.
- [ ] QT-1B: cross-references, subfigures and callouts in Quarto ^QT-1B #P1
  Ledger: QT-01. Size M. Table, equation and section cross-references; subfigures; grouped and prefix-suppressed references; callout titles, collapse and appearance.
  Done when: pinned Quarto reference outputs pass with precise diagnostics; current figure numbering unchanged.
- [ ] FORMAT-1: notation gaps in AsciiMath, GFM math and CalcFile ^FORMAT-1 #P1
  Ledger: AM-01, GFM-03, CF-01. Size M. Temml's missing >->> arrow and other audited gaps via a pinned upgrade or focused macro; measure GFM math coverage against a recorded TeX command list; expand CalcFile only against a named newer upstream commit.
  Done when: differential fixtures, vendor rebuild records and licences are in place; old profiles reproducible.
- [ ] BEAN-2B: price dates, multi-posting inference and lots in Beancount ^BEAN-2B #P2
  Ledger: BEAN-03, BEAN-02, BEAN-09, BEAN-06. Size M, in slices. Price-date selection and an explicit valuation report; multi-posting inference where native accepts it; combined costs, merge markers, lot interpolation; remaining rounding options.
  Done when: bean-check/bean-query fixtures pass for accepted and rejected cases; decimal bounds kept.
- [ ] ORG-1D: target ranges, remote references and iteration in Org ^ORG-1D #P2
  Ledger: ORG-02. Size M, in slices. Target ranges; relative targets in Emacs order; A1 remote notation; dynamic remote indirection; bounded iteration with convergence/cycle diagnostics; global format parameters; Unicode display width.
  Done when: one Emacs fixture set per item passes.
- [ ] CALCA-3B: symbolic answers and equation solving in Calca ^CALCA-3B after:CALCA-3A #P2
  Ledger: CALCA-02. Size M–L, in slices. Symbolic answers, linear systems, unit-aware equations, function inversion, each separately bounded.
  Done when: reference cases for underdetermined, conflicting and no-solution inputs pass. No universal-solver claim.
- [ ] Runtime and architecture work ^runtime #P2
  Ledger: BEAN-01 (includes), ORG-02 (cross-file), SHARED-02/03, QT-03/04/05/07/08, NUM-02, HUR-01, ORG-04. Size L, separate designs.
  Each part first publishes a feasibility and data/permission contract before implementation. Designs: plan/compatibility-roadmap.md#runtime-and-architecture-work.
  - [ ] FILE-1: a manifest of user-selected files for includes and cross-file tables ^FILE-1
    Also covers SHARED-08 (general multi-file manifests across formats).
  - [ ] OFFLINE-1: optional self-hosted Python and R runtimes ^OFFLINE-1 after:FILE-1
    Also covers QT-14 (webR runtime/package bundle).
  - [ ] RUN-1: run and session controls ^RUN-1 after:OFFLINE-1
  - [ ] UI-1: source-backed editing tools ^UI-1 after:RUN-1
  - [ ] OJS-1: a time-boxed Observable runtime experiment ^OJS-1 after:UI-1 #P3
- [-] NATIVE-1: a local companion for desktop-only upstream tools ^NATIVE-1 needs:decide who:curt #P3
  Ledger: ORG-01 (Lisp), BEAN-01 (plugins), QT-01 (Pandoc), QT-03 (Julia), QT-04/05 (native packages). Size L, decision first.
  Done when: an installation, platform, licence and trust decision is made before any code.
  Owner 2026-12-16 (asked in session): no companion; Sheets stays browser-only. Work: ^native-unsupported
- [x] Upgrade DOMPurify past 3.4.18, which npm audit reports as high severity ^dompurify #P0 who:claude done:2026-12-16
  Found 2026-12-12 while adopting Tasklines; already on main before that change. Vendored copy is under vendor/; rebuild with the vendor scripts.
  Upgraded DOMPurify 3.4.17 -> 3.5.1 (npm audit: 0 vulnerabilities), rebuilt vendor bundles including Mermaid, updated offline manifest; check, 464 unit tests, CSP and 672 GFM browser DOM tests pass.
- [x] List the desktop-only tools from NATIVE-1 as unsupported in the docs ^native-unsupported needs:docs who:claude done:2026-12-24
  docs/limitations.md has a Desktop-only tools section, generated from the ledger (desktopOnly); ORG-01 is now Intentional, and the roadmap records that NATIVE-1 was declined.
- [x] Upgrade es-toolkit past 1.53.0, which npm audit reports as high severity ^es-toolkit #P0 who:claude done:2026-12-24
  GHSA-mc5p-3gj7-h877 (compat template injection), through Mermaid 12.2.0. Found 2026-12-24. Rebuild the vendored Mermaid if its bundle contains the affected code.
  es-toolkit 1.52.0 -> 1.54.0 (npm audit: 0 vulnerabilities); Mermaid bundle rebuilt, and the vendor script now clears old hashed chunks and licences. The bundle never contained the affected template code. 13 Chromium diagram, example and export tests pass.

## Not queued

- [ ] ORG-16: 3D plots, gnuplot scripts and custom time formats in Org ^ORG-16 #P3
- [ ] CHART-6: optional chart overrides ^CHART-6
  Deferred; see design/charts.md.

## Exports

From [plan/exports.md](plan/exports.md), whose rules apply to every export change.

- [ ] Workbook formulas for Hurmet spreadsheet tables ^export-hurmet
  Other engines stay values-only unless an inventory shows a safe translatable subset.
  Done when: independent change-input/recalculate checks pass in LibreOffice; unsupported formulas still block working-formula export or require the explicit values-only choice.
- [-] Measure Word and workbook export memory and time on physical phones ^export-mobile who:curt
  Done when: results are recorded in design/exports.md, and limits are adjusted only on measured evidence. Viewport or mocked tests do not count.
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
- [-] Inspect Word and Google Docs output for math, media and complex tables in the real applications ^export-layout who:curt
  Done when: findings and any losses are documented in the export guide.
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
- [ ] Publish the Google Cloud project for Drive conversion ^export-google needs:ops who:curt #external start:2027-07-01
  It is in Testing with the owner as the only test user. Complete branding and publication review before advertising Drive conversion to everyone.
  Done when: any Google account can complete consent and conversion from the canonical origin.
  Owner 2026-12-31 (asked in session): not now; look again 2027-07-01.
- [ ] ODT or CSV/TSV writers ^export-writers
  Reusing the document tree or workbook model. CSV/TSV need formula-injection protection.
  Done when: a new writer needs only an adapter entry, options and fixtures.

## Ecosystem principles

One task per declared deviation's plan (AGENTS.md, "Deviations"). When a task is done, remove
its deviation from AGENTS.md in the same commit.

- [x] Import the kit's vendored HashBin SDK in the sandbox ^vendored-sdk who:claude done:2026-12-24
  §8.3.2, §12.1.1. src/sandbox.js imports https://hashbin.org/sdk/v0.4.0/hashbin.js at runtime, without SRI, although kit 0.8.1 vendors that SDK and tracks its integrity.
  src/sandbox.js imports the kit copy of SDK v0.4.0 (byte-identical to the old URL), and no page policy allows hashbin.org scripts any more. Deviation removed. Python, R, CSP and HashBin tests pass in Chromium.
- [x] Remove legacyWriter and write links with the #v1. fragment ^drop-legacy-writer who:claude done:2026-12-24
  §5.1, §5.2. legacyWriter puts the document in the query (?compressed= or ?doc=), with format and profile, and moves source to #src= only above 7,000 characters. The fleet's 0.8.1 readers accept #v1. (kit docs/contracts.md "legacyWriter").
  New links are #v1. with the whole document; format and profile are in the query only beside a CID. ?compressed=, #src= and #project= still open and are rewritten. Following a link in the same tab now closes open dialogs. 509 unit, 177 Chromium, 21 WebKit link tests and the kit contracts pass; Firefox does not launch on this machine, so CI covers it.
- [x] Take the 256t provider from config ^provider-config who:claude done:2026-12-24
  §6.4. The provider is hard-coded in src/formats/org/inputs.js, src/attachments.js and src/pictures.js (reads are verified). Waits for Fragment Kit to support configuring it.
  Fragment Kit 0.12.1 provides config.hashbin.contentBase, so nothing was left to wait for. src/config.js is the one place that reads it; a test fails if a module names the host again or a page policy omits it. Deviation removed.
- [x] Take the Pages origin for "Open in Pages" from config or the app registry ^pages-origin who:claude done:2026-12-24
  §3.2.1, §7.9.2. src/exports/pages.js hard-codes https://pages.hashbin.page/.
  The Pages app comes from apps.registry in fragment-kit.config.json; without one the destination is not offered. The exported page now travels in a #v1. fragment instead of the query. Checked against live Pages.
- [x] Build the domain migration map from config, move it into the kit, or retire it ^domain-migration needs:js who:claude done:2026-12-24
  §3.2.1, §12.1.1. domain-migration.js hard-codes a fleet-wide origin map (curtcox.github.io/* to *.hashbin.page), and the same copy is kept in several apps. Retiring it waits for the end of the migration window.
  Owner 2026-12-16 (asked in session): retire it now. Show a notice first, since unmoved drafts must then be exported by hand; then delete the module and its deviation. Same in every app with a copy
  Retired in Sheets: the module listed no saved data for Sheets, and its Move button opened a migration.html that Sheets never had. The old address now shows a notice, from canonicalOrigin and recoveryOrigin in config, that drafts and library documents stay behind, with a link to the same sheet. Copies in other apps are untouched.
- [x] Declare the Google Drive token as optional integration, or move token handling to its own origin ^google-token needs:docs who:claude done:2026-12-24
  §10.5, §8.3.3. The Google Docs export holds a Google Drive OAuth access token on the app origin. Declaring it would rest on §3.1.3 (allowed optional Google integration).
  Owner 2026-12-16 (asked in session): declare it in AGENTS.md as an allowed optional Google integration (§3.1.3); no code change
  Recorded in AGENTS.md as an owner-approved deviation (optional Google integration, §3.1.3). No code change.
- [x] Delete the unused Fragment Kit 0.7.0 and 0.8.1 copies ^old-kits #P2 who:claude done:2026-12-24
  395 tracked files, 52 MB; nothing imports them, the offline manifest leaves them out, but stage.mjs still deploys them. Both match their own manifests byte for byte. Precedent: f0a94a3 dropped v0.5.0.
  Owner approved 2026-12-24. Removed 395 files; the staged site is now 50 MB with only v0.12.1, and the offline manifest is unchanged. 513 unit tests and 78 Chromium/WebKit app, offline, saving and older-link tests pass.

## Architecture

From a review on 2026-12-20: knowledge of individual formats has leaked out of the registry
catalog into core modules, as repeated lists of format ids and per-format branches, and
nothing checks for it. Fix the leaks, then add checks so they cannot return.

- [x] Derive every list of formats from the registry catalog ^format-catalog-source #P1 who:claude done:2026-12-24
  The ids are repeated in src/fragment-config.js:8 and src/sheets-document.js:9-19, and the file extensions in scripts/file-size-limits.mjs:35; derive all of them from catalog in src/formats/registry.js.
  Done when: adding a format to the catalog is the only list edit; a unit test fails if any copy differs; the AGENTS.md line asking to register a format in several places is rewritten to match.
  URL state, saved documents and size limits read the ids and extensions from catalog; tests/unit/format-catalog.test.js compares folders, guides, guide examples, docs/url-format.md, links, saved documents and size rules with it; AGENTS.md rewritten.
- [x] Move each format's detection rule into its catalog entry ^catalog-detection #P2 after:format-catalog-source who:claude done:2026-12-24
  confidence() in src/formats/registry.js is one switch kept apart from the catalog, and each plugin's detect calls back into it. Make detection declarative per entry (patterns and scores), still dependency-free.
  Done when: detection results are unchanged on every example and fixture, and confidence() has no per-format branch.
  Declarative detect rules (score, match, unless) per entry; confidence() has no per-format branch. Same scores as before for every format on 5,460 sources from examples, fixtures and docs.
- [x] Allow working Excel formulas only for formats that declare them ^workbook-allowlist #P1 who:claude done:2026-12-24
  src/exports/workbook.js:72 blocks a fixed list of formats, so a format missing from the list is not blocked. Check whether that is a wrong result today, then switch to an allow-list (or the workbookFormulas field from ^format-capabilities).
  Done when: a test shows a format outside the allow-list gets the values-only error.
  No wrong result today: every blocked format is still blocked, and the four that were not (gfm, asciimath, beancount, text) are documented or evident static tables. Now an allow-list: catalog field workbook 'formulas' or 'static'; anything else gets the values-only error (tests/unit/export-workbook.test.js).
- [x] Declare format abilities in the catalog, not in id lists across core modules ^format-capabilities #P1 after:format-catalog-source who:claude done:2026-12-24
  Fields such as inserts {table, picture}, workbookFormulas, customEditorMode, needsVerifiedInputs. Replace the lists and branches in app.js:132,167,358, insert-content.js:45,126, import-table.js:33, project-state.js:7, picture-import.js, editor-modes.js:129, exports/workbook.js:72, exports/ui.js:128, downloads.js:33, compatibility-profiles.js:50,57.
  Done when: no module outside src/formats/ compares a format id with a string literal, and messages such as 'Choose Org or Markdown' are built from the catalog.
  src/formats/catalog.js declares inserts, workbook, needsVerifiedInputs, customEditorMode and profiles; no core module compares a format id with a literal, and messages name formats from the catalog. Editor highlighting rules moved to formats/<id>/editor-mode.js. 1,152 helper outputs identical to before; 36 Chromium tests pass.
- [x] Have plugins write their own picture and table source ^format-source-hooks #P2 after:format-capabilities who:claude done:2026-12-24
  Org and Markdown markup is written in src/picture-import.js (pictureSource) and src/import-table.js. Add plugin hooks (e.g. pictureSource, tableSource) and call them from those modules.
  Done when: those modules have no per-format branch and inserted source is byte-identical on the existing tests.
  Claimed with --force before ^format-capabilities is ticked: both change the same insert modules, so they land together
  tableSource and pictureSource are plugin hooks in formats/{org,gfm}/insert.js; output byte-identical to the old functions, with exact-text unit tests and the Chromium insertion tests.
- [x] Add an architecture check to npm run check and CI ^arch-check #P1 who:claude done:2026-12-24
  Fail on: format-id string literals outside src/formats/; DOM globals (document, window, querySelector) in src/formats/ and src/workers/; HTML insertion (innerHTML, insertAdjacentHTML, outerHTML) outside an allow-list of modules. Use a ratchet baseline like scripts/check-file-sizes.mjs so it can land before the fixes.
  Done when: npm run check runs it, CI fails on a new violation, the baseline only shrinks, and AGENTS.md points to the check instead of restating the rules.
  eslint.config.mjs runs in npm run check, and so in CI; it also replaces the per-file syntax check. No baseline was needed: every violation is fixed. tests/unit/architecture.test.js shows each rule failing on a violation. AGENTS.md points to it.
- [x] Pick tools that would have flagged repeated knowledge and boundary crossings ^tool-survey #P2 who:claude done:2026-12-24
  Evaluate, against this repo as it is now: ESLint rules (no-restricted-syntax, no-restricted-globals, no-restricted-imports), dependency-cruiser or eslint-plugin-boundaries for module rules, jscpd for copied code, a repeated-literal check, and knip for unused exports. Each must run buildless as a pinned devDependency and stay out of scripts/public-assets.mjs.
  Done when: a short decision note in plan/ lists for each tool what it would have caught here (the format lists, the org/gfm checks, the workbook block-list), its noise, and adopt or reject; follow-up tasks exist for the adopted ones.
  plan/architecture-tools.md: ESLint would have caught all 97 format-id literals at 73ab28f; jscpd none of them. Adopted ESLint (rules and boundaries) and jscpd (copied code, ^duplication-check); rejected dependency-cruiser, knip and a general repeated-literal check.
- [x] Enforce module boundaries with the tool chosen in the survey ^module-boundaries #P2 after:tool-survey done:2026-12-24
  Rules to encode: engines in src/formats/ and src/workers/ import no app or UI module; core modules reach a format only through the registry; generated HTML reaches the page only through src/sanitize.js.
  Done when: the rules run in npm run check and CI with a baseline that only shrinks.
  Landed with ^arch-check in eslint.config.mjs: engines import only a named list of DOM-free core modules, core enters src/formats/ only through catalog.js and registry.js, and HTML goes through sanitize(). Org's Excel formula translation moved to formats/org/workbook.js, diagrams to src/diagrams.js. No baseline.
- [x] Add copied-code and repeated-literal detection with a baseline ^duplication-check #P3 after:tool-survey who:claude done:2026-12-24
  Done when: the chosen tool runs in npm run check and CI, with thresholds and a shrinking baseline, and it reports the format lists if they are put back.
  jscpd 5.4.4 in npm run check (0.04 s), at 40 tokens with a fingerprint baseline and a 0.7% cap so the baseline cannot grow. Copied blocks 31 -> 22: bounded downloads, Numbat directive scan and Org table owners now have one copy. Format lists put back are caught by the ESLint rule instead; jscpd cannot see them (plan/architecture-tools.md).
- [x] Make the architecture checks part of the release checklist ^release-arch-gate #P2 after:arch-check who:claude done:2026-12-24
  Add to the release checklist in plan/compatibility-roadmap.md: the architecture check, and the boundary and duplication checks once they land, pass with no baseline growth, and a new format touches only its folder and its catalog entry. Owner reviews the checklist change.
  Added to the release checklist in plan/compatibility-roadmap.md. The task asks the owner to review that wording.

## Diagnostics

- [x] Fragment Kit releases "Report a problem" (its ^diag-kit) ^diag-ready who:fragmentkit #external done:2026-12-27
  Fragment Kit v0.12.0 is released (2026-12-23) with it
  Finished in Tools-for-pages-with-state-in-URL-fragments as ^diag-kit on 2026-12-23 (tasklines audit --fix)
- [x] "Report a problem": send a diagnostic log through SubEtha ^diagnostics needs:tests who:claude after:diag-ready done:2026-12-23
  Owner decisions 2026-12-22. An app sends a log only when the person agrees: they press "Report a problem", or accept the offer made after an error. They see exactly what will be sent first. Tokens, keys and message contents are always removed. Reports are encrypted on the sender's device; only the topic's owner, and agents the owner gives a read-only key, can read them. Everyone can report, signed in or not. An unpaid user can send 5 reports an hour and 20 a day from one device; a report sent in parts counts once.
  Take it from the pinned Fragment Kit release, set this app's topic in its configuration (none in a fork until its owner sets one), and record this app's own steps and errors. Leave out cell contents and formulas unless the person adds them. Test that reporting works signed out, that planted secrets are removed, and that nothing is sent without agreement. Disclose it where the app says what it sends.
  Claimed with --force: ^diag-ready is external and stays open here, but Fragment Kit v0.12.0 is released
  Fragment Kit v0.12.0: button, offer after errors, steps (opened a sheet, chose a format, could not render, exported), docs/problem-reports.md. The kit's contract tests run here signed out against a fake relay: planted text, key and address are absent, nothing is sent before Send, no button without a topic. Errors about the reader's own formulas get no button. Chromium and phone size here; CI runs the rest. Off until the owner makes a topic (subetha reports init @you/sheets-reports) and sets feedback.problemReports in fragment-kit.config.json.
  Now on Fragment Kit v0.12.1: an error is reported without its message when the document can't be read, and the report panel loads its QR code only when used
- [x] Say in the docs what has not been tried on real hardware: export time and memory on phones; export layout in Word and Google Docs ^untested-hardware who:claude needs:docs done:2026-12-31
  Owner 2026-12-31 (asked in session): close the small device checks and say in the docs what has not been tried on real hardware. A bug report reopens it.
  Done: Done 2026-12-31; see commit b6b06cc.
