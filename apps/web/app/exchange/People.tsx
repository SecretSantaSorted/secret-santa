import { useState } from 'react';
import type { ExchangeResponse, Person } from '@santa/contracts';
import { Check, Copy, Link2, Mail, UserMinus, X } from 'lucide-react';
import { dayInZone } from '../../lib/policy';
import { callbackURL } from '../../lib/transport';
import { Button, Dialog, Sheet } from './Common';
import type { SignedRoom } from './types';
import s from './mail.module.css';

function Invitation({room,invite,local,busy,send,notify,clearInvite}:SignedRoom) {
  const [copied,setCopied] = useState(false);
  const [rotate,setRotate] = useState(false);
  const expired = dayInZone(room.timezone) > room.deadline;
  const url = callbackURL() + '#invite=' + encodeURIComponent(invite);
  async function copy() {
    try {await navigator.clipboard.writeText(url); setCopied(true); notify('Invite link copied. Share it privately.');}
    catch {notify('Select the invite link and copy it manually.', 'info');}
  }
  async function replace() {
    setRotate(false);
    if (await send('invite',{})) {setCopied(false); notify('New link created. The old link no longer works.');}
  }
  return <Sheet className={s.stack}>
    <div className={s.headingRow}>
      <h2>{invite ? 'Your invite is ready.' : 'Invite people'}</h2><Mail size={26}/>
    </div>
    <p>Anyone with the link can sign in and join until the draw. Send it only to your group.</p>
    {local && <p className={s.fine}>In this preview, test the link in another browser profile on this computer.</p>}
    {invite && <>
      <label>Invite link<input readOnly value={url} onFocus={event=>event.currentTarget.select()} autoComplete="off"/></label>
      <div className={s.actions}>
        <Button disabled={busy} onClick={copy}>{copied ? <><Check/>Copied</> : <><Copy/>Copy invite link</>}</Button>
        <Button tone="ghost" disabled={busy} onClick={clearInvite}><X/>Hide link</Button>
      </div>
      <p className={s.fine}>Copy it now. After hiding it or leaving this page, you’ll need to make a new link.</p>
    </>}
    <Button tone={invite ? 'ghost' : 'plain'} small={!!invite} disabled={busy || room.count >= 30 || expired} onClick={()=>setRotate(true)}>
      <Link2/>Create a new link
    </Button>
    {expired ? <p className={s.fine}>Gift day has passed. New invitations are disabled.</p>
      : room.count>=30 && <p className={s.fine}>This exchange has reached 30 participants.</p>}
    {rotate && <Dialog id="invite-confirm" title="Replace the invitation?" cancel={()=>setRotate(false)}
      confirm="Replace link" submit={replace} busy={busy}>
      <p>The old link will stop working. You’ll need to send the new one to anyone who hasn’t joined yet.</p>
    </Dialog>}
  </Sheet>;
}

interface Preview { person:Person; version:number; repair?:ExchangeResponse['repair'] }
export function People(props:SignedRoom) {
  const {room,busy,send,notify} = props;
  const host = room.role === 'host', drawn = room.status === 'drawn';
  const [preview,setPreview] = useState<Preview|null>(null);
  const [request,setRequest] = useState(false);
  async function check(person:Person) {
    const result = await send('preview-remove',{memberId:person.id});
    if (result) setPreview({person,version:result.exchange.version,repair:result.repair});
  }
  async function commit() {
    if (!preview) return;
    setPreview(null);
    const result = await send('remove',{memberId:preview.person.id},preview.version);
    if (result) {
      const {repair} = result;
      notify(repair ? 'Draw repaired. ' + repair.changed + ' changed, ' + repair.kept + ' kept. Everyone should check their own envelope.' :
        result.invite ? 'Participant removed. The old invite was revoked; copy the new link above.' : 'Participant removed. The old invite no longer works.');
    }
  }
  async function withdraw(leaving:boolean) {
    setRequest(false);
    if (await send('withdrawal',{leaving})) notify(leaving ? 'Your request is visible to the organiser.' : 'Your request has been cancelled.');
  }
  return <div className={s.stack}>
    {host && room.status === 'open' && <Invitation {...props}/>}
    <Sheet className={s.stack}>
      <div className={s.headingRow}><h2>People</h2><span className={s.tag}>{room.count} playing</span></div>
      {host && drawn && <p>After the draw, you can only check a removal when the participant has asked to leave. You’ll see counts, never a list of matches.</p>}
      <ul className={s.list}>
        {room.members.map(person=><li key={person.id} className={s.person}>
          <span className={s.initial} aria-hidden="true">{Array.from(person.displayName)[0]}</span>
          <div className={s.personName}>
            <strong>{person.displayName}{person.id === room.me.id ? ' (you)' : ''}</strong>
            <small>{[person.city, person.role === 'host' ? person.participating ? 'Organiser & participant' : 'Organiser only' : 'Participant'].filter(Boolean).join(' · ')}</small>
            {person.leaving && host && drawn && <span className={s.tag}>Asked to leave</span>}
          </div>
          {host && person.role !== 'host' && (room.status === 'open' || (drawn && person.leaving)) &&
            <Button small tone="plain" disabled={busy} onClick={()=>check(person)}><UserMinus/>Preview removal</Button>}
        </li>)}
      </ul>
    </Sheet>
    {!host && drawn && <Sheet className={s.stack}>
      <h2>{room.me.leaving ? 'You’ve asked to leave.' : 'Change of plans?'}</h2>
      <p>Your organiser can check whether you can leave safely and confirm the change. You stay in the draw until then. You can also try to leave directly in Settings.</p>
      <Button disabled={busy} tone="plain" onClick={()=>room.me.leaving ? withdraw(false) : setRequest(true)}>
        {room.me.leaving ? 'Cancel request' : 'Request to leave'}
      </Button>
    </Sheet>}
    {request && <Dialog id="ask-leave" title="Ask to leave?" busy={busy} cancel={()=>setRequest(false)} confirm="Send request" submit={()=>withdraw(true)}>
      <p>This gives the organiser permission to preview and remove you if a safe draw is possible. They’ll see your request in People.</p>
    </Dialog>}
    {preview && <Dialog id="remove" title={'Remove '+preview.person.displayName+'?'} busy={busy}
      danger cancel={()=>setPreview(null)} confirm="Remove participant" submit={commit} allow={preview.version === room.version}>
      {preview.version !== room.version ? <p role="alert">The exchange has changed. Cancel and preview again.</p> :
        preview.repair ? <>
          <p>Everyone left in the draw will give and receive one gift. Protected gifts and exclusions stay in place.</p>
          <div className={s.repair}>
            <div><strong>{preview.repair.changed}</strong> changed</div>
            <div><strong>{preview.repair.kept}</strong> kept</div>
          </div>
          <p className={s.fine}>No changes yet. After confirming, ask everyone to check their own envelope. A former Santa may remember what they saw.</p>
        </> : <p>They’ll lose access and their private wishlist will be cleared. The old invitation stops working. Share the replacement only with people still joining.</p>}
    </Dialog>}
  </div>;
}
