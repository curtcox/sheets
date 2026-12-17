import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import init, { Numbat, FormatType } from "../../vendor/numbat@1.24.0/numbat_wasm.js";
import { evaluateNumbat } from "../../src/formats/numbat/engine.js";
import { applyControlEdit, controlText, shiftControls, CONTROL_LIMITS } from "../../src/controls.js";
import { runWarmWorker } from "../../src/worker-client.js";
import { readURL, writeURL } from "../../src/url-state.js";
import { HashBinDocuments } from "../../src/hashbin.js";

await init({
  module_or_path: await readFile(
    new URL("../../vendor/numbat@1.24.0/numbat_wasm_bg.wasm", import.meta.url),
  ),
});

const fixture = [
  'let distance = 120 km #: slider 500 m .. 300 km step 500 m label "Trip distance"',
  'let highway = true #: checkbox label "Highway speed"',
  'let departure = datetime("2026-11-01 09:00:00 UTC") #: date label "Departure"',
  'let route_name = "North" #: text label "Route"',
  "let speed = if highway then 100 km/h else 60 km/h",
  "let duration = distance / speed -> h",
  "departure + duration",
  "route_name",
].join("\n") + "\n";

const control = (result, name) => result.controls.find((item) => item.id === `numbat:${name}`);
const plain = (html) => html.replace(/<[^>]*>/g, "");

