import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { publicSettings, releaseHeaders } from '../lib/release.mjs';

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
