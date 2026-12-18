/**
 * No AWS calls or credentials. Exercise the real command constructors with a
 * scripted document client; the infra integration script covers DynamoDB Local.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BatchGetCommand, GetCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { DynamoStore } from '../src/dynamo.ts';
import { handler, principal } from '../src/lambda.ts';
import type { GatewayEvent } from '../src/lambda.ts';
import { create, join, removeMember, rotateInvite } from '../src/model.ts';
import type { State } from '../src/model.ts';
import { DAY } from '../src/validation.ts';
import { Problem } from '../src/errors.ts';

const at = Date.now();
const clientId = 'testclient';
const issuer = 'https://pool.example.test/fake';
const subject = '88888888-1111-4444-8888-000000000000';
const claims = {
  iss:issuer, client_id:clientId, token_use:'access', sub:subject,
  scope:'openid email profile', exp:String(Math.floor(at / 1000) + 600),
};
function event(overrides: Record<string,unknown> = {}): GatewayEvent {
  return {
    version:'2.0', rawPath:'/api/session',
    requestContext:{
      http:{method:'GET'}, authorizer:{jwt:{claims:{...claims, ...overrides}, scopes:['openid','email','profile']}},
    },
  };
}
function fakeStore(send: (command: unknown) => unknown) {
  return new DynamoStore('fixture', {send} as unknown as DynamoDBDocumentClient);
}
function room(host = subject) {
  const state = create(host,{
    name:'Demo',displayName:'Host',budget:15,currency:'EUR',
    deadline:new Date(at + DAY * 3).toISOString().slice(0,10),timezone:'Europe/Berlin',
  },at);
  return state;
}
function item(s: State) {
  return {pk:'EX#' + s.id,sk:'STATE',version:s.version,expiresAt:s.expiresAt,payload:JSON.stringify(s)};
}

test('Lambda accepts only scoped Cognito access claims bound to the configured issuer, client and expiry', async () => {
  process.env.COGNITO_CLIENT_ID = clientId;
  process.env.COGNITO_ISSUER = issuer;
  process.env.TABLE_NAME = 'fixture';
  assert.equal(principal(event()),subject);
  const valid = await handler(event());
  assert.equal(valid.statusCode,200);
  assert.deepEqual(JSON.parse(valid.body),{mode:'aws'});
  for (const fields of [
    {token_use:'id'}, {scope:'email profile'}, {client_id:'other'}, {iss:'other'},
    {sub:''}, {exp:0}, {exp:'invalid'},
  ]) {
    const denied = await handler(event(fields));
    assert.equal(denied.statusCode,401);
    assert.equal(JSON.parse(denied.body).code,'UNAUTHORIZED');
  }
  const noIssuer = event();
  delete process.env.COGNITO_ISSUER;
  assert.equal((await handler(noIssuer)).statusCode,401);
  process.env.COGNITO_ISSUER = issuer;
  assert.equal((await handler({})).statusCode,401);
  const demo = await handler({...event(),rawPath:'/api/local/demo'});
  assert.equal(demo.statusCode,404);
  assert.ok(!demo.body.includes(subject));
});

test('DynamoDB updates exchange and only added/removed membership pointers in one conditional transaction', async () => {
  const sent: TransactWriteCommand[] = [];
  const store = fakeStore(command => {
    assert.ok(command instanceof TransactWriteCommand);
    sent.push(command);
    return {};
  });
  const first = room();
  const invite = rotateInvite(first,at);
  await store.commit(undefined,first);
  const created = sent[0].input.TransactItems!;
  assert.equal(created.length,2);
  assert.equal(created[0].Put?.ConditionExpression,'attribute_not_exists(pk)');
  assert.deepEqual(created[0].Put?.Item,item(first));
  assert.deepEqual(created[1].Put?.Item,{pk:'USER#' + subject,sk:'EX#' + first.id,expiresAt:first.expiresAt});
  assert.doesNotMatch(JSON.stringify(created[1]),/payload|assignments|displayName|wishlist/);
  assert.ok(!JSON.stringify(created).includes(invite));

  const second = structuredClone(first);
  join(second,'new-subject',invite,{displayName:'Guest'},at);
  second.version++;
  await store.commit(first,second);
  const added = sent[1].input.TransactItems!;
  assert.equal(added.length,2);
  assert.match(added[0].Put!.ConditionExpression!,/revision.*expiresAt/);
  assert.equal(added[0].Put?.ExpressionAttributeValues?.[':revision'],first.version);
  assert.equal(added[1].Put?.Item?.pk,'USER#new-subject');

  const third = structuredClone(second);
  removeMember(third,third.members[1],at);
  third.version++;
  await store.commit(second,third);
  const removed = sent[2].input.TransactItems!;
  assert.equal(removed.length,2);
  assert.equal(removed[1].Delete?.Key?.pk,'USER#new-subject');
  await store.commit(third,undefined);
  const deleted = sent[3].input.TransactItems!;
  assert.equal(deleted.length,2);
  assert.equal(deleted[0].Delete?.ExpressionAttributeValues?.[':revision'],third.version);
  assert.equal(deleted[1].Delete?.Key?.pk,'USER#' + subject);
});

test('DynamoDB list reads only the owner partition and revalidates memberships, expiry and partial batches', async () => {
  const own = room();
  const stale = room('another-subject');
  const expired = room();
  expired.expiresAt = Math.floor(at / 1000) - 1;
  let tries = 0;
  const store = fakeStore(command => {
    if (command instanceof QueryCommand) {
      assert.equal(command.input.ExpressionAttributeValues?.[':user'],'USER#' + subject);
      assert.equal(command.input.ConsistentRead,true);
      return {
        Items:[own,stale,expired].map(s => ({sk:'EX#' + s.id})),
        LastEvaluatedKey:{sk:'EX#' + expired.id},
      };
    }
    assert.ok(command instanceof BatchGetCommand);
    assert.equal(command.input.RequestItems?.fixture.ConsistentRead,true);
    tries++;
    if (tries === 1) return {
      Responses:{fixture:[item(expired),item(stale)]},
      UnprocessedKeys:{fixture:{Keys:[{pk:'EX#' + own.id,sk:'STATE'}]}},
    };
    assert.equal(command.input.RequestItems?.fixture.Keys?.length,1);
    return {Responses:{fixture:[item(own)]}};
  });
  assert.deepEqual(await store.list(subject),{states:[own],nextCursor:expired.id});
  assert.equal(tries,2);
  const expiredGet = fakeStore(command => {
    assert.ok(command instanceof GetCommand);
    assert.equal(command.input.ConsistentRead,true);
    return {Item:item(expired)};
  });
  assert.equal(await expiredGet.read(expired.id),undefined);
});

test('DynamoDB conditional conflict is reported as a resolvable stale revision, without raw diagnostics', async () => {
  const store = fakeStore(() => {
    throw Object.assign(new Error('private diagnostic'), {
      name:'TransactionCanceledException',CancellationReasons:[{Code:'ConditionalCheckFailed'}],
    });
  });
  const current = room();
  await assert.rejects(() => store.commit(current,undefined), (err:unknown) =>
    err instanceof Problem && err.status === 409 && err.code === 'VERSION_CONFLICT' && !err.message.includes('diagnostic'));
});
