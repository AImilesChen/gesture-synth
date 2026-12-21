'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '../AccountArea';

type Availability = 'checking' | 'ready' | 'offline';
let loading: Promise<Availability> | undefined;
function checkCheckout(): Promise<Availability> {
  loading ??= fetch('/api/pay/status', {cache:'no-store'})
    .then(r => r.ok ? r.json() : null)
    .then((data): Availability => data?.checkoutAvailable === true ? 'ready' : 'offline')
    .catch((): Availability => 'offline')
    .finally(() => { loading = undefined; });
  return loading;
}

export default function CheckoutLink({plan, enabled, rate}: {plan:'pro'|'pro-annual'; enabled:boolean; rate:string}) {
  const account = useAccount();
  const [state, setState] = useState<Availability>('checking');
  useEffect(() => {
    if (enabled) void checkCheckout().then(setState);
  }, [enabled]);
  if (account.status === 'signed-in' && account.subscription) {
    return <a className="button primary" href="/api/pay/portal" data-shipsite-billing-portal>Manage billing</a>;
  }
  if (!enabled || state === 'offline') return <p role="status">Checkout is temporarily unavailable. <a href="/contact/">Contact support</a></p>;
  if (state === 'checking' || account.status === 'loading') return <p className="plan-check" role="status">Checking availability…</p>;
  return <><a className="button primary" href={`/api/pay/checkout?plan=${plan}`} data-shipsite-checkout data-product={plan}
    data-shipsite-offer={plan} data-shipsite-moment="page"
    data-shipsite-variant={account.status === 'signed-out' ? 'pricing_guest' : 'pricing_free'}>Get Pro · {rate}</a>
    <small>{account.status === 'signed-out' ? 'Sign in with Google, then check out with Stripe.' : 'Continue to Stripe checkout.'}</small></>;
}
