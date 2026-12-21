# Turl Street Orchestra (TSO) Website

The website of the **Turl Street Orchestra**, Oxford's non-auditioning student orchestra:
<https://turlstreetorchestra.vercel.app>

All the words on the website are kept in an **Airtable** base, so the committee can change them
without touching any code. When the site is rebuilt, the text is copied from Airtable into the
page. Visitors never contact Airtable: they only see the finished page.

---

## How to edit the website

*For committee members. No coding needed.*

### The basics

1. Open the TSO website base in Airtable.
2. Change the text you want, in the right table (see below). Airtable saves as you type.
3. Wait. The website updates **within about an hour**.
   In a hurry? Ask whoever looks after the website to press "Run workflow" on the
   "Rebuild website from Airtable" page in GitHub (Actions tab). The site then updates in
   about a minute.

If something is wrong with your change (for example a broken link), the website simply **keeps
showing the previous version**. Nothing breaks for visitors. If your change hasn't appeared after
an hour or two, ask whoever looks after the website to check the latest Vercel build.

### Which table holds what

| Table | What it controls |
|---|---|
| **Pages** | Each section of the page: About, Rehearsals, Concerts, Join and so on. Edit **Body** to change a section's text, and **Section title** to change its heading. |
| **Links** | The buttons, such as "Mailing List" and "Join the Orchestra". |
| **FAQ** | The questions and answers. |
| **Committee** | Names, roles, optional email and optional photo. |
| **Sections wanted** | The "Players Wanted" list: which instruments are *Welcome*, *Especially needed* or *Full*. |
| **Repertoire** | The "Past Repertoire" list: composer, work, term and year. |
| **Settings** | The text in the header and footer, and the short description that Google and WhatsApp link previews show. |

### Common jobs

- **Change a paragraph:** in **Pages**, edit the **Body** of that row.
- **Hide something without deleting it:** untick **Published**. Tick it again to bring it back.
  Hiding works in Pages, FAQ, Committee, Sections wanted and Links.
- **Change the order:** change the **Order** numbers. Smaller numbers come first. Gaps (10, 20,
  30…) leave room to slot things in between.
- **Show or hide a section in the top menu:** tick or untick **Show in menu** in Pages.
  The menu name is **Menu label**.
- **Add a committee member:** add a row in **Committee**, fill in Name and Role, then tick
  **Published**. Photo and Email are optional. A square photo looks best. Members without a
  photo get a circle with their initials instead.
- **Say which instruments you need:** in **Sections wanted**, set **Status** to *Welcome*,
  *Especially needed* or *Full*. You can add a short **Note**.
- **Add a piece to the repertoire:** add a row in **Repertoire**. Pieces with a Year and Term
  are listed newest first.
- **Update the copyright year:** in **Settings**, change the Value of `footer_text`.
- **Add a button:** add a row in **Links**. In **Section**, put the Slug of the section it belongs
  to (for example `join`). Choose **Gold** or **Standard** for the Style, then tick **Published**.

### Sections that appear by themselves

**History**, **FAQ** and **Committee** stay hidden until they have something in them.

- **History** appears once its Body is filled in (Pages, row `history`).
- **FAQ** appears once at least one question is ticked **Published**.
- **Committee** appears once at least one member is ticked **Published**.

> **To check:** five draft FAQ answers are waiting in the **FAQ** table, ticked
> **Needs checking**. The **Committee notes** column on each says what to check. Once an
> answer is right, untick *Needs checking* and tick *Published*.

### Formatting text (Markdown)

In **Body** (Pages) and **Answer** (FAQ) you can use a little formatting:

| Type this | To get |
|---|---|
| `**Exeter College Chapel**` | **Exeter College Chapel** |
| `*free*` | *free* |
| `[our Instagram](https://www.instagram.com/turlstreetorchestra/)` | a link |
| `[email us](mailto:oxfordturlstreetorchestra@gmail.com)` | an email link |
| A blank line | a new paragraph |
| Lines starting with `- ` | a bulleted list |

