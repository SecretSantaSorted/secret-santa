import { useEffect, useState } from 'react';
import type { Wish } from '@santa/contracts';
import { ArrowUpRight, Check, Gift, LockKeyhole, Plus, Trash2 } from 'lucide-react';
import { dayInZone, hasUnsavedWishlist, safeWishLink } from '../../lib/policy';
import { Button, PrivacyBlurb, Sheet } from './Common';
import type { RoomActions } from './types';
import s from './mail.module.css';

export function Wishes({items,avoid,recipient=false}: {items:Wish[];avoid:string;recipient?:boolean}) {
  return <div className={s.stack}>
    {items.length ? <ol className={s.wishes}>{items.map((item,index)=>{
      const link = safeWishLink(item.url);
      return <li key={index}><span aria-hidden="true">0{index+1}</span>
        <div><strong>{item.title}</strong>{item.note && <p>{item.note}</p>}
          {link && <a className={s.textLink} href={link.href} target="_blank" rel="noopener noreferrer nofollow ugc"
            referrerPolicy="no-referrer">{link.hostname} <ArrowUpRight size={16}/></a>}</div>
      </li>;
    })}</ol> : <p>{recipient ? 'They didn’t add any wishes. A thoughtful surprise within budget is perfect.' : 'You didn’t add any wishes.'}</p>}
    {avoid && <div className={s.inset}><strong>A little note</strong><p>{avoid}</p></div>}
    {items.some(item=>!!item.url) && <p className={s.fine}>Links are shared by members. Check the destination before opening.</p>}
  </div>;
}

interface Draft extends Wish { id:number }
export function Wishlist({room,send,busy,notify,onDirty}:RoomActions & {onDirty?:(dirty:boolean)=>void}) {
  const {me} = room;
  const [draft,setDraft] = useState<Draft[]>(()=>me.wishlist.length ? me.wishlist.map((item,id)=>({...item,id})) : [{id:0,title:''}]);
  const [avoid,setAvoid] = useState(me.avoid);
  const expired = dayInZone(room.timezone) > room.deadline;
  const editable = room.status === 'open' && !expired;
  const dirty = editable && hasUnsavedWishlist(draft, me.wishlist, avoid, me.avoid);
  useEffect(()=>{
    onDirty?.(dirty);
    return ()=>onDirty?.(false);
  },[dirty,onDirty]);
  function change(id:number, field:keyof Wish, value:string) {
    setDraft(previous=>previous.map(item=>item.id === id ? {...item,[field]:value} : item));
  }
  async function save() {
    const wishlist:Wish[] = [];
    for (const item of draft) {
      const title = item.title.trim(), url = item.url?.trim() || '', note = item.note?.trim() || '';
      if (!title && !url && !note) continue;
      if (!title) return notify('Give every wish with a link or note a title.', 'error');
      if (url && !safeWishLink(url)) return notify('Use an https:// link without sign-in details.', 'error');
      wishlist.push({ title,url,note });
    }
    const trimmedAvoid = avoid.trim();
    if (await send('profile',{wishlist,avoid:trimmedAvoid})) {
      setDraft(wishlist.length ? wishlist.map((item,id)=>({...item,id})) : [{id:0,title:''}]);
      setAvoid(trimmedAvoid);
      notify('Your private wishlist has been saved.');
    }
  }
  return <Sheet className={s.stack}>
    <div className={s.headingRow}><h2>My wishlist</h2><div className={s.actions}>{dirty && <span className={s.unsavedTag} role="status">Unsaved changes</span>}<span className={s.tag}><LockKeyhole/>Private</span></div></div>
    <PrivacyBlurb/>
    {!editable ? <>
      <div className={s.note}>{room.status !== 'open' ? 'The draw is complete. Your wishlist is now read-only.' : 'Gift day has passed. Your wishlist is now read-only.'}</div><Wishes items={me.wishlist} avoid={me.avoid}/>
    </> : <form className={s.stack} onSubmit={event=>{event.preventDefault(); void save();}}>
      {!draft.length && <p className={s.note}>No wishes listed. Add a gift idea below, or save to clear your wishlist.</p>}
      {draft.map((item,index)=><fieldset className={s.wishForm} key={item.id}>
        <legend>Wish {index+1}</legend>
        <div className={s.stack}>
          <label>Gift idea<input autoComplete="off" maxLength={80} placeholder="A linen notebook" value={item.title} onChange={e=>change(item.id,'title',e.target.value)}/></label>
          <label>Link (optional)<input autoComplete="off" type="url" maxLength={400} placeholder="https://" value={item.url??''} onChange={e=>change(item.id,'url',e.target.value)}/></label>
          <label>Note (optional)<input autoComplete="off" maxLength={160} placeholder="I love plain pages and deep green covers." value={item.note??''} onChange={e=>change(item.id,'note',e.target.value)}/></label>
          <Button small tone="ghost" aria-label={'Remove wish '+(index+1)} onClick={()=>setDraft(draft.filter(d=>d.id !== item.id))}><Trash2/>Remove wish</Button>
        </div>
      </fieldset>)}
      {draft.length < 5 && <Button small tone="plain" onClick={()=>setDraft([...draft,{id:Math.max(-1,...draft.map(d=>d.id))+1,title:''}])}><Plus/>Add a wish</Button>}
      <label>Preferences or things to avoid (optional)<input autoComplete="off" maxLength={240} value={avoid} onChange={e=>setAvoid(e.target.value)} placeholder="No scented candles, please."/></label>
      <p className={s.fine}>Up to five ideas. Empty ideas are skipped.</p>
      <div className={s.actions}>
        <Button tone="red" type="submit" disabled={busy}><Check/>Save wishlist</Button>
        <span className={s.inline}><Gift/>{me.wishlist.length} saved</span>
      </div>
    </form>}
  </Sheet>;
}
