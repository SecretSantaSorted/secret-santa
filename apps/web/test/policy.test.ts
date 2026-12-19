import assert from 'node:assert/strict';
import test from 'node:test';
import { cash, codeChallenge, dayInZone, entryIntent, giftDay, hasUnsavedBlocked, hasUnsavedWishlist, invitation, safeWishLink, settingsFor, validCallback } from '../lib/policy.ts';
import type { PKCE } from '../lib/policy.ts';

const website = new URL('https://swap.example.test/exchange/?demo=1');
const api = 'https://api.example.test';
const domain = 'https://auth.example.test';
const credential = {local:false, api, domain, client:'public_client'};

test('local authentication is limited to an explicit demo build and loopback', () => {
  assert.equal(settingsFor(website, {local:true}), null);
  for (const host of ['localhost.example.test', '192.168.1.2', '0.0.0.0'])
    assert.equal(settingsFor(new URL('http://' + host + ':3000'), {local:true}), null);
  assert.equal(settingsFor(new URL('http://localhost:3000'), {local:true})?.api,'http://127.0.0.1:8787');
  assert.equal(settingsFor(new URL('http://127.0.0.1:5555'), {local:true})?.api,'http://127.0.0.1:5555');
  assert.equal(settingsFor(new URL('http://localhost:3000'), {local:false}),null);
});

test('production config requires HTTPS origins, a client ID and no local fallback', () => {
  assert.deepEqual(settingsFor(website, credential), credential);
  assert.deepEqual(settingsFor(website, {...credential, domain:domain + '/'}), credential);
  for (const origin of ['', 'http://insecure.test', api + '/api', api + '/?redirect=other', 'https://user:password@host.test'])
    assert.equal(settingsFor(website,{...credential, api:origin}), null);
  assert.equal(settingsFor(website,{...credential, client:''}), null);
  assert.equal(settingsFor(new URL('http://swap.example.test/'),credential),null);
});

test('only a well-formed raw invitation or a unique URL fragment becomes a join code', () => {
  const code = '_-'.repeat(8) + '.' + 'x_'.repeat(16);
  const link = new URL('https://swap.example.test/exchange/#invite=' + code);
  assert.equal(invitation('  ' + code + ' '),code);
  assert.equal(invitation(link.href),code);
  assert.equal(entryIntent(link),'join');
  assert.equal(entryIntent(new URL(website.origin + '/exchange/?start=create')),'create');
  for (const text of [website.href + '&invite=' + code, code.slice(1), code + '.', code.replace('.',':'),
    link.href + '&invite=' + code, 'data:text/plain,#invite=' + code, ''])
    assert.equal(invitation(text),'');
});

test('a member-entered gift link must be ordinary HTTPS with no credentials', () => {
  assert.equal(safeWishLink('https://book.example.test/buy?q=blue')?.hostname,'book.example.test');
  for (const unsafe of ['http://example.test', 'javascript:alert(1)', 'https://x:y@example.test', 'https://example.test/empty space',
    'https:example.test', 'https://example.test/' + 'a'.repeat(400), 'data:text/plain,hello',''])
    assert.equal(safeWishLink(unsafe),null);
});

test('PKCE S256 produces the published RFC 7636 Appendix B challenge', async () => {
  assert.equal(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('authorization callback state is time-bounded, unambiguous and required', () => {
  const state = 's'.repeat(43), now=1000000;
  const data:PKCE = {state,verifier:'v'.repeat(43),until:now+120000,intent:'join',invite:''};
  const callback = new URL(website.origin + '/exchange/?code=single-use&state=' + state);
  assert.ok(validCallback(data,callback,now));
  assert.equal(validCallback(null,callback,now),false);
  assert.equal(validCallback(data,callback,data.until),false);
  assert.equal(validCallback({...data, state:'a'.repeat(43)},callback,now),false);
  assert.equal(validCallback({...data,verifier:'short'},callback,now),false);
  for (const suffix of ['&error=denied','&state='+state,'&code=two'])
    assert.equal(validCallback(data,new URL(callback.href+suffix),now),false);
});

test('money and gift days retain the organiser’s calendar day across time zones', () => {
  const time = new Date('2026-12-31T20:30:00Z');
  assert.equal(dayInZone('Asia/Kolkata',0,time),'2027-01-01');
  assert.equal(dayInZone('America/Los_Angeles',0,time),'2026-12-31');
  assert.equal(dayInZone('America/Los_Angeles',1,time),'2027-01-01');
  assert.equal(giftDay('2026-12-25'),'25 Dec 2026');
  assert.match(cash(1500,'INR'),/1,500/);
});

test('wishlist dirty detection ignores empty rows and outer whitespace', () => {
  const saved = [{ title: 'Linen notebook', url: 'https://example.test/book', note: 'Green cover' }];
  assert.equal(hasUnsavedWishlist([...saved, { title: '   ', url: '', note: '' }], saved, 'No candles', ' No candles '), false);
  assert.equal(hasUnsavedWishlist([{ title: ' Linen notebook ', url: 'https://example.test/book', note: 'Green cover' }], saved, '', ''), false);
  assert.equal(hasUnsavedWishlist([{ title: 'Tea mug' }], saved, '', ''), true);
  assert.equal(hasUnsavedWishlist([...saved, { title: '', note: 'Size M' }], saved, '', ''), true);
  assert.equal(hasUnsavedWishlist(saved, saved, 'No leather', 'No candles'), true);
});

test('blocked exclusions dirty detection ignores order, duplicates and departed IDs', () => {
  const valid = ['a', 'b', 'c'];
  assert.equal(hasUnsavedBlocked(['b', 'a', 'a', 'gone'], ['a', 'b'], valid), false);
  assert.equal(hasUnsavedBlocked(['a', 'c'], ['a', 'b'], valid), true);
  assert.equal(hasUnsavedBlocked([], ['gone'], valid), false);
});
