'use client';

import { useRef, useState } from 'react';
import type { Clip } from '../../lib/synth';
import type { UiStrings } from '../../lib/ui-strings';

type Props = {t: UiStrings; clips: Clip[]; alwaysOpen?: boolean; enabled?: boolean};
export default function ClipExport({t, clips, alwaysOpen, enabled = false}: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<File>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<{selection: string; key: string} | null>(null);
  const chosen = selected.flatMap(id => clips.filter(clip => clip.id === id));
  async function download() {
    if (!enabled || !chosen.length || busy) return;
    const selection = JSON.stringify(chosen.map(clip => clip.id));
    if (request.current?.selection !== selection) request.current = {selection, key: crypto.randomUUID()};
    const key = request.current.key;
    setStatus(''); setBusy(true);
    try {
      let signed: string;
      if (receipt) {
        try {
          if (receipt.size > 2048) throw Error();
          const value = JSON.parse(await receipt.text());
          if (value?.v !== 1 || typeof value.sig !== 'string') throw Error();
          signed = JSON.stringify(value);
        } catch { setStatus(t.clipReceiptBad); return; }
      } else {
        const response = await fetch('/api/export/receipt', {method: 'POST', headers: {'Content-Type':'application/json'}, body:'{}'});
        const result = await response.json();
        if (!response.ok) { setStatus(errorText(result.error)); return; }
        signed = JSON.stringify(result.receipt);
      }
      const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(signed))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      if (encoded.length > 2048) { setStatus(t.clipReceiptBad); return; }
      const response = await fetch('/api/export', {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': key, 'X-Export-Receipt': encoded}, body: JSON.stringify({clips: chosen.map(clip => ({duration_ms: clip.durationMs, notes: clip.events.map(event => ({start_ms: event.startMs, end_ms: event.startMs + event.durationMs, pitch: event.note, velocity: event.velocity}))}))})});
      if (!response.ok) { setStatus(errorText((await response.json()).error)); return; }
      const file = await response.blob();
      if (file.type !== (chosen.length === 1 ? 'audio/midi' : 'application/zip') || !file.size) throw Error();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url; link.download = chosen.length === 1 ? 'gesture-synth.mid' : 'gesture-synth.zip';
      document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      request.current = null;
      setStatus(t.clipExportDone);
    } catch { setStatus(t.clipExportFailure); }
    finally { setBusy(false); }
  }
  function errorText(error: string) {
    switch (error) {
      case 'sign_in_required': return t.clipLoginRequired;
      case 'pro_required': return t.clipProRequired;
      case 'invalid_receipt': return t.clipReceiptBad;
      case 'monthly_quota_exhausted': return t.clipQuota;
      case 'rate_limited': return t.clipRate;
      case 'export_not_connected': case 'payments_not_connected': return t.clipExportSoon;
      default: return t.clipExportFailure;
    }
  }
  return <details className="clip-export" id="clip-export" data-tool-id="paid-export" data-capability="paid-export" data-operation="paid-export" open={alwaysOpen || undefined}>
    <summary>{t.clipExport}</summary>
    {!enabled && <p>{t.clipExportSoon}</p>}
      {clips.length ? <fieldset disabled={busy}><legend>{t.selectClips}</legend>
        <div className="clip-options">{clips.map((clip, index) => <label key={clip.id}>
          <input type="checkbox" data-select-clip checked={selected.includes(clip.id)} disabled={chosen.length >= 5 && !selected.includes(clip.id)} onChange={event => setSelected(event.target.checked ? [...selected, clip.id] : selected.filter(id => id !== clip.id))}/>
          {t.clipName.replace('{number}', String(index + 1))} ({(clip.durationMs / 1000).toFixed(1)} s)
        </label>)}</div>
      </fieldset> : <p>{t.clipExportEmpty}</p>}
      <label className="receipt-input">{t.clipReceipt}<input name="receipt" data-tool-input="receipt" type="file" accept="application/json,.json" disabled={busy} onChange={event => setReceipt(event.target.files?.[0])}/></label>
      {enabled && <p>{t.clipReceiptHelp}</p>}
      <button className="button primary" type="button" aria-disabled={!enabled || !chosen.length || busy} onClick={() => void download()}>{busy ? t.clipExportBusy : t.downloadSelected}</button>
      <p>{t.clipExportPrivacy}</p>
      <p role="status" data-tool-output>{status}</p>
  </details>;
}
