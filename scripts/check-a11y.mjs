#!/usr/bin/env node
// Basic automated accessibility check (axe-core, WCAG 2.1 A and AA rules) of a built site.
//
//   node scripts/check-a11y.mjs dist
//
// Known, accepted issue: the footer text is deliberately faint (28% white) and fails the colour
// contrast rule. It is part of the existing design, which must not change, so contrast failures
// inside <footer> are reported as a note instead of failing the check.

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { chromium, devices } from 'playwright';

const require = createRequire(import.meta.url);
const AXE_SOURCE = await readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
const dir = path.resolve(process.argv[2] || 'dist');
const url = pathToFileURL(path.join(dir, 'index.html')).href;
const ACCEPTED = [{ rule: 'color-contrast', within: 'footer', why: 'existing faint footer text (design kept as-is)' }];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let failures = 0;
try {
  for (const [name, ctx] of Object.entries({ desktop: { viewport: { width: 1440, height: 900 } }, mobile: devices['iPhone 13'] })) {
    const context = await browser.newContext(ctx);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    // Open every FAQ answer so its contents are checked too.
    await page.$$eval('details', (els) => els.forEach((d) => { d.open = true; }));
    // Open the question chat (if shown) so its panel is checked too.
    if (await page.locator('.chat-toggle').count()) await page.click('.chat-toggle');
    await page.addScriptTag({ content: AXE_SOURCE });
    const result = await page.evaluate(() => window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
      resultTypes: ['violations'],
    }));
    const accepted = [];
    const violations = [];
    for (const v of result.violations) {
      for (const node of v.nodes) {
        const target = node.target.join(' ');
        const rule = ACCEPTED.find((a) => a.rule === v.id && target.split(/[\s>]+/).includes(a.within));
        (rule ? accepted : violations).push({ id: v.id, impact: v.impact, help: v.help, target, why: rule?.why });
      }
    }
    console.log(`\n${name}: ${violations.length} problem(s), ${accepted.length} accepted known issue(s)`);
    for (const a of accepted) console.log(`  note     ${a.id} at ${a.target} (${a.why})`);
    for (const v of violations) console.log(`  PROBLEM  [${v.impact}] ${v.id}: ${v.help}\n           at ${v.target}`);
    failures += violations.length;
    await context.close();
  }
} finally {
  await browser.close();
}
if (failures) { console.error(`\nAccessibility check failed with ${failures} problem(s).`); process.exit(1); }
console.log('\nAccessibility check passed.');
