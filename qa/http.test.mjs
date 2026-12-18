// Black-box contract tests: only HTTP responses, never the store or solver.
// No AWS configuration, external traffic, live users, or pre-existing ports.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createLocalServer } from '../apps/api/src/local.ts';

const people = ['Neel', 'Aria', 'Isha', 'Dev', 'Jo', 'Rani'];
const cities = ['Patna', 'Indore', 'Chennai', 'Pune', 'Guwahati', 'Bengaluru'];
const giftDay = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const settings = {
  name: 'Paper Stars', budget: 1200, currency: 'INR', deadline: giftDay,
  timezone: 'Asia/Kolkata', displayName: 'Host', city: 'Mumbai', participating: false,
};

async function fixture(t) {
  const server = createLocalServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function raw(path, token, body) {
    const res = await fetch(origin + '/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(10_000),
    });
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    assert.match(res.headers.get('cache-control') ?? '', /no-store/);
    return { status: res.status, data: await res.json() };
  }
  async function request(path, token, body, expectedError) {
    const { status, data } = await raw(path, token, body);
    if (expectedError) {
      assert.ok(status >= 400 && status < 500, path + ' must reject the action');
      assert.equal(data.code, expectedError, path + ': unexpected error code ' + data.code);
      assert.deepEqual(Object.keys(data).sort(), ['code', 'message']);
    } else {
      assert.ok(status >= 200 && status < 300, path + ': ' + (data.code ?? status));
    }
    return data;
  }
  function credentials() {
    return { email: randomBytes(9).toString('hex') + '@example.test',
      password: 'Example!' + randomBytes(12).toString('hex') };
  }
  async function account(user = credentials()) {
    const session = await request('local/register', null, user);
    assert.ok(session.token);
    return session.token;
  }
  async function group(size, { rotate = false, participating = false } = {}) {
    const host = await account();
    const first = await request('exchanges', host, { ...settings, participating });
    const path = 'exchanges/' + first.exchange.id;
    const read = async (token = host) => {
      const view = await request(path, token);
      assert.deepEqual(Object.keys(view), ['exchange']);
      return view.exchange;
    };
    const act = async (token, action, fields = {}, error) => {
      const { version } = await read(token);
      return request(path + '/' + action, token, { version, ...fields }, error);
    };
    let invite = first.invite;
    assert.ok(invite);
    if (rotate) {
      const renewed = await act(host, 'invite');
      assert.ok(renewed.invite && renewed.invite !== first.invite);
      invite = renewed.invite;
    }
    const players = [];
    for (let i = 0; i < size; i++) {
      const token = await account();
      const displayName = people[i];
      const city = cities[i];
      if (rotate && i === 0) {
        await request('join', token, { invite: first.invite, displayName, city }, 'INVALID_INVITE');
      }
      const { exchange, invite: leaked } = await request('join', token, { invite, displayName, city });
      assert.equal(exchange.role, 'member');
      assert.equal(exchange.me.role, 'member');
      assert.equal(exchange.participating, true);
      assert.equal(leaked, undefined);
      players.push({ id: exchange.me.id, token, displayName, city });
    }
    return { host, players, read, act, invite, path };
  }
  return { request, raw, credentials, account, group };
}

function noPrivateDetails(value) {
  const serialized = JSON.stringify(value);
  assert.ok(!/private-wish-|private-avoid-|@example\.test|"(assignments|recipient|pairs|subject|token|invite)"\s*:/.test(serialized),
    'a general view must not expose private fields');
}

