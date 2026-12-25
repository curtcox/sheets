import { CONTROL_KINDS, CONTROL_LIMITS, sliderBounds } from "../../controls.js";

// Numbat preview controls: trailing `#:` comments on `let` declarations whose
// right-hand side is a literal. Comments are invisible to the Numbat CLI, and
// type/unit validation runs through the pinned Numbat interpreter.
const NUMBAT_NUMBER = {
  pattern: String.raw`^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$`,
  patternFlags: "i",
  patternMessage: "Enter a decimal number, such as 12.5 or 1e3.",
};
const quantityLiteral =
  /^([+-]?(?:\d+(?:_\d+)*(?:\.\d*(?:_\d+)*)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+)?)(.*)$/;
const datetimeLiteral = /^datetime\(\s*"([^"\\]*)"\s*\)$/;
const stringLiteral = /^"((?:[^"\\]|\\["\\])*)"$/;

export function scanLineComment(line, inString) {
  let comment = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "#") {
      comment = i;
      break;
    }
  }
  return { comment, inString };
}

function stripHtml(html) {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#91;/g, "[")
    .replace(/&#93;/g, "]")
    .trim();
}

export function probe(context, expression) {
  const result = context.interpret(expression);
  try {
    return { isError: result.is_error, text: stripHtml(result.output) };
  } finally {
    result.free();
  }
}

export function parsePlainNumber(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^=\s*([+-]?(?:\d+(?:_\d+)*(?:\.\d*(?:_\d+)*)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+)?)$/.exec(
      lines[i],
    );
    if (m) return m[1].replaceAll("_", "");
  }
  return null;
}

export function decimalText(numText) {
  if (!/[eE]/.test(numText)) return numText;
  const n = Number(numText);
  if (!Number.isFinite(n)) throw new Error(`Bound ${numText} is not a finite number.`);
  if (n === 0) return "0";
  const sign = n < 0 ? "-" : "",
    [mantissa, expStr] = Math.abs(n).toExponential().split("e"),
    exp = Number(expStr),
    digits = mantissa.replace(".", ""),
    point = 1 + exp;
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${"0".repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

function extractLabel(text) {
  const m = /(?:^|\s)label\s+("([^"]*)"|("[^"]*)$)/i.exec(text);
  if (!m) {
    if (/(?:^|\s)label(?:\s|$)/i.test(text))
      throw new Error('Use label "text" with double quotes.');
    return { rest: text.trim(), label: undefined };
  }
  if (m[3] !== undefined) throw new Error("Close the quoted label.");
  const label = m[2];
  if (label.length > CONTROL_LIMITS.label)
    throw new Error(`Labels are limited to ${CONTROL_LIMITS.label} characters.`);
  const rest = (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length)).trim();
  return { rest, label };
}

function parseDirective(raw) {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Use #: <checkbox|slider|date|text> [min .. max] [step n] [label "text"].');
  const first = /^(\S+)([\s\S]*)$/.exec(trimmed),
    kindWord = first[1],
    kind = kindWord.toLowerCase();
  if (!CONTROL_KINDS.includes(kind))
    throw new Error(`Unsupported control kind ${kindWord}. Use checkbox, slider, date or text.`);
  const { rest, label } = extractLabel(first[2]);
  if (kind !== "slider") {
    if (rest) throw new Error(`Unexpected control option ${rest}.`);
    return { kind, label };
  }
  const dots = rest.indexOf("..");
  if (dots < 0 || rest.indexOf("..", dots + 2) >= 0)
    throw new Error("Slider controls need a range such as 0 km .. 100 km.");
  const minExpr = rest.slice(0, dots).trim(),
    after = rest.slice(dots + 2).trim();
  if (!minExpr || !after)
    throw new Error("Slider controls need both minimum and maximum bounds.");
  let maxExpr = after,
    stepExpr = null;
  const stepMatch = /(?:^|\s)step(?:\s+([\s\S]+))?$/i.exec(after);
  if (stepMatch) {
    maxExpr = after.slice(0, stepMatch.index).trim();
    stepExpr = (stepMatch[1] || "").trim();
    if (!stepExpr) throw new Error("Slider step needs a value after step.");
  }
  if (!maxExpr) throw new Error("Slider controls need a maximum bound.");
  return { kind, label, minExpr, maxExpr, stepExpr };
}

function parseQuantityLiteral(rhs) {
  const m = quantityLiteral.exec(rhs);
  if (!m) return null;
  const numText = m[1],
    tail = m[2];
  if (tail && /[=+,;()\[\]{}]/.test(tail)) return null;
  if (tail && /^\s*[*\/]/.test(tail)) return null;
  return { numText: numText.replaceAll("_", ""), rawNum: numText, suffix: tail };
}

export function firstDiagnosticLine(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /^error:/i.test(l)) || lines[0] || "Interpreter validation failed.";
}

