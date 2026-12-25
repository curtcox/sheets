import { CONTROL_KINDS, CONTROL_LIMITS, sliderBounds } from "../../controls.js";
import { isOrgTimestamp, parseOrgTimestamp } from "./calc-date.js";
import { address, checkAddress } from "./references.js";
import { alignmentCookie } from "../../table-align.js";

// #+SHEETS_CONTROL: <target> <kind> [<min>..<max>] [step <n>] [label "<text>"]
// Constant targets edit #+CONSTANTS:; field targets (@r$c, @r$name, $field,
// @r$c..@r$c) follow their table after #+TBLFM: and edit table cells directly.
// Emacs ignores the keyword, so annotated documents calculate identically there.
const namePattern = /^[A-Za-z][A-Za-z0-9_]*$/;
const orgNumberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const specialMarkers = new Set(["!", "$", "_", "^", "/"]);
export const ORG_NUMBER = {
  pattern: String.raw`^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$`,
  patternFlags: "i",
  patternMessage: "Enter a decimal number, such as 12.5 or 1e3.",
};
export const ORG_CELL_TEXT = {
  pattern: String.raw`^[^|\r\n]+$`,
  patternMessage: "Table cells cannot contain |.",
};

function tokens(text) {
  const result = [];
  for (const match of text.matchAll(/"([^"]*)"|("[^"]*$)|(\S+)/g)) {
    if (match[2] !== undefined) throw new Error("Close the quoted label.");
    result.push(match[1] !== undefined ? { quoted: match[1] } : { word: match[3] });
  }
  return result;
}

function parseControl(value) {
  const [target, kind, ...rest] = tokens(value.trim());
  if (!target?.word || !kind?.word)
    throw new Error('Use SHEETS_CONTROL: <target> <checkbox|slider|date|text> [min..max] [step n] [label "text"].');
  const raw = target.word,
    type = kind.word.toLowerCase();
  if (raw.includes(".") && !raw.includes(".."))
    throw new Error("Shared inputs are read-only; controls edit this document's values.");
  const isField = /^[@$]/.test(raw);
  if (!isField && !namePattern.test(raw)) throw new Error(`Invalid constant name ${raw}.`);
  if (!CONTROL_KINDS.includes(type))
    throw new Error(`Unsupported control kind ${kind.word}. Use checkbox, slider, date or text.`);
  const control = { name: raw, target: raw, isField, kind: type };
  if (isField && raw.includes("..")) {
    const parts = raw.split("..");
    if (parts.length !== 2 || !parts[0] || !parts[1])
      throw new Error(`Invalid field range ${raw}. Use @row$col..@row$col.`);
    if (type !== "text") throw new Error("Range controls only support the text kind.");
    control.range = parts;
  }
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    const range = /^(.+?)\.\.(.+)$/.exec(token.word || "");
    if (range && control.min === undefined) [control.min, control.max] = [range[1], range[2]];
    else if (token.word?.toLowerCase() === "step" && rest[i + 1]?.word && control.step === undefined)
      control.step = rest[++i].word;
    else if (token.word?.toLowerCase() === "label" && rest[i + 1]?.quoted !== undefined && control.label === undefined) {
      control.label = rest[++i].quoted;
      if (control.label.length > CONTROL_LIMITS.label)
        throw new Error(`Labels are limited to ${CONTROL_LIMITS.label} characters.`);
    } else throw new Error(`Unexpected control option ${token.word ?? `"${token.quoted}"`}.`);
  }
  if (type === "slider") {
    if (control.min === undefined) throw new Error("Slider controls need a range such as 0..100.");
    Object.assign(control, sliderBounds(control.min, control.max, control.step));
  } else if (control.min !== undefined || control.step !== undefined)
    throw new Error(`${type[0].toUpperCase()}${type.slice(1)} controls take no range or step.`);
  return control;
}

