// Markdown source for rows and pictures added with the Insert dialog.
import { validateRows } from '../../import-table.js';
import { escapeHTML } from '../../util.js';

const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\/g, '\\\\').replace(/([|`*_[\]~$])/g, '\\$1').replace(/\n/g, '<br>');
export function tableSource(rows, header = true) {
  rows = validateRows(rows);
  const lines = rows.map(row => `| ${row.map(escape).join(' | ')} |`);
  if (!header) lines.unshift(`| ${rows[0].map(() => '').join(' | ')} |`);
  lines.splice(1, 0, `| ${rows[0].map(() => '---').join(' | ')} |`);
  return lines.join('\n');
}
export function pictureSource({ src, alt = '', caption = '', width = 640 }) {
  return `<figure><img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" width="${width}" referrerpolicy="no-referrer">${caption ? '<figcaption>' + escapeHTML(caption) + '</figcaption>' : ''}</figure>`;
}