/** Source lines with a `#:` directive outside strings; `hash` is where it starts. */
export function* directiveLines(src) {
  let inString = false;
  for (const [i, text] of src.split("\n").entries()) {
    const rawLine = text.endsWith("\r") ? text.slice(0, -1) : text,
      bom = i === 0 && rawLine.startsWith("\uFEFF") ? 1 : 0,
      line = bom ? rawLine.slice(1) : rawLine,
      scan = scanLineComment(line, inString);
    inString = scan.inString;
    if (scan.comment >= 0 && line[scan.comment + 1] === ":")
      yield { lineNum: i + 1, bom, line, hash: scan.comment };
  }
}

/**
 * Scan Numbat source lines for trailing `#:` control comments on `let`
 * declarations and validate types, literals and unit bounds against `context`.
 */
export function numbatControls(src, context, diagnostics) {
  const controls = [],
    seen = new Set();
  for (const { lineNum, bom, line, hash } of directiveLines(src)) {
    const codePart = line.slice(0, hash),
      directiveText = line.slice(hash + 2);
    if (/^\s*(?:watch|scenario|sweep)(?:\s|$)/i.test(directiveText)) continue;
    try {
      if (controls.length >= CONTROL_LIMITS.controls)
        throw new Error(`A document can declare at most ${CONTROL_LIMITS.controls} controls.`);
      const parsed = parseDirective(directiveText);
      const decl = /^(\s*let\s+([A-Za-z_\p{L}][\w\p{L}]*)(?:\s*:\s*[^=]+)?\s*=\s*)(.+?)\s*$/u.exec(
        codePart,
      );
      if (!decl)
        throw new Error("Controls must trail a let declaration with a literal value.");
      const [, prefix, name, rhs] = decl;
      if (seen.has(name))
        throw new Error(`Duplicate control for ${name}; the first one is used.`);
      const edit = {
        line: lineNum,
        column: bom + prefix.length,
        length: rhs.length,
        text: rhs,
      };
      const id = `numbat:${name}`,
        label = parsed.label ?? name;

      if (parsed.kind === "checkbox") {
        if (rhs !== "true" && rhs !== "false")
          throw new Error(`Checkbox control ${name} needs a true or false literal.`);
        const check = probe(context, `if ${name} then 1 else 0`);
        if (check.isError)
          throw new Error(`Checkbox control ${name} must have type Bool (${firstDiagnosticLine(check.text)}).`);
        seen.add(name);
        controls.push({ id, kind: "checkbox", label, value: rhs, line: lineNum, edit, on: "true", off: "false" });
        continue;
      }

      if (parsed.kind === "date") {
        const dt = datetimeLiteral.exec(rhs);
        if (!dt)
          throw new Error(`Date control ${name} needs a datetime("YYYY-MM-DD HH:MM:SS ...") literal.`);
        const iso = /^(\d{4}-\d{2}-\d{2})([\s\S]*)$/.exec(dt[1]);
        if (!iso)
          throw new Error(`Date control ${name} datetime literal must start with YYYY-MM-DD.`);
        const check = probe(context, `format_datetime("%Y-%m-%d", ${name})`);
        if (check.isError)
          throw new Error(`Date control ${name} must evaluate to DateTime (${firstDiagnosticLine(check.text)}).`);
        seen.add(name);
        controls.push({
          id,
          kind: "date",
          label,
          value: iso[1],
          line: lineNum,
          edit,
          prefix: 'datetime("',
          suffix: `${iso[2]}")`,
        });
        continue;
      }

      if (parsed.kind === "text") {
        const str = stringLiteral.exec(rhs);
        if (str) {
          if (/[{}]/.test(str[1]))
            throw new Error(`Text control ${name} cannot use string interpolation; use a plain string literal.`);
          const check = probe(context, `str_length(${name})`);
          if (check.isError)
            throw new Error(`Text control ${name} must evaluate to String (${firstDiagnosticLine(check.text)}).`);
          const unescaped = str[1].replace(/\\(["\\])/g, "$1");
          seen.add(name);
          controls.push({
            id,
            kind: "text",
            label,
            value: unescaped,
            line: lineNum,
            edit,
            format: "numbat-string",
          });
          continue;
        }
        const qty = parseQuantityLiteral(rhs);
        if (!qty)
          throw new Error(`Text control ${name} needs a string or numeric literal.`);
        const valProbe = probe(context, `value_of(${name})`),
          valNum = !valProbe.isError && parsePlainNumber(valProbe.text);
        if (!valNum)
          throw new Error(`Text control ${name} must evaluate to a quantity or string.`);
        if (Math.abs(Number(qty.numText) - Number(valNum)) > 1e-9 * Math.max(1, Math.abs(Number(valNum))))
          throw new Error(`Control ${name} requires a literal value, not a compound expression.`);
        seen.add(name);
        controls.push({
          id,
          kind: "text",
          label,
          value: qty.numText,
          line: lineNum,
          edit,
          suffix: qty.suffix,
          ...NUMBAT_NUMBER,
          inputMode: "decimal",
        });
        continue;
      }

      // Slider: numeric or unit quantity literal, bounds converted to unit_of(name).
      const qty = parseQuantityLiteral(rhs);
      if (!qty)
        throw new Error(`Slider control ${name} needs a numeric or quantity literal.`);
      const valProbe = probe(context, `value_of(${name})`),
        valNum = !valProbe.isError && parsePlainNumber(valProbe.text);
      if (!valNum)
        throw new Error(`Slider control ${name} must have a numeric or unit quantity type.`);
      if (Math.abs(Number(qty.numText) - Number(valNum)) > 1e-9 * Math.max(1, Math.abs(Number(valNum))))
        throw new Error(`Slider control ${name} requires a literal value, not a compound expression.`);
      const convert = (expr, role) => {
        const res = probe(context, `value_of((${expr}) -> unit_of(${name}))`);
        if (res.isError)
          throw new Error(`Incompatible slider ${role} "${expr}" for ${name}: ${firstDiagnosticLine(res.text)}`);
        const num = parsePlainNumber(res.text);
        if (!num) throw new Error(`Slider ${role} "${expr}" did not evaluate to a finite number.`);
        return decimalText(num);
      };
      const min = convert(parsed.minExpr, "minimum"),
        max = convert(parsed.maxExpr, "maximum"),
        step = parsed.stepExpr ? convert(parsed.stepExpr, "step") : "1",
        bounds = sliderBounds(min, max, step),
        valueDec = decimalText(qty.numText);
      if (!(Number(valueDec) >= Number(bounds.min) && Number(valueDec) <= Number(bounds.max)))
        diagnostics.push({
          line: lineNum,
          severity: "warning",
          message: `${name} = ${rhs} is outside the slider range ${parsed.minExpr} .. ${parsed.maxExpr}.`,
        });
      seen.add(name);
      controls.push({
        id,
        kind: "slider",
        label,
        value: valueDec,
        line: lineNum,
        edit,
        suffix: qty.suffix,
        ...bounds,
      });
    } catch (error) {
      diagnostics.push({ line: lineNum, message: `Control: ${error.message}` });
    }
  }
  return controls;
}
