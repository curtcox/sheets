# Exports: remaining work

Part of the [Sheets development plan](../PLAN.md).

Outside tables and pictures (`design/external-content.md`,
[user guide](../docs/insert-content.md)) and multi-format exports
(`design/exports.md`, [user guide](../docs/exports.md)) are implemented: Word,
Markdown, plain text, RTF, standalone HTML, print/PDF, Excel/ODS workbooks with
working Org formulas, Google Docs (download/import and OAuth Drive conversion) and
the Pages Online handoff, all from one immutable snapshot and export registry.

## Follow-ups

Tracked in [TASKS.md](../TASKS.md), section "Exports", each with its "Done when".

## Rules for export changes

- Export only the completed, current render; never recompute in a converter or
  apply a stale result. Sanitize every generated HTML/SVG through `src/sanitize.js`.
- Only the trusted translator creates formula cells; user strings beginning with
  `=`, `+`, `-` or `@` remain data. Never silently replace an unsupported formula
  with a constant.
- Do not fetch linked resources automatically; use validated attachments.
- Run `npm run check`, `npm test`, `npm run test:conformance`, the export browser
  tests in all three browsers and `node scripts/test-contracts.mjs`. Update the
  export guide, dependency notices, deployment allowlist and offline inventory
  together.
