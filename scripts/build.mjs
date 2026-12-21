#!/usr/bin/env node
// Builds the static website into dist/.
//
//   npm run build                    -> fetches content from Airtable (needs AIRTABLE_TOKEN and AIRTABLE_BASE_ID)
//   node scripts/build.mjs --fixture <file.js|file.json>
//                                    -> builds from a local copy of the content (tests and CI only)
//
// Airtable is only contacted here, at build time. The generated site never calls Airtable.
// Any problem fetching or validating the content stops the build with an error, so Vercel keeps
// the last good deployment live.

import { readFile, writeFile, mkdir, rm, rename, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import MarkdownIt from 'markdown-it';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE = path.join(ROOT, 'src', 'index.template.html');
const CHAT_CLIENT = path.join(ROOT, 'src', 'chat.client.js');
const PUBLIC_DIR = path.join(ROOT, 'public');
const LOGO_FILE = '462661142_576296568172238_7560912236331560459_n.jpg';

export const TABLES = ['Pages', 'FAQ', 'Committee', 'Sections wanted', 'Repertoire', 'Links', 'Settings'];
const REQUIRED_SETTINGS = [
  'site_name', 'header_title', 'header_title_accent', 'tagline', 'logo_alt', 'footer_text', 'description', 'site_url',
];
const LIST_SECTIONS = new Set(['faq', 'committee', 'players-wanted', 'repertoire']);

class BuildError extends Error {}
const fail = (msg) => { throw new BuildError(msg); };
const warnings = [];
const warn = (msg) => { warnings.push(msg); console.warn(`warning: ${msg}`); };

// ---------------------------------------------------------------------------------------------
// Loading content
// ---------------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function airtableRequest(url, token, what) {
  const attempts = 4;
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      if (attempt < attempts) { await sleep(500 * 2 ** attempt); continue; }
      fail(`Could not reach Airtable while fetching ${what}: ${err.cause?.code || err.name}: ${err.message}`);
    }
    if (res.ok) return res.json();
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < attempts) { await sleep(1000 * 2 ** attempt); continue; }
    let detail = '';
    try { detail = JSON.stringify((await res.json()).error ?? ''); } catch { /* ignore */ }
    const hint = {
      401: ' (check AIRTABLE_TOKEN)',
      403: ' (the token needs the data.records:read scope and access to this base)',
      404: ' (check AIRTABLE_BASE_ID and that the table exists with exactly this name)',
    }[res.status] ?? '';
    fail(`Airtable returned HTTP ${res.status} while fetching ${what}${hint} ${detail}`.trim());
  }
}

async function fetchTable(apiUrl, baseId, token, table) {
  const out = [];
  let offset;
  do {
    const u = new URL(`${apiUrl}/v0/${encodeURIComponent(baseId)}/${encodeURIComponent(table)}`);
    u.searchParams.set('pageSize', '100');
    if (offset) u.searchParams.set('offset', offset);
    const page = await airtableRequest(u, token, `table "${table}"`);
    if (!Array.isArray(page.records)) fail(`Unexpected Airtable response for table "${table}".`);
    out.push(...page.records);
    offset = page.offset;
  } while (offset);
  return out;
}

async function loadFromAirtable() {
  const token = process.env.AIRTABLE_TOKEN?.trim();
  const baseId = process.env.AIRTABLE_BASE_ID?.trim();
  if (!token || !baseId) fail('AIRTABLE_TOKEN and AIRTABLE_BASE_ID must be set (see .env.example).');
  const apiUrl = (process.env.AIRTABLE_API_URL || 'https://api.airtable.com').replace(/\/$/, '');
  const data = {};
  for (const table of TABLES) data[table] = await fetchTable(apiUrl, baseId, token, table);
  return data;
}

// Airtable omits empty fields and unticked checkboxes; fixtures are normalised the same way.
const isEmpty = (v) => v === '' || v === false || v == null || (Array.isArray(v) && v.length === 0);
function toAirtableShape(rows, table) {
  return rows.map((fields, i) => ({
    id: `rec${table.replace(/\W/g, '')}${String(i).padStart(4, '0')}`,
    fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => !isEmpty(v))),
  }));
}

