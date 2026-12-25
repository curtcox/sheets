import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readURL,
  readOverrides,
  writeURL,
  formats,
  views,
  LONG_LINK_LENGTH,
} from "../../src/url-state.js";
import { HashBinDocuments as doc } from "../../src/hashbin.js";
import LZString from "../../vendor/lz-string.js";
import { longSource } from "../fixtures/long-source.js";
import { compressibleText } from "./compressible-text.js";
const base = "https://curtcox.github.io/sheets/index.html";
for (const src of [
  "",
  "hello\nworld",
  "😀 café 日本語 $x$ <script>",
  "a".repeat(10000),
])
  test(`URL source round-trip (${src.length} characters)`, () => {
    const url = writeURL(base, { src, format: "numbat", view: "preview" });
    assert.deepEqual(readURL(url), {
      src,
      format: "numbat",
      view: "preview",
      kind: "source",
    });
  });
for (const format of formats)
  for (const view of views)
    test(`URL ${format}/${view}`, () => {
      const state = readURL(writeURL(base, { src: "2+2", format, view }));
      assert.equal(state.format, format);
      assert.equal(state.view, view);
    });
test("source takes precedence over example; CID takes precedence over source", () => {
  const url = new URL(writeURL(base, { src: "source" }));
  url.searchParams.set("example", "old");
  assert.equal(readURL(url).src, "source");
  url.hash = "AAAAAAAA";
  assert.equal(readURL(url).kind, "hashbin");
});
test("old document and OAuth parameters are removed", () => {
  const url = new URL(
    writeURL(
      base +
        "?format=numbat&view=preview&example=old&code=secret&state=old&raw=x&url=x#error",
      { src: "new" },
    ),
  );
  assert.deepEqual([...url.searchParams.keys()], []);
  assert.ok(url.hash.startsWith("#v1."));
});
test("default and invalid format/view resolve safely", () => {
  assert.deepEqual(readURL(base + "?format=../../bad&view=bad"), {
    format: "auto",
    view: "split",
    kind: "empty",
  });
  assert.equal(readURL(base + "?example=x").example, "x");
});
test("malformed compressed source is an error", () =>
  assert.throws(() => readURL(base + "?compressed=invalid!"), /decompressed/));
test("a CID link drops embedded source", () => {
  const url = writeURL(writeURL(base, { src: "old" }), {
    cid: "AAAAAAAA",
    format: "gfm",
    view: "source",
  });
  assert.equal(new URL(url).searchParams.has("compressed"), false);
  assert.equal(readURL(url).cid, "AAAAAAAA");
});
test("the whole document stays in the fragment, beside unrelated query parameters", () => {
  const state = {
    src: longSource,
    format: "org",
    view: "preview",
    profile: "org-emacs-v1",
  };
  const url = new URL(writeURL(base + "?campaign=keep", state));
  assert.ok(url.hash.startsWith("#v1."));
  assert.deepEqual([...url.searchParams], [["campaign", "keep"], ["view", "preview"]]);
  assert.ok(url.href.split("#")[0].length < LONG_LINK_LENGTH);
  assert.deepEqual(readURL(url), { ...state, kind: "source" });
  const short = new URL(writeURL(url, { src: "small" }));
  assert.ok(short.hash.startsWith("#v1."));
  assert.equal(readURL(short).src, "small");
  const cid = new URL(writeURL(url, { ...state, cid: "AAAAAAAA" }));
  assert.equal(cid.hash, "#AAAAAAAA");
  assert.deepEqual(readOverrides(cid), { format: "org", view: "preview", profile: "org-emacs-v1" });
  assert.equal(readURL(cid).kind, "hashbin");
});
test("fragment source wins over a stale query source and example; CIDs still win over query source", () => {
  const url = new URL(writeURL(base, { src: "query" }));
  url.searchParams.set("example", "old");
  url.hash = "src=" + LZString.compressToEncodedURIComponent("fragment 日本語 +");
  assert.equal(readURL(url).src, "fragment 日本語 +");
  url.hash = "AAAAAAAA";
  assert.equal(readURL(url).kind, "hashbin");
});
test("fragment source keeps query decoding validation and bounds", () => {
  for (const value of ["", "invalid!", "Q===", "QAAA"]) {
    assert.throws(() => readURL(base + "#src=" + value), /decompressed/);
  }
  assert.throws(
    () => readURL(base + "#src=" + "a".repeat(1_000_001)),
    /too large/,
  );
  const oversized = LZString.compressToEncodedURIComponent(
    compressibleText(5 * 1024 * 1024 + 1),
  );
  assert.throws(() => readURL(base + "#src=" + oversized), /exceeds 5 MiB/);
  const unicode = LZString.compressToEncodedURIComponent(compressibleText(1_800_000, "語文"));
  assert.throws(() => readURL(base + "#src=" + unicode), /exceeds 5 MiB/);
});
test("older query and fragment links still open and are rewritten as #v1. links", () => {
  const encoded = LZString.compressToEncodedURIComponent(longSource),
    settings = "format=org&view=preview&profile=org-emacs-v1",
    state = { src: longSource, format: "org", view: "preview", profile: "org-emacs-v1", kind: "source" };
  for (const older of [`?${settings}&compressed=${encoded}`, `?${settings}#src=${encoded}`]) {
    assert.deepEqual(readURL(base + older), state);
    const rewritten = writeURL(base + older, readURL(base + older));
    assert.ok(new URL(rewritten).hash.startsWith("#v1."));
    assert.deepEqual(readURL(rewritten), state);
  }
});
test("query settings override the ones stored in a link", () => {
  const stored = writeURL(base, { src: "| 1 |", format: "org", profile: "org-emacs-v1" });
  const open = (query) => {
    const url = new URL(stored);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return readURL(url);
  };
  assert.equal(open({ view: "source" }).view, "source");
  assert.equal(open({ view: "source" }).profile, "org-emacs-v1");
  assert.equal(open({ format: "org" }).profile, "org-emacs-v1");
  assert.deepEqual(open({ format: "gfm" }), { src: "| 1 |", format: "gfm", view: "split", kind: "source" });
  assert.throws(() => open({ format: "gfm", profile: "org-emacs-v1" }), /profile/i);
});
test("source of up to 5 MiB fits even when JSON escaping makes its payload larger", () => {
  // Every "\n" is two characters in the payload, which passes 5 MiB here.
  const src = compressibleText(3 * 1024 * 1024, '\n"');
  assert.equal(readURL(writeURL(base, { src, format: "text" })).src, src);
  assert.throws(() => writeURL(base, { src: "x".repeat(5 * 1024 * 1024 + 1) }), /exceeds 5 MiB/);
});
test("a truncated link is an error, not a shorter document", () => {
  const url = writeURL(base, { src: "one\ntwo\nthree", format: "text" });
  for (const cut of [1, 5, 20]) assert.throws(() => readURL(url.slice(0, -cut)), /decompressed/);
});
test("decompression stops at the size bound", async () => {
  const { default: LZ } = await import("../../vendor/lz-string.js");
  const { decompressSource } = await import("../../src/compression.js");
  assert.throws(
    () =>
      decompressSource(LZ.compressToEncodedURIComponent("x".repeat(1000)), 100),
    /exceeds/,
  );
  for (const source of ["", "x", "日本語", "hello\n".repeat(1000)])
    assert.equal(
      decompressSource(LZ.compressToEncodedURIComponent(source)),
      source,
    );
});
