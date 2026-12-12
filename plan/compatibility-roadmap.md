# Compatibility roadmap

Part of the [Sheets development plan](../PLAN.md). This page says how to decide
what to do next; the queue itself is in [TASKS.md](../TASKS.md). What is already supported is described in the [format guides](../docs/index.md)
and the [limitation ledger](../docs/limitations.md); designs are in `design/`.

## Current ledger

`docs/compatibility.json` has 81 entries. Regenerate the limitations page and the
guides' status tables with `node scripts/compatibility-docs.mjs`; unit tests
reject drift.

| Format | Resolved | Retained | Open | Audit |
| --- | ---: | ---: | ---: | ---: |
| GFM | 1 | 4 | 0 | 1 |
| AsciiMath | 2 | 2 | 1 | 0 |
| Numbat | 1 | 2 | 0 | 2 |
| CalcFile | 1 | 1 | 0 | 3 |
| Org | 12 | 0 | 2 | 3 |
| Calca | 2 | 0 | 0 | 6 |
| Hurmet | 1 | 1 | 0 | 2 |
| Beancount | 4 | 0 | 2 | 4 |
| Quarto | 4 | 0 | 2 | 6 |
| Plain text | 0 | 2 | 0 | 0 |
| Shared | 2 | 0 | 1 | 4 |
| **Total** | **30** | **12** | **8** | **31** |

`audit` entries are compound disclosures imported before the ledger existed. None
has an atomic reproducer yet, so any of them may hide a wrong result.

## Goal and prioritization

Close gaps that change results first, then widely used missing capabilities, then
larger language and runtime features. Within a priority, prefer changes that reuse
an existing engine or benefit several formats. Any newly verified wrong result
becomes a P0 slice ahead of new syntax. Effort labels are relative: **S** is a
bounded adapter change, **M** changes a subsystem, and **L** introduces a
language/runtime or architectural boundary.

Classify each limitation before counting progress:

| Kind | Treatment |
| --- | --- |
| Implementation defect or missing upstream behavior | Add a reproducer and implement a verified fix. |
| Upstream behavior or format purpose | Retain and explain it. Reserved unit names, dimensional errors, and non-executable Markdown/AsciiMath/plain text are not missing evaluators. |
| Deliberate safety or reproducibility policy | Preserve the default. Add a bounded, explicit alternative only when useful; never remove sanitization, cancellation, payload bounds or interpreter isolation to claim parity. |
| Browser or deployment constraint | First test a browser implementation; otherwise provide an optional native route with an explicit architecture decision. An unimplemented route does not resolve a gap. |

Behavior changes to established semantics ship as explicit compatibility profiles
(`design/compatibility-profiles.md`). Profiles preserve intentional language
semantics, not known incorrect arithmetic: numeric correctness fixes apply to all
supported documents, with reference-backed comparisons.

## Open queue

The queue is in [TASKS.md](../TASKS.md), section "Compatibility queue", one task per
slice named by its slice ID (`^LEDGER-1`, `^CALCA-3A`…), with its tier as a tag, its
ledger IDs, its work and its completion evidence. Take tasks in order. A delivered
slice does not close its whole format. ORG-16 and CHART-6 are tracked there too, not
queued.

The 12 retained entries are GFM-02/04/05/06, AM-04/05, NUM-03/05, HUR-02,
TEXT-01/02 and CF-05. They are explained, not elimination targets. Bounded
alternatives: optional sessions for NUM-03/HUR-02 (RUN-1), newer ECB base pairs
for CF-05 (FORMAT-1) and task toggles for GFM-04 (UI-1).

## Runtime and architecture work

- **FILE-1 — project inputs:** delivered for CID-pinned numeric Org inputs and
  portable Org snapshots (`design/project-inputs.md`, `design/portable-projects.md`).
  Remaining: an explicit manifest of user-selected files for Beancount includes,
  cross-file Org tables and notebook data, with cycle detection and bounded size
  and depth. Never infer access to local files from an include.
- **OFFLINE-1 — optional scientific runtimes:** self-host pinned, verified
  Python/R assets and an explicit package set as a separate opt-in download.
  Measure transfer size, startup, storage and memory first; test interrupted
  installs, eviction, updates and removal in all browsers.
- **RUN-1 — run/session controls:** keep fresh-per-render execution as the
  default. Evaluate manual Run/Run all and optional per-document sessions, with
  isolation, stale-output display, cancel, restart and full replay.
- **UI-1 — source-backed editing tools:** task toggles, Org recalculation
  application, Hurmet table/drawing controls and a REPL as separate opt-in tools
  that round-trip through source, undo, URL/HashBin and reload.
- **OJS-1 — reactive cells:** a time-boxed Observable runtime experiment in a
  separate sandbox with a bounded output protocol; widgets never reach editor
  storage or insert unsanitized HTML.
- **NATIVE-1 — local companion:** an optional service that runs pinned upstream
  tools against an explicitly supplied project and returns diagnostics and
  artifacts, with cancellation, resource limits and authenticated origin-bound
  communication. The static editor stays independently usable. A generic native
  backend cannot provide Calca's proprietary engine.

Browser package, memory and storage limits cannot be made unbounded. Publish a
measured support matrix and a usable alternative rather than raising global
timeouts or hiding failed imports.

## Release checklist

For every release: update the atomic ledger and matching guide/comparison,
include editor-loaded examples, run the applicable independent reference and all
required checks and browser projects, push on main, and verify the public commit.
Split any compound disclosure a release touches.

A work item closes only after an independent reference or clearly specified
behavioral test passes, old links and exports still work, and docs and runnable
examples agree with the shipped feature. Cancellation, stale-render protection,
sanitization, offline lifecycle and all three browser projects are release gates
when affected. Never rewrite expected results merely to match a new
implementation. Writing a plan or adding a link does not resolve a gap.

## Reference oracles

- [Org spreadsheet manual](https://orgmode.org/manual/The-Spreadsheet.html) and
  `scripts/org-expected.sh` (Emacs 31.1 / Org 9.8.7).
- The pinned Beancount/bean-query tools and `scripts/beancount-expected.py`.
- [Quarto execution options](https://quarto.org/docs/computations/execution-options.html)
  and `scripts/quarto-reference.py`.
- [Calca reference](https://calca.io/reference); verify behavior rather than
  assuming mathjs parity.
- `tests/fixtures/gfm-conformance.json`, `scripts/gfm-reference.sh`, the committed
  CalcFile corpus, the AsciiMath corpus and the vendored Numbat/Hurmet engines.
