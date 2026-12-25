import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderOrg } from "../../src/formats/org/index.js";
import { recalculateOrg } from "../../src/formats/org/engine.js";
import { ORG_EMACS } from "../../src/compatibility-profiles.js";
import { buildWorkbook } from "../../src/exports/workbook.js";
import { formulaTree } from "../../src/formats/org/workbook.js";
import { formatCellDisplay } from "../../src/formats/org/display-format.js";

test("formatCellDisplay groups plain and currency-prefixed numbers without touching non-decimal formats", () => {
  assert.equal(formatCellDisplay("2877.12", { mode: "group" }), "2,877.12");
  assert.equal(formatCellDisplay("-1234567.89", { mode: "group" }), "-1,234,567.89");
  assert.equal(formatCellDisplay("999.99", { mode: "group" }), "999.99");
  assert.equal(formatCellDisplay("$2877.12", { mode: "group" }), "$2,877.12");
  assert.equal(formatCellDisplay("-$2877.12", { mode: "group" }), "-$2,877.12");
  assert.equal(formatCellDisplay("$-2877.12", { mode: "group" }), "$-2,877.12");
  assert.equal(formatCellDisplay("€12500.00", { mode: "group" }), "€12,500.00");

  assert.equal(formatCellDisplay("2877.12", { mode: "currency", currency: "$" }), "$2,877.12");
  assert.equal(formatCellDisplay("-622.88", { mode: "currency", currency: "$" }), "-$622.88");
  assert.equal(formatCellDisplay("-12500.50", { mode: "currency", currency: "$" }), "-$12,500.50");
  assert.equal(formatCellDisplay("$2877.12", { mode: "currency", currency: "$" }), "$2,877.12");

  for (const literal of ["1.2e+6", "5.", "3:2", "2026-11-01", "nan", "#ERROR", "Total", ""])
    assert.equal(formatCellDisplay(literal, { mode: "currency", currency: "$" }), literal);
});

test("display-format.org groups preview HTML while keeping recalculatedSource, formulas and Emacs results raw", async () => {
  const src = await readFile(
    new URL("../fixtures/org/display-format.org", import.meta.url),
    "utf8",
  );
  for (const profile of [undefined, ORG_EMACS]) {
    const rendered = renderOrg(src, { profile });
    assert.deepEqual(rendered.diagnostics, []);

    // Preview HTML displays grouped currency and ungrouped Year column
    assert.ok(rendered.html.includes(">2026<"), rendered.html);
    assert.ok(!rendered.html.includes("2,026"), rendered.html);
    assert.ok(rendered.html.includes("$2,877.12"), rendered.html);
    assert.ok(rendered.html.includes("-$622.88"), rendered.html);
    assert.ok(rendered.html.includes("$12,500"), rendered.html);
    assert.ok(rendered.html.includes("$9,000.00"), rendered.html);
    assert.ok(rendered.html.includes("$8,377.12"), rendered.html);

    // Recalculated source retains raw Calc / ;%.2f values (no commas or added $)
    assert.ok(rendered.recalculatedSource.includes("2877.12"));
    assert.ok(rendered.recalculatedSource.includes("-622.88"));
    assert.ok(rendered.recalculatedSource.includes("9000.00"));
    assert.ok(rendered.recalculatedSource.includes("8377.12"));
    assert.ok(!rendered.recalculatedSource.includes("8,377.12"));
    assert.ok(!rendered.recalculatedSource.includes("$9,000.00"));

    // Feeding recalculatedSource back into recalculateOrg produces identical numbers with 0 diagnostics
    const second = recalculateOrg(rendered.recalculatedSource, { profile });
    assert.deepEqual(second.diagnostics, []);
    assert.equal(second.source, rendered.recalculatedSource);

    // Excel workbook export receives raw numeric values and builds working formulas cleanly
    const wb = buildWorkbook({
      title: "Grouped money display",
      state: { type: "org", src },
      workbook: rendered.workbook,
      model: [],
    }, { formulaTree });
    assert.equal(wb.formulaCount, 3);
    assert.equal(wb.sheets[0].rows[1][1].value, "2877.12");
    assert.equal(wb.sheets[0].rows[1][1].numeric, true);
    assert.equal(wb.sheets[0].rows[1][2].value, "-622.88");
    assert.ok(wb.sheets[0].rows[1][2].formula);
    assert.equal(wb.sheets[1].rows[1][1].value, "8377.12");
  }
});

