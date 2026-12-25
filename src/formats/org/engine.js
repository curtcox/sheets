import { orgDocument, tableBindings, orgParserSource } from "./bindings.js";
import { evaluateCalc, formatCalc, parseModes } from "./calc.js";
import {
  address,
  cell,
  range,
  checkAddress,
  remoteValue,
} from "./references.js";
import { ORG_EMACS, validateProfile } from "../../compatibility-profiles.js";
import { formulaPrecedenceHints } from "./precedence-hints.js";
import { validateInputEntries } from "./inputs.js";
import { orgControls } from "./controls.js";
import { orgWatches, orgScenarios, orgSweeps } from "./what-if.js";
import { resolveDisplayFormats } from "./display-format.js";
import { alignOrgTable } from "../../table-align.js";
import { evaluateDraw, isLispFormula, lispModes, parseDraw, LispError } from "./draw.js";
const isHline = (line) => /^\s*\|[-+:]+\|?\s*$/.test(line);
export function parseTable(lines) {
  const rows = [],
    hlines = [],
    layout = [],
    indent = /^(\s*)\|/.exec(lines[0] || "")?.[1] || "";
  for (const line of lines) {
    if (isHline(line)) {
      hlines.push(rows.length);
      layout.push(null);
    } else {
      rows.push(
        line
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((s) => s.trim()),
      );
      layout.push(rows.length - 1);
    }
  }
  const columns = Math.max(0, ...rows.map((r) => r.length));
  rows.forEach((r) => {
    while (r.length < columns) r.push("");
  });
  return { rows, hlines, layout, columns, indent };
}
export function recalculateTable(
  table,
  formula,
  { line = 1, bindings, profile, remote, sharedInput, onFormula } = {},
) {
  validateProfile(profile, "org");
  const diagnostics = [];
  bindings ||= tableBindings(table, { diagnostics });
  // References become placeholders bound to their field text, as Org's
  // org-table-make-reference substitutes text before calling Calc.
  function calculate(expression, row, col, modes) {
    const refs = [];
    const bind = (ref) => `\uE000${refs.push(ref) - 1}\uE001`;
    expression = expression.replace(
      /\bremote\s*\(([^(),]*),([^()]*)\)/g,
      (_, name, ref) => {
        if (!remote)
          throw new Error(
            "Remote references need a same-document named table.",
          );
        return bind(remote(name, ref));
      },
    );
    const sharedReference = String.raw`\$[A-Za-z][A-Za-z0-9_]*\.[A-Za-z][A-Za-z0-9_]*`;
    if (new RegExp(`${sharedReference}\\s*\\.\\.|\\.\\.\\s*${sharedReference}`).test(expression))
      throw new Error("Shared-input references are scalar; imported ranges are unsupported.");
    expression = expression.replace(/\$([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)/g, (_, alias, name) => {
      if (!sharedInput) throw new Error(`Shared input ${alias} has not been loaded.`);
      return bind({ constant: sharedInput(alias, name) });
    });
    expression = expression.replace(/\$([A-Za-z][A-Za-z0-9_]*)/g, (_, name) => {
      const column = bindings.column(name);
      return column ? `$${column}` : bind({ constant: bindings.value(name) });
    });
    expression = expression.replace(
      /(@(?:[+-]?\d+|[<>]|[IVX]+)(?:\$(?:[+-]?\d+|[<>]))?|\$(?:[+-]?\d+|[<>]))\.\.(@(?:[+-]?\d+|[<>]|[IVX]+)(?:\$(?:[+-]?\d+|[<>]))?|\$(?:[+-]?\d+|[<>]))/g,
      (_, a, b) => bind({ range: range(table, a, b, row, col) }),
    );
    expression = expression.replace(
      /@(?:[+-]?\d+|[<>]|[IVX]+)(?:\$(?:[+-]?\d+|[<>]))?|\$(?:[+-]?\d+|[<>])/g,
      (ref) => {
        const [r, c] = address(ref, row, col, table);
        return bind({ field: cell(table, r, c) });
      },
    );
    return evaluateCalc(expression, refs, modes);
  }
  const assignments = [];
  for (const part of formula.split("::")) {
    const match = /^\s*([^=]+)=(.*)$/.exec(part);
    if (!match) {
      diagnostics.push({ line, message: "Invalid TBLFM assignment." });
      continue;
    }
    // Org splits the mode suffix at the last semicolon.
    const split = match[2].lastIndexOf(";"),
      expression = split < 0 ? match[2] : match[2].slice(0, split),
      modeText = split < 0 ? null : match[2].slice(split + 1);
    const target = match[1].trim(),
      named = /^\$([A-Za-z][A-Za-z0-9_]*)$/.exec(target),
      namedField = named && bindings.fields.get(named[1]),
      field = target.startsWith("@") || !!namedField,
      targets = [];
    try {
      const lisp = isLispFormula(expression);
      if (lisp) parseDraw(expression);
      const modes = lisp
        ? lispModes(modeText, bindings.format)
        : parseModes(modeText, bindings.format);
      if (named && !namedField)
        throw new Error(
          `Unknown named field target ${target}; use a numeric column target for a named column.`,
        );
      if (namedField) targets.push([namedField.row, namedField.col]);
      else if (field) {
        if (
          profile === ORG_EMACS &&
          !/^@(?:\d+|[<>])\$(?:\d+|[<>])$/.test(target)
        )
          throw new Error(
            "Emacs-order field targets require absolute @row$column addresses; target ranges are unsupported.",
          );
        targets.push(address(target, 1, 1, table));
      } else {
        if (profile === ORG_EMACS && !/^\$(?:\d+|[<>])$/.test(target))
          throw new Error(
            "Emacs-order column targets must be absolute numeric columns or boundaries; target ranges are unsupported.",
          );
        const first = bindings.marked
          ? 1
          : table.hlines.length
            ? table.hlines[0] + 1
            : 1;
        for (let row = first; row <= table.rows.length; row++) {
          const marker = table.rows[row - 1][0];
          if (
            /^[!$^_\/]$/.test(marker) ||
            (bindings.marked && !/^[#*]$/.test(marker))
          )
            continue;
          targets.push(address(target, row, 1, table));
        }
      }
      for (const [row, col] of targets) checkAddress(row, col, table);
      assignments.push({
        target,
        key: named ? named[1] : target,
        field,
        targets,
        expression: expression.trim(),
        modes,
        lisp,
      });
    } catch (error) {
      diagnostics.push({ line, message: error.message });
    }
  }
  // Lisp field arguments: column names and named fields read the current
  // row's field text; file constants are substituted as literal text.
  const lispReference = (ref, row, col) => {
    const name = /^\$([A-Za-z][A-Za-z0-9_]*)$/.exec(ref)?.[1];
    if (name) {
      const column = bindings.column(name),
        named = bindings.fields.get(name);
      if (column) return { field: cell(table, row, column) };
      if (named) return { field: cell(table, named.row, named.col) };
      return { constant: bindings.value(name) };
    }
    const [r, c] = address(ref, row, col, table);
    return { field: cell(table, r, c) };
  };
  const apply = (assignment, row, col) => {
    const { target, expression, modes } = assignment;
    onFormula?.({ row, col, expression, modes, line, lisp: assignment.lisp });
    if (assignment.lisp) {
      try {
        table.rows[row - 1][col - 1] = evaluateDraw(
          expression,
          (ref) => lispReference(ref, row, col),
          modes,
        );
      } catch (error) {
        if (error instanceof LispError) table.rows[row - 1][col - 1] = "#ERROR";
        diagnostics.push({
          line,
          ...(error instanceof LispError && { severity: "warning" }),
          message: `${target}, row ${row}: ${error instanceof LispError ? `Emacs writes #ERROR because ${error.message}.` : error.message}`,
        });
      }
      return;
    }
    try {
      table.rows[row - 1][col - 1] = formatCalc(
        calculate(expression, row, col, modes),
        modes,
      );
    } catch (error) {
      diagnostics.push({
        line,
        message: `${target}, row ${row}: ${error.message}`,
      });
    }
  };
  if (profile === ORG_EMACS) {
    // Org sorts stored targets lexically, applies columns within each row,
    // protects every field target, then evaluates the sorted field formulas.
    const fields = new Set(),
      columns = new Set(),
      raw = new Set();
    for (const assignment of assignments) {
      const { key, target, field, targets } = assignment;
      const identity = field
        ? targets.map(([r, c]) => `${r},${c}`)
        : [String(address(target, 1, 1, table)[1])];
      const seen = field ? fields : columns;
      if (raw.has(key) || identity.some((id) => seen.has(id)))
        diagnostics.push({
          line,
          message: `Duplicate formula target ${target}; several formulas cannot set the same field or column in Emacs order.`,
        });
      raw.add(key);
      identity.forEach((id) => seen.add(id));
    }
    if (diagnostics.length) return diagnostics;
    assignments.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const columnAssignments = assignments.filter((a) => !a.field);
    for (const assignment of columnAssignments)
      assignment.byRow = new Map(
        assignment.targets.map((target) => [target[0], target]),
      );
    for (let row = 1; row <= table.rows.length; row++) {
      for (const assignment of columnAssignments) {
        const target = assignment.byRow.get(row);
        if (target && !fields.has(`${target[0]},${target[1]}`))
          apply(assignment, ...target);
      }
    }
    for (const assignment of assignments.filter((a) => a.field))
      for (const target of assignment.targets) apply(assignment, ...target);
  } else {
    for (const assignment of assignments)
      for (const target of assignment.targets) apply(assignment, ...target);
  }
  return diagnostics;
}
export function tableSource(table) {
  return alignOrgTable(table);
}
export function recalculateOrg(src, { profile, inputs = new Map() } = {}) {
  validateProfile(profile, "org");
  src = orgParserSource(src);
  const lines = src.split("\n"),
    diagnostics = [],
    formulaHints = [],
    document = orgDocument(src, diagnostics);
  const sharedInputs = document.inputs.map((declaration) => {
    const loaded = inputs.get(declaration.alias), entry = { ...declaration };
    try {
      if (entry.error) throw new Error(entry.error);
      if (!loaded || loaded.cid !== entry.cid) throw new Error("Shared input has not been loaded for this CID.");
      if (loaded.error) throw new Error(loaded.error);
      entry.entries = validateInputEntries(loaded.entries);
    } catch (error) { entry.error = error.message; }
    return entry;
  });
  if (sharedInputs.some((entry) => entry.error))
    for (const entry of sharedInputs) {
      entry.error ||= "Other shared inputs failed; no shared values were applied.";
      delete entry.entries;
    }
  const sharedByAlias = new Map(sharedInputs.map((entry) => [entry.alias, entry]));
  for (const entry of sharedInputs)
    if (entry.error) diagnostics.push({ line: entry.line, message: `Shared input ${entry.alias || "declaration"}: ${entry.error}` });
  const sharedInput = (alias, name) => {
    const input = sharedByAlias.get(alias);
    if (!input || input.error) throw new Error(`Shared input ${alias} is unavailable; check its declaration and load diagnostics.`);
    const value = input.entries.find((entry) => entry.name === name)?.value;
    if (value === undefined) throw new Error(`Shared input ${alias} has no constant ${name}. Names are case-sensitive.`);
    return value;
  };
  const tables = document.starts.map((start) => {
    let end = start;
    const tableLines = [];
    while (end < lines.length && /^\s*\|/.test(lines[end]))
      tableLines.push(lines[end++]);
    return { start, end, table: parseTable(tableLines) };
  });
  const byStart = new Map(tables.map(({ start, table }) => [start, table]));
  // References read the current pass state. They never recursively recalculate
  // another table, so forward links, self references and cycles stay bounded.
  const remote = (name, ref) =>
    remoteValue(name, ref, byStart, document, (table) =>
      tableBindings(table, { constants: document.constants }),
    );
  const bindingsByStart = new Map(),
    tableInfos = [];
  for (const [tableIdx, { start, end, table }] of tables.entries()) {
    const sourceRows = table.rows.map((row) => row.slice()),
      formulaTargets = new Set();
    const bindings = tableBindings(table, {
      line: start + 1,
      constants: document.constants,
      diagnostics,
    });
    bindingsByStart.set(start, bindings);
    table.export = { formulas: [], constants: {}, fields: Object.fromEntries(bindings.fields), columns: {}, shared: {} };
    for (const name of new Set([...document.constants.keys(), ...table.rows.flatMap(row => row.slice(1).map(value => /^([A-Za-z][A-Za-z0-9_]*)\s*=/.exec(value)?.[1]).filter(Boolean))])) {
      try { table.export.constants[name] = bindings.value(name); } catch { /* Invalid values remain render diagnostics. */ }
    }
    for (const row of table.rows) for (const name of row) if (bindings.column(name)) table.export.columns[name] = bindings.column(name);
    for (const input of sharedInputs) for (const entry of input.entries || []) table.export.shared[`${input.alias}.${entry.name}`] = entry.value;
    let formulaIndex = end;
    if (profile === ORG_EMACS)
      while (formulaIndex < lines.length && !lines[formulaIndex].trim())
        formulaIndex++;
    while (
      formulaIndex < lines.length &&
      /^\s*#\+TBLFM:/i.test(lines[formulaIndex])
    ) {
      const formula = lines[formulaIndex].replace(/^\s*#\+TBLFM:\s*/i, "");
      diagnostics.push(
        ...recalculateTable(
          table,
          formula,
          {
            line: formulaIndex + 1,
            bindings,
            profile,
            remote,
            sharedInput,
            onFormula: (item) => {
              table.export.formulas.push(item);
              formulaTargets.add(`${item.row},${item.col}`);
            },
          },
        ),
      );
      if (document.precedenceHints)
        formulaHints.push(...formulaPrecedenceHints(formula, formulaIndex + 1));
      formulaIndex++;
      if (profile === ORG_EMACS) break; // Only the first stored formula line is active.
    }
    const afterLine = formulaIndex === end || /^\s*#\+TBLFM:/i.test(lines[formulaIndex - 1] || "") ? formulaIndex : end;
    tableInfos.push({ index: tableIdx + 1, start, end, afterLine, table, sourceRows, bindings, formulaTargets });
  }
  const displayFormats = resolveDisplayFormats(
    lines,
    tables,
    document.formatKeywords,
    bindingsByStart,
    diagnostics,
  );
  for (const { start, table } of tables) {
    const rules = displayFormats.get(start);
    if (rules) table.displayFormat = rules;
  }
  const controls = orgControls(document.controlKeywords, document, lines, diagnostics, tableInfos);
  const watches = orgWatches(document.watchKeywords, document, tableInfos, lines, diagnostics);
  const scenarios = orgScenarios(document.scenarioKeywords, controls, tableInfos, lines, diagnostics);
  const sweeps = orgSweeps(document.sweepKeywords, controls, watches, tableInfos, lines, diagnostics);
  const output = lines.slice();
  for (const { start, end, table } of tables.slice().reverse())
    output.splice(start, end - start, ...tableSource(table));
  return {
    tables, diagnostics: [...diagnostics, ...formulaHints], source: output.join("\n"),
    formulaHints,
    sharedInputs,
    fileConstants: document.constantEntries,
    controls,
    watches,
    scenarios,
    sweeps,
    workbook: { tables: tables.map(({ start, table }, index) => ({ ...table, name: [...document.namedTables].find(([, value]) => value === start)?.[0] || `Table ${index + 1}`, line: start + 1 })), diagnostics },
    showConstants: document.showConstants,
  };
}
