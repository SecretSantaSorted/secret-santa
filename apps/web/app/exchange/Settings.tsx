import { useState } from 'react';
import { Check, Clock, LogOut, Trash2 } from 'lucide-react';
import { dayInZone } from '../../lib/policy';
import { Button, Dialog, Sheet } from './Common';
import type { RoomActions } from './types';
import s from './mail.module.css';

const descriptions = {
  'stop-playing': {
    button:'Stop playing', title:'Stay as organiser only?',
    text:'Your own wishlist and gift assignment will be removed. You’ll still manage the exchange but won’t give or receive a gift. This can’t be undone. If no safe draw remains, nothing changes.',
  },
  close: {
    button: 'Close exchange', title:'End this exchange?',
    text:'This permanently clears everyone’s wishlists, rules and assignments. Nobody can open a match again. Names and the exchange summary remain until deletion.',
  },
  delete: {
    button:'Delete exchange', title:'Delete for everyone?',
    text:'This removes the whole exchange for every member, including any matches, wishlists and activity. It cannot be undone.',
  },
  leave: {
    button:'Leave exchange', title:'Leave this exchange?',
    text:'This removes your access and wishlist. If names were drawn, you can only leave if the remaining draw can be repaired without disturbing protected gifts.',
  },
} as const;
type Confirm = keyof typeof descriptions;
export function Settings({room,send,busy,notify}:RoomActions) {
  const [confirm,setConfirm] = useState<Confirm|null>(null);
  const [typed,setTyped] = useState('');
  const [revision,setRevision] = useState(0);
  const expired = room.status === 'open' && dayInZone(room.timezone) > room.deadline;
  function ask(action:Confirm) {setConfirm(action); setRevision(room.version); setTyped('');}
  async function run() {
    if (!confirm) return;
    setConfirm(null);
    if (confirm === 'stop-playing') {
      const result = await send('stop-playing',{confirmed:true},revision);
      if (result) notify('You are now organising only.' + (result.repair
        ? ' ' + result.repair.changed + ' changed, ' + result.repair.kept + ' kept. Ask everyone to check their match.' : ''));
      return;
    }
    if (confirm === 'close') {
      if (await send('close',{},revision)) notify('Exchange closed. Private wishes and matches were cleared.');
      return;
    }
    await send(confirm,{},revision);
  }
  return <div className={s.stack}>
    <Sheet className={s.stack}>
      <h2>Your details</h2>
      {room.status === 'open' && !expired ? <form className={s.stack} onSubmit={async event=>{
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (await send('profile',{displayName:String(form.get('displayName')).trim(),city:String(form.get('city')).trim()}))
          notify('Your details have been saved.');
      }}>
        <div className={s.two}>
          <label>Display name<input name="displayName" required maxLength={48} defaultValue={room.me.displayName}/></label>
          <label>City (optional)<input name="city" maxLength={64} defaultValue={room.me.city}/></label>
        </div>
        <p className={s.fine}>Your name and city are visible to this group. These details are fixed after the draw.</p>
        <Button type="submit" disabled={busy}><Check/>Save details</Button>
      </form> : <>
        <p>{[room.me.displayName, room.me.city].filter(Boolean).join(' · ')}</p>
        {expired && <p className={s.fine}>Gift day has passed. Name and city details are now read-only.</p>}
      </>}
    </Sheet>
    <Sheet className={s.stack}>
      <h2>Exchange settings</h2>
      <p className={s.inline}><Clock/>{room.timezone}</p>
      <p className={s.fine}>Your organiser sets the budget and gift date at creation. Arrange delivery separately. Use a shared collection point or a trusted delivery service instead of putting home addresses in wishlists.</p>
      <p className={s.fine}>Small groups and restrictions can make matches easy to guess. The service processes matches to run and repair the draw. This is not end-to-end encryption.</p>
      <div className={s.actions}>
        {room.role === 'host' ? <>
          {room.status !== 'closed' && room.participating && <Button tone="plain" disabled={busy} onClick={()=>ask('stop-playing')}>Stop playing</Button>}
          {room.status !== 'closed' && <Button tone="plain" disabled={busy} onClick={()=>ask('close')}>Close exchange</Button>}
          <Button tone="red" disabled={busy} onClick={()=>ask('delete')}><Trash2/>Delete exchange</Button>
        </> : room.status !== 'closed' && <Button tone="plain" disabled={busy} onClick={()=>ask('leave')}><LogOut/>Leave exchange</Button>}
      </div>
    </Sheet>
    {confirm && <Dialog id="confirm-settings" title={descriptions[confirm].title} busy={busy}
      confirm={descriptions[confirm].button} danger submit={run} cancel={()=>setConfirm(null)}
      allow={confirm !== 'delete' || typed === 'DELETE'}>
      <p>{descriptions[confirm].text}</p>
      {confirm === 'delete' && <label>Type DELETE to confirm<input value={typed} onChange={event=>setTyped(event.target.value)} autoComplete="off"/></label>}
    </Dialog>}
  </div>;
}
