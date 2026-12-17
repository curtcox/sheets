import { CONTROL_LIMITS, controlText } from "../../controls.js";
import { sweepPoints, WHATIF_LIMITS } from "../../what-if.js";
import {
  decimalText,
  firstDiagnosticLine,
  parsePlainNumber,
  probe,
  scanLineComment,
} from "./controls.js";

// Numbat what-if declarations:
//   #: watch profit [alias=var ...]
//   #: scenario Low price=10 USD users=500
// `#` comments are invisible to the Numbat CLI; type/unit checks use the pinned interpreter.
const identPattern = /^[A-Za-z_\p{L}][\w\p{L}]*$/u;

function parseScenarioLine(rest) {
  const trimmed = rest.trim();
  if (!trimmed) throw new Error('Use #: scenario <name> <var>=<value> ...');
  let name, tail;
  if (trimmed.startsWith('"')) {
    const m = /^"([^"]*)"([\s\S]*)$/.exec(trimmed);
    if (!m) throw new Error("Close the quoted scenario name.");
    name = m[1];
    tail = m[2].trim();
  } else {
    const m = /^(\S+)([\s\S]*)$/.exec(trimmed);
    name = m[1];
    tail = m[2].trim();
  }
  if (!name || name.length > CONTROL_LIMITS.label)
    throw new Error(`Scenario names must be 1–${CONTROL_LIMITS.label} characters.`);
  if (!tail) throw new Error(`Scenario "${name}" needs at least one var=value assignment.`);

  // Find each `<ident>=` outside double quotes so unit values like `10 USD` stay intact.
  const starts = [];
  let inQuotes = false;
  for (let i = 0; i < tail.length; i++) {
    const ch = tail[i];
    if (inQuotes) {
      if (ch === "\\") i++;
      else if (ch === '"') inQuotes = false;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (i === 0 || /\s/.test(tail[i - 1])) {
      const m = /^([A-Za-z_\p{L}][\w\p{L}]*)=/u.exec(tail.slice(i));
      if (m) {
        starts.push({ key: m[1], start: i, valueStart: i + m[0].length });
        i += m[0].length - 1;
      }
    }
  }
  if (inQuotes) throw new Error("Close the quoted scenario value.");
  if (!starts.length || starts[0].start !== 0)
    throw new Error(`Expected var=value assignments in scenario "${name}".`);
  const pairs = starts.map((item, index) => {
    const end = index + 1 < starts.length ? starts[index + 1].start : tail.length,
      rawValue = tail.slice(item.valueStart, end).trim();
    if (!rawValue) throw new Error(`Missing value for ${item.key} in scenario "${name}".`);
    return { key: item.key, rawValue };
  });
  return { name, pairs };
}

