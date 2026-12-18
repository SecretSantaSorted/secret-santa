import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ExchangeResponse } from '@santa/contracts';
import { demo } from '../src/demo.ts';
import { Problem } from '../src/errors.ts';
import { authenticated, failure } from '../src/http.ts';
import {
  active, create, draw, join, memberFor, removeMember, rotateInvite, update, view,
} from '../src/model.ts';
import { exchangeApi } from '../src/service.ts';
import { MemoryStore, PAGE_SIZE } from '../src/store.ts';
import {
  DAY, dateSettings, exclusions, giftAmount, localDay, MAX_BODY, parseBody, wishes,
} from '../src/validation.ts';
import type { Fields } from '../src/validation.ts';

const now = Date.now();
const settings = {
  name:'Winter Book Club', displayName:'Organizer', deadline:new Date(now + DAY * 4).toISOString().slice(0,10),
  budget:1500, currency:'INR', timezone:'Asia/Kolkata',
};
const issue = (code: string) => (err: unknown) => err instanceof Problem && err.code === code;

function group(n: number, playing = false) {
  const state = create('owner', {...settings, participating:playing}, now);
  const invite = rotateInvite(state, now);
  for (let i = 0; i < n; i++) join(state,'guest' + i,invite,{displayName:'Person ' + i},now);
  return {state,invite};
}

async function fixture() {
  const store = new MemoryStore();
  const id = await demo(store,'player');
  const read = async () => (await store.read(id))!;
  async function act(action: string, fields: Fields = {}) {
    const state = await read();
    return await exchangeApi(store, 'player', {
      method:'POST', path:'/api/exchanges/' + id + '/' + action, body:{version:state.version, ...fields},
    }) as ExchangeResponse;
  }
  const dev = (await read()).members.find(m => m.displayName === 'Dev')!;
  return {store, id, read, act, dev};
}

test('calendar-day validation respects both sides of UTC and rejects rollover dates', () => {
  const instant = Date.parse('2028-02-29T10:30:00Z');
  assert.equal(localDay('Pacific/Kiritimati', instant), '2028-03-01');
  assert.equal(localDay('Pacific/Pago_Pago', instant), '2028-02-28');
  const date = (deadline: string, timezone = 'UTC') => dateSettings({deadline,timezone},instant);
  assert.equal(date('2028-02-29').expiresAt, Date.parse('2028-05-29T00:00:00Z') / 1000);
  assert.equal(date('2029-03-01').deadline, '2029-03-01');
  assert.throws(() => date('2029-03-02'), issue('BAD_REQUEST'));
  assert.throws(() => date('2028-02-29','Pacific/Kiritimati'), issue('BAD_REQUEST'));
  assert.throws(() => date('2028-02-30'), issue('BAD_REQUEST'));
  assert.throws(() => date('2028-02-29','Unknown/City'), issue('BAD_REQUEST'));
});

test('budgets, URL scheme and length are validated before any write', () => {
  assert.deepEqual(giftAmount(19.99, 'usd'), {budget:19.99,currency:'USD'});
  assert.deepEqual(giftAmount(1500, 'JPY'), {budget:1500,currency:'JPY'});
  for (const [amount, symbol] of [[0, 'INR'], [5.01, 'JPY'], [10.009, 'USD'], [NaN, 'INR'], [10, 'ZZZ']]) {
    assert.throws(() => giftAmount(amount, symbol), issue('BAD_REQUEST'));
  }
  const title = 'A ceramic cup';
  assert.deepEqual(wishes([{title}]), [{title, note:'', url:''}]);
  for (const url of ['http://example.org', 'missing scheme', 'https://guest@example.org']) {
    assert.throws(() => wishes([{title,url}]), issue('BAD_REQUEST'));
  }
  assert.throws(() => wishes(Array(6).fill({title})), issue('BAD_REQUEST'));
  assert.throws(() => wishes([{title, note:'x'.repeat(161)}]), issue('BAD_REQUEST'));
  assert.throws(() => parseBody(' '.repeat(MAX_BODY+1),'application/json'), issue('TOO_LARGE'));
  assert.throws(() => parseBody('{}','text/plain'), issue('JSON_REQUIRED'));
  assert.throws(() => parseBody('null','application/json'), issue('BAD_REQUEST'));
});

