'use client';

import { useEffect, useRef, useState } from 'react';
import type { Clip } from '../../lib/synth';
import { formatMessage, type UiStrings } from '../../lib/ui-strings';
import { useAccount, refreshAccount } from '../AccountArea';
import { clipsStored } from '../../lib/clip-session';

type Props = {t: UiStrings; clips: Clip[]; enabled?: boolean};
type Batch = { ids: string[]; key: string };
type Quota = { remaining_batches: number; resets_at: string };
const storage = 'gesture-synth.export.v1';

function restore(clips: Clip[]): Batch {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) ?? 'null');
    if (typeof saved?.key === 'string' && /^[0-9a-f-]{36}$/.test(saved.key) &&
        Array.isArray(saved.ids) && saved.ids.length <= 5 && saved.ids.every((id: string) => clips.some(c => c.id === id))) return saved;
  } catch { /* Storage is optional. */ }
  return {ids: clips.slice(-1).map(c => c.id), key: crypto.randomUUID()};
}

export default function ClipExport({t, clips, enabled = false}: Props) {
  const account = useAccount();
  const paid = account.status === 'signed-in' && account.plan !== 'free';
  const panel = useRef<HTMLElement>(null);
  const [batch, setBatch] = useState<Batch>();
  const [saved, setSaved] = useState(true);
  const [quota, setQuota] = useState<Quota>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = batch?.ids.flatMap(id => clips.filter(clip => clip.id === id)) ?? [];

  function select(next: Batch) {
    setBatch(next);
    setStatus('');
    try {
      sessionStorage.setItem(storage, JSON.stringify(next));
      setSaved(clipsStored());
    } catch { setSaved(false); }
  }

  useEffect(() => {
    if (!clips.length) return;
    select(restore(clips));
    if (location.hash === '#clip-export' && panel.current) {
      panel.current.scrollIntoView({block:'start'});
    }
  }, [clips]);

  useEffect(() => {
    setQuota(undefined);
    if (!paid || !clips.length) return;
    const controller = new AbortController();
    fetch('/api/pay/entitlement', {cache:'no-store',signal:controller.signal})
      .then(r => r.ok ? r.json() : null)
      .then(value => { if (value?.resets_at && !controller.signal.aborted) setQuota(value); })
      .catch(() => { /* Download always rechecks current entitlement. */ });
    return () => controller.abort();
  }, [account, paid, clips.length]);

  function errorText(error: string) {
    switch (error) {
      case 'sign_in_required': case 'pro_required': void refreshAccount(); return t.clipRetry;
      case 'monthly_quota_exhausted': return t.clipQuota;
      case 'rate_limited': return t.clipRate;
      case 'export_not_connected': case 'payments_not_connected': return t.clipExportSoon;
      default: return t.clipExportFailure;
    }
  }

  async function download() {
    if (!enabled || !paid || !batch || !chosen.length || busy) return;
    setStatus(''); setBusy(true);
    try {
      // Request a fresh session-bound receipt on every attempt. Never persist it.
      const issued = await fetch('/api/export/receipt', {method: 'POST', headers: {'Content-Type':'application/json'}, body:'{}'});
      const result = await issued.json();
      if (!issued.ok) { setStatus(errorText(result.error)); return; }
      const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(result.receipt))))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const response = await fetch('/api/export', {
        method: 'POST',
        headers: {'Content-Type':'application/json', 'Idempotency-Key':batch.key, 'X-Export-Receipt':encoded},
        body: JSON.stringify({clips: chosen.map(clip => ({
          duration_ms: clip.durationMs,
          notes: clip.events.map(note => ({start_ms:note.startMs, end_ms:note.startMs + note.durationMs, pitch:note.note, velocity:note.velocity})),
        }))}),
      });
      if (!response.ok) { setStatus(errorText((await response.json()).error)); return; }
      const file = await response.blob();
      if (file.type !== (chosen.length === 1 ? 'audio/midi' : 'application/zip') || !file.size) throw Error();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url; link.download = chosen.length === 1 ? 'gesture-synth.mid' : 'gesture-synth.zip';
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const resets = response.headers.get('X-Resets-At');
      if (resets) setQuota({remaining_batches:Number(response.headers.get('X-Remaining-Batches')), resets_at:resets});
      setStatus(t.clipExportDone);
    } catch { setStatus(t.clipExportFailure); }
    finally { setBusy(false); }
  }

  const guest = account.status === 'signed-out';
  const locked = enabled && !paid && account.status !== 'loading' && (!guest || account.signInReady);
  const label = chosen.length > 1 ? t.downloadZip : t.downloadMidi;
  const format = chosen.length > 1 ? formatMessage(t.clipMultiple, {count:chosen.length}) : t.clipSingle;
  const action = <>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {locked ? <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/></>
        : <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>}
    </svg>
    {label}{locked && ' · Pro'}
  </>;

  return <section ref={panel} className="clip-export" id="clip-export" aria-labelledby="export-title"
    data-tool-id="paid-export" data-capability="paid-export" data-operation="paid-export">
    <h3 id="export-title">{t.clipExport}</h3>
    {!clips.length ? <p>{t.clipExportEmpty}</p> : <>
      <div className="export-layout">
        <fieldset disabled={busy}><legend>{t.selectClips}</legend>
          <div className="clip-options">{clips.map((clip, index) => <label key={clip.id}>
            <input type="checkbox" data-select-clip checked={batch?.ids.includes(clip.id) ?? false}
              disabled={!batch || (chosen.length >= 5 && !batch.ids.includes(clip.id))}
              onChange={event => batch && select({ids: event.target.checked ? [...batch.ids, clip.id] : batch.ids.filter(id => id !== clip.id), key:crypto.randomUUID()})}/>
            {t.clipName.replace('{number}', String(index + 1))} <span>{(clip.durationMs / 1000).toFixed(1)} s</span>
          </label>)}</div>
          <p className="export-format" id="export-format" aria-live="polite">
            {chosen.length ? <>{format} · {t.clipCost}</> : t.clipPick}
          </p>
          {!saved && <p role="alert">{t.clipNoStorage}</p>}
        </fieldset>
        <div className="export-action">
          {!enabled ? <p>{t.clipExportSoon}</p> : account.status === 'loading' ? <p>{t.clipCheck}</p>
            : guest && !account.signInReady ? <button type="button" className="button" onClick={() => void refreshAccount()}>{t.clipRetry}</button>
            : locked && chosen.length ? <a className="button primary" aria-describedby="export-next export-format"
                href={guest ? '/api/auth/google/start?returnTo=%2F%23clip-export' : '/pricing/'}
                data-shipsite-cta="true" data-shipsite-paywall="true" data-shipsite-offer="pro"
                data-shipsite-moment="export" data-shipsite-variant={guest ? 'export_login' : 'export_upgrade'}>{action}</a>
            : <button className="button primary" type="button" aria-describedby="export-format"
                disabled={!chosen.length || busy || !paid} onClick={() => void download()}>
                {busy ? t.clipExportBusy : action}</button>}
          {locked && <>
            {chosen.length > 0 && <p id="export-next">{guest ? t.clipLoginRequired : t.clipProRequired}</p>}
            <p><a href="/pricing/" data-shipsite-paywall="true" data-shipsite-offer="pro" data-shipsite-cta="true"
              data-shipsite-moment="result" data-shipsite-variant="after_clip">{t.clipPrice}</a> · {t.clipAllowance}</p>
          </>}
          {quota && paid && <p>{formatMessage(t.clipRemaining, {count:quota.remaining_batches, date:quota.resets_at.slice(0,10)})}</p>}
          <p role="status" data-tool-output>{status}</p>
          {(!enabled || (status && status !== t.clipExportDone)) && <a href="/contact/">{t.clipContact}</a>}
        </div>
      </div>
      <p className="export-note">{saved && <>{t.clipStorage} </>}{t.clipExportPrivacy}</p>
    </>}
  </section>;
}
