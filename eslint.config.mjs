// Architecture rules, checked by `npm run check` and CI. Parsing every file is also
// the syntax check. There is no baseline of old violations: fix a new one, or disable
// the rule on that line with a reason. tests/unit/architecture.test.js shows each
// rule catching what it is for; plan/architecture-tools.md says why ESLint.
import { formatIds } from "./src/formats/catalog.js";

// Core modules an engine may use. They work without the page; `hashbin` is here for
// its CID and document helpers.
const engineLibrary = [
  "bounded-fetch", "charts", "cid", "compatibility-profiles", "config", "controls", "exchange-rates", "hashbin",
  "import-table", "input-snapshot", "math", "python-client", "table-align", "util",
  "webr-client", "what-if", "worker-client",
].join("|");
// What core modules may import from src/formats/. The rest is reached through a plugin.
const formatInterface = "catalog|registry|guide-examples";

// "text" is left out: it is also an input type, a node type and an ACE mode.
const ids = formatIds.filter((id) => id !== "text").join("|");
const formatLiterals = [
  {
    selector: `Literal[value=/^(?:${ids})$/]`,
    message: "Ask the catalog for an ability (src/formats/catalog.js) instead of naming a format.",
  },
  {
    selector: `ImportExpression[source.value=/\\/formats\\/(?!(?:${formatInterface})\\.js$)/]`,
    message: "Reach a format through loadFormat() in src/formats/registry.js.",
  },
];
const html = "/^(?:innerHTML|outerHTML|srcdoc)$/";
const htmlInsertion = [
  {
    // Allowed: sanitize(...), and a literal template with nothing interpolated.
    selector: `AssignmentExpression[left.property.name=${html}]:not([right.callee.name="sanitize"]):not([right.type="TemplateLiteral"][right.expressions.length=0])`,
    message: "Pass generated HTML through sanitize() from src/sanitize.js.",
  },
  {
    selector:
      "CallExpression[callee.property.name=/^(?:insertAdjacentHTML|setHTMLUnsafe|parseHTMLUnsafe|createContextualFragment)$/]",
    message: "Use setPreview() or sanitize() from src/sanitize.js.",
  },
];
const domFree = "Engines are DOM-free: return HTML and let the app insert it.";
const domAccess = [
  {
    selector: "MemberExpression[property.name=/^(?:querySelector|querySelectorAll|getElementById|innerHTML)$/]",
    message: domFree,
  },
];
const domGlobals = [
  "document", "window", "localStorage", "sessionStorage", "location", "history",
  "navigator", "DOMParser", "Node", "Element", "HTMLElement",
].map((name) => ({ name, message: domFree }));

const imports = (regex, message) => ["error", { patterns: [{ regex, message }] }];
const appImport = (depth) =>
  imports(
    `^${"\\.\\./".repeat(depth)}(?!\\.\\./|vendor/|formats/|workers/|(?:${engineLibrary})\\.js$)`,
    "Engines import no app or UI module. If this one is a DOM-free library, add it to engineLibrary in eslint.config.mjs.",
  );

const engines = ["src/formats/**/*.js", "src/workers/**/*.js"];
// A page script for the sandboxed Python frame, not an engine.
const sandboxPage = "src/workers/sandbox-host.js";

export default [
  { ignores: ["vendor/", "node_modules/", "_site/", "test-results/", "src/gallery-catalog.js"] },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  { files: ["**/*.js", "**/*.mjs"] },
  { files: ["sw.js", "offline-assets.js"], languageOptions: { sourceType: "script" } },
  {
    files: ["src/**/*.js"],
    ignores: engines,
    rules: {
      "no-restricted-syntax": ["error", ...formatLiterals, ...htmlInsertion],
      "no-restricted-imports": imports(
        `/formats/(?!(?:${formatInterface})\\.js$)`,
        "Reach a format through loadFormat() in src/formats/registry.js.",
      ),
    },
  },
  {
    files: engines,
    ignores: [sandboxPage],
    rules: {
      "no-restricted-syntax": ["error", ...htmlInsertion, ...domAccess],
      "no-restricted-globals": ["error", ...domGlobals],
      "no-restricted-imports": appImport(1),
    },
  },
  { files: ["src/formats/*/*.js"], rules: { "no-restricted-imports": appImport(2) } },
];
