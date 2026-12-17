import { CONTROL_LIMITS, controlText } from "../../controls.js";
import { sweepPoints, WHATIF_LIMITS } from "../../what-if.js";
import { parseOrgTimestamp } from "./calc-date.js";
import { formatCellDisplay } from "./display-format.js";
import { address, checkAddress } from "./references.js";

// #+SHEETS_WATCH: profit=@>$5 breakeven=$breakeven
// #+SHEETS_SCENARIO: Low price=10 users=500
// Emacs ignores #+SHEETS_* keywords, so annotated documents calculate identically there.
const namePattern = /^[A-Za-z][A-Za-z0-9_]*$/;
const orgNumberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function tokenizeScenario(text) {
  const result = [];
  for (const m of text.matchAll(/([^\s"=]+)="([^"]*)"|([^\s"=]+)="[^"]*$|([^\s"=]+)=([^\s"]+)|"([^"]*)"|"[^"]*$|\S+/g)) {
    if (m[0].includes('"') && m[2] === undefined && m[6] === undefined)
      throw new Error("Close the quoted string.");
    if (m[1] !== undefined) result.push({ key: m[1], value: m[2], quoted: true });
    else if (m[4] !== undefined) result.push({ key: m[4], value: m[5], quoted: false });
    else if (m[6] !== undefined) result.push({ word: m[6], quoted: true });
    else result.push({ word: m[0], quoted: false });
  }
  return result;
}

function ownerTable(line, tableInfos, tableAfterOwner) {
  if (tableAfterOwner.has(line)) return tableAfterOwner.get(line);
  let best = null;
  for (const info of tableInfos) if (info.end <= line - 1) best = info;
  return best || tableInfos[0] || null;
}

function resolveCell(raw, info) {
  const namedCol = /^(@(?:[+-]?\d+|[<>]|[IVX]+))\$([A-Za-z][A-Za-z0-9_]*)$/.exec(raw);
  let ref = raw;
  if (namedCol) {
    const col = info.bindings.column(namedCol[2]);
    if (!col) throw new Error(`Unknown column name $${namedCol[2]}.`);
    ref = `${namedCol[1]}$${col}`;
  }
  if (!/^@(?:\d+|[<>])\$(?:\d+|[<>])$/.test(ref))
    throw new Error(`Cell reference ${raw} must use an absolute @row$col or @row$name address.`);
  const [row, col] = address(ref, 1, 1, info.table);
  checkAddress(row, col, info.table);
  return { row, col };
}

export function orgWatches(nodes, document, tableInfos, lines, diagnostics) {
  const watches = [],
    seen = new Set(),
    tableAfterOwner = new Map(),
    tableByStart = new Map(tableInfos.map((info) => [info.start, info]));
  for (const info of tableInfos)
    for (let i = info.afterLine; i < lines.length && /^[ \t]*#\+SHEETS_/i.test(lines[i]); i++)
      tableAfterOwner.set(i + 1, info);

  for (const node of nodes.sort((a, b) => a.position.start.line - b.position.start.line)) {
    const line = node.position.start.line,
      tokens = (node.value || "").trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) {
      diagnostics.push({ line, message: "SHEETS_WATCH: Use name=@row$col or name=$field." });
      continue;
    }
    for (const token of tokens) {
      try {
        if (watches.length >= WHATIF_LIMITS.watches)
          throw new Error(`A document can declare at most ${WHATIF_LIMITS.watches} watches.`);
        const eq = token.indexOf("=");
        if (eq <= 0 || eq === token.length - 1)
          throw new Error(`Invalid watch "${token}". Use name=@row$col or name=$field.`);
        const name = token.slice(0, eq),
          rawTarget = token.slice(eq + 1);
        if (!namePattern.test(name)) throw new Error(`Invalid watch name "${name}".`);
        if (seen.has(name)) throw new Error(`Duplicate watch "${name}"; the first one is used.`);

        let target = rawTarget,
          explicitTable = null;
        const colon = /^([A-Za-z0-9_.-]+):(.+)$/.exec(rawTarget);
        if (colon) {
          const start = document.namedTables.get(colon[1].toLowerCase());
          explicitTable = start !== undefined ? tableByStart.get(start) : null;
          if (!explicitTable) throw new Error(`Unknown table "${colon[1]}" in watch "${name}".`);
          target = colon[2];
        }

        if (target.startsWith("@")) {
          const info = explicitTable || ownerTable(line, tableInfos, tableAfterOwner);
          if (!info) throw new Error(`Watch "${name}" targets ${target}, but the document has no table.`);
          const { row, col } = resolveCell(target, info);
          seen.add(name);
          watches.push({ name, label: name, line, kind: "cell", tableIndex: info.index, row, col });
        } else {
          const fieldName = target.startsWith("$") ? target.slice(1) : target;
          if (!namePattern.test(fieldName)) throw new Error(`Invalid watch target "${rawTarget}".`);
          const info = explicitTable || ownerTable(line, tableInfos, tableAfterOwner);
          let field = info?.bindings.fields.get(fieldName),
            fieldInfo = info;
          if (!field && !explicitTable) {
            for (const candidate of tableInfos) {
              const found = candidate.bindings.fields.get(fieldName);
              if (found) {
                field = found;
                fieldInfo = candidate;
                break;
              }
            }
          }
          if (field && fieldInfo) {
            seen.add(name);
            watches.push({
              name,
              label: name,
              line,
              kind: "cell",
              tableIndex: fieldInfo.index,
              row: field.row,
              col: field.col,
            });
          } else if (!explicitTable && document.constants.has(fieldName)) {
            seen.add(name);
            watches.push({ name, label: name, line, kind: "constant", constant: fieldName });
          } else {
            throw new Error(`Unknown watch target "${rawTarget}".`);
          }
        }
      } catch (error) {
        diagnostics.push({ line, message: `SHEETS_WATCH: ${error.message}` });
      }
    }
  }
  return watches;
}

export function resolveOrgWatchValues(result, watches) {
  const values = {};
  for (const watch of watches) {
    if (watch.kind === "cell") {
      const table = result.tables[watch.tableIndex - 1]?.table;
      if (!table || !table.rows[watch.row - 1]) {
        values[watch.name] = { error: "Cell outside table." };
        continue;
      }
      const raw = table.rows[watch.row - 1][watch.col - 1] ?? "",
        rule = table.displayFormat?.[watch.col - 1],
        display = rule ? formatCellDisplay(raw, rule) : raw,
        number = orgNumberPattern.test(raw) ? Number(raw) : null;
      values[watch.name] = { raw, display, number };
    } else if (watch.kind === "constant") {
      const entry = result.fileConstants.find((item) => item.name === watch.constant);
      if (!entry) {
        values[watch.name] = { error: `Missing constant $${watch.constant}.` };
        continue;
      }
      const raw = entry.value,
        number = orgNumberPattern.test(raw) ? Number(raw) : null;
      values[watch.name] = { raw, display: raw, number };
    }
  }
  return values;
}

function coerceOrgScenarioValue(control, rawValue) {
  if (control.kind === "checkbox") {
    const low = String(rawValue).trim().toLowerCase();
    if (low === "1" || low === "true") return true;
    if (low === "0" || low === "false") return false;
    throw new Error(`Checkbox value for ${control.label} must be 0, 1, true or false.`);
  }
  if (control.kind === "date") {
    const ts = parseOrgTimestamp(rawValue);
    if (ts)
      return `${String(ts.y).padStart(4, "0")}-${String(ts.m).padStart(2, "0")}-${String(ts.d).padStart(2, "0")}`;
    return rawValue;
  }
  return rawValue;
}

export function orgScenarios(nodes, controls, tableInfos, lines, diagnostics) {
  const scenarios = [],
    seen = new Set(),
    byId = new Map(controls.map((c) => [c.id, c])),
    tableAfterOwner = new Map();
  for (const info of tableInfos)
    for (let i = info.afterLine; i < lines.length && /^[ \t]*#\+SHEETS_/i.test(lines[i]); i++)
      tableAfterOwner.set(i + 1, info);

  for (const node of nodes.sort((a, b) => a.position.start.line - b.position.start.line)) {
    const line = node.position.start.line;
    try {
      if (scenarios.length >= WHATIF_LIMITS.scenarios)
        throw new Error(`A document can declare at most ${WHATIF_LIMITS.scenarios} scenarios.`);
      const tokens = tokenizeScenario((node.value || "").trim());
      if (!tokens.length || tokens[0].word === undefined)
        throw new Error('Use SHEETS_SCENARIO: <name> <control>=<value> ...');
      const name = tokens[0].word;
      if (!name || name.length > CONTROL_LIMITS.label)
        throw new Error(`Scenario names must be 1–${CONTROL_LIMITS.label} characters.`);
      if (seen.has(name)) throw new Error(`Duplicate scenario "${name}"; the first one is used.`);
      const rest = tokens.slice(1);
      if (!rest.length) throw new Error(`Scenario "${name}" needs at least one control=value assignment.`);

      const assignments = [],
        assignedIds = new Set();
      for (const token of rest) {
        if (token.key === undefined)
          throw new Error(`Expected control=value in scenario "${name}", got "${token.word}".`);
        const key = token.key;
        let control = null;
        if (/^[@$]/.test(key)) {
          const info = ownerTable(line, tableInfos, tableAfterOwner);
          if (!info) throw new Error(`Scenario target ${key} requires a table.`);
          if (key.startsWith("$")) {
            const fieldName = key.slice(1),
              field = info.bindings.fields.get(fieldName);
            if (!field) throw new Error(`Unknown named table field ${key}.`);
            control = byId.get(`org-field:${info.index}:${field.row}:${field.col}`);
          } else {
            const { row, col } = resolveCell(key, info);
            control = byId.get(`org-field:${info.index}:${row}:${col}`);
          }
        } else {
          control = byId.get(`org-constant:${key}`);
        }
        if (!control)
          throw new Error(`No control declared for "${key}"; declare it with #+SHEETS_CONTROL: first.`);
        if (assignedIds.has(control.id))
          throw new Error(`Scenario "${name}" assigns "${key}" more than once.`);
        const value = coerceOrgScenarioValue(control, token.value);
        // Validate through the exact control serializer so invalid values are caught at declaration time.
        controlText(control, value);
        assignedIds.add(control.id);
        assignments.push({ controlId: control.id, target: key, value });
      }
      seen.add(name);
      scenarios.push({ name, line, assignments });
    } catch (error) {
      diagnostics.push({ line, message: `SHEETS_SCENARIO: ${error.message}` });
    }
  }
  return scenarios;
}

function resolveOrgControl(target, line, byId, tableInfos, tableAfterOwner) {
  if (/^[@$]/.test(target)) {
    const info = ownerTable(line, tableInfos, tableAfterOwner);
    if (!info) throw new Error(`Sweep target ${target} requires a table.`);
    if (target.startsWith("$")) {
      const fieldName = target.slice(1),
        field = info.bindings.fields.get(fieldName);
      if (!field) throw new Error(`Unknown named table field ${target}.`);
      return byId.get(`org-field:${info.index}:${field.row}:${field.col}`);
    }
    const { row, col } = resolveCell(target, info);
    return byId.get(`org-field:${info.index}:${row}:${col}`);
  }
  return byId.get(`org-constant:${target}`);
}

export function orgSweeps(nodes, controls, watches, tableInfos, lines, diagnostics) {
  const sweeps = [],
    byId = new Map(controls.map((c) => [c.id, c])),
    watchNames = new Set(watches.map((w) => w.name)),
    tableAfterOwner = new Map();
  for (const info of tableInfos)
    for (let i = info.afterLine; i < lines.length && /^[ \t]*#\+SHEETS_/i.test(lines[i]); i++)
      tableAfterOwner.set(i + 1, info);

  let totalPoints = 0;
  for (const node of nodes.sort((a, b) => a.position.start.line - b.position.start.line)) {
    const line = node.position.start.line;
    try {
      if (sweeps.length >= WHATIF_LIMITS.sweeps)
        throw new Error(`A document can declare at most ${WHATIF_LIMITS.sweeps} sweeps.`);
      const tokens = tokenizeScenario((node.value || "").trim());
      if (tokens.length < 3 || tokens[0].word === undefined)
        throw new Error('Use SHEETS_SWEEP: <control> <min>..<max> [step n] watch <name> ... [chart|nochart] [label "text"].');
      const target = tokens[0].word,
        control = resolveOrgControl(target, line, byId, tableInfos, tableAfterOwner);
      if (!control)
        throw new Error(`No control declared for "${target}"; declare it with #+SHEETS_CONTROL: first.`);
      if (control.kind !== "slider" && !(control.kind === "text" && control.inputMode === "decimal"))
        throw new Error(`Sweep target "${target}" must be a slider or numeric text control.`);

      let min, max, step = "1", chart = true, label, watchList = null;
      for (let i = 1; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.key !== undefined) throw new Error(`Unexpected sweep option ${tok.key}=${tok.value}.`);
        const w = tok.word, low = tok.quoted ? "" : w.toLowerCase();
        const range = !tok.quoted && /^(.+?)\.\.(.+)$/.exec(w);
        if (watchList !== null && !["chart", "nochart", "label"].includes(low)) {
          if (!watchNames.has(w)) throw new Error(`Unknown watch "${w}"; declare it with #+SHEETS_WATCH: first.`);
          if (!watchList.includes(w)) watchList.push(w);
          continue;
        }
        if (range && min === undefined) [min, max] = [range[1], range[2]];
        else if (low === "step" && tokens[i + 1]?.word !== undefined) step = tokens[++i].word;
        else if (low === "watch") watchList = [];
        else if (low === "chart") chart = true;
        else if (low === "nochart") chart = false;
        else if (low === "label" && tokens[i + 1]?.quoted) {
          label = tokens[++i].word;
          if (label.length > CONTROL_LIMITS.label)
            throw new Error(`Labels are limited to ${CONTROL_LIMITS.label} characters.`);
        } else throw new Error(`Unexpected sweep option "${w}".`);
      }
      if (min === undefined) throw new Error("Sweep needs a range such as 5..100.");
      if (!watchList || !watchList.length) throw new Error("Sweep needs watch <name>.");
      const points = sweepPoints({ min, max, step, maxPoints: WHATIF_LIMITS.sweepPoints });
      if (totalPoints + points.length > WHATIF_LIMITS.sweepPoints)
        throw new Error(`Total sweep points cannot exceed ${WHATIF_LIMITS.sweepPoints}.`);
      totalPoints += points.length;
      sweeps.push({
        controlId: control.id,
        target,
        inputLabel: control.label,
        min,
        max,
        step,
        watches: watchList,
        chart,
        label,
        line,
      });
    } catch (error) {
      diagnostics.push({ line, message: `SHEETS_SWEEP: ${error.message}` });
    }
  }
  return sweeps;
}
