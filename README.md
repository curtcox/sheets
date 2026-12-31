# Sheets

A buildless, single-page editor for calculation-oriented text documents. Source,
format, and view live in the URL. Optional HashBin storage provides CID links.
Explicit compatibility profiles also travel with shared links and saved documents.
Links keep the whole document in the fragment, which is never sent to a server;
older query and fragment links still open.

Supports GitHub Markdown, AsciiMath, Numbat, CalcFile, Org tables, a Calca-compatible
subset, Hurmet, a Beancount core subset with default ledger charts, Quarto notebooks
with Python and R, and plain text. Includes
48 gallery examples with rendered previews, format guides, diagnostics, responsive
split views, ACE, and
sanitized HTML/MathML/SVG output. Download source files, export the finished preview
as standalone HTML, or print it to PDF. Beancount, Org, Numbat, and Hurmet have
format-specific source highlighting. Offline access is available as an optional
app-file download. Calca supports numeric linear and quadratic equation solving.
Its optional **Structured blocks** mode separates calculation input from literal
code, TeX, and Mermaid. **Scoped definitions** adds immutable definitions, heading
scopes, deferred numeric dependencies, and connected relation checks. Existing
unprofiled Calca documents retain Legacy rules. CalcFile converts EUR to/from
USD, GBP and JPY through the shared, dated ECB cache, preserving decimal rate text.
Org supports named numeric inputs, same-document remote table references, numeric
comparisons and conditional formulas with `if(c,a,b)`.
Its optional **Emacs order** mode supplies native column/field scheduling and
duplicate-target checks; existing unprofiled links retain Legacy source order.
Org's source option `#+SHEETS_CONSTANTS: table` shows file assumptions with their
defining lines; omitted options retain native keyword hiding.
`#+SHEETS_CONTROL:` adds checkbox, slider and text controls that edit file
constants in the source for live what-if calculations; Emacs ignores them.
Org's own `#+PLOT:` lines draw static SVG charts from recalculated tables, read
the way org-plot reads them. Omitted options are inferred and shown so they can
be pasted back for Emacs; an Emacs batch harness checks the extracted data.
In-cell text bars from `orgtbl-ascii-draw` and its Unicode variants match Emacs.
`#+SHEETS_HINTS: precedence` adds optional formula-line hints for unparenthesized
division/multiplication without changing Calc results.
`#+SHEETS_INPUT: v1 prices <cid>` imports read-only numeric constants from a pinned
Org document as `$prices.name`, with verified content and visible CID provenance.
Org can download/open portable `.sheets.json` files containing source, mode, view
and verified inputs. Their links and HashBin saves preserve bundled data. See
[portable snapshots](docs/url-format.md#portable-project-snapshots).

## Run locally

Requires Node 22 or newer. No application build is needed.

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:4173/>. Any static server can serve the repository directly.
Vendored libraries and WASM are committed. Python and R download their pinned
Pyodide/webR runtimes on demand and run in HashBin SDK sandboxes (opaque-origin
frames), away from this origin's storage. The HashBin SDK loads only for these and for saves.

## Create a link from a file

```sh
node scripts/link.mjs examples/org/typical.org --view=preview --profile=org-emacs-v1
```

The command reads a UTF-8 file, infers its format from the extension, and prints
one URL to stdout. It embeds a snapshot; regenerate the link after editing the
file. Options include `--format`, `--view`, `--profile` and `--base` for another
editor address. Long links warn on stderr. See
[file-to-link usage and limits](docs/url-format.md#links-from-source-files).

## Verify

```sh
npm run check
npm test
npm run test:conformance
npx playwright install --with-deps chromium firefox webkit
npm run test:browser
```

With `npm run dev` running in another terminal, `node scripts/test-contracts.mjs`
checks the shared Fragment Kit contracts (URL, Publish, QR, drafts, mobile and
offline). Real Python tests need network access to jsDelivr.

### File size limits

`npm install` enables the tracked `.githooks/pre-push` hook, which rejects a push
if any file it sends, including files added and then removed in intermediate
commits, is over its per-type limit in `scripts/file-size-limits.mjs`. For
example, hand-written source is limited to 32 KiB, prose to 48 KiB, and data to
64 KiB. Generated and vendored files have looser limits, and every file has a
50 MiB hard cap. `npm run check` and CI run the same check on the working tree.

Files that were already over their limit are listed in
`scripts/file-size-baseline.json`, which acts as a ratchet. These files may
shrink but never grow. After you shrink one, run
`node scripts/check-file-sizes.mjs --tighten` and commit the baseline. The check
fails until you do, so a file can't grow back. For a deliberate new exception,
`--record` adds every current violation to the baseline, where it shows up in
review.

Compatibility disclosures are tracked in `docs/compatibility.json`. Run
`node scripts/compatibility-docs.mjs` after editing the ledger to regenerate the
central limitations page and the status tables in format guides. Unit tests check
for disclosure drift. Imported compound entries remain marked for detailed audit;
they are not claims of completed upstream conformance.

Unit tests run real Numbat WASM and Hurmet, all 37 required CalcFile conformance
cases, URL/detection/HashBin/sharing tests, and the recorded GFM corpus (672/672
raw exact HTML matches, 601/672 production HTML; every deviation classified in
the format guide). Browser tests render
all 48 examples in Chromium, Firefox, and WebKit, including real Python and R, and check
sharing, cancellation, XSS boundaries, mobile layouts, docs, gallery and reports.

The GFM browser suite separately checks 627/672 final DOM matches, including
32 intentional sanitization differences. Reproduce that metric with
`node scripts/gfm-render-conformance.mjs`.

An additional native GFM audit has 53 matching fixtures and four intentional
autolink differences beyond that corpus; see the format guide. Run
`bash scripts/gfm-reference.sh --check` to build its checksum-pinned cmark-gfm
oracle (requires CMake, a C compiler, curl, and network access).

Independent fixture checks require Emacs and Python reference tools. Beancount
reference balances, remaining cost-lot positions and Charts-tab data use decimal
strings, never floats:

```sh
python -m pip install beancount==3.2.0 beanquery==0.2.0
bash scripts/org-expected.sh --check
python scripts/beancount-expected.py --check
```

Notebook control reference checks additionally require Quarto **1.10.19**,
knitr **1.45**/rmarkdown, and the pinned Jupyter dependencies:

```sh
python -m pip install -r tests/fixtures/quarto/reference-requirements.txt
python scripts/quarto-reference.py --check
```

The Org fixtures were recorded with Org **9.8.7** (bundled with Emacs 31.1).
`org-expected.sh` stops on another Org version; with an older Emacs, unpack
<https://elpa.gnu.org/packages/org-9.8.7.tar.lz> and set `SHEETS_ORG_LISP` to
its directory, as CI does.

Without native R, run the Python subset with `--language python`. Set
`SHEETS_QUARTO_BIN` when the pinned Quarto executable is outside PATH.

CI runs these reference checks before browser tests. Generated reference outputs
are committed and compared with the browser adapters by unit/browser tests. The
Org check covers 33 numeric fixture documents, including in-cell bars, and four rejections. It also
exports five HTML fixture documents (19 tables) to compare header groups, scopes
and alignment; it requires an Emacs build with libxml2 support. It also runs
org-plot itself, without gnuplot, on the chart fixtures and on copies with
Sheets' inferred options pasted in, recording options, plot lines and data.

### Numbat and AsciiMath reference records

Numbat statement/diagnostic fixtures retain whole-document output captured from
the original unmodified 1.24.0 WASM. To independently check those records, build
commit `79046422203060e296da41c8c762c506200d2c93` with the upstream
`numbat-wasm/build.sh` **without** the Sheets patch, then run
`node scripts/numbat-expected.mjs /absolute/path/to/numbat-wasm/www/pkg`.
The normal vendoring script applies `scripts/vendor/numbat.patch` to expose parser
ranges and diagnostic labels; `npm test` also checks that the patched interpreter
retains all recorded original output. See `tests/fixtures/numbat/statements.json`.

AsciiMath's upstream corpus is pinned to npm 1.5.0's source commit
`4f4be2ca744afe0a82c2a24d559aee86688c570e`. After checking out that commit from
`christianp/asciimath2tex`, run
`node scripts/asciimath-reference.mjs /absolute/path/to/test.js` to verify the
436 imported records. With no path, the script downloads that pinned test file;
CI runs this check. It checks the reviewed file's SHA-256 first.
`npm test` preserves current translations and rejects unclassified discrepancies;
the fixture records six existing reference differences and retains upstream's
Apache-2.0 license. Diagnostic warnings leave permissive translated output intact.

## Offline access

Choose **Download → Offline access → Download offline files** while connected.
Sheets saves its static app files, vendored engines, docs, and gallery examples in
this browser, then reloads while preserving your current source/format/view link.
You can open new source links, switch formats, calculate with the eight vendored
engines, and browse docs/gallery without a network connection.

Python and R execution, external images, HashBin, link shortening, and fresh currency
rates still need a connection. Previously cached ECB rates can be used with the
existing stale-rate notice. Browser storage can be evicted; source downloads are
available for independent backups. Offline caches contain static app files only;
document URLs, OAuth callbacks, CID payloads, and external responses are never
added to them. Your source remains in your link and browser history as before.

Reopen **Offline access** to check for updates or remove offline files. An update
is verified in a separate cache and waits for **Update and reload**; current
editor source is preserved before open pages reload. A failed download leaves
the prior release intact. Removing offline files also unregisters this app's
service worker without touching other apps' caches.

`sw.js` and `offline-assets.json` are the only added root deployment assets.
Staging creates the manifest from the deployment allowlist, hashes each file, and
sets the worker's release version. The local development server serves the same
manifest and worker substitutions on demand. This is deployment metadata; the
application still uses native ES modules without an application build.

## Regenerate gallery covers

The gallery loads committed PNG previews; browsing it does not execute examples.
After changing example source or preview styling, regenerate the covers with:

```sh
npx playwright install chromium
npm run gallery:covers
# Reproducible currency preview using the recorded ECB feed:
node scripts/render-gallery.mjs --only=calcfile-edge --rates-fixture=tests/fixtures/exchange-rates/ecb-api-2026-10-16.csv
```

The script starts and stops its own temporary local server, renders all 48
examples through the editor, and updates `examples/covers/`. Python examples need
jsDelivr access; R examples need webr.r-wasm.org. Covers use a 640 × 400 viewport; Beancount examples show the trial
balance, except the error example, which shows diagnostics. Unit tests check
coverage, dimensions, and source hashes so changed examples cannot silently keep
stale images. The application and Pages deployment still need no build.

## Deployment

The production app is <https://sheets.hashbin.page/>, deployed by
[HashBin's first-party deployment tool](https://github.com/curtcox/hashbin.org/blob/main/scripts/deploy-owned-apps.mjs).
A GitHub Pages copy at <https://curtcox.github.io/sheets/> remains for old
links and for drafts saved there. A notice on it links to the same sheet at the new
address and says that drafts and library documents do not move by themselves.

Pushing to `main` runs the shared test workflow; the Pages deployment runs only
after it succeeds. `scripts/stage.mjs` copies only the public allowlist in
`scripts/public-assets.mjs`: `tests/`, `scripts/`, package metadata, Fragment Kit
tools/tests and development files are excluded. The editor footer gets the commit
SHA during staging.

## HashBin setup

Sheets is registered with public client ID
`app_8e03e133-83b4-4ee2-b3d5-39397f573879`. Its production redirect URI is
`https://sheets.hashbin.page/`; the legacy Pages copy uses
`https://curtcox.github.io/sheets/index.html`. HashBin matches these callbacks
exactly: the production `/index.html` URI is not registered. Saving is enabled through the toolbar panel.

Public CIDs load without sign-in and are verified against their CID. Saves use
HashBin Publish through the SDK vendored with Fragment Kit: hashbin.org shows the
retention, exact price and balance and takes the approval, so Sheets never holds a
HashBin credential on the shared `curtcox.github.io` origin. A blocked popup falls
back to a redirect that restores source, format, view and inputs. A
Content-Security-Policy limits scripts to this site and pinned runtime paths.

The `hashbin-client-id` meta tag in `index.html` is public configuration; no client
secret belongs in this repository. Publish saves, redirect restoration and document
round-trips have automated coverage. A live charged save requires the user's
account and approval on hashbin.org. See the
[HashBin guide](docs/hashbin.md).

## Source map

- `src/app.js`: shell, editor, diagnostics, startup and sharing.
- `src/editor-modes.js`: project-owned ACE highlighting, including Hurmet cells in Markdown.
- `src/formats/`: the format registry, lazy plugins and DOM-free engines.
- `src/charts.js`, `chart-*.js`: the shared sanitized SVG chart renderer.
- `src/controls.js`: source-backed preview controls.
- `src/exports/`: export dialog, snapshots and document/workbook backends.
- `src/insert-content.js`, `import-table.js`, `picture*.js`: outside tables and pictures.
- `src/workers/`: disposable Numbat, Hurmet, Python and R interpreters.
- `src/url-state.js`, `project-state.js`, `sheets-document.js`, `render-scheduler.js`,
  `hashbin*.js`, `offline.js`: state, saved documents, scheduling and persistence.
- `examples/`: at least four examples per executable format, extra Org, GFM and
  Beancount models, the gallery catalog and committed covers.
- `docs/`: user guides; `docs/compatibility.json` is the limitation ledger.
- `design/`: feature designs and decisions; `PLAN.md` and `plan/`: scope and open work.
- `vendor/`: pinned, licensed browser assets. See `vendor/README.md` and `engines.json`.
- `scripts/vendor/`: one-time dependency builds; never part of deployment.
- `tests/`: unit, conformance, reference fixtures and Playwright browser tests.

The Beancount and Org engines intentionally implement subsets; see their format
guides before relying on advanced syntax. Calca has no public spec, and this is a
compatible subset. Quarto supports Python, R and a subset of Pandoc markup; other
languages are displayed without execution. Calca solves real scalar linear and
quadratic equations, with limits described in its guide. Quarto R execution uses
webR 0.6.0 with console output, PNG plots, per-language state, cancellation and
deadlines.

## Fragment Kit

Shared editor controls, compact layout, Share/QR, explicit draft recovery, the URL
codec, HashBin transport, the atomic offline cache, the gallery shell and optional
AI come from Fragment Kit **v0.12.1** in `vendor/fragment-kit-v0.12.1/`. Its
contracts are in `vendor/fragment-kit-v0.12.1/docs/contracts.md`; with the dev
server running, check them with `node scripts/test-contracts.mjs`.

Sheets keeps its own v1–v4 document schemas, readers for older links,
5 MiB source and payload limits, compatibility profiles, verified portable Org
inputs, calculation engines, sanitization, cancellation and interpreter isolation.
The original vendored LZ build remains only as a compatibility-test reference and
is not staged. After changing public assets, run `npm run gallery:kit` and
`npm run offline`, then `npm run check`.

## Insert outside tables

Choose **Insert** to load a UTF-8 CSV/TSV file or paste delimited rows. Preview
values, choose comma/semicolon/tab and select whether the first row is a header,
then insert an editable Org or Markdown table at the source selection. Copied
multiline tab-separated spreadsheet cells also open this preview on paste.
Numbers, dates and identifiers stay as text; formulas and live connections are
not imported. Org joins multiline cells with spaces. Markdown supplies an empty
header when needed. Limits are 512 KiB, 1,000 rows, 100 columns and 20,000 cells.

Picture insertion supports linked HTTPS images (including verified HashBin/256t image
CIDs) and bundled PNG/JPEG/WebP attachments. CSV and clipboard tables can be inserted
as editable source or a picture. Portable projects, links, drafts and HashBin saves
retain included pictures; plain source files contain references only. See
[outside tables and pictures](docs/insert-content.md) for usage and limits.

## Document and workbook exports

**More → Download → Export / Save…** separates format, contents and destination, with optional reload QR codes and
screen shading for HTML/print and Word. It adds evaluated Word, Markdown,
plain text, RTF, Excel/ODS workbooks and a Pages Online handoff. Excel's first
release includes a bounded Org formula translator with editable inputs; other
calculation engines require an explicit values-only choice; Markdown and Beancount tables export as values. Google Docs supports
Word download/import and OAuth Drive conversion. The deployed public client is
configured; live creation was verified with the owner’s approved Google test
account. The Google project remains in testing mode. See
[export support and setup](docs/exports.md) and [backend decisions](design/exports.md).

Rebuild export libraries with `node scripts/vendor/exports.mjs`, then
`npm run offline`. To retain browser-generated sample files while testing:

```sh
SHEETS_EXPORT_ARTIFACTS=/tmp/sheets-export-examples npx playwright test tests/browser/multi-export.spec.js --project=chromium
```

## Not tried on real hardware

How long exports take and how much memory they use on a real phone, and how exported documents look in Word and
Google Docs, were not checked. If you see a problem there, please open an issue.

## Optional AI

Ask/review/undo, gallery suggestions and model comparison use Fragment Kit's AI entry point and the fleet AI host. See [AI guidance](docs/ai.md). Budgets start at zero; accepted source waits for explicit Run, Render or Check. The bundled synthetic [suite](ai-suite.json) and [75-result report](ai-comparison.json) measure source assertions and document invariants, not runtime quality or a model winner.

## License

MIT for project code (see `LICENSE`). Vendored code retains its own licenses. The
GFM spec fixture is separately CC-BY-SA 4.0 and is not deployed. HashBin and
sharing code are adapted from [ManimOnline](https://github.com/curtcox/ManimOnline).
