import {
  applyControlEdit,
  controlReplacement,
  controlText,
  shiftControls,
  sliderBounds,
} from "./controls.js";
import { chartSVG } from "./charts.js";
import { abortError, escapeHTML } from "./util.js";

// Shared what-if evaluation engine (DOM-free): scenario comparison, sweeps and
// goal seek all substitute values through the exact same serializer that live
// control write-back uses, then evaluate with the normal format engine.
export const WHATIF_LIMITS = Object.freeze({
  scenarios: 8,
  watches: 32,
  sweeps: 4,
  sweepPoints: 200,
  goalSeekEvaluations: 100,
  deadlineMs: 20_000,
});
const decimalPlaces = (text) => (/\.(\d*)$/.exec(String(text))?.[1].length ?? 0);

function checkBudget(signal, deadline) {
  signal?.throwIfAborted();
  if (deadline !== undefined && Date.now() > deadline)
    throw new Error("What-if evaluation exceeded its time limit.");
}

/**
 * Apply a list of `{ controlId, value }` assignments to `src` through the same
 * validation, serialization and table-realignment path as interactive controls.
 */
export function applyAssignments(src, controls, assignments) {
  let nextSrc = src,
    currentControls = controls;
  const applied = [];
  for (const { controlId, value } of assignments) {
    const control = currentControls.find((item) => item.id === controlId);
    if (!control) throw new Error(`Unknown control ${controlId}.`);
    const valueText = controlText(control, value),
      currentValue = control.edit.value ?? control.edit.text;
    if (valueText !== currentValue) {
      const replacement = controlReplacement(control, valueText);
      nextSrc = applyControlEdit(nextSrc, control.edit, replacement);
      currentControls = shiftControls(
        currentControls,
        control.edit,
        replacement,
        valueText,
      );
    }
    applied.push({ controlId, valueText });
  }
  return { src: nextSrc, controls: currentControls, applied };
}

/**
 * Evaluate the current document and every declared scenario via `evaluate`,
 * enforcing scenario count limits, AbortSignal and deadline.
 */
export async function evaluateScenarios(
  src,
  {
    watches = [],
    scenarios = [],
    evaluate,
    signal,
    deadlineMs = WHATIF_LIMITS.deadlineMs,
    maxScenarios = WHATIF_LIMITS.scenarios,
    currentValues,
  } = {},
) {
  if (signal?.aborted) throw abortError();
  if (scenarios.length > maxScenarios)
    throw new Error(`At most ${maxScenarios} scenarios can be evaluated.`);
  const deadline = Number.isFinite(deadlineMs) ? Date.now() + deadlineMs : undefined;
  const columns = [];
  if (currentValues) {
    columns.push({ name: "Current", current: true, values: currentValues, diagnostics: [] });
  } else {
    checkBudget(signal, deadline);
    const base = await evaluate(src, [], watches, { signal });
    columns.push({
      name: "Current",
      current: true,
      values: base.values,
      diagnostics: base.diagnostics || [],
    });
  }
  for (const scenario of scenarios) {
    checkBudget(signal, deadline);
    const evaluated = await evaluate(src, scenario.assignments, watches, { signal });
    columns.push({
      name: scenario.name,
      current: false,
      values: evaluated.values,
      diagnostics: evaluated.diagnostics || [],
    });
  }
  checkBudget(signal, deadline);
  return { watches, columns };
}

/** Render interactive scenario buttons and static side-by-side comparison table. */
export function whatIfHTML({ watches = [], scenarios = [], columns = [] } = {}) {
  if (!watches.length && !scenarios.length) return "";
  const parts = ['<section class="sheet-whatif" aria-label="What-if scenarios">'];
  if (scenarios.length) {
    const buttons = scenarios
      .map(
        (s) =>
          `<button type="button" class="sheet-scenario-button" data-action="apply-scenario" data-scenario="${escapeHTML(s.name)}">${escapeHTML(s.name)}</button>`,
      )
      .join("");
    parts.push(
      `<div class="sheet-scenario-bar"><span class="sheet-scenario-label">Scenarios</span>${buttons}</div>`,
    );
  }
  if (watches.length && columns.length) {
    const headers = columns
      .map((col) => `<th scope="col">${escapeHTML(col.name)}</th>`)
      .join("");
    const body = watches
      .map((watch) => {
        const cells = columns
          .map((col) => {
            const entry = col.values?.[watch.name];
            if (!entry || entry.error)
              return `<td class="error">${escapeHTML(entry?.error || "Error")}</td>`;
            return `<td class="sheet-watch-value">${escapeHTML(entry.display ?? entry.raw ?? "")}</td>`;
          })
          .join("");
        return `<tr><th scope="row">${escapeHTML(watch.label || watch.name)}</th>${cells}</tr>`;
      })
      .join("");
    parts.push(
      `<div class="org-table-scroll" role="region" aria-label="Scenario comparison" tabindex="0"><table class="sheet-comparison"><caption>${scenarios.length ? "Scenario comparison" : "Watched outputs"}</caption><thead><tr><th scope="col">Output</th>${headers}</tr></thead><tbody>${body}</tbody></table></div>`,
    );
  }
  parts.push("</section>");
  return parts.join("");
}

