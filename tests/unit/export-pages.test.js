import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pagesApp, pagesLink } from '../../src/exports/pages.js';
import { decompress } from '../../vendor/fragment-kit-v0.12.1/src/index.js';
const varied = Array.from({ length: 4000 }, (_, i) => createHash('sha256').update(String(i)).digest('hex')).join('');

test('Pages handoff uses the configured app and carries the page in the fragment', () => {
  for (const html of ['<h1>日本語 😀</h1>', '<p>' + varied.slice(0, 16000) + '</p>']) {
    const url = new URL(pagesLink({ html }));
    assert.equal(url.origin + url.pathname, pagesApp().origin + pagesApp().path);
    assert.equal(url.search, '?run=0');
    const envelope = JSON.parse(decompress(url.hash.slice('#v1.'.length)));
    assert.equal(envelope.src, html);
    assert.deepEqual(envelope.pages.files, [{ name: 'index.html', text: html }]);
  }
});

test('a fork can send exported pages to its own app', () => {
  assert.match(pagesLink({ html: 'x' }, { origin: 'https://pages.example', path: '/app/' }), /^https:\/\/pages\.example\/app\/\?run=0#v1\./);
});

test('Pages rejects oversized HTML, duplicate envelope bytes and unreliable URLs', () => {
  assert.throws(() => pagesLink({ html: 'x'.repeat(5 * 1024 * 1024 + 1) }), /at most 5 MiB/);
  assert.throws(() => pagesLink({ html: 'x'.repeat(3 * 1024 * 1024) }), /envelope exceeds 5 MiB/);
  assert.throws(() => pagesLink({ html: varied }), /too large for a reliable handoff/);
});