async function loadFromFixture(file) {
  const abs = path.resolve(file);
  const mod = abs.endsWith('.json')
    ? JSON.parse(await readFile(abs, 'utf8'))
    : await import(pathToFileURL(abs).href);
  const records = mod.records ?? mod.default?.records;
  if (!records) fail(`Fixture ${file} must export "records".`);
  const data = {};
  for (const table of TABLES) {
    if (!Array.isArray(records[table])) fail(`Fixture ${file} has no table "${table}".`);
    data[table] = toAirtableShape(records[table], table);
  }
  return { data, fixtureDir: path.dirname(abs) };
}

// ---------------------------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------------------------

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const SAFE_URL = /^(https?:\/\/|mailto:|tel:|#)/i;

// Simple Markdown only: paragraphs, **bold**, *italics*, [links](https://…) and lists.
// Raw HTML is never rendered (html: false), images are disabled (they would make the live site
// load third-party content) and links are limited to http(s), mailto and tel.
const md = new MarkdownIt('zero', { html: false, linkify: false, typographer: false, breaks: false })
  .enable(['paragraph', 'newline', 'emphasis', 'link', 'list', 'escape', 'backticks', 'entity', 'text', 'balance_pairs', 'fragments_join', 'text_join', 'reference', 'strikethrough'], true);
md.validateLink = (url) => SAFE_URL.test(url.trim());
md.core.ruler.push('md_list_class', (state) => {
  for (const t of state.tokens) {
    if (t.type === 'bullet_list_open' || t.type === 'ordered_list_open') t.attrJoin('class', 'md-list');
  }
});

export const renderMarkdown = (src) => md.render(String(src ?? '').replace(/\r\n?/g, '\n')).trim();

const byOrder = (a, b) => (a.fields.Order ?? Infinity) - (b.fields.Order ?? Infinity);
const published = (r) => r.fields.Published === true;
const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------------------------------------
// Section renderers
// ---------------------------------------------------------------------------------------------

const I1 = ' '.repeat(8);
const I2 = ' '.repeat(12);
const I3 = ' '.repeat(16);
const I4 = ' '.repeat(20);

function renderButtons(links) {
  if (!links.length) return '';
  const items = links.map((l) => {
    const cls = l.fields.Style === 'Gold' ? 'btn btn-gold' : 'btn';
    const target = l.fields['Open in new tab'] ? ' target="_blank" rel="noopener"' : '';
    return `${I3}<a href="${escapeHtml(l.fields.URL.trim())}" class="${cls}"${target}>${escapeHtml(l.fields.Label)}</a>\n`;
  }).join('');
  return `${I2}<div class="btn-group">\n${items}${I2}</div>\n`;
}

function renderFaq(rows) {
  if (!rows.length) return '';
  const items = rows.map((r) => (
    `${I3}<details class="faq-item">\n`
    + `${I4}<summary>${escapeHtml(r.fields.Question)}</summary>\n`
    + `${I4}<div class="faq-answer">${renderMarkdown(r.fields.Answer)}</div>\n`
    + `${I3}</details>\n`
  )).join('');
  return `${I2}<div class="faq-list">\n${items}${I2}</div>\n`;
}

function renderCommittee(rows, photos) {
  if (!rows.length) return '';
  const items = rows.map((r) => {
    const f = r.fields;
    const photo = photos.get(r.id);
    const initials = String(f.Name).trim().split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
    const img = photo
      ? `${I4}<img src="${escapeHtml(photo)}" alt="${escapeHtml(f.Name)}" class="committee-photo" width="96" height="96">\n`
      : `${I4}<span class="committee-photo committee-initials" aria-hidden="true">${escapeHtml(initials)}</span>\n`;
    const role = f.Role ? `${I4}<div class="committee-role">${escapeHtml(f.Role)}</div>\n` : '';
    const email = f.Email
      ? `${I4}<a class="committee-email" href="mailto:${escapeHtml(f.Email.trim())}">${escapeHtml(f.Email.trim())}</a>\n`
      : '';
    return `${I3}<li class="committee-member">\n${img}${I4}<div class="committee-name">${escapeHtml(f.Name)}</div>\n${role}${email}${I3}</li>\n`;
  }).join('');
  return `${I2}<ul class="committee-grid">\n${items}${I2}</ul>\n`;
}

const STATUSES = ['Welcome', 'Especially needed', 'Full'];
function renderPlayers(rows) {
  if (!rows.length) return '';
  const items = rows.map((r) => {
    const f = r.fields;
    const status = STATUSES.includes(f.Status) ? f.Status : 'Welcome';
    const note = f.Note ? `${I4}<span class="player-note">${escapeHtml(f.Note)}</span>\n` : '';
    return `${I3}<li class="player">\n`
      + `${I4}<span class="player-instrument">${escapeHtml(f.Instrument)}</span>\n`
      + `${I4}<span class="player-status status-${slugify(status)}">${escapeHtml(status)}</span>\n`
      + `${note}${I3}</li>\n`;
  }).join('');
  return `${I2}<ul class="players-list">\n${items}${I2}</ul>\n`;
}

// Oxford terms within a calendar year, latest first: Michaelmas (Oct) > Trinity (Apr) > Hilary (Jan).
const TERM_RANK = { Michaelmas: 3, Trinity: 2, Hilary: 1 };
function renderRepertoire(rows) {
  if (!rows.length) return '';
  const sorted = [...rows].sort((a, b) => (
    (b.fields.Year ?? -Infinity) - (a.fields.Year ?? -Infinity)
    || (TERM_RANK[b.fields.Term] ?? 0) - (TERM_RANK[a.fields.Term] ?? 0)
    || String(a.fields.Composer).localeCompare(String(b.fields.Composer))
  ));
  const showWhen = sorted.some((r) => r.fields.Term || r.fields.Year);
  const head = `${I3}<thead>\n${I4}<tr><th scope="col">Composer</th><th scope="col">Work</th>${showWhen ? '<th scope="col">Performed</th>' : ''}</tr>\n${I3}</thead>\n`;
  const body = sorted.map((r) => {
    const f = r.fields;
    const when = [f.Term, f.Year].filter(Boolean).join(' ') || '—';
    return `${I4}<tr><td>${escapeHtml(f.Composer)}</td><td>${escapeHtml(f.Work)}</td>${showWhen ? `<td>${escapeHtml(when)}</td>` : ''}</tr>\n`;
  }).join('');
  return `${I2}<table class="repertoire-table">\n${head}${I3}<tbody>\n${body}${I3}</tbody>\n${I2}</table>\n`;
}

// ---------------------------------------------------------------------------------------------
// Committee photos: Airtable attachment links expire after a few hours, so photos are downloaded
// at build time and served from the website itself.
// ---------------------------------------------------------------------------------------------

const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

async function collectPhotos(members, outDir, fixtureDir) {
  const photos = new Map();
  for (const r of members) {
    const att = r.fields.Photo?.[0];
    if (!att) continue;
    const ext = IMAGE_EXT[att.type];
    if (!ext) fail(`Committee photo for "${r.fields.Name}" must be a JPG, PNG, WebP or GIF image (got ${att.type || 'unknown type'}).`);
    const src = att.thumbnails?.large?.url || att.url;
    let bytes;
    if (/^https?:\/\//i.test(src)) {
      let res;
      try {
        res = await fetch(src, { signal: AbortSignal.timeout(30_000) });
      } catch (err) {
        fail(`Could not download committee photo for "${r.fields.Name}": ${err.message}`);
      }
      if (!res.ok) fail(`Could not download committee photo for "${r.fields.Name}": HTTP ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
    } else if (fixtureDir) {
      bytes = await readFile(path.resolve(fixtureDir, src));
    } else {
      fail(`Committee photo for "${r.fields.Name}" has no usable URL.`);
    }
    const name = `media/committee-${slugify(r.fields.Name) || 'member'}-${r.id.slice(-6).toLowerCase()}.${ext}`;
    await mkdir(path.join(outDir, 'media'), { recursive: true });
    await writeFile(path.join(outDir, name), bytes);
    photos.set(r.id, name);
  }
  return photos;
}

// ---------------------------------------------------------------------------------------------
// Validation and page assembly
// ---------------------------------------------------------------------------------------------

function readSettings(rows) {
  const settings = {};
  for (const r of rows) {
    const key = r.fields.Key?.trim();
    if (key) settings[key] = String(r.fields.Value ?? '').trim();
  }
  const missing = REQUIRED_SETTINGS.filter((k) => !settings[k]);
  if (missing.length) fail(`Settings table is missing values for: ${missing.join(', ')}`);
  let url;
  try { url = new URL(settings.site_url); } catch { fail('Settings → site_url must be a full address such as https://example.org'); }
  if (url.protocol !== 'https:') fail('Settings → site_url must start with https://');
  settings.site_url = url.href.replace(/\/$/, '');
  return settings;
}

function headMeta(s, links) {
  const SOCIAL = /(^|\.)(facebook\.com|instagram\.com|x\.com|twitter\.com|youtube\.com|tiktok\.com|threads\.net|bsky\.app|linkedin\.com|soundcloud\.com|spotify\.com)$/i;
  const sameAs = links
    .map((l) => { try { return new URL(l.fields.URL.trim()); } catch { return null; } })
    .filter((u) => u && /^https?:$/.test(u.protocol) && SOCIAL.test(u.hostname))
    .map((u) => u.href);
  const logo = `${s.site_url}/logo.jpg`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MusicGroup',
    name: s.site_name,
    url: `${s.site_url}/`,
    logo,
    image: logo,
    description: s.description,
    genre: 'Classical',
    ...(s.contact_email && { email: s.contact_email }),
    ...(s.venue_name && {
      location: {
        '@type': 'Place',
        name: s.venue_name,
        address: {
          '@type': 'PostalAddress',
          ...(s.venue_street && { streetAddress: s.venue_street }),
          ...(s.venue_city && { addressLocality: s.venue_city }),
          ...(s.venue_postcode && { postalCode: s.venue_postcode }),
          addressCountry: 'GB',
        },
      },
    }),
    ...(sameAs.length && { sameAs }),
  };
  const ld = JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c').replace(/\n/g, '\n    ');
  const e = escapeHtml;
  return [
    `    <meta name="description" content="${e(s.description)}">`,
    `    <link rel="canonical" href="${e(s.site_url)}/">`,
    '    <meta property="og:type" content="website">',
    `    <meta property="og:site_name" content="${e(s.site_name)}">`,
    `    <meta property="og:title" content="${e(s.site_name)}">`,
    `    <meta property="og:description" content="${e(s.description)}">`,
    `    <meta property="og:url" content="${e(s.site_url)}/">`,
    `    <meta property="og:image" content="${e(logo)}">`,
    '    <meta property="og:image:type" content="image/jpeg">',
    '    <meta property="og:image:width" content="1080">',
    '    <meta property="og:image:height" content="1080">',
    `    <meta property="og:image:alt" content="${e(s.logo_alt)}">`,
    '    <meta property="og:locale" content="en_GB">',
    '    <meta name="twitter:card" content="summary">',
    `    <script type="application/ld+json">\n    ${ld}\n    </script>`,
  ].join('\n');
}

async function render(data, outDir, fixtureDir) {
  const settings = readSettings(data.Settings);

  // Links (buttons), grouped by section slug.
  const links = data.Links.filter(published).sort(byOrder).filter((l) => {
    const f = l.fields;
    if (!f.Label || !f.URL) { warn(`Links: skipping a row without Label or URL (${f.Label || f.URL || l.id}).`); return false; }
    if (!SAFE_URL.test(f.URL.trim())) fail(`Links: "${f.Label}" has an unsupported URL "${f.URL}". Use https://…, mailto: or tel:.`);
    return true;
  });

  const faq = data.FAQ.filter(published).filter((r) => r.fields.Question && r.fields.Answer).sort(byOrder);
  const committee = data.Committee.filter(published).filter((r) => r.fields.Name).sort(byOrder);
  const players = data['Sections wanted'].filter(published).filter((r) => r.fields.Instrument).sort(byOrder);
  const repertoire = data.Repertoire.filter((r) => r.fields.Composer && r.fields.Work);
  const photos = await collectPhotos(committee, outDir, fixtureDir);

  const lists = {
    faq: renderFaq(faq),
    committee: renderCommittee(committee, photos),
    'players-wanted': renderPlayers(players),
    repertoire: renderRepertoire(repertoire),
  };

  const seen = new Set();
  const sections = [];
  for (const page of data.Pages.filter(published).sort(byOrder)) {
    const f = page.fields;
    const slug = f.Slug?.trim();
    if (!slug) { warn(`Pages: skipping a published row without a Slug ("${f['Section title'] ?? page.id}").`); continue; }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`Pages: Slug "${slug}" may only contain lower-case letters, numbers and dashes.`);
    if (seen.has(slug)) fail(`Pages: Slug "${slug}" is used by more than one row.`);
    seen.add(slug);
    if (!f['Section title']) fail(`Pages: row "${slug}" has no Section title.`);

    const body = f.Body?.trim() ? `${I2}${renderMarkdown(f.Body).replace(/\n/g, `\n${I2}`)}\n` : '';
    const list = LIST_SECTIONS.has(slug) ? lists[slug] : '';
    const buttons = renderButtons(links.filter((l) => l.fields.Section?.trim() === slug));
    // Sections with nothing to show stay hidden (e.g. FAQ before any question is published).
    if (LIST_SECTIONS.has(slug) ? !list : !body && !buttons) continue;

    const icon = f.Icon?.trim() ? `<span class="section-icon">${escapeHtml(f.Icon.trim())}</span> ` : '';
    sections.push({
      slug,
      menu: f['Show in menu'] ? (f['Menu label']?.trim() || f['Section title']) : null,
      html: `${I1}<section id="${slug}">\n${I2}<h2>${icon}${escapeHtml(f['Section title'])}</h2>\n${body}${list}${buttons}${I1}</section>\n`,
    });
  }
  if (!sections.length) fail('Pages: no published sections; refusing to build an empty website.');
  for (const l of links) {
    if (!seen.has(l.fields.Section?.trim())) warn(`Links: "${l.fields.Label}" belongs to section "${l.fields.Section}", which is not on the page.`);
  }

  const nav = sections.filter((s) => s.menu).map((s) => `${I1}<a href="#${s.slug}">${escapeHtml(s.menu)}</a>\n`).join('');
  const main = sections.map((s) => s.html).join('\n');

  const chat = await renderChat(settings);
  if (chat && !settings.contact_email) fail('Settings → contact_email is needed for the question chat (or set chat_enabled to "no").');
  const template = await readFile(TEMPLATE, 'utf8');
  const vars = { ...settings };
  let html = template
    .replace('<!--@head-meta-->', () => headMeta(settings, links))
    .replace('<!--@nav-->', () => nav)
    .replace('<!--@sections-->', () => main)
    .replace('<!--@chat-->', () => chat)
    .replace(/\{\{(\w+)\}\}/g, (m, key) => (key in vars ? escapeHtml(vars[key]) : m));
  const leftover = html.match(/\{\{\w+\}\}|<!--@[\w-]+-->/);
  if (leftover) fail(`Template placeholder ${leftover[0]} was not filled in.`);

  await writeFile(path.join(outDir, 'index.html'), html);
  // What the question chat answers from (read by api/chat.js). Only text that is on the page.
  const knowledge = {
    site_name: settings.site_name,
    email: settings.contact_email || '',
    text: `# ${settings.site_name}\n${settings.tagline}\n${settings.description}\n${htmlToText(main)}`,
  };
  await writeFile(path.join(outDir, 'chat-knowledge.json'), `${JSON.stringify(knowledge, null, 2)}\n`);
  return { sections: sections.map((s) => s.slug), counts: { faq: faq.length, committee: committee.length, players: players.length, repertoire: repertoire.length, links: links.length } };
}

// ---------------------------------------------------------------------------------------------
// Question chat: the button and panel on the page, and the text the chat answers from.
// ---------------------------------------------------------------------------------------------

const decodeEntities = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

// The visible page text, with links written out, so the chat knows only what the website says.
export function htmlToText(html) {
  return decodeEntities(html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, label) => {
      const target = decodeEntities(href).replace(/^mailto:/, '');
      const text = label.replace(/<[^>]+>/g, '');
      return decodeEntities(text).trim() === target ? text : `${text} (${target})`;
    })
    .replace(/<\/span>\s*(?=<span)/gi, ': ')
    .replace(/<h2[^>]*>/gi, '\n## ')
    .replace(/<\/(p|li|tr|h2|summary|div|section)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ''))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').replace(/\s*\|\s*$/, '').trim()).filter(Boolean).join('\n')
    .replace(/\n## /g, '\n\n## ');
}