function coerceNumbatScenarioValue(control, rawValue, context) {
  const varName = control.id.replace(/^numbat:/, "");
  if (control.kind === "checkbox") {
    if (rawValue === "true") return true;
    if (rawValue === "false") return false;
    throw new Error(`Checkbox value for ${varName} must be true or false.`);
  }
  if (control.kind === "date") {
    const dt = /^datetime\(\s*"(\d{4}-\d{2}-\d{2})[^"\\]*"\s*\)$/.exec(rawValue);
    if (dt) return dt[1];
    const quoted = /^"(\d{4}-\d{2}-\d{2})"$/.exec(rawValue);
    if (quoted) return quoted[1];
    return rawValue;
  }
  if (control.kind === "text" && control.format === "numbat-string") {
    if (rawValue.startsWith('"')) {
      const m = /^"((?:[^"\\]|\\["\\])*)"$/.exec(rawValue);
      if (!m) throw new Error(`Invalid quoted string for ${varName}.`);
      return m[1].replace(/\\(["\\])/g, "$1");
    }
    return rawValue;
  }
  // Slider or numeric/quantity text: convert through the pinned interpreter to unit_of(var).
  const res = probe(context, `value_of((${rawValue}) -> unit_of(${varName}))`);
  if (res.isError)
    throw new Error(`Incompatible value "${rawValue}" for ${varName}: ${firstDiagnosticLine(res.text)}`);
  const num = parsePlainNumber(res.text);
  if (!num) throw new Error(`Value "${rawValue}" for ${varName} did not evaluate to a finite number.`);
  return decimalText(num);
}

/** Parse and validate `#: watch`, `#: scenario` and `#: sweep` lines against the evaluated context. */
export function numbatWhatIfDeclarations(src, controls, context, diagnostics) {
  const rawLines = src.split("\n"),
    watches = [],
    scenarios = [],
    sweeps = [],
    seenWatches = new Set(),
    seenScenarios = new Set(),
    byName = new Map(controls.map((c) => [c.id.replace(/^numbat:/, ""), c]));
  let inString = false,
    totalSweepPoints = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1,
      rawLine = rawLines[i].endsWith("\r") ? rawLines[i].slice(0, -1) : rawLines[i],
      bom = i === 0 && rawLine.startsWith("\uFEFF") ? 1 : 0,
      line = bom ? rawLine.slice(1) : rawLine,
      scan = scanLineComment(line, inString),
      hash = scan.comment;
    inString = scan.inString;
    if (hash < 0 || line[hash + 1] !== ":") continue;
    const directive = line.slice(hash + 2).trim(),
      head = /^(\S+)([\s\S]*)$/.exec(directive);
    if (!head) continue;
    const keyword = head[1].toLowerCase(),
      rest = head[2];

    if (keyword === "watch") {
      const tokens = rest.trim().split(/\s+/).filter(Boolean);
      if (!tokens.length) {
        diagnostics.push({ line: lineNum, message: "Watch: Use #: watch <variable> [alias=variable ...]." });
        continue;
      }
      for (const token of tokens) {
        try {
          if (watches.length >= WHATIF_LIMITS.watches)
            throw new Error(`A document can declare at most ${WHATIF_LIMITS.watches} watches.`);
          const eq = token.indexOf("=");
          const name = eq > 0 ? token.slice(0, eq) : token,
            varName = eq > 0 ? token.slice(eq + 1) : token;
          if (!identPattern.test(name) || !identPattern.test(varName))
            throw new Error(`Invalid watch "${token}". Use #: watch <variable> or alias=variable.`);
          if (seenWatches.has(name))
            throw new Error(`Duplicate watch "${name}"; the first one is used.`);
          const check = probe(context, varName);
          if (check.isError)
            throw new Error(`Cannot watch ${varName}: ${firstDiagnosticLine(check.text)}`);
          seenWatches.add(name);
          watches.push({ name, label: name, varName, line: lineNum });
        } catch (error) {
          diagnostics.push({ line: lineNum, message: `Watch: ${error.message}` });
        }
      }
    } else if (keyword === "scenario") {
      try {
        if (scenarios.length >= WHATIF_LIMITS.scenarios)
          throw new Error(`A document can declare at most ${WHATIF_LIMITS.scenarios} scenarios.`);
        const { name, pairs } = parseScenarioLine(rest);
        if (seenScenarios.has(name))
          throw new Error(`Duplicate scenario "${name}"; the first one is used.`);
        const assignments = [],
          assigned = new Set();
        for (const { key, rawValue } of pairs) {
          const control = byName.get(key);
          if (!control)
            throw new Error(`No control declared for "${key}"; add a #: control comment on let ${key} first.`);
          if (assigned.has(control.id))
            throw new Error(`Scenario "${name}" assigns "${key}" more than once.`);
          const value = coerceNumbatScenarioValue(control, rawValue, context);
          controlText(control, value);
          assigned.add(control.id);
          assignments.push({ controlId: control.id, target: key, value });
        }
        seenScenarios.add(name);
        scenarios.push({ name, line: lineNum, assignments });
      } catch (error) {
        diagnostics.push({ line: lineNum, message: `Scenario: ${error.message}` });
      }
    } else if (keyword === "sweep") {
      try {
        if (sweeps.length >= WHATIF_LIMITS.sweeps)
          throw new Error(`A document can declare at most ${WHATIF_LIMITS.sweeps} sweeps.`);
        let body = rest.trim(),
          label;
        const labelMatch = /(?:^|\s)label\s+("([^"]*)"|("[^"]*)$)/i.exec(body);
        if (labelMatch) {
          if (labelMatch[3] !== undefined) throw new Error("Close the quoted label.");
          label = labelMatch[2];
          if (label.length > CONTROL_LIMITS.label)
            throw new Error(`Labels are limited to ${CONTROL_LIMITS.label} characters.`);
          body = (body.slice(0, labelMatch.index) + " " + body.slice(labelMatch.index + labelMatch[0].length)).trim();
        }
        const watchSplit = /\bwatch\b/i.exec(body);
        if (!watchSplit)
          throw new Error('Use #: sweep <var> <min> .. <max> [step n] watch <name> ... [chart|nochart].');
        const left = body.slice(0, watchSplit.index).trim(),
          right = body.slice(watchSplit.index + watchSplit[0].length).trim();
        const varMatch = /^([A-Za-z_\p{L}][\w\p{L}]*)\s+([\s\S]+)$/u.exec(left);
        if (!varMatch) throw new Error("Sweep needs a control variable and a range.");
        const varName = varMatch[1],
          rangeSpec = varMatch[2].trim(),
          control = byName.get(varName);
        if (!control)
          throw new Error(`No control declared for "${varName}"; add a #: control comment on let ${varName} first.`);
        if (control.kind !== "slider" && !(control.kind === "text" && control.inputMode === "decimal"))
          throw new Error(`Sweep target "${varName}" must be a slider or numeric text control.`);
        const dots = rangeSpec.indexOf("..");
        if (dots < 0 || rangeSpec.indexOf("..", dots + 2) >= 0)
          throw new Error("Sweep needs a range such as 5 USD .. 100 USD.");
        const minExpr = rangeSpec.slice(0, dots).trim(),
          afterDots = rangeSpec.slice(dots + 2).trim();
        let maxExpr = afterDots,
          stepExpr = null;
        const stepMatch = /(?:^|\s)step(?:\s+([\s\S]+))?$/i.exec(afterDots);
        if (stepMatch) {
          maxExpr = afterDots.slice(0, stepMatch.index).trim();
          stepExpr = (stepMatch[1] || "").trim();
          if (!stepExpr) throw new Error("Sweep step needs a value after step.");
        }
        if (!minExpr || !maxExpr) throw new Error("Sweep needs both minimum and maximum bounds.");
        const convert = (expr, role) => {
          const res = probe(context, `value_of((${expr}) -> unit_of(${varName}))`);
          if (res.isError)
            throw new Error(`Incompatible sweep ${role} "${expr}" for ${varName}: ${firstDiagnosticLine(res.text)}`);
          const num = parsePlainNumber(res.text);
          if (!num) throw new Error(`Sweep ${role} "${expr}" did not evaluate to a finite number.`);
          return decimalText(num);
        };
        const min = convert(minExpr, "minimum"),
          max = convert(maxExpr, "maximum"),
          step = stepExpr ? convert(stepExpr, "step") : "1";
        let chart = true;
        const watchList = [];
        for (const tok of right.split(/\s+/).filter(Boolean)) {
          const low = tok.toLowerCase();
          if (low === "chart") chart = true;
          else if (low === "nochart") chart = false;
          else {
            if (!seenWatches.has(tok))
              throw new Error(`Unknown watch "${tok}"; declare it with #: watch first.`);
            if (!watchList.includes(tok)) watchList.push(tok);
          }
        }
        if (!watchList.length) throw new Error("Sweep needs at least one watched output after watch.");
        const pts = sweepPoints({
          min,
          max,
          step,
          suffix: control.suffix || "",
          maxPoints: WHATIF_LIMITS.sweepPoints,
        });
        if (totalSweepPoints + pts.length > WHATIF_LIMITS.sweepPoints)
          throw new Error(`Total sweep points cannot exceed ${WHATIF_LIMITS.sweepPoints}.`);
        totalSweepPoints += pts.length;
        sweeps.push({
          controlId: control.id,
          target: varName,
          inputLabel: control.label,
          min,
          max,
          step,
          suffix: control.suffix || "",
          watches: watchList,
          chart,
          label,
          line: lineNum,
        });
      } catch (error) {
        diagnostics.push({ line: lineNum, message: `Sweep: ${error.message}` });
      }
    }
  }
  return { watches, scenarios, sweeps };
}

function parseWatchDisplay(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^=\s*(.+)$/.exec(lines[i]);
    if (m) {
      const cleaned = m[1].replace(/\s+\[[^\]]+\]\s*$/, "").trim();
      if (cleaned.startsWith('"') && cleaned.endsWith('"'))
        return cleaned.slice(1, -1).replace(/\\(["\\])/g, "$1");
      return cleaned;
    }
  }
  return text;
}

/** Read current formatted and numeric values for every declared watch from `context`. */
export function resolveNumbatWatchValues(context, watches) {
  const values = {};
  for (const watch of watches) {
    const expr = watch.varName || watch.name,
      res = probe(context, expr);
    if (res.isError) {
      values[watch.name] = { error: firstDiagnosticLine(res.text) };
      continue;
    }
    const raw = parseWatchDisplay(res.text),
      numProbe = probe(context, `value_of(${expr})`),
      numStr = !numProbe.isError ? parsePlainNumber(numProbe.text) : null,
      number = numStr !== null && Number.isFinite(Number(numStr)) ? Number(numStr) : null;
    values[watch.name] = { raw, display: raw, number };
  }
  return values;
}
