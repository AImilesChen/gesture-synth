import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const prod = process.env.NEXT_PUBLIC_BUILD_ENV === 'production';
const indexable = new Set(['/', '/pricing/', '/how-to-play/', '/recording/', '/chords/']);
const { routes } = JSON.parse(readFileSync('lib/site-config.json', 'utf8'));

for (const { path } of routes) {
  test(`single robots policy for ${path}`, () => {
    const html = readFileSync(join('dist', path, 'index.html'), 'utf8');
    const tags = html.match(/<meta\b[^>]*\bname=["']robots["'][^>]*>/gi) ?? [];
    const expected = prod ? (indexable.has(path) ? 'index, follow' : 'noindex, follow') : 'noindex, nofollow';
    assert.equal(tags.length, 1);
    assert.ok(tags[0].includes(`content="${expected}"`), tags[0]);
  });
}
