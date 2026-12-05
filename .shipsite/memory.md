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
- 2026-12-05 · Maker chose build: On / and /terms/ use the same shared instrument. Keep pads momentary, not toggles (use correct momentary-button semantics; preserve real audible state in visibl — why: The approved PRD already specifies the instrument and paid delivery. QA's source excerpt shows actual numbered pads and transient aria-pressed state; the quoted selector played audible Dm (-10.6 dBFS) and the post-click false is expected af (from run_880873a5-e1e-qa)

## Open issues
_(none yet)_

## Lessons
- 2026-12-05 · Keep chord pads momentary: measure audible output and active feedback while held, then silence on release; quote numeric selectors such as [data-pad="2"]. — why: The unquoted selector never reached the pad, and the generic toggle probe read false only after pointer-up even though the correctly selected Dm was audible. (from run_880873a5-e1e-qa)
- 2026-12-02 · For the free-first release, keep Pro pricing informational (Coming soon) with no checkout CTA records; the shared header derives its active link from Next.js usePathname. — why: The release gate reads purchase action metadata even when it renders as a self-link, and active navigation should follow the router without per-page props. (from run_c369adac-feb)
