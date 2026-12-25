// Everything Sheets knows about a format without loading its engine. This is the
// only list of formats: other modules ask for an ability, never for an id.
//
//   name              short name for messages; defaults to label
//   detect            rules tried in order; the first whose `match` hits, and whose
//                     `unless` does not, gives the score (no `match`: always)
//   inserts           what the Insert dialog can write; the plugin supplies
//                     tableSource and pictureSource (see <id>/insert.js)
//   workbook          "formulas": render results carry a workbook, and
//                     <id>/workbook.js translates its formulas;
//                     "static": tables are finished reports that export as values
//                     (docs/exports.md);
//                     absent: a workbook needs the explicit values-only choice
//   needsVerifiedInputs  numeric inputs are verified, and travel in portable projects
//   customEditorMode  highlighting rules are in <id>/editor-mode.js
//   profiles          compatibility profiles and the text beside their selector
export const ORG_EMACS = "org-emacs-v1";
export const ASCIIMATH_FORMULAS = "asciimath-formulas-v1";
export const ASCIIMATH_PROSE = "asciimath-prose-v1";
export const CALCA_BLOCKS = "calca-blocks-v1";
export const CALCA_SCOPES = "calca-scopes-v1";

const SAVED = "Links and saved documents preserve this mode; source files contain text only.";
const TEXT_ONLY = "Source files contain text only; reselect this mode when reusing them.";

export const catalog = [
  {
    id: "gfm",
    name: "Markdown",
    label: "GitHub Markdown",
    extensions: [".md", ".markdown"],
    aceMode: "markdown",
    detect: [{ score: 0.1 }],
    inserts: ["table", "picture"],
    workbook: "static",
  },
  {
    id: "asciimath",
    label: "AsciiMath",
    extensions: [".am"],
    aceMode: "markdown",
    detect: [
      { score: 0.98, match: /^\s*```asciimath\b/m },
      { score: 0.7, match: /sum_\(|int_\(|sqrt\s*\(|\b(?:oo|xx)\b/, unless: /\\[a-z]+/ },
    ],
    workbook: "static",
    profiles: {
      label: "AsciiMath mode",
      none: {
        label: "Auto",
        help: "Auto chooses formula lines or mixed prose from the document's structure. Select an explicit mode to keep that choice while editing.",
      },
      choices: [
        {
          id: ASCIIMATH_FORMULAS,
          label: "Formula list",
          help: `Each nonempty line is a formula, even when it resembles Markdown. ${SAVED}`,
        },
        {
          id: ASCIIMATH_PROSE,
          label: "Mixed prose",
          help: `Prose stays prose. Mark formulas with dollar delimiters or asciimath fences. ${SAVED}`,
        },
      ],
    },
  },
  {
    id: "numbat",
    label: "Numbat",
    extensions: [".nbt"],
    aceMode: "numbat",
    customEditorMode: true,
    detect: [
      {
        score: 0.85,
        match: /^(?:let\s+\w+\s*=|fn\s+\w+\(|unit\s+\w+|dimension\s+\w+)|\s->\s/m,
        unless: /^\s*```/m,
      },
    ],
  },
  {
    id: "calcfile",
    label: "CalcFile",
    extensions: [".calc"],
    aceMode: "text",
    detect: [{ score: 0.05 }],
  },
  {
    id: "org",
    name: "Org",
    label: "Org tables",
    extensions: [".org"],
    aceMode: "org",
    customEditorMode: true,
    detect: [
      {
        score: 0.95,
        match: /^\s*#\+(?:TBLFM|TITLE|CONSTANTS|SHEETS_CONSTANTS|SHEETS_HINTS|SHEETS_FORMAT|SHEETS_INPUT|SHEETS_CONTROL|SHEETS_WATCH|SHEETS_SCENARIO|SHEETS_SWEEP|PLOT|SHEETS_PLOT):|^\s*\|[-+]+\|/im,
      },
    ],
    inserts: ["table", "picture"],
    workbook: "formulas",
    needsVerifiedInputs: true,
    profiles: {
      label: "Org calculation",
      none: {
        label: "Legacy",
        help: "Legacy applies assignments in source order. Choose Emacs order explicitly to migrate; the source stays unchanged.",
      },
      choices: [
        {
          id: ORG_EMACS,
          label: "Emacs order",
          help: `Columns calculate row by row before protected field formulas, using Emacs target order. ${SAVED}`,
        },
      ],
    },
  },
  {
    id: "calca",
    label: "Calca",
    extensions: [".calca"],
    aceMode: "markdown",
    detect: [{ score: 0.9, match: /^.+=>.*$/m }],
    profiles: {
      label: "Calca blocks",
      none: {
        label: "Legacy",
        help: "Legacy evaluates every code fence. Structured blocks keep other languages, formulas, and diagrams literal.",
      },
      choices: [
        {
          id: CALCA_BLOCKS,
          label: "Structured blocks",
          help: `Calca fences, indented code, and standalone arrows calculate. ${TEXT_ONLY}`,
        },
        {
          id: CALCA_SCOPES,
          label: "Scoped definitions",
          help: `Definitions belong to headings and descendants; repeated definitions become constraints. ${TEXT_ONLY}`,
        },
      ],
    },
  },
  {
    id: "hurmet",
    label: "Hurmet",
    extensions: [".hurmet"],
    aceMode: "hurmet",
    customEditorMode: true,
    detect: [{ score: 0.99, match: /¢(?:`|¢)|¢[^¢\n]+¢/ }],
  },
  {
    id: "beancount",
    label: "Beancount",
    extensions: [".bean", ".beancount"],
    aceMode: "beancount",
    customEditorMode: true,
    detect: [
      {
        score: 0.97,
        match: /^\d{4}-\d{2}-\d{2}\s+(?:open|close|balance|price|\*|!|txn)(?:\s|$)/m,
      },
    ],
    workbook: "static",
  },
  {
    id: "quarto",
    label: "Quarto",
    extensions: [".qmd"],
    aceMode: "markdown",
    detect: [
      { score: 1, match: /^\s*```\{(?:python|r|ojs|julia)\}/m },
      { score: 1, match: /^---\r?\n[\s\S]*?^(?:execute|format|jupyter):[\s\S]*?^---/m },
    ],
  },
  {
    id: "text",
    label: "Plain text",
    extensions: [".txt"],
    aceMode: "text",
    detect: [],
    workbook: "static",
  },
];
/** The format used when nothing more specific is chosen or recognized. */
export const defaultFormat = "gfm";
/** Every format id, in catalog order. Import this instead of listing formats again. */
export const formatIds = Object.freeze(catalog.map(({ id }) => id));
export const isFormat = (id) => formatIds.includes(id);
/** A format's catalog entry; an empty object for "auto" and unknown ids. */
export const formatInfo = (id) => catalog.find((format) => format.id === id) ?? {};
export const formatName = (id) => formatInfo(id).name ?? formatInfo(id).label ?? String(id);
export const canInsert = (id, kind) => !!formatInfo(id).inserts?.includes(kind);
/** Names of the formats that pass a test, for messages: "Markdown or Org". */
export const formatNames = (test) =>
  catalog.filter(test).map(({ id }) => formatName(id)).join(", ").replace(/, ([^,]*)$/, " or $1");
/** Names of the formats the Insert dialog can write a table or picture into. */
export const insertNames = (kind) => formatNames(({ id }) => canInsert(id, kind));
/** Names of the formats whose verified inputs travel in portable projects. */
export const inputNames = () => formatNames((format) => format.needsVerifiedInputs);
