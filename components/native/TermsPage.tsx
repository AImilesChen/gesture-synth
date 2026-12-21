import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import Instrument from './Instrument';
import type { NativeRouteProps } from './registry';

export default function TermsPage({config, content}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <><SiteHeader config={config}/>
    <main id="main-content" className="shell terms-page">
      <section className="opening" data-copy="opening">
        <h1>{content.h1}</h1>
      </section>
      <Instrument language={config.language} exportPage exportEnabled={config.publicSalesAllowed}/>
      <div className="terms-text">
        <p className="lead" data-copy="opening"><Inline text={content.heroText}/></p>
        {content.sections.map(section => <section key={section.id} id={section.id}>
        <h2>{section.title}</h2>
        <p><Inline text={section.body}/></p>
      </section>)}
        {config.contactEmail ? <p>Contact: <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p> : null}
        <p><a href="#instrument">{t.returnToStage}</a></p>
        <p><a href="/">{t.backToPlay}</a></p>
      </div>
    </main>
    <SiteFooter config={config}/>
  </>;
}
