import { escapeHTML } from "./util.js";
import { alignOrgTable } from "./formats/org/table-align.js";

// Preview controls. Engines describe controls as plain data; the DOM only
// carries each control's id. Every write is validated against the descriptor.
export const CONTROL_LIMITS = Object.freeze({ controls: 64, label: 200, text: 1000, steps: 1000000 });
export const CONTROL_KINDS = Object.freeze(["checkbox", "slider", "date", "text"]);
export const INPUT_TYPES = Object.freeze({ checkbox: "checkbox", slider: "range", date: "date", text: "text" });
const decimalPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const isoDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const places = (text) => (/\.(\d*)$/.exec(text)?.[1].length ?? 0);

function daysInMonth(y, m) {
  if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
  return [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];
}

function isoWeekday(y, m, d) {
  const yp = y - (m <= 2 ? 1 : 0),
    era = Math.floor(yp / 400),
    yoe = yp - era * 400,
    doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1,
    doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy,
    day = era * 146097 + doe - 305;
  return WEEKDAYS[((day % 7) + 7) % 7];
}

/** Parse slider bounds; numbers are finite decimals without exponents. */
export function sliderBounds(min, max, step = "1") {
  for (const [name, value] of [["minimum", min], ["maximum", max], ["step", step]])
    if (!decimalPattern.test(value)) throw new Error(`Slider ${name} must be a decimal number.`);
  const [low, high, size] = [min, max, step].map(Number);
  if (!(low < high)) throw new Error("Slider minimum must be less than its maximum.");
  if (!(size > 0)) throw new Error("Slider step must be greater than zero.");
  if ((high - low) / size > CONTROL_LIMITS.steps)
    throw new Error(`A slider can have at most ${CONTROL_LIMITS.steps.toLocaleString("en-US")} steps.`);
  return { min, max, step };
}

/** Snap a browser range value to the declared grid, keeping decimal text exact. */
export function sliderText({ min, max, step }, value) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("Slider value must be a number.");
  const low = Number(min), size = Number(step), digits = Math.max(places(min), places(step));
  let n = Math.round((Math.min(Math.max(number, low), Number(max)) - low) / size);
  if (low + n * size > Number(max) + size * 1e-9) n--;
  return (low + n * size).toFixed(digits).replace(/^-(0(?:\.0*)?)$/, "$1");
}

