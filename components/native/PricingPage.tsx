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
  { plan:'pro', price:'$9', period:'month', note:'Billed monthly. Cancel future renewals anytime.' },
  { plan:'pro-annual', price:'$90', period:'year', note:'Billed $90 yearly. Equivalent to $7.50/month.' },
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
  const {plans,free,pro,comparison,sample,faq}=Object.fromEntries(content.sections.map(s=>[s.id,s]));
  const faqItems=content.faq?.map(f=>({question:f.question,answer:<Inline text={f.answer}/>}));
  return <><SiteEvents/><SiteHeader config={config}/>
    <main className="shell pricing-page" id="main-content">
      <div className="pricing-intro"><h1>{content.h1}</h1><p>{content.heroText}</p></div>
      <section id="plans" aria-label={plans.title}>
        <fieldset className="billing">
          <legend className="sr-only">{t.billingPeriod}</legend>
          <input type="radio" name="billing" id="monthly" defaultChecked/>
          <label htmlFor="monthly">{t.monthly}</label>
          <input type="radio" name="billing" id="annual"/>
          <label htmlFor="annual">{t.annual} · Save $18</label>
          <p className="allowance-note">{plans.body}</p>
          <div className="plan-grid">
            <article className="plan-card free-plan">
              <div className="plan-heading"><h2>{free.title}</h2><span>{free.body}</span></div>
              <p className="plan-price"><strong>$0</strong></p>
              <p className="plan-note">No account required to play or record.</p>
              <Benefits section={free}/>
              <div className="plan-action"><a className="button" href="/">{t.playFree}</a>
                <small>Keep this tab open to keep your clips.</small>
              </div>
            </article>
            {rates.map(({plan,price,period,note})=><article key={plan} className={`plan-card paid-plan ${plan}`}>
              <div className="plan-heading"><h2>{pro.title}</h2><span>{pro.body}</span></div>
              <p className="plan-price"><strong>{price}</strong> / {period}</p>
              <p className="plan-note">{note}</p>
              <Benefits section={pro}/>
              <div className="plan-action"><CheckoutLink plan={plan} rate={`${price}/${period}`} enabled={Boolean(config.publicSalesAllowed)}/></div>
            </article>)}
          </div>
          <p className="renewals">Subscriptions renew automatically. Cancel future renewals in <a href="/api/pay/portal" data-shipsite-billing-portal>Manage billing</a>. See the <a href="/refunds/">refund policy</a>.</p>
        </fieldset>
      </section>
      <section className="pricing-sample" id="sample">
        <div><h2>{sample.title}</h2><p>{sample.body}</p>
          <a href="/samples/gesture-synth-c-g-am-f.mid" download data-shipsite-sample="true">Download sample MIDI <span aria-hidden="true">↓</span></a>
        </div>
        <PianoRoll/>
      </section>
      <section id="comparison" className="quota-example">
        <h2>{comparison.title}</h2><p>{comparison.body}</p>
        <dl>{comparison.items?.map((item,i)=><div key={item.title}>
          <dt>{item.title}</dt><dd>{item.body}</dd><dd><strong>{i===0?19:15} left</strong></dd>
        </div>)}</dl>
        <p>Both subscriptions reset to 20 exports on the first of each month at 00:00 UTC.</p>
      </section>
      <section id="faq">
        <h2>{faq.title}</h2>
        {faqItems?.length ? <Faq items={faqItems}/> : null}
        <div className="pricing-help">
          <a href="/terms/">Subscription terms</a><a href="/refunds/">Refund policy</a><a href="/contact/">Contact form</a>
        </div>
      </section>
    </main><SiteFooter config={config}/></>;
}
