import { useState } from 'react';
import type { FormEvent } from 'react';
import type { CreateExchange, JoinExchange, Summary } from '@santa/contracts';
import { ArrowLeft, ArrowRight, CalendarDays, Gift, KeyRound, LockKeyhole, Mail, Plus, UsersRound } from 'lucide-react';
import type { Intent } from '../../lib/policy';
import { cash, dayInZone, giftDay, invitation, nextChristmas } from '../../lib/policy';
import { Button, Post, Sheet, Spinner } from './Common';
import type { Task } from './Common';
import s from './mail.module.css';

export type LocalMode = 'login' | 'register' | 'demo';
export function Gate({ local, intent, configured, busy, start }: {
  local: boolean; intent: Intent; configured: boolean; busy: boolean;
  start:(mode:LocalMode,email?:string,password?:string)=>void;
}) {
  const [creating,setCreating] = useState(intent !== 'list');
  const lead = intent === 'join' ? 'You’re invited.' : intent === 'create' ? 'Start something special.' : 'Welcome back.';
  return <div className={s.split}>
    <div className={s.promo}>
      <div><p className={s.kicker}>Private delivery</p>
      <h1>{lead}</h1></div>
      <Post big />
      <p>One gift to give. One surprise to keep.<br/>Your draw is yours to open.</p>
    </div>
    <div className={s.gate}>
      {!configured ? <div className={s.stack}>
        <KeyRound size={30} /><h2>Sign-in isn’t set up yet.</h2>
        <p>This copy isn’t connected to its sign-in service. Ask the organiser to check the setup before sharing invitations.</p>
        <a href="/" className={s.textLink}>Back home <ArrowRight size={18}/></a>
      </div> : local ? <div className={s.stack}>
        <p className={s.kicker}>Local preview</p>
        <h2>{creating ? 'Create account' : 'Sign in'}</h2>
        <p className={s.muted}>Use made-up details and a new test password. This preview runs on this computer only.</p>
        <form className={s.stack} onSubmit={e => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          start(creating ? 'register' : 'login', String(fields.get('email')).trim(), String(fields.get('password')));
        }}>
          <label>Email<input name="email" type="email" required maxLength={254} autoComplete="username" placeholder="alex@example.test"/></label>
          <label>Password<input name="password" type="password" required minLength={10} maxLength={128}
            autoComplete={creating ? 'new-password' : 'current-password'} placeholder="At least 10 characters" /></label>
          <Button tone="red" disabled={busy} type="submit">{busy ? <Spinner text="Please wait…"/> : <>{creating ? 'Create account' : 'Sign in'} <ArrowRight/></>}</Button>
        </form>
        <button type="button" className={s.textLink} disabled={busy} onClick={()=>setCreating(!creating)}>
          {creating ? 'Already registered? Sign in' : 'New here? Create account'}
        </button>
        <div className={s.divider}>or</div>
        <Button tone="plain" disabled={busy} onClick={()=>start('demo')}><Gift/>Try the demo</Button>
      </div> : <div className={s.stack}>
        <LockKeyhole size={30}/><h2>Sign in or join</h2>
        <p>Use the same account each time. You’ll manage exchanges you create and play in the ones you join.</p>
        <Button tone="red" disabled={busy} onClick={()=>start('login')}>{busy ? <Spinner text="Connecting…"/> : <>Continue to sign in <ArrowRight/></>}</Button>
        <p className={s.fine}>You’ll be taken to our secure sign-in page. New here? Choose “Sign up” there to create an account.</p>
      </div>}
    </div>
  </div>;
}
export function Collection({groups, busy, more, open, choose, next}: {
  groups:Summary[]; busy:boolean; more:boolean; open:(id:string)=>void;
  choose:(intent:Intent)=>void; next:()=>void;
}) {
  return <div className={s.stackLarge}>
    <div className={s.headingRow}>
      <div><p className={s.kicker}>Your winter post</p><h1>My <i>exchanges</i></h1></div>
      <div className={s.actions}>
        <Button tone="plain" disabled={busy} onClick={()=>choose('join')}><Mail/>Join an exchange</Button>
        <Button tone="red" disabled={busy} onClick={()=>choose('create')}><Plus/>New exchange</Button>
      </div>
    </div>
    {groups.length ? <div className={s.collection}>
      {groups.map(item=><button disabled={busy} className={s.postcard} key={item.id} onClick={()=>open(item.id)}>
        <span className={s.row}><span className={s.kicker}>{item.role === 'host' ? 'Organiser' : 'Participant'}</span>
          <span className={s.tag}>{item.status === 'open' ? 'Gathering' : item.status === 'drawn' ? 'Drawn' : 'Closed'}</span></span>
        <strong>{item.name}</strong>
        <span className={s.inline}><CalendarDays/>{giftDay(item.deadline)}<UsersRound/>{item.count}</span>
        <span className={s.row}><span>{cash(item.budget,item.currency)} per gift</span><ArrowRight/></span>
      </button>)}
    </div> : <Sheet className={s.empty}>
      {busy ? <Spinner/> : <><Post/><h2>No letters yet.</h2>
      <p>Start an exchange for your group, or join one with an invitation.</p></>}
    </Sheet>}
    {more && <Button tone="plain" disabled={busy} onClick={next}>Load more</Button>}
  </div>;
}
const options = (key:'currency'|'timeZone') => typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf(key) : [];
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export function Entry({ intent, invite, busy, notify, submit, back }: Task & {
  intent:'create'|'join'; invite:string; submit:(data:CreateExchange|JoinExchange)=>void; back:()=>void;
}) {
  const create = intent === 'create';
  const [zone,setZone] = useState(localZone);
  const [currency,setCurrency] = useState('INR');
  const [playing,setPlaying] = useState(true);
  const [codes] = useState(()=> Array.from(new Set(['INR','USD','EUR','GBP','CAD','AUD','SGD','JPY',...options('currency')])));
  const [zones] = useState(()=>Array.from(new Set([localZone(), 'UTC', ...options('timeZone')])));
  const precision = new Intl.NumberFormat('en', {style:'currency',currency}).resolvedOptions().maximumFractionDigits ?? 2;
  const min = 1 / 10 ** Math.min(2, precision);
  function enter(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (key:string)=>String(data.get(key)??'').trim();
    const person = {displayName:value('displayName'), city:value('city')};
    if (create) {
      submit({...person, name:value('name'), currency, budget:Number(value('budget')), deadline:value('deadline'), timezone:zone, participating:playing});
    } else {
      const key = invitation(value('invite'));
      if (!key) return notify('Paste the full invite link or code from your organiser.', 'error');
      submit({...person, invite:key});
    }
  }
  return <div className={s.constrained}>
    <Button tone="ghost" disabled={busy} onClick={back}><ArrowLeft/>My exchanges</Button>
    <Sheet className={s.entry}>
      <div><p className={s.kicker}>{create ? 'From the organiser' : 'An invitation'}</p>
        <h1>{create ? <>New <i>exchange</i></> : <>Join an <i>exchange</i></>}</h1>
      </div>
      <form className={s.stackLarge} onSubmit={enter}>
        {create ? <>
          <label>Exchange name<input name="name" required maxLength={64} placeholder="The studio gift swap"/></label>
          <div className={s.budget}>
            <label>Gift budget<input name="budget" required type="number" min={min} max="10000000" step={min} inputMode="decimal" placeholder="1000"/></label>
            <label>Currency<select value={currency} onChange={e=>setCurrency(e.target.value)}>{codes.map(code=><option key={code}>{code}</option>)}</select></label>
          </div>
          <div className={s.two}>
            <label>Gift day<input type="date" name="deadline" required min={dayInZone(zone)} max={dayInZone(zone,366)} defaultValue={nextChristmas(zone)} /></label>
            <label>Exchange time zone<select value={zone} onChange={e=>setZone(e.target.value)}>{zones.map(z=><option key={z} value={z}>{z.replaceAll('_',' ')}</option>)}</select></label>
          </div>
        </> : <label>Invitation link or code<input name="invite" required autoCapitalize="none" autoComplete="off" spellCheck={false}
          maxLength={2048} defaultValue={invite} placeholder="Paste your invitation here" /></label>}
        <div className={s.two}>
          <label>Your display name<input name="displayName" required maxLength={48} placeholder="Alex"/></label>
          <label>City (optional)<input name="city" maxLength={64} placeholder="Patna"/></label>
        </div>
        <p className={s.fine}>Your display name and city are visible to this group. Use a name nobody else here shares.</p>
        {create && <>
          <label className={s.check}><input type="checkbox" checked={playing} onChange={e=>setPlaying(e.target.checked)}/>
            <span>Count me in as a participant
              <small>{playing ? 'You’ll organise and draw a name too.' : 'You’ll organise only. You won’t give or receive a gift.'}</small>
            </span>
          </label>
          <p className={s.fine}>You’ll need 3 to 30 players. The date, budget and your role are fixed once created. You arrange payment and delivery outside the app.</p>
        </>}
        <Button type="submit" disabled={busy} tone="red">{busy ? <Spinner text="One moment…"/> : <>{create ? 'Create exchange' : 'Join exchange'} <ArrowRight/></>}</Button>
      </form>
    </Sheet>
  </div>;
}
