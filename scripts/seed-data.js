// The website's starting content, used in two places:
//   1. scripts/seed-airtable.js creates the Airtable tables from `schema` and fills them with `records`.
//   2. The CI workflow builds the site from `records` (npm run build:fixture), so link and
//      accessibility checks run without needing Airtable access.
//
// Once Airtable has been seeded, Airtable is the source of truth: editing this file does NOT change
// the live website.

const CHECKBOX = { icon: 'check', color: 'greenBright' };
const INTEGER = { precision: 0 };

export const EMAIL = 'oxfordturlstreetorchestra@gmail.com';
export const MAP_URL =
  'https://www.openstreetmap.org/search?query=Exeter%20College%20Chapel%2C%20Turl%20Street%2C%20Oxford%20OX1%203DP';

// Field "Last updated" (lastModifiedTime) is added separately by the seed script, because the
// Airtable API may not allow creating that field type; see seed-airtable.js.
export const schema = {
  Pages: {
    description: 'One row per section of the website. Order controls the position on the page.',
    fields: [
      { name: 'Slug', type: 'singleLineText', description: 'Technical name used in the page address (e.g. #about). Lower-case letters, numbers and dashes only. Please do not change for existing rows.' },
      { name: 'Section title', type: 'singleLineText' },
      { name: 'Menu label', type: 'singleLineText', description: 'Short word shown in the top menu.' },
      { name: 'Icon', type: 'singleLineText', description: 'One of ✦ ♪ ♩ ♫ ♬' },
      { name: 'Body', type: 'multilineText', description: 'Markdown: **bold**, *italics*, [link text](https://example.com). Blank line = new paragraph.' },
      { name: 'Order', type: 'number', options: INTEGER },
      { name: 'Show in menu', type: 'checkbox', options: CHECKBOX },
      { name: 'Published', type: 'checkbox', options: CHECKBOX },
    ],
  },
  FAQ: {
    description: 'Frequently asked questions. Only rows ticked Published appear on the website.',
    fields: [
      { name: 'Question', type: 'singleLineText' },
      { name: 'Answer', type: 'multilineText', description: 'Markdown: **bold**, *italics*, [link text](https://example.com).' },
      { name: 'Order', type: 'number', options: INTEGER },
      { name: 'Published', type: 'checkbox', options: CHECKBOX },
      { name: 'Needs checking', type: 'checkbox', options: CHECKBOX, description: 'Draft written for the committee to check. Untick once checked.' },
      { name: 'Committee notes', type: 'multilineText', description: 'Private notes. Never shown on the website.' },
    ],
  },
  Committee: {
    description: 'Committee members. Only rows ticked Published appear on the website.',
    fields: [
      { name: 'Name', type: 'singleLineText' },
      { name: 'Role', type: 'singleLineText' },
      { name: 'Email', type: 'email', description: 'Optional. Shown publicly on the website.' },
      { name: 'Photo', type: 'multipleAttachments', description: 'Optional. A square photo works best. Only the first photo is used.' },
      { name: 'Order', type: 'number', options: INTEGER },
      { name: 'Published', type: 'checkbox', options: CHECKBOX },
    ],
  },
  'Sections wanted': {
    description: 'Shown in the "Players Wanted" section. Only rows ticked Published appear.',
    fields: [
      { name: 'Instrument', type: 'singleLineText' },
      {
        name: 'Status',
        type: 'singleSelect',
        options: {
          choices: [
            { name: 'Welcome', color: 'blueLight2' },
            { name: 'Especially needed', color: 'yellowLight2' },
            { name: 'Full', color: 'grayLight2' },
          ],
        },
      },
      { name: 'Note', type: 'singleLineText', description: 'Optional short note, e.g. "Especially second violins".' },
      { name: 'Order', type: 'number', options: INTEGER },
      { name: 'Published', type: 'checkbox', options: CHECKBOX },
    ],
  },
  Repertoire: {
    description: 'Music we have played. Newest first on the website.',
    fields: [
      { name: 'Composer', type: 'singleLineText' },
      { name: 'Work', type: 'singleLineText' },
      {
        name: 'Term',
        type: 'singleSelect',
        options: { choices: [{ name: 'Michaelmas' }, { name: 'Hilary' }, { name: 'Trinity' }] },
      },
      { name: 'Year', type: 'number', options: INTEGER },
    ],
  },
  Links: {
    description: 'Buttons shown at the bottom of a section.',
    fields: [
      { name: 'Label', type: 'singleLineText' },
      { name: 'URL', type: 'url', description: 'https://… or mailto:someone@example.com' },
      { name: 'Section', type: 'singleLineText', description: 'Slug of the section the button belongs to (see the Pages table), e.g. connect' },
      {
        name: 'Style',
        type: 'singleSelect',
        options: { choices: [{ name: 'Gold', color: 'yellowBright' }, { name: 'Standard', color: 'blueBright' }] },
      },
      { name: 'Open in new tab', type: 'checkbox', options: CHECKBOX },
      { name: 'Order', type: 'number', options: INTEGER },
      { name: 'Published', type: 'checkbox', options: CHECKBOX },
    ],
  },
  Settings: {
    description: 'Site-wide text (header, footer, search-engine description). Please do not change the Key column.',
    fields: [
      { name: 'Key', type: 'singleLineText' },
      { name: 'Value', type: 'multilineText' },
      { name: 'Notes', type: 'multilineText' },
    ],
  },
};

