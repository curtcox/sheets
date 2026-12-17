import { plugin } from "../registry.js";
import { runWarmWorker } from "../../worker-client.js";
import { exchangeRates } from "../../exchange-rates.js";
import { escapeHTML } from "../../util.js";

const workerURL = new URL("../../workers/numbat.worker.js", import.meta.url);
const needsRates = (src) => /\b(?:USD|EUR|GBP|JPY|CHF|currencies)\b|[$€£¥]/.test(src);

export const numbatWhatIf = {
  async evaluate(src, assignments = [], watches = [], { signal } = {}) {
    const rates = needsRates(src) ? await exchangeRates({ signal }) : {};
    return runWarmWorker(
      workerURL,
      { mode: "whatIf", src, assignments, watches, xml: rates.xml },
      { signal, timeout: 20000 },
    );
  },
};

export default plugin(
  "numbat",
  async (src, { signal } = {}) => {
    const rates = needsRates(src) ? await exchangeRates({ signal }) : {};
    const result = await runWarmWorker(
      workerURL,
      { src, xml: rates.xml },
      { signal, timeout: 20000 },
    );
    if (rates.notice)
      result.html =
        `<p class="notice">${escapeHTML(rates.notice)}</p>` + result.html;
    return result;
  },
  async () => {},
  { whatIf: numbatWhatIf },
);
