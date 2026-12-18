import { useState } from 'react';
import { Check, LockKeyhole, Plus, Unlink, X } from 'lucide-react';
import { Button, Sheet } from './Common';
import type { RoomActions } from './types';
import s from './mail.module.css';

function Personal({room,busy,send,notify}:RoomActions) {
  const [blocked,setBlocked] = useState(room.me.blocked);
  const others = room.members.filter(m=>m.participating && m.id !== room.me.id);
  const frozen = room.status !== 'open';
  async function save() {
    if (await send('profile',{blocked:blocked.filter(id=>others.some(p=>p.id === id))})) notify('Your private exclusions are saved.');
  }
  return <Sheet className={s.stack}>
    <div className={s.headingRow}><h2>Who can’t I shop for?</h2><span className={s.tag}><LockKeyhole/>Private</span></div>
    <p>Tick anyone you shouldn’t draw. This is one-way: they could still draw you. The organiser can’t see your selections.</p>
    {others.length ? <div className={s.optionList}>
      {others.map(person=><label className={s.check} key={person.id}>
        <input type="checkbox" checked={blocked.includes(person.id)} disabled={frozen} onChange={e=>setBlocked(e.target.checked
          ? [...blocked,person.id] : blocked.filter(id=>id !== person.id))}/>{person.displayName}
      </label>)}
    </div> : <p className={s.note}>People will appear here as they join.</p>}
    {!frozen && others.length > 0 && <>
      {others.every(p=>blocked.includes(p.id)) && <p className={s.note}>You’ve ruled out everyone currently in the draw. You’ll need more participants or fewer restrictions.</p>}
      <Button disabled={busy} onClick={save}><Check/>Save private exclusions</Button>
    </>}
  </Sheet>;
}

function Pairs({room,busy,send,notify}:RoomActions) {
  const players = room.members.filter(m=>m.participating);
  const current = room.exclusions ?? [];
  const [a,setA] = useState(''), [b,setB] = useState('');
  const name = (id:string)=>players.find(m=>m.id===id)?.displayName ?? 'Former participant';
  const editable = room.status === 'open';
  async function add() {
    if (!a || !b || a === b) return notify('Select two different people.', 'error');
    if (current.some(pair=>pair.includes(a)&&pair.includes(b))) return notify('This pair is already excluded.', 'error');
    if (await send('exclusions',{exclusions:[...current,[a,b]]})) {
      setA(''); setB(''); notify('Pair excluded in both directions.');
    }
  }
  async function remove(index:number) {
    if (await send('exclusions',{exclusions:current.filter((_,i)=>i !== index)})) notify('Pair rule removed.');
  }
  return <Sheet className={s.stack}>
    <p className={s.kicker}>Organiser only</p><h2>Keep a pair apart</h2>
    <p>Pick two people who should never draw each other, such as partners. This rule works both ways.</p>
    {editable && players.length >= 2 && <>
      <div className={s.two}>
        <label>First person<select value={a} onChange={e=>{setA(e.target.value);setB('');}}>
          <option value="">Choose someone</option>{players.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}
        </select></label>
        <label>Second person<select value={b} onChange={e=>setB(e.target.value)}>
          <option value="">Choose someone</option>{players.filter(p=>p.id!==a).map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}
        </select></label>
      </div>
      <Button tone="plain" disabled={busy || !a || !b} onClick={add}><Plus/>Exclude pair</Button>
    </>}
    {current.length ? <ul className={s.list}>
      {current.map(([left,right],i)=><li className={s.row} key={left+right}>
        <span className={s.inline}>{name(left)} <Unlink/>{name(right)}</span>
        {editable && <Button small tone="ghost" disabled={busy} onClick={()=>remove(i)} aria-label={'Remove rule for ' + name(left) + ' and ' + name(right)}><X/>Remove</Button>}
      </li>)}
    </ul> : <p className={s.note}>{players.length < 2 ? 'Wait for at least two participants to join.' : 'No pair exclusions yet.'}</p>}
  </Sheet>;
}

export function Rules(props:RoomActions) {
  const {room} = props;
  return <div className={s.stack}>
    <p className={s.note}>Nobody draws themselves. Everyone gives and receives exactly one gift. {room.status === 'drawn' ? 'Rules are fixed after the draw.' : 'If the rules make a draw impossible, nothing changes.'}</p>
    {room.participating && <Personal key={room.me.blocked.join('.')} {...props}/>}
    {room.role === 'host' && <Pairs key={room.members.map(m=>m.id).join('.')} {...props}/>}
  </div>;
}
