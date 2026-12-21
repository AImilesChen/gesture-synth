'use client';

import { useEffect, useState } from 'react';
import type { UiStrings } from '../../lib/ui-strings';

type Balance = { left: number; total: number };

export default function ExportBalance({plan, t}: {plan: string; t: UiStrings}) {
  const [balance, setBalance] = useState<Balance | null | undefined>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    let active = true;
    async function read() {
      try {
        const response = await fetch('/api/pay/entitlement', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const total = data?.limits?.export_batches_per_month;
        const left = data?.remaining_batches;
        if (data?.plan !== plan || !Number.isSafeInteger(total) || total < 1 ||
            !Number.isSafeInteger(left) || left < 0 || left > total) throw new Error();
        if (active) setBalance({left, total});
      } catch {
        if (active) setBalance(null);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void read();
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [plan,attempt]);

  return <div className="export-balance" aria-live="polite">
    {balance === undefined ? t.quotaLoading : balance === null ? <>
      {t.quotaUnavailable} <button type="button" onClick={() => {setBalance(undefined);setAttempt(n=>n+1);}}>{t.tryAgain}</button>
    </> : <>
      <div>{t.monthlyBalance} <strong>{balance.left} / {balance.total}</strong></div>
      <progress aria-label={t.monthlyBalance} value={balance.left} max={balance.total}/>
      <small>{t.quotaReset}</small>
    </>}
  </div>;
}
