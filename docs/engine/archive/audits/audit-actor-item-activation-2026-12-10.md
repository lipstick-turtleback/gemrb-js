# Actor item activation review · 2026-12-10

| ID    | Port location                                                   | Oracle                                    | Finding                                                                                                                                                                                                                                                                                      |
| ----- | --------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUI-1 | `core/Scriptable/Actor.js` UseItem, UseItemPoint and ChargeItem | `Actor.cpp:9488–9525,9819–9876,9924–9971` | Both activation methods retain the cached ITM reference. GemRB returns it before attempting Use Magic Device. ChargeItem also obtains its own lookup when an item argument is absent. The port should return that owned reference while leaving a supplied item's ownership with the caller. |
| AUI-2 | `core/Scriptable/Actor.js` TryUsingMagicDevice                  | `Actor.cpp:9441–9482`, `Effect.h:91`      | Scroll misfire uses the first effect's Parameter1 as a signed spell level. The JS path can treat a negative level as a large unsigned value, turning the skill check into an automatic failure and forwarding the inflated dice count to backlash. A nonzero Power still takes precedence.   |

The initial comparison agreed on the inability and aura gates, the
preflight daily-charge check, charge expenditure on a misfire, and use
of the configured attack-round cooldown. Projectile construction still
precedes any charge that can break the item
(`Actor.cpp:9488–9534,9819–9883`).
