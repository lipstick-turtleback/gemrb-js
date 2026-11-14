# Design decision log

[Archive through round 373](decisions-through-round-373.md) preserves the
original entries, dates and headings. Append new decisions at the end of this
file. Record the reason and authority for each decision. Put behavioral detail
in [engine specs](specs/) and use [port status](port-status.md) for progress.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the direct core portable.** Use plain JavaScript ES modules and
  injected platform services. The direct `@grb/engine` port proceeds in
  dependency waves. The playable sim stays available during the transition
  to the direct engine. [Port roadmap](full-port-roadmap.md) ·
  [Platform interface](platform-interface.md)
- **Keep world raster and UI separate.** Canvas draws original bitmap art
  and world pixels. DOM windows and text, including world-space overhead
  text, project engine state. Existing web DOM IDs are an integration
  contract. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Run unit tests with and without the
  BG2 demo data, Biome and the web build before committing. The owner
  deferred Playwright until full code parity so the settled host can be
  tested against the direct runtime. [Repository rules](../../AGENTS.md)

## 2026-11-14 — round 374: authored rest encounters and elapsed time

- Mounted the decoded ARE rest header in the direct area model. BG2
  probes the selected CRE once per attempted hour after a single chance
  roll. Missing resources advance time one hour. A valid resource
  triggers the encounter message and the shared authored creature
  placement path, including spawn-group budget rules. IWD advances one
  hour before its probe and uses its separate attempt count and Heart
  of Fury bonus (`Map.cpp:2943–3005`).
- Added direct time advancement for the rest pass and the global timer.
  Hour boundaries update weather, clock, item expiry and music. Hour
  skips apply regeneration and familiar relocation. Scripted time changes
  can preserve fatigue. Door closing, tileset transitions and full party
  rest orchestration remain open. Comment rescheduling and encounter
  presentation use injected services
  (`Game.cpp:1429–1513`, `Actor.cpp:3158–3171,8161–8170`).

## 2026-11-14 — round 375: party rest and recovery

- Ported party rest eligibility, interrupted and full recovery,
  heal-only repeat passes and rest triggers. Rest checks report the
  original string key or strref. JS skips missing roster slots while
  retaining GemRB's indexing. Dream playback, healing-spell selection
  and spellbook operations use injected interfaces
  (`Game.cpp:1743–2010`, `Map.cpp:1659–1682`).
- Kept the interrupted-rest spell mask as executed upstream. The
  wildcard passed by Actor::Rest excludes every book. Partial rest still
  reduces intoxication and restores item charges. Full rest recharges
  the spellbook through its interface
  (`Actor.cpp:9290–9349`, `Spellbook.cpp:815–835`).
- Registered the five direct rest script actions. RestPartyEx uses the
  unsigned gold subtraction and the fee-controlled inn dream
  (`Actions.cpp:5520–5570`).
