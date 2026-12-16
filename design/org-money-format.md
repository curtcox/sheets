# Opt-in thousands grouping and currency display in Org tables (`ORG-MONEY-1`)

`#+SHEETS_FORMAT:` adds opt-in thousands grouping and grouped currency display
to Org table previews and rendered document exports (field-report item 6;
**ORG-20**), without altering Emacs Calc arithmetic, `;%.2f` values, recalculated
source, or Excel/ODS workbook numbers.

## Design

- **Presentation-only:** `recalculateOrg` evaluates tables using raw ungrouped
  Calc values and writes raw ungrouped numbers to `table.rows`,
  `recalculatedSource` and `workbook.tables`. `renderOrgTable` formats body
  data cells on display only, so decorated strings (`2,877.12`, `$2,877.12`)
  never feed back into formulas, `remote()` references, Copy recalculated source,
  or workbook formulas.
- **Emacs-compatible:** Emacs ignores `#+SHEETS_FORMAT:` keywords, so annotated
  documents recalculate identically in Emacs 31.1 / Org 9.8.7 (checked by
  `tests/fixtures/org/display-format.org`).
- **Opt-in default:** omitting `#+SHEETS_FORMAT:` (or setting `none`) leaves
  existing tables, HTML fixtures and links completely unchanged.

## Syntax

- **Document-level** (outside a table's contiguous `#+` block; last directive wins):
  - `#+SHEETS_FORMAT: group` (alias: `thousands`) — groups plain decimal numbers
    and currency-prefixed numbers (`$`, `€`, `£`, `¥`) with 4+ integer digits
    across all tables.
  - `#+SHEETS_FORMAT: none` — disables document-level grouping.
- **Table-level** (in the contiguous `#+` keyword block directly above a table;
  multiple lines merge top-to-bottom):
  - `#+SHEETS_FORMAT: group` / `none` — enable or disable grouping for the table.
  - `#+SHEETS_FORMAT: cols:(2 3) group` — group only the listed columns (accepts
    `2`, `$2`, or column alias names from a `!` row).
  - `#+SHEETS_FORMAT: cols:(2 3) currency:$` — group and prefix plain numeric
    cells in those columns (`2877.12` → `$2,877.12`, `-2877.12` → `-$2,877.12`)
    without doubling an existing currency prefix.

## Boundaries

- Header rows (`thead`), alignment-cookie rows, and calculation marker rows
  (`!`, `$`, `_`, `^`, `/`) are never formatted.
- Only plain decimal numbers (`^[+-]?\d+(?:\.\d+)?$`) and currency-prefixed
  numbers (`$`, `€`, `£`, `¥`) are grouped; scientific notation, trailing-dot
  floats (`5.`), fractions (`3:2`), dates and text stay literal.
- Column alignment is still computed from raw recalculated cells before display
  decoration, matching Org's native HTML export rules (ORG-12).
- Directives inside `SRC`, `EXAMPLE`, `EXPORT` and `COMMENT` blocks are ignored.
  Invalid options, out-of-range columns and unsafe currency symbols produce
  warnings at the keyword line.
