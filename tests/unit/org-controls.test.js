import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { renderOrg, renderOrgWithInputs } from "../../src/formats/org/index.js";
import { loadOrgInputs } from "../../src/formats/org/inputs.js";
import { recalculateOrg } from "../../src/formats/org/engine.js";
import {
  applyControlEdit,
  controlReplacement,
  controlText,
  shiftControls,
  sliderBounds,
  sliderText,
  CONTROL_LIMITS,
} from "../../src/controls.js";
import { alignOrgTable } from "../../src/table-align.js";
import { readURL, writeURL } from "../../src/url-state.js";
import { HashBinDocuments } from "../../src/hashbin.js";

const fixture = () => readFile(new URL("../fixtures/org/controls.org", import.meta.url), "utf8");
const rows = (result) => result.tables.flatMap(({ table }) => table.rows);
const control = (result, name) => result.controls.find((item) => item.id === `org-constant:${name}`);
const set = (src, item, value) => applyControlEdit(src, item.edit, controlText(item, value));

test("control keywords are inert: results match Emacs with and without them", async () => {
  const src = await fixture(),
    reference = JSON.parse(await readFile(new URL("../fixtures/org/reference.json", import.meta.url), "utf8")),
    stripped = src.split("\n").filter((line) => !/^#\+SHEETS_CONTROL:/i.test(line)).join("\n");
  for (const profile of [undefined, "org-emacs-v1"]) {
    const result = recalculateOrg(src, { profile });
    assert.deepEqual(rows(result), reference["controls.org"]);
    assert.deepEqual(rows(result), rows(recalculateOrg(stripped, { profile })));
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.source.split("\n").filter((line) => line.startsWith("#+SHEETS_CONTROL:")).length, 4);
  }
});

