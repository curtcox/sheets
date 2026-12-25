// Token rules shared by the formats' own highlighting (editor-mode.js in each folder).
export const number =
  /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*(?:\.\d[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)/;
export const identifier =
  /[A-Za-z_\u00c0-\u02ff\u0370-\u03ff][\w\u00c0-\u02ff\u0370-\u03ff]*/;
export const operators = /->|→|=>|==|!=|<=|>=|&&|\|\||[+*/^%=<>!?:~−×÷≤≥≠-]/;
export const quotedString = (quote) => [
  { token: "constant.language.escape", regex: /\\./ },
  { token: "string", regex: quote, next: "pop" },
  { defaultToken: "string" },
];
export const expression = () => [
  { token: "string", regex: '"', push: quotedString('"') },
  { token: "string", regex: "'", push: quotedString("'") },
  { token: "constant.numeric", regex: number },
  { token: "keyword.operator", regex: operators },
  { token: "paren.lparen", regex: /[([{]/ },
  { token: "paren.rparen", regex: /[)\]}]/ },
  { token: "variable", regex: identifier },
];
