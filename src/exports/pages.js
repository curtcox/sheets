import { compress, createAppRegistry } from "../../vendor/fragment-kit-v0.12.1/src/index.js";
import { config } from "../fragment-config.js";
const MAX_BYTES = 5 * 1024 * 1024;
const size = (text) => new TextEncoder().encode(text).length;

/** The configured app that opens Pages documents, if this deployment lists one. */
export const pagesApp = () => createAppRegistry({ config }).find({ type: "pages", version: 1 })[0];

/** A link that opens the exported HTML in that app, without running it. */
export function pagesLink({ html }, app = pagesApp()) {
  if (size(html) > MAX_BYTES)
    throw Error("Pages accepts at most 5 MiB. Download HTML instead.");
  const envelope = JSON.stringify({
    format: "hashbin-diagram",
    version: 1,
    type: "pages",
    src: html,
    pages: { files: [{ name: "index.html", text: html }], entry: "index.html", active: "index.html" },
  });
  if (size(envelope) > MAX_BYTES)
    throw Error("Pages link envelope exceeds 5 MiB. Download HTML and import that file in Pages.");
  const href = `${app.origin}${app.path}?run=0#v1.${compress(envelope)}`;
  if (href.length > 100000)
    throw Error("This Pages link is too large for a reliable handoff. Download HTML and import that file in Pages.");
  return href;
}
