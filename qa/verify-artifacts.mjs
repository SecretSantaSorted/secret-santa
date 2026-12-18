// Offline post-build check: npm run build, synth the CDK stack, then run
// node qa/verify-artifacts.mjs. Never loads credentials or calls AWS.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../apps/web/out', import.meta.url));
const assembly = fileURLToPath(new URL('../infra/cdk.out', import.meta.url));
const template = join(assembly, 'SecretSantaSolved.template.json');
const read = path => readFileSync(path, 'utf8');

function verifyWeb() {
  assert.ok(existsSync(join(out, 'index.html')), 'First generate a cloud-safe export: npm run build');
  const files = new Set();
  for (const path of ['index.html', 'exchange/index.html']) {
    const html = read(join(out, path));
    assert.ok(html.includes('<title>'), path + ' has no title');
    assert.ok(!html.includes('/exchange/?demo=1'), 'Local demo export detected. Run npm run build.');
    const base = new URL(path, 'https://local.invalid/');
    for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      const link = new URL(match[1].replaceAll('&amp;', '&'), base);
      if (link.protocol === 'data:') continue;
      assert.equal(link.origin, base.origin, 'Unexpected third-party dependency in exported HTML');
      const path = decodeURIComponent(link.pathname);
      const file = normalize(join(out, path, path.endsWith('/') ? 'index.html' : ''));
      assert.ok(file.startsWith(out + sep) && existsSync(file) && statSync(file).size > 0, 'Missing export asset: ' + path);
      files.add(file);
    }
  }
  const chunks = readdirSync(out, { recursive: true }).filter(path => path.endsWith('.js'));
  assert.ok(chunks.length, 'Missing browser JavaScript');
  for (const chunk of chunks) {
    const script = read(join(out, chunk));
    assert.ok(!script.includes('Invalid draw input.') && !script.includes('@santa/solver') &&
      !script.includes('inviteDigest'), 'Unexpected server-only logic in a browser chunk');
  }
  console.log('Verified both exported pages, ' + files.size + ' local assets/links and ' + chunks.length + ' JS chunks.');
}

function verifyAws() {
  assert.ok(existsSync(template), 'First synthesize SecretSantaSolved as shown in the README');
  const stack = JSON.parse(read(template));
  const find = type => Object.values(stack.Resources).filter(resource => resource.Type === type);
  const only = type => {
    const rows = find(type);
    assert.equal(rows.length, 1, 'Expected exactly one ' + type);
    return rows[0];
  };
  const origin = stack.Outputs.WebOrigin.Value;
  const client = only('AWS::Cognito::UserPoolClient').Properties;
  assert.deepEqual(client.CallbackURLs, [origin + '/exchange/']);
  assert.deepEqual(client.LogoutURLs, client.CallbackURLs);
  assert.deepEqual(only('AWS::ApiGatewayV2::Api').Properties.CorsConfiguration.AllowOrigins, [origin]);
  const routes = find('AWS::ApiGatewayV2::Route').map(r => r.Properties);
  assert.deepEqual(routes.map(route => route.RouteKey).sort(), ['GET /api/{proxy+}', 'POST /api/{proxy+}']);
  for (const route of routes) {
    assert.equal(route.AuthorizationType, 'JWT');
    assert.ok(route.AuthorizationScopes?.includes('openid'));
  }
  const fn = only('AWS::Lambda::Function');
  assert.equal(fn.Properties.Handler, 'index.handler');
  const asset = fn.Metadata?.['aws:asset:path'] ??
    'asset.' + String(fn.Properties.Code.S3Key).replace(/\.zip$/, '');
  assert.match(asset, /^asset\.[a-f0-9]{64}$/);
  const folder = join(assembly, asset);
  assert.deepEqual(readdirSync(folder).sort(), ['index.js', 'package.json']);
  const code = read(join(folder, 'index.js'));
  assert.ok(code.includes('ASSIGNMENT_CHANGED') && code.includes('NO_REPAIR'), 'Missing production exchange logic');
  assert.ok(!/\/api\/local\/(register|demo|login|logout)/.test(code), 'A local authentication route entered the Lambda');
  console.log('Verified callback, logout, CORS, JWT routing and the exact Lambda asset referenced by the CDK template.');
}

const mode = process.argv[2] ?? '--all';
assert.ok(['--all', '--web', '--aws'].includes(mode), 'Use --web, --aws or --all');
if (mode !== '--aws') verifyWeb();
if (mode !== '--web') verifyAws();