/** Generate exact decimal sweep points from min..max with step, bounded by maxPoints. */
export function sweepPoints({ min, max, step = "1", suffix = "", maxPoints = WHATIF_LIMITS.sweepPoints }) {
  const bounds = sliderBounds(String(min), String(max), String(step));
  const low = Number(bounds.min),
    high = Number(bounds.max),
    size = Number(bounds.step),
    digits = Math.max(decimalPlaces(bounds.min), decimalPlaces(bounds.step)),
    estimated = Math.floor((high - low) / size + 1e-9) + 1;
  if (estimated > maxPoints)
    throw new Error(`A sweep can have at most ${maxPoints} points (requested ${estimated}).`);
  const points = [];
  for (let i = 0; i < estimated; i++) {
    const num = low + i * size;
    if (num > high + size * 1e-9) break;
    const value = num.toFixed(digits).replace(/^-(0(?:\.0*)?)$/, "$1");
    points.push({ value, number: Number(value), inputDisplay: `${value}${suffix || ""}` });
  }
  if (!points.length) throw new Error("Sweep produced no points.");
  return points;
}

/**
 * Evaluate a one-input sweep via `evaluate`, enforcing point limits,
 * AbortSignal and deadline.
 */
export async function evaluateSweep(
  src,
  {
    sweep,
    watches = [],
    evaluate,
    signal,
    deadlineMs = WHATIF_LIMITS.deadlineMs,
    maxPoints = WHATIF_LIMITS.sweepPoints,
  } = {},
) {
  if (signal?.aborted) throw abortError();
  const points = sweepPoints({
    min: sweep.min,
    max: sweep.max,
    step: sweep.step,
    suffix: sweep.suffix,
    maxPoints,
  });
  const selected = sweep.watches
    .map((name) => watches.find((w) => w.name === name))
    .filter(Boolean);
  const deadline = Number.isFinite(deadlineMs) ? Date.now() + deadlineMs : undefined;
  const rows = [];
  for (const point of points) {
    checkBudget(signal, deadline);
    const evaluated = await evaluate(
      src,
      [{ controlId: sweep.controlId, value: point.value }],
      selected,
      { signal },
    );
    rows.push({
      input: point.value,
      inputDisplay: point.inputDisplay,
      number: point.number,
      values: evaluated.values,
      diagnostics: evaluated.diagnostics || [],
    });
  }
  checkBudget(signal, deadline);
  return { sweep, watches: selected, rows };
}

/** Render a declarative sweep as an optional CHART-1 SVG line chart plus a table. */
export function sweepHTML({ sweep, watches = [], rows = [] } = {}) {
  if (!sweep || !rows.length || !watches.length) return "";
  const title = sweep.label || `Sweep: ${sweep.inputLabel}`,
    parts = [`<section class="sheet-sweep" aria-label="${escapeHTML(title)}">`];
  if (sweep.chart !== false && rows.length >= 2) {
    const numericSeries = watches
      .map((w) => ({
        label: w.label || w.name,
        values: rows.map((r) => {
          const v = r.values?.[w.name]?.number;
          return typeof v === "number" && Number.isFinite(v) ? v : null;
        }),
        text: rows.map((r) => r.values?.[w.name]?.display ?? ""),
      }))
      .filter((s) => s.values.filter((v) => v !== null).length >= 2);
    if (numericSeries.length) {
      const rendered = chartSVG({
        kind: "line",
        title,
        x: {
          type: "number",
          label: sweep.inputLabel,
          values: rows.map((r) => r.number),
          text: rows.map((r) => r.inputDisplay),
        },
        series: numericSeries,
      });
      parts.push(
        `<figure class="chart-figure">${rendered.svg}<figcaption>${escapeHTML(rendered.summary)}</figcaption></figure>`,
      );
    }
  }
  const head = watches.map((w) => `<th scope="col">${escapeHTML(w.label || w.name)}</th>`).join(""),
    body = rows
      .map((row) => {
        const cells = watches
          .map((w) => {
            const entry = row.values?.[w.name];
            if (!entry || entry.error)
              return `<td class="error">${escapeHTML(entry?.error || "Error")}</td>`;
            return `<td class="sheet-watch-value">${escapeHTML(entry.display ?? entry.raw ?? "")}</td>`;
          })
          .join("");
        return `<tr><th scope="row" class="sheet-watch-value">${escapeHTML(row.inputDisplay)}</th>${cells}</tr>`;
      })
      .join("");
  parts.push(
    `<div class="org-table-scroll" role="region" aria-label="${escapeHTML(title)}" tabindex="0"><table class="sheet-comparison sheet-sweep-table"><caption>${escapeHTML(title)}</caption><thead><tr><th scope="col">${escapeHTML(sweep.inputLabel)}</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`,
  );
  parts.push("</section>");
  return parts.join("");
}
