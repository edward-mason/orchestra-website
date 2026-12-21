// The website's text exactly as it was before the Airtable migration (index.html at commit 4af1cd1).
// Building from this fixture must produce a page that is pixel-identical to the old index.html;
// see scripts/compare-screenshots.mjs.
import { records as seed } from '../../scripts/seed-data.js';

const ORIGINAL_SLUGS = ['connect', 'about', 'rehearsals', 'concerts', 'join', 'support'];

export const records = {
  Pages: seed.Pages
    .filter((p) => ORIGINAL_SLUGS.includes(p.Slug))
    .map((p) => (p.Slug === 'join'
      ? { ...p, Body: p.Body.replace(' Membership is free.', '') }
      : p)),
  FAQ: [],
  Committee: [],
  'Sections wanted': [],
  Repertoire: [],
  Links: seed.Links.filter((l) => ['connect', 'join'].includes(l.Section)),
  Settings: [...seed.Settings.filter((r) => r.Key !== 'chat_enabled'), { Key: 'chat_enabled', Value: 'no' }], // the old page had no chat
};
