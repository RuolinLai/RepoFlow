# RepoFlow

**GitHub, browsed like a picture feed.** RepoFlow turns open-source projects into
cards with a cover image and a one-line summary in plain language, ranks them for each reader,
and opens each one as a clean, readable page instead of a raw README. It is in English and Chinese.

**Live site:** https://repoflow-f16b4.web.app

<!-- 📷 IMAGE: hero shot: the home feed on a desktop browser, full width -->
![RepoFlow home feed](docs/screenshots/home.png)

---

## Features

- **Picture feed.** Every repo gets a cover: the first good picture in its README,
  or a generated template cover when it has none. Cards sit in a masonry grid.
- **Channels.** AI, Tools, CLI, Mobile, Desktop, Security, Games and Learn. A repo
  is put in a channel by rules on its topics, language, name and summary.
- **"For you" ranking.** The feed learns from what you like, save and open, and
  from what you keep scrolling past.
- **Readable project pages.** The README is cleaned up for people who are not developers:
  badges and noise removed, the features shown as a list, installation shown as steps,
  developer docs folded away at the end, plus how hard the project is to start using
  (download / read / command / code), a chart of how its stars grew, and a list of
  similar projects.
- **Search any public repo.** Results already in the pool come first; opening one
  that isn't asks the daily job to add it.
- **Bilingual.** The interface switches between 中 / EN; summaries are translated
  ahead of time, and whole READMEs can be translated in the browser.
- **Profile and statistics.** Saves, likes and history synced to your Google account,
  plus a page showing which channels, topics and languages you look at.

<!-- 📷 IMAGE: a project detail page (cover, summary, feature list, install steps) -->
![Project page](docs/screenshots/detail.png)

<!-- 📷 IMAGE: profile page with the blurred-avatar header and tabs -->
![Profile](docs/screenshots/profile.png)

<!-- 📷 IMAGE: statistics page (channels, topics, scrolled past, channels you want more of) -->
<p>
  <img src="docs/screenshots/stats1.png" alt="Statistics: channels and topics" width="49%">
  <img src="docs/screenshots/stats2.png" alt="Statistics: scrolled past and channels" width="49%">
</p>

<!-- 📷 IMAGE: on a phone: the home feed and a project page -->
<p>
  <img src="docs/screenshots/mobile-home.jpg" alt="Mobile home feed" width="32%">
  <img src="docs/screenshots/mobile-detail1.jpg" alt="Mobile project page" width="32%">
  <img src="docs/screenshots/mobile-detail2.jpg" alt="Mobile project page, screenshots and overview" width="32%">
</p>

---

## How it works

```
                 once a day (GitHub Actions)                         in the browser
┌────────────┐   ┌───────────────────────────┐   ┌───────────┐   ┌──────────────────────┐
│ GitHub API │ → │ jobs/daily.mjs            │ → │ Firestore │ → │ Vite single-page app │
│ trending,  │   │ filter → extract → trans- │   │ repos/    │   │ ranks the feed index │
│ rising,    │   │ late → expire → stars →   │   │ feed/     │   │ for this reader,     │
│ classic,   │   │ score → feed index        │   │ users/    │   │ loads cards a page   │
│ requests   │   └───────────────────────────┘   └───────────┘   │ at a time            │
└────────────┘                                                    └──────────────────────┘
```

<!-- 📷 IMAGE (optional): replace the ASCII diagram above with a drawn one -->

### 1. The daily job (`jobs/`)

`.github/workflows/daily.yml` runs `jobs/daily.mjs` every day at 09:23 UTC.

1. **Collect.** Inclusion requests from readers first, then up to 250 *trending*
   (most-starred new repos) and 250 *rising* projects. `--backfill N` adds well-known
   *classic* projects per channel (`jobs/sources.js`).
2. **Filter** (`jobs/filters.js`). Owner accounts younger than 30 days, names that are
   almost always malware bait or star farming, copies of well-known tools under new
   accounts, profile/config repos, and more than one repo per owner per day are turned
   down. Each rejection is remembered so the repo is not checked again.
3. **Extract** (`src/extract/`, rules only, no AI). From the README: the summary (the first
   real paragraph, skipping badges, logos, tables of contents and install commands),
   the cover image (checked for size and shape), the language, and the difficulty.
4. **Translate.** Summaries into English and Chinese with MyMemory (`src/translate/mymemory.js`).
5. **Expire** (`jobs/expire.js`). Trending and rising repos that nobody liked or saved
   leave the pool after 30 days, so the feed index stays small.
