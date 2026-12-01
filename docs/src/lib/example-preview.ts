import { createDomSurface } from '@quajs/quaui/web';
import type { NativeUiSurfaceNodeProjection } from '@quajs/quaui/runtime';
import roots from '../../.generated/example-roots.json';

class QuaUIExample extends HTMLElement {
  private teardown?: () => void;
  private activations = 0;

  connectedCallback() {
    const stage = this.querySelector<HTMLElement>('.preview-stage')!;
    const output = this.querySelector<HTMLOutputElement>('output')!;
    const hint = output.querySelector<HTMLElement>('.preview-hint')!;
    const result = output.querySelector<HTMLElement>('.preview-result')!;
    const mount = document.createElement('div');
    const surface = createDomSurface({
      container: mount,
      actions: {
        advance: () => {
          hint.hidden = true;
          result.textContent = output.dataset.received!.replace('{count}', String(++this.activations));
        }
      }
    });
    const update = () => {
      const lang = this.querySelector<HTMLInputElement>('input:checked')?.value === 'tsx' ? 'tsx' : 'rust';
      surface.update(roots[lang] as NativeUiSurfaceNodeProjection);
    };
    update();
    // Keep Svelte's surrounding HTML markers intact when upgrading the first frame.
    stage.firstElementChild!.replaceWith(mount);
    this.addEventListener('change', update);
    this.teardown = () => {
      this.removeEventListener('change', update);
      surface.dispose();
    };
  }

  disconnectedCallback() {
    this.teardown?.();
  }
}

customElements.define('quaui-example', QuaUIExample);
