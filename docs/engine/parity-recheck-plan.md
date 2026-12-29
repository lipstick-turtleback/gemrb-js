# Recursive parity recheck — GemRB.js code vs the GemRB oracle

Date: 2026-11-12 (docs housekeeping round) · Status: **active plan** ·
Oracle: `_refs_/gemrb-master/gemrb/` (pinned zip commit
`874bf8de63c31a2ef9459548857f9b638f417774`, `0.9.6-git`).
Older line numbers refer to `cf82209`. Check the named function before reusing a citation.

## 1. Why this plan exists

The port grew round-by-round (231+ rounds when this plan was written; today’s
total is in [port status](port-status.md)), selectively: each round dug one law,
ported it, pinned it. That produced deep fidelity in the dug spots — and the
round-205 pivot diagnosed the cost: _"details are missing/broken in random places
because the port was selective."_ Three kinds of drift accumulate:

1. **Code drift** — a module ports function A faithfully but silently simplifies
   sibling function B (no branch diff was ever done for B).
2. **Doc drift** — specs/README/status claims fall behind the code (a "deferred"
   note survives the landing; a round pin goes stale; a link rots).
3. **Cite drift** — a `File.cpp:NNNN` cite points at the wrong limb after a
   refactor, or a behavior exists in JS with **no cite at all** (rule 1 violation).

This plan is the **recursive re-audit** that closes all three: descend the whole
codebase subsystem → module → function → branch, classify every node against the
oracle, and record the result in the living docs. It is a recheck, not a re-dig:
rule 10 still holds — where a spec already answers a question, cite the spec;
open the C++ only to _verify_ the spec/code agreement or to dig a node no doc
covers yet.

### Relationship to the sibling audits

| Doc                                                                                                                             | Axis                                  | This plan's use                                  |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------ |
| [full-port-plan.md](plans/full-port-plan.md)                                                                                    | C++→JS conventions                    | how a branch is carried over                     |
| [Archived format audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/format-coverage.md)  | per-format **byte** audit (parsers)   | historical audit evidence for format consumers   |
| [correctness-audit.md](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/correctness-audit.md) | constant **tables** vs oracle headers | every table found in a pass gets a row there     |
| [Port status](port-status.md)                                                                                                   | Current feature gaps and priorities   | Record findings in the ledger pending queue      |
| [mechanics-verification-checklist.md](../../packages/engine-docs/mechanics/verification/checklist.md)                           | gameplay **rules** evidence format    | reuse its evidence format for behavior pins      |
| [docs/engine/ledger/port-manifest.json](ledger/port-manifest.json)                                                              | machine-readable source→target status | every pass updates it; it is the progress ledger |

## 2. The recursion

Four levels, depth-first per subsystem. A node is **closed** only when its exit
criteria hold; closing a child never closes the parent automatically — the parent
re-checks its own cross-child contract (call order, shared state) before closing.

```
L0 subsystem   (e.g. "effects")          — one row of the pass order (§5)
 └ L1 module   (e.g. sim/effects.js)     — one JS file ↔ one-or-more GemRB files
    └ L2 function (e.g. refreshEffects)  — one exported behavior ↔ one C++ method
       └ L3 branch/quirk                 — every if/switch limb, mask, compare
```

- **L0 entry:** list the GemRB files in scope (from the map below) and the spec(s)
  that claim to cover them. **L0 exit:** every L1 closed + the subsystem's
  _update-order contract_ verified against the oracle call chain (this is where
  "random" gaps live — see §5 pass 1).
- **L1 entry:** enumerate every exported function and every module-level constant
  table; map each to its C++ counterpart (or mark host-only/deviation).
  **L1 exit:** every L2 closed, every constant table audited per
  correctness-audit's checklist, manifest entry updated.
