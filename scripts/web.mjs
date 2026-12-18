// Keep the demo and its authentication surface isolated from cloud builds.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const mode = process.argv[2];
if (!['dev', 'dev-web', 'build', 'demo'].includes(mode)) throw new Error('Unknown web command');
const web = fileURLToPath(new URL('../apps/web/', import.meta.url));
const api = fileURLToPath(new URL('../apps/api/', import.meta.url));
const next = createRequire(new URL('../apps/web/package.json', import.meta.url)).resolve('next/dist/bin/next');
const dev = mode.startsWith('dev');
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}
function launch(cwd, args, env = {}) {
  const proc = spawn(process.execPath, args, {cwd, stdio: 'inherit', env: {...process.env, ...env}});
  children.add(proc);
  proc.once('error', () => stop(1));
  proc.once('exit', (code) => {children.delete(proc); stop(code ?? 1);});
}
process.once('SIGINT', () => stop(130));
process.once('SIGTERM', () => stop(143));
if (mode === 'dev') launch(api, ['src/local.ts']);
launch(web, dev ? [next, 'dev', '--hostname', '127.0.0.1', '--port', '3000'] : [next, 'build'], {
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_LOCAL_DEMO: mode === 'build' ? 'false' : 'true',
});
