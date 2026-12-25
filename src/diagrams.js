// Mermaid is a browser-only post-pass: engines return diagram sources, and this
// draws them into the finished preview. Final SVG always returns through DOMPurify.
import { sanitize } from "./sanitize.js";
import { inlineSVGStyles } from "./svg.js";
export async function renderDiagrams(element, sources, { signal } = {}) {
  if (!sources?.length) return;
  const { default: mermaid } = await import("../vendor/mermaid.js");
  signal?.throwIfAborted();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "neutral",
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    maxTextSize: 50_000,
    suppressErrorRendering: true,
  });
  for (const [i, source] of sources.entries()) {
    signal?.throwIfAborted();
    const target = element.querySelector(`[data-mermaid="${i}"]`);
    if (!target) continue;
    try {
      const { svg } = await mermaid.render(
        `diagram-${crypto.randomUUID()}`,
        source,
      );
      signal?.throwIfAborted();
      target.innerHTML = sanitize(inlineSVGStyles(svg));
    } catch (error) {
      if (error.name === "AbortError") throw error;
      target.textContent = `Mermaid: ${error.message}`;
    }
  }
}
