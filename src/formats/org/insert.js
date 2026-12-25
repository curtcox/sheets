// Org source for rows and pictures added with the Insert dialog.
import { validateRows } from '../../import-table.js';

const escape = value => value.replace(/\\/g, '\\backslash{}').replace(/\|/g, '\\vert{}').replace(/\n/g, ' ');
export function tableSource(rows, header = true) {
  rows = validateRows(rows);
  const lines = rows.map(row => `| ${row.map(escape).join(' | ')} |`);
  if (header) lines.splice(1, 0, '|' + rows[0].map(() => '---').join('+') + '|');
  return lines.join('\n');
}
export function pictureSource({ src, alt = '', caption = '', width = 640 }) {
  const label = alt.replace(/[\[\]\r\n]/g,' '), text = caption.replace(/[\r\n]/g,' ');
  return `${text ? '#+CAPTION: ' + text + '\n' : ''}#+ATTR_HTML: :width ${width}\n[[${src.startsWith('sheets-asset:') ? src : 'sheets-image:' + src}][${label}]]`;
}
