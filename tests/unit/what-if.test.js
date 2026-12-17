import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import init, { Numbat, FormatType } from "../../vendor/numbat@1.24.0/numbat_wasm.js";
import { renderOrg, orgWhatIf } from "../../src/formats/org/index.js";
import { recalculateOrg } from "../../src/formats/org/engine.js";
import { evaluateNumbat, evaluateNumbatWhatIf } from "../../src/formats/numbat/engine.js";
import { applyAssignments, evaluateScenarios, evaluateSweep, sweepPoints, WHATIF_LIMITS } from "../../src/what-if.js";
import { loadFormat } from "../../src/formats/registry.js";

await init({
  module_or_path: await readFile(
    new URL("../../vendor/numbat@1.24.0/numbat_wasm_bg.wasm", import.meta.url),
  ),
});

const orgFixture = () => readFile(new URL("../fixtures/org/what-if.org", import.meta.url), "utf8");
const rows = (result) => result.tables.flatMap(({ table }) => table.rows);

test("Org watches and scenarios are inert in Emacs and comparison matches applying each scenario", async () => {
  const src = await orgFixture(),
    reference = JSON.parse(await readFile(new URL("../fixtures/org/reference.json", import.meta.url), "utf8")),
    stripped = src
      .split("\n")
      .filter((line) => !/^#\+SHEETS_(?:CONTROL|WATCH|SCENARIO):/i.test(line))
      .join("\n");
  for (const profile of [undefined, "org-emacs-v1"]) {
    const recalc = recalculateOrg(src, { profile });
    assert.deepEqual(rows(recalc), reference["what-if.org"]);
    assert.deepEqual(rows(recalc), rows(recalculateOrg(stripped, { profile })));
    assert.deepEqual(recalc.diagnostics, []);
  }

  const rendered = renderOrg(src);
  assert.deepEqual(rendered.diagnostics, []);
  assert.deepEqual(rendered.watches.map((w) => w.name), ["revenue", "reserve"]);
  assert.deepEqual(rendered.scenarios.map((s) => s.name), ["Low", "High"]);
  assert.equal(rendered.comparison.columns.length, 3);
  assert.equal(rendered.comparison.columns[0].values.revenue.raw, "36000");
  assert.equal(rendered.comparison.columns[0].values.reserve.raw, "3600.00");

  // Every scenario column must equal applying that scenario to source and rendering normally.
  for (const scenario of rendered.scenarios) {
    const applied = applyAssignments(src, rendered.controls, scenario.assignments),
      direct = renderOrg(applied.src),
      viaWhatIf = await orgWhatIf.evaluate(src, scenario.assignments, rendered.watches),
      col = rendered.comparison.columns.find((c) => c.name === scenario.name);
    assert.deepEqual(col.values, direct.comparison.columns[0].values, scenario.name);
    assert.deepEqual(viaWhatIf.values, col.values, scenario.name);
    assert.equal(viaWhatIf.src, applied.src, scenario.name);
  }
  assert.equal(rendered.comparison.columns[1].values.revenue.raw, "5000");
  assert.equal(rendered.comparison.columns[1].values.reserve.raw, "500.00");
  assert.equal(rendered.comparison.columns[2].values.revenue.raw, "96000");
  assert.equal(rendered.comparison.columns[2].values.reserve.raw, "9600.00");
  assert.match(rendered.html, /data-action="apply-scenario" data-scenario="Low"/);
  assert.match(rendered.html, /<table class="sheet-comparison">/);
});

test("Org scenarios also support table-field controls, quoted names, named tables and display formats", async () => {
  const src = [
    "#+SHEETS_FORMAT: group",
    "#+NAME: plan",
    "| Tier | Users | Price | Revenue |",
    "|------+-------+-------+---------|",
    "| Pro  |   120 |    25 |       0 |",
    "#+TBLFM: $4=$2*$3*12",
    "#+SHEETS_CONTROL: @2$2 slider 0..1000 step 10",
    "#+SHEETS_CONTROL: @2$3 text",
    "#+SHEETS_WATCH: rev=plan:@2$4",
    '#+SHEETS_SCENARIO: "Big deal" @2$2=500 @2$3=40',
  ].join("\n") + "\n";
  const rendered = renderOrg(src);
  assert.deepEqual(rendered.diagnostics, []);
  assert.equal(rendered.comparison.columns[0].values.rev.raw, "36000");
  assert.equal(rendered.comparison.columns[0].values.rev.display, "36,000");
  assert.equal(rendered.comparison.columns[1].values.rev.raw, "240000");
  assert.equal(rendered.comparison.columns[1].values.rev.display, "240,000");
  const applied = applyAssignments(src, rendered.controls, rendered.scenarios[0].assignments);
  assert.equal(renderOrg(applied.src).comparison.columns[0].values.rev.raw, "240000");
});

test("Numbat #: watch and #: scenario are inert and match applying each scenario", async () => {
  const src = [
    'let distance = 120 km #: slider 500 m .. 300 km step 500 m label "Distance"',
    'let highway = true #: checkbox label "Highway"',
    "let speed = if highway then 100 km/h else 60 km/h",
    "let duration = distance / speed -> h",
    "#: watch duration speed",
    "#: scenario Short distance=500 m highway=true",
    '#: scenario "Long local" distance=240 km highway=false',
  ].join("\n") + "\n";
  const stripped = src.replace(/(?:^|\s)#:[^\n]*/gm, "");
  const runRaw = (code) => {
    const ctx = Numbat.new(true, true, FormatType.Html);
    try {
      const r = ctx.interpret(code);
      try {
        assert.equal(r.is_error, false);
        return r.output;
      } finally {
        r.free();
      }
    } finally {
      ctx.free();
    }
  };
  assert.equal(runRaw(src), runRaw(stripped));

  const rendered = evaluateNumbat(src);
  assert.deepEqual(rendered.diagnostics, []);
  assert.deepEqual(rendered.watches.map((w) => w.name), ["duration", "speed"]);
  assert.deepEqual(rendered.scenarios.map((s) => s.name), ["Short", "Long local"]);
  assert.equal(rendered.comparison.columns[0].values.duration.display, "1.2 h");
  assert.equal(rendered.comparison.columns[1].values.duration.display, "0.005 h");
  assert.equal(rendered.comparison.columns[2].values.duration.display, "4 h");
  assert.equal(rendered.comparison.columns[2].values.speed.display, "60 km/h");

  for (const scenario of rendered.scenarios) {
    const applied = applyAssignments(src, rendered.controls, scenario.assignments),
      direct = evaluateNumbat(applied.src),
      viaWhatIf = evaluateNumbatWhatIf(src, scenario.assignments, rendered.watches),
      col = rendered.comparison.columns.find((c) => c.name === scenario.name);
    assert.deepEqual(col.values, direct.comparison.columns[0].values, scenario.name);
    assert.deepEqual(viaWhatIf.values, col.values, scenario.name);
    assert.equal(viaWhatIf.src, applied.src, scenario.name);
  }
});

test("what-if evaluation enforces limits, cancellation and deadlines, and plugins expose whatIf", async () => {
  const orgPlugin = await loadFormat("org"),
    numbatPlugin = await loadFormat("numbat"),
    gfmPlugin = await loadFormat("gfm");
  assert.equal(typeof orgPlugin.whatIf?.evaluate, "function");
  assert.equal(typeof numbatPlugin.whatIf?.evaluate, "function");
  assert.equal(gfmPlugin.whatIf, undefined);

  // AbortSignal cancellation stops scenario evaluation immediately.
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    evaluateScenarios(await orgFixture(), {
      watches: [{ name: "revenue" }],
      scenarios: [{ name: "Low", assignments: [] }],
      evaluate: orgWhatIf.evaluate,
      signal: ac.signal,
    }),
    /cancelled|AbortError/i,
  );
  await assert.rejects(
    orgWhatIf.evaluate(await orgFixture(), [], [], { signal: ac.signal }),
    /AbortError/,
  );

  // Mid-loop cancellation aborts before the second scenario runs.
  let calls = 0;
  const mid = new AbortController();
  await assert.rejects(
    evaluateScenarios("x", {
      watches: [{ name: "v" }],
      scenarios: [
        { name: "A", assignments: [] },
        { name: "B", assignments: [] },
      ],
      signal: mid.signal,
      evaluate: async () => {
        calls++;
        if (calls === 2) mid.abort();
        return { values: { v: { raw: "1", display: "1", number: 1 } }, diagnostics: [] };
      },
    }),
    /AbortError/,
  );
  assert.equal(calls, 2);

  // Exceeding maxScenarios and deadline fail cleanly.
  const tooMany = Array.from({ length: WHATIF_LIMITS.scenarios + 1 }, (_, i) => ({
    name: `S${i}`,
    assignments: [],
  }));
  await assert.rejects(
    evaluateScenarios("x", { scenarios: tooMany, evaluate: async () => ({ values: {} }) }),
    /At most 8 scenarios/,
  );
  await assert.rejects(
    evaluateScenarios("x", {
      scenarios: [{ name: "Slow", assignments: [] }],
      deadlineMs: -1,
      evaluate: async () => ({ values: {} }),
    }),
    /time limit/,
  );
});

test("invalid Org and Numbat watches and scenarios report line diagnostics and enforce limits", () => {
  const orgMany = [
    "#+CONSTANTS: p=10",
    "#+SHEETS_CONTROL: p slider 1..100",
    ...Array.from({ length: WHATIF_LIMITS.scenarios + 1 }, (_, i) => `#+SHEETS_SCENARIO: S${i} p=${i + 1}`),
  ].join("\n") + "\n";
  const orgLim = renderOrg(orgMany);
  assert.equal(orgLim.scenarios.length, WHATIF_LIMITS.scenarios);
  assert.match(orgLim.diagnostics.at(-1).message, /at most 8 scenarios/);

  const orgBad = renderOrg(
    "#+CONSTANTS: p=10\n#+SHEETS_CONTROL: p slider 1..100\n#+SHEETS_WATCH: bad=@1$1\n#+SHEETS_SCENARIO: Bad missing=5\n",
  );
  assert.equal(orgBad.diagnostics.length, 2);
  assert.match(orgBad.diagnostics[0].message, /no table/);
  assert.match(orgBad.diagnostics[1].message, /No control declared/);

  const nbtBad = evaluateNumbat(
    "let dist = 10 km #: slider 1 km .. 50 km\n#: watch missing_var\n#: scenario Bad dist=5 s\n",
  );
  assert.equal(nbtBad.watches.length, 0);
  assert.equal(nbtBad.scenarios.length, 0);
  assert.ok(nbtBad.diagnostics.some((d) => /Cannot watch missing_var/.test(d.message)));
  assert.ok(nbtBad.diagnostics.some((d) => /Incompatible value "5 s"/.test(d.message)));
});

test("Org declarative sweeps match separate renders per point, draw SVG line charts and honor nochart", () => {
  const src = [
    "#+CONSTANTS: price=25 users=120",
    '#+SHEETS_CONTROL: price slider 10..50 step 10 label "Price ($)"',
    "| Revenue | Margin |",
    "|---------+--------|",
    "|       0 |      0 |",
    "#+TBLFM: @2$1=$price*$users::@2$2=$price*$users*0.25;%.2f",
    "#+SHEETS_WATCH: revenue=@2$1 margin=@2$2",
    '#+SHEETS_SWEEP: price 10..50 step 10 watch revenue margin label "Price sensitivity"',
  ].join("\n") + "\n";
  const rendered = renderOrg(src);
  assert.deepEqual(rendered.diagnostics, []);
  assert.equal(rendered.sweepResults.length, 1);
  const sweepRes = rendered.sweepResults[0];
  assert.deepEqual(sweepRes.rows.map((r) => r.input), ["10", "20", "30", "40", "50"]);
  for (const row of sweepRes.rows) {
    const separate = renderOrg(
      applyAssignments(src, rendered.controls, [{ controlId: "org-constant:price", value: row.input }]).src,
    );
    assert.deepEqual(row.values, separate.comparison.columns[0].values, row.input);
  }
  assert.match(rendered.html, /<svg class="chart-svg chart-kind-line"/);
  assert.match(rendered.html, /<table class="sheet-comparison sheet-sweep-table">/);

  const noChart = renderOrg(src.replace('label "Price sensitivity"', "nochart"));
  assert.deepEqual(noChart.diagnostics, []);
  assert.ok(!noChart.html.includes("<svg"));
  assert.match(noChart.html, /sheet-sweep-table/);
});

test("Numbat #: sweep converts unit bounds via pinned interpreter and matches separate renders", () => {
  const src = [
    'let distance = 100 km #: slider 50 km .. 250 km step 50 km label "Distance"',
    "let speed = 100 km/h",
    "let duration = distance / speed -> h",
    "#: watch duration",
    "#: sweep distance 50000 m .. 200 km step 50 km watch duration",
  ].join("\n") + "\n";
  const rendered = evaluateNumbat(src);
  assert.deepEqual(rendered.diagnostics, []);
  assert.equal(rendered.sweepResults.length, 1);
  const sweepRes = rendered.sweepResults[0];
  assert.deepEqual(sweepRes.rows.map((r) => r.inputDisplay), ["50 km", "100 km", "150 km", "200 km"]);
  for (const row of sweepRes.rows) {
    const separate = evaluateNumbat(
      applyAssignments(src, rendered.controls, [{ controlId: "numbat:distance", value: row.input }]).src,
    );
    assert.deepEqual(row.values, separate.comparison.columns[0].values, row.inputDisplay);
  }
  assert.match(rendered.html, /<svg class="chart-svg chart-kind-line"/);
  assert.match(rendered.html, /sheet-sweep-table/);
});

test("sweeps enforce the 200-point limit, deadline, cancellation and validation diagnostics", async () => {
  assert.throws(() => sweepPoints({ min: "0", max: "200", step: "1" }), /at most 200 points/);
  assert.equal(sweepPoints({ min: "0", max: "199", step: "1" }).length, 200);
  assert.deepEqual(
    sweepPoints({ min: "0", max: "0.1", step: "0.025" }).map((p) => p.value),
    ["0.000", "0.025", "0.050", "0.075", "0.100"],
  );

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    evaluateSweep("x", {
      sweep: { controlId: "c", min: "1", max: "5", step: "1", watches: ["w"], inputLabel: "c" },
      watches: [{ name: "w" }],
      evaluate: async () => ({ values: { w: { raw: "1", display: "1", number: 1 } } }),
      signal: ac.signal,
    }),
    /cancelled|AbortError/i,
  );
  await assert.rejects(
    evaluateSweep("x", {
      sweep: { controlId: "c", min: "1", max: "5", step: "1", watches: ["w"], inputLabel: "c" },
      watches: [{ name: "w" }],
      deadlineMs: -1,
      evaluate: async () => ({ values: { w: { raw: "1", display: "1", number: 1 } } }),
    }),
    /time limit/,
  );

  const orgOver = renderOrg(
    "#+CONSTANTS: p=10\n#+SHEETS_CONTROL: p slider 0..500\n| 0 |\n#+TBLFM: @1$1=$p\n#+SHEETS_WATCH: out=@1$1\n#+SHEETS_SWEEP: p 0..300 step 1 watch out\n",
  );
  assert.equal(orgOver.sweeps.length, 0);
  assert.match(orgOver.diagnostics[0].message, /at most 200 points/);

  const orgCheckbox = renderOrg(
    "#+CONSTANTS: flag=1\n#+SHEETS_CONTROL: flag checkbox\n| 0 |\n#+TBLFM: @1$1=$flag\n#+SHEETS_WATCH: out=@1$1\n#+SHEETS_SWEEP: flag 0..1 watch out\n",
  );
  assert.match(orgCheckbox.diagnostics[0].message, /must be a slider or numeric text control/);

  const nbtBadUnit = evaluateNumbat(
    "let dist = 10 km #: slider 1 km .. 50 km\n#: watch dist\n#: sweep dist 1 s .. 10 s watch dist\n",
  );
  assert.equal(nbtBadUnit.sweeps.length, 0);
  assert.ok(nbtBadUnit.diagnostics.some((d) => /Incompatible sweep minimum/.test(d.message)));
});