test('host-only account does not consume a participant slot; admission is bounded and retry-safe', () => {
  const {state,invite} = group(30);
  assert.equal(state.members.length,31);
  assert.equal(active(state).length,30);
  assert.ok(!JSON.stringify(state).includes(invite));
  assert.equal(join(state,'guest0',invite,{displayName:'Ignored'},now),false);
  assert.throws(() => join(state,'extra',invite,{displayName:'Overflow'},now), issue('FULL'));
  assert.equal(memberFor(state,'guest0').displayName,'Person 0');
  assert.throws(() => update(state,state.members[0],{wishlist:[]},now),issue('FORBIDDEN'));
  const ids = active(state).map(p => p.id);
  const pairs = [[ids[0],ids[1]],[ids[1],ids[0]]];
  assert.throws(() => exclusions(pairs, new Set(ids)), issue('BAD_REQUEST'));
  draw(state,now);
  assert.equal(new Set(Object.values(state.assignments)).size,30);
  assert.ok(!Object.hasOwn(state.assignments,state.members[0].id));
  assert.equal(state.inviteDigest,null);
});

test('a removed participant’s blocks, membership, wishlist and references disappear before the next draw', () => {
  const {state} = group(4);
  const [a,b,c] = active(state);
  update(state, a, {blocked:[b.id,c.id]}, now);
  update(state, b, {wishlist:[{title:'Moonlight'}]}, now);
  state.exclusions = [[b.id,c.id]];
  removeMember(state,b,now);
  assert.deepEqual(state.exclusions,[]);
  assert.deepEqual(a.blocked,[c.id]);
  assert.ok(!JSON.stringify(state).includes(b.id));
  assert.ok(!JSON.stringify(state).includes('Moonlight'));
  assert.throws(() => memberFor(state,b.subject), issue('NOT_FOUND'));
  draw(state,now);
  assert.notEqual(state.assignments[a.id],c.id);
});

test('demo preview reveals only the original view and optimal totals, and leaves stored data untouched', async () => {
  const {read,act,dev} = await fixture();
  const original = await read();
  const preview = await act('preview-remove', {memberId:dev.id});
  assert.deepEqual(preview.repair,{changed:2,kept:3});
  assert.deepEqual(preview.exchange,view(original,original.members[0]));
  assert.deepEqual(await read(),original);
  assert.equal(Object.hasOwn(preview,'recipient'),false);
  const result = await act('remove',{memberId:dev.id});
  const after = await read();
  assert.deepEqual(result.repair,preview.repair);
  assert.equal(after.members.length,5);
  assert.equal(after.members[0].assignmentVersion,2);
  assert.equal(after.members[0].opened,false);
  const purchased = original.members.find(m => m.locked)!;
  assert.equal(after.assignments[purchased.id],original.assignments[purchased.id]);
  assert.equal((await read()).members.find(m => m.id === purchased.id)!.opened,true);
  const second = await act('reveal');
  assert.notEqual(second.recipient?.displayName,dev.displayName);
  await assert.rejects(() => act('lock',{assignmentVersion:1,locked:true}), issue('ASSIGNMENT_CHANGED'));
  assert.equal((await read()).members[0].locked,false);
});

