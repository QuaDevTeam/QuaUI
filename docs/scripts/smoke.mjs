// Exercise the prerendered site through Workers Assets, locally or on its custom domain.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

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

try {
  // Check real HTTP responses and the agent and crawler entry points without hydration.
  const api = await browser.newContext({ javaScriptEnabled: false });
  const staticPage = await api.newPage();
  for (const lang of ['zh', 'en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    for (const path of [prefix + '/', ...['', '/rust', '/tsx', '/layout', '/media', '/hosts'].map(p => '/docs' + prefix + p + '/')]) {
      await visit(staticPage, path);
      assert.equal(await staticPage.locator('html').getAttribute('lang'), lang === 'zh' ? 'zh-CN' : 'en');
      const canonical = await staticPage.locator('link[rel="canonical"]').getAttribute('href');
      assert.equal(canonical.replace(/\/$/, ''), production + path.replace(/\/$/, ''));
      assert.ok(await staticPage.locator('link[hreflang="en"]').count());
      assert.ok(await staticPage.locator('link[hreflang="zh-CN"]').count());
    }
  }
  for (const [path, status, content] of [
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
        await page.getByRole('button', { name: author, exact: true }).click();
        await page.locator('.source-code').filter({ hasText: author === 'Rust' ? '.hover(' : 'onClick="advance"' }).waitFor();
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
        await page.locator('.source-code pre').focus();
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
      const anchor = page.locator('.sd-toc a[href*="#"]').last();
      await anchor.click();
      assert.ok(new URL(page.url()).hash);
      await page.locator('.sd-theme-toggle').click();
      await page.waitForFunction(expected => document.documentElement.dataset.theme === expected, mode === 'dark' ? 'light' : 'dark');
      await page.locator('.sd-scope-trigger').click();
      await page.getByRole('menuitemradio', { name: lang === 'zh' ? 'English' : '简体中文' }).click();
      await page.waitForURL(url => url.pathname.replace(/\/$/, '') === (lang === 'zh' ? '/docs/en/rust' : '/docs/rust'));
      await page.locator('.sd-search-trigger').click();
      await page.getByRole('combobox').fill('NativePaintHost');
      const result = page.getByRole('option').first();
      await result.waitFor();
      const href = await result.getAttribute('href');
      assert.equal(new URL(href, origin).pathname.includes('/en/'), lang === 'zh');
      await result.click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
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
  }
  await mobile.close();
  assert.deepEqual(errors, []);
  console.log(`Verified 14 prerendered pages, Rust/TSX pointer and keyboard actions and state colors, both themes and locales, search, mobile navigation, Markdown, sitemap and HTTP 404 on ${origin.origin}`);
} finally {
  await browser.close();
}
