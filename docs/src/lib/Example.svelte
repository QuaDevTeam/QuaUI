<script lang="ts">
  import { createDomSurface } from '@quajs/quaui/web';
  import type { NativeUiSurfaceNodeProjection } from '@quajs/quaui/runtime';
  import type { SvedocsThemeContext } from 'svedocs/theme/types';
  import examples from '../../.generated/examples.json';

  let { context }: { context: SvedocsThemeContext } = $props();
  const languages = ['rust', 'tsx'] as const;
  let language = $state<'rust' | 'tsx'>('rust');
  let stage: HTMLDivElement;
  let received = $state(0);
  let lastAction = $state('');
  $effect(() => {
    const surface = createDomSurface({
      container: stage,
      actions: {
        advance() {
          lastAction = 'advance';
          received++;
        }
      }
    });
    surface.update(examples[language].root as NativeUiSurfaceNodeProjection);
    return surface.dispose;
  });
</script>

<div class="specimen">
  <div class="source-pane">
    <div class="source-toolbar" role="group" aria-label={context.t('ui.sourceLanguage')}>
      {#each languages as lang}
        <button type="button" aria-pressed={language === lang} onclick={() => language = lang}>{lang === 'rust' ? 'Rust' : 'TSX'}</button>
      {/each}
    </div>
    <div class="source-code">
      <!-- Source HTML comes from build-time Shiki highlighting of the checked-in examples. -->
      {@html examples[language].html}
    </div>
  </div>
  <div class="preview-pane">
    <span class="preview-heading">{context.t('ui.domPreview')}</span>
    <div class="preview-center"><div class="preview-stage" bind:this={stage}></div></div>
    <output aria-live="polite">{received ? context.t('ui.received', { action: lastAction, count: received }) : context.t('ui.clickHint')}</output>
  </div>
</div>
