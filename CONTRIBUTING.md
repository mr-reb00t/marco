# Contributing to Marco

Thanks for your interest! Bug reports, ideas, translations and pull requests are all welcome. Everybody who takes part follows
the [code of conduct](CODE_OF_CONDUCT.md).

## Getting started

```bash
git clone https://github.com/mr-reb00t/marco.git
cd marco
npm ci
npm run dev      # API on :3000 (node --watch) + Vite on :5173 → http://localhost:5173/ and /admin/
npm run demo     # or: a production build with a fictional family and sample photos
```

Requirements: Node.js 20 or newer (22 LTS recommended). No database: data lives in JSON files. The only native module,
`sharp`, is optional.

## Before you open a pull request

```bash
npm test                 # server tests (node --test); MARCO_SKIP_BROWSER=1 npm test skips the headless Chrome ones
npx tsc --noEmit -p .    # type check (display + admin)
npm run contract         # if you changed web/admin/api.ts or web/shared/types.ts (CI checks it is up to date)
npm run build            # production build
shellcheck install.sh deploy/*.sh deploy/marco scripts/*.sh   # if you changed a shell script
```

Publishing a fork? Point the repository URLs (READMEs, `web/shared/project.ts`, `.github/`) at your fork;
`npm run check:release` fails while a repository URL placeholder is left (CI runs it for `v*` tags), and while the
version has no [What's new](#whats-new-in-every-release).

- Keep the server plain ESM JavaScript (no build step) and avoid new runtime dependencies: it has to run well on a
  Raspberry Pi. Every JSON data file is written atomically (`writeFileAtomic`).
- New server logic should come with a `node --test` test in `server/test/`.
- Logic that needs no files, network or SSE goes in `server/core/`, which Marco Cloud also runs: no Node built-ins
  (`node:*`, `Buffer`, `process`) and no imports from outside the folder. `server/test/core-lint.test.js` checks it.
- The display must never visibly reload for routine updates; animate with CSS transforms/opacity only and keep the
  WebGL layers capped (see `docs/ARCHITECTURE.md`).
- UI text: the admin uses the Spanish string as the translation key (`t('…')`) with English/Portuguese entries in
  `web/admin/i18n-dict*.ts` and the other languages in `web/admin/i18n-dict-nl.ts`, `-da.ts`, `-pl.ts`,
  `-de.ts`, `-ca.ts`, `-fr.ts` and `-it.ts` (the Familia rows in `i18n-dict-family.ts`, in French and Italian the texts
  of the phone pages in `i18n-dict-phone.ts`); the display uses `web/shared/i18n.ts`; server-generated text uses
  `server/core/lib/i18n.js`. Please add all ten languages when you add a string (ask for help in the PR if you only
  speak some of them; a missing value shows the English one, in Catalan the
  Spanish one, and `server/test/i18n-complete.test.js` lists what is missing). See
  [Adding a language](#adding-a-language).
- Writing style (docs, UI strings in every language, commit messages, script output): plain and direct. No em
  dashes (use a comma, colon, parentheses or a new sentence) and no marketing words. Say what a feature does.
- Installer changes: try `bash install.sh --dry-run` first, then `node scripts/test-installer.mjs` (needs Docker; real
  installs and updates in containers), and keep `install.sh` working when it is piped into
  `bash` (prompts read from `/dev/tty`).
- Workflows name actions by commit and the `Dockerfile` names its base image by digest. Dependabot opens the pull requests
  with newer ones; do not go back to a tag.
- Never put real calendar URLs, tokens, names or other personal data in tests, fixtures or screenshots.
  `npm run demo` and `/?demo=1` provide a fictional dataset.
- Pictures of the docs: `node scripts/screenshots.mjs` takes them all again from the demo (`--only <name>` for some), and
  `node scripts/screenshots.mjs --check` says which links, headings or pictures are missing. Look at each one you change.

## Adding a language

Marco speaks Spanish, English, Portuguese, Dutch, Danish, Polish, German, Catalan, French and Italian.
Corrections from native speakers are very welcome, even a single string: open an issue or a pull request with the text you would change and why. Want a
new language? Open an issue first so we can coordinate; we can do a first translation together and you review it.

Where the strings live:

| What | File |
|---|---|
| Admin (keyed by the Spanish string) | English and Portuguese rows in `web/admin/i18n-dict*.ts`; one file per further language, `web/admin/i18n-dict-nl.ts`, `-da.ts`, `-pl.ts`, `-de.ts`, `-ca.ts`, `-fr.ts`, `-it.ts`. French and Italian are one flat map each, for every table |
| Phone pages in French and Italian | `web/admin/i18n-dict-phone.ts` (the family page and each person's page; the admin reads it too) |
| Familia rows (admin and the family page on the phone) | `web/admin/i18n-dict-family.ts` (kept apart so the family page stays small) |
| Count forms ("1 screen", "3 screens") | `SINGULAR` in `web/admin/i18n-plural.ts` plus the language's own singular table; Polish also has a "few" table (`PL_FEW`, for 2-4, 22-24…), and a French singular that keeps its `{n}` serves 0 as well ("0 photo") |
| Screen (display) | `web/shared/i18n.ts`: one dictionary per language, plus the date helpers |
| Welcome and pairing screens | `web/display/widgets/welcome.ts`, `web/display/widgets/pairing.ts` |
| Server text (weather, wind, private mode titles, backup summaries) | `server/core/lib/i18n.js` |
| Holiday names of the Google feeds | `HOLIDAYS` in `server/rules.js` |
| Icon rule keywords and emoji search words | `server/core/iconRules.js`, `web/admin/emoji-data.ts` |
| Demo data | `web/display/mock-text.ts`, `scripts/demo.js` |
| Marco Cloud pages and emails | in the Marco Cloud repository |

To add a language:

1. Add its code to `Lang` in `web/shared/types.ts` and to `LANGS`, `LOCALES` and `LANG_NAMES` in
   `web/shared/i18n.ts`, and to `LANGS` in `server/core/lib/i18n.js` (the server validates against it).
2. Create `web/admin/i18n-dict-<code>.ts` with a value for every Spanish key and register it in `MORE` in
   `web/admin/i18n.ts`; add its Familia tables to `i18n-dict-family.ts` and `web/family/i18n.ts`.
3. Add a dictionary to `web/shared/i18n.ts`, a column to the server tables, a block to the welcome and pairing
   screens, a card to the setup wizard (`web/admin/Setup.tsx`) and, if the language needs it, a date format in
   `formatDateLine`.
4. Add the language to the lists in `server/test/i18n-complete.test.js` and run it:
   `node --test server/test/i18n-complete.test.js` lists every missing string and every placeholder that does not
   match the Spanish one. The other display tests count one value per language.

Keep the `{placeholders}` exactly as in the Spanish key, write the way people talk in that language rather than word
for word, and follow the writing style above (no em dashes).

`node scripts/i18n-missing.mjs fr` prints, as JSON, every admin text with no French yet, with its English and German text
(any language code but `es`, `en` and `pt` works). While a language is in `ADMIN_IN_PROGRESS`
(`server/test/i18n-complete.test.js`) its admin map may have gaps; take it out when the list is empty.

French writes a no-break space (U+00A0) before `:` `;` `!` `?` `»` and `%` and after `«`, and says *vous* only where the
sentence needs it (children are *tu*). Italian says *tu*. Both use the apostrophe `’`.

## What's new, in every release

The whole list of steps of a release is in [docs/RELEASING.md](docs/RELEASING.md). After an update the admin shows a short
presentation of the version, once. Every `x.y.0` has one:

1. Add the folder `web/admin/news/<version>/`: `slides.tsx` has the slides in order (`web/admin/news/index.ts` explains each
   field) and `es.json`, `en.json`... their texts, one file per language. Start from a copy of the last version's.
2. `feature` and `points` leave out what a server does not have. `edition` is for a slide of Marco Cloud or of a server at
   home only, when the same thing has to be told in another way: Marco Cloud reaches the internet, not the house. A slide shows the display in demo mode (`screen: 'preset=simpleDay&photo=drawn'`, what goes after `/?demo=1`) or a small
   drawing made with the admin's own components (`picture`). No photos or other heavy images,
   and nothing from the internet (the e-ink pictures of 1.0.0 are 6 KB each, `scripts/news-eink.mjs`). Keep it short:
   a title, one or two sentences and up to three points. Say what is off until it is turned on.
3. Look at it with `npm run dev` at `/admin/#/whats-new` (or `/admin/#/whats-new/1.0.0`), in the dark and light themes and
   on a phone. That address works before the version number is raised too.
4. Write `cloud/es.json`, `cloud/en.json`...: the list of what changed in Marco Cloud, in groups. It is what *All the changes*
   opens there (a server at home opens the release on GitHub), so only what works there.
5. `npm run check:release` fails while it is missing or lacks a language.

A patch (`x.y.1`...) may go without: write its number in `web/admin/news/none.json`. With only
the `cloud` folder, Marco Cloud shows that list once after the update; without it, the section of CHANGELOG.md. Presentations of older versions stay,
because people skip versions: a house that goes from 0.70 to 1.1 sees the slides of 1.1 and then those of 1.0, in one go, with
the goodbye slide (`closing: true`, the last one of every version) only at the end. If something in an old one is no longer
true, correct it there.

## Reporting bugs

Use the issue templates. Include the version (*System → Status*, or `GET /api/health`), how you installed it, and the
display hardware/browser. Remove private data from logs and screenshots.

By contributing you agree that your contributions are licensed under the MIT License of this project.
