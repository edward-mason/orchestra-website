#!/usr/bin/env node
// Visual regression check for the Airtable migration.
//
//   node scripts/compare-screenshots.mjs [--before-ref 4af1cd1] [--after dist]
//
// 1. Whole-page check: the OLD index.html (taken from git) vs. a build from
//    tests/fixtures/original.js (the old wording, word for word). Must be pixel-identical on
//    desktop and mobile.
// 2. Section check: every section of the OLD page vs. the same section of the new build
//    (default dist/, i.e. the real content). Reports which sections are pixel-identical.
// 3. Saves full-page before/after screenshots (2x) to screenshots/ for people to look at.
//
// Exits with code 1 if check 1 finds any difference.

import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, devices } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const BEFORE_REF = opt('--before-ref', '4af1cd1');
const AFTER_DIR = path.resolve(ROOT, opt('--after', 'dist'));
const PREVIEW_DIR = path.resolve(ROOT, opt('--preview', 'build/preview-all'));
const SHOTS = path.join(ROOT, 'screenshots');
const BUILD = path.join(ROOT, 'build');

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { ...devices['iPhone 13'] },
};

const run = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });

async function prepare() {
  // Old page, straight from git history, with its assets.
  const beforeDir = path.join(BUILD, 'before');
  await rm(beforeDir, { recursive: true, force: true });
  await mkdir(beforeDir, { recursive: true });
  await writeFile(path.join(beforeDir, 'index.html'), run('git', ['show', `${BEFORE_REF}:index.html`]));
  await cp(path.join(ROOT, 'public'), beforeDir, { recursive: true });
  // New template filled with the old wording.
  run('node', ['scripts/build.mjs', '--fixture', 'tests/fixtures/original.js', '--out', 'build/original']);
  return { beforeDir, originalDir: path.join(BUILD, 'original') };
}

async function open(browser, kind, dir, extraCss) {
  const context = await browser.newContext({ ...VIEWPORTS[kind], ...(kind === 'desktop' && { deviceScaleFactor: 1 }) });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(dir, 'index.html')).href, { waitUntil: 'networkidle' });
  // The floating chat button sits over whatever is under it; leave it out of the comparisons.
  await page.addStyleTag({ content: `#tso-chat{display:none!important}${extraCss || ''}` });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1, 1);
  return { context, page };
}

function diff(a, b) {
  const A = PNG.sync.read(a); const B = PNG.sync.read(b);
  if (A.width !== B.width || A.height !== B.height) {
    return { pixels: Infinity, note: `size differs: ${A.width}x${A.height} vs ${B.width}x${B.height}` };
  }
  const out = new PNG({ width: A.width, height: A.height });
  const pixels = pixelmatch(A.data, B.data, out.data, A.width, A.height, { threshold: 0 });
  return { pixels, png: PNG.sync.write(out), size: `${A.width}x${A.height}` };
}

const shot = (page, o = {}) => page.screenshot({ animations: 'disabled', caret: 'hide', ...o });

async function wholePage(browser, beforeDir, originalDir) {
  let ok = true;
  for (const kind of Object.keys(VIEWPORTS)) {
    // One page open at a time: two pages rendering at once gave antialiasing noise.
    const grab = async (dir) => {
      const { context, page } = await open(browser, kind, dir);
      const png = await shot(page, { fullPage: true });
      await context.close();
      return png;
    };
    const r = diff(await grab(beforeDir), await grab(originalDir));
    const same = r.pixels === 0;
    ok &&= same;
    console.log(`  ${kind.padEnd(8)} ${same ? 'IDENTICAL' : `DIFFERENT (${r.note ?? `${r.pixels} pixels`})`} ${r.size ?? ''}`);
    if (r.png && !same) await writeFile(path.join(SHOTS, `diff-wholepage-${kind}.png`), r.png);
  }
  return ok;
}

