// Translates an Org table formula into the expression tree that the workbook export
// writes as an Excel formula. Anything outside the tested subset throws.
import { parseCalc } from "./calc.js";
import { address, checkAddress } from "./references.js";

/**
 * `tables` are the workbook's tables, `constant` puts a named value on the Inputs sheet
 * and returns its reference, and `functions` lists the Calc functions Excel can stand for.
 */
export function formulaTree(formula, table, { tables, constant, numericCell, functions }) {
  if (formula.lisp)
    throw Error("Emacs Lisp formulas cannot be translated to Excel.");
  const { modes } = formula;
  if (modes.frac || modes.keepEmpty || modes.numbers || modes.prec !== 12)
    throw Error(
      "Fraction, empty-field, numeric-coercion and custom precision modes need values-only export.",
    );
  const refs = [];
  const bind = (ref) => `\uE000${refs.push(ref) - 1}\uE001`;
  function reference(ref, owner = table) {
    const parts = ref.split("..");
    const coordinates = parts.map((part) =>
      address(part, formula.row, formula.col, owner),
    );
    if (parts.length === 2) {
      const [[r1, c1], [r2, c2]] = coordinates,
        first = Math.ceil(Math.min(r1, r2)),
        last = Math.floor(Math.max(r1, r2)),
        left = Math.min(c1, c2),
        right = Math.max(c1, c2);
      checkAddress(first, left, owner);
      checkAddress(last, right, owner);
      const items = [];
      for (let row = first; row <= last; row++)
        for (let col = left; col <= right; col++)
          items.push({ type: "reference", sheet: owner.name, row, col });
      return { type: "vector", items, skipEmpty: true };
    }
    const [row, col] = coordinates[0];
    checkAddress(row, col, owner);
    return { type: "reference", sheet: owner.name, row, col };
  }
  let expression = formula.expression.replace(
    /\bremote\s*\(([^(),]*),([^()]*)\)/g,
    (_, name, ref) => {
      const other = tables.find(
        (t) => t.originalName.toLowerCase() === name.trim().toLowerCase(),
      );
      if (!other) throw Error(`Unknown remote table ${name}.`);
      if (
        !/^@(?:\d+|[<>]|[IVX]+)\$(?:\d+|[<>])(?:\.\.@(?:\d+|[<>]|[IVX]+)\$(?:\d+|[<>]))?$/.test(
          ref.trim(),
        )
      )
        throw Error(
          "Only absolute numeric remote references translate to Excel.",
        );
      return bind(reference(ref.trim(), other));
    },
  );
  expression = expression.replace(
    /\$([A-Za-z][A-Za-z0-9_]*)(?:\.([A-Za-z][A-Za-z0-9_]*))?/g,
    (_, name, shared) => {
      if (shared) {
        const full = name + "." + shared;
        const value = table.export.shared[full];
        if (value === undefined)
          throw Error(`Missing imported input ${full}.`);
        return bind(constant(table, full, value));
      }
      const col = table.export.columns[name];
      if (col) return `$${col}`;
      const field = table.export.fields[name];
      if (field) return bind(reference(`@${field.row}$${field.col}`));
      if (!Object.hasOwn(table.export.constants, name))
        throw Error(`Unknown constant ${name}.`);
      return bind(constant(table, name, table.export.constants[name]));
    },
  );
  const refPattern = String.raw`(?:@(?:[+-]?\d+|[<>]|[IVX]+)(?:\$(?:[+-]?\d+|[<>]))?|\$(?:[+-]?\d+|[<>]))`;
  expression = expression.replace(
    new RegExp(`${refPattern}\\.\\.${refPattern}`, "g"),
    (ref) => bind(reference(ref)),
  );
  expression = expression.replace(new RegExp(refPattern, "g"), (ref) =>
    bind(reference(ref)),
  );
  const convert = (node) => {
    if (node.type === "ref") return refs[node.index];
    if (node.type === "number") {
      if (!numericCell(node.value))
        throw Error("Literal exceeds Excel numeric precision.");
      return node;
    }
    if (node.type === "call" && !functions[node.name])
      throw Error(`Calc function ${node.name} is not in the Excel subset.`);
    if (
      node.type === "binary" &&
      !["+", "-", "*", "/", "^"].includes(node.op)
    )
      throw Error(`Operator ${node.op} is not in the Excel subset.`);
    if (
      ![
        "call",
        "binary",
        "compare",
        "between",
        "neg",
        "percent",
        "vector",
      ].includes(node.type)
    )
      throw Error(`Expression ${node.type} is not in the Excel subset.`);
    return {
      ...node,
      ...(node.args ? { args: node.args.map(convert) } : {}),
      ...(node.items ? { items: node.items.map(convert) } : {}),
      ...(node.arg ? { arg: convert(node.arg) } : {}),
    };
  };
  let tree = convert(parseCalc(expression));
  let places;
  if (modes.printf) {
    const match = /^%\.(\d+)f$/.exec(modes.printf);
    if (!match)
      throw Error("Only ;%.Nf numeric formatting translates to Excel.");
    places = Number(match[1]);
  } else if (modes.float[0] === "fix") places = modes.float[1];
  if (places !== undefined) {
    if (places < 0 || places > 12)
      throw Error("Excel rounding supports 0–12 decimal places.");
    tree = { type: "round", places, arg: tree };
  }
  return tree;
}
