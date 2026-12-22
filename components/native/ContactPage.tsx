import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import ContactForm from './ContactForm';
import type { NativeRouteProps } from './registry';

export default function ContactPage({config, content}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <><SiteHeader config={config}/><main id="main-content" className="shell inner-page contact-page">
    <header className="policy-intro"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></header>
    <div className="contact-layout"><div id="contact-form"><span id="withdraw"/><ContactForm t={t}/></div><aside aria-label={t.contactHelp}>{config.contactEmail && <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>}{content.sections.map(s => <section id={s.id} key={s.id}><h2>{s.title}</h2><p><Inline text={s.body}/></p>{s.id === "account" && <p><a href="#withdraw">Withdraw from contract</a></p>}{s.items?.length ? <ul>{s.items.map(item => <li key={item.title}><strong>{item.title}</strong> <Inline text={item.body}/></li>)}</ul> : null}</section>)}</aside></div>
    {content.ctas.map(link => <a className="quiet" href={link.href} key={link.href}>{link.label}</a>)}
    <a className="quiet" href="/">{config.brandName}</a>
  </main><SiteFooter config={config}/></>;
}
