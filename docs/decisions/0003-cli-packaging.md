# ADR 0003: CLI packaging and PNG codec choice

- Status: Accepted
- Date: 2026-12-16

## Context

The first ecosystem surface is a command-line interface (`@omniqr/cli`) that reuses
`@omniqr/core` for encoding and independent decoding. The core package exports raw TypeScript
source for direct use by Vite-based apps; plain Node cannot execute that source, so the CLI needs
a bundling step. PNG I/O in Node needs a codec: the browser gets pixels from canvas, which does
not exist in Node.

## Decision

- Bundle the CLI with `esbuild` (`0.27.x`, MIT) into a single ESM file (`dist/cli.js`) targeting
  Node 22+. The build lives in `esbuild.config.mjs`; a `createRequire` banner keeps bundled
  CommonJS dependencies (qrcode's Node renderer) working.
- Use `pngjs` (`^7.0.0`, MIT, no transitive dependencies) for PNG encode/decode. It is a
  well-established pure-JavaScript codec; `@types/pngjs` supplies typings.
- Use `node:util` `parseArgs` for argument parsing instead of a CLI framework dependency.
- Verify PNG handling with round-trip tests plus independent jsQR decoding of generated PNGs; a
  PNG is only considered working when an independent decoder recovers the exact payload.

## Consequences

- `npm run build` now produces a runnable CLI; CI builds it as part of the workspace build.
- esbuild's postinstall script must be approved in the npm install-scripts allowlist
  (`allowScripts` in the root `package.json`); only esbuild is approved.
- The CLI bundle (~540 KB) contains core, qrcode, jsQR, and pngjs. It is a local tool; bundle
  size is not user-facing.
- If pngjs becomes unmaintained, the encode/decode boundary is isolated in `src/png.ts` and can
  be swapped without touching command logic.
