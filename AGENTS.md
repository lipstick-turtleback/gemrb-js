# AGENTS.md — working rules for this project

Guidance for anyone (human or agent) working in this repo. It states the idea,
the non-negotiable rules, the tech stack, and where the authoritative docs
live. Keep this file current; deeper and evolving material lives under
[`docs/`](docs/).

## What this project is

**grb-js** is a pure-JavaScript behavioral reimplementation of the
[GemRB](https://gemrb.org) Infinity Engine runtime: it loads **original,
unconverted** Baldur's Gate II data (BG2:SoA first) on Node.js and the web,
with one shared engine core. GemRB (C++) is the **behavioral oracle** — we
port behavior and structure, not code lines. The web build is the primary
surface today; the end state is an engine portable to other hosts.

The intent is **preservation**: original game data files are platform-agnostic
and will outlive every executable, while engine binaries rot. Reimplementing
the engine once, portably, means these legendary games run on any platform
without problems for the foreseeable future — needing nothing but the
player's original data files. (Full mission statement: README "Why this
exists".)

- **Behavioral oracle:** `_blobs_/gemrb-master` (GemRB, C++, GPL-2.0) — read-only,
  never edited, never shipped. Cite it as paths relative to its `gemrb/` dir
  (e.g. `core/Scriptable/Scriptable.cpp:187`). The authority on _runtime behavior_.
- **Structure references** (read-only, never shipped) — authorities on _file
  formats / data layouts_, used to cross-check the `packages/core` parsers:
  - `_blobs_/NearInfinity-devel` (NearInfinity, Java, LGPL-2.1): per-resource
    struct definitions under `src/org/infinity/resource/{are,cre,itm,spl,sto,…}`
    and per-opcode classes under `…/resource/effects/OpcodeNNN.java`; correctness
    checkers under `…/check/`. Cite as `NearInfinity: src/org/infinity/…`.
  - `_blobs_/weidu-devel` (WeiDU, OCaml, GPL-2.0): format parsers (`src/cre.ml`,
    `src/itm.ml`, …) and BCS/BCS-script grammars (`src/bcsparser.mly`,
    `src/bafparser.mly`). Cite as `WeiDU: src/cre.ml`.
- IESDP reference mirror: [`docs/refs/iesdp`](docs/refs/iesdp) (opcode/field tables).
- When sources disagree, **GemRB wins for behavior**, NearInfinity/WeiDU/IESDP
  inform structure; record the contest and the winner in `docs/engine/decisions.md`
  (e.g. the signed saves/resists block: GemRB `ieByteSigned` beat IESDP's unsigned
  labels). See [`docs/engine/reference-sources.md`](docs/engine/reference-sources.md).

## Non-negotiable rules

1. **GemRB parity is design law.** Every ported behavior cites the upstream
   source (`// DisplayMessage.cpp:151` style comments in code). Where we
   knowingly deviate (no Python GUI, web-native conveniences, missing feature
   dictionaries), the deviation and its reason are stated in the same comment.
2. **License hygiene.** GPL-2.0-or-later everywhere (behavioral port of a GPL
   engine). Game data must never enter git: everything under `_blobs_/**`
   stays local only; fixtures are synthetic or from GemRB's redistributable
   GPL demo. Two sanctioned exceptions, both free-software bytes (see README
   "Upstream GemRB"): the committed oracle backup `_blobs_/gemrb-master.zip`,
   and GemRB's own `unhardcoded/` engine tables vendored under
   `packages/core/src/data/` (provenance noted in `docs/engine/decisions.md`).
3. **No TypeScript compilation.** Plain ES modules + JSDoc types. No build
   step for packages; esbuild is only the web host's bundler.
4. **`packages/core` has zero runtime dependencies** and must not import
   `node:*` or browser APIs. Everything platform-specific is injected via the
   `@grb/platform-node` / `@grb/platform-web` adapters.
5. **Sim is model, host is view.** `packages/sim` never touches DOM/canvas and
   never decides presentation; hosts render engine state (`onDisplayString`
   seam, `Scriptable.overHead`, …) but never mutate it as a side effect.
6. **Existing e2e DOM ids are API.** `#pick #areas #ents #walk #messages
   #view #hint #dlg #dlg-text #dlg-opts #journal #empty #loglevel #ctx-menu`
   must keep working when UI frameworks are introduced; migrate incrementally.
7. **Docs ride the code.** When a subsystem lands or a design choice is made,
   update the README status table, `docs/engine/implementation-plan.md` §0,
   and [`docs/engine/decisions.md`](docs/engine/decisions.md) (append dated
   entries; never rewrite history there).
8. **Verify before every commit** (all green, from repo root):

   ```sh
   npm test                          # unit tests (node --test)
   GRB_TEST_DATA=1 npm test          # + real BG2-demo-disc checks
   npm run check:fix && npm run check # biome lint+format
   npm run build:web                 # web bundle builds
   npx playwright test               # e2e on the viewer
   ```

   The commit message body ends with a `Totals:` line carrying the test
   counts (`Totals: unit X/Y/Z, e2e A/B`).
9. **npm package installs are pre-approved** by the project owner — install
   what is needed; prefer zero-dep and small, well-known libraries.
10. **Dig once — GemRB findings must be documented.** Anything dug out of the
    `gemrb-master` checkout (mechanics, z-order/draw rules, stance/animation
    selection, data-layout answers, magic constants) is written **in the same
    session** into the right doc with `File.cpp:NNNN` cites: behavior detail
    → `docs/engine/specs/`, porting choices → dated entry in
    `docs/engine/decisions.md`. The checkout exists for first-time digging;
    later work cites the docs and must not re-read upstream C++ for questions
    the docs already answer (example: [`docs/engine/specs/rendering-order.md`](docs/engine/specs/rendering-order.md)).

## Rendering layer split — pixels vs DOM

The one rule that decides where any new visual belongs:

> **Glyphs and UI chrome → DOM. Bitmap art and world raster → canvas.**

- **Canvas (world raster)** — everything the original engine drew from asset
  bytes: area backgrounds (WED/TIS→MOS), actor/item sprites (BAM animation,
  searchmap depth sorting), spell effects/overlays, day/night tint.
- **DOM (Preact overlay above the canvas)** — all windows and all text:
  message/log window, journal, dialog panel, stats/inventory/spells/combat
  windows, tooltips, **and world-space text popups** (overhead speech bubbles,
  damage floats, trap/label/status popups anchored by the world→screen
  transform) plus debug controls. Window chrome is mouse-draggable and
  mouse-resizable, position persisted per window.
- **Why this is parity, not deviation:** GemRB itself separates
  `core/World`+viewport rasterization from `core/GUI`/`WindowManager` — the
  message window, journal, dialog and tooltips were never world pixels. The
  DOM layer is our GUI layer; it gets crisp fonts, hit-testing, a11y and CSS
  animation for free, while the canvas stays 1:1 faithful to the original's
  pixel output.
- World popups are still **engine state** projected by the view (e.g.
  `Scriptable.overHead` mirrors `OverHeadText`), so Node/headless parity is
  preserved: the DOM is a projection, never a source of truth.

## Tech stack

- Runtime: Node.js **≥ 26 (current LTS)** (`node --test`), browser
  (Chromium-first, ESM). `.nvmrc` pins the line.
- Language: plain JS ES2022 + JSDoc; Biome for lint+format (tabs, double
  quotes — see `biome.json`).
- Web UI: **Preact** + esbuild JSX (`jsx: automatic`, `jsxImportSource:
  preact`); UI components live in `apps/web/ui/`. No component framework in
  packages — hosts only.
- Bundling: esbuild for `apps/web` (`npm run build:web`, `npm run dev` serves
  - watches; `GRB_DEV_GAME=<root>` mounts game data at `/game` for e2e).
- E2E: Playwright (`e2e/`, `playwright.config.js`).
- Workspaces: `packages/*` (`@grb/core`, `@grb/sim`, `@grb/platform-node`,
  `@grb/platform-web`, `@grb/cli`). `apps/web` is intentionally not a
  workspace — it is an esbuild bundle.

## Doc map

Use the [BG2 gameplay mechanics index](docs/engine/mechanics/index.md) to find player-facing rules, port coverage, and links to the subsystem specs.

| Path                                                                       | Purpose                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`_plan_/plan.md`](_plan_/plan.md)                                         | original high-level architecture + milestones (spec)                           |
| [`README.md`](README.md)                                                   | what is actually built; status table; usage                                    |
| [`docs/engine/overview.md`](docs/engine/overview.md)                       | how the Infinity Engine works (behavioral model)                               |
| [`docs/engine/reference-sources.md`](docs/engine/reference-sources.md)     | GemRB/NearInfinity/WeiDU/IESDP — which source governs which subsystem          |
| [`docs/engine/full-port-plan.md`](docs/engine/full-port-plan.md)           | faithful full GemRB-core port: C++→JS conventions + subsystem map              |
| [`docs/engine/platform-interface.md`](docs/engine/platform-interface.md)   | strict portability layer (video/audio/input/time/fs) — swap per device         |
| [`docs/engine/correctness-audit.md`](docs/engine/correctness-audit.md)     | constant-table audit vs GemRB (found FX_RESISTANCE inversion; verified tables) |
| [`docs/engine/implementation-plan.md`](docs/engine/implementation-plan.md) | execution order, "where we are", mocks, exit criteria                          |
| [`docs/engine/specs/`](docs/engine/specs/)                                 | per-subsystem behavior specs (the law for each port)                           |
| [`docs/engine/decisions.md`](docs/engine/decisions.md)                     | dated log of design decisions                                                  |
| [`docs/bg2-demo-data.md`](docs/bg2-demo-data.md)                           | BG2 demo data provenance + extraction                                          |
| [`docs/refs/iesdp`](docs/refs/iesdp)                                       | IESDP mirror                                                                   |
| [`port-manifest.json`](port-manifest.json)                                 | machine-readable porting status                                                |