// Markup and every computed CSS property of an element and its descendants. If these match, the
// element renders identically; remaining pixel differences come only from where it sits on the
// page (e.g. moved down by 26.88px because an earlier paragraph gained a line, which changes
// sub-pixel text antialiasing and the fixed background behind the translucent card).
async function signature(page, selector) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return null;
    const html = root.outerHTML.replace(/ rel="noopener"/g, '').replace(/\s+/g, ' ');
    const styles = [root, ...root.querySelectorAll('*')].map((el) => {
      const cs = getComputedStyle(el);
      return Array.from(cs).map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
    });
    return JSON.stringify([html, styles]);
  }, selector);
}

// Scrolls each section to the same place in the viewport so the fixed background behind the
// translucent cards is the same in both pages, then compares just that rectangle.
const PAD = 'body { padding-bottom: 3000px !important; }';
async function sectionShot(page, id) {
  const box = await page.evaluate((sid) => {
    const el = document.getElementById(sid);
    if (!el) return null;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120, behavior: 'instant' });
    const r = el.getBoundingClientRect();
    return { x: Math.floor(r.left), y: Math.floor(r.top), width: Math.ceil(r.width), height: Math.ceil(r.height) };
  }, id);
  if (!box) return null;
  await page.waitForTimeout(50);
  return shot(page, { clip: box });
}

async function sections(browser, beforeDir, afterDir) {
  const results = {};
  for (const kind of Object.keys(VIEWPORTS)) {
    const capture = async (dir, ids) => {
      const { context, page } = await open(browser, kind, dir, PAD);
      ids ??= await page.$$eval('main section', (els) => els.map((e) => e.id));
      const out = { ids };
      for (const id of ids) {
        out[id] = await sectionShot(page, id);
        out[`sig:${id}`] = await signature(page, `#${id}`);
      }
      for (const sel of ['header', 'footer']) out[`sig:${sel}`] = await signature(page, sel);
      for (const sel of ['header', 'footer']) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        out[sel] = await page.locator(sel).screenshot({ animations: 'disabled' });
      }
      await context.close();
      return out;
    };
    const A = await capture(beforeDir);
    const B = await capture(afterDir, A.ids);
    for (const id of [...A.ids, 'header', 'footer']) {
      const r = B[id] ? diff(A[id], B[id]) : { pixels: Infinity, note: 'missing from new page' };
      const sameCode = A[`sig:${id}`] === B[`sig:${id}`];
      (results[id] ??= {})[kind] = r.pixels === 0
        ? 'identical'
        : `${r.note ?? `${r.pixels} px differ`}; markup+styles ${sameCode ? 'SAME' : 'CHANGED'}`;
      if (r.png && r.pixels) await writeFile(path.join(SHOTS, `diff-section-${id}-${kind}.png`), r.png);
    }
  }
  return results;
}

async function gallery(browser, dirs) {
  for (const [label, dir] of Object.entries(dirs)) {
    for (const kind of Object.keys(VIEWPORTS)) {
      const context = await browser.newContext({ ...VIEWPORTS[kind], ...(kind === 'desktop' && { deviceScaleFactor: 2 }) });
      const page = await context.newPage();
      await page.goto(pathToFileURL(path.join(dir, 'index.html')).href, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(1, 1);
      await writeFile(path.join(SHOTS, `${label}-${kind}.png`), await shot(page, { fullPage: true }));
      await context.close();
    }
  }
}

async function main() {
  await mkdir(SHOTS, { recursive: true });
  const { beforeDir, originalDir } = await prepare();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    console.log(`1. Whole page: old index.html (${BEFORE_REF}) vs new template with the old wording`);
    const ok = await wholePage(browser, beforeDir, originalDir);

    console.log(`\n2. Each existing section: old page vs ${path.relative(ROOT, AFTER_DIR)}/ (current content)`);
    const res = await sections(browser, beforeDir, AFTER_DIR);
    for (const [id, r] of Object.entries(res)) console.log(`  ${id.padEnd(12)} desktop: ${r.desktop.padEnd(22)} mobile: ${r.mobile}`);

    console.log('\n3. Saving full-page screenshots to screenshots/');
    await gallery(browser, { before: beforeDir, after: AFTER_DIR, 'preview-all-sections': PREVIEW_DIR });
    console.log('  done');
    if (!ok) { console.error('\nWhole-page check FAILED: the new template does not reproduce the old page.'); process.exitCode = 1; }
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
