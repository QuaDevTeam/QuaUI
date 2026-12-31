// Exercise the prerendered site through Workers Assets, locally or on its custom domain.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const origin = new URL(process.env.DOCS_TEST_URL ?? 'http://127.0.0.1:4376');
const production = 'https://ui.quaengine.com';
const captures = new URL('../.generated/qa/', import.meta.url);
await mkdir(captures, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const capture = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name + '.png', captures)) });
const visit = async (page, pathname) => {
  const response = await page.goto(new URL(pathname, origin).href, { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200, pathname);
  await page.locator('h1').waitFor();
};

async function checkSource(page, author) {
  const code = page.locator('.source-code:visible');
  assert.equal(await page.getByRole('radio', { name: author, exact: true }).isChecked(), true);
  assert.equal(await code.count(), 1);
  assert.ok((await code.innerText()).includes(author === 'Rust' ? '.hover(' : 'onClick="advance"'));
}

async function checkWebKitPreview() {
  const browser = await webkit.launch();
  try {
    for (const [path, mobile] of [['/', false], ['/en/', true]]) {
      const page = await browser.newPage({
        viewport: { width: mobile ? 390 : 1280, height: 844 },
        isMobile: mobile, hasTouch: mobile, colorScheme: mobile ? 'dark' : 'light'
      });
      page.on('pageerror', error => errors.push(error.message));
      const site = Promise.withResolvers();
      const preview = Promise.withResolvers();
      await page.route('**/_app/immutable/entry/*.js', async route => { await site.promise; await route.continue(); });
      await page.route('**/assets/preview.*.js', async route => { await preview.promise; await route.continue(); });
      const press = locator => mobile ? locator.tap() : locator.click();
      try {
        await page.goto(new URL(path, origin).href, { waitUntil: 'commit' });
        const button = page.locator('.preview-stage button');
        await button.waitFor();
        await page.locator('.source-code[data-language="tsx"]').waitFor({ state: 'hidden' });
        assert.equal(await button.isDisabled(), true);
        assert.ok(await page.locator('.preview-static').isVisible());
        assert.equal(await button.innerText(), 'Continue →');
        const { width, height } = await button.boundingBox();
        assert.deepEqual([width, height], [144, 44]);
        assert.equal(await button.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(163, 65, 97)');
        await checkSource(page, 'Rust');
        await press(page.getByRole('radio', { name: 'TSX', exact: true }));
        await checkSource(page, 'TSX');

        preview.resolve();
        await press(button);
        const output = page.locator('.preview-result');
        assert.ok((await output.innerText()).endsWith('advance × 1'));
        assert.equal(await page.locator('html[data-svedocs-route]').count(), 0);
        site.resolve();
        await page.locator('html[data-svedocs-route]').waitFor({ state: 'attached' });
        await checkSource(page, 'TSX');
        assert.ok((await output.innerText()).endsWith('advance × 1'));
        const selected = page.getByRole('radio', { name: 'TSX', exact: true });
        await selected.focus();
        await page.keyboard.press('ArrowLeft');
        await checkSource(page, 'Rust');
        await press(button);
        assert.ok((await output.innerText()).endsWith('advance × 2'));

        // First enter through a docs page, then mount the preview via client navigation.
        await visit(page, mobile ? '/docs/en/rust/' : '/docs/rust/');
        await page.locator('.sd-topbar .sd-brand').click();
        await press(button);
        assert.ok((await output.innerText()).endsWith('advance × 1'));
      } finally {
        preview.resolve();
        site.resolve();
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}

async function checkHomeFooter(page, lang) {
  const docs = lang === 'en' ? '/docs/en' : '/docs';
  const footer = page.getByRole('contentinfo');
  const links = footer.getByRole('navigation').getByRole('link');
  assert.deepEqual(await links.evaluateAll(items => items.map(a => a.pathname.replace(/\/$/, ''))),
    [docs, docs + '/layout', docs + '/hosts']);
  const contentBox = await page.locator('.specimen').boundingBox();
  const footerBox = await footer.boundingBox();
  assert.equal(footerBox.x, contentBox.x);
  assert.equal(footerBox.width, contentBox.width);
}

async function checkPageLayout(page, path, navbarByWidth) {
  const edges = selector => page.locator(selector).evaluate(el => {
    const { left, right } = el.getBoundingClientRect();
    return { left, right };
  });
  for (const width of [320, 768, 980, 981, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const label = `${path} at ${width}px`;
    const navbar = await edges('.sd-topbar');
    if (path === '/') navbarByWidth.set(width, navbar);
    assert.deepEqual(navbar, navbarByWidth.get(width), `Navbar moved on ${label}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), label);

    const docRegions = width <= 980
      ? [['.sd-mobile-toc'], ['.sd-doc-header'], ['.sd-prose'], ['.sd-doc-footer']]
      : [['.sd-sidebar', '.sd-toc']];
    const regions = path.startsWith('/docs/') ? docRegions : [['.hero'], ['.specimen'], ['.site-footer']];
    for (const [first, last = first] of regions) {
      const start = await edges(first);
      const end = first === last ? start : await edges(last);
      assert.ok(Math.abs(start.left - navbar.left) < 1, `${first} left edge on ${label}`);
      assert.ok(Math.abs(end.right - navbar.right) < 1, `${last} right edge on ${label}`);
    }
  }
}

try {
  await checkWebKitPreview();
  // Check real HTTP responses and the agent and crawler entry points without hydration.
  const api = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await api.newPage();
  const navbarByWidth = new Map();
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    for (const path of [prefix + '/', ...['', '/rust', '/tsx', '/layout', '/layout-state', '/media', '/hosts', '/reference', '/migration', '/api', '/api/rust', '/api/tsx', '/api/qss', '/api/surface-contract'].map(p => '/docs' + prefix + p + '/')]) {
      await visit(staticPage, path);
      await checkPageLayout(staticPage, path, navbarByWidth);
      assert.equal(await staticPage.locator('html').getAttribute('lang'), lang === 'zh' ? 'zh-CN' : 'en');
      const canonical = await staticPage.locator('link[rel="canonical"]').getAttribute('href');
      assert.equal(canonical.replace(/\/$/, ''), production + path.replace(/\/$/, ''));
      assert.ok(await staticPage.locator('link[hreflang="en"]').count());
      assert.ok(await staticPage.locator('link[hreflang="zh-CN"]').count());
    }
  }
  for (const [path, status, content] of [
    ['/docs/migration/index.md', 200, 'metadata.selectedIndex'],
    ['/docs/en/migration/index.md', 200, 'IntoContent'],
    ['/docs/rust/index.md', 200, 'quaui::prelude'], ['/llms.txt', 200, 'QuaUI'],
    ['/llms-full.txt', 200, 'NativePaintHost'], ['/sitemap.xml', 200, production],
    ['/robots.txt', 200, 'Sitemap'], ['/does-not-exist/', 404, '404']
  ]) {
    const response = await api.request.get(new URL(path, origin).href);
    assert.equal(response.status(), status, path);
    assert.ok((await response.text()).includes(content), path);
  }
  await api.close();

  for (const lang of ['zh', 'en']) {
    for (const mode of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: mode });
      const page = await ctx.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await visit(page, lang === 'zh' ? '/' : '/en/');
      const preview = page.locator('.preview-stage button');
      await preview.waitFor();
      assert.equal(await page.locator('html').getAttribute('data-theme'), mode);
      assert.ok(await page.locator('.artboard img').evaluate(img => img.complete && img.naturalWidth > 0));
      await capture(page, `home-${lang}-${mode}`);
      await checkHomeFooter(page, lang);
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await capture(page, `example-footer-${lang}-${mode}`);
      const color = () => preview.evaluate(button => getComputedStyle(button).backgroundColor);
      let activations = 0;
      const received = async () => {
        const output = await page.locator('output').innerText();
        assert.ok(output.endsWith('advance × ' + (++activations)), output);
      };
      for (const author of ['Rust', 'TSX']) {
        await page.getByRole('radio', { name: author, exact: true }).check();
        await checkSource(page, author);
        const centered = await preview.evaluate(button => {
          const label = document.createRange();
          label.selectNodeContents(button);
          const text = label.getBoundingClientRect();
          const box = button.getBoundingClientRect();
          return Math.abs((text.left - box.left) - (box.right - text.right)) < 2;
        });
        assert.ok(centered, author + ' button label must be centered');
        assert.equal(await color(), 'rgb(163, 65, 97)');
        await preview.hover();
        assert.equal(await color(), 'rgb(133, 52, 79)');
        await page.mouse.down();
        assert.equal(await color(), 'rgb(105, 34, 58)');
        await page.mouse.up();
        await received();
        // The scrollable code sample precedes the preview in keyboard navigation.
        await page.locator('.source-code:visible pre').focus();
        await page.keyboard.press('Tab');
        assert.ok(await preview.evaluate(button => button.matches(':focus-visible')));
        assert.equal(await color(), 'rgb(87, 51, 97)');
        await page.keyboard.press('Enter');
        await received();
        await page.keyboard.press('Space');
        await received();
      }

      await page.locator('.primary-action').click();
      await page.locator('.sd-prose').waitFor();
      await capture(page, `docs-${lang}-${mode}`);
      const anchor = page.locator('.sd-toc a[href*="#"]').last();
      await anchor.click();
      assert.ok(new URL(page.url()).hash);
      await page.locator('.sd-theme-toggle').click();
      await page.waitForFunction(expected => document.documentElement.dataset.theme === expected, mode === 'dark' ? 'light' : 'dark');
      await page.locator('.sd-scope-trigger').click();
      const scopeMenu = page.locator('.sd-scope-options');
      await scopeMenu.waitFor();
      assert.ok(await scopeMenu.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 12));
      await page.getByRole('menuitemradio', { name: lang === 'zh' ? 'English' : '简体中文' }).click();
      await page.waitForURL(url => url.pathname.replace(/\/$/, '') === (lang === 'zh' ? '/docs/en/rust' : '/docs/rust'));
      await page.locator('.sd-search-trigger').click();
      await page.getByRole('combobox').fill('NativePaintHost');
      const result = page.getByRole('option').first();
      await result.waitFor();
      const searchDialog = page.getByRole('dialog');
      await page.locator('.site-search-footer').waitFor();
      assert.ok(await searchDialog.evaluate(el => parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 16));
      const mismatchedColors = await searchDialog.evaluate(dialog => {
        const search = getComputedStyle(dialog);
        const nav = getComputedStyle(document.querySelector('.sd-topbar'));
        return ['--sd-accent', '--sd-panel'].filter(token => search.getPropertyValue(token) !== nav.getPropertyValue(token));
      });
      assert.deepEqual(mismatchedColors, [], 'Search dialog uses the same palette as the navigation');
      const links = await searchDialog.getByRole('option').evaluateAll(options => options.map(option => option.getAttribute('href')));
      assert.ok(links.length > 0);
      for (const href of links) {
        assert.ok(href, 'Search result must link to a page');
        const target = new URL(href, origin);
        assert.equal(target.origin, origin.origin);
        // The translated index may link directly to /docs/en#section.
        assert.equal(/^\/(?:docs\/)?en(?:\/|$)/.test(target.pathname), lang === 'zh', `Unexpected search locale for ${href}`);
      }
      await result.click();
      await searchDialog.waitFor({ state: 'hidden' });
      await ctx.close();
    }
  }

  const mobile = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const page = await mobile.newPage();
  page.on('pageerror', error => errors.push(error.message));
  for (const path of ['/', '/en/', '/docs/tsx/', '/docs/en/hosts/']) {
    await visit(page, path);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
    await capture(page, 'mobile-' + (path.replaceAll('/', '-') || 'home'));
    if (path === '/' || path === '/en/') {
      const lang = path === '/' ? 'zh' : 'en';
      await checkHomeFooter(page, lang);
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await capture(page, `mobile-example-footer-${lang}`);
    }
    const menu = page.locator('.sd-menu-button');
    await menu.click();
    await page.locator('.sd-topbar-menu.sd-open').waitFor();
    await menu.click();
    await page.locator('.sd-topbar-menu.sd-open').waitFor({ state: 'hidden' });
    await page.locator('.sd-topbar-menu[data-state="closed"]').waitFor({ state: 'attached' });
    if (path.startsWith('/docs/')) {
      const tocSummary = page.locator('.sd-mobile-toc summary');
      await tocSummary.click();
      await page.locator('.sd-mobile-toc[data-state="open"]').waitFor();
      await tocSummary.click();
      await page.locator('.sd-mobile-toc[data-state="closed"]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.sd-mobile-toc').evaluate(el => el.open), false);
    }
  }
  await mobile.close();
  assert.deepEqual(errors, []);
  console.log(`Verified WebKit preview startup, 30 prerendered pages and their navbar alignment at six viewport widths, Rust/TSX pointer and keyboard actions and state colors, both themes and locales, search, mobile navigation, Markdown, sitemap and HTTP 404 on ${origin.origin}`);
} finally {
  await browser.close();
}
