// Compile both real examples ahead of time. The browser needs only the DOM renderer.
import { execFileSync } from 'node:child_process';
import { deepStrictEqual } from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createDomSurface } from '@quajs/quaui/web';
import { Window } from 'happy-dom';
import ts from 'typescript';
import { codeToHtml } from 'shiki';
import { build } from 'vite';

const docs = new URL('../', import.meta.url);
const output = new URL('.generated/', docs);
await mkdir(output, { recursive: true });

const rust = await readFile(new URL('../native/examples/continue_button.rs', docs), 'utf8');
const rustSurface = JSON.parse(execFileSync('cargo', [
  'run', '--quiet', '--locked', '--manifest-path', '../native/Cargo.toml', '--example', 'continue_button'
], { cwd: fileURLToPath(docs), encoding: 'utf8' }));

const tsx = await readFile(new URL('examples/continue-button.tsx', docs), 'utf8');
const compiled = ts.transpileModule(tsx, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
  jsx: ts.JsxEmit.ReactJSX, jsxImportSource: '@quajs/quaui'
}, fileName: 'continue-button.tsx' });
const modulePath = new URL('continue-button.mjs', output);
await writeFile(modulePath, compiled.outputText);
const { surface: tsxSurface } = await import(modulePath.href);

// The surface contract defaults a missing opacity to one.
deepStrictEqual(
  { opacity: 1, ...rustSurface.root },
  { opacity: 1, ...JSON.parse(JSON.stringify(tsxSurface.root)) },
  'Rust and TSX must render the same homepage example'
);

const sources = {};
for (const [lang, source, surface] of [
  ['rust', rust.split('\nfn main()')[0], rustSurface],
  ['tsx', tsx, tsxSurface]
]) {
  if (!surface.root) throw new Error(`The ${lang} example produced an empty surface`);
  sources[lang] = await codeToHtml(source.trim(), {
    lang, themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false
  });
}

// Paint the first frame with the same renderer that handles live interactions.
const window = new Window();
const container = window.document.createElement('div');
const preview = createDomSurface({ container });
const { root } = rustSurface;
preview.update(root);
const button = container.querySelector('button');
button.disabled = true;
button.style.cursor = 'default';
await writeFile(new URL('examples.json', output), JSON.stringify({
  sources, preview: container.innerHTML, bounds: root.bounds, radius: root.style.borderRadius
}));
preview.dispose();
await window.happyDOM.close();

await writeFile(new URL('example-roots.json', output), JSON.stringify({ rust: root, tsx: tsxSurface.root }));
// The preview can start even while the documentation app is still loading.
await build({
  configFile: false, publicDir: false, logLevel: 'warn',
  build: {
    outDir: fileURLToPath(output), emptyOutDir: false,
    lib: { entry: fileURLToPath(new URL('src/lib/example-preview.ts', docs)), formats: ['es'], fileName: () => 'preview.js' }
  }
});