function unescapeNumbatString(literal) {
  if (!literal.startsWith('"') || !literal.endsWith('"')) return literal;
  return literal.slice(1, -1).replace(/\\(["\\])/g, "$1");
}

/** Convert an input's state to source text, or throw a message for the reader. */
export function controlText(control, value) {
  switch (control.kind) {
    case "checkbox":
      return value ? control.on : control.off;
    case "slider":
      return `${sliderText(control, value)}${control.suffix || ""}`;
    case "date": {
      const text = String(value ?? "").trim(),
        match = isoDatePattern.exec(text);
      if (!match) throw new Error("Enter a valid date (YYYY-MM-DD).");
      const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
      if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m))
        throw new Error("Enter a valid date (YYYY-MM-DD).");
      const body = control.weekday ? `${text} ${isoWeekday(y, m, d)}` : text;
      return `${control.prefix ?? ""}${body}${control.suffix ?? ""}`;
    }
    case "text": {
      if (control.format === "numbat-string") {
        const raw = String(value ?? "");
        if (raw.length > CONTROL_LIMITS.text)
          throw new Error(`Values are limited to ${CONTROL_LIMITS.text} characters.`);
        if (/[\r\n]/.test(raw)) throw new Error("Values must fit on one line.");
        if (/[{}]/.test(raw))
          throw new Error("Numbat strings cannot contain { or } in a text control.");
        return `"${raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
      }
      const text = String(value).trim();
      if (!text) throw new Error("Enter a value.");
      if (text.length > CONTROL_LIMITS.text) throw new Error(`Values are limited to ${CONTROL_LIMITS.text} characters.`);
      if (/[\r\n]/.test(text)) throw new Error("Values must fit on one line.");
      if (control.pattern && !new RegExp(control.pattern, control.patternFlags || "").test(text))
        throw new Error(control.patternMessage || "Unsupported value.");
      return `${text}${control.suffix || ""}`;
    }
    default:
      throw new Error(`Unsupported control kind ${control.kind}.`);
  }
}

function lineOffset(source, line) {
  let offset = 0;
  for (let current = 1; current < line; current++) {
    offset = source.indexOf("\n", offset) + 1;
    if (!offset) throw new Error("Control line is outside the source.");
  }
  return offset;
}

/** Compute the replacement text for `control.edit` from validated value text. */
export function controlReplacement(control, valueText) {
  if (!control.orgTable) return valueText;
  const { row, col, rows, ...rest } = control.orgTable;
  const nextRows = rows.map((r, i) =>
    i === row - 1 ? r.map((c, j) => (j === col - 1 ? valueText : c)) : r,
  );
  return alignOrgTable({ ...rest, rows: nextRows }).join(control.edit.eol || "\n");
}

/**
 * Replace a control's span. `edit` is {line (one-based), column, length, text}
 * (plus optional endLine/endColumn for multi-line edits such as realigned Org tables).
 * A text mismatch means the source moved on.
 */
export function applyControlEdit(source, edit, text) {
  const start = lineOffset(source, edit.line) + edit.column;
  if (source.slice(start, start + edit.length) !== edit.text)
    throw new Error("The source changed; wait for the preview to update.");
  return source.slice(0, start) + text + source.slice(start + edit.length);
}

/** Descriptors after an edit, before the next render supplies fresh spans. */
export function shiftControls(controls, edit, text, valueText = text) {
  if (edit.endLine !== undefined) {
    const eol = edit.eol || "\n",
      sep = text.lastIndexOf(eol),
      lastLine = sep < 0 ? text : text.slice(sep + eol.length),
      endColumn = (edit.endLine === edit.line ? edit.column : 0) + lastLine.length,
      edited = controls.find(
        (c) =>
          c.orgTable &&
          c.edit.line === edit.line &&
          c.edit.endLine === edit.endLine &&
          c.edit.value === edit.value &&
          c.orgTable.row === edit.row &&
          c.orgTable.col === edit.col,
      );
    return controls.map((control) => {
      const other = control.edit;
      if (control.orgTable && other.line === edit.line && other.endLine === edit.endLine) {
        const rows = control.orgTable.rows.map((r, i) =>
          edited && i === edited.orgTable.row - 1
            ? r.map((cell, j) => (j === edited.orgTable.col - 1 ? valueText : cell))
            : r,
        );
        const sameCell = control === edited;
        const nextValue = sameCell
          ? control.kind === "date"
            ? (/\d{4}-\d{2}-\d{2}/.exec(valueText)?.[0] ?? valueText)
            : valueText
          : control.value;
        return {
          ...control,
          value: nextValue,
          orgTable: { ...control.orgTable, rows },
          edit: {
            ...other,
            length: text.length,
            text,
            endColumn,
            ...(sameCell ? { value: valueText } : {}),
          },
        };
      }
      return control;
    });
  }
  const delta = text.length - edit.length;
  return controls.map((control) => {
    const other = control.edit;
    if (other.line === edit.line && other.column === edit.column && other.endLine === undefined) {
      let value = text;
      if (control.kind === "date") value = /\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? text;
      else if (control.format === "numbat-string") value = unescapeNumbatString(text);
      else if (control.suffix && text.endsWith(control.suffix))
        value = text.slice(0, -control.suffix.length);
      return { ...control, value, edit: { ...other, length: text.length, text } };
    }
    if (other.line === edit.line && other.column > edit.column && other.endLine === undefined)
      return { ...control, edit: { ...other, column: other.column + delta } };
    return control;
  });
}

export function controlHTML(control) {
  const id = escapeHTML(control.id),
    label = `<span class="sheet-control-label">${escapeHTML(control.label)}</span>`,
    error = `<span class="sheet-control-error" data-control-error="${id}" aria-live="polite"></span>`;
  if (control.kind === "checkbox")
    return `<div class="sheet-control sheet-control-checkbox"><label><input type="checkbox" data-control="${id}"${control.value === control.on ? " checked" : ""}> ${label}</label>${error}</div>`;
  if (control.kind === "slider")
    return `<div class="sheet-control sheet-control-slider"><label>${label} <input type="range" data-control="${id}" min="${escapeHTML(control.min)}" max="${escapeHTML(control.max)}" step="${escapeHTML(control.step)}" value="${escapeHTML(control.value)}"></label> <output data-control-output="${id}">${escapeHTML(control.value + (control.suffix || ""))}</output>${error}</div>`;
  if (control.kind === "date")
    return `<div class="sheet-control sheet-control-date"><label>${label} <input type="date" data-control="${id}" value="${escapeHTML(control.value)}"></label>${error}</div>`;
  const unitHint = control.suffix ? ` <span class="sheet-control-unit">${escapeHTML(control.suffix.trim())}</span>` : "";
  return `<div class="sheet-control sheet-control-text"><label>${label} <input type="text" data-control="${id}" value="${escapeHTML(control.value)}" spellcheck="false" autocomplete="off"${control.inputMode ? ` inputmode="${escapeHTML(control.inputMode)}"` : ""}>${unitHint}</label>${error}</div>`;
}

/** Inline control HTML for a table cell, without a visible repeated label. */
export function cellControlHTML(control) {
  const id = escapeHTML(control.id),
    aria = escapeHTML(control.label),
    error = `<span class="sheet-control-error" data-control-error="${id}" aria-live="polite"></span>`;
  if (control.kind === "checkbox")
    return `<input class="org-cell-input" type="checkbox" data-control="${id}" aria-label="${aria}"${control.value === control.on ? " checked" : ""}>${error}`;
  if (control.kind === "slider")
    return `<span class="org-cell-slider"><input class="org-cell-input" type="range" data-control="${id}" min="${escapeHTML(control.min)}" max="${escapeHTML(control.max)}" step="${escapeHTML(control.step)}" value="${escapeHTML(control.value)}" aria-label="${aria}"><output data-control-output="${id}">${escapeHTML(control.value)}</output></span>${error}`;
  if (control.kind === "date")
    return `<input class="org-cell-input" type="date" data-control="${id}" value="${escapeHTML(control.value)}" aria-label="${aria}">${error}`;
  return `<input class="org-cell-input" type="text" data-control="${id}" value="${escapeHTML(control.value)}" aria-label="${aria}" spellcheck="false" autocomplete="off"${control.inputMode ? ` inputmode="${escapeHTML(control.inputMode)}"` : ""}>${error}`;
}
