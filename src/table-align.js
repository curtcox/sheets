// Emacs org-table-align column alignment and formatting.
// The first digit divides the decimal prefix from its suffix so invalid text
// cannot trigger quadratic backtracking.
export const numberLike =
  /^(?:[<>]?[-+^.]*[0-9][-+^.0-9eEdDx()%:]*|[<>]?[-+]?0[xX][0-9a-fA-F.]+|[<>]?[-+]?[0-9]+#[0-9a-zA-Z.]+|nan|[-+u]?inf)$/;

export const alignmentCookie = /^<([lrc])\d*>$/;

/** Align an Org table to match Emacs `org-table-align`. */
export function alignOrgTable(table) {
  const indent = table.indent || "";
  const widths = Array.from({ length: table.columns }, (_, c) =>
    Math.max(1, ...table.rows.map((r) => r[c].length)),
  );
  const aligns = Array.from({ length: table.columns }, (_, c) => {
    let override = null,
      nonEmpty = 0,
      numeric = 0;
    for (const row of table.rows) {
      const value = row[c],
        cookie = alignmentCookie.exec(value);
      if (cookie) override = cookie[1];
      if (value !== "") {
        nonEmpty++;
        if (numberLike.test(value)) numeric++;
      }
    }
    return override || (nonEmpty > 0 && numeric * 2 >= nonEmpty ? "r" : "l");
  });
  const pad = (cell, c) => {
    const w = widths[c],
      slack = w - cell.length;
    if (slack <= 0) return cell;
    if (aligns[c] === "r") return cell.padStart(w);
    if (aligns[c] === "c") {
      const left = Math.floor(slack / 2);
      return " ".repeat(left) + cell + " ".repeat(slack - left);
    }
    return cell.padEnd(w);
  };
  return table.layout.map((index) =>
    index === null
      ? `${indent}|${widths.map((w) => "-".repeat(w + 2)).join("+")}|`
      : `${indent}| ${table.rows[index].map(pad).join(" | ")} |`,
  );
}