test("constant controls describe kinds, labels and exact source spans", async () => {
  const result = renderOrg(await fixture());
  assert.deepEqual(result.controls.map(({ id, kind, label, value, line }) => [id, kind, label, value, line]), [
    ["org-constant:price", "slider", "Monthly price ($)", "25", 3],
    ["org-constant:annual", "checkbox", "Bill annually", "1", 4],
    ["org-constant:users", "text", "$users", "120", 5],
    ["org-constant:rate", "slider", "$rate", "0.035", 6],
  ]);
  assert.deepEqual(control(result, "price").edit, { line: 2, column: 19, length: 2, text: "25" });
  assert.deepEqual(control(result, "rate").edit, { line: 2, column: 46, length: 5, text: "0.035" });
  assert.deepEqual([control(result, "rate").min, control(result, "rate").max, control(result, "rate").step], ["0", "0.1", "0.005"]);
  assert.match(result.html, /<input type="range" data-control="org-constant:price" min="5" max="100" step="5" value="25">/);
  assert.match(result.html, /<input type="checkbox" data-control="org-constant:annual" checked>/);
  assert.match(result.html, /<input type="text" data-control="org-constant:users" value="120"[^>]*inputmode="decimal"/);
  // Controls render where they are declared, before the table.
  assert.ok(result.html.indexOf('data-control="org-constant:rate"') < result.html.indexOf('aria-label="Org table"'));
  assert.equal((result.html.match(/data-control="/g) || []).length, 4);
  assert.ok(!result.html.includes("SHEETS_CONTROL"));
});

test("writing a control changes only its value and recalculates like a hand edit", async () => {
  let src = await fixture();
  const first = renderOrg(src);
  // As in the app: spans after an edited token on the same line move with it.
  let controls = first.controls;
  const write = (name, value) => {
    const item = controls.find((entry) => entry.id === `org-constant:${name}`),
      text = controlText(item, value);
    src = applyControlEdit(src, item.edit, text);
    controls = shiftControls(controls, item.edit, text);
  };
  write("price", "47");
  assert.equal(src.split("\n")[1], "#+CONSTANTS: price=45 annual=1 users=120 rate=0.035");
  write("annual", false);
  write("users", " 1000 ");
  write("rate", "0.0349999");
  assert.equal(controls.find((entry) => entry.id === "org-constant:rate").edit.column, 47);
  const expected = (await fixture()).replace("price=25 annual=1 users=120 rate=0.035", "price=45 annual=0 users=1000 rate=0.035");
  assert.equal(src, expected);
  assert.deepEqual(rows(recalculateOrg(src)), rows(recalculateOrg(expected)));
  assert.deepEqual(rows(recalculateOrg(src))[1], ["#", "45000", "1575.00"]);
  assert.throws(() => set(src, control(first, "price"), "50"), /source changed/);
});

test("slider text snaps to the declared grid with exact decimals", () => {
  const rate = sliderBounds("0", "0.1", "0.005");
  assert.equal(sliderText(rate, "0.030000000000000002"), "0.030");
  assert.equal(sliderText(rate, "1"), "0.100");
  assert.equal(sliderText(rate, "-4"), "0.000");
  assert.equal(sliderText(sliderBounds("-10", "10", "0.5"), "-0.2"), "0.0");
  assert.equal(sliderText(sliderBounds("0", "10", "3"), "10"), "9");
  assert.equal(sliderText(sliderBounds("1", "5"), "2.6"), "3");
  for (const [args, message] of [
    [["5", "5"], /less than/],
    [["0", "1", "0"], /greater than zero/],
    [["0", "1e3"], /decimal number/],
    [["0", "2000000", "1"], /at most 1,000,000 steps/],
  ])
    assert.throws(() => sliderBounds(...args), message);
  assert.throws(() => sliderText(rate, "abc"), /number/);
});

test("text and checkbox input is validated before it reaches the source", () => {
  const src = "#+CONSTANTS: users=120 on=0\n#+SHEETS_CONTROL: users text\n#+SHEETS_CONTROL: on checkbox\n",
    result = renderOrg(src),
    users = control(result, "users");
  for (const value of ["", "12 000", "1,000", "abc", "1\n2", "9".repeat(CONTROL_LIMITS.text + 1)])
    assert.throws(() => controlText(users, value), value);
  assert.equal(controlText(control(result, "on"), true), "1");
  assert.equal(controlText(control(result, "on"), false), "0");
  assert.match(result.html, /data-control="org-constant:on">/);
});

test("invalid controls report source-line diagnostics and render nothing", () => {
  const cases = [
    ["missing slider", "#+SHEETS_CONTROL: price slider", /need a range/],
    ["unknown kind", "#+SHEETS_CONTROL: price dial", /Unsupported control kind dial/],
    ["date on number", "#+SHEETS_CONTROL: price date", /needs an Org timestamp/],
    ["range on date", "#+SHEETS_CONTROL: price date 1..2", /Date controls take no range/],
    ["field", "#+SHEETS_CONTROL: @2$1 text", /must follow its table/],
    ["shared", "#+SHEETS_CONTROL: base.price text", /Shared inputs are read-only/],
    ["shared dollar", "#+SHEETS_CONTROL: $base.price text", /Shared inputs are read-only/],
    ["undefined", "#+SHEETS_CONTROL: missing text", /No file constant \$missing/],
    ["range on text", "#+SHEETS_CONTROL: price text 0..1", /Text controls take no range/],
    ["bad option", "#+SHEETS_CONTROL: price slider 0..9 width 3", /Unexpected control option width/],
    ["open label", '#+SHEETS_CONTROL: price text label "Price', /Close the quoted label/],
    ["long label", `#+SHEETS_CONTROL: price text label "${"x".repeat(201)}"`, /limited to 200/],
    ["checkbox value", "#+SHEETS_CONTROL: price checkbox", /needs the value 0 or 1/],
    ["empty", "#+SHEETS_CONTROL:", /Use SHEETS_CONTROL/],
  ];
  for (const [name, line, message] of cases) {
    const result = renderOrg(`#+CONSTANTS: price=25\n${line}\n`);
    assert.equal(result.controls.length, 0, name);
    assert.equal(result.diagnostics.length, 1, name);
    assert.equal(result.diagnostics[0].line, 2, name);
    assert.match(result.diagnostics[0].message, message, name);
    assert.ok(!result.html.includes("data-control"), name);
  }
  const duplicate = renderOrg("#+CONSTANTS: price=25\n#+SHEETS_CONTROL: price text\n| 0 |\n#+SHEETS_CONTROL: price slider 0..9\n");
  assert.deepEqual(duplicate.controls.map(({ kind }) => kind), ["text"]);
  assert.deepEqual(duplicate.diagnostics, [
    { line: 4, message: "SHEETS_CONTROL: Duplicate control for $price; the first one is used." },
  ]);
  const outside = renderOrg("#+CONSTANTS: price=250\n#+SHEETS_CONTROL: price slider 0..100\n");
  assert.equal(outside.controls.length, 1);
  assert.deepEqual(outside.diagnostics, [
    { line: 2, severity: "warning", message: "$price = 250 is outside the slider range 0..100." },
  ]);
  const unsupported = renderOrg("#+CONSTANTS: price=a\n#+SHEETS_CONTROL: price text\n");
  assert.match(unsupported.diagnostics.at(-1).message, /not a supported numeric constant/);
  for (const kind of ["checkbox", "slider 0..10", "text"]) {
    const mismatch = renderOrg(`#+CONSTANTS: start=<2026-11-01>\n#+SHEETS_CONTROL: start ${kind}\n`);
    assert.equal(mismatch.controls.length, 0, kind);
    assert.match(mismatch.diagnostics[0].message, /is a timestamp; use a date control/, kind);
  }
});

test("date controls match Emacs, preserve bracket style and update dependent dates", async () => {
  const dateFixture = await readFile(new URL("../fixtures/org/controls-date.org", import.meta.url), "utf8"),
    reference = JSON.parse(await readFile(new URL("../fixtures/org/reference.json", import.meta.url), "utf8")),
    stripped = dateFixture.split("\n").filter((line) => !/^#\+SHEETS_CONTROL:/i.test(line)).join("\n");
  for (const profile of [undefined, "org-emacs-v1"]) {
    const result = recalculateOrg(dateFixture, { profile });
    assert.deepEqual(rows(result), reference["controls-date.org"]);
    assert.deepEqual(rows(result), rows(recalculateOrg(stripped, { profile })));
    assert.deepEqual(result.diagnostics, []);
  }

  let src = dateFixture;
  const first = renderOrg(src);
  assert.deepEqual(
    first.controls.map(({ id, kind, label, value, prefix, suffix }) => [id, kind, label, value, prefix, suffix]),
    [
      ["org-constant:start", "date", "Launch date", "2026-11-01", "<", ">"],
      ["org-constant:review", "date", "Review date", "2026-11-15", "[", "]"],
      ["org-constant:sprint", "slider", "Sprint length (days)", "14", undefined, undefined],
    ],
  );
  assert.match(first.html, /<input type="date" data-control="org-constant:start" value="2026-11-01">/);
  assert.match(first.html, /<input type="date" data-control="org-constant:review" value="2026-11-15">/);

  let controls = first.controls;
  const write = (name, value) => {
    const item = controls.find((entry) => entry.id === `org-constant:${name}`),
      text = controlText(item, value);
    src = applyControlEdit(src, item.edit, text);
    controls = shiftControls(controls, item.edit, text);
  };
  write("start", "2026-12-01");
  assert.equal(src.split("\n")[1], "#+CONSTANTS: start=<2026-12-01> review=[2026-11-15] sprint=14");
  assert.equal(controls.find((c) => c.id === "org-constant:start").value, "2026-12-01");
  assert.deepEqual(rows(recalculateOrg(src)), [
    ["Milestone", "Date", "Days from launch"],
    ["Launch", "[2026-12-01 Tue]", "0"],
    ["Sprint 1", "[2026-12-15 Tue]", "14"],
    ["Review", "[2026-11-15 Sun]", "-16"],
  ]);

  write("review", "2026-12-20");
  assert.equal(src.split("\n")[1], "#+CONSTANTS: start=<2026-12-01> review=[2026-12-20] sprint=14");
  assert.deepEqual(rows(recalculateOrg(src))[3], ["Review", "[2026-12-20 Sun]", "19"]);

  // Date serializer computes consistent proleptic Gregorian weekdays when requested.
  assert.equal(controlText({ kind: "date", prefix: "<", suffix: ">", weekday: true }, "2024-02-29"), "<2024-02-29 Thu>");
  assert.equal(controlText({ kind: "date", prefix: "[", suffix: "]", weekday: true }, "1900-02-28"), "[1900-02-28 Wed]");
  assert.equal(controlText({ kind: "date", prefix: "[", suffix: "]", weekday: true }, "0001-01-01"), "[0001-01-01 Mon]");
  for (const bad of ["", "2026-02-29", "2026-13-01", "2026-00-10", "0000-01-01", "2026/11/01", "abc"])
    assert.throws(() => controlText(first.controls[0], bad), /valid date/, bad);

  // BOM/CRLF, URL and HashBin round-trips preserve updated date constants.
  const crlf = "﻿" + dateFixture.replaceAll("\n", "\r\n"),
    crlfNext = set(crlf, control(renderOrg(crlf), "start"), "2026-12-01");
  assert.equal(crlfNext, crlf.replace("start=<2026-11-01>", "start=<2026-12-01>"));
  assert.equal(readURL(writeURL("https://curtcox.github.io/sheets/", { src, format: "org" })).src, src);
  const saved = HashBinDocuments.parse(HashBinDocuments.serialize({ src, type: "org", view: "preview" }));
  assert.equal(saved.src, src);
  assert.equal(control(renderOrg(saved.src), "start").value, "2026-12-01");
  assert.equal(control(renderOrg(saved.src), "review").value, "2026-12-20");
});

test("table field controls match Emacs, style inputs inline, realign only their table and validate edits", async () => {
  const fieldFixture = await readFile(new URL("../fixtures/org/controls-fields.org", import.meta.url), "utf8"),
    reference = JSON.parse(await readFile(new URL("../fixtures/org/reference.json", import.meta.url), "utf8")),
    stripped = fieldFixture.split("\n").filter((line) => !/^#\+SHEETS_CONTROL:/i.test(line)).join("\n");
  for (const profile of [undefined, "org-emacs-v1"]) {
    const result = recalculateOrg(fieldFixture, { profile });
    assert.deepEqual(rows(result), reference["controls-fields.org"]);
    assert.deepEqual(rows(result), rows(recalculateOrg(stripped, { profile })));
    assert.deepEqual(result.diagnostics, []);
  }

  let src = fieldFixture;
  const first = renderOrg(src);
  assert.deepEqual(
    first.controls.map(({ id, kind, label, value }) => [id, kind, label, value]),
    [
      ["org-field:1:2:2", "slider", "Pro users", "120"],
      ["org-field:1:2:3", "text", "Pro, Price", "25"],
      ["org-field:1:3:3", "text", "Starter, Price", "10"],
      ["org-field:1:2:4", "checkbox", "Pro annual", "1"],
      ["org-field:1:2:5", "date", "Pro launch", "2026-11-01"],
      ["org-field:1:3:1", "text", "Second tier", "Starter"],
      ["org-field:2:3:3", "slider", "$base", "20"],
      ["org-field:2:4:4", "text", "Plus, Unit", "30"],
    ],
  );
  assert.equal((first.html.match(/org-input-cell/g) || []).length, 8);
  assert.equal((first.html.match(/data-control="/g) || []).length, 8);
  assert.ok(!first.html.includes("SHEETS_CONTROL"));
  assert.match(first.html, /<td class="org-right org-input-cell"><span class="org-cell-slider"><input class="org-cell-input" type="range" data-control="org-field:1:2:2"/);
  assert.match(first.html, /<td class="org-left org-input-cell"><input class="org-cell-input" type="date" data-control="org-field:1:2:5" value="2026-11-01"/);

  // Validation: numeric text cells require decimal numbers; non-numeric cells allow spaces but forbid |.
  const numericCell = first.controls.find((c) => c.id === "org-field:1:2:3"),
    textCell = first.controls.find((c) => c.id === "org-field:1:3:1");
  assert.throws(() => controlText(numericCell, "abc"), /decimal number/);
  assert.throws(() => controlText(numericCell, "10|20"), /decimal number/);
  assert.equal(controlText(textCell, "Enterprise Plan"), "Enterprise Plan");
  assert.throws(() => controlText(textCell, "Pro|Max"), /cannot contain \|/);

  // Sequential edits across both tables shift cleanly and realign only the edited table.
  let controls = first.controls;
  const writeField = (id, value) => {
    const item = controls.find((entry) => entry.id === id),
      val = controlText(item, value),
      rep = controlReplacement(item, val);
    src = applyControlEdit(src, item.edit, rep);
    controls = shiftControls(controls, item.edit, rep, val);
  };
  const table2Before = src.slice(src.indexOf("| ! |"));
  writeField("org-field:1:2:2", "950");
  writeField("org-field:1:2:3", "1250.5");
  writeField("org-field:1:2:4", false);
  writeField("org-field:1:2:5", "2026-12-01");
  writeField("org-field:1:3:1", "Enterprise Plan");
  // Table 2 bytes were not touched by edits to Table 1.
  assert.equal(src.slice(src.indexOf("| ! |")), table2Before);
  assert.ok(src.includes("| Pro             |   950 | 1250.5 |      0 | <2026-12-01 Tue> |       0 |           0 |"));
  assert.ok(src.includes("| Enterprise Plan |    50 |     10 |      0 | [2026-11-15 Sun] |       0 |           0 |"));
  writeField("org-field:2:3:3", "125");
  writeField("org-field:2:4:4", "45.5");
  const recalculated = recalculateOrg(src);
  assert.deepEqual(recalculated.diagnostics, []);
  assert.deepEqual(recalculated.tables[0].table.rows[1], [
    "Pro", "950", "1250.5", "0", "<2026-12-01 Tue>", "1187975.", "[2026-12-31 Thu]",
  ]);
  assert.deepEqual(recalculated.tables[1].table.rows[2], ["#", "Team", "125", "15", "1875"]);
  assert.deepEqual(recalculated.tables[1].table.rows[3], ["#", "Plus", "10", "45.5", "455."]);

  // Alignment matches Emacs org-table-align (indentation, cookies, center odd slack, column fraction).
  assert.deepEqual(
    alignOrgTable({
      indent: "  ",
      columns: 3,
      layout: [0, null, 1, 2],
      hlines: [1],
      rows: [
        ["<c>", "<r>", "<l>"],
        ["a", "1", "2"],
        ["abcd", "12345", "12345"],
      ],
    }),
    [
      "  | <c>  |   <r> | <l>   |",
      "  |------+-------+-------|",
      "  |  a   |     1 | 2     |",
      "  | abcd | 12345 | 12345 |",
    ],
  );

  // BOM/CRLF, URL and HashBin round-trip preserve realigned table edits.
  const crlf = "﻿" + fieldFixture.replaceAll("\n", "\r\n"),
    crlfFirst = renderOrg(crlf),
    item = crlfFirst.controls.find((c) => c.id === "org-field:1:2:2"),
    val = controlText(item, "200"),
    rep = controlReplacement(item, val),
    crlfNext = applyControlEdit(crlf, item.edit, rep);
  assert.ok(crlfNext.startsWith("﻿#+TITLE:"));
  assert.ok(crlfNext.includes("| Pro     |   200 |    25 |\r\n") || crlfNext.includes("| Pro     |   200 |    25 |      1 | <2026-11-01 Sun> |       0 |           0 |\r\n"));
  assert.equal(readURL(writeURL("https://curtcox.github.io/sheets/", { src, format: "org" })).src, src);
  const saved = HashBinDocuments.parse(HashBinDocuments.serialize({ src, type: "org", view: "preview" }));
  assert.equal(saved.src, src);
});

test("invalid field controls report source-line diagnostics and protect formulas and special rows", () => {
  const baseTable = "| ! | Item | Qty | Total |\n|---+------+-----+-------|\n| _ |      | q   |       |\n| # | Box  |  10 |     0 |\n| # | Bag  |  20 |     0 |\n#+TBLFM: $4=$3*2\n";
  const cases = [
    ["formula target", "#+SHEETS_CONTROL: @4$4 text", /assigned by a formula/],
    ["formula in range", "#+SHEETS_CONTROL: @4$3..@4$4 text", /assigned by a formula/],
    ["non-text range", "#+SHEETS_CONTROL: @4$3..@5$3 slider 0..50", /Range controls only support the text kind/],
    ["unknown column", "#+SHEETS_CONTROL: @4$Missing text", /Unknown column name \$Missing/],
    ["column as field", "#+SHEETS_CONTROL: $Qty text", /is a column name; use @row\$Qty/],
    ["unknown field", "#+SHEETS_CONTROL: $nope text", /Unknown named table field \$nope/],
    ["out of range", "#+SHEETS_CONTROL: @9$3 text", /outside the table/],
    ["relative ref", "#+SHEETS_CONTROL: @+1$3 text", /absolute cell address/],
    ["special row", "#+SHEETS_CONTROL: @1$3 text", /special Org table row/],
    ["marker col", "#+SHEETS_CONTROL: @4$1 text", /marker column/],
    ["date on number", "#+SHEETS_CONTROL: @4$3 date", /needs an Org timestamp/],
    ["checkbox bad", "#+SHEETS_CONTROL: @4$3 checkbox", /needs the value 0 or 1/],
    ["slider on text", "#+SHEETS_CONTROL: @4$2 slider 0..10", /needs a numeric cell value/],
  ];
  for (const [name, line, pattern] of cases) {
    const result = renderOrg(`${baseTable}${line}\n`);
    assert.equal(result.controls.length, 0, name);
    assert.equal(result.diagnostics.length, 1, name);
    assert.equal(result.diagnostics[0].line, 7, name);
    assert.match(result.diagnostics[0].message, pattern, name);
  }
  const detached = renderOrg(`${baseTable}\n#+SHEETS_CONTROL: @4$3 text\n`);
  assert.match(detached.diagnostics[0].message, /must follow its table/);
  const dupNamed = renderOrg(`${baseTable}#+SHEETS_CONTROL: $q text\n#+SHEETS_CONTROL: @3$3 text\n`);
  assert.equal(dupNamed.controls.length, 1);
  assert.match(dupNamed.diagnostics[0].message, /Duplicate control for @3\$3/);
  const cookie = renderOrg("| A | B |\n| <l> | <r> |\n| 1 | 2 |\n#+SHEETS_CONTROL: @2$1 text\n");
  assert.match(cookie.diagnostics[0].message, /alignment cookie row/);
  const constHint = renderOrg("#+CONSTANTS: rate=5\n| A |\n| 1 |\n#+SHEETS_CONTROL: $rate text\n");
  assert.match(constHint.diagnostics[0].message, /omit \$ to control file constant \$rate/);
});

test("controls obey AST ownership, last-declaration precedence and the control limit", () => {
  for (const kind of ["SRC org", "EXAMPLE", "EXPORT html", "COMMENT"]) {
    const src = `#+CONSTANTS: price=1\n#+BEGIN_${kind}\n#+SHEETS_CONTROL: price text\n#+END_${kind.split(" ")[0]}\n`;
    assert.deepEqual(renderOrg(src).controls, [], kind);
  }
  const later = renderOrg("#+CONSTANTS: price=1 price=2\n#+sheets_control: price TEXT\n#+CONSTANTS: price=3\n");
  assert.deepEqual(control(later, "price").edit, { line: 3, column: 19, length: 1, text: "3" });
  const names = Array.from({ length: CONTROL_LIMITS.controls + 1 }, (_, i) => `c${i}`),
    many = renderOrg(`#+CONSTANTS: ${names.map((name) => `${name}=1`).join(" ")}\n${names.map((name) => `#+SHEETS_CONTROL: ${name} checkbox`).join("\n")}\n`);
  assert.equal(many.controls.length, CONTROL_LIMITS.controls);
  assert.match(many.diagnostics.at(-1).message, /at most 64 controls/);
});

test("labels and values are escaped, and BOM/CRLF sources keep exact edit offsets", () => {
  const hostile = renderOrg('#+CONSTANTS: x=1\n#+SHEETS_CONTROL: x checkbox label "<img src=x onerror=alert(1)>"\n');
  assert.ok(hostile.html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  const src = "﻿#+CONSTANTS: price=25\r\n#+SHEETS_CONTROL: price slider 0..100\r\n| 0 |\r\n#+TBLFM: $1=$price*2\r\n",
    result = renderOrg(src),
    next = set(src, control(result, "price"), "60");
  assert.equal(next, src.replace("price=25", "price=60"));
  assert.deepEqual(rows(recalculateOrg(next)), [["120"]]);
});

test("control values are ordinary source, so links and saved documents keep the scenario", async () => {
  const src = set(await fixture(), control(renderOrg(await fixture()), "price"), "80");
  assert.equal(readURL(writeURL("https://curtcox.github.io/sheets/", { src, format: "org" })).src, src);
  const saved = HashBinDocuments.parse(HashBinDocuments.serialize({ src, type: "org", view: "preview" }));
  assert.equal(saved.src, src);
  assert.equal(control(renderOrg(saved.src), "price").value, "80");
});

test("gallery what-if models answer the questions their prose poses", async () => {
  const example = (name) => readFile(new URL(`../../examples/org/${name}.org`, import.meta.url), "utf8");
  // Move controls exactly as the preview does, then read labelled result rows.
  const scenario = async (src, values = {}) => {
    let controls = renderOrg(src).controls;
    for (const [name, value] of Object.entries(values)) {
      const item = controls.find((entry) => entry.id === `org-constant:${name}`),
        text = controlText(item, value);
      src = applyControlEdit(src, item.edit, text);
      controls = shiftControls(controls, item.edit, text);
    }
    const result = recalculateOrg(src, { inputs: await loadOrgInputs(src) });
    assert.deepEqual(result.diagnostics, []);
    return (label, column = 1) => Number(rows(result).find((row) => row[0] === label)[column]);
  };
  for (const name of ["what-if", "mortgage", "hire"]) {
    const kinds = renderOrg(await example(name)).controls.map(({ kind }) => kind);
    assert.deepEqual(new Set(kinds), new Set(["slider", "checkbox", "text"]), name);
  }

  const billing = await example("what-if"), lead = "Annual minus monthly";
  assert.ok((await scenario(billing, { churn: "3" }))(lead) < 0);
  assert.ok((await scenario(billing, { churn: "3.5" }))(lead) > 0);
  assert.ok((await scenario(billing, { free: false }))(lead) > 0);
  assert.equal((await scenario(billing, { users: "800" }))("Annual, paid up front"), 2 * (await scenario(billing))("Annual, paid up front"));

  const house = await example("mortgage"), base = await scenario(house), pmi = "Mortgage insurance (under 20% down)";
  assert.ok(base(pmi) > 0);
  assert.equal((await scenario(house, { down: "20" }))(pmi), 0);
  const shorter = await scenario(house, { years: "15" });
  assert.ok(Math.abs(shorter("Monthly payment") - base("Monthly payment") - 970) < 5);
  assert.ok(shorter("Total interest") < base("Total interest") / 2);
  const quote = await scenario(house, { escrow: false });
  assert.equal(quote("Property tax") + quote("Home insurance"), 0);
  assert.equal(base("0", 2), base("Principal and interest"));

  const hire = await example("hire");
  assert.match((await renderOrgWithInputs(hire)).html, /Shared inputs/);
  const ratio = async (values) => {
    const at = await scenario(hire, values);
    return at("Total", 1) / at("Total", 2);
  };
  assert.ok((await ratio({ start: "11" })) > (await ratio({ start: "1" })));
  assert.ok((await ratio({ agency: false })) < (await ratio({})));
  const even = (await scenario(hire))("Break-even contractor rate ($ an hour)"),
    year = await scenario(hire, { hourly: String(even) });
  // The rate is rounded to cents: within half a cent over 30 hours for 46 weeks.
  assert.ok(Math.abs(year("Contractor at this rate and these hours") - year("Employee pay, benefits and tax")) <= 30 * 46 * 0.005);
});

test("results with controls stay plain data, so exports and workers can copy them", async () => {
  const src = "| A | B |\n|---+---|\n| 1 | 2 |\n#+TBLFM: $2=$1*2\n#+SHEETS_CONTROL: @2$1 text\n",
    { signal, ...result } = await (await import("../../src/formats/registry.js")).loadFormat("org").then((org) => org.render(src));
  assert.equal(result.controls.length, 1);
  assert.deepEqual(structuredClone(result).controls, result.controls);
});
