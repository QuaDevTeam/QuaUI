import { defineConfig } from 'svedocs/config';
import { en, zh } from './src/lib/messages.ts';

export default defineConfig({
  site: {
    name: 'QuaUI',
    title: 'QuaUI',
    description: '用纯 Rust 或 TSX 与 QSS 编写跨平台界面，交给 DOM、场景图或原生宿主绘制。',
    url: 'https://ui.quaengine.com'
  },
  content: { root: 'content' },
  build: { mode: 'static' },
  theme: {
    defaultMode: 'system',
    pageTransition: true,
    palette: { accent: '#a34161', neutral: '#65585d' },
    fonts: {
      sans: '"Nunito Variable", "PingFang SC", "Microsoft YaHei", sans-serif',
      display: '"Nunito Variable", "PingFang SC", sans-serif',
      mono: 'ui-monospace, "SFMono-Regular", Consolas, monospace'
    },
    radius: '14px',
    brand: { label: 'QuaUI', href: '/', logo: '/brand/favicon.png', mark: false },
    nav: [
      { label: '文档', labelKey: 'nav.docs', href: '/docs' },
      { label: 'Rust', href: '/docs/rust' },
      { label: 'TSX', href: '/docs/tsx' },
      { label: 'API 参考', labelKey: 'nav.api', href: '/docs/api' },
      { label: 'QuaEngine', href: 'https://quaengine.com', external: true }
    ],
    social: [{ label: 'GitHub', href: 'https://github.com/QuaDevTeam/QuaUI', external: true }],
    footer: {
      text: 'QuaDevTeam · Apache-2.0',
      links: [
        { label: zh['ui.overview'], labelKey: 'ui.overview', href: '/docs' },
        { label: zh['ui.layout'], labelKey: 'ui.layout', href: '/docs/layout' },
        { label: zh['ui.hosts'], labelKey: 'ui.hosts', href: '/docs/hosts' }
      ]
    },
    codeTheme: { light: 'github-light', dark: 'github-dark' },
    code: { copyButton: true, lineNumbers: false, wrap: false }
  },
  i18n: {
    defaultLocale: 'zh',
    locales: [
      { code: 'zh', label: '简体中文', hreflang: 'zh-CN', ogLocale: 'zh_CN' },
      { code: 'en', label: 'English', hreflang: 'en', ogLocale: 'en_US' }
    ],
    messages: { zh, en }
  },
  search: { enabled: true, provider: 'local', scope: 'current' },
  ai: false,
  seo: { ogImage: false, sitemap: true, robots: true, defaultAuthor: 'QuaDevTeam', defaultAuthorType: 'Organization' },
  checks: { assets: true, translations: true, externalLinks: false }
});
