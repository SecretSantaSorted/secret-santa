import { useEffect, useRef, useState } from 'react';
import { EyeOff, LockKeyhole, MailOpen, MapPin, ShieldCheck } from 'lucide-react';
import type { Recipient } from '@santa/contracts';
import { Button, Dialog, Post, Sheet } from './Common';
import { Wishes } from './Wishlist';
import type { RoomActions } from './types';
import s from './mail.module.css';

export function Match({ room, busy, send, notify }:RoomActions) {
  const [recipient,setRecipient] = useState<Recipient|null>(null);
  const [confirm,setConfirm] = useState<boolean|null>(null);
  const [revision,setRevision] = useState(0);
  const { me } = room;
  const generation = useRef(0);
  const open = async()=>{
    const current = ++generation.current;
    const result = await send('reveal',{});
    if (result?.recipient && !document.hidden && generation.current === current) setRecipient(result.recipient);
  };
  const hide = ()=>{
    generation.current++;
    setRecipient(null);
    setConfirm(null);
  };
  useEffect(()=>{
    const conceal = ()=>{if(document.hidden) hide();};
    document.addEventListener('visibilitychange',conceal);
    window.addEventListener('pagehide',hide);
    return ()=>{
      generation.current++;
      document.removeEventListener('visibilitychange',conceal);
      window.removeEventListener('pagehide',hide);
    };
  },[]);
  useEffect(()=>{
    if (!recipient) return;
    const timer = window.setTimeout(hide, 90_000);
    return ()=>clearTimeout(timer);
  }, [recipient]);
  function ask(locked:boolean) {setRevision(room.version); setConfirm(locked);}
  async function lock(locked:boolean) {
    setConfirm(null);
    if (await send('lock',{locked,assignmentVersion:me.assignmentVersion},revision))
      notify(locked ? 'Gift protected. A late change can’t reassign this purchase.' : 'Purchase protection removed.');
  }
  return <Sheet className={s.match}>
    {me.assignmentVersion > 1 && !me.opened && <div className={s.note} role="status">
      <strong>Your match changed.</strong> Ignore your earlier result. Open the latest envelope before you buy anything.
    </div>}
    {recipient ? <div className={s.revealed}>
      <div className={s.headingRow}>
        <p className={s.kicker}>You’re shopping for</p>
        <Button small tone="plain" onClick={hide}><EyeOff/>Hide my match</Button>
      </div>
      <h2>{recipient.displayName}</h2>
      {recipient.city && <p className={s.inline}><MapPin/>{recipient.city}</p>}
      <Wishes items={recipient.wishlist} avoid={recipient.avoid} recipient />
      <p className={s.fine}>This hides when you switch tabs or after 90 seconds. You can open it again.</p>
    </div> : <div className={s.sealed}>
      <p className={s.kicker}>For {me.displayName} · Private</p>
      <Post/>
      <h2>{me.assignmentVersion>1 && !me.opened ? 'A fresh envelope' : 'Your secret is here.'}</h2>
      <p>Check nobody’s looking before you open it.</p>
      <Button disabled={busy} tone="red" onClick={open}><MailOpen/>Reveal my match</Button>
    </div>}
    {me.opened && (recipient || me.locked) && <div className={s.purchase}>
      <div className={s.stackSmall}>
        <strong className={s.inline}><ShieldCheck/>{me.locked ? 'Gift protected' : 'Already bought the gift?'}</strong>
        <p className={s.fine}>{me.locked ? 'This match is protected during a late change.' : 'Confirm to keep this match if someone leaves.'}</p>
      </div>
      <Button small tone={me.locked ? 'plain' : 'pine'} disabled={busy} onClick={()=>ask(!me.locked)}>
        <LockKeyhole/>{me.locked ? 'Undo purchase' : 'I’ve bought the gift'}
      </Button>
    </div>}
    {confirm !== null && <Dialog id="confirm-gift" title={confirm ? 'Protect this gift?' : 'Remove protection?'}
      cancel={()=>setConfirm(null)} busy={busy} confirm={confirm ? 'Protect my gift' : 'Undo protection'} submit={()=>lock(confirm)}>
      <p>{confirm ? 'This keeps your current match fixed. It may prevent a dropout if no safe change is possible.' :
        'You might be given a different person if someone drops out. Only continue if you no longer need this gift protected.'}</p>
    </Dialog>}
  </Sheet>;
}