/** Locate a constant's value token on its #+CONSTANTS: line; the last one wins, as in bindings. */
function constantSpan(lineText, name) {
  const prefix = /^\s*#\+CONSTANTS:/i.exec(lineText);
  if (!prefix) return null;
  let span = null;
  for (const match of lineText.slice(prefix[0].length).matchAll(/\S+/g))
    if (match[0].startsWith(`${name}=`))
      span = { column: prefix[0].length + match.index + name.length + 1, text: match[0].slice(name.length + 1) };
  return span;
}

function resolveCellRef(raw, table, bindings) {
  const namedCol = /^(@(?:[+-]?\d+|[<>]|[IVX]+))\$([A-Za-z][A-Za-z0-9_]*)$/.exec(raw);
  let ref = raw;
  if (namedCol) {
    const col = bindings.column(namedCol[2]);
    if (!col) throw new Error(`Unknown column name $${namedCol[2]}.`);
    ref = `${namedCol[1]}$${col}`;
  }
  if (!/^@(?:\d+|[<>])\$(?:\d+|[<>])$/.test(ref))
    throw new Error(`Field target ${raw} must be an absolute cell address such as @2$2 or @2$name.`);
  const [row, col] = address(ref, 1, 1, table);
  checkAddress(row, col, table);
  return [row, col];
}

function isCookieRow(row) {
  return (
    row.some((cell) => alignmentCookie.test(cell)) &&
    row.every((cell) => cell === "" || alignmentCookie.test(cell))
  );
}

function fieldLabel(control, info, row, col, named, isRange) {
  const firstCol = info.bindings.marked ? 2 : 1,
    hasHeader = info.table.hlines.length > 0 && info.table.hlines[0] >= 1 && row > info.table.hlines[0],
    header = hasHeader ? info.sourceRows[0][col - 1] : "",
    rowName = col > firstCol ? info.sourceRows[row - 1][firstCol - 1] : "";
  if (control.label !== undefined) {
    if (!isRange) return control.label;
    return rowName ? `${control.label} (${rowName})` : `${control.label} (@${row}$${col})`;
  }
  if (named) return `$${named}`;
  if (rowName && header) return `${rowName}, ${header}`;
  if (header) return `${header} (row ${row})`;
  return `@${row}$${col}`;
}

function resolveFieldTargets(control, info, constants, currentCount) {
  const named = /^\$([A-Za-z][A-Za-z0-9_]*)$/.exec(control.target);
  if (named) {
    const fieldName = named[1],
      field = info.bindings.fields.get(fieldName);
    if (!field) {
      if (info.bindings.column(fieldName))
        throw new Error(`$${fieldName} is a column name; use @row$${fieldName} to target a cell.`);
      if (constants.has(fieldName))
        throw new Error(`No named table field $${fieldName}; omit $ to control file constant $${fieldName}.`);
      throw new Error(`Unknown named table field $${fieldName}.`);
    }
    return [{ row: field.row, col: field.col, named: fieldName }];
  }
  if (control.range) {
    const [rA, cA] = resolveCellRef(control.range[0], info.table, info.bindings),
      [rB, cB] = resolveCellRef(control.range[1], info.table, info.bindings),
      r1 = Math.min(rA, rB),
      r2 = Math.max(rA, rB),
      c1 = Math.min(cA, cB),
      c2 = Math.max(cA, cB),
      count = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (currentCount + count > CONTROL_LIMITS.controls)
      throw new Error(`A document can declare at most ${CONTROL_LIMITS.controls} controls.`);
    const cells = [];
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++) cells.push({ row: r, col: c });
    return cells;
  }
  const [row, col] = resolveCellRef(control.target, info.table, info.bindings);
  return [{ row, col }];
}

