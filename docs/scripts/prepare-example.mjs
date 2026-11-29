// Compile both real examples ahead of time. The browser needs only the DOM renderer.
import { execFileSync } from 'node:child_process';
import { deepStrictEqual } from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { codeToHtml } from 'shiki';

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

const examples = {};
for (const [lang, source, surface] of [
  ['rust', rust.split('\nfn main()')[0], rustSurface],
  ['tsx', tsx.slice(tsx.indexOf('const qss')), tsxSurface]
]) {
  if (!surface.root) throw new Error(`The ${lang} example produced an empty surface`);
  const html = await codeToHtml(source.trim(), {
    lang, themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false
  });
  examples[lang] = { root: surface.root, html };
}
await writeFile(new URL('examples.json', output), JSON.stringify(examples));