test('one-time opening acknowledgment is revision-safe; locking during review invalidates a pending removal', async () => {
  const {read,act,dev} = await fixture();
  await assert.rejects(() => act('lock',{assignmentVersion:1,locked:true}), issue('FROZEN'));
  const first = await act('reveal');
  assert.equal(first.recipient?.displayName,'Dev');
  assert.deepEqual(await act('reveal'),first);
  const preview = await act('preview-remove',{memberId:dev.id});
  const purchased = await act('lock',{assignmentVersion:1,locked:true});
  assert.deepEqual(await act('lock',{assignmentVersion:1,locked:true}),purchased);
  const before = await read();
  await assert.rejects(() => act('remove',{memberId:dev.id,version:preview.exchange.version}),issue('VERSION_CONFLICT'));
  for (const name of ['preview-remove','remove']) {
    await assert.rejects(() => act(name,{memberId:dev.id}),issue('NO_REPAIR'));
  }
  assert.deepEqual(await read(),before);
  await act('lock',{assignmentVersion:1,locked:false});
  const changed = await act('remove',{memberId:dev.id});
  assert.equal(changed.exchange.me.opened,false);
});

test('non-member visibility, host role and roster identifiers are scoped to one exchange', async () => {
  const {store,id} = await fixture();
  const second = group(3).state;
  await store.commit(undefined,second);
  const path = '/api/exchanges/' + id;
  await assert.rejects(() => exchangeApi(store,'owner',{path,method:'GET',body:{}}),issue('NOT_FOUND'));
  const roster = (await store.read(id))!;
  const before = structuredClone(roster);
  const secondMember = active(second)[0];
  await assert.rejects(() => exchangeApi(store,'player',{
    path:path + '/remove', method:'POST', body:{version:roster.version,memberId:secondMember.id},
  }),issue('BAD_REQUEST'));
  assert.deepEqual(await store.read(id),before);
});

test('close erases private data and forbids revealing even previously opened assignments', async () => {
  const {read,act} = await fixture();
  await act('reveal');
  await act('close');
  const state = await read();
  assert.deepEqual(state.assignments,{});
  assert.deepEqual(state.exclusions,[]);
  assert.equal(state.inviteDigest,null);
  for (const m of state.members) {
    assert.deepEqual([m.wishlist,m.avoid,m.blocked,m.locked,m.opened,m.leaving],[[],'',[],false,false,false]);
  }
  await assert.rejects(() => act('reveal'),issue('FROZEN'));
  await assert.rejects(() => act('invite'),issue('FROZEN'));
  await act('delete');
  assert.equal(await read(),undefined);
});

test('list pagination is scoped, bounded and stable; no member, bearer or graph fields in summaries', async () => {
  const store = new MemoryStore();
  for (let i=0; i<PAGE_SIZE+1; i++) await store.commit(undefined,group(2).state);
  const first = await store.list('owner');
  assert.equal(first.states.length,PAGE_SIZE);
  assert.ok(first.nextCursor);
  const rest = await store.list('owner',first.nextCursor);
  assert.equal(rest.states.length,1);
  assert.ok(!first.states.some(s => s.id === rest.states[0].id));
  assert.deepEqual(await store.list('stranger'),{states:[]});
  const page = await authenticated(store,'owner',{path:'/api/exchanges',method:'GET'},'local');
  const result = JSON.parse(page.body);
  assert.equal(result.nextCursor,first.nextCursor);
  assert.equal(result.exchanges.length,PAGE_SIZE);
  assert.doesNotMatch(page.body,/"(invite|inviteDigest|members|assignments|subject|wishlist|blocked)":/);
});

test('expiration is enforced before physical cleanup and internal diagnostics are never serialized', async () => {
  const store = new MemoryStore();
  const state = group(3).state;
  state.expiresAt = Math.floor(now/1000)-1;
  await store.commit(undefined,state);
  assert.deepEqual(await store.list('owner'),{states:[]});
  assert.equal(await store.read(state.id),undefined);
  const err = failure(new Error('synthetic private diagnostics'));
  assert.equal(err.statusCode,500);
  assert.doesNotMatch(err.body,/diagnostics/);
  assert.match(err.headers['cache-control'],/no-store/);
});