test('sign-in, logout, rotated invitation, and host/member permissions are scoped to each exchange', async t => {
  const { request, credentials, account, group } = await fixture(t);
  await request('session', null, undefined, 'UNAUTHORIZED');
  const login = credentials();
  const initial = await account(login);
  assert.equal((await request('session', initial)).mode, 'local');
  await request('local/logout', initial, {});
  await request('session', initial, undefined, 'UNAUTHORIZED');
  const outsider = (await request('local/login', null, login)).token;
  const { host, players, read, act, path, invite } = await group(3, { rotate: true });
  await request(path, null, undefined, 'UNAUTHORIZED');
  await request(path, outsider, undefined, 'NOT_FOUND');
  assert.deepEqual((await request('exchanges', outsider)).exchanges, []);
  const state = await read();
  assert.equal(state.role, 'host');
  assert.equal(state.participating, false);
  assert.equal(state.count, 3);
  assert.equal(state.budget, settings.budget);
  assert.equal(state.deadline, giftDay);
  assert.equal(state.timezone, settings.timezone);
  const member = players[0].token;
  const mine = await read(member);
  const rerun = await request('join', member, { invite, displayName: people[0], city: cities[0] });
  assert.equal(rerun.exchange.role, 'member');
  assert.equal(rerun.exchange.version, mine.version);
  assert.equal(mine.exclusions, undefined);
  noPrivateDetails(mine);
  for (const [action, fields] of [
    ['draw', {}], ['exclusions', { exclusions: [] }], ['invite', {}],
    ['preview-remove', { memberId: players[1].id }], ['remove', { memberId: players[1].id }],
    ['close', {}], ['delete', {}],
  ]) {
    await act(member, action, fields, 'FORBIDDEN');
  }
  assert.deepEqual(await read(), state);

  const third = players[2];
  const removed = await act(host, 'remove', { memberId: third.id });
  assert.ok(removed.invite && removed.invite !== invite);
  assert.equal(removed.exchange.count, 2);
  await request(path, third.token, undefined, 'NOT_FOUND');
  await request('join', third.token, { invite, displayName: third.displayName }, 'INVALID_INVITE');
  const rejoined = await request('join', third.token, {
    invite: removed.invite, displayName: third.displayName, city: third.city,
  });
  assert.notEqual(rejoined.exchange.me.id, third.id);
  assert.equal(rejoined.exchange.role, 'member');
  await act(host, 'draw');
  await act(host, 'reveal', {}, 'FORBIDDEN');
  await request('join', outsider, { invite: removed.invite, displayName: 'Kai' }, 'INVALID_INVITE');
  noPrivateDetails(await read());
});

test('conflicting simultaneous saves commit only once; stale actions cannot overwrite the winner', async t => {
  const { raw, request, group } = await fixture(t);
  const { players, read, path } = await group(3);
  const { token } = players[0];
  const { version } = await read(token);
  const changes = ['Pune', 'Surat'].map(city => ({ city, version }));
  const res = await Promise.all(changes.map(change => raw(path + '/profile', token, change)));
  const winner = res.findIndex(({ status }) => status === 200);
  assert.notEqual(winner, -1);
  assert.equal(res[1 - winner].status, 409);
  assert.equal(res[1 - winner].data.code, 'VERSION_CONFLICT');
  const committed = await read(token);
  assert.equal(committed.version, version + 1);
  assert.equal(committed.me.city, changes[winner].city);
  await request(path + '/profile', token, changes[1 - winner], 'VERSION_CONFLICT');
  assert.deepEqual(await read(token), committed);
});

test('infeasible exclusions refuse the entire draw and leave the exchange editable', async t => {
  const { group } = await fixture(t);
  const { host, players, read, act } = await group(3);
  await act(host, 'exclusions', { exclusions: [[players[0].id, players[1].id]] });
  const before = await read();
  noPrivateDetails(await act(host, 'draw', {}, 'NO_DRAW'));
  assert.deepEqual(await read(), before);
  assert.equal(before.status, 'open');
  await act(host, 'exclusions', { exclusions: [] });
  const drawn = (await act(host, 'draw')).exchange;
  assert.equal(drawn.status, 'drawn');
  await act(players[0].token, 'leave', {}, 'NO_REPAIR');
  assert.deepEqual(await read(), drawn, 'a departure cannot shrink a drawn group below three');
});

// Tiny independent oracle. The service may randomize ties, so compare the
// number of changed surviving givers, never one hand-picked permutation.
function optimum(active, allowed, prior, fixed) {
  const pending = new Set(active);
  let best = Infinity;
  function search(index, cost) {
    if (cost >= best) return;
    if (index === active.length) { best = cost; return; }
    const from = active[index];
    for (const to of active) {
      if (!pending.has(to) || !allowed(from, to) || (from === fixed && prior.get(from) !== to)) continue;
      pending.delete(to);
      search(index + 1, cost + Number(prior.get(from) !== to));
      pending.add(to);
    }
  }
  search(0, 0);
  return best;
}

function wishes(who) {
  return { wishlist: [{ title: 'private-wish-' + who.displayName,
    note: 'Gift wrap, please', url: 'https://example.org/wish/' + who.displayName }], avoid: 'private-avoid-' + who.displayName };
}

async function revealEach(players, act, allowed) {
  // Each request is authenticated independently. Only this fixture, not a
  // host or any one of its users, ever collects the permutation in memory.
  const pairs = new Map();
  for (const from of players) {
    const { recipient, exchange } = await act(from.token, 'reveal');
    assert.equal(exchange.me.opened, true);
    const to = players.find(person => person.displayName === recipient.displayName);
    assert.ok(to && allowed(from, to), 'the draw must respect all exclusions and forbid self-gifts');
    assert.deepEqual(recipient, { displayName: to.displayName, city: to.city, ...wishes(to) });
    assert.equal(JSON.stringify(exchange).includes('private-wish-' + to.displayName), false);
    pairs.set(from, to);
  }
  assert.equal(new Set(pairs.values()).size, players.length, 'every survivor receives exactly one gift');
  return pairs;
}

