<script lang="ts">
  import type { SvedocsThemeContext } from 'svedocs/theme/types';
  import example from '../../.generated/examples.json';
  import previewScript from '../../.generated/preview.js?url&no-inline';

  let { context }: { context: SvedocsThemeContext } = $props();
  const group = $props.id();
  const languages = ['rust', 'tsx'] as const;
</script>

<svelte:head>
  <script type="module" src={previewScript}></script>
</svelte:head>

<quaui-example class="specimen">
  <fieldset class="source-pane">
    <legend class="sd-visually-hidden">{context.t('ui.sourceLanguage')}</legend>
    <input type="radio" name={group} id={group + '-rust'} value="rust" checked />
    <label for={group + '-rust'}>Rust</label>
    <input type="radio" name={group} id={group + '-tsx'} value="tsx" />
    <label for={group + '-tsx'}>TSX</label>
    {#each languages as lang}
      <div class="source-code" data-language={lang}>
        <!-- Shiki highlights the checked-in source at build time. -->
        {@html example.sources[lang]}
      </div>
    {/each}
  </fieldset>
  <div class="preview-pane">
    <span class="preview-heading">{context.t('ui.domPreview')}</span>
    <div class="preview-center">
      <div
        class="preview-stage"
        style:width={example.bounds.width + 'px'}
        style:height={example.bounds.height + 'px'}
        style:border-radius={example.radius + 'px'}
      >
        {@html example.preview}
      </div>
      <output aria-live="polite" data-received={context.t('ui.received', { action: 'advance', count: '{count}' })}>
        <span class="preview-static">{context.t('ui.staticPreview')}</span>
        <span class="preview-hint">{context.t('ui.clickHint')}</span><span class="preview-result"></span>
      </output>
    </div>
  </div>
</quaui-example>