6. **Stars** (`jobs/stars.js`). Every repo's star count and last push are read again
   (one GraphQL call per 100 repos) and today's count is added to its star history,
   which the project page draws as a line once there are two days of it. The past can
   be filled in from GitHub's stargazer list (which says when each star was given) for up
   to 300 repos a run, but GitHub only lets a classic token read that list; with a
   fine-grained token this part is skipped and the history starts on the first run.
7. **Score and index.** Every repo gets an expected score (`src/rank/score.js`):

   ```
   score = Σ reactions  weight(kind) × ½^(days since the reaction / 30)
         + 2 × ½^(days in the pool / 7)        new repos get a little exposure first
         + 0.3 × log10(stars + 1)              stars count a little, never decide alone
   ```

   One small entry per repo (score, source, topics, channels, language) is written to
   `feed/{n}`. Each visitor downloads this feed index once.

### 2. Ranking the feed (`src/rank/mix.js`)

Ranking happens in the visitor's browser, from the feed index:

| Share | List | How |
|---|---|---|
| 60% | **Interest** | Cosine similarity between each repo and the reader's interest profile, built from likes, saves, opened pages and picked channels. Rare topics count more (IDF); signals lose half their weight over time; one topic can't fill a page. |
| 20% | **Hot** | Highest expected score. |
| 20% | **Explore** | Random picks; rising projects are twice as likely. |

Topics and channels a reader keeps **seeing without opening** are ranked lower (compared
with their own open rate, after 30 seen cards, down to 40%). Repos already seen go after
all unseen ones, so the feed never runs dry.

### 3. The reader (`src/reader/`)

The README is rendered with `marked`, cleaned with `DOMPurify`, and then rewritten by rules:
developer-only blocks are removed, and familiar sections (*Features*, *Installation*,
*Contributing*, also their Chinese names) are moved to standard places
(`src/reader/sections.js`). Only the heading text is used, so a rule can put a section
in the wrong place but never invents content. A README is translated, in this order of preference, from a
translation the daily job already saved, with Chrome's built-in Translator API (on the
reader's own computer, no limit), or with MyMemory; the original is always one click away.
Code, commands and links are never translated (`src/translate/segments.js`).

### 4. Data and security (`firestore.rules`)

- `repos/`, `feed/`: anyone can read them; only the daily job (Admin SDK) writes them.
- `users/{uid}/likes|saves|history/{repoId}`: only the signed-in owner can read or write them,
  each holding nothing but the server's time, and only for repos that exist.
- `requests/{id}`: anyone can create one (an id shaped like `owner__name`, holding only the server time).
  Nobody can read them from the site; the daily job checks each against GitHub and the filters,
  at most 200 per run.
- Everything else is closed.

---

## Project structure

```
src/
  extract/     README → summary, cover, language, difficulty   (shared by the job and the site)
  rank/        score.js (expected score), mix.js (the "For you" feed, similar projects)
  reader/      README → clean project page
  translate/   MyMemory (daily job), Chrome Translator (browser), text segmentation
  web/         the single-page app: feed, search, detail, profile, statistics, i18n
jobs/          the daily job: sources, filters, expiry, Firestore store
test/          unit tests (node:test), mirroring src/ and jobs/
scripts/       one-off tools used while building (extraction trials, data fixes)
.github/       daily.yml (the daily job), deploy.yml (build and deploy on push to main)
```

---

## Running it locally

Requires **Node 24**.

```bash
npm install
npm run dev          # the website, at http://127.0.0.1:5173 (reads the live Firestore)
npm test             # unit tests
npm run build        # production build into dist/
```

The daily job needs credentials:

1. Copy `.env.example` to `.env` and fill in `GITHUB_TOKEN` (a read-only token for public repos)
   and, optionally, `MYMEMORY_EMAIL` (raises the translation limit).
2. Put a Firebase service account key at `service-account.json` (never committed).

```bash
npm run daily -- --dry            # writes to scripts/out/pool.json instead of Firestore
npm run daily                     # writes to Firestore
npm run daily -- --backfill 300   # add up to 300 classic projects
```

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which runs the tests, builds the site and
publishes it to Firebase Hosting. Both workflows need the repository secrets listed at the top
of each workflow file.

---

## Built with

Vite · vanilla JavaScript (no framework) · Firebase (Firestore, Auth, Hosting) ·
GitHub Actions · marked · DOMPurify · MyMemory · Chrome Translator API · node:test + jsdom

<!-- ✏️ Optional: course / author line, e.g. "ICS4U final project, <name>, 2026" -->
