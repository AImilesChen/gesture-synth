"use client";

import { useEffect, useRef, useState } from "react";
import siteConfig from "../lib/site-config.json";
import { allowMeasurement, mayReport, privacySignal } from "../lib/shipsite-events";
import { measurePage, preference, preferenceKey, remember, type Preference } from "../lib/analytics-preference";

type Tags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};
type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: Clarity;
  ownerAnalyticsLoaded?: boolean;
};
const tags: Tags = siteConfig.analyticsTags || {};
const adsOff = {ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'};

function startProviders() {
  const w = window as AnalyticsWindow;
  if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || location.hostname !== 'gesturesynthonline.com'
      || !mayReport() || !measurePage(location.pathname) || w.ownerAnalyticsLoaded) return;
  w.ownerAnalyticsLoaded = true;
  function load(src: string, attributes: Record<string, string> = {}) {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
    document.head.appendChild(script);
  }
  if (tags.ga4) {
    const dataLayer = (w.dataLayer ||= []);
    w.gtag = function () { dataLayer.push(arguments); };
    w.gtag("consent", "default", {...adsOff, analytics_storage: "granted"});
    w.gtag("js", new Date());
    // The event kit sends page_view after consent, including a mid-page opt-in.
    w.gtag("config", tags.ga4, {send_page_view: false, allow_google_signals: false});
    load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
  }
  if (tags.clarity) {
    const clarity: Clarity = (w.clarity ||= function () { (clarity.q ||= []).push(arguments); });
    clarity("consentv2", {ad_Storage: "denied", analytics_Storage: "granted"});
    load(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
  }
  if (tags.gtm) {
    (w.dataLayer ||= []).push({ "gtm.start": Date.now(), event: "gtm.js" });
    load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
  }
  if (tags.cloudflare) {
    load("https://static.cloudflareinsights.com/beacon.min.js", { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) });
  }
  if (tags.plausible?.src && tags.plausible.domain) {
    load(tags.plausible.src, { "data-domain": tags.plausible.domain });
  }
}

function stopProviders() {
  const w = window as AnalyticsWindow;
  try { w.gtag?.("consent", "update", {...adsOff, analytics_storage: "denied"}); } catch {}
  try { w.clarity?.("consentv2", {ad_Storage: "denied", analytics_Storage: "denied"}); } catch {}
  try {
    for (const item of document.cookie.split(';')) {
      const name = item.split('=')[0].trim();
      if (!/^(_ga(_[a-zA-Z0-9]+)?|_gid|_clck|_clsk)$/.test(name)) continue;
      for (const domain of ['', '; Domain=gesturesynthonline.com']) {
        document.cookie = name + '=; Path=/; Max-Age=0' + domain;
      }
    }
  } catch {}
  // A new document tears down already running vendor scripts and event listeners.
  if (w.ownerAnalyticsLoaded) location.reload();
}

// The policy page can hydrate before the footer. Only enable its control once
// both the local click handler and the shared settings listener are ready.
let settingsReady = false;
export function CookieSettings() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const update = () => setReady(settingsReady);
    window.addEventListener('gesture:settings-ready', update);
    update();
    return () => window.removeEventListener('gesture:settings-ready', update);
  }, []);
  return <button type="button" disabled={!ready} className="cookie-settings" onClick={() => window.dispatchEvent(new Event('gesture:settings'))}>Cookie settings</button>;
}

export function OwnerAnalytics() {
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [choice, setChoice] = useState<Preference | null>(null);
  const [error, setError] = useState(false);
  const dismissed = useRef(false);
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function sync() {
      const signal = privacySignal();
      const saved = preference();
      const allowed = !signal && saved === 'allow' && measurePage(location.pathname);
      setChoice(saved);
      setBlocked(signal);
      setOpen(!signal && !saved && !dismissed.current);
      allowMeasurement(allowed);
      if (allowed) startProviders();
      else if (signal || saved !== 'allow') stopProviders();
    }
    function show() {
      trigger.current = document.activeElement as HTMLElement;
      setOpen(true);
      requestAnimationFrame(() => panel.current?.focus());
    }
    const onStorage = (e: StorageEvent) => { if (!e.key || e.key === preferenceKey) sync(); };
    const visible = () => { if (document.visibilityState === 'visible') sync(); };
    sync();
    window.addEventListener('pageshow', sync);
    window.addEventListener('storage', onStorage);
    window.addEventListener('gesture:settings', show);
    settingsReady = true;
    window.dispatchEvent(new Event('gesture:settings-ready'));
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('storage', onStorage);
      settingsReady = false;
      window.removeEventListener('gesture:settings', show);
      window.dispatchEvent(new Event('gesture:settings-ready'));
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  function close() {
    dismissed.current = true;
    setOpen(false);
    setError(false);
    trigger.current?.focus();
    trigger.current = null;
  }
  function save(next: Preference) {
    if (next === 'allow' && privacySignal()) {
      allowMeasurement(false);
      stopProviders();
      setBlocked(true);
      return;
    }
    const stored = remember(next);
    const allowed = stored && next === 'allow' && !privacySignal() && measurePage(location.pathname);
    allowMeasurement(allowed);
    if (allowed) startProviders();
    else if (!stored || next === 'reject') stopProviders();
    setChoice(stored ? next : null);
    if (!stored) { setError(true); return; }
    close();
  }
  return <>
    <CookieSettings />
    {open && <section aria-label="Cookie settings" className="cookie-bar" ref={panel} tabIndex={-1}
        onKeyDown={e => {if (e.key === 'Escape') close();}}>
      <div>
        <strong>{blocked ? 'Analytics blocked by your browser' : choice ? 'Optional analytics are ' + (choice === 'allow' ? 'on' : 'off') : 'Your privacy choices'}</strong>
        <p>{blocked ? 'We respect your browser’s privacy signal.' : 'Allow analytics cookies and session replay to improve the site?'} <a href="/cookies/">Cookie policy</a></p>
        {error && <p role="alert">Couldn’t save your choice. Analytics are off for this page.</p>}
      </div>
      {!choice && !error && !blocked && <button className="cookie-dismiss" aria-label="Dismiss without allowing analytics" type="button" onClick={() => save('reject')}>×</button>}
      <div className="cookie-actions">
        {!blocked && <><button type="button" onClick={() => save('reject')}>Reject optional</button>
        <button type="button" onClick={() => save('allow')}>Allow analytics</button></>}
        {(blocked || error || choice) && <button type="button" onClick={close}>Close</button>}
      </div>
    </section>}
  </>;
}