test("Numbat #: controls are inert: pinned interpreter output matches with and without them", () => {
  const stripped = fixture.replace(/\s*#:[^\n]*/g, "");
  const runRaw = (src) => {
    const ctx = Numbat.new(true, true, FormatType.Html);
    try {
      const r = ctx.interpret(src);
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
  assert.equal(runRaw(fixture), runRaw(stripped));
  const evaluated = evaluateNumbat(fixture);
  assert.deepEqual(evaluated.diagnostics, []);
  assert.equal(evaluated.controls.length, 4);
});

test("Numbat controls convert unit bounds via the pinned interpreter and edit exact RHS spans", () => {
  let src = fixture;
  const first = evaluateNumbat(src);
  assert.deepEqual(first.diagnostics, []);
  assert.deepEqual(
    first.controls.map(({ id, kind, label, value, min, max, step, suffix }) => [
      id, kind, label, value, min, max, step, suffix,
    ]),
    [
      ["numbat:distance", "slider", "Trip distance", "120", "0.5", "300", "0.5", " km"],
      ["numbat:highway", "checkbox", "Highway speed", "true", undefined, undefined, undefined, undefined],
      ["numbat:departure", "date", "Departure", "2026-11-01", undefined, undefined, undefined, ' 09:00:00 UTC")'],
      ["numbat:route_name", "text", "Route", "North", undefined, undefined, undefined, undefined],
    ],
  );
  assert.match(first.html, /<input type="range" data-control="numbat:distance" min="0.5" max="300" step="0.5" value="120">/);
  assert.match(first.html, /<output data-control-output="numbat:distance">120 km<\/output>/);
  assert.match(first.html, /<input type="checkbox" data-control="numbat:highway" checked>/);
  assert.match(first.html, /<input type="date" data-control="numbat:departure" value="2026-11-01">/);
  assert.match(first.html, /<input type="text" data-control="numbat:route_name" value="North"/);

  let controls = first.controls;
  const write = (name, value) => {
    const item = controls.find((entry) => entry.id === `numbat:${name}`),
      text = controlText(item, value);
    src = applyControlEdit(src, item.edit, text);
    controls = shiftControls(controls, item.edit, text);
  };
  write("distance", "180.4");
  assert.equal(src.split("\n")[0], 'let distance = 180.5 km #: slider 500 m .. 300 km step 500 m label "Trip distance"');
  write("highway", false);
  write("departure", "2026-12-01");
  write("route_name", 'Coast "A\\B"');
  assert.ok(src.includes('let highway = false #: checkbox'));
  assert.ok(src.includes('let departure = datetime("2026-12-01 09:00:00 UTC") #: date'));
  assert.ok(src.includes('let route_name = "Coast \\"A\\\\B\\"" #: text'));

  const updated = evaluateNumbat(src);
  assert.deepEqual(updated.diagnostics, []);
  assert.equal(control(updated, "route_name").value, 'Coast "A\\B"');
  assert.match(plain(updated.rows.at(-2).output), /2026-12-01 12:00:30 UTC/);
  assert.match(plain(updated.rows.at(-1).output), /Coast/);

  // CRLF, share URL and HashBin preserve the updated scenario.
  const crlf = fixture.replaceAll("\n", "\r\n"),
    crlfRes = evaluateNumbat(crlf),
    dist = control(crlfRes, "distance"),
    crlfNext = applyControlEdit(crlf, dist.edit, controlText(dist, "200"));
  assert.equal(crlfNext, crlf.replace("120 km", "200.0 km"));
  assert.equal(readURL(writeURL("https://curtcox.github.io/sheets/", { src, format: "numbat" })).src, src);
  const saved = HashBinDocuments.parse(HashBinDocuments.serialize({ src, type: "numbat", view: "preview" }));
  assert.equal(saved.src, src);
});

test("Numbat currency sliders convert bounds using ECB XML rates", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><Cube><Cube time="2026-11-01"><Cube currency="USD" rate="1.10"/></Cube></Cube></gesmes:Envelope>`;
  const src = 'let price = 25 USD #: slider 5 USD .. 100 EUR step 5 USD label "Monthly"\nprice * 12 -> EUR\n';
  const res = evaluateNumbat(src, { xml });
  assert.deepEqual(res.diagnostics, []);
  const item = control(res, "price");
  assert.equal(item.min, "5");
  assert.equal(item.max, "110");
  assert.equal(item.step, "5");
  assert.equal(item.suffix, " USD");
  assert.equal(controlText(item, "40"), "40 USD");
});

test("Numbat numeric text controls preserve units and validate decimals", () => {
  const src = "let speed = 60 km/h #: text\nspeed * 2 h -> km\n";
  const res = evaluateNumbat(src);
  assert.deepEqual(res.diagnostics, []);
  const item = control(res, "speed");
  assert.equal(item.value, "60");
  assert.equal(item.suffix, " km/h");
  assert.equal(controlText(item, "85.5"), "85.5 km/h");
  assert.throws(() => controlText(item, "fast"), /decimal number/);
  const strRes = evaluateNumbat('let title = "Hi" #: text\n');
  assert.throws(() => controlText(control(strRes, "title"), "hello {x}"), /cannot contain \{ or \}/);
});

test("Numbat diagnoses non-literal RHS, type mismatches, incompatible units and multiline strings", () => {
  const cases = [
    ["non-literal slider", "let a = 10 km\nlet b = a + 5 km #: slider 0 km .. 50 km\n", /needs a numeric or quantity literal/],
    ["compound expr slider", "let b = 2 * 5 km #: slider 0 km .. 50 km\n", /needs a numeric or quantity literal/],
    ["incompatible unit", "let dist = 10 km #: slider 1 s .. 10 s\n", /Incompatible slider minimum/],
    ["bool slider", "let flag = true #: slider 0..1\n", /needs a numeric or quantity literal/],
    ["number checkbox", "let n = 1 #: checkbox\n", /needs a true or false literal/],
    ["number date", "let n = 10 #: date\n", /needs a datetime/],
    ["bad datetime", 'let start = datetime("2026-11-01") #: date\n', /must evaluate to DateTime/],
    ["interpolated text", 'let x = 1\nlet s = "v={x}" #: text\n', /cannot use string interpolation/],
    ["bool text", "let flag = true #: text\n", /needs a string or numeric literal/],
    ["not a let", "120 km #: slider 0 km .. 200 km\n", /must trail a let declaration/],
    ["unknown kind", "let x = 1 #: dial\n", /Unsupported control kind dial/],
    ["missing range", "let x = 1 #: slider\n", /need a range/],
    ["extra opt", "let x = true #: checkbox 0..1\n", /Unexpected control option/],
  ];
  for (const [name, src, pattern] of cases) {
    const res = evaluateNumbat(src);
    assert.equal(res.controls.length, 0, name);
    assert.ok(res.diagnostics.some((d) => pattern.test(d.message)), `${name}: ${JSON.stringify(res.diagnostics)}`);
  }
  // Warning when slider value is outside bounds; still renders the control.
  const outside = evaluateNumbat("let dist = 500 km #: slider 10 km .. 100 km\n");
  assert.equal(outside.controls.length, 1);
  assert.equal(outside.diagnostics[0].severity, "warning");
  // #: inside a multiline string is ignored.
  const multi = evaluateNumbat('let note = "line 1\nlet x = 5 #: slider 0..10\nline 3"\n');
  assert.deepEqual(multi.diagnostics, []);
  assert.equal(multi.controls.length, 0);
  // Count limit is enforced.
  const many = Array.from({ length: CONTROL_LIMITS.controls + 1 }, (_, i) => `let c${i} = true #: checkbox`).join("\n") + "\n";
  const limited = evaluateNumbat(many);
  assert.equal(limited.controls.length, CONTROL_LIMITS.controls);
  assert.match(limited.diagnostics.at(-1).message, /at most 64 controls/);
});

test("runWarmWorker reuses an idle worker and terminates on abort or timeout", async () => {
  const created = [];
  class FakeWorker {
    constructor() {
      this.terminated = false;
      this.jobs = 0;
      created.push(this);
    }
    postMessage(msg) {
      this.jobs++;
      if (msg.hang) return;
      queueMicrotask(() => this.onmessage?.({ data: { id: msg.id, ok: msg.n } }));
    }
    terminate() {
      this.terminated = true;
    }
  }
  const url = `fake://warm-${Date.now()}`;
  const r1 = await runWarmWorker(url, { n: 1 }, { createWorker: () => new FakeWorker() });
  const r2 = await runWarmWorker(url, { n: 2 }, { createWorker: () => new FakeWorker() });
  assert.equal(r1.ok, 1);
  assert.equal(r2.ok, 2);
  assert.equal(created.length, 1);
  assert.equal(created[0].jobs, 2);
  assert.equal(created[0].terminated, false);

  const ac = new AbortController();
  const hanging = runWarmWorker(url, { hang: true }, { signal: ac.signal, createWorker: () => new FakeWorker() });
  ac.abort();
  await assert.rejects(hanging, /cancelled/);
  assert.equal(created[0].terminated, true);

  const r3 = await runWarmWorker(url, { n: 3 }, { createWorker: () => new FakeWorker() });
  assert.equal(r3.ok, 3);
  assert.equal(created.length, 2);
  assert.equal(created[1].terminated, false);
});
