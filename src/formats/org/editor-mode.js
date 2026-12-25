// Org highlighting for the source editor.
import { number } from "../editor-rules.js";
export const base = "text";
export const lineComment = "#";
export function rules() {
  return {
    start: [
      { token: "markup.heading", regex: /^\*+\s+.*/ },
      {
        token: "keyword",
        regex: /^\s*#\+BEGIN_SRC\b.*/,
        caseInsensitive: true,
        next: "org-source",
      },
      {
        token: "keyword",
        regex: /^\s*#\+TBLFM:/,
        caseInsensitive: true,
        next: "org-formula",
      },
      { token: "keyword", regex: /^\s*#\+[\w-]+:/ },
      { token: "comment", regex: /^\s*#(?:\s.*)?$/ },
      { token: "punctuation.operator", regex: /^\s*\|[-+|]+\|\s*$/ },
      { token: "punctuation.operator", regex: /\|/ },
      { token: "constant.numeric", regex: number },
      { token: "markup.underline", regex: /\[\[[^\]]+\](?:\[[^\]]*\])?\]/ },
      { token: "markup.bold", regex: /\*[^*\n]+\*/ },
      { token: "markup.italic", regex: /\/[^/\n]+\// },
      { token: "markup.raw", regex: /[=~][^=~\n]+[=~]/ },
    ],
    "org-formula": [
      { token: "text", regex: /$/, next: "start" },
      { token: "variable", regex: /\$[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)?/ },
      { token: "variable", regex: /[@$](?:[+-]?\d+|[<>]|I+)/ },
      {
        token: "support.function",
        regex:
          /\b(?:vsum|vmean|vmin|vmax|vcount|vprod|sqrt|sin|cos|tan|abs|round)\b/,
      },
      { token: "keyword.operator", regex: /::|\.\.|[=+*/^;%-]/ },
      { token: "constant.numeric", regex: number },
    ],
    "org-source": [
      {
        token: "keyword",
        regex: /^\s*#\+END_SRC\b.*/,
        caseInsensitive: true,
        next: "start",
      },
      { defaultToken: "markup.raw" },
    ],
  };
}