test('a dropout preserves purchases or fails atomically; feasible repair is provably minimum-change', async t => {
  const { request, group } = await fixture(t);
  const { host, players, read, act, path } = await group(6);
  const [first, second, third, fourth] = players;
  const allowed = (from, to) => from !== to && !(from === first && to === second)
    && !(from === third && to === fourth) && !(from === fourth && to === third);
  for (const player of players) {
    await act(player.token, 'profile', { ...wishes(player), blocked: player === first ? [second.id] : [] });
  }
  await act(host, 'exclusions', { exclusions: [[third.id, fourth.id]] });
  const beforeDraw = await read();
  noPrivateDetails(beforeDraw);
  assert.equal(beforeDraw.progress.wishlists, players.length);
  for (const viewer of players) {
    const { me, ...general } = await read(viewer.token);
    assert.deepEqual(me.wishlist, wishes(viewer).wishlist);
    assert.deepEqual(me.blocked, viewer === first ? [second.id] : []);
    for (const entry of general.members) {
      assert.deepEqual(Object.keys(entry).sort(), ['city', 'displayName', 'id', 'participating', 'role']);
    }
    noPrivateDetails(general);
    noPrivateDetails(await request('exchanges', viewer.token));
  }
  const initialDraw = await act(host, 'draw');
  noPrivateDetails(initialDraw);
  const duplicate = await request(path + '/draw', host, { version: beforeDraw.version });
  assert.equal(duplicate.exchange.version, initialDraw.exchange.version);
  await act(first.token, 'profile', { city: 'Goa' }, 'FROZEN');
  const prior = await revealEach(players, act, allowed);
  const departing = prior.get(first);
  const remove = { memberId: departing.id };
  const active = players.filter(p => p !== departing);
  const fixed = active.find(p => p !== first && prior.get(p) !== departing);
  const best = optimum(active, allowed, prior, fixed);
  assert.ok(Number.isFinite(best) && best > 0);
  const lock = async (player, locked) => act(player.token, 'lock', {
    locked, assignmentVersion: (await read(player.token)).me.assignmentVersion,
  });
  const pending = await read();
  for (const action of ['preview-remove', 'remove']) {
    await act(host, action, remove, 'CONSENT_REQUIRED');
  }
  assert.deepEqual(await read(), pending, 'a host cannot probe arbitrary post-draw departures');
  const setDeparture = async (who, leaving) => {
    const self = await act(who.token, 'withdrawal', { leaving });
    assert.equal(self.exchange.me.leaving, leaving);
    const hostView = await read();
    assert.equal(hostView.members.find(p => p.id === who.id).leaving, leaving);
    const peerView = await read(fixed.token);
    assert.ok(peerView.members.every(p => !Object.hasOwn(p, 'leaving')));
  };
  await setDeparture(departing, true);
  await setDeparture(departing, false);
  await act(host, 'preview-remove', remove, 'CONSENT_REQUIRED');
  await setDeparture(departing, true);
  await lock(fixed, true);
  await lock(first, true);
  const locked = await Promise.all([host, ...players.map(p => p.token)].map(token => read(token)));
  assert.equal(locked[0].progress.locked, 2);
  for (const action of ['preview-remove', 'remove']) {
    noPrivateDetails(await act(host, action, remove, 'NO_REPAIR'));
    const after = await Promise.all([host, ...players.map(p => p.token)].map(token => read(token)));
    assert.deepEqual(after, locked, 'a refused ' + action + ' must not mutate any view');
  }
  await act(first.token, 'leave', {}, 'NO_REPAIR');
  assert.deepEqual(await read(), locked[0]);
  await lock(first, false);
  const priorViews = new Map();
  for (const p of active) priorViews.set(p, (await read(p.token)).me);
  const before = await read();
  const preview = await act(host, 'preview-remove', remove);
  noPrivateDetails(preview);
  assert.deepEqual(preview.repair, { changed: best, kept: active.length - best });
  assert.deepEqual(await read(), before, 'preview does not commit');
  const result = await act(host, 'remove', remove);
  noPrivateDetails(result);
  assert.deepEqual(result.repair, preview.repair);
  assert.equal(result.exchange.version, before.version + 1);
  assert.equal(result.exchange.count, active.length);
  assert.equal(result.exchange.progress.locked, 1);
  await request(path, departing.token, undefined, 'NOT_FOUND');
  assert.deepEqual((await request('exchanges', departing.token)).exchanges, []);
  const updatedViews = new Map();
  for (const p of active) updatedViews.set(p, (await read(p.token)).me);
  const revised = await revealEach(active, act, allowed);
  assert.equal(revised.get(fixed).id, prior.get(fixed).id, 'the purchased gift must not move');
  assert.equal(active.filter(p => revised.get(p) !== prior.get(p)).length, best);
  for (const p of active) {
    const changed = revised.get(p) !== prior.get(p);
    assert.equal(updatedViews.get(p).assignmentVersion, priorViews.get(p).assignmentVersion + Number(changed));
    assert.equal(updatedViews.get(p).opened, !changed, 'only changed recipients need a new reveal');
    assert.equal(updatedViews.get(p).locked, p === fixed);
  }
  const beforeOldGift = await read(first.token);
  await act(first.token, 'lock', {
    assignmentVersion: priorViews.get(first).assignmentVersion, locked: true,
  }, 'ASSIGNMENT_CHANGED');
  assert.deepEqual(await read(first.token), beforeOldGift);
  await act(host, 'close');
  for (const p of active) {
    const state = await read(p.token);
    assert.equal(state.status, 'closed');
    assert.deepEqual(state.me.wishlist, []);
    assert.equal(state.me.avoid, '');
    assert.deepEqual(state.me.blocked, []);
    noPrivateDetails(state);
  }
  await act(host, 'delete');
  await request(path, host, undefined, 'NOT_FOUND');
});