## Repo layout

```
packages/core            dependency-free formats/resource pipeline (KEY BIF TLK BAM MOS TIS PAL IDS 2DA WED …)
packages/sim             simulation: world, actors, scripts (BCS), actions/triggers, movement, dialog, journal, spells
packages/platform-node   Node adapters (filesystem, compression)
packages/platform-web    browser adapters (File System Access, CompressionStream)
apps/cli                 inspect CLI
apps/web                 browser host: canvas viewer + Preact overlay windows + walk-sim harness
apps/web/ui              Preact components (window chrome, message window, world popups)
e2e                      Playwright specs against the viewer
scripts                  demo extraction + web dev server + one-off probes (delete probes before commit)
tests/fixtures           synthetic fixtures + GPL demo-derived fixtures
```

## Current focus (next)

Display subsystem (`DS_*` flags, `displayStringCore`, overhead text) + Preact
window layer (draggable/resizable chrome, message window, world text popups).
Done since: effects/opcodes (stat mods, equip effects, regen), weapon dice
(ITM extended headers → combat THAC0/damage bonuses), per-damage-type AC modifiers (op0 bits → the hit check), projectiles, containers
& trade, chargen PC; the dialog window migrated onto the window layer as a
wide bottom-docked `.grb-win`; the `#status` HUD was retired into the Game
Log's category filters (round 84) so `#messages` is its rule-6 successor
there; the automatic banter + area-comment timer (`sim/banter.js`,
`docs/engine/specs/banter.md`) landed as a fidelity port — the demo ships
none of its five tables, so it is proven by synthetic-table tests and
silent on the disc; the web host now turns `game.subtitles` on (BG2 ships
the var on via initvar; the engine fallback is off — rule 5); and op 54
ToHitModifier feeds the hit check through the `STAT.TOHIT` stack + `thac0`
base rewrite (`specs/stat-mods.md` "ToHitModifier", the
bonus↔THAC0 form flip); and damage-type resistances — opcodes 27–31/84–89 +
`dmginfo.2da`-driven reduction inside `damageActor` (`Actor::HandleDamageTypeMods`),
with melee rerouted through `damageActor` so every hit respects them
(`specs/stat-mods.md`; the old "resists.2da/dmgtypes.2da" note was a lore
error — `dmginfo.2da` is the real table); and CRE resistance-byte seeding
into `RESIST* 14–24` at ARE boot via the raw `StatTable.seedBase` import
write, with the saves/resists/luck block decoded signed (GemRB
`ieByteSigned` beats IESDP's unsigned labels, `CREImporter.cpp:1306–1331`);
and saving throws — save bytes seeded to stats 9–13 (+ luck 32) at boot,
with `CheckSaves`/`GetSavingThrow`/`RollSaves`: the shared five-d20
`IF_USEDSAVE` cache, the bit-mapped `SavingThrowType` table, C-unsigned
halving (`specs/saving-throws.md`); and THAC0/APR parity — the hit check is
strict `>` under BG2's `ReverseToHit` (`Actor.cpp:7565–7574`), the CRE APR
byte folds at boot (`CREImporter.cpp:1302–1305`) and `attacksPerRound` runs
`InitRound`'s doubled encoding, per-round alternation and zero-APR
exemption (`specs/stat-mods.md` "ReverseToHit and the THAC0/APR import");
and CRE AC-mod seeding — the four damage-type AC mod words after the AC
words seed `IE_ACCRUSHINGMOD…ACSLASHINGMOD` at ARE boot
(`CREImporter.cpp:1294–1299`, `seedBase`), feeding the round-43
`GetDefense` hit-check lookup (`specs/equipment-effects.md` §5); and the STR→THAC0 ability row —
melee weapons flagged `IE_ITEM_USESTRENGTH(_HIT)` (`Item.h:55/58`) add the
wielder's `strmod`/`strmodex` TO_HIT row (`Interface.cpp:3955–3970`,
`MaximumAbility` 25 — `Interface.cpp:1581`; `strmodex` only at score 18),
negated per `Actor.cpp:7213` (`sim/ability-bonuses.js`, shared law with the
thieving port); the finesse DEX branch was dug and proven dead on BG2
(`IE_FEATS1..3` is IWD2-only, `CREImporter.cpp:1521–1524`)
(`specs/stat-mods.md`); and the same tables' DAMAGE column riding the
damage dice — `WeaponDamageBonus` (`Actor.cpp:7675–7689`) gates on
`WEAPON_USESTRENGTH|WEAPON_USESTRENGTH_DMG` (`Item.h:55/57`, raw bits
0x01|0x04 — the hit row keeps 0x01|0x08) and ADDS the column-1 row (damage form, no negation) (`specs/stat-mods.md`);
and the auto-hit limb of the hit chain — `Immobile() || (IE_STATE_ID & STATE_SLEEP)`
runs **before** the natural-1 limb (`Actor.cpp:7563–7574`), so even a nat 1 lands
on a sleeper; `combat.js` `immobileTarget()` mirrors the `Actor::Immobile`
fields (IE_HELD 58 / IE_CASTERHOLD 70 stacks, STATE_STILL =
stunned|frozen|petrified, `ie_stats.h:132`) plus STATE_SLEEP — the sim's
clock limb (TimeStoppedFor) is unmodelled (`specs/stat-mods.md`); and the
MC_LARGE_CREATURE alternative damage dice — a weapon header with
AltDiceSides swaps its damage dice to AltDiceThrown × AltDiceSides against
targets flagged 0x2000 (`ie_stats.h:191`), exchanging only the weapon's own
bonus for AltDamageBonus (`Actor.cpp:7548–7558`), with the CRE flags dword
seeding `IE_MC_FLAGS` (215) at boot (`CreImporter.cpp:829`); upstream's
"unused, but working" was disproved on the disc (ten d6 alt headers, two
wielders in placed areas, SAHZOMB flagged — LuckyRoll's `dice < 1`
short-circuit covers the 0d6 nine, per-die luck documented as a deviation,
`specs/stat-mods.md`); and the haste APR block at the tail of `Actor::RefreshEffects`
(`Actor.cpp:2837–2855`, the two-arg overload :2740 — not `Actor::Haste()`): after
ALL modifiers, `STATE_HASTED` guards a signed-`IE_IMPROVEDHASTE` scaling of the
doubled APR (×2 / `+= 2 − apr%2` round-to-even — whole numbers gain +2 — / weak
flavor odd-only), then a **direct** `Modified[IE_NUMBEROFATTACKS]` write past the
max-table clamp ("possibly exceeding the limit of 5", `:2837`); ported as `combat.js
applyHasteApr` called from `map.js refreshActorEffects` with the unclamped
`StatTable.setModifiedRaw`, consumed by `attacksPerRound` (`specs/stat-mods.md`).
and **regeneration completed** — op 98 all RPD modes per GemRB's enum (`opcode_params.h:17–26`; SECONDS=3, IESDP's 0 is wrong for us), upstream's strict `Parameter5 >= gameTime` guard (first heal +1 tick, +1 drift/heal), cadence `p4||1` s through `GetAdjustedTime` (`Actor.cpp:11699–11709` — haste ÷2 by the Parameter1-quirk, slow ×2), the EE ROUNDS rewrite proven dead on BG2 (`EnhancedEffects = 0`), and the **not-rest-only** CON limb (`Actor.cpp:3117–3125`) ticking +1 HP per `hpconbon` col-3 seconds in the map tick via `applyConRegen` (table absent from demo → synthetic-table proven) (`specs/equipment-effects.md` §6).
and **poison completed** — op 25 State:Poisoned runs all eight RPD modes (`opcode_params.h:17–26`, the poison-only SNAKE/RPD_7/ENVENOM too) on upstream's **modulo gate** `GameTime % interval == 0` (`FXOpcodes.cpp:2018–2021` — first-apply boundary tick, `tmp==0` burns every pass, PERCENT pool decrements before the damage so exhaustion overshoots one tick and self-removes via the new `FX_RESULT.REMOVE` ≡ upstream `FX_ABORT` tombstone `EffectQueue.cpp:1256–1261`), with the `:1930–1939` dedupe asymmetry verbatim (param+tombstone count vs. opcode-only order — mixed poisons can mutually silence); op 11 cure tombstones + clears the `STATE_POISONED 0x4000` base bit; op 173 is `NewStat(IE_RESISTPOISON 74)` riding the round-45 dmginfo reduction — the demo KEY indexes zero ITM/SPL/EFF, and vampreg*'s equipping blocks are the whole-disc op 173 census (p1=100 immunity, proven equip→0-damage from disc bytes; op 25/11 zero users → tick law synthetic-record proven) (`specs/equipment-effects.md` §11).
and **sleep-on-fists completed** — the `Actor::Damage` limb (`Actor.cpp:4438–4454`): under the **unsigned** `BaseStats[HP] <= (ieDword)damage` guard (negative stun-damage passes — quirk kept), `Modified[IE_MINHITPOINTS 83] <= 0` and `damagetype & DAMAGE_STUNNING` (0x800 — melee header damageType 5 via `convertDamageType`), queue op-39 `State:Helpless` for `2 × roundSec + below1hp × 15` **seconds** (ticks in sim, ×tps) — extending a live record via `HasOpcodeWithParamPair` (MATCH_LIVE_FX: tombstones NOT live, the inverse of poison's `CountEffects`; p1=0 wildcard) — then clamp `damage = HP − 1`, a 1-HP sleeper feeding the round-49 auto-hit limb; `fxSetUnconsciousState` (FXOpcodes.cpp:2203–2243) sets STATE_SLEEP|STATE_HELPLESS under the re-assertion law (BASE only INSTANT_PERMANENT), FX_PERMANENT; EE race/bloodrage/SS_PRONE branches dead on BG2, sleep stance/icon presentation. Disc census zero op-39 users / zero stun headers (blun17 bludgeoning) — synthetic-proven (`specs/stat-mods.md` "Sleep-on-fists"); and **LuckyRoll full completed** —
`Actor::LuckyRoll` (`Actor.cpp:10866–10919`) is now the one dice helper
(`sim/combat.js luckyRoll`), replacing the thieving port's argument-luck
stub (deleted) and combat's raw `roll()` + `max(1,…)` floor: the hit d20
`LuckyRoll(1, ATTACK_ROLL_DICE_SIDES, 0, LR_CRITICAL)` (`:7530`;
`ATTACK_ROLL_DICE_SIDES` = 20 hardcoded with cite — `miscrule.2da` is
disc-absent, `ITEM_CASTERLEVEL` precedent) and both damage rolls
(`:7555`/`:7557`, `LR_DAMAGELUCK`, no opponent); quirks verbatim —
misses/hits counted from the raw pre-luck roll, per-die luck clamp, the
`dice < 1` no-RNG short-circuit (all nine 0d6 drow weapons), and the
**overbearing-luck hack** `:10912–10917` (luck can never fake a nat 20 —
the hit chain tests the returned d20); `IE_DAMAGELUCK` (145) declared and
read (op-only, disc-unseeded → golden tests inert); saving throws stay off
LuckyRoll (`:3238`/`:3288`); deviations PrevStats→Modified read,
`assert(this != opponent)` omitted (`specs/stat-mods.md` "LuckyRoll,
decoded"); and **GetDefense decoded** — the whole `Actor::GetDefense` body
(`Actor.cpp:7219–7300`) now feeds the hit check (`sim/combat.js getDefense`):
invisible **target** gets `defense += 4` (`:7296–7299` — the GemRB quirk that
makes it _easier_ to hit, verbatim); invisible **attacker** with
`wflags & WEAPON_MELEE` and the **unsigned** `getStat(56) >>> 0 > 1` gate
(drained −2 wraps and still passes) strips the victim's Dexterity AC
(`:7282–7294`), stat 56 fed by the new op 263 `fxBackstabModifier`
(`FXOpcodes.cpp:7261–7272`); `isInvisibleTo` = SEEINVISIBLE 81 escape +
STATE_INVISIBLE|STATE_INVIS2 mask (`:11482–11512`); **WEAPON_BYPASS**
(0x10000, ITM RechargeFlags via `Inventory.cpp:1534`) defense =
`acTotal − deflectionBonus` (`:7265–7278`), deflection recorded by the timed
op-0 p2=16 branch under `SetDeflectionBonus(p1 − natural)` replace semantics
(`CombatInfo.cpp:38–44/62–66`); DEX→AC is the `dexmod.2da` row — **present on
the disc** (26×3 R/M/A), boot-loaded as `game.dexMods`
(`ability-bonuses.js dexterityBonus` ≡ `Interface.cpp:3982–3994` incl. the
−9999 sentinel) and folded into the flat AC slot once per
`refreshActorEffects` pass (`refreshDexterityAc`; per-pass reset+refold ≡ the
`Actor.cpp:2806` bucket overwrite) — dex 0 → **+5**, dex 18 → −4, disc-pinned.
Dead limbs documented: weapon-style AC (`:7247–7263`), third/RULES_3ED arms,
PST `pstflags` tail, wisdom-AC twin (`:2803`)
(`specs/stat-mods.md` "GetDefense, decoded"; `defense.test.js` +
`dexmod-real-disc.test.js`).
and **the script engine batch + logging overhaul (round 57)** — actions
`Wait`/`SmallWait` (**int0** durations, `Actions.cpp:1079`; the text-dump
layout `ParseBCS.cpp:241` puts int0 first — our sim had read int1 and two
fixtures were pinned to the wrong slot, both corrected),
`MoveToPoint`/`MoveToPointNoInterrupt` with the **same-cell stop law**
(`Movable::WalkTo` `Movable.cpp:783`, limb `:838–843`: destination in your
own searchmap cell ⇒ `ClearPath(true)` clears path _and_ Destination,
`InMove` stays false, the action releases next tick — without the limb
same-cell `MoveToPoint` livelocks), `Attack` re-eval queue, `Dialogue`/
`StartDialogueNoSet` + banter `beginConversation`, `SetInterrupt` (nonzero
int0 **enables** interrupts, `Actions.cpp:6777`), triggers
`NumTimesTalkedTo`/GT/LT (0x39–0x3b, unsigned int0 compare; the
contact-distance law is `Attack`'s walk-or-swing limb, `Near` unported):
law: `docs/engine/specs/bcs-interpreter.md` §8; and every world-state
mutation in `packages/sim` now logs under the level law in
`packages/sim/src/log.js` (DEBUG routine mutations, COMBAT
hits/damage/death, MESSAGE rare important events, WARNING refusals) with
`dbgEnabled()` gating label-building on hot paths.
Next in this vein: the combat re-census is **complete** — invisible-attacker
DEX-loss and WEAPON_BYPASS landed above, and weapon-style AC and chunky-death
were both **dug dead**: no code ever writes
`IE_PROFICIENCYBASTARDSWORD/…` in BG2 — CREImporter.cpp:619 reads the prof bytes
into the proficiency column, nothing splits weapon styles — and `STATE_EXPLODING`
(0x100) is only declared (`ie_stats.h:95/133`) with zero consumers in the whole
tree, so there is no chunky-death to port.
