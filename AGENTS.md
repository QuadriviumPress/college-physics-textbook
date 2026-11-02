# AGENTS.md

Eleventy textbook. Content is Markdown in `contents/`; `SUMMARY.md` is the table of contents. Node ≥ 26 and npm ≥ 11 (`package.json` `engines`, `packageManager` `npm@11.20.0`).

## Commands

```bash
npm run serve          # http://localhost:4000/college-physics-textbook/
npm run build          # GitHub Pages build, path prefix /college-physics-textbook/
npm run check:all      # content checks, including check:math
npm run audit          # check:all without check:math
npm run test:unit      # markdown-pipeline unit tests
npm run generate:pdf   # Playwright PDFs; generate:pdf:install fetches Chromium
```

`npm run check:math` checks delimiter balance. `check:orphans:cleanup` writes a cleanup script. Other script names are in `package.json`.

## Build

- Eleventy `4.0.0-alpha.10`. MathJax 4 is self-hosted under `assets/js/mathjax/` and configured in `assets/js/math-config.js`.
- Markdown is rendered with `markdownTemplateEngine: false`, so `{{…}}` in LaTeX is not a template.
- Root-relative `href` and `src` values (`/contents/…`, `/resources/…`) get the `/college-physics-textbook` prefix for GitHub Pages. A Vercel build (`VERCEL=1`, set by the Vercel integration) drops that prefix. `vercel.json` runs `npm run build` and publishes `_site`.
- `.github/workflows/deploy.yml` publishes GitHub Pages from `main`. Pull-request CI (`.github/workflows/ci.yml`) lints, checks formatting, runs the content checks and `python check_math.py`, runs `npm run test:ci` and `npm run test:unit`, then builds.

## Content

- Section files are `ch[NUMBER][DescriptiveName].md` (for example `ch2Kinematics.md`). A new section also needs a `SUMMARY.md` entry.
- Worked solutions stay in the same file as the problems, under `### Solutions`.
- README and `LICENSE.txt` say CC BY-NC-SA 4.0. The preface and site footer say CC BY 4.0.