- **L2 entry:** read the C++ method once, top to bottom; list its branches.
  **L2 exit:** every L3 classified (§3), the function carries its cite comment,
  and a test pins the behavior (unit; plus real-disc when the disc exercises it,
  synthetic-table/census when it doesn't — the banter precedent).
- **L3:** classify each branch; no exit criteria beyond a recorded classification.

**Recursion triggers (the "re-" in recheck):** a node reopens when (a) its JS or
its mapped C++ counterpart changes, (b) a test or e2e contradicts a recorded law,
(c) a doc claim about it is found stale, or (d) a parent pass finds a cross-module
contract violation. Reopened nodes re-run their own checklist and re-close; the
manifest entry gets the new round number.

## 3. Classification (every L3 branch, every L2 function)

| Class        | Meaning                                                                                       | Required record                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ✅ PARITY    | branch ported, behavior identical                                                             | cite in code + spec law + test pin                                                                       |
| 🌀 QUIRK     | upstream oddity kept verbatim (unsigned compare, off-by-one, sign flip, "unused but working") | cite + spec quirk note + test that _fails_ if "fixed"                                                    |
| ⚠️ DEVIATION | knowingly different (web convenience, unmodelled clock, host seam)                            | reason in the same code comment (rule 1) + decisions.md entry                                            |
| 💀 DEAD      | proven never fires on BG2 (IWD2/EE/PST-only limb, zero writers/consumers)                     | the proof (grep census / flag source) in the spec — e.g. finesse DEX, weapon-style AC, `STATE_EXPLODING` |
| ❌ GAP       | upstream behavior missing from JS                                                             | gap-review row (feature) or spec TODO (law) + priority                                                   |
| 🔧 STALE     | cite/doc/manifest claim wrong                                                                 | fix in the same session (rule 10)                                                                        |

A function with any ❌ is 🟡 at L1; an L1 with unclassified exports cannot close.
**Uncited behavior is a finding even when correct** — rule 1 requires the cite;
add it from the spec (or dig once, then document).

## 4. Per-node checklist (the seven checks)

1. **Cite check** — every behavior comment's `File.cpp:NNNN` resolves in the pinned
   oracle and points at the limb it claims. (Stable zip ⇒ drift only from our side.)
2. **Branch diff** — enumerate upstream branches; each gets a §3 class. Watch the
   known trap families: signed vs unsigned reads (`ieByteSigned`), `>>> 0` masks,
   strict vs inclusive compares, integer division/truncation, iteration order.
3. **Quirk census** — the quirks the spec lists for this node are present in code
   _and_ pinned by a test each (a quirk without a pin will be "fixed" by a future
   refactor).
4. **Deviation register** — every ⚠️ has its reason in the code comment and a
   decisions.md entry; no silent deviations.
5. **Test evidence** — unit pin exists; real-disc pin when the demo exercises the
   path; otherwise a synthetic-table test or a negative disc census (zero users)
   recorded in the spec.
6. **Dead-limb proof** — every 💀 carries its proof; re-verify cheaply (one grep)
   when reopening, because a new opcode can revive a limb.
7. **Doc sync** — spec law matches code; README status row, manifest entry, and
   gap-review row agree; no "pending/deferred" note survives a landing.

## 5. Pass order (L0 queue)

The update-order spine comes first,
because that is where selective-port gaps hide. Each pass = one or more rounds;
each round ends with the rule-8 verify chain and a `Totals:` commit.

| #   | L0 subsystem                         | GemRB scope (core/)                                                                                                                                                                | engine scope                                                                                                                                   | Spec anchor                                                                                                                                                                                                                                                                                                          |
| --- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Tick/update spine**                | `Interface.cpp` (Main/GSUpdate), `GlobalTimer.cpp`, `Game.cpp` (UpdateScripts/AdvanceTime), `Map.cpp` (Update*), `Scriptable/Scriptable.cpp` (Update/TickScripting/ProcessActions) | `core/Interface.js`, `core/GlobalTimer.js`, `core/Game.js`, `core/Map.js`, `core/Scriptable/Scriptable.js`                                     | [tick-loop](../../packages/engine-docs/mechanics/runtime/tick-loop.md), [area-boot-sequence](../../packages/engine-docs/mechanics/world/area-activation.md)                                                                                                                                                          |
| 2   | **Effects & stat rebuild**           | `EffectQueue.cpp`, `Effect.cpp`, `FXOpcodes.cpp` (plugin), `Actor.cpp` (RefreshEffects/RefreshPCStats/InitRound)                                                                   | `core/EffectQueue.js`, `core/Effect.js`, `plugins/FXOpcodes/handlers.js`, `core/Scriptable/Actor.js`                                           | [effects](../../packages/engine-docs/mechanics/magic/effects.md), [stat-mods](../../packages/engine-docs/mechanics/characters/stat-modifiers.md), [equipment-effects](../../packages/engine-docs/mechanics/items/equipment-effects.md)                                                                               |
| 3   | **Combat**                           | `Actor.cpp` (PerformAttack/GetDefense/LuckyRoll/Damage/HandleDamageTypeMods), `CombatInfo.cpp`, `Projectile.cpp` hit path                                                          | `core/Scriptable/Actor.js`, `core/Scriptable/CombatInfo.js`, `core/Projectile.js`                                                              | [stat-mods](../../packages/engine-docs/mechanics/characters/stat-modifiers.md), [saving-throws](../../packages/engine-docs/mechanics/combat/saving-throws.md), [projectiles](../../packages/engine-docs/mechanics/magic/projectiles.md)                                                                              |
| 4   | **GameScript census**                | `GameScript/{Actions,Triggers,GSUtils,Objects,Matching,Targets,GameScript,ParseBCS}.cpp`                                                                                           | `core/GameScript/` (`ActionLinks.js`, `StatTriggerLinks.js`, `ScriptLinks.js`, `GSUtils.js`, `Matching.js`, `ParseBCS.js`)                     | [bcs-interpreter](../../packages/engine-docs/mechanics/scripting/bcs-interpreter.md)                                                                                                                                                                                                                                 |
| 5   | **Movement & world entities**        | `Scriptable/Movable.cpp`, `PathFinder*.cpp`, `TraversabilityCache.cpp`, `Scriptable/{Door,Container,InfoPoint,Highlightable}.cpp`, `IniSpawn.cpp`                                  | `core/Scriptable/{Movable,Door,Container,InfoPoint,Highlightable}.js`, `core/PathFinder.js`, `core/TraversabilityCache.js`, `core/IniSpawn.js` | [movement-pathfinding](../../packages/engine-docs/mechanics/world/movement-and-pathfinding.md), [doors](../../packages/engine-docs/mechanics/world/doors.md), [containers](../../packages/engine-docs/mechanics/world/containers.md), [are-entities](../../packages/engine-docs/mechanics/resources/are-entities.md) |
| 6   | **Inventory, items, stores, spells** | `Inventory.cpp`, `Item.cpp`, `Store.cpp`, `Spellbook.cpp`, `Spell.cpp`, `ProjectileServer.cpp`                                                                                     | `core/Inventory.js`, `core/Item.js`, `core/Store.js`, `core/Spellbook.js`, `core/Spell.js`, `core/ProjectileServer.js`                         | [inventory](../../packages/engine-docs/mechanics/items/item-icons-and-trade.md), [thieving](../../packages/engine-docs/mechanics/characters/thieving.md)                                                                                                                                                             |
| 7   | **Dialog, display, banter, journal** | `DialogHandler.cpp`, `Dialog.cpp`, `DisplayMessage.cpp`, `Scriptable/OverHeadText.cpp`, `Game.cpp` (journal/banter timers)                                                         | `core/DialogHandler.js`, `core/Dialog.js`, `core/DisplayMessage.js`, `core/Scriptable/OverHeadText.js`                                         | [dialog](../../packages/engine-docs/mechanics/scripting/dialog.md), [banter](../../packages/engine-docs/mechanics/scripting/banter.md)                                                                                                                                                                               |
| 8   | **Persistence & campaign**           | `SaveGameIterator.cpp`, `SaveGameAREExtractor.cpp`, GAM/SAV/WMP importers (plugins), `WorldMap.cpp`, `Calendar.cpp`                                                                | `core/SaveGameIterator.js`, `core/SaveGameAREExtractor.js`, `plugins/{GAM,SAV,WMP}Importer/`, `core/WorldMap.js`, `core/Calendar.js`           | [savegame](../../packages/engine-docs/mechanics/persistence/save-files.md), mechanics pages                                                                                                                                                                                                                          |
| 9   | **Animation & render law**           | `CharAnimations.cpp`, `Animation*.cpp`, `ScriptedAnimation.cpp`, `TileMap.cpp`, `FogRenderer.cpp`, `Palette.cpp`                                                                   | `core/CharAnimations.js`, `core/Animation.js`, `core/ScriptedAnimation.js`, `core/TileMap.js`, `core/FogRenderer.js`, `core/Palette.js`        | [actor-animations](../../packages/engine-docs/mechanics/presentation/animation-stances.md), [avatar-animation](../../packages/engine-docs/mechanics/presentation/avatar-selection.md), [rendering-order](../../packages/engine-docs/mechanics/presentation/draw-order.md)                                            |
| 10  | **Platform seams & host**            | `Video/`, `Audio/`, `GUI/` boundaries, `Interface` config/initvars                                                                                                                 | `packages/platform-{node,web}`, `apps/game` seams                                                                                              | [platform-interface](platform-interface.md), [interaction](../../packages/engine-docs/mechanics/interface/interaction.md), [HUD](../../packages/engine-docs/mechanics/interface/message-window-and-action-bar.md)                                                                                                    |

Passes 1–3 are the P0 spine; 4–8 are breadth; 9–10 are presentation/host contracts
(the engine side of each still gets the full checklist — presentation deviations are
⚠️ with reasons, never silent).

**Status log (historical, rounds 233–263, written against the retired sim; current progress lives in [port-status](port-status.md)).** Test names in this log are as they were written then: several (`tick-spine.test.js`, `effect-result-semantics.test.js`) never existed or do not exist today, and [lessons-learned](verification/lessons-learned.md) keeps `tick-spine.test.js` as the named example. Read the log as a record of claims, not as a pin index. Pass 1 (tick/update spine) **closed round 233** — 11 branch-diff gaps
found, fixed + pinned in `tick-spine.test.js`, laws recorded in
[tick-loop.md §3.5](../../packages/engine-docs/mechanics/runtime/tick-loop.md), leftovers in the gap review
(StateOverrideTime, CanFree, hibernate partition, AdvanceTime ≥1h limbs);
the §6 manifest finding closed (74 entries, all 48 sim modules, vocabulary
normalized). Pass 2 (effects & stat rebuild) **core closed rounds 234–235** —
EffectQueue result semantics restored to upstream (unconditional ABORT/
NOT_APPLIED tombstone, Slow two-pass via FX_PERMANENT, ApplyEffect entry gates,
reverse UpdateEffects), pinned in `effect-result-semantics.test.js`; the
RefreshEffects stat-rebuild ordering for the ported limbs verified against
Actor.cpp:2743–2898 (resetStats→ApplyAllEffects→endPass→DEX-AC→RefreshPCStats→
haste-APR), and CON regen corrected to PC-only (round 235). The remaining pass-2
items are **subsystem-dependent** and scoped in the gap review, not half-ported:
AddBonusSpells needs the SlotCount/SlotCountWithBonus slot model (the port uses
copy-based memorization; mxsplwis.2da, Spellbook.cpp:659–686); the PCF
post-change loop, charm snap-out (needs op 5), EFFECT_REINIT_ON_LOAD (needs those
opcodes), checkHP hack and FirstApply/SetPosition are latent on unported handlers.
Next: pass 3 (combat) — **started round 237** with BG2 spell disruption
(damage interrupts casting, mechanics/magic/spell-disruption.md) and **round 238** casting
time (mental speed + op 189 CastingSpeedModifier, mechanics/magic/casting-time.md) and
**round 239** State:Stun/Cure:Stun (op 45/46), **round 240** State:Hold/
Cure:Hold (op 175/185/162) + match_ids IDS gate, and **round 241** State:Panic/
fear (op 24) + the flee movement chain, and **round 242** State:Feeblemind/
Cure:Feeblemind (op 76/77), and **round 243** Overlay:Web (op 157)
(mechanics/characters/conditions.md) — **all five P1 crowd-control setters are now ported**;
**round 245** aligned op 102 to the effect-queue absorption gate and landed the
globe overlays (op 155/156, mechanics/magic/spell-protection.md), and **round 246**
LoreModifier (op 21, mode 2 = guaranteed identify), and **round 247**
MagicResistanceModifier (op 166, closes the MR loop), and **round 248**
Protection:Projectile (op 83, live-record projectile-immunity gate), and **round
250** Protection:Creature (op 100, isProtectedFromCreature wired into seeCore /
nearest), and **round 252** the weapon-enchantment/item-flags model +
Protection:Weapons (op 120, mechanics/combat/weapon-immunity.md) — the protection family is
complete — and **round 254** Cure:Death (op 32, Raise Dead / Resurrect,
mechanics/combat/resurrection.md), and **round 256** Spell:Cast (op 146, via the
ForceSpell/ReallyForceSpell action bridge + the name-dispatch case fix) and **round
257** Spell:CastPoint (op 148, ForceSpellPoint/ReallyForceSpellPoint bridge), and
**round 261** landed the spellbook casting window (option B, mechanics/magic/casting-window.md —
deplete at cast start, interruptible SpellbookCast action, completion promise keeps the
host .then() contract). The P0 spellcasting core is now faithful; **round 262** added
Identify (op 149, IDENTIFYMODE stat and onIdentify seam) and **round 263** Spell:Learn
(op 147, core learnSpell — known-spell array and innate memorization,
mechanics/magic/spellbook-and-learning.md). Remaining depth is the full book-type/level/slot spellbook
model.

## 6. Known starting findings (seed the queue)

Recorded during the 2026-11-12 housekeeping, when the behavioral port still
lived in the since-retired `packages/sim` and `packages/core` (see
[core absorption audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/core-absorption-audit.md)). Kept as the history
of what pass 1 closed; new findings go to [found issues](found-issues.md):

- **Manifest under-coverage:** `docs/engine/ledger/port-manifest.json` carries 60 entries while
  `packages/sim/src` has 48 modules + core subsystems; many landed modules have no
  entry, and status vocabulary drifted (`done` vs `ported` vs `ported-partial`).
  Pass 1 normalizes the vocabulary to the manifest's own `$comment`
  (`not-started | in-progress | ported | verified`) and adds one entry per L1
  module with its GemRB source(s), spec, and tests.
- **Round pins in prose:** mechanics pages pinned "round 176"; prefer round-less
  law statements + a single "current as of round N" line per page (fixed in this
  housekeeping; keep the convention).
- **Spec "deferred" notes:** any note older than its landing round is 🔧 STALE —
  e.g. `RemoveTraps` was dug-deferred in §13 but landed round 74; sweep for the
  pattern `deferred|pending|unported` per spec during its pass and re-classify.

## 7. Recording protocol (where findings land)

- **Behavior law / quirk / dead-limb proof** → the subsystem spec, same session,
  with `File.cpp:NNNN` cites (rule 10). New spec section per newly dug area.
- **Porting choice / deviation / contest winner** → dated `decisions.md` entry
  (append at the end; never rewrite history).
- **Constant table verdict** → a [found issues](found-issues.md) row (a
  verified-clean area gets one line; the old
  [correctness audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/correctness-audit.md) is archived).
- **Feature-level gap** → `docs/engine/ledger/port-manifest.json → pending` with priority and cite.
- **Status** → the ledger in `docs/engine/ledger/` (`port-manifest.json` active work,
  `port-manifest.unverified.json`, `port-manifest.done.json`, merged and split by
  `scripts/manifest-io.mjs`; file status + tests + round) and its `pending`
  queue; regenerate the single report (`npm run port:report` →
  [`port-status.md`](port-status.md)). Other docs only link to it — they carry
  no status tables (AGENTS.md rule 7).
- **Nothing stays only in a commit message.** A finding without a doc home is an
  unfinished finding.

## 8. Tooling (cheap censuses, run per pass)

All local; no new runtime deps. One-off probes live in `_tmp_/` and are never
committed (AGENTS.md rule 16); permanent census _tests_ live beside the subsystem.
Run anything heavy through the memory guard (rule 22).

```sh
# uncited behavior sweep: exported functions without a .cpp/.h cite nearby
grep -n "export function" packages/engine/src/<core-or-plugins>/<Module>.js
grep -c "\.cpp:\|\.h:" packages/engine/src/<core-or-plugins>/<Module>.js

# cite and doc gates (each is part of npm run check)
npm run check:cites        # every File.cpp:NNNN cite in code lands on its definition
npm run check:bare         # code bare :NNNN spans have a visible owner file and miss blanks
npm run check:specs        # every named cite in packages/engine-docs/mechanics resolves and fits
npm run check:spec-bare    # spec bare :NNNN spans have a visible owner file and miss blanks
npm run check:ledger       # found-issues rows keep their shape and one live disposition
npm run check:arity        # GUI `svc.*` calls pass no more arguments than the binding declares
npm run check:doc-commands # every `npm run` name and scripts/*.mjs path a page prints exists
npm run check:span-edges   # a span may not start or end on a blank or foreign comment line
npm run check:manifest-refs # a record's target exists and its note names a test the record lists
npm run check:archive      # the archive index rows match the files they index
npm run check:decisions    # the log's size and its archive are one conserved total
npm run check:doc-tests    # every `*.test.js` a live page names exists in the tree
node scripts/check-doc-links.mjs     # links and #anchors resolve (no npm alias; runs inside check)
node scripts/port-status.mjs --check # the generated report matches its inputs (header included)
```

Which gate proves which artifact: a code cite → `check:cites`; a code bare span →
`check:bare`; a spec cite → `check:specs`; a spec bare span → `check:spec-bare`; a
ledger row → `check:ledger`; a command or script path printed in prose →
`check:doc-commands`; a link or heading anchor → `check-doc-links`; a GUI
`svc.*` call site → `check:arity`; the generated report → `port-status --check`.
No gate reads prose for truth — that stays the auditor's job (§5).

```sh
# stale-claim sweep in the subsystem's docs
grep -n "deferred\|pending\|unported\|not started\|TODO" packages/engine-docs/mechanics/<area>/<page>.md

# dead-limb re-verification (example pattern)
grep -rn "STATE_EXPLODING" _refs_/gemrb-master/gemrb/

# ledger tally: read the generated report, never the split JSON by hand
npm run port:report && sed -n '1,40p' docs/engine/port-status.md

# evidence chain (AGENTS.md rule 8) after each round
npm test && npm run check:fix && npm run check && npm run build:web
npm run test:data     # classic BG2 demo checks, before a final commit
# e2e is skipped until full code parity (owner decision, rounds 233/275).
```

Census tests worth keeping permanently (pattern: full-disc counts that pin a law's
reachability): the BCS opcode census (round 58), the op-173/op-39/stun-header
censuses, the CRE fold census (352/3155), the loadable-area census (8/358). Of those
only the CRE fold survives in the tree, as
[resources/cre-v1.test.js](../../packages/engine-docs/test/resources/cre-v1.test.js) (the BG2 demo's 3155
CREs: 3152 exact, 3 padded); the rest went out with `packages/sim` and have no file
here — re-deriving one is a §5 pass task, not a reading of this page. A census that
does exist is [magic/opcode-census.test.js](../../packages/engine-docs/test/magic/opcode-census.test.js)
(effect opcodes, pinned against the magic page).

## 9. Exit criteria

- **Node:** §4 checklist green, classification recorded, manifest updated.
- **Subsystem (L0):** all L1 closed; update-order contract verified against the
  oracle call chain; spec carries no unclassified ❌ on the P0 path; census tests
  green on unit + disc.
- **Plan:** every L0 closed; zero uncited behaviors in `packages/engine`
  (grep census and `npm run check:cites` clean); manifest covers every module with the
  normalized vocabulary; gap-review holds only deliberate, prioritized ❌ rows;
  the verify chain green. After that, the plan stays armed: §2 recursion triggers
  reopen nodes on every future change — parity is a maintained state, not a
  one-time badge.
