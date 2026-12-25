import { test } from "node:test";
import assert from "node:assert/strict";
import { movedTo } from "../../src/moved-notice.js";
const config = { canonicalOrigin: "https://new.example/", recoveryOrigin: "https://old.example/sheets/" };

test("only the old address offers the new one, with the same sheet", () => {
  assert.equal(movedTo("https://old.example/sheets/index.html?view=preview#v1.abc", config), "https://new.example/?view=preview#v1.abc");
  for (const href of ["https://new.example/#v1.abc", "https://old.example/other/", "http://127.0.0.1:4173/index.html"])
    assert.equal(movedTo(href, config), null);
  assert.equal(movedTo("https://old.example/sheets/", { ...config, canonicalOrigin: config.recoveryOrigin }), null);
});