export const records = {
  Pages: [
    {
      Slug: 'connect', 'Section title': 'Stay Connected', 'Menu label': 'Connect', Icon: '✦', Order: 10,
      'Show in menu': true, Published: true,
      Body: 'Follow us on social media for the latest updates, photos, and event announcements — or join our mailing list to stay in the loop.',
    },
    {
      Slug: 'about', 'Section title': 'About Us', 'Menu label': 'About', Icon: '♪', Order: 20,
      'Show in menu': true, Published: true,
      Body: 'The Turl Street Orchestra (TSO) is a vibrant, non-auditioning student orchestra that rehearses weekly at Exeter College Chapel in Oxford. We welcome musicians of all abilities to join us every Friday evening during term time. Our mission is to bring together students from diverse musical backgrounds to enjoy playing classical music in a friendly, relaxed setting.',
    },
    {
      // Empty body = hidden until the committee writes it.
      Slug: 'history', 'Section title': 'Our History', 'Menu label': 'History', Icon: '♫', Order: 30,
      'Show in menu': true, Published: true, Body: '',
    },
    {
      Slug: 'rehearsals', 'Section title': 'Rehearsals', 'Menu label': 'Rehearsals', Icon: '♩', Order: 40,
      'Show in menu': true, Published: true,
      Body: "Rehearsals take place at Exeter College Chapel on Fridays from 7:30 PM to 10:00 PM during term time (Weeks 1 to 7). We focus on playing beautiful classical pieces, such as Gluck's Iphigenia in Aulis or Mozart's Symphony No. 38, while ensuring a fun and collaborative environment. Snacks, including biscuits, are always available during breaks!",
    },
    {
      Slug: 'concerts', 'Section title': 'Concerts', 'Menu label': 'Concerts', Icon: '♫', Order: 50,
      'Show in menu': true, Published: true,
      Body: 'TSO performs three concerts per year, one at the end of each academic term. The concerts are held at Exeter College Chapel and are completely free to attend. Our concerts are approximately one hour in length and provide an opportunity for the entire community to come and enjoy our music. Keep an eye on our website and social media for concert dates!',
    },
    {
      Slug: 'join', 'Section title': 'Join Us', 'Menu label': 'Join', Icon: '♬', Order: 60,
      'Show in menu': true, Published: true,
      Body: "We are always looking for new members to join our orchestra! No auditions are required — just bring your enthusiasm and your instrument. Whether you're a seasoned performer or haven't picked up your instrument in years, we'd love to have you play with us. Membership is free.",
    },
    {
      Slug: 'players-wanted', 'Section title': 'Players Wanted', 'Menu label': 'Players', Icon: '♬', Order: 70,
      'Show in menu': true, Published: true,
      Body: "Players of all levels are welcome in every section. Here's where things stand at the moment:",
    },
    {
      Slug: 'support', 'Section title': 'Support Us', 'Menu label': 'Support', Icon: '✦', Order: 80,
      'Show in menu': true, Published: true,
      Body: "Our orchestra relies on the support of our audience and community. We accept donations during our concerts, which help fund essentials such as venue bookings, music, and our Freshers' Fair stall. Come to our concerts and donate to keep our music playing!",
    },
    {
      Slug: 'accessibility', 'Section title': 'Venue & Accessibility', 'Menu label': 'Venue', Icon: '✦', Order: 90,
      'Show in menu': false, Published: true,
      Body: `Rehearsals and concerts take place at **Exeter College Chapel, Turl Street, Oxford OX1 3DP**.\n\nThe venue is wheelchair accessible. If you have any access needs or questions, email us at [${EMAIL}](mailto:${EMAIL}) and we'll be happy to help.`,
    },
    {
      // Hidden automatically until at least one FAQ row is Published.
      Slug: 'faq', 'Section title': 'Frequently Asked Questions', 'Menu label': 'FAQ', Icon: '♪', Order: 100,
      'Show in menu': true, Published: true, Body: '',
    },
    {
      // Hidden automatically until at least one committee member is Published.
      Slug: 'committee', 'Section title': 'Our Committee', 'Menu label': 'Committee', Icon: '♩', Order: 110,
      'Show in menu': true, Published: true, Body: '',
    },
    {
      Slug: 'repertoire', 'Section title': 'Past Repertoire', 'Menu label': 'Repertoire', Icon: '♫', Order: 120,
      'Show in menu': true, Published: true,
      Body: "Some of the music we've played:",
    },
  ],

  FAQ: [
    {
      Question: 'How much does it cost to join?', Order: 10, Published: false, 'Needs checking': true,
      Answer: 'Nothing. Membership is free, and our concerts are free to attend too.',
      'Committee notes': 'Draft. Check: are there any costs at all (e.g. a concert dress code, or optional contributions for music hire)?',
    },
    {
      Question: 'Who can join?', Order: 20, Published: false, 'Needs checking': true,
      Answer: "TSO is a non-auditioning student orchestra, and musicians of all abilities are welcome. There are no auditions. Just come along to a rehearsal with your instrument.",
      'Committee notes': 'Draft. Check: is TSO open to non-students (staff, alumni, townspeople)? If so, update this answer.',
    },
    {
      Question: 'What should I bring?', Order: 30, Published: false, 'Needs checking': true,
      Answer: 'Your instrument and a pencil for marking your part.',
      'Committee notes': 'Draft. Check: should players bring a music stand? Is sheet music provided at rehearsal or sent in advance?',
    },
    {
      Question: 'When and where are rehearsals?', Order: 40, Published: false, 'Needs checking': true,
      Answer: 'Fridays from 7:30 PM to 10:00 PM during term time (Weeks 1 to 7), at Exeter College Chapel, Turl Street, Oxford OX1 3DP.',
      'Committee notes': 'Draft. Copied from the Rehearsals section.',
    },
    {
      Question: 'Is the venue accessible?', Order: 50, Published: false, 'Needs checking': true,
      Answer: `Yes. Exeter College Chapel is wheelchair accessible. If you have any access needs, email us at [${EMAIL}](mailto:${EMAIL}) and we'll be happy to help.`,
      'Committee notes': 'Draft. Check: step-free route to the chapel, accessible toilets nearby, and whether to name a contact person.',
    },
  ],

  // No members are seeded: add real names in Airtable. The section appears once one is Published.
  Committee: [],

  'Sections wanted': [
    'Violin', 'Viola', 'Cello', 'Double bass', 'Flute', 'Oboe', 'Clarinet', 'Bassoon',
    'Horn', 'Trumpet', 'Trombone', 'Tuba', 'Timpani & percussion',
  ].map((Instrument, i) => ({ Instrument, Status: 'Welcome', Order: (i + 1) * 10, Published: true })),

  // Term and Year unknown at seeding time: fill in in Airtable.
  Repertoire: [
    { Composer: 'Christoph Willibald Gluck', Work: 'Iphigenia in Aulis' },
    { Composer: 'Wolfgang Amadeus Mozart', Work: 'Symphony No. 38' },
    { Composer: 'Gioachino Rossini', Work: 'The Barber of Seville Overture' },
    { Composer: 'Ludwig van Beethoven', Work: 'Symphony No. 6 “Pastoral”' },
  ],

  Links: [
    { Label: '✉ Mailing List', URL: 'https://forms.gle/QKw5AsoD8uAVzm1Q8', Section: 'connect', Style: 'Gold', 'Open in new tab': true, Order: 10, Published: true },
    { Label: '⊞ Facebook Group', URL: 'https://www.facebook.com/share/g/Zo1qASrAPHELR2hx/?mibextid=K35XfP', Section: 'connect', Style: 'Standard', 'Open in new tab': true, Order: 20, Published: true },
    { Label: '◈ Instagram', URL: 'https://www.instagram.com/turlstreetorchestra/', Section: 'connect', Style: 'Standard', 'Open in new tab': true, Order: 30, Published: true },
    { Label: 'Join the Orchestra', URL: `mailto:${EMAIL}`, Section: 'join', Style: 'Gold', 'Open in new tab': false, Order: 10, Published: true },
    { Label: '⌖ View on map', URL: MAP_URL, Section: 'accessibility', Style: 'Standard', 'Open in new tab': true, Order: 10, Published: true },
  ],

  Settings: [
    { Key: 'site_name', Value: 'Turl Street Orchestra', Notes: 'Browser tab title and name used by search engines and link previews.' },
    { Key: 'header_title', Value: 'Turl Street', Notes: 'Big heading, white part.' },
    { Key: 'header_title_accent', Value: 'Orchestra', Notes: 'Big heading, gold part.' },
    { Key: 'tagline', Value: "Oxford's Premier Non-Auditioning Student Orchestra", Notes: 'Small capitals line under the heading.' },
    { Key: 'logo_alt', Value: 'Turl Street Orchestra Logo', Notes: 'Description of the logo for screen readers.' },
    { Key: 'footer_text', Value: '© 2026 Turl Street Orchestra. All rights reserved.', Notes: 'Remember to update the year.' },
    { Key: 'description', Value: "Turl Street Orchestra is Oxford's non-auditioning student orchestra. We rehearse on Friday evenings in term time at Exeter College Chapel and give three free concerts a year. Membership is free.", Notes: 'Shown by Google and in link previews (WhatsApp, Facebook etc.). About 1–2 sentences.' },
    { Key: 'contact_email', Value: EMAIL, Notes: 'Used by search engines.' },
    { Key: 'site_url', Value: 'https://turlstreetorchestra.vercel.app', Notes: 'Full address of the live website. Change if you get your own domain.' },
    { Key: 'venue_name', Value: 'Exeter College Chapel', Notes: 'Used by search engines. The address shown on the page is in Pages → accessibility.' },
    { Key: 'venue_street', Value: 'Turl Street', Notes: 'Used by search engines.' },
    { Key: 'venue_city', Value: 'Oxford', Notes: 'Used by search engines.' },
    { Key: 'venue_postcode', Value: 'OX1 3DP', Notes: 'Used by search engines.' },
    { Key: 'chat_enabled', Value: 'yes', Notes: 'Shows the "Ask us" question chat in the bottom corner. Write "no" to hide it. It answers only from the text on this website and sends everything else to contact_email.' },
    { Key: 'chat_intro', Value: "Hi! Ask me anything about Turl Street Orchestra. If I don't know, I'll point you to our email.", Notes: 'First message shown when someone opens the question chat.' },
  ],
};
