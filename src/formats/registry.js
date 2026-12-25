// Detection and plugin loading. What each format is and can do is in catalog.js.
import { catalog, defaultFormat, formatInfo, isFormat } from "./catalog.js";
export * from "./catalog.js";
// Detection is dependency-free. Heavy engines load only after selection.
export function confidence(id, src) {
  const rule = formatInfo(id).detect?.find(
    ({ match, unless }) => (!match || match.test(src)) && !unless?.test(src),
  );
  return rule?.score ?? 0;
}
export function detect(src) {
  let best = { id: defaultFormat, score: 0.3 };
  for (const { id } of catalog) {
    const score = confidence(id, src);
    if (score > best.score) best = { id, score };
  }
  return best.id;
}
export const fromExtension = (filename) =>
  catalog.find((f) =>
    f.extensions.some((ext) => filename.toLowerCase().endsWith(ext)),
  )?.id || "auto";
const loads = new Map();
export async function loadFormat(id) {
  if (!isFormat(id)) id = defaultFormat;
  if (!loads.has(id))
    loads.set(
      id,
      import(`./${id}/index.js`)
        .then(async ({ default: plugin }) => {
          await plugin.load?.();
          return plugin;
        })
        .catch((error) => {
          loads.delete(id);
          throw error;
        }),
    );
  return loads.get(id);
}
export function plugin(id, render, load = async () => {}, extras = {}) {
  const meta = formatInfo(id);
  return {
    ...meta,
    ...extras,
    aceMode: `ace/mode/${meta.aceMode}`,
    detect: (src) => confidence(id, src),
    load,
    render,
    docs: `docs/formats/${id}.md`,
  };
}
