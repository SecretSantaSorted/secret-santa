// Produces a release locally. Does NOT sign in to AWS, deploy or upload.
import { execFileSync } from 'node:child_process';
import { accessSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicSettings, releaseHeaders } from '../lib/release.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const outputFile = join(root, 'infra/cdk.out/outputs.json');
const outputs = JSON.parse(readFileSync(outputFile, 'utf8'));
const settings = publicSettings(outputs);
execFileSync(process.execPath, [join(root, 'scripts/web.mjs'), 'build'], {
  cwd: root, env: { ...process.env, ...settings }, stdio: 'inherit',
});
const out = join(root, 'apps/web/out');
accessSync(join(out, 'index.html'));
accessSync(join(out, 'exchange/index.html'));
const policy = releaseHeaders(readFileSync(join(root, 'customHttp.yml'), 'utf8'), out, settings);
const dist = join(root, 'infra/dist');
mkdirSync(dist, { recursive: true });
const staging = mkdtempSync(join(dist, 'release-'));
try {
  // Always create a brand-new archive: zip would otherwise retain deleted files.
  const archive = join(staging, 'site.zip');
  writeFileSync(join(staging, 'customHttp.yml'), policy);
  execFileSync('zip', ['-q', '-X', '-r', archive, '.'], { cwd: out });
  execFileSync('zip', ['-q', '-X', archive, 'customHttp.yml'], { cwd: staging });
  renameSync(archive, join(dist, 'site.zip'));
  renameSync(join(staging, 'customHttp.yml'), join(dist, 'customHttp.yml'));
} finally {
  rmSync(staging, { recursive: true, force: true });
}
console.log('Ready locally: infra/dist/site.zip and infra/dist/customHttp.yml for ' + outputs.SecretSantaSolved.WebOrigin + '.');
console.log('No upload has been made. Apply the matching headers before publishing the static release.');
