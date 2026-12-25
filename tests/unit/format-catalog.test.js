import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { canInsert, catalog, formatIds, fromExtension, insertNames, isFormat, loadFormat } from "../../src/formats/registry.js";
import { formats, writeURL, readURL } from "../../src/fragment-config.js";
import { sheetsDocument } from "../../src/sheets-document.js";
import { syntaxExamples } from "../../src/formats/guide-examples.js";
import { profileCopy, profiles } from "../../src/compatibility-profiles.js";
import { ruleFor } from "../../scripts/file-size-limits.mjs";

const root = new URL("../../", import.meta.url);
const sorted = (values) => [...values].sort();

test("every list of formats is the registry catalog", async () => {
  assert.deepEqual(formatIds, catalog.map(({ id }) => id));
  assert.equal(new Set(formatIds).size, formatIds.length, "ids are unique");
  assert.equal(formats, formatIds, "URL and draft validation use the catalog itself");

  const folders = (await readdir(new URL("src/formats/", root), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map(({ name }) => name);
  assert.deepEqual(sorted(folders), sorted(formatIds), "one plugin folder per format");

  const guides = (await readdir(new URL("docs/formats/", root))).map((name) => name.replace(/\.md$/, ""));
  assert.deepEqual(sorted(guides), sorted(formatIds), "one guide per format");

  assert.deepEqual(sorted(Object.keys(syntaxExamples)), sorted(formatIds), "guide examples cover each format");

  const documented = /^The supported format IDs are (.+)\.$/m.exec(await readFile(new URL("docs/url-format.md", root), "utf8"))[1];
  assert.deepEqual([...documented.matchAll(/`(\w+)`/g)].map(([, id]) => id), [...formatIds], "docs/url-format.md lists each id");

  const examples = JSON.parse(await readFile(new URL("examples/catalog.json", root), "utf8"));
  for (const { id, format } of examples) assert.ok(isFormat(format), `${id} names a known format`);
});

test("each catalog format survives saved documents and links, and unknown ids do not", () => {
  for (const type of formatIds) {
    assert.equal(sheetsDocument.parse(sheetsDocument.serialize({ src: "x", type })).type, type);
    assert.equal(readURL(writeURL("https://sheets.test/", { src: "x", format: type })).format, type);
  }
  assert.throws(() => sheetsDocument.serialize({ src: "x", type: "unknown" }), /Choose a format/);
  const unknown = JSON.stringify({ format: "sheets-document", version: 1, type: "unknown", src: "x" });
  assert.equal(sheetsDocument.parse(unknown).type, null);
  assert.equal(readURL("https://sheets.test/?format=unknown").format, "auto");
});

test("each catalog extension opens as its format and has a document size limit", () => {
  for (const { id, extensions } of catalog)
    for (const extension of extensions) {
      assert.equal(fromExtension(`sheet${extension}`), id);
      assert.match(ruleFor(`examples/x${extension}`).label, /^(?:sheet document|prose)$/, extension);
    }
});

test("a declared ability comes with the plugin code it promises", async () => {
  const kinds = { table: "tableSource", picture: "pictureSource" };
  for (const { id, inserts = [], customEditorMode, workbook } of catalog) {
    assert.ok(inserts.every((kind) => Object.hasOwn(kinds, kind)), id);
    assert.ok([undefined, "static", "formulas"].includes(workbook), id);
    const files = await readdir(new URL(`src/formats/${id}/`, root));
    assert.equal(files.includes("insert.js"), inserts.length > 0, `${id}: insert.js`);
    assert.equal(files.includes("editor-mode.js"), !!customEditorMode, `${id}: editor-mode.js`);
    assert.equal(files.includes("workbook.js"), workbook === "formulas", `${id}: workbook.js`);
    if (inserts.length) {
      const plugin = await loadFormat(id);
      for (const kind of inserts) assert.equal(typeof plugin[kinds[kind]], "function", `${id}: ${kind}`);
    }
    if (customEditorMode) {
      const mode = await import(`../../src/formats/${id}/editor-mode.js`);
      const base = Object.fromEntries(["start", "header", "listblock", "blockquote"].map((state) => [state, []]));
      assert.ok(mode.rules(base).start.length, id);
    }
  }
  assert.equal(canInsert("auto", "table"), false);
  assert.equal(insertNames("table"), "Markdown or Org");
});

test("profile text comes from the catalog, with the no-profile choice named", () => {
  assert.equal(new Set(profiles.map(({ id }) => id)).size, profiles.length);
  for (const { id, format, label } of profiles) {
    const none = profileCopy(format), chosen = profileCopy(format, id);
    assert.ok(label && none.none && none.help && chosen.help, id);
    assert.equal(chosen.label, none.label);
    assert.notEqual(chosen.help, none.help);
  }
  assert.deepEqual(profileCopy("text"), { label: "", none: "", help: "" });
});
