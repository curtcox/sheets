// Shared rules for #+SHEETS_ lines, which act on the table directly above them.

/** One-based line number of each #+SHEETS_ line after a table, mapped to that table. */
export function tableOwners(tableInfos, lines) {
  const owners = new Map();
  for (const info of tableInfos)
    for (let i = info.afterLine; i < lines.length && /^[ \t]*#\+SHEETS_/i.test(lines[i]); i++)
      owners.set(i + 1, info);
  return owners;
}

export const inSourceOrder = (nodes) =>
  [...nodes].sort((a, b) => a.position.start.line - b.position.start.line);
