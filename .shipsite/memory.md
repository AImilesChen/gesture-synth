# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-05 · Maker chose build: On the deployed Home and Terms routes make the actual shared momentary record control visibly and accessibly read “Start recording” idle and “Stop recording” wh — why: The deployed shared instrument still says “Record clip” (the Home instructions even say “Record take”), while the approved tool sample and QA look for “Start recording” and stop before a take. This is a rendered-control and instructions mis (from run_d94847bf-e42)
- 2026-12-05 · Keep performance and replay free and local; MIDI/ZIP export is a paid, capped operation encoded by the site's own server, not a per-use provider service. — why: The plan prices 20 export batches per paid month, the preview lists zero free batches, and no external API is needed to encode the files. (from run_64c8c6eb-7a7-infra-qa)
- 2026-12-05 · Maker chose build: Use the shared instrument on both routes. Make the existing visible start/stop recording labels and operating instructions agree (Start recording / Stop recordi — why: Live preview shows a working Record clip control that enters Stop recording / Recording, but its visible name differs from the frozen export sample. The earlier same-version recheck repeated the old inputs and timed out, so it did not resol (from run_db840077-279)
- 2026-12-05 · Maker chose build: On / and /terms/ use the same shared instrument. Keep pads momentary, not toggles (use correct momentary-button semantics; preserve real audible state in visibl — why: The approved PRD already specifies the instrument and paid delivery. QA's source excerpt shows actual numbered pads and transient aria-pressed state; the quoted selector played audible Dm (-10.6 dBFS) and the post-click false is expected af (from run_880873a5-e1e-qa)

## Open issues
- 2026-12-05 · QA keeps finding: route-1:jtbd-e2e-failed:manual-play,camera-play:manual-play:sample:press-release:acceptance_failed:manual-play:press-release: click "[data-pad=2]": nothing on the page matches it; camera-play:sample:cam — why: it blocked 7 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 7×] (from run_d94847bf-e42)
- 2026-12-05 · QA keeps finding: route-4:jtbd-e2e-failed:manual-play,camera-play,paid-export:manual-play:sample:press-release:acceptance_failed:manual-play:press-release: click "[data-pad=2]": nothing on the page matches it; camera-pla — why: it blocked 7 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 7×] (from run_d94847bf-e42)
- 2026-12-05 · QA keeps finding: monetization:metered-plan-missing:paid-export — this tool runs on the site's backend with the site owner's own provider key, so every use costs the owner money, but the approved Monetization Contract (p — why: it blocked 7 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 7×] (from run_d94847bf-e42)
- 2026-12-05 · Maker chose stop: The site owner must supply GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET through the secure input cards and connect a payment platform in Connections. Once connecte — why: The current preview's POST /api/export/receipt returns HTTP 503 payments_not_connected, not the earlier export_not_connected error. Owner setup also lists both Google sign-in credentials as missing. The visible Record clip control already s (from run_2520981c-455)
- 2026-12-05 · Keep the recording acceptance step aligned with the shared instrument’s visible “Record clip” button on Home and Terms; verify audible replay separately. — why: The preview enters “Stop recording” when “Record clip” is clicked, but the sample looked for “Start recording” and never began the take. (from run_64c8c6eb-7a7-infra-qa)

## Lessons
- 2026-12-05 · Measure clip playback at the first recorded note, not just immediately after clicking Play clip; preserve intentional leading rests. — why: On the same preview a take with a 19-second lead-in was silent during the first 1.2 seconds, while a Dm take with a short lead-in produced a measured Web Audio peak around 0.10. (from run_d94847bf-e42)
- 2026-12-05 · Verify camera play with a physical camera and a live operator; a runner without a camera can check recovery and manual fallback, but cannot verify pinch, slide or release. — why: The approved camera sample expressly requires a live hand, and automated replay only reached the unavailable state. (from run_64c8c6eb-7a7-infra-qa)
- 2026-12-05 · Keep chord pads momentary: measure audible output and active feedback while held, then silence on release; quote numeric selectors such as [data-pad="2"]. — why: The unquoted selector never reached the pad, and the generic toggle probe read false only after pointer-up even though the correctly selected Dm was audible. (from run_880873a5-e1e-qa)
- 2026-12-02 · For the free-first release, keep Pro pricing informational (Coming soon) with no checkout CTA records; the shared header derives its active link from Next.js usePathname. — why: The release gate reads purchase action metadata even when it renders as a self-link, and active navigation should follow the router without per-page props. (from run_c369adac-feb)