test('simultaneous withdrawal cancellation and host removal serialize to one consistent result', async t => {
  const { raw, request, group } = await fixture(t);
  const { act, read, path, players, host } = await group(4);
  const departing = players[0];
  await act(host, 'draw');
  await act(departing.token, 'withdrawal', { leaving: true });
  const before = await read();
  const { version } = before;
  const preview = await act(host, 'preview-remove', { memberId: departing.id });
  assert.deepEqual(preview.exchange, before, 'preview must not project any hypothetical matches');
  const [cancel, remove] = await Promise.all([
    raw(path + '/withdrawal', departing.token, { version, leaving: false }),
    raw(path + '/remove', host, { version, memberId: departing.id }),
  ]);
  const after = await read();
  assert.notEqual(cancel.status === 200, remove.status === 200, 'only one operation commits');
  assert.equal(after.version, version + 1);
  if (cancel.status === 200) {
    assert.equal(remove.data.code, 'VERSION_CONFLICT');
    assert.equal(after.count, 4);
    assert.equal((await read(departing.token)).me.leaving, false);
  } else {
    assert.ok(['NOT_FOUND', 'VERSION_CONFLICT'].includes(cancel.data.code));
    assert.equal(after.count, 3);
    assert.deepEqual(remove.data.repair, preview.repair);
    await request(path, departing.token, undefined, 'NOT_FOUND');
  }
  for (const p of players.slice(1)) assert.equal((await read(p.token)).count, after.count);
});

test('playing host may exit the draw without surrendering control or keeping private access', async t => {
  const { group } = await fixture(t);
  const { host, players, act, read } = await group(4, { participating: true });
  await act(host, 'profile', { ...wishes(settings), blocked: [players[0].id] });
  await act(host, 'draw');
  await act(host, 'reveal');
  await act(players[0].token, 'stop-playing', { confirmed: true }, 'FORBIDDEN');
  const before = await read();
  const { exchange, repair } = await act(host, 'stop-playing', { confirmed: true });
  assert.equal(exchange.version, before.version + 1);
  assert.equal(exchange.role, 'host');
  assert.equal(exchange.me.participating, false);
  assert.equal(exchange.participating, false);
  assert.equal(exchange.count, players.length);
  assert.equal(exchange.me.opened, false);
  assert.equal(exchange.me.assignmentVersion, 0);
  assert.deepEqual(exchange.me.wishlist, []);
  assert.deepEqual(exchange.me.blocked, []);
  assert.equal(repair.changed + repair.kept, players.length);
  noPrivateDetails(exchange);
  await act(host, 'reveal', {}, 'FORBIDDEN');
  await act(host, 'stop-playing', { confirmed: true }, 'FROZEN');
  for (const p of players) {
    const { recipient } = await act(p.token, 'reveal');
    assert.notEqual(recipient.displayName, settings.displayName);
  }
  assert.equal((await act(host, 'close')).exchange.status, 'closed');
});

test('local demo runs have separate owners, exchanges, and in-memory lifetimes', async t => {
  const { request } = await fixture(t);
  const a = await request('local/demo', null, {});
  const b = await request('local/demo', null, {});
  assert.ok(a.token && b.token && a.token !== b.token);
  assert.ok(a.exchangeId && b.exchangeId && a.exchangeId !== b.exchangeId);
  const path = 'exchanges/' + a.exchangeId;
  const own = (await request(path, a.token)).exchange;
  assert.equal(own.role, 'host');
  assert.equal(own.status, 'drawn');
  await request(path, b.token, undefined, 'NOT_FOUND');
  const separate = await fixture(t);
  await separate.request(path, a.token, undefined, 'UNAUTHORIZED');
});
