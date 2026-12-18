/**
 * Run the exact Node artifact referenced in the last CDK synthesis.
 * This standalone test uses synthetic gateway events, not signed identities.
 * Optional --dynamo-local exercises the AWS SDK against loopback only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { devNull } from 'node:os';

if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--dynamo-local')) {
  throw new Error('Usage: node infra/bin/smoke.mjs [--dynamo-local]');
}
const runDb = process.argv[2] === '--dynamo-local';
const endpoint = 'http://127.0.0.1:8000';
const table = 'SantaSmoke' + randomUUID().replaceAll('-', '');
const issuer = 'https://issuer.example.invalid/us-east-1_synthetic';
const client = 'syntheticpublicclient';
const template = JSON.parse(readFileSync(new URL('../cdk.out/SecretSantaSolved.template.json', import.meta.url), 'utf8'));
const lambda = Object.values(template.Resources).find(row => row.Type === 'AWS::Lambda::Function');
const id = lambda?.Properties?.Code?.S3Key?.match(/^([0-9a-f]{64})\.zip$/)?.[1];
assert.ok(id, 'Cannot find the Lambda asset. Run CDK synth first.');

// Ignore all ambient AWS profile/endpoint configuration in this child process.
for (const key of Object.keys(process.env)) if (key.startsWith('AWS_')) delete process.env[key];
Object.assign(process.env, {
  AWS_CONFIG_FILE: devNull, AWS_SHARED_CREDENTIALS_FILE: devNull,
  AWS_ACCESS_KEY_ID: 'localonly', AWS_SECRET_ACCESS_KEY: 'localonly',
  AWS_REGION: 'us-east-1', AWS_EC2_METADATA_DISABLED: 'true', AWS_MAX_ATTEMPTS: '1',
  AWS_ENDPOINT_URL: endpoint, AWS_ENDPOINT_URL_DYNAMODB: endpoint,
  TABLE_NAME: table, COGNITO_ISSUER: issuer, COGNITO_CLIENT_ID: client,
});

const artifact = new URL('../cdk.out/asset.' + id + '/index.js', import.meta.url);
const { handler } = await import(artifact);
assert.equal(typeof handler, 'function');
const people = Array.from({ length: 5 }, () => randomUUID());
const host = people[0];

async function invoke(subject, path, body, status = 200, tokenUse = 'access') {
  const result = await handler({
    version: '2.0', rawPath: path, isBase64Encoded: false,
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    requestContext: {
      http: { method: body ? 'POST' : 'GET' },
      authorizer: subject ? { jwt: { scopes: ['openid'], claims: {
        sub: subject, token_use: tokenUse, client_id: client, iss: issuer,
        exp: String(Math.floor(Date.now() / 1000) + 600), scope: 'openid',
      } } } : undefined,
    },
  });
  const data = JSON.parse(result.body);
  assert.equal(result.statusCode, status, 'Unexpected status: ' + result.statusCode + ' ' + (data.code ?? ''));
  assert.match(result.headers['cache-control'], /no-store/);
  assert.doesNotMatch(result.body, /"assignments"|"inviteDigest"|"subject"/);
  return data;
}
await invoke(null, '/api/session', undefined, 401);
await invoke(host, '/api/session', undefined, 401, 'id');
await invoke(host, '/api/local/demo', {}, 404);
assert.equal((await invoke(host, '/api/session')).mode, 'aws');
console.log('PASS: packaged handler loaded; synthetic access accepted, missing/ID claims and demo route denied.');
console.log('Synthetic claims only. This does not test Cognito, API Gateway signatures, IAM or cloud deployment.');

async function roundTrip() {
  const deadline = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const { exchange, invite } = await invoke(host, '/api/exchanges', {
    displayName: 'Player 0', name: 'Five city test', budget: 750,
    currency: 'INR', deadline, timezone: 'Asia/Kolkata',
  });
  const path = '/api/exchanges/' + exchange.id;
  for (let i = 1; i < people.length; i++) {
    await invoke(people[i], '/api/join', { invite, displayName: 'Player ' + i });
  }
  const read = async () => (await invoke(host, path)).exchange;
  const act = async (sub, action, fields = {}, status = 200) =>
    invoke(sub, path + '/' + action, { version: (await read()).version, ...fields }, status);
  assert.equal((await invoke(people[2], '/api/exchanges')).exchanges.length, 1);
  await invoke(host, path + '/draw', { version: exchange.version }, 409);
  const roster = (await read()).members;
  await act(host, 'exclusions', { exclusions: [[roster[0].id, roster[1].id]] });
  await act(host, 'draw');
  const { recipient, exchange: opened } = await act(host, 'reveal');
  const target = roster.find(m => m.displayName === recipient.displayName);
  assert.ok(target && target.id !== roster[0].id && target.id !== roster[1].id);
  const departing = people[Number(target.displayName.slice('Player '.length))];
  const selection = { memberId: target.id };
  const lock = { assignmentVersion: opened.me.assignmentVersion };
  await act(host, 'lock', { ...lock, locked: true });
  assert.equal((await act(host, 'preview-remove', selection, 409)).code, 'CONSENT_REQUIRED');
  await act(departing, 'withdrawal', { leaving: true });
  assert.equal((await act(host, 'preview-remove', selection, 409)).code, 'NO_REPAIR');
  await act(host, 'lock', { ...lock, locked: false });
  const preview = await act(host, 'preview-remove', selection);
  assert.equal(preview.exchange.count, 5);
  assert.equal(preview.repair.kept + preview.repair.changed, 4);
  const fixed = await act(host, 'remove', selection);
  assert.equal(fixed.exchange.count, 4);
  assert.deepEqual(fixed.repair, preview.repair);
  await invoke(departing, path, undefined, 404);
  assert.equal((await invoke(departing, '/api/exchanges')).exchanges.length, 0);
  await act(host, 'close');
  await act(host, 'delete');
  assert.equal((await invoke(host, '/api/exchanges')).exchanges.length, 0);
  console.log('PASS: DynamoDB Local + bundled AWS SDK: transaction, membership query, stale write, draw, consent, protected gift refusal, repair and cleanup.');
}

if (runDb) {
  // Load the same pinned client dependency as the API workspace.
  const { DynamoDBClient, CreateTableCommand, DeleteTableCommand } =
    createRequire(new URL('../../apps/api/package.json', import.meta.url))('@aws-sdk/client-dynamodb');
  const ddb = new DynamoDBClient({ endpoint });
  let created = false;
  try {
    await ddb.send(new CreateTableCommand({
      TableName: table, BillingMode: 'PAY_PER_REQUEST',
      KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
      AttributeDefinitions: ['pk', 'sk'].map(AttributeName => ({ AttributeName, AttributeType: 'S' })),
    }));
    created = true;
    await roundTrip();
  } catch (error) {
    if (error?.code === 'ECONNREFUSED') {
      throw new Error('Start DynamoDB Local on 127.0.0.1:8000 as described in docs/aws.md.');
    }
    throw error;
  } finally {
    try {
      if (created) await ddb.send(new DeleteTableCommand({ TableName: table }));
    } finally { ddb.destroy(); }
  }
}