function chatEnabled(settings) {
  return !/^(no|off|false|0)$/i.test(settings.chat_enabled ?? '');
}

async function renderChat(settings) {
  if (!chatEnabled(settings)) return '';
  const e = escapeHtml;
  const intro = settings.chat_intro || `Hi! Ask me anything about ${settings.site_name}. If I don't know, I'll point you to our email.`;
  const script = (await readFile(CHAT_CLIENT, 'utf8')).replace(/<\/script/gi, '<\\/script');
  return `    <div id="tso-chat" data-email="${e(settings.contact_email || '')}">
        <div class="chat-panel" id="tso-chat-panel" role="dialog" aria-labelledby="tso-chat-title" hidden>
            <div class="chat-head">
                <h2 id="tso-chat-title">Ask us a question</h2>
                <button type="button" class="chat-close" aria-label="Close questions">×</button>
            </div>
            <div class="chat-log" role="log" aria-live="polite">
                <div class="chat-msg chat-msg-bot">${e(intro)}</div>
            </div>
            <form class="chat-form">
                <label for="tso-chat-input" class="chat-label">Your question</label>
                <input id="tso-chat-input" type="text" maxlength="500" autocomplete="off" placeholder="Type your question…" required>
                <button type="submit">Ask</button>
            </form>
            <p class="chat-note">Answers are written by AI from this website and may be wrong. For anything important, email ${e(settings.contact_email || 'us')}.</p>
        </div>
        <button type="button" class="chat-toggle" aria-expanded="false" aria-controls="tso-chat-panel">✉ Ask us</button>
    </div>
    <script>
${script}    </script>
`;
}

