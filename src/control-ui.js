import { applyControlEdit, controlReplacement, controlText, shiftControls } from "./controls.js";

/** Wire preview control events back to the source editor, keeping gestures as one undo step. */
export function setupControls({
  preview,
  getEditor,
  getFallback,
  getSource,
  onFallbackChange,
  persist,
}) {
  let current = [],
    gesture = null,
    editing = false;

  function write(input, live) {
    const id = input.dataset.control,
      control = current.find((item) => item.id === id),
      error = [...preview.querySelectorAll("[data-control-error]")].find(
        (node) => node.dataset.controlError === id,
      );
    if (!control) return;
    let valueText, replacement, next;
    try {
      valueText = controlText(
        control,
        input.type === "checkbox" ? input.checked : input.value,
      );
      const currentValue = control.edit.value ?? control.edit.text;
      if (valueText !== currentValue) {
        replacement = controlReplacement(control, valueText);
        next = applyControlEdit(getSource(), control.edit, replacement);
      }
    } catch (problem) {
      input.setAttribute("aria-invalid", "true");
      if (error) error.textContent = problem.message;
      return;
    }
    input.removeAttribute("aria-invalid");
    if (error) error.textContent = "";
    const output = [...preview.querySelectorAll("[data-control-output]")].find(
      (node) => node.dataset.controlOutput === id,
    );
    if (output) output.textContent = valueText;
    const continuing = gesture === id;
    gesture = live ? id : null;
    if (next === undefined) return;
    editing = true;
    try {
      const editor = getEditor();
      if (editor) {
        const { Range } = ace.require("ace/range"),
          session = editor.session,
          { line, column, length, endLine, endColumn } = control.edit;
        if (continuing) session.mergeUndoDeltas = true;
        else session.markUndoGroup();
        session.replace(
          new Range(
            line - 1,
            column,
            (endLine ?? line) - 1,
            endColumn ?? column + length,
          ),
          replacement,
        );
        if (!live) session.markUndoGroup();
      } else {
        getFallback().value = next;
        onFallbackChange();
      }
    } finally {
      editing = false;
    }
    current = shiftControls(current, control.edit, replacement, valueText);
  }

  preview.addEventListener("input", (event) => {
    const input = event.target.closest?.("input[data-control]");
    if (!input || input.type === "text") return;
    if (input.type === "date" && !input.value) return;
    write(input, true);
  });
  preview.addEventListener("change", (event) => {
    const input = event.target.closest?.("input[data-control]");
    if (!input) return;
    if (input.type === "text") write(input, false);
    else if (input.type === "date") {
      write(input, false);
      if (gesture === input.dataset.control) gesture = null;
      getEditor()?.session.markUndoGroup();
      persist();
    } else if (gesture === input.dataset.control) {
      gesture = null;
      getEditor()?.session.markUndoGroup();
      persist();
    }
  });
  preview.addEventListener("keydown", (event) => {
    const field = event.target.closest?.("input[data-control][type=text]");
    if (field && event.key === "Enter") {
      event.preventDefault();
      write(field, false);
    }
  });

  return {
    set(controls) {
      current = controls || [];
    },
    isEditing: () => editing,
    isGesturing: () => Boolean(gesture),
    keep(input) {
      return (
        input.dataset.control === gesture ||
        (input === document.activeElement &&
          (input.type === "text" || (input.type === "date" && !input.value)))
      );
    },
  };
}
