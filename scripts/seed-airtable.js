#!/usr/bin/env node
// One-off: creates the website's tables in an EMPTY Airtable base and fills them with the site's
// current text (scripts/seed-data.js), so nothing is lost on day one.
//
//   AIRTABLE_TOKEN=pat... AIRTABLE_BASE_ID=app... node scripts/seed-airtable.js
//   (or put both in a .env file and run: node --env-file=.env scripts/seed-airtable.js)
//
// The personal access token needs these scopes, and access to the base:
//   schema.bases:read    – see which tables already exist
//   schema.bases:write   – create tables and fields
//   data.records:read    – (used by the website build with the same token, if you only make one)
//   data.records:write   – add the starting records
//
// Safe to re-run: a table that already exists is left alone (not changed, not refilled).

import { schema, records } from './seed-data.js';

const token = process.env.AIRTABLE_TOKEN?.trim();
const baseId = process.env.AIRTABLE_BASE_ID?.trim();
const API = (process.env.AIRTABLE_API_URL || 'https://api.airtable.com').replace(/\/$/, '');
if (!token || !baseId) {
  console.error('Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID first (see .env.example).');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Airtable allows 5 requests per second per base.
async function api(method, path, body) {
  for (let attempt = 1; ; attempt++) {
    await sleep(220);
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 5) { await sleep(1000 * 2 ** attempt); continue; }
    const text = await res.text();
    const err = new Error(`${method} ${path} -> HTTP ${res.status}: ${text}`);
    err.status = res.status;
    throw err;
  }
}

async function main() {
  const { tables: existing } = await api('GET', `/v0/meta/bases/${baseId}/tables`);
  const existingNames = new Set(existing.map((t) => t.name));

  for (const [name, def] of Object.entries(schema)) {
    if (existingNames.has(name)) {
      console.log(`- ${name}: already exists, left unchanged`);
      continue;
    }
    const table = await api('POST', `/v0/meta/bases/${baseId}/tables`, {
      name,
      description: def.description,
      fields: def.fields,
    });
    console.log(`+ ${name}: table created`);

    if (name === 'Pages') {
      // "Last updated" is an automatic "Last modified time" field. The API may refuse to create
      // this field type; if so, it takes ten seconds to add by hand (see message below).
      try {
        await api('POST', `/v0/meta/bases/${baseId}/tables/${table.id}/fields`, {
          name: 'Last updated',
          type: 'lastModifiedTime',
          description: 'Filled in automatically by Airtable when a row is edited.',
        });
        console.log('  + Last updated field created');
      } catch (err) {
        console.warn(`  ! Could not create "Last updated" automatically (${err.status}). In Airtable, open Pages, click "+" to add a field, choose "Last modified time", and name it "Last updated".`);
      }
    }

    const rows = records[name] ?? [];
    for (let i = 0; i < rows.length; i += 10) {
      await api('POST', `/v0/${baseId}/${encodeURIComponent(name)}`, {
        typecast: true,
        records: rows.slice(i, i + 10).map((fields) => ({ fields })),
      });
    }
    console.log(`  + ${rows.length} record(s) added`);
  }

  const leftover = existing.filter((t) => !schema[t.name]);
  if (leftover.length) {
    console.log(`\nThe base also has: ${leftover.map((t) => `"${t.name}"`).join(', ')}. The website ignores these; you can delete "Table 1" if Airtable created it.`);
  }
  console.log('\nDone. Remember to check the FAQ drafts (ticked "Needs checking") before publishing them.');
}

main().catch((err) => {
  console.error(`\nSeeding failed: ${err.message}`);
  process.exit(1);
});
