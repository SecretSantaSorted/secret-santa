'use client';

import { useEffect, useRef, useState } from 'react';
import type { Action, ActionFields, CreateExchange, Exchange, ExchangeList, ExchangeResponse, JoinExchange, LocalSession } from '@santa/contracts';
import { ArrowLeft, LogOut, RotateCw, ShieldCheck } from 'lucide-react';
import { entryIntent, entryPath, invitation } from '../../lib/policy';
import type { AuthConfig, Intent } from '../../lib/policy';
import { clearSession, endLogin, finishLogin, friendly, getConfig, request, RequestFailure, session, startLogin, storeSession } from '../../lib/transport';
import type { Session } from '../../lib/transport';
import { Button, Dialog, Notice, Spinner } from './Common';
import type { NoticeData } from './Common';
import { Collection, Entry, Gate } from './Lobby';
import type { LocalMode } from './Lobby';
import { Circle } from './Circle';
import s from './mail.module.css';

const pathFor = (id:string) => '/exchanges/' + encodeURIComponent(id);
const EMPTY:ExchangeList = {exchanges:[]};

export function Mailroom() {
  const [ready,setReady] = useState(false);
  const [config,setConfig] = useState<AuthConfig|null>(null);
  const [user,setUser] = useState<Session|null>(null);
  const [intent,setIntent] = useState<Intent>('list');
  const [groups,setGroups] = useState(EMPTY);
  const [room,setRoom] = useState<Exchange|null>(null);
  const [invite,setInvite] = useState('');
  const [message,setMessage] = useState<NoticeData|null>(null);
  const [busy,setBusy] = useState(false);
  const [listFailed,setListFailed] = useState(false);
  const [offline,setOffline] = useState(false);
  const [dirtyLabel,setDirtyLabel] = useState<string|null>(null);
  const [pendingNav,setPendingNav] = useState<'list'|'logout'|null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const epoch = useRef(0);
  const initial = useRef({id:'',intent:'list' as Intent, invite:''});
  const notify = (text:string,kind:NoticeData['kind']='ok') => setMessage({text,kind});

  function address(query='') {
    window.history.replaceState(null,'',entryPath + query);
  }
  function reset() {
    epoch.current++;
    if (config) clearSession(config);
    initial.current = {id:'',intent:'list',invite:''};
    setUser(null); setRoom(null); setGroups(EMPTY); setIntent('list');
    setInvite(''); setOffline(false); setListFailed(false); setMessage(null); address();
  }
  function failure(error:unknown) {
    if (error instanceof RequestFailure) {
      if (error.code === 'UNAUTHORIZED') {
        if (user) reset();
        else {notify('We couldn’t sign you in. Check your email and password.', 'error'); return;}
      } else if (error.code === 'NOT_FOUND' && room) {
        setRoom(null); setInvite(''); setGroups(EMPTY); setListFailed(true); setIntent('list'); address();
      }
    }
    notify(friendly(error),'error');
  }
  async function run<T,>(task:()=>Promise<T>):Promise<T|undefined> {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage(null);
    try {return await task();}
    catch(error) {failure(error);}
    finally {inFlight.current = false; setBusy(false);}
  }
  function receive(reply:ExchangeResponse) {
    setRoom(reply.exchange);
    setOffline(false);
    setIntent('list');
    setInvite(reply.invite ?? '');
    setGroups(EMPTY);
    address('?id=' + encodeURIComponent(reply.exchange.id));
    window.scrollTo(0,0);
  }
  async function getList(c:AuthConfig, u:Session, cursor?:string) {
    setListFailed(false);
    try {
      const page = await request<ExchangeList>(c, u.token, '/exchanges' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      setGroups(previous=>({exchanges: cursor ? [...previous.exchanges, ...page.exchanges] : page.exchanges, nextCursor:page.nextCursor}));
    } catch(error) {setListFailed(true); throw error;}
  }
  async function enter(c:AuthConfig, u:Session, data=initial.current) {
    setUser(u);
    setIntent(data.intent);
    setInvite(data.invite);
    initial.current = {id:'',intent:'list',invite:''};
    if (data.id) {
      try {receive(await request<ExchangeResponse>(c, u.token, pathFor(data.id)));}
      catch(error) {address(); setListFailed(true); throw error;}
    } else if (data.intent === 'list') await getList(c,u);
  }
  async function localLogin(c:AuthConfig,mode:LocalMode,email?:string,password?:string) {
    const response = await request<LocalSession>(c,'','/local/' + mode,mode === 'demo' ? {} : {email,password});
    const u = storeSession(c,response.token,86400,mode === 'demo');
    await enter(c,u,mode === 'demo' ? {intent:'list',invite:'',id:response.exchangeId!} : initial.current);
  }
  useEffect(()=>{
    if (mounted.current) return;
    mounted.current = true;
    const c = getConfig(); setConfig(c);
    const url = new URL(window.location.href);
    const init = entryIntent(url);
    const id = url.searchParams.get('id') ?? '';
    initial.current = {intent:init, id:/^[\w-]{16}$/.test(id) ? id : '', invite:invitation(url.href)};
    setIntent(init);
    // Immediately strip bearer invite fragments and single-use OAuth codes.
    if (url.hash || url.searchParams.has('code') || url.searchParams.has('error') || url.searchParams.has('demo')) address();
    void run(async()=>{
      if (!c) return;
      if (url.searchParams.has('code') || url.searchParams.has('error')) {
        const signed = await finishLogin(c,url);
        return enter(c,signed.user,{intent:signed.intent, invite:signed.invite, id:''});
      }
      const existing = session(c);
      if (existing) {
        try {return await enter(c,existing);}
        catch(error) {
          if (error instanceof RequestFailure && error.code === 'UNAUTHORIZED') {
            clearSession(c); reset(); notify('Your session has ended. Please sign in again.', 'info'); return;
          }
          throw error;
        }
      }
      if (c.local && url.searchParams.get('demo') === '1') await localLogin(c,'demo');
    }).finally(()=>setReady(true));
  },[]);

  useEffect(()=>{
    if (!user) return;
    const timeout = window.setTimeout(()=>{
      reset(); notify('Your session has ended. Sign in again to continue.', 'info');
    }, Math.max(0,user.until-Date.now()));
    // Never resume a browser's back/forward snapshot as an authenticated view.
    const pageshow = (event:PageTransitionEvent)=>{if (event.persisted) window.location.reload();};
    window.addEventListener('pageshow',pageshow);
    return ()=>{clearTimeout(timeout); window.removeEventListener('pageshow',pageshow);};
  },[user,config]);

  // Fetch only the safe exchange view, never a recipient. Invalidate the reveal
  // component immediately on assignment revision, membership loss or offline.
  useEffect(()=>{
    if (!user || !config || !room || room.status === 'closed') return;
    let polling = false, disposed = false;
    async function poll() {
      if (disposed || !user || !config || !room || inFlight.current || polling || document.hidden) return;
      polling = true;
      try {
        const {exchange} = await request<ExchangeResponse>(config,user.token,pathFor(room.id));
        if (disposed || inFlight.current) return;
        setOffline(false);
        if (exchange.version > room.version) {
          setRoom(exchange);
          if (exchange.status !== 'open') setInvite('');
          if (room.status === 'open' && exchange.status === 'drawn') notify('The draw is ready. Open your own envelope.', 'info');
          else if (room.me.assignmentVersion !== exchange.me.assignmentVersion && exchange.status === 'drawn')
            notify('Your match changed. Open your new envelope before shopping.', 'info');
        }
      } catch(error) {
        if (disposed || inFlight.current) return;
        if (error instanceof RequestFailure && ['UNAUTHORIZED','NOT_FOUND'].includes(error.code)) failure(error);
        else setOffline(true);
      } finally {polling = false;}
    }
    const timer = window.setInterval(poll,20000);
    document.addEventListener('visibilitychange',poll);
    window.addEventListener('focus',poll);
    return ()=>{
      disposed = true; clearInterval(timer);
      window.removeEventListener('focus',poll); document.removeEventListener('visibilitychange',poll);
    };
  }, [room,user,config]);

  function login(mode:LocalMode,email?:string,password?:string) {
    if (!config) return;
    void run(()=>config.local ? localLogin(config,mode,email,password) : startLogin(config,intent,initial.current.invite));
  }
  function performLogout() {
    if (!user || !config || inFlight.current) return;
    setDirtyLabel(null);
    reset();
    void run(()=>endLogin(config,user.token));
  }
  function logout() {
    if (!user || !config || inFlight.current) return;
    if (dirtyLabel) { setPendingNav('logout'); return; }
    performLogout();
  }
  function performChoose(next:Intent) {
    if (!user || !config || inFlight.current) return;
    setDirtyLabel(null);
    setMessage(null); setRoom(null); setGroups(EMPTY); setIntent(next); setInvite(''); setOffline(false);
    address(next === 'list' ? '' : '?start=' + next);
    window.scrollTo(0,0);
    if (next === 'list') void run(()=>getList(config,user));
  }
  function choose(next:Intent) {
    if (!user || !config || inFlight.current) return;
    if (room && next === 'list' && dirtyLabel) { setPendingNav('list'); return; }
    performChoose(next);
  }
  function confirmDiscardNav() {
    const action = pendingNav;
    setPendingNav(null);
    if (action === 'logout') performLogout();
    else if (action === 'list') performChoose('list');
  }
  function joinOrCreate(data:CreateExchange|JoinExchange) {
    if (!user || !config) return;
    void run(async()=>{
      const reply = await request<ExchangeResponse>(config,user.token,'invite' in data ? '/join' : '/exchanges',data);
      receive(reply);
      if ('invite' in data) notify('You’re in! Leave your Santa a few gift ideas.');
    });
  }
  function refresh() {
    if (!user || !config || !room) return;
    void run(async()=>{
      const reply = await request<ExchangeResponse>(config,user.token,pathFor(room.id));
      setRoom(reply.exchange); setOffline(false);
      if (reply.exchange.status !== 'open') setInvite('');
      notify('Exchange refreshed.');
    });
  }
  async function send<K extends Action>(action:K,fields:ActionFields[K],expected?:number) {
    if (!user || !room || !config) return;
    const current = epoch.current;
    return run(async()=>{
      try {
        const reply = await request<ExchangeResponse|{ok:true}>(config,user.token,pathFor(room.id) + '/' + action,
          {version:expected ?? room.version,...fields});
        if (current !== epoch.current) return;
        if ('ok' in reply) {
          setRoom(null); setGroups(EMPTY); setInvite(''); setIntent('list'); address();
          await getList(config,user);
          notify(action === 'delete' ? 'Exchange deleted.' : 'You left the exchange.');
          return;
        }
        setRoom(reply.exchange); setOffline(false);
        if (reply.invite) setInvite(reply.invite);
        if (reply.exchange.status !== 'open') setInvite('');
        return reply;
      } catch(error) {
        if (error instanceof RequestFailure && ['VERSION_CONFLICT','ASSIGNMENT_CHANGED'].includes(error.code)) {
          const fresh = await request<ExchangeResponse>(config,user.token,pathFor(room.id));
          if (current === epoch.current) {
            setRoom(fresh.exchange);
            if (fresh.exchange.status !== 'open') setInvite('');
          }
        }
        throw error;
      }
    });
  }

  return <div className={s.app}>
    <a href="#desk" className={s.skip}>Skip to your exchange</a>
    <header className={s.header}>
      <a className={s.brand} href="/"><span aria-hidden="true" /> <span>Secret Santa, <i>Solved</i></span></a>
      {user && config ? <nav aria-label="Account" className={s.actions}>
        {(room || intent !== 'list') && <Button small tone="ghost" disabled={busy} onClick={()=>choose('list')}><ArrowLeft/>My exchanges</Button>}
        <Button small tone="plain" disabled={busy} onClick={logout}><LogOut/>Sign out</Button>
      </nav> : <a className={s.textLink} href="/">Home <ArrowLeft size={16}/></a>}
    </header>
    <main id="desk" className={s.content} tabIndex={-1} aria-busy={busy}>
      {user && config?.local && <div className={s.preview}>
        {user.demo ? 'Demo · Try a late change in People.' : 'Local preview · Only use test details on this computer.'}
      </div>}
      {message && <Notice value={message} dismiss={()=>setMessage(null)}/>}
      {!ready ? <div className={s.loading}><Spinner/></div> :
      !user || !config ? <Gate busy={busy} configured={!!config} local={!!config?.local} intent={intent} start={login}/> :
      room ? <Circle key={room.id} room={room} invite={invite} busy={busy} notify={notify} send={send} refresh={refresh}
          offline={offline} local={config.local} clearInvite={()=>setInvite('')} onDirtyChange={setDirtyLabel}/> :
      intent !== 'list' ? <Entry key={intent} intent={intent} invite={invite} busy={busy} notify={notify} submit={joinOrCreate} back={()=>choose('list')}/> :
      listFailed ? <div className={s.empty}><p>We couldn’t open your exchanges.</p>
        <Button disabled={busy} onClick={()=>choose('list')}><RotateCw/>Reload exchanges</Button></div> :
      <Collection groups={groups.exchanges} busy={busy} more={!!groups.nextCursor} choose={choose}
        next={()=>void run(()=>getList(config,user,groups.nextCursor))}
        open={id=>void run(async()=>receive(await request<ExchangeResponse>(config,user.token,pathFor(id))))}/>}
    </main>
    <footer className={s.footer}>
      <span className={s.inline}><ShieldCheck size={17}/>No group view of matches</span>
      <a href="/#privacy">Privacy &amp; help</a>
    </footer>
    {pendingNav && dirtyLabel && <Dialog id="unsaved-nav" title="Leave without saving?" busy={busy} danger
      cancel={()=>setPendingNav(null)} confirm="Discard changes" submit={confirmDiscardNav}>
      <p>You have unsaved changes in {dirtyLabel}. If you leave now, they’ll be lost.</p>
    </Dialog>}
  </div>;
}