test("omitted #+SHEETS_FORMAT: leaves ;%.2f and raw values unchanged; column aliases and ; $%.2f work", () => {
  const plain = "| Revenue | Tax |\n|---------+-----|\n| 2877.12 | 0 |\n#+TBLFM: $2=$1*0.1;%.2f\n";
  const unchanged = renderOrg(plain);
  assert.ok(unchanged.html.includes(">2877.12<"));
  assert.ok(!unchanged.html.includes("2,877.12"));

  const marked = [
    "#+SHEETS_FORMAT: cols:(Amount Total) currency:€",
    "| ! | Qty | Amount | Total |",
    "| # | 1000 | 2500.50 | 0 |",
    "| $ | tax=0.10 | | |",
    "#+TBLFM: $4=$Amount*(1+$tax);%.2f",
  ].join("\n");
  const out = renderOrg(marked);
  assert.deepEqual(out.diagnostics, []);
  assert.ok(out.html.includes(">1000<"), "Unlisted column stays ungrouped");
  assert.ok(out.html.includes("€2,500.50"), out.html);
  assert.ok(out.html.includes("€2,750.55"), out.html);
  assert.ok(out.html.includes("tax=0.10"), "Parameter row is not formatted");
  assert.ok(out.recalculatedSource.includes("2750.55"));
  assert.ok(!out.recalculatedSource.includes("€2,750.55"));

  // Existing ;$%.2f formula stays unchanged in source while grouping in preview under group
  const dollarPrintf = "#+SHEETS_FORMAT: group\n\n| A | B |\n|---+---|\n| 2877.12 | 0 |\n#+TBLFM: $2=$1;$%.2f\n";
  const dp = renderOrg(dollarPrintf);
  assert.deepEqual(dp.diagnostics, []);
  assert.ok(dp.html.includes("$2,877.12"));
  assert.ok(dp.recalculatedSource.includes("$2877.12"));
  assert.ok(!dp.recalculatedSource.includes("$2,877.12"));
});

test("literal blocks ignore #+SHEETS_FORMAT: and invalid options report warnings", () => {
  const literal = [
    "#+BEGIN_SRC org",
    "#+SHEETS_FORMAT: group",
    "#+END_SRC",
    "",
    "| Value |",
    "|-------|",
    "| 10000 |",
  ].join("\n");
  const litOut = renderOrg(literal);
  assert.deepEqual(litOut.diagnostics, []);
  assert.ok(litOut.html.includes(">10000<"));
  assert.ok(!litOut.html.includes("10,000"));

  const badDoc = "#+SHEETS_FORMAT: bogus\n\n| A |\n|---|\n| 10000 |\n";
  const badDocOut = renderOrg(badDoc);
  assert.equal(badDocOut.diagnostics.length, 1);
  assert.equal(badDocOut.diagnostics[0].severity, "warning");
  assert.equal(badDocOut.diagnostics[0].line, 1);
  assert.ok(badDocOut.html.includes(">10000<"));

  const badTable = "#+SHEETS_FORMAT: cols:(99) currency:$\n| A |\n|---|\n| 10000 |\n";
  const badTableOut = renderOrg(badTable);
  assert.equal(badTableOut.diagnostics.length, 1);
  assert.equal(badTableOut.diagnostics[0].severity, "warning");
  assert.match(badTableOut.diagnostics[0].message, /column "99"/);
});
