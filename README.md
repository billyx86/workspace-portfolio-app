# Workspace Portfolio App

A dark, editorial personal portfolio site for **Billy King**.

## Features

- Sticky glass navigation
- Hero with stats
- Selected work grid (data-driven)
- About + experience card
- Skills chips
- Contact form (client-side validation + `mailto:` fallback)
- Responsive layout, noise texture, accent lime on charcoal

## Contact

The contact form opens the visitor's mail client via a prefilled `mailto:` fallback (zero backend) and is intentionally not a fake "received" flow (issue #3). Client-side validation trims all fields and requires a name (<= 100 chars), a valid email address (<= 254 chars), and a message (1–5000 chars) before announcing `"Your mail client is opening…"` and triggering the `mailto:` link. The default recipient (`CONTACT_RECIPIENT` in `app.js`, matching the footer placeholder `hello@example.com`) is a documented placeholder and must be updated to the real address before shipping.

## Open it

Static site — open `index.html` in a browser, or serve the folder:

```bash
npx serve .
```

## Deploy

Pushing to `main` publishes the static site via the GitHub Pages workflow (`.github/workflows/pages.yml`), which stages only the site assets into `_site/`. The `og:url` and `og:image` meta tags in `index.html` point at the GitHub Pages URL (`https://billyx86.github.io/workspace-portfolio-app/`), which goes live once merged.

- A pre-deploy asset smoke check (`npm test`, including `test/assets.test.js`) runs in CI before staging `_site/`, failing the deploy if any local stylesheet, script, or social-image asset referenced by `index.html` is missing.

## Files

| File | Purpose |
|------|---------|
| `index.html` | Structure |
| `styles.css` | Theme & layout |
| `app.js` | Rendering + form logic (pure, exported for tests) |
| `data.js` | Project / experience / skills content |
| `test/app.test.js` | Unit tests (node:test) |
| `test/assets.test.js` | Pre-deploy smoke check for assets referenced by `index.html` |

## About this repo

A dependency-free static personal portfolio site for Billy King built with plain HTML, CSS, and vanilla ES modules. Pure rendering and form-validation helpers are tested directly with Node's built-in `node:test` runner and published automatically to GitHub Pages.
