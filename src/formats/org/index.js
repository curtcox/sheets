import { plugin } from "../registry.js";
import * as orga from "../../../vendor/orga.js";
import { recalculateOrg } from "./engine.js";
import { escapeHTML } from "../../util.js";
import { renderOrgTable } from "./table-html.js";
import { orgParserSource } from "./bindings.js";
import { renderFileConstants } from "./constants-html.js";
import { loadOrgInputs } from "./inputs.js";
import { renderSharedInputs } from "./inputs-html.js";
import { controlHTML } from "../../controls.js";
import { applyAssignments, sweepHTML, sweepPoints, WHATIF_LIMITS, whatIfHTML } from "../../what-if.js";
import { resolveOrgWatchValues } from "./what-if.js";
import { tableSource, pictureSource } from "./insert.js";
import { orgCharts } from "./plot.js";
// `context.control(line)` renders a SHEETS_CONTROL keyword at its slice-relative line.
function nodeHTML(node, context = {}) {
  const child = (n) => nodeHTML(n, context),
    children = () => (node.children || []).map(child).join("");
  switch (node.type) {
    case "text": {
      const text = escapeHTML(node.value),
        tag = {
          bold: "strong",
          italic: "em",
          underline: "u",
          strikeThrough: "del",
          code: "code",
          verbatim: "code",
        }[node.style];
      return tag ? `<${tag}>${text}</${tag}>` : text;
    }
    case "headline": {
      const level = Math.min(node.level || 2, 6),
        title = (node.children || [])
          .filter((n) => !["todo", "tags"].includes(n.type))
          .map(child)
          .join("");
      // Org's HTML export shows TODO keywords and tags by default.
      return `<h${level}>${node.keyword ? `<span class="org-todo">${escapeHTML(node.keyword)}</span> ` : ""}${title}${node.tags?.length ? ` <span class="org-tags">${node.tags.map(escapeHTML).join(" ")}</span>` : ""}</h${level}>`;
    }
    case "planning":
      // Org omits planning lines and these drawers from exports by default.
      return "";
    case "drawer":
      return ["PROPERTIES", "LOGBOOK"].includes(node.name?.toUpperCase())
        ? ""
        : children();
    case "paragraph": {
      const links = (node.children || []).filter(n => !['newline','emptyLine'].includes(n.type) && !(n.type === 'text' && !n.value.trim()));
      if (links.length === 1 && links[0].type === 'link' && ['sheets-asset','sheets-image'].includes(links[0].path?.protocol)) {
        const { width, caption } = context.pictureOptions?.(node.position.start.line) || {};
        return `<figure>${nodeHTML(links[0], { ...context, imageWidth: width })}${caption ? `<figcaption>${escapeHTML(caption)}</figcaption>` : ''}</figure>`;
      }
      return `<p>${children()}</p>`;
    }
    case "list": {
      const tag = node.ordered ? "ol" : "ul";
      return `<${tag}>${children()}</${tag}>`;
    }
    case "list.item":
      return `<li>${children()}</li>`;
    case "bold":
      return `<strong>${children()}</strong>`;
    case "italic":
      return `<em>${children()}</em>`;
    case "code":
    case "verbatim":
      return `<code>${escapeHTML(node.value || "")}</code>`;
    case "link": {
      // A plot's file: link shows the chart there instead of after its table.
      const chart = node.path?.protocol === "file" && context.fileChart?.(node.path.value);
      if (chart) return chart;
      const protocol = node.path?.protocol;
      const imagePath = node.path?.value || node.url || "";
      if (protocol === 'sheets-asset' || protocol === 'sheets-image') {
        const alt = (node.children || []).filter(n => n.type === 'text').map(n => n.value).join('');
        const src = protocol === 'sheets-asset' ? 'sheets-asset:' + imagePath : imagePath;
        return `<img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" width="${context.imageWidth || 640}" referrerpolicy="no-referrer">`;
      }
      const path = node.path?.value || node.url || "",
        label =
          (node.children || [])
            .filter((n) => n.type === "text")
            .map(child)
            .join("") || escapeHTML(path);
      return `<a href="${escapeHTML(path)}">${label}</a>`;
    }
    case "keyword":
      if (node.key?.toUpperCase() === "SHEETS_CONTROL")
        return context.control?.(node.position.start.line) ?? "";
      return node.key?.toUpperCase() === "TITLE"
        ? `<h1>${escapeHTML(node.value)}</h1>`
        : "";
    case "block": {
      const name = node.name?.toUpperCase();
      if (name === "COMMENT") return "";
      if (["SRC", "EXAMPLE", "EXPORT"].includes(name))
        return `<pre><code>${escapeHTML(node.value || "")}</code></pre>`;
      return children();
    }
    case "table":
    case "link.path":
    case "opening":
    case "closing":
    case "stars":
    case "list.item.bullet":
      return "";
    case "newline":
      return "\n";
    default:
      return node.children ? children() : escapeHTML(node.value || "");
  }
}
// Paths of [[file:…]] links outside literal blocks, which can host plots.
function linkedFiles(root) {
  const files = new Set(), stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (node.type === "block" && ["SRC", "EXAMPLE", "EXPORT", "COMMENT"].includes(node.name?.toUpperCase())) continue;
    if (node.type === "link" && node.path?.protocol === "file") files.add(node.path.value);
    stack.push(...(node.children || []));
  }
  return files;
}
function rawSpan(raw, startLine, endLine, bom) {
  let offset = 0;
  for (let l = 1; l < startLine; l++) offset = raw.indexOf("\n", offset) + 1;
  const col = startLine === 1 ? bom : 0,
    start = offset + col;
  let end = offset;
  for (let l = startLine; l <= endLine; l++) {
    const nl = raw.indexOf("\n", end);
    end = nl < 0 ? raw.length : nl + 1;
  }
  let trimEnd = end;
  if (trimEnd > start && raw[trimEnd - 1] === "\n") trimEnd--;
  if (trimEnd > start && raw[trimEnd - 1] === "\r") trimEnd--;
  const text = raw.slice(start, trimEnd),
    eol = text.includes("\r\n") ? "\r\n" : "\n",
    sep = text.lastIndexOf(eol),
    lastLine = sep < 0 ? text : text.slice(sep + eol.length),
    endColumn = (endLine === startLine ? col : 0) + lastLine.length;
  return { column: col, endColumn, length: text.length, text, eol };
}

