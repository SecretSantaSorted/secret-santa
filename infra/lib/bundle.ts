import { buildSync } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Package one production entry point, including the locked SDK. Never upload
// node_modules, a transpiled workspace, a .env file or the demo HTTP server.
export function withLambdaBundle<T>(stage: (folder: string) => T): T {
  const folder = mkdtempSync(join(tmpdir(), 'santa-asset-'));
  try {
    const build = buildSync({
      entryPoints: [fileURLToPath(new URL('../../apps/api/src/lambda.ts', import.meta.url))],
      outfile: join(folder, 'index.js'),
      platform: 'node',
      target: 'node24',
      format: 'cjs',
      bundle: true,
      sourcemap: false,
      minify: true,
      legalComments: 'inline',
      metafile: true,
    });
    const inputs = Object.keys(build.metafile.inputs).map(path => path.replaceAll('\\', '/'));
    if (inputs.some(path => path.endsWith('apps/api/src/local.ts') || path.includes('apps/web/'))) {
      throw new Error('Production Lambda must not import a local server or browser entry point.');
    }
    writeFileSync(join(folder, 'package.json'), '{"type":"commonjs","private":true}\n');
    return stage(folder);
  } finally {
    // The CDK stages the asset synchronously in the cloud assembly. Only the
    // scratch folder created by this call is removed, never a user path.
    rmSync(folder, { recursive: true, force: true });
  }
}
