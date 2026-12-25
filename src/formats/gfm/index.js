import { plugin } from "../registry.js";
import { renderMarkdown } from "./markdown.js";
import { tableSource, pictureSource } from "./insert.js";
export default plugin("gfm", async (src) => renderMarkdown(src), undefined, { tableSource, pictureSource });
