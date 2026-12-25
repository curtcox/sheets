import { test } from "node:test";
import assert from "node:assert/strict";
import { ESLint } from "eslint";

const eslint = new ESLint({ cwd: new URL("../../", import.meta.url).pathname });
async function rules(filePath, code) {
  const [{ messages }] = await eslint.lintText(code, { filePath });
  return messages.map(({ ruleId }) => ruleId);
}
const cases = async (table) => {
  for (const [filePath, code, expected] of table)
    assert.deepEqual(await rules(filePath, code), expected ? [expected] : [], `${filePath}: ${code}`);
};

test("core modules cannot name a format or reach into its folder", () => cases([
  ["src/app.js", 'if (type === "org") save();', "no-restricted-syntax"],
  ["src/exports/ui.js", 'const formats = ["gfm"];', "no-restricted-syntax"],
  ["src/app.js", 'if (input.type === "text") save();'],
  ["src/formats/org/index.js", 'plugin("org");'],
  ["src/app.js", 'import "./formats/registry.js";'],
  ["src/app.js", 'import "./formats/org/engine.js";', "no-restricted-imports"],
  ["src/exports/ui.js", 'import "../formats/org/engine.js";', "no-restricted-imports"],
  ["src/app.js", 'import("./formats/org/engine.js");', "no-restricted-syntax"],
]));

test("engines cannot import the app or touch the page", () => cases([
  ["src/formats/org/index.js", 'import "../../control-ui.js";', "no-restricted-imports"],
  ["src/formats/org/index.js", 'import "../../exports/ui.js";', "no-restricted-imports"],
  ["src/formats/registry.js", 'import "../app.js";', "no-restricted-imports"],
  ["src/workers/hurmet.worker.js", 'import "../app.js";', "no-restricted-imports"],
  ["src/formats/org/index.js", 'import "../../util.js"; import "../registry.js"; import "../../../vendor/orga.js";'],
  ["src/formats/org/engine.js", "document.createElement('p');", "no-restricted-globals"],
  ["src/formats/org/engine.js", "const document = parse(); document.starts;"],
  ["src/formats/gfm/markdown.js", "element.querySelector('p');", "no-restricted-syntax"],
]));

test("generated HTML reaches the page only through the sanitizer", () => cases([
  ["src/app.js", "target.innerHTML = html;", "no-restricted-syntax"],
  ["src/app.js", "target.innerHTML = `<p>${html}</p>`;", "no-restricted-syntax"],
  ["src/app.js", "target.insertAdjacentHTML('beforeend', html);", "no-restricted-syntax"],
  ["src/app.js", "target.innerHTML = sanitize(html);"],
  ["src/app.js", "target.innerHTML = `<p>Fixed</p>`;"],
]));

test("a syntax error or an unneeded exception fails the check", async () => {
  assert.deepEqual(await rules("scripts/check.mjs", "const = 1;"), [null]);
  assert.deepEqual(await rules("src/app.js", "// eslint-disable-next-line no-restricted-syntax\nstart();"), [null]);
});
