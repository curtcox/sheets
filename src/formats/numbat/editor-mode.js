// Numbat highlighting for the source editor.
import { expression } from "../editor-rules.js";
export const base = "text";
export const lineComment = "#";
export function rules() {
  return {
    start: [
      { token: "comment", regex: /#.*/ },
      {
        token: "keyword",
        regex: /\b(?:let|fn|unit|dimension|use|mod|if|then|else|per|to)\b/,
      },
      { token: "constant.language", regex: /\b(?:true|false|NaN|inf)\b/ },
      { token: "storage.type", regex: /\b(?:Bool|String|DateTime|Fn)\b/ },
      { token: "storage.type", regex: /@[A-Za-z_]+/ },
      ...expression(),
    ],
  };
}
