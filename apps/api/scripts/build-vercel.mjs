import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const output = new URL('.vercel/output/', root);
const endpoint = new URL('functions/tutorflow.func/', output);
await mkdir(endpoint, { recursive: true });

// Bundling workspace code and its dependencies avoids runtime .ts imports.
await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/vercel-handler.ts'],
  outfile: fileURLToPath(new URL('index.mjs', endpoint)),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  keepNames: true,
  banner: {
    js: 'import { createRequire as _createRequire } from "node:module"; const require = _createRequire(import.meta.url);',
  },
});

const save = (url, value) => writeFile(url, JSON.stringify(value, null, 2) + '\n');
await save(new URL('.vc-config.json', endpoint), {
  runtime: 'nodejs24.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  // A first sync can carry months of offline records.
  maxDuration: 60,
});
await save(new URL('config.json', output), {
  version: 3,
  routes: [{ src: '/.*', dest: '/tutorflow' }],
});
