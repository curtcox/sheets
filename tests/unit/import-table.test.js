import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDelimited } from '../../src/import-table.js';
import * as gfm from '../../src/formats/gfm/insert.js';
import * as org from '../../src/formats/org/insert.js';
test('CSV preserves text, quoted separators, quotes, multiline and blank fields', () => {
  assert.deepEqual(parseDelimited('\uFEFFID,Name,Note,Value\r\n001,"A, B","say ""yes""\nnext",\r\n002,C,,1.00\r\n'), [['ID','Name','Note','Value'],['001','A, B','say "yes"\nnext',''],['002','C','','1.00']]);
  assert.deepEqual(parseDelimited('a\tb\n1\t2','\t'), [['a','b'],['1','2']]);
  assert.deepEqual(parseDelimited('a;b\n1;2',';'), [['a','b'],['1','2']]);
  assert.deepEqual(parseDelimited('a,b\n1'), [['a','b'],['1','']]);
});
test('malformed and oversized tables are rejected', () => {
  for (const text of ['"open','a,"x"junk','a,b"c','']) assert.throws(() => parseDelimited(text));
  assert.throws(() => parseDelimited('x'.repeat(524289)), /512 KiB/);
  assert.throws(() => parseDelimited(Array(1002).fill('x').join('\n')), /1,000 rows/);
});
test('each format writes its own table source, escaping its own markup', () => {
  const rows = [['ID','value'],['001','<img src=x onerror=alert(1)>|$x\n\\']];
  assert.equal(gfm.tableSource(rows), '| ID | value |\n| --- | --- |\n| 001 | &lt;img src=x onerror=alert(1)&gt;\\|\\$x<br>\\\\ |');
  assert.equal(org.tableSource(rows), '| ID | value |\n|---+---|\n| 001 | <img src=x onerror=alert(1)>\\vert{}$x \\backslash{} |');
  assert.equal(org.tableSource([['a','b']],false), '| a | b |');
  assert.equal(gfm.tableSource([['a','b']],false), '|  |  |\n| --- | --- |\n| a | b |');
  for (const { tableSource } of [gfm, org]) assert.throws(() => tableSource([['']]), /empty/);
});
test('each format writes its own picture source, escaping its own markup', () => {
  const picture = { src: 'https://example.com/a?b&c', alt: 'A [1] "x"', caption: 'One\ntwo <b>', width: 320 };
  assert.equal(org.pictureSource(picture), '#+CAPTION: One two <b>\n#+ATTR_HTML: :width 320\n[[sheets-image:https://example.com/a?b&c][A  1  "x"]]');
  assert.equal(gfm.pictureSource(picture), '<figure><img src="https://example.com/a?b&amp;c" alt="A [1] &quot;x&quot;" width="320" referrerpolicy="no-referrer"><figcaption>One\ntwo &lt;b&gt;</figcaption></figure>');
  assert.equal(org.pictureSource({ src: 'sheets-asset:abc' }), '#+ATTR_HTML: :width 640\n[[sheets-asset:abc][]]');
});
