// Project-owned lexical highlighting. These modes do not validate or execute source.
// A format with customEditorMode in the catalog keeps its rules in
// formats/<id>/editor-mode.js: rules(baseRules), the base mode and the line comment.
import { catalog } from "./formats/catalog.js";
const modes = new Map();
export async function loadEditorMode(ace, id) {
  const format = catalog.find(
    (item) => item.customEditorMode && id === `ace/mode/${item.aceMode}`,
  );
  if (!format) return id;
  if (!modes.has(id))
    modes.set(
      id,
      import(`./formats/${format.id}/editor-mode.js`)
        .then((source) => createMode(ace, id, source))
        .catch((error) => {
          modes.delete(id);
          throw error;
        }),
    );
  return modes.get(id);
}
async function createMode(ace, id, { base, lineComment, rules }) {
  const loadBase = () => ace.require(`ace/mode/${base}`);
  if (!loadBase())
    await new Promise((resolve, reject) =>
      ace.config.loadModule(`ace/mode/${base}`, (module) =>
        module ? resolve() : reject(new Error(`The ${base} editor mode could not load.`)),
      ),
    );
  const { Mode: BaseMode } = loadBase();
  const BaseRules = ace.require(`ace/mode/${base}_highlight_rules`)[
    `${base[0].toUpperCase()}${base.slice(1)}HighlightRules`
  ];
  class HighlightRules extends BaseRules {
    constructor() {
      super();
      this.$rules = rules(this.$rules);
      this.normalizeRules();
    }
  }
  const mode = new BaseMode();
  mode.HighlightRules = HighlightRules;
  mode.$id = id;
  if (lineComment) mode.lineCommentStart = lineComment;
  return mode;
}