test('pre-draw host removal revokes prior invitation, but preview does not rotate it', async () => {
  const store = new MemoryStore();
  const {state,invite} = group(3);
  const target = active(state)[1];
  await store.commit(undefined,state);
  const act = (name:string) => exchangeApi(store,'owner',{
    method:'POST',path:'/api/exchanges/' + state.id + '/' + name,
    body:{version:state.version,memberId:target.id},
  }) as Promise<ExchangeResponse>;
  assert.equal((await act('preview-remove')).invite,undefined);
  assert.deepEqual(await store.read(state.id), state);
  const result = await act('remove');
  assert.ok(result.invite && result.invite !== invite);
  const updated = (await store.read(state.id))!;
  assert.throws(() => join(updated,target.subject,invite,{displayName:'Another name'},now),issue('INVALID_INVITE'));
  assert.equal(join(updated,'new',result.invite,{displayName:'New member'},now),true);
});

test('host can leave gifting without transferring ownership or retaining access to the old recipient', async () => {
  const {act,read} = await fixture();
  const start = await read();
  const owner = start.members[0];
  await assert.rejects(() => act('stop-playing',{confirmed:false}),issue('BAD_REQUEST'));
  assert.deepEqual(await read(),start);
  await act('reveal');
  const result = await act('stop-playing',{confirmed:true});
  const after = await read();
  assert.equal(result.exchange.role,'host');
  assert.equal(result.exchange.participating,false);
  assert.equal(result.exchange.me.id,owner.id);
  assert.equal(result.exchange.count,5);
  assert.equal(result.exchange.members.length,6);
  assert.equal(result.exchange.me.assignmentVersion,0);
  assert.deepEqual(result.exchange.me.wishlist,[]);
  assert.equal(result.repair?.changed,1);
  assert.ok(!Object.keys(after.assignments).includes(owner.id));
  assert.ok(!Object.values(after.assignments).includes(owner.id));
  assert.equal(new Set(Object.values(after.assignments)).size,5);
  await assert.rejects(() => act('reveal'),issue('FORBIDDEN'));
  await assert.rejects(() => act('stop-playing',{confirmed:true}),issue('FROZEN'));
  await act('close');
  assert.equal((await read()).status,'closed');
});

test('voluntary organizer departure preserves incoming and outgoing purchase locks and the minimum roster', async () => {
  for (const scenario of ['incoming', 'outgoing', 'minimum']) {
    const store = new MemoryStore();
    const {state} = group(scenario === 'minimum' ? 2 : 4,true);
    draw(state,now);
    const host = state.members[0];
    if (scenario !== 'minimum') {
      const purchaser = scenario === 'outgoing' ? host : state.members.find(m => state.assignments[m.id] === host.id)!;
      purchaser.opened = true;
      purchaser.locked = true;
    }
    await store.commit(undefined,state);
    await assert.rejects(() => exchangeApi(store,host.subject,{
      method:'POST',path:'/api/exchanges/' + state.id + '/stop-playing',
      body:{version:state.version,confirmed:true},
    }),issue('NO_REPAIR'));
    assert.deepEqual(await store.read(state.id),state);
  }
});

test('before the draw an organizer may opt out while participants keep their usable invitation', async () => {
  const store = new MemoryStore();
  const {state,invite} = group(1,true);
  await store.commit(undefined,state);
  const reply = await exchangeApi(store,'owner',{
    method:'POST',path:'/api/exchanges/' + state.id + '/stop-playing',
    body:{version:state.version,confirmed:true},
  }) as ExchangeResponse;
  assert.equal(reply.repair,undefined);
  assert.equal(reply.exchange.count,1);
  assert.equal(reply.exchange.role,'host');
  assert.equal(reply.exchange.participating,false);
  const after = (await store.read(state.id))!;
  assert.ok(join(after,'another-person',invite,{displayName:'New participant'},now));
});
