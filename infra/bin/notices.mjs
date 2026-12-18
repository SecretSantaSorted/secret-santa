// Regenerate bundled browser notices locally after updating dependencies.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const names = [
  'next', 'react', 'react-dom', 'scheduler', 'lucide-react',
  '@fontsource-variable/fraunces', '@fontsource-variable/dm-sans',
  'styled-jsx', '@swc/helpers',
];
const notices = new Map();
for (const name of names) {
  const path = web.resolve(name + '/package.json');
  const info = JSON.parse(readFileSync(path, 'utf8'));
  const file = readdirSync(dirname(path)).find(file => /^license(\.md|\.txt)?$/i.test(file));
  if (!file) throw new Error('Missing license for ' + name);
  const license = readFileSync(join(dirname(path), file), 'utf8').trim();
  const label = name + '@' + info.version + ' (' + info.license + ')';
  if (!notices.has(license)) notices.set(license, []);
  notices.get(license).push(label);
}
const sections = ['Secret Santa, Solved | Third-party notices'];
for (const [license, labels] of notices) sections.push(labels.join('\n') + '\n\n' + license);
writeFileSync(new URL('../../apps/web/public/third-party-notices.txt', import.meta.url),
  sections.join('\n\n==============================================================\n\n') + '\n');
