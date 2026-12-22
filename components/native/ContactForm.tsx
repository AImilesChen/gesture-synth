'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UiStrings } from '../../lib/ui-strings';

export default function ContactForm({ t }: { t: UiStrings }) {
  const [withdraw, setWithdraw] = useState(false);
  const [ready, setReady] = useState(false);
  const [receipt, setReceipt] = useState('');
  useEffect(() => {
    function readMode() {
      setWithdraw(location.hash === '#withdraw');
      setStatus('');
      setReceipt('');
    }
    readMode();
    setReady(true);
    window.addEventListener('hashchange', readMode);
    return () => window.removeEventListener('hashchange', readMode);
  }, []);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const attempt = useRef<{key:string; body:string} | null>(null);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email')).trim();
    const details = String(data.get('message')).trim();
    if (!details || (withdraw && !String(data.get('name')).trim())) {
      setStatus(t.contactMissing);
      form.querySelector<HTMLInputElement | HTMLTextAreaElement>(!details ? 'textarea' : '[name=name]')?.focus();
      return;
    }
    const message = withdraw ? 'I withdraw from my Gesture Synth Pro contract. Subscription details: ' + details : details;
    const name = withdraw ? String(data.get('name')).trim() : undefined;
    const body = JSON.stringify({email, message, name});
    setReceipt('');
    busy.current = true;
    setPending(true);
    setStatus(t.contactSending);
    try {
      if (attempt.current?.body !== body) attempt.current = {body,key:crypto.randomUUID()};
      const response = await fetch('/api/_site/contact', {method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':attempt.current.key}, body, signal:AbortSignal.timeout(15000)});
      const result = await response.json();
      if (!response.ok || !result.accepted) {
        setStatus(response.status === 429 ? t.contactRate : t.contactFailed);
        return;
      }
      if (result.reference && result.receivedAt) {
        setReceipt(['Gesture Synth · mileschen', 'Reference ' + result.reference, 'Received ' + result.receivedAt,
          name, email, message, 'Contact hello@gesturesynthonline.com'].filter(Boolean).join('\n'));
      }
      attempt.current = null;
      form.reset();
      setStatus(t.contactAccepted);
    } catch {
      setStatus(t.contactFailed);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <form method="post" action="/api/_site/contact" data-clarity-mask="true" className="message-form" data-shipsite-contact onSubmit={submit}>
    {withdraw && <>
      <h2>Withdraw from contract</h2>
      <p>Use this form to exercise your right of withdrawal where it applies. To stop future renewals instead, open <a href="/api/pay/portal">Manage billing</a>.</p>
      <label>Your name<input name="name" autoComplete="name" required maxLength={100} readOnly={pending}/></label>
    </>}
    <label>{t.contactEmail}<input type="email" name="email" autoComplete="email" maxLength={254} required readOnly={pending}/></label>
    <label>{withdraw ? 'Subscription details (plan, account email and date)' : t.contactMessage}<textarea key={withdraw ? 'withdraw' : 'support'} name="message" rows={withdraw ? 3 : 7} maxLength={withdraw ? 3800 : 4000} required readOnly={pending}/></label>
    <p className="form-note">We store your email and message to handle your request. <a href="/privacy/#support">How we use this information</a></p>
    <button className="button primary" type="submit" disabled={!ready || pending}>{pending ? t.contactSending : withdraw ? 'Confirm withdrawal' : t.contactSend}</button>
    <p data-shipsite-status role="status" aria-live="polite">{status}</p>
    {receipt && <div className="receipt"><p>{receipt.split('\n').slice(1,3).join(' · ')}</p>
      <a download="gesture-synth-receipt.txt" href={'data:text/plain;charset=utf-8,' + encodeURIComponent(receipt)}>Download your receipt</a>
      <p>This confirms receipt of your request only. For follow-up, email us with the reference.</p></div>}
    {withdraw && !pending && <a href="#contact-form">Back to general support</a>}
  </form>;
}
