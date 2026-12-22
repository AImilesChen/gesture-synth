import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import ContactForm from './ContactForm';
import type { NativeRouteProps } from './registry';

export default function ContactPage({config, content}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <>
    <SiteHeader config={config}/>
    <main id="main-content" className="shell inner-page contact-page">
      <header id="contact-form" className="policy-intro">
        <h1>{content.h1}</h1>
        <p className="lead"><Inline text={content.heroText}/></p>
        {config.contactEmail && <p><a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p>}
      </header>
      <section id="withdraw" aria-labelledby="withdraw-title">
        <ContactForm t={t} contactEmail={config.contactEmail}/>
      </section>
      {content.sections.map(section => <p key={section.id} id={section.id}><Inline text={section.body}/></p>)}
    </main>
    <SiteFooter config={config}/>
  </>;
}
