import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { Inline } from './HomePage';
import type { NativeRouteProps } from './registry';

export default function RefundsPage({ config, content }: NativeRouteProps) {
  return <><SiteHeader config={config}/><main id="main-content" className="shell refunds-page inner-page">
    <header className="policy-intro"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></header>
    {content.ctas.length > 0 && <div className="refund-request">{content.ctas.map(link => <a key={link.href} className="button primary" href={link.href}>{link.label}</a>)}</div>}
    <article className="refund-policy">{content.sections.map(section => <section className="policy-section" key={section.id} id={section.id}><h2>{section.title}</h2><p><Inline text={section.body}/></p></section>)}</article>
    {config.contactEmail ? <p>Contact: <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p> : null}
    <a className="quiet" href="/">{config.brandName}</a>
  </main><SiteFooter config={config}/></>;
}
