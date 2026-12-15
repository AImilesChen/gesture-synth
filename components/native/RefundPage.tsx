import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { Inline } from './HomePage';
import type { NativeRouteProps } from './registry';

export default function RefundPage({ config, content }: NativeRouteProps) {
  return <><SiteHeader config={config}/><main id="main-content" className="shell inner-page refunds-page">
    <header className="policy-intro"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></header>
    <div className="refund-request">{content.ctas.map(link => <a key={link.href} className="button primary" href={link.href}>{link.label}</a>)}</div>
    <article className="refund-policy">{content.sections.map(s => <section className="policy-section" id={s.id} key={s.id}><h2>{s.title}</h2><div className="ss-flow">{(s.id === 'refund' ? s.body.split(/(?<=\.) (?=A subscription|Refunds:|Nothing here)/) : [s.body]).map(paragraph => <p key={paragraph}><Inline text={paragraph}/></p>)}</div></section>)}
      <a className="quiet" href="/">{config.brandName}</a>
    </article>
  </main><SiteFooter config={config}/></>;
}
