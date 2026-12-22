'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UiStrings } from '../../lib/ui-strings';

export default function ContactForm({ t, contactEmail }: { t: UiStrings; contactEmail?: string | null }) {
  const [ready, setReady] = useState(false);
  const [receipt, setReceipt] = useState<{reference: string; receivedAt: string; text: string} | null>(null);
  useEffect(() => setReady(true), []);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const attempt = useRef<{key:string; body:string} | null>(null);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') ?? '').trim();
    const details = String(data.get('message') ?? '').trim();
    const name = String(data.get('name') ?? '').trim();
    if (!details || !name) {
      setStatus(t.contactMissing);
      form.querySelector<HTMLInputElement | HTMLTextAreaElement>(!details ? 'textarea' : '[name=name]')?.focus();
      return;
    }
    const message = 'I withdraw from my Gesture Synth Pro contract. Subscription details: ' + details;
    const body = JSON.stringify({email, message, name});
    setReceipt(null);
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
      if (typeof result.reference === 'string' && typeof result.receivedAt === 'string') {
        const {reference, receivedAt} = result;
        setReceipt({
          reference,
          receivedAt,
          text: ['Gesture Synth · mileschen', 'Reference ' + reference, 'Received ' + receivedAt,
            name, email, message, contactEmail ? 'Contact ' + contactEmail : ''].filter(Boolean).join('\n'),
        });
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
    <h2 id="withdraw-title">Withdraw from contract</h2>
    <p>Use this form to exercise your right of withdrawal where it applies. To stop future renewals, open <a href="/api/pay/portal">Manage billing</a>.</p>
    <label>Your name<input name="name" autoComplete="name" required maxLength={100} readOnly={pending}/></label>
    <label>{t.contactEmail}<input type="email" name="email" autoComplete="email" maxLength={254} required readOnly={pending}/></label>
    <label>Subscription details (plan, account email and date)<textarea name="message" rows={3} maxLength={3800} required readOnly={pending}/></label>
    <p className="form-note">We store your email and message to handle your request. <a href="/privacy/#support">How we use this information</a></p>
    {contactEmail && !receipt && <p>Prefer email? <a href={`mailto:${contactEmail}?subject=Gesture%20Synth%20contract%20withdrawal`}>Email your withdrawal request</a>.</p>}
    <button className="button primary" type="submit" disabled={!ready || pending}>{pending ? t.contactSending : 'Confirm withdrawal'}</button>
    <p data-shipsite-status role="status" aria-live="polite">{status}</p>
    {receipt && <div className="receipt">
      <p>Reference {receipt.reference} · Received <time dateTime={receipt.receivedAt}>{receipt.receivedAt}</time></p>
      <a download="gesture-synth-receipt.txt" href={'data:text/plain;charset=utf-8,' + encodeURIComponent(receipt.text)}>Download your receipt</a>
      {contactEmail && <p><a href={`mailto:${contactEmail}?subject=${encodeURIComponent('Gesture Synth withdrawal ' + receipt.reference)}`}>Follow up by email</a></p>}
    </div>}
    {!pending && <a href="#contact-form">Back to email contact</a>}
  </form>;
}
