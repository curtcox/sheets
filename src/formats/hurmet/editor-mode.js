// Hurmet highlighting: calculations inside Markdown prose.
import { expression } from "../editor-rules.js";
export const base = "markdown";
export function rules(states) {
  // Preserve Markdown prose, fenced code and its return states around calculations.
  for (const state of ["start", "header", "listblock", "blockquote"]) {
    states[state].unshift(
      { token: "constant.language.escape", regex: /\\[¢`]/ },
      { token: "keyword", regex: /¢¢/, push: "hurmet-display" },
      { token: "keyword", regex: /¢`/, push: "hurmet-inline" },
      { token: "keyword", regex: /¢/, push: "hurmet-paired" },
    );
  }
  for (const [state, end] of [
    ["display", /¢¢/],
    ["inline", /`/],
    ["paired", /¢/],
  ])
    states[`hurmet-${state}`] = [
      { token: "keyword", regex: end, next: "pop" },
      ...expression(),
    ];
  return states;
}
