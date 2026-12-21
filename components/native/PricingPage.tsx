import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { SiteEvents } from '../SiteEvents';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import CheckoutLink from './CheckoutLink';
import { Faq } from '../Layout';
import type { NativeRouteProps } from './registry';
import type { PageSection } from '../../lib/content';
import '../../app/pricing.css';

const rates = [
  { plan:'pro', name:'Monthly', monthly:'$9', rate:'$9/month', note:'Billed $9 monthly' },
  { plan:'pro-annual', name:'Annual', monthly:'$7.50', rate:'$90/year', note:'Billed $90 yearly' },
] as const;

function Benefits({section}: {section:PageSection}) {
  return <ul>{section.items?.map(item => <li key={item.title}>
    <strong>{item.title}</strong> <span>{item.body}</span>
  </li>)}</ul>;
}

function PianoRoll() {
  const chords = [['C', [48,52,55]], ['G', [55,59,62]], ['Am', [57,60,64]], ['F', [53,57,60]]] as const;
  return <svg className="sample-roll" viewBox="0 0 400 135" role="img" aria-label="C, G, A minor and F chords in the sample MIDI">
    <path d="M0 32H400M0 52H400M0 72H400M0 92H400M0 112H400M100 0V135M200 0V135M300 0V135" stroke="#335952"/>
    {chords.map(([label,notes],i)=><g key={label} transform={`translate(${i*100} 0)`}>
      <text x="50" y="22" fontSize="15" textAnchor="middle" fill="#d8eee5">{label}</text>
      {notes.map(note=><rect key={note} x="4" y={118-(note-48)*5} width="92" height="6" rx="2"
        fill={i%2 ? 'var(--accent)' : 'var(--mint)'}/>)}
    </g>)}
  </svg>;
}

export default function PricingPage({config,content}: NativeRouteProps) {
  const t=uiStringsFor(config.language);
  const {plans,free,pro,comparison,sample,choice,workflow,faq}=Object.fromEntries(content.sections.map(s=>[s.id,s]));
  const faqItems=content.faq?.map(f=>({question:f.question,answer:<Inline text={f.answer}/>}));
  return <><SiteEvents/><SiteHeader config={config}/>
    <main className="shell pricing-page" id="main-content">
      <div className="pricing-intro"><h1>{content.h1}</h1><p>{content.heroText}</p></div>
      <section id="plans" aria-label={plans.title}>
        <nav className="mobile-rates" aria-label="Jump to a plan">
          <a href="#free">Free<strong>$0</strong></a>
          <a href="#pro">Monthly<strong>$9/mo</strong></a>
          <a href="#pro-annual">Annual<strong>$90/yr</strong></a>
        </nav>
        <div className="plan-grid">
          <article className="plan-card free-plan" id="free">
            <div className="plan-heading"><h2>{free.title}</h2></div>
            <p className="plan-purpose">{free.body}</p>
            <p className="plan-price"><strong>$0</strong></p>
            <p className="plan-note">No account required</p>
            <Benefits section={free}/>
            <div className="plan-action">
              <a className="button" href="/">{t.playFree}</a>
              <small>Keep this tab open to keep your clips.</small>
            </div>
          </article>
          {rates.map(({plan,name,monthly,rate,note})=>{
            const annual=plan==='pro-annual';
            return <article key={plan} className={`plan-card paid-plan ${plan}`} id={plan}>
              <div className="plan-heading"><h2>{pro.title} {name}</h2>
                {annual && <span>Best value</span>}
              </div>
              <p className="plan-purpose">{annual ? 'For year-round music projects' : pro.body}</p>
              <p className="plan-price"><strong>{monthly}</strong> / month</p>
              <p className="plan-note">{note}{annual && <strong>Save $18/year</strong>}</p>
              <Benefits section={pro}/>
              <div className="plan-action"><CheckoutLink plan={plan} rate={rate} enabled={Boolean(config.publicSalesAllowed)}/></div>
            </article>;
          })}
        </div>
        <p className="renewals">{plans.body} Subscriptions renew automatically.<br/>
          Cancel future renewals in <a href="/api/pay/portal" data-shipsite-billing-portal>Manage billing</a>. See the <a href="/refunds/">refund policy</a>.
        </p>
      </section>
      <section className="pricing-sample" id="sample">
        <div><h2>{sample.title}</h2><p>{sample.body}</p>
          <a href="/samples/gesture-synth-c-g-am-f.mid" download data-shipsite-sample="true">Download sample MIDI <span aria-hidden="true">↓</span></a>
        </div>
        <PianoRoll/>
      </section>
      <section id="choice" className="plan-choice">
        <div><h2>{choice.title}</h2><p>{choice.body}</p></div>
        <dl>{choice.items?.map(item=><div key={item.title}><dt>{item.title}</dt><dd>{item.body}</dd></div>)}</dl>
      </section>
      <section id="comparison" className="quota-example">
        <h2>{comparison.title}</h2><p>{comparison.body}</p>
        <dl>{comparison.items?.map((item,i)=><div key={item.title}>
          <dt>{item.title}</dt><dd>{item.body}</dd><dd><strong>{i===0?19:15} left</strong></dd>
        </div>)}</dl>
        <p>Both subscriptions reset to 20 exports on the first of each month at 00:00 UTC.</p>
      </section>
      <section id="workflow" className="export-guide">
        <h2>{workflow.title}</h2><p>{workflow.body}</p>
        <ol>{workflow.items?.map(item=><li key={item.title}><h3>{item.title}</h3><p>{item.body}</p></li>)}</ol>
      </section>
      <section id="faq">
        <h2>{faq.title}</h2>
        {faqItems?.length ? <Faq items={faqItems}/> : null}
        <div className="pricing-help">
          <a href="/terms/">Subscription terms</a><a href="/refunds/">Refund policy</a><a href="/contact/">Contact form</a>
        </div>
      </section>
      <div className="pricing-end"><a href="/#instrument">{t.returnInstrument}</a><a href="#plans">{plans.title} ↑</a></div>
    </main><SiteFooter config={config}/></>;
}
