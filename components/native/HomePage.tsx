import { Fragment } from 'react';
import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { SiteEvents } from '../SiteEvents';
import type { NativeRouteProps } from './registry';
import { chords, keys, practicePhrase } from '../../lib/synth';
import { formatMessage, uiStringsFor } from '../../lib/ui-strings';
import { Faq } from '../Layout';
import Instrument from './Instrument';

export function Inline({text}: {text:string}) {
  return text.split(/(\[[^\]]+\]\([^\s)]+\))/g).map((part,i) => {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return match && /^(\/[^/]|#|https:\/\/|mailto:)/.test(match[2]) ? <a key={i} href={match[2]}>{match[1]}</a> : <Fragment key={i}>{part}</Fragment>;
  });
}

export default function HomePage({content,config}: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const examples = ['C', 'G'].map(key => ({ key, bank: chords(keys.indexOf(key)) }));
  const defaultBank = examples[0].bank;
  return <><SiteEvents/><SiteHeader config={config}/><main id="main-content" className="home-page">
    <div className="shell">
      <header className="synth-intro">
        <div><h1>{content.h1}</h1><p>{content.heroText}</p></div>
        <a href="#gestures">{t.howTo}</a>
      </header>
      <Instrument t={t} exportEnabled={config.publicSalesAllowed}/>
    </div>
    <div className="shell play-guide" id="manual-guide">
      {content.sections.map(section => <section key={section.id} id={section.id} className="guide-row">
        <h2>{section.title}</h2>
        <div>
          <p><Inline text={section.body}/></p>
          {section.id === 'first-phrase' && <>
            <figure className="practice-figure">
              <figcaption className="sr-only">{t.practiceFigure}</figcaption>
              <ol>{practicePhrase.map(lane => <li key={lane}><strong>{defaultBank[lane].label}</strong><span>{formatMessage(t.practiceFigureKey,{number:lane+1})}</span></li>)}</ol>
            </figure>
            <a href="#guided-practice">{t.goPractice}</a>
          </>}
          {section.id === 'change-key' && <table className="key-example">
            <caption className="sr-only">{section.title}</caption>
            <thead><tr>
              <th scope="col">{t.key}</th>
              {practicePhrase.map(lane => <th scope="col" key={lane}>{lane + 1}</th>)}
            </tr></thead>
            <tbody>{examples.map(({key,bank}) => <tr key={key}>
              <th scope="row">{key}</th>
              {practicePhrase.map(lane => <td key={lane}>{bank[lane].label}</td>)}
            </tr>)}</tbody>
          </table>}
          {section.id === 'recording' && <a href="#record-control">{t.goRecord}</a>}
          {section.id === 'midi' && <>
            <p>{t.proDetails}</p>
            <div className="guide-actions">
              <a href="/samples/gesture-synth-c-g-am-f.mid" download data-shipsite-sample="true">{t.sampleMidi}</a>
              {config.publicSalesAllowed && <a className="button primary" href="/pricing/" data-shipsite-paywall="true" data-shipsite-offer="pro" data-shipsite-cta="true" data-shipsite-variant="midi_guide" data-shipsite-moment="page">{t.plans}</a>}
            </div>
          </>}
          {section.items && <dl>{section.items.map((item,i) => <div key={item.title} id={section.id==='camera-and-compatibility' && i===1?'resume-after-leaving-frame':undefined}><dt>{item.title}</dt><dd><Inline text={item.body}/></dd></div>)}</dl>}
        </div>
        {section.steps && <ol className="gesture-steps">{section.steps.map(step => <li key={step.title}><h3>{step.title}</h3><p><Inline text={step.body}/></p></li>)}</ol>}
      </section>)}
      {content.faq?.length ? <section className="guide-row" id="faq"><h2>{t.frequentlyAsked}</h2><Faq items={content.faq.map(entry => ({question:entry.question,answer:<Inline text={entry.answer}/>}))}/></section> : null}
      <div id="play-again"><a className="button" href="#instrument">{t.returnInstrument}</a></div>
    </div>
  </main><SiteFooter config={config}/></>;
}
