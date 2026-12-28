# QuaUI documentation

The Chinese and English site uses svedocs 0.5.0 and SvelteKit static output. Install the library and the independent docs workspace from the QuaUI checkout. Use Node.js 22.17+, pnpm 12.30.1 and a Rust toolchain with Cargo.

```sh
pnpm install --frozen-lockfile
pnpm --dir docs install --frozen-lockfile
pnpm --dir docs dev
```

`pnpm --dir docs check` validates types, content, links and translation coverage. `pnpm --dir docs build` prerenders into `docs/build`. Both commands compile the homepage's Rust and TSX examples and check their resolved button data before the DOM renderer consumes it. Keep the paired Markdown files in `content/docs` and `content/docs/en`.

## Deployment

```sh
pnpm --dir docs run deploy
```

Wrangler publishes static assets to the `quaui-docs` Worker on the custom domain `ui.quaengine.com`. Only fingerprinted SvelteKit files receive immutable cache headers. The built `404.html` serves missing routes with a 404 status.

Install the test browsers with `pnpm --dir docs exec playwright install chromium webkit`. Run `DOCS_TEST_URL=https://ui.quaengine.com pnpm --dir docs test:smoke` to verify the deployed pages, both live examples, scoped search, languages, mobile navigation and actual HTTP responses. The WebKit checks exercise the first paint, source selection and button activation while site scripts are delayed. For local testing, run `pnpm --dir docs exec wrangler dev --port 4376` and omit `DOCS_TEST_URL`.

## Brand

The transparent master is [quaui.png](static/brand/quaui.png). The site uses [a WebP hero](static/brand/crane.webp) and [a small PNG](static/brand/favicon.png). The GitHub README uses light and dark covers typeset with Nunito. After installing the library and docs dependencies and the Playwright Chromium browser, regenerate them with `node docs/scripts/readme-cover.mjs`.

The original mark was generated with the built-in ImageGen tool. [Design prompt](../assets/brand/prompt.txt)
