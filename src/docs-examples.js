// Links the code on guide pages to complete documents in the editor.
import { writeURL } from "./url-state.js";
import { profiles } from "./compatibility-profiles.js";
import { defaultFormat } from "./formats/catalog.js";
import {
  block,
  guideProfiles,
  linkExamplesByCode,
  profileExamples,
  syntaxExamples,
} from "./formats/guide-examples.js";

// A fence such as `org-emacs` names a compatibility profile without its version.
const fenceProfile = (language) =>
  profiles.find(({ id }) => id.replace(/-v\d+$/, "") === language);
export function blockExample(page, source, language = "") {
  const named = fenceProfile(language);
  let format = "text";
  if (page.startsWith("formats/")) format = page.slice(8);
  else if (page === "function-comparison")
    format = named?.format ?? (Object.hasOwn(syntaxExamples, language) ? language : format);
  const profile = named?.format === format ? named.id : guideProfiles[format];
  const bare = profile && profile === guideProfiles[format] && !/^ {0,3}(?:`{3,}|~{3,})/m.test(source);
  return {
    format,
    src: bare ? block(format, source.trimEnd()) : source,
    ...(profile ? { profile } : {}),
  };
}

export function inlineExample(page, code) {
  // Cross-format names are ambiguous (sqrt, mean, etc.). Complete fenced
  // examples on this comparison page choose their own explicit engine.
  if (page === "function-comparison") return null;
  if (page === "url-format") {
    const named = profiles.find(({ id }) => [id, `?profile=${id}`].includes(code));
    if (named) return { format: named.format, src: profileExamples[named.id], profile: named.id };
    if (syntaxExamples[code])
      return { format: code, src: syntaxExamples[code][0].source };
    if (Object.hasOwn(linkExamplesByCode, code)) return linkExamplesByCode[code];
    if (code.startsWith("?"))
      return { format: defaultFormat, src: syntaxExamples[defaultFormat][0].source };
  }
  const format = page.startsWith("formats/") ? page.slice(8) : null;
  const candidates = format
    ? [[format, syntaxExamples[format] || []]]
    : Object.entries(syntaxExamples);
  for (const [id, examples] of candidates) {
    const example =
      examples.find(({ aliases }) => aliases.includes(code)) ||
      examples.find(({ source }) => source.includes(code));
    if (example)
      return {
        format: id,
        src: example.source,
        ...(guideProfiles[id] || example.profile
          ? { profile: guideProfiles[id] || example.profile }
          : {}),
      };
  }
  return null;
}

export function exampleURL(base, example) {
  const editor = new URL("index.html", base);
  if (example.example) {
    editor.searchParams.set("example", example.example);
    editor.searchParams.set("format", example.format);
    return editor.href;
  }
  return writeURL(editor, example);
}

export function linkExamples(content, page, base) {
  for (const code of content.querySelectorAll("pre > code")) {
    const link = document.createElement("a");
    link.className = "docs-example-link";
    link.href = exampleURL(
      base,
      blockExample(
        page,
        code.textContent,
        [...code.classList].find((c) => c.startsWith("language-"))?.slice(9),
      ),
    );
    link.textContent = "Open example in editor ↗";
    const paragraph = document.createElement("p");
    paragraph.append(link);
    code.parentElement.after(paragraph);
  }
  for (const code of content.querySelectorAll("code")) {
    if (code.closest("pre, a")) continue;
    const example = inlineExample(page, code.textContent);
    if (!example) continue;
    const link = document.createElement("a");
    link.href = exampleURL(base, example);
    link.title = "Open a complete example in the editor";
    code.before(link);
    link.append(code);
  }
}
