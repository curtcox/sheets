import { fileName } from "./downloads.js";
import { escapeHTML } from "./util.js";
import { sanitize } from "./sanitize.js";
import { CHART_STYLES } from "./charts.js";

const exportStyles = `
:root{font-family:system-ui,sans-serif;color:#243b39;background:white;font-size:16px}
body{max-width:900px;margin:40px auto;padding:0 24px;line-height:1.75;overflow-wrap:anywhere}
h1,h2,h3{line-height:1.3}h1{font-size:2em}a{color:#176f61}img,svg{max-width:100%;height:auto}
table{border-collapse:collapse;width:100%;margin:20px 0;font-size:.9em}td,th{border:1px solid #dfe5e0;padding:8px 12px;text-align:left}th{background:#f2f6ef}
.org-table-scroll{max-width:100%;overflow-x:auto;margin:20px 0}.org-table-scroll table{margin:0;overflow-wrap:normal;word-break:normal}
.org-table-scroll td,.org-table-scroll th{white-space:nowrap}.org-table-scroll .org-table-wrap{white-space:normal}
.org-table-scroll .org-left{text-align:left}.org-table-scroll .org-right{text-align:right}.org-table-scroll .org-center{text-align:center}
.org-constants caption,.org-inputs caption{text-align:left;font-weight:600;padding-bottom:8px}
.sheet-controls{border-bottom:1px solid #dfe5e0;padding-bottom:10px;margin-bottom:14px}
.sheet-control{margin:8px 0}.sheet-control label{display:inline-flex;align-items:center;gap:8px}.sheet-control output{font-variant-numeric:tabular-nums}
.org-input-cell{background:#f3f9f6}.org-input-cell input.org-cell-input{font:inherit;border:1px solid #b8d3c9;border-radius:4px;padding:2px 6px;background:#fff}.org-input-cell.org-right input[type="text"]{text-align:right}.org-cell-slider{display:inline-flex;align-items:center;gap:6px}
.sheet-whatif,.sheet-sweep{margin:16px 0}.sheet-comparison caption{text-align:left;font-weight:600;padding-bottom:8px}.sheet-comparison .sheet-watch-value{text-align:right;font-variant-numeric:tabular-nums}
[align="center"]{text-align:center}[align="right"]{text-align:right}
pre{background:#f5f7f3;padding:16px;white-space:pre-wrap;overflow:auto;border-radius:6px}code{font-family:ui-monospace,monospace;font-size:.9em}
blockquote,.markdown-alert,.callout{border-left:3px solid #7cb99c;padding:4px 18px;margin:20px 0;background:#f1f7ef}
.display-math{overflow:auto;padding:15px 0}math{font-size:1.1em}.asciimath-formula details{font-size:.8em;color:#6c7c77}
.result-line{display:grid;grid-template-columns:28px minmax(0,1fr) minmax(0,1fr);gap:12px;border-bottom:1px solid #dfe5e0;padding:10px 0;font-family:monospace;font-size:.85em}.result-line code,.result-line output{white-space:pre-wrap}.result-line output{color:#176f61}.line-number{color:#6c7c77}
.error,.math-error,.diagnostics{color:#a74438}.notice{background:#fff7e7;padding:12px}.success{color:#176f61}figure{margin:24px 0}figcaption{font-size:.9em;text-align:center}
.export-qr{break-inside:avoid;border-top:1px solid #dfe5e0;padding-top:16px}.export-qr img{width:180px;height:180px;display:block}.export-qr a{overflow-wrap:anywhere}
.document.screen-appearance tr:nth-child(2n){background:#fafbf8}.screen-appearance{print-color-adjust:exact;-webkit-print-color-adjust:exact}
@page{margin:18mm}@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}.org-table-scroll{overflow:visible}pre,figure,tr{break-inside:avoid}h1,h2,h3{break-after:avoid}}
`;
/** Capture the current, sanitized preview, including completed diagrams and the selected report. */
export function htmlDownload(
  preview,
  { title = "Sheet", baseURL = location.href, appearance = "screen", printTimestamp = true } = {},
) {
  const clone = preview.cloneNode(true);
  clone
    .querySelectorAll('button,[role="tablist"],[hidden]')
    .forEach((element) => element.remove());
  // Exported files have no script; controls show their values but cannot change.
  clone
    .querySelectorAll("input[data-control]")
    .forEach((element) => element.setAttribute("disabled", ""));
  for (const element of clone.querySelectorAll("[href],[src]")) {
    for (const attr of ["href", "src"]) {
      const value = element.getAttribute(attr);
      if (!value || value.startsWith("#")) continue;
      try {
        element.setAttribute(attr, new URL(value, baseURL).href);
      } catch {
        element.removeAttribute(attr);
      }
    }
  }
  const html = sanitize(clone.innerHTML);
  // An empty margin box replaces Chromium's automatic timestamp. `none` would
  // restore the browser header. Other browsers may require their print setting.
  const printStyles = printTimestamp ? "" : '@page{@top-left{content:""}}';
  const document = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHTML(title)}</title><style>${exportStyles}${CHART_STYLES}${printStyles}</style></head><body><article class="document${appearance === "screen" ? " screen-appearance" : ""}">${html}</article></body></html>\n`;
  return {
    html: document,
    fragment: html,
    name: fileName(title, ".html"),
    blob: new Blob([document], { type: "text/html;charset=utf-8" }),
  };
}
export function downloadFile({ name, blob }) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Keep the URL alive long enough for browsers to hand the Blob to their download manager.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
