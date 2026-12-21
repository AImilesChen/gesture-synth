'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import ExportBalance from './ExportBalance';
import { AccountAreaView, Avatar, displayName, useAccount } from '@/components/AccountArea';
import type { SiteConfig } from '../../lib/site-config';
import { uiStringsFor } from '../../lib/ui-strings';

type Props = { config: SiteConfig };

function Brand({ config }: { config: SiteConfig }) {
  return <a className="brand" href="/">{config.brandLogo && <img src={config.brandLogo} alt="" width={32} height={32} />}{config.brandName}</a>;
}

type Panel = 'navigation' | 'account' | null;

export function SiteHeader({ config }: Props) {
  const path = usePathname();
  const home = path === '/';
  const pricing = path.replace(/\/$/, '') === '/pricing';
  const t = uiStringsFor(config.language);
  const account = useAccount();
  const signedIn = account.status === 'signed-in';
  const paid = signedIn && account.plan !== 'free';
  const planName = (plan: string) => plan === 'pro-annual' ? t.planAnnual : plan === 'pro' ? t.planMonthly : t.planFree;
  const showUpgrade = config.publicSalesAllowed && !pricing && !paid && !(signedIn && account.subscription);
  const [panel, setPanel] = useState<Panel>(null);
  const [active, setActive] = useState('#instrument');
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const navId = useId();
  const accountId = useId();

  useEffect(() => {
    if (!home) return;
    const guide = document.getElementById('what-is-gesture-synth');
    const midi = document.getElementById('midi');
    const update = () => {
      const line = (header.current?.offsetHeight ?? 0) + 38;
      setActive(midi && midi.getBoundingClientRect().top <= line && midi.getBoundingClientRect().bottom > line
        ? '#midi' : guide && guide.getBoundingClientRect().top <= line ? '#gestures' : '#instrument');
    };
    update();
    window.addEventListener('scroll',update,{passive:true});
    window.addEventListener('resize',update);
    return () => {window.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
  },[home]);

  useEffect(() => {
    if (!panel) return;
    const dismiss = (e: Event) => {
      if (!header.current?.contains(e.target as Node)) setPanel(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPanel(null);
        (panel === 'navigation' ? menuButton : accountButton).current?.focus();
      }
    };
    const close = () => setPanel(null);
    const compact = window.matchMedia('(max-width: 960px)');
    compact.addEventListener('change',close);
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('focusin',dismiss);
    document.addEventListener('keydown',escape);
    return () => {
      compact.removeEventListener('change',close);
      document.removeEventListener('pointerdown',dismiss);
      document.removeEventListener('focusin',dismiss);
      document.removeEventListener('keydown',escape);
    };
  },[panel]);

  const upgrade = showUpgrade && <a className="nav-upgrade" href="/pricing/"
    data-shipsite-cta="true" data-shipsite-offer="pro" data-shipsite-variant="header_upgrade" data-shipsite-moment="page">
    {t.upgradePro}<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 13 13 3M4 3h9v9"/></svg>
  </a>;
  return <>
    <a className="skip-link" href="#main-content">{t.skip}</a>
    <header ref={header} className="site-header" onClick={e=>{
      if ((e.target as Element).closest('a, [data-shipsite-sign-out]')) setPanel(null);
    }}>
      <div className="shell synth-nav">
        <Brand config={config} />
        <button className="nav-toggle" ref={menuButton} type="button" aria-label={t.menu} aria-controls={navId}
          aria-expanded={panel==='navigation'} onClick={()=>setPanel(panel==='navigation'?null:'navigation')}>
          <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
            <path d={panel==='navigation'?'M5 5l14 14M5 19 19 5':'M3 5h18M3 12h18M3 19h18'}/>
          </svg>
        </button>
        <nav className="main-links" id={navId} aria-label={t.mainNav} data-open={panel==='navigation'}>
          {config.nav.map(link=>{
            const anchor = link.href.startsWith('/#');
            const href = home && anchor ? link.href.slice(1) : link.href;
            const current = anchor ? home && href===active : path.replace(/\/$/,'')===href.replace(/\/$/,'');
            return <a key={link.href} href={href} aria-current={current ? (anchor?'location':'page') : undefined}>
              {link.href==='/#instrument' && <svg width="14" height="16" viewBox="0 0 14 16" aria-hidden="true"><path fill="currentColor" d="M2 2q0-1.5 1.4-.7L13 7q1.4 1 0 2l-9.6 5.7Q2 15.5 2 14Z"/></svg>}
              {link.label}
            </a>;
          })}
          {upgrade}
        </nav>
        <div className="nav-actions">
          {!signedIn && <AccountAreaView account={account} className="nav-login"/>}
          {upgrade}
          {signedIn && <>
            <button ref={accountButton} type="button" className="profile-toggle" aria-controls={accountId}
              aria-label={t.account+' · '+displayName(account.user)+' · '+planName(account.plan)}
              aria-expanded={panel==='account'} onClick={()=>setPanel(panel==='account'?null:'account')}>
              {paid && <span className="plan-badge">{planName(account.plan)}</span>}
              <Avatar user={account.user}/>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
            </button>
            {panel==='account' && <div className="nav-profile" id={accountId}>
              <AccountAreaView account={account} layout="list" planName={planName}
                pricingHref={showUpgrade?'/pricing/':''}
                accountDetails={paid && <ExportBalance key={account.plan} plan={account.plan} t={t}/>}/>
            </div>}
          </>}
        </div>
      </div>
    </header>
  </>;
}

export function SiteFooter({ config }: Props) {
  const t = uiStringsFor(config.language);
  return <footer className="site-footer"><div className="shell footer-grid">
    <div><Brand config={config} />{config.footerNote && <p>{config.footerNote}</p>}{config.contactEmail && <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>}<a href="https://shipsite.ai/">{t.shipsite}</a></div>
    {config.footerGroups?.map(group => <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2>{group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</nav>)}
  </div></footer>;
}
