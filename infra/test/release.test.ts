import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { publicSettings, releaseHeaders } from '../lib/release.mjs';
import { writeZipArchive } from '../lib/zip.mjs';

const stack = {
  ApiUrl: 'https://abc1234.execute-api.ap-south-1.amazonaws.com',
  CognitoDomain: 'https://test-prefix.auth.ap-south-1.amazoncognito.com',
  WebOrigin: 'https://main.example.com',
  CognitoClientId: 'synthetic',
  TableName: 'not-public',
};
const settings = publicSettings({ SecretSantaSolved: stack });
const template = readFileSync(new URL('../../customHttp.yml', import.meta.url), 'utf8');

test('a release exposes only public settings and rejects insecure or missing configuration', () => {
  assert.deepEqual(Object.values(settings).sort(), [stack.ApiUrl, stack.CognitoDomain, stack.CognitoClientId].sort());
  assert.throws(() => publicSettings({}));
  for (const ApiUrl of ['http://localhost:8787', 'https://example.com/api', stack.ApiUrl + '/path']) {
    assert.throws(() => publicSettings({ SecretSantaSolved: { ...stack, ApiUrl } }));
  }
});

test('manual releases use exact API and Cognito hosts, hashes, and no inline script wildcard', () => {
  const dir = mkdtempSync(join(tmpdir(), 'santa-headers-'));
  try {
    const script = 'self.__next_f.push(["demo"])';
    const hash = createHash('sha256').update(script).digest('base64');
    writeFileSync(join(dir, 'index.html'), '<script src="/app.js"></script><script>' + script + '</script>');
    const headers = releaseHeaders(template, dir, settings);
    assert.ok(headers.includes("script-src 'self' 'sha256-" + hash + "';"));
    assert.ok(headers.includes("connect-src 'self' " + stack.ApiUrl + ' ' + stack.CognitoDomain + ';'));
    assert.ok(!headers.includes("script-src 'self' 'unsafe-inline'"));
    writeFileSync(join(dir, '.env'), 'synthetic=true');
    assert.throws(() => releaseHeaders(template, dir, settings), /Unexpected file/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cross-platform zip writer writes POSIX paths and valid central directory headers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'santa-zip-'));
  try {
    const site = join(dir, 'site');
    const nested = join(site, 'exchange');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(site, 'index.html'), '<h1>Secret Santa</h1>');
    writeFileSync(join(nested, 'index.html'), '<h1>Exchange</h1>');
    const header = join(dir, 'customHttp.yml');
    writeFileSync(header, 'customHeaders: []\n');
    const out = join(dir, 'site.zip');
    writeZipArchive(out, [{ dir: site }, { file: header, name: 'customHttp.yml' }]);
    const bytes = readFileSync(out);
    assert.equal(bytes.readUInt32LE(0), 0x04034b50);
    assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50);
    assert.equal(bytes.readUInt16LE(bytes.length - 12), 3);
    assert.ok(bytes.includes(Buffer.from('customHttp.yml')));
    assert.ok(bytes.includes(Buffer.from('exchange/index.html')));
    assert.ok(!bytes.includes(Buffer.from('exchange\\index.html')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