Other HTML, images and headings are ignored on purpose, to keep the site safe and the design
consistent.

### The "Ask us" question chat

The gold **Ask us** button in the bottom corner opens a small chat. Visitors type a question
and an AI (Claude) answers it **using only the text on this website**. If the answer isn't on
the website, it tells them to email the contact address instead. It doesn't see Airtable, your
inbox or anything else.

- **To teach it something new**, put the information on the website (e.g. add a published FAQ).
  It learns from the website the next time the site updates.
- **To turn it off**, set `chat_enabled` to `no` in Settings. Set it back to `yes` to turn it on again.
- **To change its first message**, edit `chat_intro` in Settings.
- Answers can occasionally be wrong. The chat says so under the box.

### Please don't change

- The **Slug** column in Pages. The website uses it to find each section.
- The **Key** column in Settings.
- The **names** of the tables or of their columns. The website looks them up by name, and
  renaming one stops updates until it is put back.

---

## For developers

### How it works

```
Airtable ──(build time only)──▶ scripts/build.mjs ──▶ dist/index.html ──▶ Vercel
                                      ▲
                       src/index.template.html (original HTML and CSS)
```

- `src/index.template.html` is the original `index.html` with its text replaced by placeholders.
  The styles are unchanged; the only additions are new rules for the new sections (FAQ,
  committee, players wanted, repertoire, links inside text).
- `scripts/build.mjs` fetches the seven tables, checks them and fills in the template. It also
  downloads committee photos into `dist/media/`, because Airtable's attachment links expire.
- If anything goes wrong, the build stops with an error and Vercel keeps the last good
  deployment. Failures include: Airtable can't be reached, the token or base is wrong, a table
  is missing, a required setting is missing, or a button has an unsafe URL. The build is written
  to a temporary folder and only moved into place once it succeeds.
- Markdown is rendered with `markdown-it` in a restricted mode. Raw HTML is never output, there
  are no images or headings, and only `http(s)`, `mailto` and `tel` links are allowed.
- The build adds Open Graph tags and schema.org `MusicGroup` structured data, generated from the
  Settings table.
- `public/` holds the static files (logo and poster), copied into `dist/` as they are.
  `logo.jpg` is a copy of the logo, used for link previews.

### Local setup

```bash
npm ci
cp .env.example .env              # fill in AIRTABLE_TOKEN and AIRTABLE_BASE_ID
node --env-file=.env scripts/build.mjs
npx serve dist                    # or open dist/index.html
```

Without Airtable access, `npm run build:fixture` builds from the seed data in
`scripts/seed-data.js`.

### First-time Airtable setup

1. In Airtable, create an empty base, for example "TSO website". Copy its ID: the `app…` part
   of its web address.
2. Create a personal access token at <https://airtable.com/create/tokens> with **access to that
   base only** and these scopes:
   - `schema.bases:read`
   - `schema.bases:write`
   - `data.records:read`
   - `data.records:write`
3. Run the seed script once:
   `AIRTABLE_TOKEN=pat… AIRTABLE_BASE_ID=app… npm run seed`
   It creates the seven tables and fills them with the site's current text.
   - It is safe to re-run: tables that already exist are left alone.
   - If it says it could not create **Last updated** automatically, add it by hand: in Pages,
     add a field of type *Last modified time* named `Last updated`.
   - Delete the empty "Table 1" that Airtable creates.
4. Create a **second, read-only** token for the website build: scope `data.records:read`, that
   base only. Use this one on Vercel and GitHub.

### Environment variables and secrets

| Name | Where | Value |
|---|---|---|
| `AIRTABLE_TOKEN` | Vercel → Project → Settings → Environment Variables (Production and Preview) | read-only token |
| `AIRTABLE_BASE_ID` | same | `app…` |
| `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID` | GitHub → Settings → Secrets and variables → Actions (optional) | same values. If set, CI checks the real content; if not, CI uses the seed data. |
| `VERCEL_DEPLOY_HOOK_URL` | GitHub → Settings → Secrets and variables → Actions | the deploy hook URL (below) |
| `ANTHROPIC_API_KEY` | Vercel → Project → Settings → Environment Variables (mark it Sensitive) | Claude API key for the question chat (below) |
| `CHAT_MODEL` | same (optional) | which Claude model answers; default `claude-opus-5-5`, `claude-haiku-5-5` is far cheaper |

