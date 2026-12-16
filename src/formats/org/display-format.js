// Opt-in preview number/currency grouping for Org tables (#+SHEETS_FORMAT:).
// Presentation-only: table.rows, recalculatedSource, Calc formulas and Excel
// workbook numbers stay raw ungrouped Calc text so Emacs compatibility and
// downstream calculations are never affected by commas or currency symbols.

const PLAIN_NUMBER = /^([+-]?)(\d+)(\.\d+)?$/;
const PREFIXED_CURRENCY = /^([+-]?)([$€£¥])(\s*)([+-]?)(\d+)(\.\d+)?$/;
const BAD_CURRENCY_CHARS = /[\x00-\x1f\x7f<>&"']/;

export function groupDigits(integer) {
  return integer.length >= 4
    ? integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    : integer;
}

/** Format one rendered cell string according to a column rule (presentation only). */
export function formatCellDisplay(cell, rule) {
  if (!rule || rule.mode === "none" || typeof cell !== "string" || !cell)
    return cell;
  const plain = PLAIN_NUMBER.exec(cell);
  if (plain) {
    const [, sign, integer, fraction = ""] = plain;
    const grouped = groupDigits(integer);
    if (rule.mode === "currency")
      return `${sign}${rule.currency}${grouped}${fraction}`;
    return `${sign}${grouped}${fraction}`;
  }
  const prefixed = PREFIXED_CURRENCY.exec(cell);
  if (prefixed) {
    const [, sign1, symbol, space, sign2, integer, fraction = ""] = prefixed;
    if (sign1 && sign2) return cell;
    return `${sign1}${symbol}${space}${sign2}${groupDigits(integer)}${fraction}`;
  }
  return cell;
}

/** Parse one #+SHEETS_FORMAT: directive value into { mode, currency, cols } or error. */
export function parseFormatDirective(raw, { tableScoped = false } = {}) {
  const text = (raw || "").trim();
  if (!text)
    return {
      error: tableScoped
        ? "Missing SHEETS_FORMAT option. Use group, none, or currency:<symbol> (optionally with cols:(...))."
        : "Missing SHEETS_FORMAT option. Use group or none.",
    };
  let rest = text;
  let cols = null;
  let mode = null;
  let currency = null;

  const colsMatch = /(?:^|\s)cols:\s*\(([^)]*)\)/i.exec(rest);
  if (colsMatch) {
    if (!tableScoped)
      return {
        error: "Table-specific SHEETS_FORMAT option cols: must appear directly above a table.",
      };
    const items = colsMatch[1].trim().split(/\s+/).filter(Boolean);
    if (!items.length)
      return { error: "SHEETS_FORMAT cols: list must contain at least one column." };
    cols = items;
    rest = (
      rest.slice(0, colsMatch.index) +
      " " +
      rest.slice(colsMatch.index + colsMatch[0].length)
    ).trim();
  }

  const currencyMatch = /(?:^|\s)currency:(?:"([^"]+)"|(\S+))/i.exec(rest);
  if (currencyMatch) {
    if (!tableScoped)
      return {
        error: "Table-specific SHEETS_FORMAT option currency: must appear directly above a table.",
      };
    const sym = currencyMatch[1] ?? currencyMatch[2];
    if (!sym || sym.length > 8 || BAD_CURRENCY_CHARS.test(sym))
      return {
        error: "SHEETS_FORMAT currency: symbol must be 1–8 safe characters.",
      };
    currency = sym;
    mode = "currency";
    rest = (
      rest.slice(0, currencyMatch.index) +
      " " +
      rest.slice(currencyMatch.index + currencyMatch[0].length)
    ).trim();
  }

  for (const token of rest.split(/\s+/).filter(Boolean)) {
    const lower = token.toLowerCase();
    if (lower === "group" || lower === "thousands") {
      if (mode === "none")
        return { error: "SHEETS_FORMAT cannot combine none with group." };
      if (!mode) mode = "group";
    } else if (lower === "none") {
      if (mode && mode !== "none")
        return { error: "SHEETS_FORMAT cannot combine none with group or currency:." };
      mode = "none";
    } else {
      return {
        error: `Unsupported SHEETS_FORMAT option "${token}". Use ${tableScoped ? "group, none, currency:<symbol>, or cols:(...)" : "group or none"}.`,
      };
    }
  }

  if (!mode)
    return {
      error: "SHEETS_FORMAT requires group, none, or currency:<symbol>.",
    };
  return { mode, currency, cols };
}

/**
 * Resolve document-level and table-attached #+SHEETS_FORMAT: keywords.
 * Table-attached directives sit in the contiguous #+ block directly above a table.
 */
export function resolveDisplayFormats(lines, tables, formatKeywords, bindingsByStart, diagnostics) {
  // Identify which 1-based lines belong to each table's contiguous #+ header block.
  const tableBlockOwner = new Map();
  for (const { start } of tables) {
    for (let i = start - 1; i >= 0 && /^[ \t\f\v]*#\+/.test(lines[i]); i--)
      tableBlockOwner.set(i + 1, start);
  }

  const sorted = formatKeywords
    .slice()
    .sort((a, b) => a.position.start.line - b.position.start.line);

  let documentRule = null;
  const tableDirectives = new Map();

  for (const node of sorted) {
    const line = node.position.start.line;
    const owner = tableBlockOwner.get(line);
    if (owner !== undefined) {
      if (!tableDirectives.has(owner)) tableDirectives.set(owner, []);
      tableDirectives.get(owner).push({ line, value: node.value || "" });
    } else {
      const parsed = parseFormatDirective(node.value || "", { tableScoped: false });
      if (parsed.error) {
        diagnostics.push({ line, severity: "warning", message: parsed.error });
        documentRule = null;
      } else {
        documentRule = parsed.mode === "group" ? { mode: "group" } : null;
      }
    }
  }

  const byStart = new Map();
  for (const { start, table } of tables) {
    const rules = Array.from({ length: table.columns }, () => documentRule);
    const bindings = bindingsByStart.get(start);
    for (const { line, value } of tableDirectives.get(start) || []) {
      const parsed = parseFormatDirective(value, { tableScoped: true });
      if (parsed.error) {
        diagnostics.push({ line, severity: "warning", message: parsed.error });
        continue;
      }
      const rule =
        parsed.mode === "none"
          ? null
          : parsed.mode === "currency"
            ? { mode: "currency", currency: parsed.currency }
            : { mode: "group" };
      if (!parsed.cols) {
        for (let c = 0; c < table.columns; c++) rules[c] = rule;
        continue;
      }
      for (const selector of parsed.cols) {
        const numeric = /^\$?(\d+)$/.exec(selector);
        let colIndex = null;
        if (numeric) {
          colIndex = Number(numeric[1]);
        } else {
          const name = selector.startsWith("$") ? selector.slice(1) : selector;
          colIndex = bindings?.column(name) ?? null;
        }
        if (!colIndex || colIndex < 1 || colIndex > table.columns) {
          diagnostics.push({
            line,
            severity: "warning",
            message: `SHEETS_FORMAT column "${selector}" does not match a column in this table.`,
          });
          continue;
        }
        rules[colIndex - 1] = rule;
      }
    }
    if (rules.some(Boolean)) byStart.set(start, rules);
  }
  return byStart;
}
