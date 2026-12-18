import assert from 'node:assert/strict';
import test from 'node:test';
import { codeChallenge } from '../lib/policy.ts';
import { clearSession, endLogin, finishLogin, request, session, startLogin } from '../lib/transport.ts';

const config = {local:false,api:'https://api.example.test',domain:'https://auth.example.test',client:'publicclient'};
const origin = 'https://swap.example.test';
const callback = origin + '/exchange/';

/** No browser or remote service. Stub exactly one tab and a fake token issuer. */
test('Cognito redirect, single-use code redemption, access-only API, sign-out', async (t)=>{
  const saved = new Map<string,string>();
  let redirect = '';
  const requests: {url:string; init:RequestInit}[] = [];
  const fake = {
    window:{ location:{origin,assign:(value:string)=>{redirect=value;},replace:(value:string)=>{redirect=value;}} },
    sessionStorage:{
      getItem:(key:string)=>saved.get(key) ?? null,
      setItem:(key:string,value:string)=>saved.set(key,value),
      removeItem:(key:string)=>saved.delete(key),
    },
    fetch:async (url:string,init:RequestInit)=>{
      requests.push({url,init});
      if (url === config.domain + '/oauth2/token') return Response.json({
        access_token:'fake-access', id_token:'fake-id', refresh_token:'fake-refresh', token_type:'Bearer', expires_in:1800,
      });
      if (url === config.api + '/api/exchanges') return Response.json({exchanges:[]});
      throw new Error('Unexpected network destination');
    },
  };
  for(const [key,value] of Object.entries(fake)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if (descriptor) Object.defineProperty(globalThis,key,descriptor); else Reflect.deleteProperty(globalThis,key);});
  }
  const invitation = 'a'.repeat(16) + '.' + 'b'.repeat(32);
  await startLogin(config,'join',invitation);
  const login = new URL(redirect);
  assert.equal(login.origin,config.domain);
  assert.equal(login.pathname,'/oauth2/authorize');
  assert.equal(login.searchParams.get('response_type'),'code');
  assert.equal(login.searchParams.get('code_challenge_method'),'S256');
  assert.equal(login.searchParams.get('redirect_uri'),callback);
  assert.equal(login.searchParams.get('scope'),'openid email profile');
  assert.equal(login.href.includes(invitation),false);
  assert.equal(login.searchParams.has('code_verifier'),false);
  assert.equal(login.searchParams.has('client_secret'),false);
  const state = login.searchParams.get('state');
  const returned = new URL(callback + '?code=once&state=' + state);
  const loginResult = await finishLogin(config,returned);
  assert.equal(loginResult.invite,invitation);
  assert.equal(loginResult.intent,'join');
  assert.equal(loginResult.user.token,'fake-access');
  const post = requests[0];
  assert.equal(post.init.method,'POST');
  const body = post.init.body as URLSearchParams;
  assert.equal(body.get('grant_type'),'authorization_code');
  assert.equal(body.get('redirect_uri'),callback);
  assert.equal(body.has('client_secret'),false);
  assert.equal(await codeChallenge(body.get('code_verifier')!),login.searchParams.get('code_challenge'));
  assert.doesNotMatch(JSON.stringify([...saved]),/fake-id|fake-refresh|verifier|invite/);
  assert.equal(session(config)?.token,'fake-access');
  await assert.rejects(finishLogin(config,returned),{code:'EXPIRED'});
  assert.equal(requests.length,1);
  await request(config,loginResult.user.token,'/exchanges');
  const call = requests[1];
  assert.equal(new Headers(call.init.headers).get('Authorization'),'Bearer fake-access');
  assert.equal(call.init.credentials,'omit');
  assert.equal(call.init.referrerPolicy,'no-referrer');
  assert.equal(call.init.cache,'no-store');
  assert.equal(call.init.redirect,'error');
  assert.throws(()=>request(config,'','/local/demo',{}),{code:'FORBIDDEN'});
  assert.equal(requests.length,2);
  await endLogin(config,loginResult.user.token);
  assert.equal(session(config),null);
  assert.equal(new URL(redirect).pathname,'/logout');
  assert.equal(new URL(redirect).searchParams.get('logout_uri'),callback);
  await startLogin(config,'create','');
  await assert.rejects(finishLogin(config,returned),{code:'EXPIRED'});
  assert.equal(requests.length,2);
  clearSession(config);
  assert.equal(saved.size,0);
});
