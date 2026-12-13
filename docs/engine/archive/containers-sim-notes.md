# Ground containers: retired-sim notes

Archived verbatim from [`containers.md`](../mechanics/world/containers.md) on
2026-12-13 (AGENTS.md rule 25). These passages described the retired `@grb/sim`
(`GroundContainer`, `core/are.js`, `containers.js`, area-boot).

(`core/are.js` applies the same fallback when `w<=0||h<=0`)

documented inline in `containers.js` `inBBox`)

`GroundContainer` (our wrapper) adds only `opened` (state we own; GemRB tracks it inside the
`Container` Scriptable) and copies the ARE fields the interaction layer needs (`lockDifficulty`,
`trapped`, `trapDetected`, `trapDetection/RemovalDifficulty`, `keyResRef`, `openFailureText`,
`launchPos`, `script`, `name`, `bbox`, `polygon`).

—
we resolve at ARE mount (area-boot), same moment, same semantics.

(must exist → our `hasItem` probe on the scheduler)

the ARE ITEM block decode in `core/are.js`.

### 5. Deviations

- `GroundContainer.opened` is ours; GemRB keeps open state in the `Container` Scriptable and
  `OpenContainer` (`GameControl.cpp:2040`) also needs the inventory/trade window (unported).
- Random resolution needs an `hasItem` existence probe (scheduler `.itm` lookup); GemRB has the
  full `GameScript::Items` registry.

### 6. Deferred edges

Trap rolls (`DetectTraps`/`RemoveTraps` — `slttrap.2da` DCs), `TryPickLock` (`Container::TryPickLock` `Container.cpp:133–138`, `Highlightable::TryPickLock` :171), `CONT_RESET` scripting, door item lists, `MergePiles`/`AddItemToLocation`,
item pickup sounds, `SanitizeCharges`/`SanitizeItem`, `ResolveExpiry`, container area-scripts,
ground-icon BAM drawing (cap 3 — `MAX_GROUND_ICON_DRAWN`, `Scriptable.h:27`; frame (0,0)
`Container.cpp:128 GetBAMSprite(itm->GroundIcon, 0, 0)`).
