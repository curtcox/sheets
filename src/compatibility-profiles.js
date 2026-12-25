/** Behavior versions are explicit; omitted profiles retain the original rules. */
import { catalog, formatInfo, inputNames } from "./formats/catalog.js";
export {
  ASCIIMATH_FORMULAS,
  ASCIIMATH_PROSE,
  CALCA_BLOCKS,
  CALCA_SCOPES,
  ORG_EMACS,
} from "./formats/catalog.js";
export const profiles = catalog.flatMap(({ id: format, profiles }) =>
  (profiles?.choices ?? []).map(({ id, label }) => ({ id, format, label })),
);
export function validateProfile(profile, format = "auto") {
  if (profile === undefined || profile === null) return undefined;
  const entry = profiles.find((item) => item.id === profile);
  if (!entry)
    throw new Error(`Unsupported compatibility profile: ${String(profile)}.`);
  if (format !== "auto" && entry.format !== format)
    throw new Error(
      `Compatibility profile ${profile} requires ${entry.format}.`,
    );
  return profile;
}
// Explicit format overrides discard a saved profile from a different format.
// An explicit profile override is always validated against the resulting format.
export function resolveDocument(doc, overrides = {}) {
  const format = overrides.format ?? doc.type ?? "auto";
  const profile = Object.hasOwn(overrides, "profile")
    ? overrides.profile
    : overrides.format && overrides.format !== doc.type
      ? undefined
      : doc.profile;
  validateProfile(profile, format);
  if (doc.inputSnapshot && format !== "auto" && !formatInfo(format).needsVerifiedInputs)
    throw new Error(`Portable snapshots require ${inputNames()} format. Use live inputs before switching formats.`);
  return {
    src: doc.src,
    format,
    view: overrides.view ?? doc.view ?? "split",
    ...(profile ? { profile } : {}),
    ...(doc.inputSnapshot ? { format: doc.type, inputSnapshot: doc.inputSnapshot } : {}),
    ...(doc.attachments ? { attachments: doc.attachments } : {}),
  };
}
/** Label, explanation and the no-profile choice shown beside the selector for a format. */
export function profileCopy(format, profile) {
  const { label = "", none = { label: "", help: "" }, choices = [] } = formatInfo(format).profiles ?? {};
  return { label, none: none.label, help: (choices.find(({ id }) => id === profile) ?? none).help };
}
