import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import Instrument from './Instrument';
import type { NativeRouteProps } from './registry';

export default function TermsPage({route, config, content}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <><SiteHeader config={config} currentPath={route.path}/>
    <main id="main-content" className="shell terms-page">
      <section className="opening" data-copy="opening">
        <h1>{content.h1}</h1>
        <p className="lead"><Inline text={content.heroText}/></p>
      </section>
      <Instrument t={t} exportPage exportEnabled={config.publicSalesAllowed}/>
      <div className="terms-text">{content.sections.map(section => <section key={section.id} id={section.id}>
        <h2>{section.title}</h2>
        <p><Inline text={section.body}/></p>
      </section>)}
        <p><a href="#instrument">{t.returnToStage}</a></p>
        <p><a href="/">{t.backToPlay}</a></p>
      </div>
    </main>
    <SiteFooter config={config} currentPath={route.path}/>
  </>;
}
