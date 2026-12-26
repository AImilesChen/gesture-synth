import type { UiStrings } from '../../lib/ui-strings';

export function GestureIcon({ step }: { step: number }) {
  return <svg viewBox="0 0 40 40" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {step === 0 ? <path d="M11 22V10a2.5 2.5 0 0 1 5 0v9V6a2.5 2.5 0 0 1 5 0v13V8a2.5 2.5 0 0 1 5 0v12-8a2.5 2.5 0 0 1 5 0v12c0 15-15 15-21 6l-6-9c-2-4 2-6 4-3l3 4Z"/> :
    step === 1 ? <>
      <path d="M11 23 8 19c-2-4 1-7 4-8l5-1c4-1 5 3 2 5l-5 2 4 5 6-6-2-8c-1-4 4-5 5-1l3 9 2 8c2 12-14 17-20 8l-4-6c-2-3 1-6 4-3l3 3"/>
      <circle cx="20.5" cy="11" r="5" fill="currentColor" stroke="none"/>
    </> : <>
      <path d="M3 11h34m-7-7 7 7-7 7M10 4l-7 7 7 7"/>
      <path d="M15 30V20a2.5 2.5 0 0 1 5 0v6l7 1q4 1 3 5l-1 4H15l-5-6c-2-3 1-5 3-3l2 3Z"/>
    </>}
  </svg>;
}

export default function GestureGuide({ t, active }: { t: UiStrings; active: number }) {
  const steps = [[t.showHand,t.showHandHint],[t.pinchPlay,t.pinchHint],[t.slideChange,t.slideHint]];
  return <><ol className="hand-guide" aria-label={t.gesture}>
    {steps.map(([title,hint],i) => <li key={title} aria-current={active === i ? 'step' : undefined}>
      <GestureIcon step={i}/>
      <div><strong>{title}</strong><span>{hint}</span></div>
    </li>)}
  </ol>
  {active >= 0 && <p className="hand-tip">{steps[active][1]}</p>}
  </>;
}
