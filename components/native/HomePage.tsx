import { Fragment } from 'react';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { SiteEvents } from '../SiteEvents';
import type { NativeRouteProps } from './registry';
import { chords, practicePhrase } from '../../lib/synth';
import { formatMessage, uiStringsFor } from '../../lib/ui-strings';
import Instrument from './Instrument';

export function Inline({text}: {text:string}) {
  return text.split(/(\[[^\]]+\]\([^\s)]+\))/g).map((part,i) => {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return match && /^(\/[^/]|#|https:\/\/|mailto:)/.test(match[2]) ? <a key={i} href={match[2]}>{match[1]}</a> : <Fragment key={i}>{part}</Fragment>;
  });
}
function RecoveryGuide({body}: {body: string}) {
  // Build-time prose cleanup can flatten paragraph breaks; use the guide and link markers.
  const guide = /^([\s\S]*?)\s+\*\*([^*]+)\*\*\s+(.+? → .+?)\s+(\[[^\]]+\]\([^\s)]+\))$/.exec(body);
  if (!guide) return <p><Inline text={body}/></p>;
  const [, instructions, label, steps, link] = guide;
  return <div className="ss-flow">
    <p><Inline text={instructions}/></p>
    <p id="recovery-guide-label"><strong>{label}</strong></p>
    <ol className="ss-points ss-cluster" role="list" aria-labelledby="recovery-guide-label">
      {steps.split(' → ').map(step => <li key={step}><strong className="ss-point-title">{step}</strong></li>)}
    </ol>
    <p><Inline text={link}/></p>
  </div>;
}

export default function HomePage({content,config}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const defaultBank = chords(0);
  return <><SiteEvents/><SiteHeader config={config}/><main id="main-content" className="shell home-page">
    <div className="opening"><h1>{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></div>
    <Instrument t={t} exportEnabled={config.publicSalesAllowed}/>
    <div className="instrument-notes">{content.sections.map(section => <section className="note-section" key={section.id} id={section.id === 'instrument' ? 'manual-guide' : section.id}>
      {section.id === 'closing' && content.faq?.length ? <section className="questions"><h2>{t.frequentlyAsked}</h2>{content.faq.map(entry => <details key={entry.question}><summary>{entry.question}</summary><p><Inline text={entry.answer}/></p></details>)}</section> : null}
      <h2>{section.title}</h2>
      {section.id === 'resume-after-leaving-frame' ? <RecoveryGuide body={section.body}/> : <p><Inline text={section.body}/></p>}
      {section.items && <dl>{section.items.map(item => <div key={item.title}><dt>{item.title}</dt><dd><Inline text={item.body}/></dd></div>)}</dl>}
      {section.id === 'first-phrase' && <figure className="practice-figure">
        <figcaption>{t.practiceFigure}</figcaption>
        <ol>{practicePhrase.map(lane => <li key={lane}><strong>{defaultBank[lane].label}</strong><span>{formatMessage(t.practiceFigureKey,{number:lane+1})}</span></li>)}</ol>
      </figure>}
      {section.steps && <ol>{section.steps.map(step => <li key={step.title}><h3>{step.title}</h3><p><Inline text={step.body}/></p></li>)}</ol>}
      {section.id === 'closing' && content.ctas[1] && <a className="button primary" href={content.ctas[1].href}>{content.ctas[1].label}</a>}
    </section>)}</div>
  </main><SiteFooter config={config}/></>;
}
