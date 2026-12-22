import { CookieSettings } from '../OwnerAnalytics';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { Inline } from './HomePage';
import type { NativeRouteProps } from './registry';

export default function CookiesPage({ config, content }: NativeRouteProps) {
  return <><SiteHeader config={config}/><main id="main-content" className="shell inner-page">
    <article className="refund-policy">
      <header className="policy-intro"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p><CookieSettings /></header>
      {content.sections.map(s => <section className="policy-section" id={s.id} key={s.id}><h2>{s.title}</h2><p><Inline text={s.body}/></p></section>)}
      <a className="quiet" href="/">{config.brandName}</a>
    </article>
  </main><SiteFooter config={config}/></>;
}
