// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockAirtable } from './mock-airtable.mjs';
import { renderMarkdown } from '../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build', 'test');

async function run(script, args, env) {
  try {
    const r = await promisify(execFile)('node', [script, ...args], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, ...env },
      timeout: 60_000,
    });
    return { code: 0, out: r.stdout + r.stderr };
  } catch (e) {
    return { code: e.code, out: `${e.stdout}${e.stderr}` };
  }
}
const seed = (m) => run('scripts/seed-airtable.js', [], { AIRTABLE_TOKEN: m.token, AIRTABLE_BASE_ID: m.baseId, AIRTABLE_API_URL: m.url });
const build = (env, out = OUT) => run('scripts/build.mjs', ['--out', out], env);
const mockEnv = (m) => ({ AIRTABLE_TOKEN: m.token, AIRTABLE_BASE_ID: m.baseId, AIRTABLE_API_URL: m.url });

test('seed script creates all tables, then the build from Airtable matches the build from seed data', async () => {
  const m = await startMockAirtable();
  try {
    const s = await seed(m);
    assert.equal(s.code, 0, s.out);
    assert.deepEqual(m.tables.map((t) => t.name), ['Pages', 'FAQ', 'Committee', 'Sections wanted', 'Repertoire', 'Links', 'Settings']);
    assert.match(s.out, /Could not create "Last updated" automatically/);

    const b = await build(mockEnv(m));
    assert.equal(b.code, 0, b.out);
    const fromFixture = await run('scripts/build.mjs', ['--fixture', 'scripts/seed-data.js', '--out', `${OUT}-fixture`]);
    assert.equal(fromFixture.code, 0, fromFixture.out);
    // Pagination is exercised: the mock serves at most 3 records per page.
    assert.ok(m.requests.filter((r) => r.includes('/Sections%20wanted') || r.includes('/Sections wanted')).length >= 5);
    assert.equal(
      await readFile(path.join(OUT, 'index.html'), 'utf8'),
      await readFile(path.join(`${OUT}-fixture`, 'index.html'), 'utf8'),
    );

    // Re-running the seed changes nothing.
    const again = await seed(m);
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /Pages: already exists/);
    assert.equal(m.tables.find((t) => t.name === 'Pages').records.length, 12);
  } finally {
    await m.close();
  }
});

test('build fails, and leaves the previous build untouched, when Airtable is unreachable', async () => {
  await mkdir(OUT, { recursive: true });
  await writeFile(path.join(OUT, 'index.html'), 'PREVIOUS GOOD BUILD');
  const b = await build({ AIRTABLE_TOKEN: 'x', AIRTABLE_BASE_ID: 'appX', AIRTABLE_API_URL: 'http://127.0.0.1:9' });
  assert.notEqual(b.code, 0);
  assert.match(b.out, /BUILD FAILED: Could not reach Airtable/);
  assert.equal(await readFile(path.join(OUT, 'index.html'), 'utf8'), 'PREVIOUS GOOD BUILD');
});

test('build fails without credentials, with a wrong token, or with a missing table', async () => {
  const none = await build({});
  assert.notEqual(none.code, 0);
  assert.match(none.out, /AIRTABLE_TOKEN and AIRTABLE_BASE_ID must be set/);

  const m = await startMockAirtable();
  try {
    const wrong = await build({ ...mockEnv(m), AIRTABLE_TOKEN: 'wrong' });
    assert.notEqual(wrong.code, 0);
    assert.match(wrong.out, /HTTP 401/);
    assert.doesNotMatch(wrong.out, /wrong/, 'token must never be printed');

    const empty = await build(mockEnv(m)); // base exists but has no tables yet
    assert.notEqual(empty.code, 0);
    assert.match(empty.out, /HTTP 404 while fetching table "Pages"/);
  } finally {
    await m.close();
  }
});

test('Markdown is limited to simple formatting and never outputs raw HTML', () => {
  assert.equal(renderMarkdown('**bold** and *italic* and [link](https://example.org)'),
    '<p><strong>bold</strong> and <em>italic</em> and <a href="https://example.org">link</a></p>');
  assert.equal(renderMarkdown('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(renderMarkdown('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.doesNotMatch(renderMarkdown('[x](javascript:alert(1))'), /<a /);
  assert.doesNotMatch(renderMarkdown('[x](data:text/html,hi)'), /<a /);
  assert.doesNotMatch(renderMarkdown('![tracker](https://example.org/pixel.gif)'), /<img/);
  assert.doesNotMatch(renderMarkdown('# Heading'), /<h1/);
  assert.match(renderMarkdown('[email](mailto:a@example.org)'), /href="mailto:a@example.org"/);
});

test('an unsafe button link stops the build', async () => {
  const fixture = path.join(ROOT, 'build', 'unsafe-fixture.js');
  await mkdir(path.dirname(fixture), { recursive: true });
  await writeFile(fixture, `import { records as r } from '../scripts/seed-data.js';
export const records = { ...r, Links: [...r.Links, { Label: 'Bad', URL: 'javascript:alert(1)', Section: 'join', Published: true }] };`);
  const b = await run('scripts/build.mjs', ['--fixture', fixture, '--out', `${OUT}-unsafe`]);
  assert.notEqual(b.code, 0);
  assert.match(b.out, /unsupported URL/);
  await rm(fixture);
});
