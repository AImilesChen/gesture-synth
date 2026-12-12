'use client';

import { usePathname } from 'next/navigation';
import { AccountArea } from '@/components/AccountArea';
import type { SiteConfig } from '../../lib/site-config';
import { uiStringsFor } from '../../lib/ui-strings';

type Props = { config: SiteConfig };

function Brand({ config }: { config: SiteConfig }) {
  return <a className="brand" href="/">{config.brandLogo && <img src={config.brandLogo} alt="" width={32} height={32} />}{config.brandName}</a>;
}

export function SiteHeader({ config }: Props) {
  const currentPath = usePathname();
  const t = uiStringsFor(config.language);
  return <>
    <a className="skip-link" href="#main-content">{t.skip}</a>
    <header className="site-header"><div className="shell chrome-row">
      <Brand config={config} />
      <nav aria-label={t.mainNav}>{config.nav.map(link => <a key={link.href} href={link.href} aria-current={currentPath?.replace(/\/$/, '') === link.href.replace(/\/$/, '') ? 'page' : undefined}>{link.label}</a>)}</nav>
      <AccountArea className="account-link" />
    </div></header>
  </>;
}

export function SiteFooter({ config }: Props) {
  const t = uiStringsFor(config.language);
  return <footer className="site-footer"><div className="shell footer-grid">
    <div><Brand config={config} />{config.footerNote && <p>{config.footerNote}</p>}{config.contactEmail && <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>}<a href="https://shipsite.ai/">{t.shipsite}</a></div>
    {config.footerGroups?.map(group => <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2>{group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</nav>)}
  </div></footer>;
}
