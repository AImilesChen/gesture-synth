"use client";

import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsConfig = {
  analyticsTags?: {
    ga4?: string;
    clarity?: string;
    gtm?: string;
    cloudflare?: string;
    plausible?: { src: string; domain: string };
  };
};

type Clarity = ((...args: unknown[]) => void) & { q?: IArguments[] };
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: Clarity;
};

let installed = false;

export default function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || installed) return;
    const tags = (siteConfig as AnalyticsConfig).analyticsTags;
    if (!tags) return;
    installed = true;

    const browser = window as AnalyticsWindow;
    const append = (src: string, attributes: Record<string, string> = {}) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attributes)) {
        script.setAttribute(name, value);
      }
      document.head.appendChild(script);
    };

    const { ga4, clarity, gtm, cloudflare, plausible } = tags;
    if (ga4) {
      const dataLayer = (browser.dataLayer ||= []);
      browser.gtag = function () {
        dataLayer.push(arguments);
      };
      browser.gtag("js", new Date());
      browser.gtag("config", ga4);
      append(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
    }
    if (clarity) {
      const queue: Clarity = function () {
        (queue.q ||= []).push(arguments);
      };
      browser.clarity ||= queue;
      append(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`);
    }
    if (gtm) {
      (browser.dataLayer ||= []).push({ "gtm.start": Date.now(), event: "gtm.js" });
      append(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
    }
    if (cloudflare) {
      append("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }
    if (plausible?.src && plausible.domain) {
      append(plausible.src, { "data-domain": plausible.domain });
    }
  }, []);

  return null;
}
