import { useEffect, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { AlertCircle, Check, Gift, LoaderCircle, X } from 'lucide-react';
import s from './mail.module.css';

export interface NoticeData { kind: 'error' | 'ok' | 'info'; text: string }
export interface Task {
  busy: boolean;
  notify: (text: string, kind?: NoticeData['kind']) => void;
}
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'pine' | 'red' | 'plain' | 'ghost' | 'gold' | 'cream';
  small?: boolean;
};
export function Button({ tone='pine', small=false, type='button', className, ...props }: ButtonProps) {
  return <button type={type} className={[s.button, s[tone], small && s.small, className].filter(Boolean).join(' ')} {...props} />;
}
export function Notice({ value, dismiss }: {value:NoticeData; dismiss:()=>void}) {
  return <div className={s.notice + ' ' + s[value.kind]} role={value.kind === 'error' ? 'alert' : 'status'}>
    {value.kind === 'error' ? <AlertCircle size={20} /> : <Check size={20} />}
    <span>{value.text}</span>
    <button type="button" onClick={dismiss} aria-label="Dismiss message"><X size={18}/></button>
  </div>;
}
export function Spinner({ text = 'Opening your mail…' }: {text?:string}) {
  return <span className={s.spinner} role="status"><LoaderCircle size={22} />{text}</span>;
}
export function Seal() {
  return <span aria-hidden="true" className={s.seal}><Gift size={29} strokeWidth={1.6}/></span>;
}
/** A miniature letter, built from flat layers of stationery rather than images. */
export function Post({big = false}: {big?:boolean}) {
  return <div className={s.illustration + (big ? ' ' + s.largeArt : '')} aria-hidden="true">
    <div className={s.sparkles}><span>✦</span><span>✴</span><span>✦</span><span>✴</span></div>
    <div className={s.envelope}><div className={s.flap}/><Seal/></div>
  </div>;
}
export function Sheet({ children, className = '' }: {children:ReactNode; className?:string}) {
  return <section className={s.sheet + ' ' + className}>{children}</section>;
}

export function Dialog({ id, title, children, cancel, busy, confirm, submit, danger = false, allow = true }: {
  id: string; title:string; children:ReactNode; cancel:()=>void; busy:boolean;
  confirm:string; submit:()=>void; danger?:boolean; allow?:boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog className={s.dialog} ref={ref} aria-labelledby={id}
    onCancel={event => {event.preventDefault(); if (!busy) cancel();}}>
    <div className={s.stack}>
      <h2 id={id}>{title}</h2>
      {children}
      <div className={s.dialogActions}>
        <Button disabled={busy} tone="plain" onClick={cancel}>Cancel</Button>
        <Button disabled={busy || !allow} tone={danger ? 'red' : 'pine'} onClick={submit}>
          {busy ? <Spinner text="Working…" /> : confirm}
        </Button>
      </div>
    </div>
  </dialog>;
}
export function PrivacyBlurb() {
  return <p className={s.fine}>Only your current Santa can open your wishlist in the app. A previous Santa may remember what they saw. Keep addresses, sensitive information and personal details off the list.</p>;
}
