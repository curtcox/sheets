import init from "../../vendor/numbat@1.24.0/numbat_wasm.js";
import { evaluateNumbat, evaluateNumbatWhatIf } from "../formats/numbat/engine.js";

let ready;
self.onmessage = async ({ data: { id, mode, src, xml, assignments, watches } }) => {
  try {
    await (ready ||= init());
    if (mode === "whatIf") {
      const result = evaluateNumbatWhatIf(src, assignments, watches, { xml });
      self.postMessage({ id, ...result });
      return;
    }
    const { html, diagnostics, controls, watches: declaredWatches, scenarios, sweeps, comparison, sweepResults } =
      evaluateNumbat(src, { xml });
    self.postMessage({
      id,
      html,
      diagnostics,
      controls,
      watches: declaredWatches,
      scenarios,
      sweeps,
      comparison,
      sweepResults,
    });
  } catch (error) {
    self.postMessage({ id, error: error.message || String(error) });
  }
};
