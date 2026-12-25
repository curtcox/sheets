# Tools for architecture rules

Decided 2026-12-24 (`^tool-survey`). Each tool ran, unconfigured or lightly configured,
over the code at `73ab28f`, before the format catalog refactor, and again after it. The
question was whether it would have flagged knowledge of single formats leaking into core
modules: the repeated format lists, the `['org','gfm']` checks and the workbook block-list.

| Tool | What it caught here | Noise and cost | Decision |
|---|---|---|---|
| ESLint 10.17.0 `no-restricted-syntax` | All of it: 97 format-id literals in 13 core modules, including both lists in `sheets-document.js`, every `['org','gfm']` check and the workbook block-list. Also HTML insertion that skips `sanitize()` | None after leaving out `text`, which is also an input type | **Adopt** |
| ESLint `no-restricted-globals` | Nothing wrong. It is scope-aware, so the Org engine's local `document` is not mistaken for the page, as a text search does | One exemption, the sandboxed Python page script | **Adopt** |
| ESLint `no-restricted-imports` | Core importing Org internals (`controls.js`, `exports/workbook.js`) and Markdown internals (`app.js`, `docs.js`) | Direct imports only, not indirect ones | **Adopt** for module boundaries |
| dependency-cruiser 18.9.1 | The same imports, and it can follow indirect ones. No import cycles exist | A second configuration for rules ESLint already covers | Reject. Reconsider if indirect imports become a problem |
| jscpd 5.4.4 | Not the format lists, even at 20 tokens: they are short and laid out differently. It did find 31 copied blocks (1.0%), such as the bounded download in `remote-source.js` and `formats/org/inputs.js` | 185 blocks at 20 tokens, mostly ordinary code. Fast (0.2 s) | **Adopt** for copied code only, at 40 tokens |
| Repeated-literal check | ESLint's format-id rule is this check for the literals that matter | A general one would flag ordinary strings such as `"split"` | Reject |
| knip 6.58.0 | Nothing about formats. No unused files | All 20 vendored packages reported as unused; most of the 43 unused exports are used inside their module or by tests | Reject as a gate |

ESLint parses every script, so it also replaces the syntax check that started one Node
process per file: the check went from over a minute to a few seconds on a busy machine.

It is a pinned development dependency. Neither it nor its configuration is in
`scripts/public-assets.mjs`, and the served app still has no build step. There is no
baseline: every violation was fixed when the rules landed.
