'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { UiStrings } from '../../lib/ui-strings';

export default function ContactForm({ t }: { t: UiStrings }) {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const attempt = useRef<{key:string; body:string} | null>(null);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = JSON.stringify({email: String(data.get('email')).trim(), message: String(data.get('message')).trim()});
    if (!String(data.get('message')).trim()) { setStatus(t.contactMissing); return; }
    busy.current = true;
    setPending(true);
    setStatus(t.contactSending);
    try {
      if (attempt.current?.body !== body) attempt.current = {body,key:crypto.randomUUID()};
      const response = await fetch('/api/_site/contact', {method:'POST', headers:{'Content-Type':'application/json','Idempotency-Key':attempt.current.key}, body, signal:AbortSignal.timeout(15000)});
      if (!response.ok || !(await response.json()).accepted) {
        setStatus(response.status === 429 ? t.contactRate : t.contactFailed);
        return;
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
  return <form className="message-form" data-shipsite-contact onSubmit={submit}>
    <label>{t.contactEmail}<input type="email" name="email" autoComplete="email" maxLength={254} required readOnly={pending}/></label>
    <label>{t.contactMessage}<textarea name="message" rows={7} maxLength={4000} required readOnly={pending}/></label>
    <button className="button primary" type="submit" disabled={pending}>{pending?t.contactSending:t.contactSend}</button>
    <p data-shipsite-status role="status" aria-live="polite">{status}</p>
  </form>;
}
