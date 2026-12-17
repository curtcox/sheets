import init from "../../vendor/numbat@1.24.0/numbat_wasm.js";
import { evaluateNumbat } from "../formats/numbat/engine.js";

let ready;
self.onmessage = async ({ data: { id, src, xml } }) => {
  try {
    await (ready ||= init());
    const { html, diagnostics, controls } = evaluateNumbat(src, { xml });
    self.postMessage({ id, html, diagnostics, controls });
  } catch (error) {
    self.postMessage({ id, error: error.message || String(error) });
  }
};
