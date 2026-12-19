import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Check, ClipboardList, Gift, History, LockKeyhole, Mail, RotateCw, Settings2, Shuffle, UsersRound } from 'lucide-react';
import type { Exchange } from '@santa/contracts';
import { cash, dayInZone, giftDay } from '../../lib/policy';
import { Button, Dialog, Sheet } from './Common';
import { Match } from './Match';
import { People } from './People';
import { Rules } from './Rules';
import { Settings } from './Settings';
import { Wishlist } from './Wishlist';
import type { SignedRoom } from './types';
import s from './mail.module.css';

const tabs = [
  ['match','My match',Mail],['wishlist','My wishlist',Gift],['people','People',UsersRound],
  ['rules','Rules',ClipboardList],['activity','Activity',History],['settings','Settings',Settings2],
] as const;
type Tab = typeof tabs[number][0];
function first(room:Exchange):Tab {
  if (room.status === 'closed') return 'activity';
  if (room.status === 'drawn' && room.participating) return 'match';
  if (room.role === 'host') return 'people';
  return 'wishlist';
}
function Activity({room}:{room:Exchange}) {
  const format = new Intl.DateTimeFormat('en-GB',{timeZone:room.timezone,dateStyle:'medium',timeStyle:'short'});
  return <Sheet className={s.stack}>
    <h2>Activity</h2>
    <p className={s.muted}>Recent changes, without names or matches. Times in {room.timezone}.</p>
    <ol className={s.list}>{room.activity.map(({at,text},index)=><li className={s.event} key={at+index}>
      <span aria-hidden="true">✦</span><div>{text}<time dateTime={at}>{format.format(new Date(at))}</time></div>
    </li>)}</ol>
    {!room.activity.length && <p>No activity yet.</p>}
  </Sheet>;
}
function Meter({value,total,label}:{value:number;total:number;label:string}) {
  return <div className={s.stackSmall}>
    <div className={s.row}><span>{label}</span><b>{value} / {total}</b></div>
    <progress aria-label={label} value={value} max={total || 1}/>
  </div>;
}
function Progress({room,busy,send,notify,go}:SignedRoom & {go:(tab:Tab)=>void}) {
  const {count,progress,status,role,me} = room;
  const host = role === 'host', drawn = status === 'drawn', closed = status === 'closed';
  const expired = dayInZone(room.timezone)>room.deadline;
  const [confirm,setConfirm] = useState<number|null>(null);
  async function draw() {
    if (confirm===null) return;
    setConfirm(null);
    if (await send('draw',{},confirm)) {
      go(room.participating ? 'match' : 'people');
      notify('Names drawn! Ask everyone to sign in and open their own envelope.');
    }
  }
  return <aside className={s.stack}>
    <Sheet className={s.stack}>
      <p className={s.kicker}>{closed ? 'The final post' : drawn ? 'Group progress' : 'Before the draw'}</p>
      {closed ? <p>The exchange has ended. Wishes and matches have been cleared.</p> : <>
        <Meter label="Wishlists" value={progress.wishlists} total={count}/>
        {drawn ? <>
          <Meter label="Opened" value={progress.opened} total={count}/>
          <Meter label="Gifts protected" value={progress.locked} total={count}/>
          <p className={s.fine}>Only totals are shown. If someone leaves, check your envelope before buying.</p>
          {host && room.members.some(p=>p.leaving) && <Button tone="plain" small onClick={()=>go('people')}>Review leave requests</Button>}
        </> : <>
          <div className={s.inline}><span className={s.bullet}>{count>=3 ? <Check/> : '1'}</span>{count>=3 ? 'Enough players' : 'Invite at least '+(3-count)+' more'}</div>
          <button className={s.textLink} type="button" onClick={()=>go('rules')}><span className={s.bullet}>2</span>Review exclusions</button>
          {host ? <>
            <p className={s.fine}>{expired ? 'Gift day has passed. Create a new exchange.' :
              'We’ll check all the rules together. If no valid draw exists, nothing will change.'}</p>
            <Button tone="red" disabled={busy || count<3 || expired} onClick={()=>setConfirm(room.version)}><Shuffle/>Draw names</Button>
          </> : <p className={s.fine}>{expired ? 'Gift day has passed.' : 'Your organiser will draw names. Come back here to check your envelope.'}</p>}
        </>}
      </>}
    </Sheet>
    <div className={s.about}>
      <p className={s.inline}><LockKeyhole/>You’re signed in as</p>
      <strong>{me.displayName}</strong>
      <p>{host ? room.participating ? 'Organiser & participant' : 'Organiser only' : 'Participant'}</p>
      <p className={s.fine}>{host && !room.participating ? 'You can run the exchange, but you won’t draw a name.' : 'Your private choices and match stay out of the group view.'}</p>
    </div>
    {confirm !== null && <Dialog id="confirm-draw" title="Seal the draw?" busy={busy} cancel={()=>setConfirm(null)}
      allow={confirm === room.version} confirm="Confirm draw" submit={draw}>
      {confirm !== room.version ? <p role="alert">The group changed. Cancel and review the latest details.</p> : <>
        <p>Draw once for {count} people. Invitations will close and everyone’s wishlist and rules will become read-only.</p>
        {progress.wishlists<count && <p className={s.note}>{count-progress.wishlists} participants haven’t added a wish. They can still play.</p>}
        <p className={s.fine}>Check that everyone is ready. There’s no redraw button. If someone leaves, we’ll keep as many matches as possible.</p>
      </>}
    </Dialog>}
  </aside>;
}
export function Circle(props:SignedRoom & {onDirtyChange?:(label:string|null)=>void}) {
  const {room,busy,refresh,offline,onDirtyChange} = props;
  const [selection,select] = useState<{tab:Tab;status:string}>({tab:first(room),status:room.status});
  const [dirtyMap,setDirtyMap] = useState<{wishlist:boolean;personal:boolean;pairs:boolean}>({wishlist:false,personal:false,pairs:false});
  const [pendingTab,setPendingTab] = useState<Tab|null>(null);
  const current = selection.status === room.status ? selection.tab : first(room);
  const closed = room.status === 'closed';
  const markDirty = useCallback((key:'wishlist'|'personal'|'pairs', value:boolean)=>{
    setDirtyMap(prev=>prev[key] === value ? prev : {...prev,[key]:value});
  },[]);
  const onWishlistDirty = useCallback((d:boolean)=>markDirty('wishlist',d),[markDirty]);
  const onPersonalDirty = useCallback((d:boolean)=>markDirty('personal',d),[markDirty]);
  const onPairsDirty = useCallback((d:boolean)=>markDirty('pairs',d),[markDirty]);
  const dirtyLabel = room.status !== 'open' ? null
    : current === 'wishlist' && dirtyMap.wishlist ? 'your wishlist'
    : current === 'rules' && dirtyMap.personal && dirtyMap.pairs ? 'your rules'
    : current === 'rules' && dirtyMap.personal ? 'your private exclusions'
    : current === 'rules' && dirtyMap.pairs ? 'your pending pair rule'
    : null;
  useEffect(()=>{
    onDirtyChange?.(dirtyLabel);
  },[dirtyLabel,onDirtyChange]);
  useEffect(()=>()=>{onDirtyChange?.(null);},[onDirtyChange]);
  useEffect(()=>{
    if (!dirtyLabel) return;
    const warn = (event:BeforeUnloadEvent)=>{event.preventDefault();};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirtyLabel]);
  const switchTab = (tab:Tab)=>select({tab,status:room.status});
  const go = (tab:Tab)=>{
    if (tab === current) return;
    if (dirtyLabel) { setPendingTab(tab); return; }
    switchTab(tab);
  };
  const discardAndGo = ()=>{
    const target = pendingTab;
    setPendingTab(null);
    setDirtyMap({wishlist:false,personal:false,pairs:false});
    if (target) switchTab(target);
  };
  const visible = tabs.filter(([key])=>{
    if (key==='match') return room.participating && room.status==='drawn';
    if (key==='wishlist') return room.participating && !closed;
    if (key==='rules') return !closed;
    return true;
  });
  return <article className={s.stack}>
    <header className={s.hero}>
      <div className={s.heroCopy}>
        <p className={s.kicker}>{closed ? 'Exchange closed' : room.status==='drawn' ? 'Names drawn' : 'Open for invitations'}</p>
        <h1>{room.name}</h1>
        <div className={s.facts}>
          <span><Gift/>{cash(room.budget,room.currency)} per gift</span>
          <span><CalendarDays/>{giftDay(room.deadline)}</span>
          <span><UsersRound/>{room.count} playing</span>
        </div>
      </div>
      <div className={s.postmark} aria-hidden="true"><span>North Pole</span><span>✦</span><span>Gift post</span></div>
      <Button tone="cream" small disabled={busy} onClick={refresh}><RotateCw/>Refresh</Button>
    </header>
    {offline && <p role="alert" className={s.note}>You’re offline. Refresh to check your latest match before buying.</p>}
    <nav className={s.tabs} aria-label="Exchange sections">
      {visible.map(([key,label,Icon])=><button type="button" key={key} aria-current={current===key ? 'page' : undefined}
        onClick={()=>go(key)} disabled={busy}><Icon/>{label}
        {key==='match' && !room.me.opened && <span className={s.unread} aria-label="Unopened"/>}
      </button>)}
    </nav>
    <div className={s.columns}>
      <div key={current} className={s.panel}>
        {current==='match' && (offline ? <Sheet>Reconnect to open your private envelope.</Sheet> :
          <Match key={room.me.assignmentVersion} {...props}/>)}
        {current==='wishlist' && <Wishlist key={room.status} {...props} onDirty={onWishlistDirty}/>}
        {current==='people' && <People {...props}/>}
        {current==='rules' && <Rules {...props} onPersonalDirty={onPersonalDirty} onPairsDirty={onPairsDirty}/>}
        {current==='activity' && <Activity room={room}/>}
        {current==='settings' && <Settings {...props}/>}
      </div>
      <Progress {...props} go={go}/>
    </div>
    {pendingTab && dirtyLabel && <Dialog id="unsaved-tab" title="Leave without saving?" busy={busy} danger
      cancel={()=>setPendingTab(null)} confirm="Discard changes" submit={discardAndGo}>
      <p>You have unsaved changes in {dirtyLabel}. If you switch tabs now, they’ll be lost.</p>
    </Dialog>}
  </article>;
}
