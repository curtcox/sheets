// Beancount highlighting for the source editor.
import { quotedString } from "../editor-rules.js";
export const base = "text";
export const lineComment = ";";
export function rules() {
  return {
    start: [
      { token: "comment", regex: /;.*/ },
      { token: "constant.numeric.date", regex: /\b\d{4}-\d{2}-\d{2}\b/ },
      {
        token: "keyword",
        regex:
          /\b(?:option|open|close|commodity|txn|balance|pad|price|note|event|include|plugin|pushtag|poptag|pushmeta|popmeta)\b/,
      },
      { token: "string", regex: '"', push: quotedString('"') },
      {
        token: "variable",
        regex: /\b[A-Z][A-Za-z0-9-]*(?::[A-Z][A-Za-z0-9-]*)+/,
      },
      { token: "variable.parameter", regex: /\b[a-z][\w-]*:/ },
      { token: "constant.numeric", regex: /[+-]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)/ },
      { token: "support.type", regex: /\b[A-Z][A-Z0-9._'-]*\b/ },
      { token: "entity.name.tag", regex: /[#^][\w/-]+/ },
      { token: "keyword.operator", regex: /@@?|[*!{}]/ },
    ],
  };
}
