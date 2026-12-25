import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { config, contentCID, contentURL } from "../../src/config.js";
const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("saved content is read from the configured host", () => {
  const { contentBase, serviceBase } = config.hashbin;
  assert.equal(contentURL("AAAAAAAA"), contentBase + "AAAAAAAA");
  for (const value of ["AAAAAAAA", contentBase + "AAAAAAAA", serviceBase + "#AAAAAAAA"])
    assert.equal(contentCID(value), "AAAAAAAA");
  for (const value of ["https://example.com/AAAAAAAA", contentBase + "picture.png"]) assert.equal(contentCID(value), null);
});
test("no module names the content host, and every page policy allows it", () => {
  const host = new URL(config.hashbin.contentBase).origin;
  for (const file of readdirSync(new URL("../../src", import.meta.url), { recursive: true }))
    if (file.endsWith(".js") && file !== "gallery-catalog.js") assert.ok(!read("src/" + file).includes(host), file);
  for (const page of ["index.html", "docs.html", "gallery.html"])
    assert.match(read(page).match(/connect-src([^;]*)/)[1], new RegExp(`\\s${host.replaceAll(".", "\\.")}(?:\\s|$)`), page);
});
