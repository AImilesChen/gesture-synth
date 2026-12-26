import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { SiteEvents } from '../SiteEvents';
import type { NativeRouteProps } from './registry';
import { Inline } from './HomePage';
import { GestureIcon } from './GestureGuide';
import { ChordExplorer, FileExample } from './GuideTools';
import { chords, practicePhrase } from '../../lib/synth';

export default function GuidePage({content,config,route}: NativeRouteProps) {
  const bank = chords(0);
  return <><SiteEvents/><SiteHeader config={config}/>
    <main id="main-content" className="shell lesson">
      <nav aria-label="Breadcrumb"><a href="/">Gesture Synth</a> / <span aria-current="page">{route.navLabel}</span></nav>
      <header className="synth-intro">
        <h1>{content.h1}</h1>
        <p>{content.heroText}</p>
        {content.ctas.map(cta=><a key={cta.href} className="button primary" href={cta.href}>{cta.label}</a>)}
        <nav className="lesson-topics" aria-label="In this guide">
          {content.sections.map(({id,topic})=>topic && <a key={id} href={'#'+id}>{topic}</a>)}
        </nav>
      </header>
      {content.sections.map(section=><section key={section.id} id={section.id}>
        <h2>{section.title}</h2>
        {section.body.split('\n\n').map((line,i)=>line && <p key={i}><Inline text={line}/></p>)}
        {section.steps && <ol className="lesson-steps">{section.steps.map((step,i)=>
          <li key={step.title}>
            {section.id==='hands' ? <GestureIcon step={i}/> : <span aria-hidden="true">0{i+1}</span>}
            <h3>{step.title}</h3><p><Inline text={step.body}/></p>
          </li>)}</ol>}
        {section.id==='bank' && <ChordExplorer/>}
        {section.table && <table className="lesson-chart">
          <caption>{section.table.caption}</caption>
          <thead><tr>{section.table.columns.map(col=><th scope="col" key={col}>{col}</th>)}</tr></thead>
          <tbody>{section.table.rows.map(({cells})=><tr key={cells[0]}>
            <th scope="row">{cells[0]}</th>
            {cells.slice(1).map((value,i)=><td key={i}>{value}</td>)}
          </tr>)}</tbody>
        </table>}
        {((section.id==='practice' && route.path==='/how-to-play/') || section.id==='transpose') &&
          <ol className="lesson-strip" aria-label="Practice in C major">
            {practicePhrase.map(i=><li key={i}><strong>{bank[i].label}</strong> Key {i+1}</li>)}
          </ol>}
        {section.id==='files' && <FileExample/>}
        {section.id==='daw' && <a className="button" data-shipsite-sample="true" download href="/samples/gesture-synth-c-g-am-f.mid">Download free MIDI sample</a>}
        {section.id==='help' ? section.items?.map(item=><details key={item.title}>
          <summary>{item.title}</summary>
          <p><Inline text={item.body}/></p>
        </details>) : section.items && <dl>{section.items.map(item=><div key={item.title}>
          <dt>{item.title}</dt><dd><Inline text={item.body}/></dd>
        </div>)}</dl>}
      </section>)}
      <a className="button primary" href="/#instrument">Try it on Gesture Synth</a>
    </main><SiteFooter config={config}/></>;
}