Never commit `.env`; it is in `.gitignore`.

### Publishing: deploy hook

A deploy hook is a secret web address that tells Vercel to rebuild the site, and so to fetch
fresh text from Airtable.

1. Vercel → project **turlstreetorchestra** → **Settings** → **Git** → **Deploy Hooks**.
2. Name it `airtable` and choose the branch `main`. Click **Create Hook** and copy the URL.
3. GitHub → this repository → **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret**. Name it `VERCEL_DEPLOY_HOOK_URL` and paste the URL as the value.
4. Test it: **Actions** → **Rebuild website from Airtable** → **Run workflow**. A new deployment
   should appear in Vercel.

Treat the hook URL like a password: anyone who has it can trigger rebuilds. If it leaks,
delete it in Vercel and create a new one.

`.github/workflows/rebuild-hourly.yml` calls the hook every hour (at :17).

- GitHub pauses scheduled workflows in repositories with no activity for 60 days. If updates
  stop, re-enable it under Actions.
- Hobby plans allow 100 deployments a day, so hourly rebuilds stay within the limit.

#### Optional: instant updates with an Airtable automation (Team plan or above)

The Airtable Free plan can't run scripts in automations. On a paid plan, updates can be
instant:

1. Airtable → **Automations** → **Create automation**.
2. Trigger: **When a record is updated**. Pick a table (for example Pages). Make one automation
   per table you want to be instant.
3. Action: **Run a script**. Add an input variable named `hook` and paste the deploy hook URL as
   its value. Then use this script:
   ```js
   const { hook } = input.config();
   await fetch(hook, { method: 'POST' });
   ```
4. Turn the automation on. Every saved edit then starts a rebuild. Vercel builds them one after
   another, so a burst of edits is harmless.

### Question chat (api/chat.js)

- The build writes `dist/chat-knowledge.json`: the visible page text, links written out. Hidden
  sections and unpublished rows are not included.
- `api/chat.js` is a Vercel Function. On `POST /api/chat` it reads that file from the same
  deployment, asks Claude to answer **only** from it, and otherwise to reply with the contact
  email. It never calls Airtable. Replies are shown as plain text on the page.
- Cost controls: one short question (≤ 500 characters) plus at most 6 earlier messages, low
  effort, 8 questions per visitor per 10 minutes (per running instance), and requests from other
  websites are refused. Also set a monthly **spend limit** for the API key's workspace in the
  Claude Console, so a burst of traffic can't run up a bill.
- If the key is missing or Claude fails, the chat replies with the email address instead.
- Get a key at platform.claude.com → Settings → API keys and add it to Vercel as
  `ANTHROPIC_API_KEY` (Production, and Preview if wanted). Don't paste it anywhere else.

### Checks

| Command | What it does |
|---|---|
| `npm test` | Build and seed tests, run against a local stand-in for Airtable (`tests/mock-airtable.mjs`). Covers: seeding, paging, the Airtable build matching the seed build, failing safely when Airtable is unreachable or credentials are wrong, and Markdown safety. |
| `npm run check:a11y` | axe-core WCAG 2.1 AA check of `dist/` on desktop and mobile. The faint footer text fails colour contrast by design; that one result is reported as a note, not a failure. |
| `npm run compare` | Visual regression check. It compares the old `index.html` (from git) with the new template filled with the old wording, pixel for pixel, on desktop and mobile. It then compares each existing section with `dist/`, and saves before/after screenshots to `screenshots/`. |

`.github/workflows/checks.yml` runs the tests, the build, a link check (lychee, settings in
`lychee.toml`) and the accessibility check on every push. Facebook and Instagram links are
skipped by the link checker, because those sites block automated checkers.

## Contact

oxfordturlstreetorchestra@gmail.com