function buildFieldDescriptor(control, info, cell, lines, line, seen, warnings) {
  const { row, col, named } = cell,
    ref = `@${row}$${col}`,
    id = `org-field:${info.index}:${row}:${col}`,
    rowCells = info.sourceRows[row - 1];
  if (info.bindings.marked && specialMarkers.has(rowCells[0]))
    throw new Error(`Cannot put a control on a special Org table row (${ref}).`);
  if (info.bindings.marked && col === 1)
    throw new Error(`Cannot put a control on the Org table marker column (${ref}).`);
  if (isCookieRow(rowCells))
    throw new Error(`Cannot put a control on an alignment cookie row (${ref}).`);
  if (info.formulaTargets.has(`${row},${col}`))
    throw new Error(`Target ${ref} is assigned by a formula and cannot be edited as an input.`);
  if (seen.has(id)) throw new Error(`Duplicate control for ${ref}; the first one is used.`);
  const raw = rowCells[col - 1],
    rawTableText = lines.slice(info.start, info.end).join("\n"),
    edit = {
      line: info.start + 1,
      endLine: info.end,
      column: 0,
      endColumn: lines[info.end - 1].length,
      length: rawTableText.length,
      text: rawTableText,
      eol: "\n",
      value: raw,
      row,
      col,
    },
    orgTable = {
      rows: info.sourceRows,
      hlines: info.table.hlines,
      layout: info.table.layout,
      columns: info.table.columns,
      indent: info.table.indent,
      row,
      col,
    },
    label = fieldLabel(control, info, row, col, named, Boolean(control.range));
  if (control.kind === "date") {
    const ts = parseOrgTimestamp(raw);
    if (!ts)
      throw new Error(`Date control ${ref} needs an Org timestamp such as <2026-11-01 Sun> or [2026-11-01 Sun].`);
    const timeSuffix = ts.hasTime
      ? ` ${String(ts.hour).padStart(2, "0")}:${String(ts.minute).padStart(2, "0")}`
      : "";
    return {
      id,
      kind: "date",
      label,
      value: `${String(ts.y).padStart(4, "0")}-${String(ts.m).padStart(2, "0")}-${String(ts.d).padStart(2, "0")}`,
      line,
      orgTable,
      edit,
      prefix: ts.active ? "<" : "[",
      suffix: `${timeSuffix}${ts.active ? ">" : "]"}`,
      weekday: true,
    };
  }
  if (control.kind === "checkbox") {
    if (!["0", "1"].includes(raw)) throw new Error(`Checkbox control ${ref} needs the value 0 or 1.`);
    return { id, kind: "checkbox", label, value: raw, line, orgTable, edit, on: "1", off: "0" };
  }
  if (control.kind === "slider") {
    if (!orgNumberPattern.test(raw)) throw new Error(`Slider control ${ref} needs a numeric cell value.`);
    if (!(Number(raw) >= Number(control.min) && Number(raw) <= Number(control.max)))
      warnings.push({
        line,
        severity: "warning",
        message: `${ref} = ${raw} is outside the slider range ${control.min}..${control.max}.`,
      });
    return {
      id,
      kind: "slider",
      label,
      value: raw,
      line,
      orgTable,
      edit,
      min: control.min,
      max: control.max,
      step: control.step,
    };
  }
  const numeric = raw !== "" && orgNumberPattern.test(raw);
  return {
    id,
    kind: "text",
    label,
    value: raw,
    line,
    orgTable,
    edit,
    ...(numeric ? { ...ORG_NUMBER, inputMode: "decimal" } : ORG_CELL_TEXT),
  };
}

