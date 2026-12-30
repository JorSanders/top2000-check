# CLAUDE.md

<!-- Shared block, keep identical across projects. Source: conventions/CLAUDE.template.md -->

## Shared rules

- Focus on writing readable, maintainable and simple code. Prefer the boring solution.
- All variables should have self explanatory names. Don't use abbreviations unless a name would become way too long.
- Don't add comments unless absolutely needed to explain unexpected behaviour or code.
- Always handle every error case.
- Use conventional commits, lowercase `type: imperative summary`. Each commit adds exactly one feature or fixes exactly one bug.
- Commit and push straight to `main`. No branches or pull requests, unless I ask for one.
- The information in README.md must always be up to date and follow the shared README structure: title, why, features, project specific sections, how to get or run it, then "Any issues?" and "Buy me a coffee".
- Write all text casually in first person, as me sharing something I made or found. Not a manual, not marketing copy. Be honest about what is untested or unknown.
- Keep text concise. Use as few words as possible and cut anything that doesn't add something.
- Never use em dashes. Rewrite the sentence, or use a comma, colon or parentheses instead.
- Titles and headings are sentence case: one capital at the start, never all caps, never title case. No `text-transform: uppercase` anywhere.
- Any images should be cleaned of their metadata before committing.
- Formatting follows `.editorconfig`: 2 spaces, LF, final newline. JavaScript uses double quotes and semicolons, like Prettier's defaults.
- Everything is Unlicense. Vendored libraries and fonts keep their own license file next to them.

## Static site rules

- Frameworkless and buildless: plain HTML, CSS and JavaScript ES modules. No bundler, transpiler, preprocessor, framework or TypeScript. The repository is what GitHub Pages serves, from `main`, root folder.
- Dev scripts with devDependencies are fine for generating data or assets. Commit their output. The site must work without running them.
- Every site runs locally with `npm run dev`, a `package.json` script that serves it on the project's own port. Ports count up from 6700: a new project takes the next number after the highest one in the port list in the conventions README. The port is only for local, GitHub Pages serves everything on 443.
- Runtime libraries are vendored in `vendor/` with their license. No npm runtime dependencies, no CDN script tags. Fonts are self hosted in `fonts/`.
- Relative `./` paths everywhere except canonical, Open Graph and sitemap URLs.
- Styling comes from the jor.dev brand: `tokens.css`, `base.css`, Montserrat for text, Space Mono for code and the logo, light and dark mode following the system. Content specific colors may stay.
- Every site starts with the shared header from the brand: the wordmark and the color scheme picker, with `brand/theme.js` loaded in the head. The resume is the exception.
- Good a11y: semantic HTML, labeled form controls, aria attributes where needed (live regions, labelled sections), visible focus states, keyboard access, WCAG AA contrast in light and dark mode, and never rely on color alone to convey meaning.
- Text in inputs, selects and textareas is at least 16px, otherwise mobile Safari zooms the page on focus. The brand `base.css` sets this, don't go below it.
- Good SEO tags: title, meta description, canonical URL, Open Graph and Twitter cards, and JSON-LD structured data where it fits. Keep them in sync with the page content when it changes.
- The page title is just the project name, the same in Open Graph, Twitter and JSON-LD. Keywords go in the meta description and the page text.

<!-- End of shared block -->

## This project

- Top 2000 checker: checks a public Spotify playlist against the NPO Radio 2 Top 2000. Lives at https://2000.jor.dev/.
- The page text is Dutch on purpose (`lang="nl"`), I asked for that. README, code and commits stay English. The shared footer tagline stays English too, marked with `lang="en"`.
- Runs locally on port 6709 with `npm run dev`. That starts `server.js` instead of the usual `python3 -m http.server`, see the next point.
- `server.js` and `worker.js` are the exception to the static site rules: a browser cannot read Spotify by itself. `server.js` runs locally, `worker.js` is the Cloudflare Worker for the published site. Both are thin wrappers around `src/playlist-reader.js` and have no dependencies.
- The Spotify secret lives in `.env` locally and in Worker secrets online. Never commit it or let it reach the browser.
- There is no Spotify login for visitors, I had it removed. Only public playlists. The API is only called for playlists of 100 songs or more, because its request limit is shared by all visitors. Every API failure falls back to the first 100 songs.
- The checked playlist lives in the address as `?playlist=<id>`. Pressing Check updates it, and opening the page with it runs the check.
- `src/match.js` is used by the page and by the Node tests, so it stays free of DOM and Node APIs. Every matching change gets a case in `test/match.test.js` against the real list, run `npm test`.
- `data/top2000-<year>.json` is generated by `npm run top2000 -- <year>` and committed. `TOP2000_YEAR` in `config.js` picks the list.
- How playlists are read and how the Worker is deployed are in the README. When that changes, the README changes in the same commit.