// ---------------------------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const fixture = opt('--fixture');
  const outDir = path.resolve(ROOT, opt('--out') || 'dist');
  const tmpDir = `${outDir}.tmp-${process.pid}`;

  const started = Date.now();
  let data; let fixtureDir;
  if (fixture) {
    console.log(`Building from local fixture ${fixture} (NOT from Airtable).`);
    ({ data, fixtureDir } = await loadFromFixture(fixture));
  } else {
    console.log('Fetching content from Airtable…');
    data = await loadFromAirtable();
  }
  for (const t of TABLES) console.log(`  ${t}: ${data[t].length} records`);

  // Build into a temporary folder and only swap it into place once everything has succeeded.
  await rm(tmpDir, { recursive: true, force: true });
  await mkdir(tmpDir, { recursive: true });
  try {
    if (existsSync(PUBLIC_DIR)) await cp(PUBLIC_DIR, tmpDir, { recursive: true });
    await cp(path.join(PUBLIC_DIR, LOGO_FILE), path.join(tmpDir, 'logo.jpg'));
    const result = await render(data, tmpDir, fixtureDir);
    await rm(outDir, { recursive: true, force: true });
    await rename(tmpDir, outDir);
    console.log(`Sections on the page: ${result.sections.join(', ')}`);
    console.log(`Published: ${JSON.stringify(result.counts)}`);
    console.log(`Built ${path.relative(ROOT, outDir)}/ in ${Date.now() - started} ms${warnings.length ? ` with ${warnings.length} warning(s)` : ''}.`);
  } catch (err) {
    await rm(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`\nBUILD FAILED: ${err.message}`);
    if (!(err instanceof BuildError)) console.error(err.stack);
    console.error('Nothing was published; the previous version of the website stays live.');
    process.exit(1);
  });
}
