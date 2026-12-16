import { build } from 'esbuild';

// Bundles the CLI into a single ESM file that runs on plain Node.
// The createRequire banner lets bundled CommonJS dependencies (qrcode's
// Node renderer) require Node builtins at runtime.
await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: 'dist/cli.js',
  legalComments: 'eof',
  banner: {
    js: [
      '#!/usr/bin/env node',
      "import { createRequire } from 'node:module';",
      'const require = createRequire(import.meta.url);',
    ].join('\n'),
  },
});
