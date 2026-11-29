<script lang="ts">
  import { ArrowRight, ArrowUpRight, BookOpen, Braces, Layers } from '@lucide/svelte';
  import { resolveLocalizedHref } from 'svedocs/theme/headless';
  import type { SvedocsThemeContext } from 'svedocs/theme/types';
  import Example from './Example.svelte';

  let { context }: { context: SvedocsThemeContext } = $props();
  const href = (path: string) => resolveLocalizedHref(path, context);
</script>

<div class="landing">
  <section class="hero" aria-labelledby="product">
    <div class="hero-copy">
      <h1 id="product">Qua<span>UI</span></h1>
      <p class="headline">{context.t('ui.headline')}</p>
      <p class="intro">{context.t('ui.intro')}</p>
      <div class="actions">
        <a class="primary-action" href={href('/docs/rust')}>{context.t('ui.rustStart')} <ArrowRight size={17} /></a>
        <a class="secondary-action" href={href('/docs/tsx')}>{context.t('ui.tsxStart')} <ArrowUpRight size={16} /></a>
      </div>
    </div>
    <div class="artboard">
      <div class="fold fold-back" aria-hidden="true"></div><div class="fold fold-front" aria-hidden="true"></div>
      <img src="/brand/crane.webp" width="736" height="736" alt={context.t('ui.craneAlt')} fetchpriority="high" />
    </div>
  </section>

  <section class="example-section" aria-labelledby="example-title">
    <h2 id="example-title">{context.t('ui.example')}</h2>
    <p>{context.t('ui.exampleIntro')}</p>
    <Example {context} />
  </section>

  <nav class="reading-links" aria-label={context.t('nav.documentation')}>
    {#each [
      { href: '/docs', label: 'ui.overview', icon: BookOpen },
      { href: '/docs/layout', label: 'ui.layout', icon: Braces },
      { href: '/docs/hosts', label: 'ui.hosts', icon: Layers }
    ] as item}
      <a href={href(item.href)}><item.icon size={20} /> {context.t(item.label)} <ArrowRight size={16} /></a>
    {/each}
  </nav>
</div>
