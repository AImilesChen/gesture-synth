import { SiteHeader, SiteFooter } from '../site/SiteChrome';
import { SiteEvents } from '../SiteEvents';
import { uiStringsFor } from '../../lib/ui-strings';
import { Inline } from './HomePage';
import CheckoutLink from './CheckoutLink';
import { Faq } from '../Layout';
import type { NativeRouteProps } from './registry';

export default function PricingPage({config,content}: NativeRouteProps) {
  const t=uiStringsFor(config.language);
  const faqItems = content.faq?.map(f => ({question: f.question, answer: <Inline text={f.answer}/>}));
  return <><SiteEvents/><SiteHeader config={config}/><main className="shell pricing-page" id="main-content">
    <div className="opening"><h1 className="text-display">{content.h1}</h1><p className="lead"><Inline text={content.heroText}/></p></div>
    {content.sections.map(section => <section key={section.id} id={section.id} className="interior-section">
      <h2>{section.title}</h2>
      {section.id==='plans' && <fieldset className="billing"><legend>{t.billingPeriod}</legend>
        <input type="radio" name="billing" id="monthly" defaultChecked/><label htmlFor="monthly">{t.monthly}</label>
        <input type="radio" name="billing" id="annual"/><label htmlFor="annual">{t.annual}</label>
        <div className="plan-grid">{section.items?.map((item,i)=>{
          const plan=i===1?'pro':'pro-annual';
          const [price,...rest]=item.body.split(/(?<=\.)\s+(?=[A-Z])/);
          const amount=price.match(/^\$[\d.]+(?=\s|\/|\.$)/)?.[0] ?? price;
          const yearly = i===2 && price.match(/^(.*), billed (\$[\d.]+) yearly\.$/);
          return <article key={i} className={'plan-card plan-'+i}><h3>{item.title}</h3>
            <p className="plan-price">{yearly ? <><strong>{yearly[2]}/year</strong><small>{yearly[1]}</small></>
              : <><strong>{amount}</strong> {price.slice(amount.length).replace(/^\.$/,'')}</>}</p>
            {i===2 && <p className="billing-note">{rest[0]}</p>}
            <ul>{rest.slice(i===2?1:0).map(line=><li key={line}><Inline text={line}/></li>)}</ul>
            {i===0 ? <a className="button primary" href="/">{t.playFree}</a> : <CheckoutLink plan={plan} enabled={Boolean(config.publicSalesAllowed)}/>}
          </article>;
        })}</div>
        <p>Cancel future renewals in <a href="/api/pay/portal" data-shipsite-billing-portal>Manage billing</a>. See the <a href="/refunds/">refund policy</a> for eligibility and how to request a refund.</p>
      </fieldset>}
      {section.id!=='plans' && <p><Inline text={section.body}/></p>}
      {section.table && <div className="comparison-table"><table><caption>{section.table.caption}</caption><thead><tr>{section.table.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{section.table.rows.map((row,i)=><tr key={i}>{row.cells.map((c,j)=>j===0?<th key={j} scope="row">{c}</th>:<td key={j}><Inline text={c}/></td>)}</tr>)}</tbody></table>{section.table.lastCheckedAt&&<p>{t.lastChecked} <time dateTime={section.table.lastCheckedAt}>{new Intl.DateTimeFormat('en',{dateStyle:'long',timeZone:'UTC'}).format(new Date(section.table.lastCheckedAt))}</time></p>}</div>}
      {section.id==='faq' && faqItems?.length ? <Faq items={faqItems}/> : null}
    </section>)}
  </main><SiteFooter config={config}/></>;
}