export function orgControls(nodes, { constantEntries }, lines, diagnostics, tableInfos = []) {
  const constants = new Map(constantEntries.map((entry) => [entry.name, entry])),
    tableAfterOwner = new Map(),
    controls = [],
    seen = new Set();
  for (const info of tableInfos) {
    info.table.fieldControls = new Map();
    for (let i = info.afterLine; i < lines.length && /^[ \t]*#\+SHEETS_/i.test(lines[i]); i++)
      tableAfterOwner.set(i + 1, info);
  }
  for (const node of nodes.sort((a, b) => a.position.start.line - b.position.start.line)) {
    const line = node.position.start.line;
    try {
      if (controls.length >= CONTROL_LIMITS.controls)
        throw new Error(`A document can declare at most ${CONTROL_LIMITS.controls} controls.`);
      const control = parseControl(node.value || "");
      if (control.isField) {
        const info = tableAfterOwner.get(line);
        if (!info) throw new Error(`Field control ${control.target} must follow its table, after #+TBLFM:.`);
        const cells = resolveFieldTargets(control, info, constants, controls.length);
        const batch = [],
          batchSeen = new Set(),
          warnings = [];
        for (const cell of cells) {
          const item = buildFieldDescriptor(control, info, cell, lines, line, seen, warnings);
          if (batchSeen.has(item.id))
            throw new Error(`Duplicate control for @${cell.row}$${cell.col}; the first one is used.`);
          batchSeen.add(item.id);
          batch.push({ item, cell });
        }
        diagnostics.push(...warnings);
        for (const { item, cell } of batch) {
          seen.add(item.id);
          controls.push(item);
          info.table.fieldControls.set(`${cell.row - 1},${cell.col - 1}`, item);
        }
        continue;
      }
      const entry = constants.get(control.name);
      if (!entry) throw new Error(`No file constant $${control.name}; controls edit #+CONSTANTS: values.`);
      const id = `org-constant:${control.name}`;
      if (seen.has(id)) throw new Error(`Duplicate control for $${control.name}; the first one is used.`);
      if (control.kind === "date") {
        const ts = parseOrgTimestamp(entry.value);
        if (!ts)
          throw new Error(`Date control $${control.name} needs an Org timestamp such as <2026-11-01> or [2026-11-01].`);
        const span = constantSpan(lines[entry.line - 1] || "", control.name);
        if (!span || span.text !== entry.value) throw new Error(`Cannot locate $${control.name} on line ${entry.line}.`);
        seen.add(id);
        controls.push({
          id,
          kind: "date",
          label: control.label ?? `$${control.name}`,
          value: `${String(ts.y).padStart(4, "0")}-${String(ts.m).padStart(2, "0")}-${String(ts.d).padStart(2, "0")}`,
          line,
          edit: { line: entry.line, column: span.column, length: span.text.length, text: span.text },
          prefix: ts.active ? "<" : "[",
          suffix: ts.active ? ">" : "]",
        });
        continue;
      }
      if (!entry.valid) throw new Error(`$${control.name} is not a supported numeric constant.`);
      if (isOrgTimestamp(entry.value)) throw new Error(`$${control.name} is a timestamp; use a date control.`);
      const span = constantSpan(lines[entry.line - 1] || "", control.name);
      if (!span || span.text !== entry.value) throw new Error(`Cannot locate $${control.name} on line ${entry.line}.`);
      if (control.kind === "checkbox" && !["0", "1"].includes(entry.value))
        throw new Error(`Checkbox control $${control.name} needs the value 0 or 1.`);
      if (control.kind === "slider" && !(Number(entry.value) >= Number(control.min) && Number(entry.value) <= Number(control.max)))
        diagnostics.push({
          line,
          severity: "warning",
          message: `$${control.name} = ${entry.value} is outside the slider range ${control.min}..${control.max}.`,
        });
      seen.add(id);
      controls.push({
        id,
        kind: control.kind,
        label: control.label ?? `$${control.name}`,
        value: entry.value,
        line,
        edit: { line: entry.line, column: span.column, length: span.text.length, text: span.text },
        ...(control.kind === "slider" ? { min: control.min, max: control.max, step: control.step } : {}),
        ...(control.kind === "checkbox" ? { on: "1", off: "0" } : {}),
        ...(control.kind === "text" ? { ...ORG_NUMBER, inputMode: "decimal" } : {}),
      });
    } catch (error) {
      diagnostics.push({ line, message: `SHEETS_CONTROL: ${error.message}` });
    }
  }
  return controls;
}
