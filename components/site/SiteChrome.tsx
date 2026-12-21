import type { SiteConfig } from '../../lib/site-config';
import { uiStringsFor } from '../../lib/ui-strings';

import SiteNav from './SiteNav';

type Props = { config: SiteConfig };

function Brand({ config }: { config: SiteConfig }) {
  return <a className="brand" href="/">{config.brandLogo && <img src={config.brandLogo} alt="" width={32} height={32} />}{config.brandName}</a>;
}

// Keep route metadata and the rest of the site configuration on the server.
export function SiteHeader({ config }: Props) {
  const { nav, language, publicSalesAllowed } = config;
  return <SiteNav config={{nav, language, publicSalesAllowed}} brand={<Brand config={config} />} />;
}

export function SiteFooter({ config }: Props) {
  const t = uiStringsFor(config.language);
  return <footer className="site-footer"><div className="shell footer-grid">
    <div><Brand config={config} />{config.footerNote && <p>{config.footerNote}</p>}{config.contactEmail && <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>}<a href="https://shipsite.ai/">{t.shipsite}</a></div>
    {config.footerGroups?.map(group => <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2>{group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</nav>)}
  </div></footer>;
}