export function renderOrg(src, options = {}) {
  // Edits address the original text, whose first line may start with a BOM or CRLF.
  const rawSrc = src,
    bom = src.startsWith("\uFEFF") ? 1 : 0;
  src = orgParserSource(src);
  const result = recalculateOrg(src, options),
    parts = [],
    controls = result.controls.map((control) => {
      if (control.edit.endLine !== undefined)
        return {
          ...control,
          edit: { ...control.edit, ...rawSpan(rawSrc, control.edit.line, control.edit.endLine, bom) },
        };
      return bom && control.edit.line === 1
        ? { ...control, edit: { ...control.edit, column: control.edit.column + bom } }
        : control;
    }),
    controlLines = new Map(
      controls.filter((control) => !control.orgTable).map((control) => [control.line, controlHTML(control)]),
    ),
    prose = (from, to) => nodeHTML(orga.parse(src.split("\n").slice(from, to).join("\n")), {
      control: (line) => controlLines.get(from + line),
      pictureOptions(line) {
        const lines = src.split('\n'); let width, caption;
        for (let i = from + line - 2; i >= from && /^#\+(?:CAPTION|ATTR_HTML):/i.test(lines[i]); i--) {
          const size = /^#\+ATTR_HTML:\s*:width\s+(\d+)\s*$/i.exec(lines[i]);
          if (size) width = Math.max(80, Math.min(1600, Number(size[1])));
          const title = /^#\+CAPTION:\s*(.*)$/i.exec(lines[i]); if (title) caption = title[1];
        }
        return { width, caption };
      },
      fileChart(name) {
        const chart = fileCharts.get(name);
        if (!chart || chart.placed) return undefined;
        chart.placed = true;
        return chart.html;
      },
    });
  const plots = orgCharts(src.split("\n"), result.tables),
    linked = linkedFiles(orga.parse(src)),
    fileCharts = new Map();
  for (const chart of plots.charts.values())
    if (chart.file && linked.has(chart.file) && !fileCharts.has(chart.file)) fileCharts.set(chart.file, chart);
  let pos = 0,
    sharedPending = true,
    constantsPending = result.showConstants;
  const constants = () => {
    if (sharedPending) {
      parts.push(renderSharedInputs(result.sharedInputs, options.inputSnapshot !== undefined));
      sharedPending = false;
    }
    if (!constantsPending) return;
    parts.push(renderFileConstants(result.fileConstants));
    constantsPending = false;
  };
  for (const { start, end, table } of result.tables) {
    parts.push(prose(pos, start));
    constants();
    const chart = plots.charts.get(start);
    parts.push(renderOrgTable(table), chart && fileCharts.get(chart.file) !== chart ? chart.html : "");
    pos = end;
  }
  parts.push(prose(pos));
  constants();
  if (result.formulaHints.length)
    parts.push('<aside class="notice" aria-label="Formula hints"><strong>Formula hints</strong><ul>' +
      result.formulaHints.map(({ line, message }) => `<li>Line ${line}: ${escapeHTML(message)}</li>`).join("") +
      "</ul></aside>");
  const watches = result.watches || [],
    scenarios = result.scenarios || [],
    sweeps = result.sweeps || [];
  let comparison = null;
  const sweepResults = [];
  if (watches.length || scenarios.length || sweeps.length) {
    const deadline = Date.now() + WHATIF_LIMITS.deadlineMs;
    const columns = [];
    if (watches.length) {
      columns.push({
        name: "Current",
        current: true,
        values: resolveOrgWatchValues(result, watches),
        diagnostics: result.diagnostics,
      });
      for (const scenario of scenarios) {
        options.signal?.throwIfAborted();
        if (Date.now() > deadline) throw new Error("What-if evaluation exceeded its time limit.");
        const applied = applyAssignments(rawSrc, controls, scenario.assignments),
          evaluated = recalculateOrg(orgParserSource(applied.src), options);
        columns.push({
          name: scenario.name,
          current: false,
          values: resolveOrgWatchValues(evaluated, watches),
          diagnostics: evaluated.diagnostics,
        });
      }
    }
    if (watches.length || scenarios.length) {
      comparison = { watches, columns };
      parts.push(whatIfHTML({ watches, scenarios, columns }));
    }
    for (const sweep of sweeps) {
      const selected = sweep.watches.map((name) => watches.find((w) => w.name === name)).filter(Boolean);
      const points = sweepPoints({
        min: sweep.min,
        max: sweep.max,
        step: sweep.step,
        maxPoints: WHATIF_LIMITS.sweepPoints,
      });
      const rows = [];
      for (const point of points) {
        options.signal?.throwIfAborted();
        if (Date.now() > deadline) throw new Error("What-if evaluation exceeded its time limit.");
        const applied = applyAssignments(rawSrc, controls, [{ controlId: sweep.controlId, value: point.value }]),
          evaluated = recalculateOrg(orgParserSource(applied.src), options);
        rows.push({
          input: point.value,
          inputDisplay: point.inputDisplay,
          number: point.number,
          values: resolveOrgWatchValues(evaluated, selected),
          diagnostics: evaluated.diagnostics,
        });
      }
      const sweepResult = { sweep, watches: selected, rows };
      sweepResults.push(sweepResult);
      parts.push(sweepHTML(sweepResult));
    }
  }
  return {
    html:
      parts.join("") +
      '<button data-action="copy-org">Copy recalculated source</button>',
    diagnostics: [...result.diagnostics, ...plots.diagnostics],
    controls,
    watches,
    scenarios,
    sweeps,
    comparison,
    sweepResults,
    workbook: result.workbook,
    recalculatedSource: result.source,
    inputsReady: !result.sharedInputs.some((input) => input.error),
  };
}
export const orgWhatIf = {
  async evaluate(src, assignments = [], watches = [], options = {}) {
    options.signal?.throwIfAborted();
    const inputs = options.inputs ?? (await loadOrgInputs(src, options));
    options.signal?.throwIfAborted();
    const runOptions = { ...options, inputs },
      base = renderOrg(src, runOptions),
      applied = assignments.length
        ? applyAssignments(src, base.controls, assignments)
        : { src };
    options.signal?.throwIfAborted();
    const evaluated = recalculateOrg(orgParserSource(applied.src), runOptions);
    const activeWatches = watches.length ? watches : evaluated.watches;
    return {
      values: resolveOrgWatchValues(evaluated, activeWatches),
      diagnostics: evaluated.diagnostics,
      src: applied.src,
    };
  },
};
export async function renderOrgWithInputs(src, options = {}) {
  const inputs = await loadOrgInputs(src, options);
  options.signal?.throwIfAborted();
  return {
    ...renderOrg(src, { ...options, inputs }),
    inputPayloads: new Map([...inputs.values()].filter((input) => !input.error).map((input) => [input.cid, input.bytes])),
  };
}
export default plugin("org", renderOrgWithInputs, async () => {}, { whatIf: orgWhatIf, tableSource, pictureSource });
