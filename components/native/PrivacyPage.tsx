import { SiteFooter, SiteHeader } from '../site/SiteChrome';
import { Inline } from './HomePage';
import type { NativeRouteProps } from './registry';

export default function PrivacyPage({ config, content }: NativeRouteProps) {
  return <><SiteHeader config={config}/><main id="main-content" className="shell privacy-page inner-page">
    <header className="policy-intro"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></header>
    <div className="privacy-directory ss-stack"><nav className="ss-cluster" aria-label={content.h1}>{content.sections.map(section => <a href={`#${section.id}`} key={section.id}>{section.title}</a>)}</nav>
    <article className="ss-reading">{content.sections.map(section => <section className="policy-section" id={section.id} key={section.id}><h2>{section.title}</h2><div className="ss-flow">{section.body.split('\n\n').map((paragraph, index) => section.id === 'data-categories' && paragraph.startsWith('This site processes the following categories of data: ') ? <DataCategories key={index} text={paragraph}/> : <p key={index}><Inline text={paragraph}/></p>)}</div></section>)}</article></div>
    {config.contactEmail ? <p>Contact: <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a></p> : null}
    <a className="quiet" href="/">{config.brandName}</a>
  </main><SiteFooter config={config}/></>;
}

function DataCategories({text}: {text: string}) {
  const split = text.indexOf(': ') + 1;
  const categories = text.slice(split).trim().split(/(?<=\);) (?=Account email|Payment details)/);
  return <><p>{text.slice(0, split)}</p><ul className="ss-stack max-w-prose">{categories.map(category => <li key={category}><Inline text={category}/></li>)}</ul></>;
}
