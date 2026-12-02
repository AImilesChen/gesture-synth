import { Fragment } from 'react';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import type { NativeRouteProps } from './registry';
import { uiStringsFor } from '../../lib/ui-strings';
import Instrument from './Instrument';

export function Inline({text}: {text:string}) {
  return text.split(/(\[[^\]]+\]\([^\s)]+\))/g).map((part,i) => {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return match && /^(\/[^/]|#|https:\/\/|mailto:)/.test(match[2]) ? <a key={i} href={match[2]}>{match[1]}</a> : <Fragment key={i}>{part}</Fragment>;
  });
}
export default function HomePage({route,content,config}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <><SiteHeader config={config} currentPath={route.path}/><main id="main-content" className="shell home-page">
    <div className="opening"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></div>
    <Instrument t={t} exportEnabled={config.publicSalesAllowed}/>
    <div className="instrument-notes">{content.sections.map(section => <section className="note-section" key={section.id} id={section.id === 'instrument' ? 'manual-guide' : section.id}>
      {section.id === 'closing' && content.faq?.length ? <section className="questions"><h2>{t.frequentlyAsked}</h2>{content.faq.map(entry => <details key={entry.question}><summary>{entry.question}</summary><p><Inline text={entry.answer}/></p></details>)}</section> : null}
      <h2>{section.title}</h2><p><Inline text={section.body}/></p>
      {section.items && <dl>{section.items.map(item => <div key={item.title}><dt>{item.title}</dt><dd><Inline text={item.body}/></dd></div>)}</dl>}
      {section.steps && <ol>{section.steps.map(step => <li key={step.title}><h3>{step.title}</h3><p><Inline text={step.body}/></p></li>)}</ol>}
      {section.id === 'closing' && content.ctas[1] && <a className="button primary" href={content.ctas[1].href}>{content.ctas[1].label}</a>}
    </section>)}</div>
  </main><SiteFooter config={config} currentPath={route.path}/></>;
}
