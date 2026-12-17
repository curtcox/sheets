import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { recalculateOrg } from "../../src/formats/org/engine.js";
import { ORG_EMACS } from "../../src/compatibility-profiles.js";
import {
  calcDayFromCivil,
  civilFromCalcDay,
  parseOrgTimestamp,
} from "../../src/formats/org/calc-date.js";

test("proleptic Gregorian Calc day numbers round-trip across leap years and century boundaries", () => {
  for (const [y, m, d, weekday] of [
    [1, 1, 1, "Mon"],
    [1900, 2, 28, "Wed"],
    [1900, 3, 1, "Thu"],
    [1970, 1, 1, "Thu"],
    [2000, 2, 29, "Tue"],
    [2024, 2, 29, "Thu"],
    [2026, 11, 1, "Sun"],
    [9999, 12, 31, "Fri"],
  ]) {
    const day = calcDayFromCivil(y, m, d);
    assert.deepEqual(civilFromCalcDay(day), { y, m, d, weekday });
  }
  assert.equal(calcDayFromCivil(1900, 3, 1) - calcDayFromCivil(1900, 2, 28), 1);
  assert.equal(calcDayFromCivil(2000, 3, 1) - calcDayFromCivil(2000, 2, 28), 2);
  assert.equal(parseOrgTimestamp("<2026-02-30>"), null);
  assert.equal(parseOrgTimestamp("<2026-11-01]"), null);
  assert.equal(parseOrgTimestamp("<2026-11-01 25:00>"), null);
});

test("dates.org and durations.org match committed Emacs 31.1 references in both calculation modes", async () => {
  const reference = JSON.parse(
    await readFile(new URL("../fixtures/org/reference.json", import.meta.url), "utf8"),
  );
  for (const file of ["dates.org", "durations.org"]) {
    const src = await readFile(new URL(`../fixtures/org/${file}`, import.meta.url), "utf8");
    for (const profile of [undefined, ORG_EMACS]) {
      const result = recalculateOrg(src, { profile });
      assert.deepEqual(result.diagnostics, [], `${file} (${profile || "legacy"})`);
      const rows = result.tables.flatMap(({ table }) => table.rows);
      assert.deepEqual(rows, reference[file], `${file} (${profile || "legacy"})`);
    }
  }
});

// Emacs 31.1 floors fractional seconds in format-seconds; Emacs 29 (Ubuntu's, used by
// the CI oracle) rounds them. durations.org avoids halves that the two print differently.
test("duration modes truncate fractional seconds as Emacs 31.1 does", () => {
  for (const [seconds, expected] of [
    ["3661.9", "00:30:30"],
    ["-3661.9", "-00:30:30"],
  ]) {
    const result = recalculateOrg(`| ${seconds} | 0 |\n#+TBLFM: $2=$1/2;T`);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.tables[0].table.rows[0][1], expected);
  }
});

test("unsupported date arithmetic, comparisons, range bounds and duration combinations are diagnosed", () => {
  const run = (cellA, cellB, formula) =>
    recalculateOrg(`| ${cellA} | ${cellB} | keep |\n#+TBLFM: @1$3=${formula}`);

  for (const [a, b, formula, pattern] of [
    ["<2026-11-01 Sun>", "<2026-11-02 Mon>", "$1+$2", /Adding two dates/],
    ["<2026-11-01 Sun>", "2", "$1*$2", /does not accept a date/],
    ["<2026-11-01 Sun>", "2", "$2-$1", /Subtracting a date from a number/],
    ["<2026-11-01 Sun>", "0", "-$1", /Negating a date/],
    ["<2026-11-01 Sun>", "5", "$1<$2", /compare a date with a number/],
    ["<9999-12-31 Fri>", "2", "$1+$2", /outside the supported Org timestamp range/],
    ["<2026-11-01 Sun>", "1", "$1+$2;%.2f", /Cannot apply printf or duration/],
    ["1:30", "0:30", "$1+$2;T%.2f", /cannot be combined with a printf/],
  ]) {
    const result = run(a, b, formula);
    assert.equal(result.diagnostics.length, 1, formula);
    assert.match(result.diagnostics[0].message, pattern, formula);
    assert.equal(result.tables[0].table.rows[0][2], "keep", formula);
  }
});
