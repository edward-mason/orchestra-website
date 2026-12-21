// Seed content with every optional section switched on, using clearly fake sample data, so the
// styling of the FAQ, Committee and History sections can be reviewed before real content exists.
// Never deployed.
import { records as seed } from '../../scripts/seed-data.js';

export const records = {
  ...seed,
  Pages: seed.Pages.map((p) => (p.Slug === 'history'
    ? { ...p, Body: '*Sample text.* The committee will write the history of TSO here. It can have several paragraphs, **bold**, *italics* and [links](https://example.org).\n\nA second paragraph looks like this.' }
    : p)),
  FAQ: seed.FAQ.map((q) => ({ ...q, Published: true })),
  Committee: [
    { Name: 'Sample Person', Role: 'President', Email: 'president@example.org', Photo: [{ url: 'sample-photo.png', type: 'image/png' }], Order: 10, Published: true },
    { Name: 'Another Sample', Role: 'Secretary', Order: 20, Published: true },
    { Name: 'Third Sample', Role: 'Treasurer', Order: 30, Published: true },
  ],
  'Sections wanted': seed['Sections wanted'].map((s) => (
    s.Instrument === 'Viola' ? { ...s, Status: 'Especially needed', Note: 'Sample note: especially for the summer concert' }
      : s.Instrument === 'Violin' ? { ...s, Status: 'Full' } : s)),
  Repertoire: seed.Repertoire.map((r, i) => ({ ...r, Term: ['Michaelmas', 'Hilary', 'Trinity', 'Michaelmas'][i], Year: [2025, 2026, 2026, 2024][i] })),
};
