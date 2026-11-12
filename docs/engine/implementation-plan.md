# Implementation & testing plan — crucial engine parts first

Companion to (not a copy of) [`_plan_/plan.md`](../../_plan_/plan.md):
that document is the high-level architecture and milestones; this one is
the **execution order driven by the behavior specs in
[`specs/`](./specs/)** — what to build, in what order, what to mock, and
how each step is proven. Every step lands with tests and its own commit.

## 0. Where we are

The [HUD spec](../web/hud-parity.md) traces the pending controls for
clickable pause, Select All, Stop, and selection-aware quick actions to
GemRB. The [verification checklist](specs/mechanics-verification-checklist.md)
covers the remaining engine and HUD audit.

The [BG2 gameplay mechanics reference](mechanics/index.md) maps the current port to the upstream rules in gameplay order. Its [coverage notes](mechanics/coverage.md) record gaps that still affect campaign play.

Round 200 adds right-drag pan, registers NearInfinity/WeiDU references, and adds
format cross-reference parser tests.
[Reference sources](./reference-sources.md).

Round 199 adds target re-evaluation on kill + refreshes the gameplay gap review.
[Gap review](./gameplay-gap-review.md).

Round 198 adds condition cures (sleep/berserk/stun/feeblemind/panic/hold).
[Gap review](./gameplay-gap-review.md).

Round 197 adds two-weapon proficiency (off-hand penalty scales with stars).
[Gap review](./gameplay-gap-review.md).

Round 196 adds spell turning/bounce (op 199 reflects spells at the caster).
[Gap review](./gameplay-gap-review.md).

Round 195 adds spell-level protection (minor globe, op 102 absorbs spells).
[Gap review](./gameplay-gap-review.md).

Round 194 adds random travel encounters (ambush spawn + monster AI).
[Gap review](./gameplay-gap-review.md).

Round 193 adds dual-wield off-hand attacks (left-hand weapon, +8 THAC0 swing).
[Gap review](./gameplay-gap-review.md).

Round 192 adds overland travel-time advancement (clock/day-night progress).
[Gap review](./gameplay-gap-review.md).

Round 191 adds Sanctuary (op 153/160): blocks targeting, breaks on attack.
[Gap review](./gameplay-gap-review.md).

Round 190 aligns HaveSpell with depletion (usable memorized copies).
[Gap review](./gameplay-gap-review.md).

Round 189 adds spell depletion + rest recharge (spellbook spent markers).
[Gap review](./gameplay-gap-review.md).

Round 188 adds ranged ammunition consumption + out-of-ammo melee fallback.
[Gap review](./gameplay-gap-review.md).

Round 187 adds automatic level-up from XP (XPLEVEL-driven, synthetic-proven).
[Gap review](./gameplay-gap-review.md).

Round 186 adds combat miss / critical overhead floats.
[UI overhaul](../web/ui-overhaul.md).

Round 185 adds oriented party formations (wedge spread on walk orders).
[Gap review](./gameplay-gap-review.md).

Round 184 adds invisibility/cure (op 20/47) + fixes effect-queue cleanup
(tombstones no longer re-apply on refresh).
[Gap review](./gameplay-gap-review.md).

Round 183 adds mirror image + stoneskin hit absorption (op 119/159/218).
[Gap review](./gameplay-gap-review.md).

Round 182 adds party AI auto-engage (idle companions join / rally in combat).
[Gap review](./gameplay-gap-review.md).

Round 181 adds screen darkening + brief RGB flash (op 50/51 global tint).
[Gap review](./gameplay-gap-review.md).

Round 180 adds opcode batch A (op 1 APR, op 17 heal/harm, op 193 see-invisible)
and fixes the Haste2 opcode parity bug (317, not 17).
[Gap review](./gameplay-gap-review.md).

Round 177 implements the exact GemRB mouse schema, adds a combat harness
(single/party/spell-mid-fight), and writes the prioritized gameplay-gap review.
[Gap review](./gameplay-gap-review.md).

Round 176 returns the log-level switcher to the dev panel (quiet COMBAT
default) and redesigns the NPC chip minimal/graphical with no duplication.
[UI overhaul](../web/ui-overhaul.md).

Round 175 adds a quest-complete reward cue (floater + log + chime) on quest
solve.
[UI overhaul](../web/ui-overhaul.md).

Round 174 adds an objective banner (active quest) + live onJournal seam.
[UI overhaul](../web/ui-overhaul.md).

Round 173 adds ambient drifting dust motes for atmosphere/depth.
[UI overhaul](../web/ui-overhaul.md).

Round 172 adds an XP-gain floater for visible progression/reward feedback.
[UI overhaul](../web/ui-overhaul.md).

Round 171 adds temple donation (gold -> reputation), completing the temple
service set.
[UI overhaul](../web/ui-overhaul.md).

Round 170 adds live HUD feedback: damage flash + smooth HP transitions on the
player strip.
[UI overhaul](../web/ui-overhaul.md).

Round 169 adds a fallen overlay (Load quick save / Restart) on leader death
for an intuitive loss/restart loop.
[UI overhaul](../web/ui-overhaul.md).

Round 168 adds an atmospheric vignette for spatial depth / focus on the
party.
[UI overhaul](../web/ui-overhaul.md).

Round 167 adds quick-item dock slots (one-click consumables) to the action
dock.
[UI overhaul](../web/ui-overhaul.md).

Round 166 adds quick save/load (F2/F3, slot 1) via the autosave pipeline.
[Savegame spec](./specs/savegame.md).

Round 165 renders the world-map MOS raster under the area nodes (graceful
nodes-only fallback without a WMP/MOS).
[UI overhaul](../web/ui-overhaul.md).

Round 164 blooms the spell's own icon BAM at the cast impact (original art
over the vector ring).
[Rendering order](./specs/rendering-order.md).

Round 163 refines the world overlay: clamped spawn radii (no stray giant
circles) + 0.8-alpha highlights so the BG2 art reads through.
[UI overhaul](../web/ui-overhaul.md).

Round 162 adds a wait +6h control so the day/night cycle is experienceable.
[UI overhaul](../web/ui-overhaul.md).

Round 161 adds an overhead 'casts X' bubble and routes spellbook/targeting/
cure casts through the same onCastSpell seam (burst/audio/overhead).
[UI overhaul](../web/ui-overhaul.md).

Round 160 adds inn rooms (rest for a price), completing all STO service
types in the merchant window.
[UI overhaul](../web/ui-overhaul.md).

Round 159 renders projectiles with their original BAM art (oriented along
travel), vector-bolt fallback.
[Rendering order](./specs/rendering-order.md).

Round 158 ties combat/cast audio cues to the visible damage/heal/cast
events through the master mute/volume bus.
[UI overhaul](../web/ui-overhaul.md).

Round 157 adds trap detection: a find-traps highlight (red/green) + detect
cheat over trapped ARE regions.
[UI overhaul](../web/ui-overhaul.md).

Round 156 adds ranged combat: bows launch a projectile whose impact
delivers the attack roll (melee unchanged).
[Combat spec](./specs/stat-mods.md).

Round 155 refreshes the help overlay to the current control schema + cheats
and makes it available before a game loads.
[UI overhaul](../web/ui-overhaul.md).

Round 154 applies the reputation price modifier (repmodst) to store buy
prices, completing the reputation loop.
[UI overhaul](../web/ui-overhaul.md).

Round 153 adds unit coverage for the gold script actions (Create/Destroy/
GivePartyGold), pinning the signed-compare and own-purse laws.
[BCS spec](./specs/bcs-interpreter.md).

Round 152 adds party reputation (Set/IncReputation actions + Reputation
triggers, clamped ×10 scale).
[BCS spec](./specs/bcs-interpreter.md).

Round 151 adds a follow-party camera toggle (keeps the leader centered).
[UI overhaul](../web/ui-overhaul.md).

Round 150 wires the invisibility filter into See (Detect sees through),
replacing the stub.
[BCS spec](./specs/bcs-interpreter.md).

Round 149 adds area-map click-to-move (map coords → orderWalk).
[UI overhaul](../web/ui-overhaul.md).

Round 148 adds a day/night ambient tint driven by the sim clock (global
night overlay; per-area light tables unported), dev-toggleable.
[Rendering order](./specs/rendering-order.md).

Round 147 binds HasItemEquipped (worn-slot item check).
[BCS spec](./specs/bcs-interpreter.md).

Round 146 adds green healing floaters (+N) alongside red damage numbers.
[UI overhaul](../web/ui-overhaul.md).

Round 145 implements inventory stack merging (AddItem up to ITM maxStack,
overflow to a new stack); store buys pass the cap.
[Inventory spec](./specs/inventory.md).

Round 144 adds damage floaters (rising/fading numbers over the target) via
a world.onDamage seam, as DOM world popups.
[UI overhaul](../web/ui-overhaul.md).

Round 143 binds the OpenState trigger (door/container state checks).
[BCS spec](./specs/bcs-interpreter.md).

Round 142 adds a rest cheat (heal + revive party) for scenario testing.
[UI overhaul](../web/ui-overhaul.md).

Round 141 binds AddXPObject + GiveItemCreate/CreateItem (quest item/XP
grants), sharing the wisdom-bonus/cap XP grant with the party path.
[BCS spec](./specs/bcs-interpreter.md).

Round 140 adds economy cheats (+1000 gold, give potion) to the dev panel for
scenario testing.
[UI overhaul](../web/ui-overhaul.md).

Round 139 renders live sim projectiles on the canvas (oriented bolt + trail)
with a spawn hook; e2e verifies travel + impact drain.
[Rendering order](./specs/rendering-order.md).

Round 138 adds using consumables (potions/scrolls) from the item detail:
ITM usage effects parsed + applied, charge consumed.
[Inventory spec](./specs/inventory.md).

Round 137 binds HaveSpell, the largest unbound BCS condition (audit), with
unit tests; scripted casters now check their spellbook.
[BCS spec](./specs/bcs-interpreter.md).

Round 136 paints canvas cast-burst visuals at spell targets (script +
spellbook + cure casts), host presentation over the sim.
[UI overhaul](../web/ui-overhaul.md).

Round 135 adds item hover tooltips (name/weight/value/description) on
inventory + chest tiles, complementing the right-click detail.
[UI overhaul](../web/ui-overhaul.md).

Round 134 polishes the dev panel (cheats: teleport/god/heal/unlock; removed
useless notes + Logging block), persists dev settings, aligns the default
layout, and adds spell targeting.
[UI overhaul](../web/ui-overhaul.md).

Round 133 adds the overland world-map window (nodes/links, select, travel)
on the WMP codec.
[UI overhaul](../web/ui-overhaul.md).

Round 132 ports the WMP world-map codec (maps/area entries/links) with
fixture tests — groundwork for the overland map UI.
[Savegame/store audit](./specs/feature-audit.md).

Round 131 ports the StartStore script action so NPC scripts open the
merchant UI, closing the store loop.
[UI overhaul](../web/ui-overhaul.md).

Round 130 completes the store services with temple cures (buyCure +
merchant cures list), covering all STO service types.
[UI overhaul](../web/ui-overhaul.md).

Round 129 enables spellbook casting (castSpellNow instant payload via the
world spellLoader), with cast-at-hover / cast-on-self buttons.
[UI overhaul](../web/ui-overhaul.md).

Round 128 reworks the mouse schema (drag=pan, left-click=select/inspect,
right-click=move/menu), adds GemRB-law hover cursors + travel targets, and a
subtle borderless footer hint.
[UI overhaul](../web/ui-overhaul.md).

Round 127 adds store services (tavern drinks, identify) to the merchant
window and store economy, gated by STO flags.
[UI overhaul](../web/ui-overhaul.md).

Round 126 adds the merchant window + store economy (buy/sell/identify
prices per GUISTORE.py) on the STO codec, opened vs the demo ribald3.sto.
[UI overhaul](../web/ui-overhaul.md).

Round 125 ports the STO store codec (header/sale/drinks/cures/purchased)
with fixture tests — groundwork for the merchant UI.
[Savegame/store audit](./specs/feature-audit.md).

Round 124 renders GemRB terrain fog (unexplored opaque / shrouded /
clear) on the world canvas and area map from a throttled party-LOS
exploration, completing the opt-in fog-of-war feature.
[UI overhaul](../web/ui-overhaul.md).

Round 123: visible-NPC speech reaches the Game Log (GemRB subtitles law),
wider arrival zoom, fog-of-war dev toggle (party LOS culling), and a
GemRB-like left-click select / double-click-center mouse schema.
[UI overhaul](../web/ui-overhaul.md).

Round 122 hides game panels until an area is ready. Plain left-click
moves, and the right-button menu handles world actions. The Game Log
keeps the original icons' shading in a warm palette.
[Mouse controls](./specs/interaction.md#4-browser-mouse-controls) ·
[Game Log](../web/ui-overhaul.md#10-game-log--preview--full-window).

Round 121 runs the Jail Portal's keyed travel script from AR0602
to AR0603 and keeps the party members' authored landing points.
[Scripted area transfer](./specs/area-placement.md#live-area-transfer-and-return-trips).

Round 120 makes left-click the primary world action, binds original
switch scripts, and rebuilds the conversation panel around the current
line and replies. The compact Game Log uses tinted original BAM art
and keeps the full conversation. The generated player uses BG2's
default portrait. [Input](./specs/interaction.md#4-browser-mouse-controls) ·
[Web UI](../web/ui-overhaul.md).

Round 119 verifies the updated web shell on the demo and fixes item
inspection and keyboard window controls. Right-click or Shift+F10 opens
item details while left-click continues to equip or transfer.
[Inventory and trade](../web/ui-overhaul.md#12-inventory-equipment-containers-trade).

Round 118 lands UI overhaul P7+P8: spellbook/map/two-pane journal, UI
settings, help overlay, auto-pause, density, reduced-motion and responsive
reflows — completing the P0–P9 web UI overhaul.
[UI overhaul](../web/ui-overhaul.md).

Round 117 lands UI overhaul P6+P9: item detail + drag/drop, GemRB-parity
Game Log (all replicas/casts/combat/world), two-sided dialog transcript, and
redesigned record / backpack / party strip.
[UI overhaul](../web/ui-overhaul.md).

Round 116 lands UI overhaul P5: dialogue speaker portrait, conversation
history, and the duplicate-submit guard.
[UI overhaul](../web/ui-overhaul.md).

Round 115 lands UI overhaul P4: log preview, presets, search, grouping,
clear/copy/export, and the pin-off smart-scroll law.
[UI overhaul](../web/ui-overhaul.md).

Round 114 lands UI overhaul P3: party dock with real CRE portraits and
selection sync, action dock with sim-law verbs and quick slots.
[UI overhaul](../web/ui-overhaul.md).

Round 113 lands UI overhaul P2: window manager v2 — minimize-to-shelf,
maximize/restore, touch header drag, keyboard geometry, schema-v2 layout
persistence. [UI overhaul](../web/ui-overhaul.md).

Round 112 lands UI overhaul P0+P1: SCSS token extraction with the shared
esbuild/sass build, the retired top row (status chip, permanent Open-game
folder, Session popover, nav rail) and the movable rectangular Debug Panel
(dev-open), plus 50% default master volume with a visible mute control.
[UI overhaul](../web/ui-overhaul.md).

Round 111 lands the web UI overhaul spec (v2): frosted-glass Preact
overlay, rectangular movable debug panel (open by default in dev/debug
builds), permanent "Open game folder" session action, phased P0–P8 under
the rule-6 DOM contract; the game canvas is untouched this pass.
[UI overhaul](../web/ui-overhaul.md).

Round 110 ports the Radiant Mephit's two-second casting pause.
Movement and script evaluation resume after the effect expires.
[Casting pause](./specs/effects.md#radiant-mephit-casting-pause).

Round 109 applies and saves the Waste Golem's party XP reward.
`DialogInterrupt` controls CRE greeting audio and subtitles.
[Waste Golem passage](./specs/bcs-interpreter.md#20-the-waste-golem-passage-in-ar0602).

Round 108 decodes the original BG2 WAVC/ACM sound data and plays
script and spell cues through Web Audio. The demo's Dimension Door
and Disintegrate clips match GemRB's PCM output.
[Spell audio](./specs/effects.md#dimension-door-visuals-and-playsound).

Round 107 restores CRE script names for the opening's actor overrides,
preserves Malaaq's transfer to AR0601, and repairs the demo skeleton's
missing loot row. Dimension Door plays its spell-hit animation. The
sound opcode dispatches its cue, with WAVC decoding pending.
[Opening script actions](./specs/bcs-interpreter.md) · [Effects](./specs/effects.md).

Round 106 captures and restores the BG2 campaign through native
GAM/SAV. The opening creates a browser autosave after Imoen joins.
Resume loads that slot. Export and Import transfer the live campaign
in a ZIP keyed to the original game installation.
[Savegame flow](./specs/savegame.md).

Round 105 adds the classic BG2 GAM envelope reader and writer and the
ARE writer's embedded CREs. The real-data test boots an AR0602 record
from SAV and verifies changed HP, talk count, door state and area
variables. Live campaign capture and browser save/load are pending.
[Savegame flow](./specs/savegame.md).

Round 104 binds BG2's `SaveGame` action and verifies that AR0602 requests
slot 0 after Imoen joins. The native SAV codec indexes and round-trips
compressed entries. The live GAM and ARE export, save iterator and
campaign reload still need implementation. Party AI now reads the
control flags at `0x60` and starts off on the demo.
[Savegame flow](./specs/savegame.md).

Round 103 fixes the opening's `Rielevdeadtrigger` and `Shelf1`
lookups. The original import action can place items into Shelf 1.
Dimension Door moves Irenicus to his scripted point and Disintegrate
kills the shadow thief. [Opening effects](./specs/effects.md#opening-effects-on-the-bg2-demo-disc).

Round 102 restores the original Party AI switch and reads its startup
state from `BALDUR.GAM`. Disabling it keeps companion override scripts
and manual orders active. The opening's `M05PCSPY` bird now resolves
the original `ABIRG1` body and directional flight cycles.
[Party AI](./specs/interaction.md#4-browser-mouse-controls) ·
[Avatar animation](./specs/avatar-animation.md).

Round 101 restores first-match response order and `Continue` across
ordinary BCS blocks and slots. The Waste Golem accepts the activation
stone from Rielev's table and runs its original patrol to unlock the
passage toward the dungeon exit key. The real-data test walks from the
starting cell to the exit region and checks all 24 patrol phases.
The browser Attack command now stays active across combat rounds.
[Waste Golem passage](./specs/bcs-interpreter.md#20-the-waste-golem-passage-in-ar0602).

Round 100 completes Imoen's authored rescue replies through `JoinParty`
and routes the first reply's journal removal. Both dungeon travel regions
now gather the party and carry the same actor instances across areas.
The headless test walks from the cell through Door14 and reaches
Ilyich's hostile reply. The browser test walks both actors out of
the cell, then stages the exit approach to exercise gathering and a
return led by Imoen.
[Recruitment](./specs/bcs-interpreter.md#recruitment-after-the-rescue)
and [area transfer](./specs/area-placement.md#live-area-transfer-and-return-trips).

Round 89 fixes speech bubble placement and its double fade, replaces
the NPC debug rings with perspective ground circles keyed to live
allegiance, and keeps raw engine messages in the browser console by
default. [Rendering and speech](./specs/rendering-order.md#overhead-speech)
and [recruitment law](./specs/bcs-interpreter.md#recruitment-after-the-rescue).
Round 90 makes the Game Log's bottom anchor explicit past the 120-entry
scrollback cap (tail-keyed effect, e2e flood pin) — see
[decisions](./decisions.md#2026-11-10--round-90-game-log-anchor-past-the-scrollback-cap).
Round 91 fixes the area-extension `.PRO` size law (audit P12): the block is
readable through 0x24B and the canonical record is 0x300 bytes, so all 94
flagged demo projectiles now decode. [Projectile layout](./specs/projectiles.md#3-pro-v10-binary-layout).
Round 92 closes audit P09: player equipment and NPC boot now share the
`weaponInfoFromHeader` projection (range, rechargeFlags and alt-dice no
longer dropped), and `equippedMainHand` reads the melee-effect band before
AUTOEQUIP's row, so a worn shield cannot mask the swing.
[decisions](./decisions.md#2026-11-10--round-92-one-weapon-projection-band-aware-main-hand-audit-p09).
Round 93 closes audit P08: `See`/`Detect` end with `CanSee`'s
`Map::IsVisibleLOS` ray for actor senders (SIDEWALL and opaque doors
block), while non-actor senders keep BG2's range-only pass
(`GSUtils.cpp:581–595`).
[decisions](./decisions.md#2026-11-10--round-93-seedetect-line-of-sight-audit-p08).
Round 94 closes audit P10: the web area picker advertises byte-resolvable
floors, not KEY membership — core `loadableAreas` probes each KEY-named ARE
through `composeAreaView`'s exact resource chain (ARE → `wedResRef||name`
WED → overlay-0 tileset TIS), classifies misses as missing archive vs
runtime gap, and logs the census every boot. The demo census: 358 declared,
8 loadable (AR0601–AR0607 + cave AR0714).
[decisions](./decisions.md#2026-11-10--round-94-the-area-picker-advertises-only-byte-resolvable-floors-audit-p10).
Round 95 closes audit P11: the ability table loaders are awaitable —
`ensureStrMods`/`ensureDexMods` return the in-flight load promise (deduped
via the stored `_…Loading` handle), `bootArea` awaits both so the first
combat tick cannot read a missing ability row, the disc tests await instead
of sleeping 50 ms, and a synthetic **delayed-load** test pins the whole
readiness contract (unset until await, load once, injected tables win).
[decisions](./decisions.md#2026-11-10--round-95-the-ability-table-loaders-are-awaitable-audit-p11).
Round 96 closes the last open item of the UI-panel batch: the stats
windows (directive "big stats/equipment window behind a hotkey") got
their browser pin — `c` toggles the vitals sheet `#char` (live HP/AC/
THAC0/Gold cells + ability scores projected from engine state), `e` the
equipment paperdoll `#equip`, `Escape` closes the topmost — e2e
`viewer.spec.js` "c toggles the vitals sheet and e the equipment
paperdoll". The plan's stale "toggled together by c" line was corrected
to the independent `c`/`e` law (2026-11-09 user request).
[decisions](./decisions.md#2026-11-10--round-96-browser-pin-for-the-stats-windows-directive-7-closed).
Round 97 lands the Take* family on the shared primitive: `MoveItemCore`
(`GSUtils.cpp:646–730`) ports as `sim/inventory.js` `moveItemCore` +
`removeItemByResref` (`MIC` enum, reverse scan, STACKED split,
`setflag`, the lost-not-gained quirk verbatim, `MIC::Full` unreachable
without slot capacity), then `TakePartyGold` (demo opcode 117 —
unsigned clamp, `AddGold` silent-zero, the `DisplayFormatValue`
`"text: value"` join riding the `onDisplayString` `param` payload, the
non-party sender credit) and `TakeItemListPartyNum` (226 — signed count,
`j++` same-member re-consult, the `count == 1` default grant quirk).
Correction: the earlier 277/278 opcode belief was wrong; chitin
`ACTION.ids` binds 117/226 and the disc test proves it. Round 98 added the
remaining siblings: `TakeItemList` (4792–4806 — actor-operand gate before the
table load, per-row drain of one named victim, no count/no default grant, no
chitin row at all → synthetic binding id) and `TakeItemListParty` (demo 220 —
no `j++` re-consult: one call per member per row, so the second separate stack
of the same resref survives; disc block binds 117/220/226). Round 99 ported
the give/destroy side of the gold plumbing on one shared `addGold` funnel
(`Game::AddGold` — silent zero, clamp ≥ 0, post-clamp delta announcement with
the empty-pool `lost 0` quirk): `GivePartyGold` (118 — unsigned cast, no
InParty gate, sender pays their own purse, party[0] self-transfer nets zero),
`GivePartyGoldGlobal` (141 — same body, `CheckVariable`-fed amount),
`GiveGoldForce` (171 ≡ `CreatePartyGold` — raw signed pool delta, one handler
two names) and `DestroyGold` (260 — signed `int0` compare, so `-1` mints a
coin; disc block binds 117/118/141/171/220/226/260).
Law: [bcs spec §19](./specs/bcs-interpreter.md#19-the-takegive-family-and-the-shared-moveitemcore-rounds-97-99-landed),
[decisions](./decisions.md#2026-11-10--round-99-the-givedestroy-side-of-the-gold-plumbing-actions2864-2906).

M0 (resource pipeline) is done and green: KEY/BIF/TLK/BAM/MOS/TIS/PAL/IDS/
2DA/WED/BMP/PNG/RLE decode in `packages/core`, Canvas2D area viewer in
`apps/web`, `node --test` fixtures + real-disc checks. In `packages/sim`,
phases 1–4 are done: ARE entity decode, CRE V1.0 codec, the tick loop, and
Searchmap + A* + `Movable::DoStep` with GemRB-master pacing (StepTime 566,
speed = 1500/movementRate, golden walk traces). The viewer runs the sim
end-to-end: a "walk sim" toggle boots a headless `@grb/sim` world at the
10 Hz cadence behind the Canvas2D area, the ARE actor slot spawns the PC,
clicking the floor issues `WalkTo`, and ARE/CRE actors run their real
compiled `.bcs` scripts through the runner (triggers, `Wait`/`MoveToObject`/
`DisplayString`/`SetGlobal`/… actions). Phase 5 landed on top: the DLG parser,
the dialog script-text compiler, `DialogSession` (hover-to-talk with
transition validation, continue/end auto-option, journal + party lines,
LeftDialog/LastTalkedToBy handoff), the quest journal
(`Game.addJournalEntry`, `GAMJournalEntry` layout), spell casting
(`ForceSpell`/`ReallyForceSpell` + SPL parse) and the attack pass. DOM
overlays exist for dialog + journal.

Landed (round 14): the display subsystem — `DS_*` flag model
(`GameScript.h:30–43`), `displayStringCore`, `DisplayString{,Head,NoName,
Wait}` actions, overhead speech bubbles as engine state
(`Scriptable.overHead`) — plus the Preact overlay layer: reusable mouse-
draggable + mouse-resizable window chrome with persisted geometry
(`apps/web/ui/windows.jsx`), the message/log window, the journal migrated
onto the window layer, and world-space text popups projected through the
camera. `#status` is gone entirely (round 84): its content is Game Log
categories now, so every window on screen is Preact. See
[`decisions.md`](./decisions.md) for the layering law (pixels vs DOM) and
the Preact/window decisions. Everything below builds on it.

Landed (round 15): actor sprite rendering + the draw-order law. ARE/CRE
actors draw their actual body BAMs animated on GemRB's literal
`Animation::NextFrame` 15 fps clock (`Animation.cpp:71–121`, pinned by
`apps/web/sprites.test.js`); stance→cycle selection uses a documented
demo-data heuristic (avatars.2da is absent — see decisions.md). TLK names
float above sprites from a host-side cache (`__grbView.actorName`). The
canvas now layers strictly art → grid dots → sprites (painter-sorted by
feet-row `Pos.y`, matching `Map.cpp:88–92`) → markers → system text, each
stage error-isolated; new view toggles `#follow #grid #hl-*` are API (rule
6); default boot area is AR0602. The full upstream pipeline — `Map::DrawMap`
stack, the interleaved entity sort, `Actor::Draw` internal order, stance/
animation selection — is mined once and documented in
[`specs/rendering-order.md`](./specs/rendering-order.md) under new AGENTS
rule 10 ("dig once").

Landed (round 16): flight-recorder logging. Every world-state-affecting
event — `Vars` writes, area switch/boot, dialog open/close, walk/attack
orders, combat, world ticks, resource hits/misses/recovered breakage — is
logged synchronously through `mainLogger` with GemRB's severity scale and
threshold (`Logger.h:33–38`, `Logging.cpp:40`) and an owner taxonomy
(`[Scheduler KEY Sources ARE Sprite UI Engine Scripting Script Action Vars
Dialog Area Logger Movement]`): MESSAGE = world-visible events, DEBUG = the
60 Hz chatter (ticks, cache hits, exec'd actions, fired rules), WARNING =
recovered breakage, ERROR = broken data. Repeated per-resource misses dedupe
via `logger.once()`. The web host gained the `#loglevel` runtime filter (a
projection of the logger; also `?grbLog=` and the `grbLogger` handle), pinned
by a new Playwright spec; level policies per subsystem live in
[`decisions.md`](./decisions.md).

Landed (round 17): AR0602 monster bodies. `resolveActorBody` now walks a
three-step ladder — avatars.2da floor lookup (cached per scheduler, the real
GemRB table path, `CharAnimations.cpp:616–637`), the probed demo body map
(djinni/otyugh/golems/earth elemental/mephits), and an `AM`+4-hex-animID
actor-anim fallback (dryads, howler) — resolving 15/22 AR0602 actors to real
sprites; the rest are humanoids whose art the demo bundle does not ship
(flight recorder names them). Verified by unit tests and a new Playwright
spec. See [`decisions.md`](./decisions.md).

Landed (round 18): creature-animation correctness. BAM V1 cycles resolve
through the FLT (`BAMImporter.cpp:233`, `AnimationFactory.cpp:36`) in core —
the wrong-actor-art bug source; the stance→block law got its probed layout
families (16/9/8-orientation + single-loop; avatars.2da absent in the demo —
deviation), `ReduceToHalf` facing folding, and the art fallback for
placeholder-only stance blocks. New background-free harness
`apps/web/anim-harness.html` (+ `e2e/anim-harness.spec.js`, `?creatures=ALL`
sweep). Law + cites: [`specs/actor-animations.md`](./specs/actor-animations.md).

Landed (round 19): effect-queue foundation — `packages/sim/src/effects.js`:
GemRB's five static timing tables (fx_relative/fx_prepared/fx_triggered/
fx_removable/fx_live, `EffectQueue.cpp:259–306`), `PrepareDuration`
(`Effect.cpp:181`), the `ApplyEffect` state machine (first-apply duration
prep :1168–1194, delayed onset → triggered mode, expiry → JUST_EXPIRED,
result bookkeeping :1240–1283), `Cleanup` (:446) and the per-tick re-apply
pass. `spells.js` no longer drops delayed/persistent effects; damage now
follows the `FX_NOT_APPLIED` "doesn't stick" law (FXOpcodes.cpp:1412). Law
rewritten in [`specs/effects.md`](./specs/effects.md) §2 (the old pseudo-code
was wrong: Cleanup is tombstone-only, transitions are 3→0/4→1/5→8). Opcodes
remain ~1 (damage) + STATE/HASTE/stat-mod handlers pending the stat system.

Landed (round 20): projectiles — `packages/core/src/formats/pro.js` decodes
`.PRO V1.0` records (PROImporter.cpp), extension block and all, with GemRB's
fixups (ExplProjIdx −−, ConeWidth clamp, tileCoord 0→64/64);
`packages/sim/src/projectiles.js` ports ProjectileServer (`projectl.ids` +
`gemprjtl` lazy `.pro` cache, out-of-range → default, Speed 20 default) and
the extensionless flight (`DoStep` half-speed travel — 10 px/tick at tps 15
for Speed 20 — per-tick target re-plan, target vanished → EXPIRED without
payload, payload once at impact) behind `Map::AddProjectile`/
`Map::UpdateProjectiles`. `spells.js` now casts through the real projectile:
the effect block lands at impact, FX_TARGET_SELF effects are applied at cast
end (Spell.cpp:271–277). Area-extension spells (fireball-style explosions)
still take the direct-apply path; child spawning is deferred. Law in
[`specs/projectiles.md`](./specs/projectiles.md).

Landed (round 21): stat mods — `packages/sim/src/stats.js` `StatTable` ports
the reset-and-reapply law (`ResetStats` `Actor.cpp:2669–2699`, `NewStat`
`:3404–3457`, `NewBase` `:3459–3512`, `MOD_*` formulas with DIVISIVE/MODULUS
zero-guards). Law in [`specs/stat-mods.md`](./specs/stat-mods.md). Wiring —
the per-tick reset pass in `map.updateEffects`, haste/slow (16/40) spell
factories, `Movable.speed()` consuming MOVEMENTRATE (251), ability-score
seeding — lands next round.

Landed (round 22): the **avatars law**. GemRB's own `unhardcoded/` engine
tables (BG2EE + shared, via `scripts/vendor-unhardcoded.mjs`) are vendored
under `packages/core/src/data/unhardcoded/` and mounted as the last,
lowest-precedence sources of the scheduler (`StaticSource`, mirroring
`Interface.cpp:393–401`); `packages/core/src/avatars.js` ports the
`AvatarTableLoader` (column layout, bloodclr range merge, stances.2da
override), the floor row lookup (`:615–641`, PST `ONE_BYTE_ANIMID` gated
off) and the VHR2/LR/LR3/TWENTYTWO stance→suffix laws. The viewer now
resolves every body animation through the table (`resolveActorBody` +
per-stance BAM slots in `main.js`), which fixes the rainbow golems/mephits
(wrong family had corrupt embedded palettes) and the dot creatures (Cambion,
Shadow Thieves, Ulvaryl — their animIDs were never in the old hand-written
demo map, which is deleted). The CODE_MIRROR (type 0) `AddVHRSuffix` law
landed too — duergars/shadow thieves/dryad mages that only existed as dots
now draw — and `loadStanceBam` shares in-flight loads with the initial-load
retry so orient > 9 actors (READY in the `E` half-circle files, e.g. Rielev
→ `MDGU1G1E`) render on the first frame. AR0602's full 28-actor census
resolves through the law; the e2e asserts it. Law + probes in
[`specs/avatar-animation.md`](./specs/avatar-animation.md).

Landed (round 23): the **paperdoll palette** law. `USE_PALETTE = "0"` bodies
(Shadow Thieves `CHMB1`, duergars `CDMB1`/`CDMW1`, mages `MDGU1` — the second
family of "rainbow" reports) never use their embedded palette: `SetupColors`
(`CharAnimations.cpp:496–553`) replaces it with `SetupPaperdollColours`
(`:2930–2986`) rebuilt from the CRE's seven body color indices. Core port:
`packages/core/src/formats/paperdoll.js` (`palettesFromImageRows` =
`LoadPalette`-style row-per-gradient from `mpalette.bmp`, `Interface.h:643–
662`; `setupPaperdollPalette` = the 256-entry rebuild incl. the fixed patch
blocks and the `0xa8` gap). Host glue `palettes16()`/`bodyPaletteFor()` in
`apps/web/sprites.js` hands the result to `Bam.decodeFrame` as a palette
override (also used by `anim-harness.js`); `actor.colors` (7 bytes at CRE
`0x2C8`, `CREImporter.cpp:849–858`) is seeded in `area-boot.js`. Deviations:
the `{Base4}_{pal2}` special-palette branch unported (demo census uses only
0/1), `MaybeUpdateMainPalette` reseed and `randcolr.2da` `SetupColor`
skipped, missing `mpalette.bmp` → embedded palette kept. Law, BMP row-order
finding and census in [`specs/avatar-animation.md`](./specs/avatar-animation.md);
golden-buffer tests in `packages/core/test/paperdoll.test.js`.

Landed (round 25): the **creature inspector** — `i` on hover, shift-click and
right-click open a `#inspect` window dumping every parsed-CRE + live-sim
field per creature (HP, THAC0/AC/APR, saves, IDS-resolved class/race/sex,
levels, XP, body palette indices, animation id, inventory with equipped
marker, scripts, FX queue, action queue, pos). Sim side: `actor.cre` now
carries the whole parsed CRE as a diagnostic projection (deviation: GemRB
decomposes the CRE in `CREImporter::ReadV1Header` and does not keep it).
Host side: `apps/web/creature-info.js` (`creatureSnapshot`, `loadIdsTables`
via scheduler, `aprDisplay` = the `×2, fold 11` law of
`CREImporter.cpp:1303–1305` + `N/2` display), `inspect` store +
`InspectWindow` (Preact window layer), 500 ms live re-push while open
(DOM never owns state, law 5). Right-click no longer orders walk/attack —
pointerup orders only `e.button === 0` (deviation: GemRB run-toggle not
ported). Unit (`apps/web/creature-info.test.js`) + e2e (hover→`i`→rows,
live pos update via engine nudge, Esc/right-click/shift-click) cover the
get→parse→store→show→update chain. See [`decisions.md`](./decisions.md).

Landed (round 26): the **script harness** — `apps/web/scripts-harness.html`
(header **scripts…** button): per-area decoder of every compiled BCS the area
references (area script, ARE actor overrides, all five CRE script slots),
rendering each response block's IF/THEN with trigger/action ids resolved
through `TRIGGER.ids`/`ACTION.ids` (rawId first — the ids tables bake the
`0x4000` condition flag into values; see [`decisions.md`](./decisions.md)),
unknown ids highlighted and tallied with occurrence counts. First measured
scripting coverage: AR0601 = 7 scripts, 23 blocks, 55/55 triggers + 52/52
actions resolved. e2e: `e2e/scripts-harness.spec.js`.

Landed (round 27): the **dialog harness** — `apps/web/dlg-harness.html`
(header **dialogs…** button): per-area list of every DLG referenced by ARE
actor dialog slots (plus `?dlg=`/free-text load of any resref), rendering
states with raw script triggers, NPC lines through `dialog.tlk`, transitions
with `IE_DLG_TR_*` flag decode, and cross-dialog/state targets. Demo dialogue
census (only 4 areas reference actor dialogs): AR0700→HAQUATG, AR1201→HGFLEE,
AR2201→UDDROW01, AR2401→UDELF01..03. e2e: `e2e/dlg-harness.spec.js`.

Landed (round 28): the **GemRB unit-test oracle**. Vendored GemRB's own
C++ unit-test fixtures (`tests/resources/{2DA,IDS}Importer`) and ported every
`EXPECT_EQ` of `Test_2DAImporter.cpp`/`Test_IDSImporter.cpp` into
`packages/core/test/gemrb-oracle-{2da,ids}.test.js` (each runs plain +
encrypted, like upstream's parameterization). Forced three parity fixes:
transparent XOR decryption at the scheduler byte boundary
(`formats/encr.js`, `DataStream.cpp:11,19–39` + IESDP encryption.txt), IDS
first-wins resolution (`IDSImporter.cpp:36–52`; census: 11 demo `.ids`
symbols resolved wrong before), and the 2DA `"*"` → default rule
(`2DAImporter.cpp:110–112`). GemRB-shaped numeric accessors added to
`Table2da`/`IdsTable` so upstream expectations map 1:1.

Landed (round 29): the **stat-mods wiring** (specs/stat-mods.md). The effect
queue now actually moves stats: `map.js updateEffects` runs the
ResetStats→refresh→endPass bracket every tick (Map.cpp:1602–1609), CRE base
abilities + `MOVEMENTRATE=9` seed `StatTable` at boot (area-boot.js),
`Movable.speed()` consumes the MOVEMENTRATE _stat_, and `spells.js`
`OPCODE_HANDLERS` grew Haste/Slow (16/17/40 — opcode-based mutual removal,
the two-pass Slow-cancels-Haste cancellation) plus the six main-ability
*Modifier opcodes. NOT_APPLIED/ABORT now only tombstone INSTANT_PERMANENT
effects (repeating modes stay queued — what makes the Slow/Haste cancellation
work); the damage law is preserved. `packages/sim/test/stat-mods.test.js`
(12 tests) locks the recompute-law idempotency, clamp/underflow law and SetBase
bonus carry.

Landed (round 30): the **interaction round** — ground containers + click law + context menu.
ARE CONTAINER blocks mount onto the map as `GroundContainer` (`sim/containers.js`; picking =
`TileMap.cpp:175–197`, flags `Container.h:19–24`), their ITEM slices and random-treasure
resrefs resolve at mount (`sim/random-treasure.js` = `ReadItem`/`ResolveRandomItem`,
`Interface.cpp:3158–3407` — WeightOdds, gold→`MISC07`, `*` stacks, `no_drop`); ITM `groundIcon`
offset fixed (`0x44`, was misread and shifted `abilitiesOffset`). `sim/interaction.js` encodes
the GemRB click law (`GameControl.cpp:1435–1462/2282–2294/2313`, steal boundary
`Actions.cpp:4692`) as data: `hoverTarget`, `availableActions` (menu content — right-click
float menu, PST precedent), `defaultActionFor` (never attacks — deviation) and the documented
`INTERACT_RANGE_PX` walk-then-act gate (GemRB has none, `GSUtils.cpp:1512–1560`). Viewer:
left click walks/talks/opens, right click opens the menu (`#ctx-menu`), arrival hook executes
pending actions; dialog text fix (`g.tlk` was never assigned); disc census proved AR0602 has
zero journal-flagged transitions (journal correctly empty — spec [`specs/interaction.md`](./specs/interaction.md)).
Specs: [`specs/containers.md`](./specs/containers.md), [`specs/interaction.md`](./specs/interaction.md).

Landed (round 31): the **placement + diagnostics round** (user bug reports). `sim/entrance.js` ports
`Map::MoveToNewArea` (`Map.cpp:258–338`): named entrance → pos+face ±32 px compass offset (`:323–326`),
ERROR fall-through to ADIRF edges (`Map.h:105–109`), WARNING+far corner on nothing (upstream crashes);
host dropdown/first load deviates to `ADIRF.CENTER` (no WMP travel yet) — this replaced the invented
random `spawnPixel` that put the PC "in the middle" (spec [`specs/area-placement.md`](./specs/area-placement.md)).
Resolver-failure logs now carry who/where (`@AREA pos(x,y)`, animId, creResRef) and dedupe per actor
instance, not per resref (`Scriptable.areaId` → `describeActor`; per-area once-keys for action/opcode
warnings). Census proved the AR0603/05/04 placeholder discs are a demo **data gap** — `data/CREAnim.bif`
absent from the ISO (0 entries) — not a suffix bug; full `GetAnimResRef` type table + animID-floor law
recorded in [`specs/avatar-animation.md`](./specs/avatar-animation.md). Thieving laws dug and documented
(`specs/thieving.md`); implementation next. Tests: `packages/sim/test/entrance.test.js`.

Landed (round 32): the **thieving port**. `sim/thieving.js` implements the full law set (spec
[`specs/thieving.md`](./specs/thieving.md)): `triggerTrap`/`detectTrap`/`tryDisarm`/`tryPickLock`/
`tryBashLock`/`tryUnlockKey`/`openContainer`/`pickpocket` + `luckyRoll`/`readAbilityTable`/
`strengthBonus`/`xpBonus`/`shareXp` + `deriveSlotLayout`/`equippedSlots`/`findStealableItem`, with
STRMOD/STRMODEX/XPBONUS/STRINGS/SLOTTYPE loaded once per area boot in the host. Key verified facts:
disarm-fail springs the trap (`Highlightable.cpp:318`), BG2 keys never consumed and never clear
`CONT_LOCKED` (`:81–110`, `Container.cpp:168–172`), BG2 pickpocket fail = `AttackedBy` no trigger
(`Actions.cpp:4730`), and the **gold quirk**: the gold branch re-runs after a successful item steal
(`ret` stays `NoItem`, `:4752`), so a goldless victim always yields `PickpocketNone` + early return.
`FeedbackLevel` mirrored on `Game` (engine default 0, `Interface.h:697`) with the documented host
deviation raising it to `FT_ACTIONS|FT_MISC`; SLOTTYPE **EFFECT is column 4** (real-disc test caught
the round-31 note); synthetic PC gets explicit `thieving` stats and `interaction.js` gating now reads
the seam. Tests: `packages/sim/test/thieving.test.js` + `thieving-real-disc.test.js` (demo disc).

Landed (round 33): the **inventory & trade round** (spec
[`specs/inventory.md`](./specs/inventory.md)). `sim/inventory.js` is the stack
model (`makeStack`, `addItem` = bare `push_back` — `Inventory.cpp:130–135`,
count in `usages[0]`, `takeFromContainer`/`putIntoContainer` whole-entry
moves, gold pool); `itm.js` V1 header corrected against `ITMImporter.cpp:130–178`
(**`inventoryIcon` at `0x3a`**, weight `0x4c`, price `0x34`), and the icon
pipeline `apps/web/icons.js` needs **no palette file** — BG2 icons are BAM V1
with the 256×4 palette embedded, so `decodeFrame(0)` is what GemRB draws (the
disc ships zero `.pal` files). Host: `g` toggles the paperdoll window (`i` is
the inspector), opening a container opens the chest window, tile clicks call
exactly one `inventory.js` function then re-push snapshots into the `trade`
store. All dialogs/controls/journals/logs restyled as semi-transparent glass
(`--glass*` tokens + `backdrop-filter`) — CSS presentation only, canvas and
fixed DOM ids untouched. Tests: `itm.test.js` + `itm-real-disc.test.js` +
`inventory.test.js` + an e2e that force-unlocks an AR0601 chest, opens it
through the right-click menu, transfers stacks both ways with PNG `<img>`
icons, and closes with Escape.

Landed (round 34): the **default PC + equipment + game-log round** (user
requests). `sim/chargen.js` `makeDefaultPC({rng})` seeds a pseudo-random
thief PC from the sim RNG (3d6 lines, dex+1, `hpMax = 1d6`, 20+1d30 gold,
SW1H01/LEAT01/AMUL01/POTN54×2/MISC01×3, palette+animId for the `CHMB1G1`
`0x6100` body) — a web-host convenience standing in for the chargen UI
(deviation, decisions.md). `sim/equip.js` ports the equipment law:
`buildSlotMatrix` from the **vendored `unhardcoded/bg2/itemtype.2da`**
(mounted as a third static source, `Interface.cpp:328–401`) × disc
`SLOTTYPE.2DA` masks/flags (`Interface.cpp:2676–2790`), `canEquipType` =
`slotmatrix[itemType] & slottype` (`:2972`), `equipEntry`/`unequipSlot`/
`autoEquip` verbs; the host equips via click and `c` opens the character
sheet with the worn-slot grid. Combat emits model facts through the new
`game.onCombatEvent` seam (same pattern as `onDisplayString`); the host
narrates hits/misses/kills into the log. The message window became the
**game log**: world-event categories (⚔💬🧰✨🗨🌍) with timestamps, colors,
filter chips — engine errors never enter it (debug console only). Window
placement law: every window clamps into the live viewport (drag, persist,
re-clamp on resize); the dialog anchors beside the speaker (name/race/type
from IDS via `creatureIdentity`) and stays click-through (documented
deviation from GemRB's GUIWindow swallow); the chest opens at the click
with the pair centerable ("⌖ center pair") and sides tagged You/Container.
Also host-side: 1 HP/30-tick regen + revive after `IF_REALLYDIED`
(deviation — no rest screen in the viewer). Tests: `chargen.test.js`,
`equip.test.js`, `equip-real-disc.test.js` + e2e updates (chargen HP/gold,
dialog auto-bar filter).

Landed (round 35): the **equipment stat bonuses round**. `core/formats/effect.js`
holds the one decoder for the 48-byte classic effect record (EFFImporter.cpp:82–100)
shared by SPL and ITM; `itm.js` parses the ITM equipping feature block
(offsets `0x6a/0x6e/0x70`, V2 records throw `UnsupportedFormatError` — none
supported disc uses them). `sim/equip-effects.js` ports the equip path:
`applyEquipEffects` stamps records like `AddEffect` does (casterLevel 10,
inventorySlot, sourceType 1 — Item.cpp:59–62) and `removeEquipEffects` maps
`RemoveEquippingEffects` (Inventory.cpp:205–214). Two handlers: **AC =
opcode 0** (`unhardcoded/bg2/effects.ids`, IESDP's EE-table 2 is
`Cure: Sleep` — fixed a real parity bug) with the LEAT01 natural-AC cap
branch (FXOpcodes.cpp:1009–1016, deflection stored as an additive mod —
deviation) and **regeneration 98** RPD_SECONDS so vampreg actually heals
1 HP/2 s (record-held `_nextHeal` clock — deviation). Stats went signed at
the read line: `getSignedStat` + `>>>0`-before-clamp reproduces uint32
stat_t wrap semantics without touching the unsigned storage law
(Actor.cpp:2505–2522). The host recomputes equip passes as cleanup →
reset → refresh → endPass so a removed armor's AC is gone the same tick,
prints "Your armor class becomes N." (deviation), and logs unported
equipping opcodes once to the debug console, never the game log.
Spec: `specs/equipment-effects.md`. Tests: `equip-effects.test.js` (8),
ITM equipping decode (core `itm.test.js` + disc), LEAT01/vampreg disc
equip tests. Deferred since round 38: spell-firing from items (vampreg op
101/173/206, LEAT01/SW1H01 op 7). (Op 0 per-type bits 1/2/4/8 and their
GetDefense consumer landed in round 38; "op 27 THAC0" was a lore error —
BG2's 27 is AcidResistanceModifier, the THAC0 bonus is op 54.)

Landed (round 37): the **weapon dice round**. Digging "which dice does an
equipped sword actually swing?" found a latent misport: `core/formats/itm.js`
had been decoding 28/48-byte "abilities", but `ITMImporter::GetItem`
(:137–188) reads **56-byte extended headers** unconditionally
(`GetExtHeader`, :267–330) — no abilities concept exists upstream, and the
coinciding early-field offsets had kept the mephit claw tests green on
single-header items. `parseItm` now follows the record layout exactly
(`DiceSides u16@0x22` before `DiceThrown u16@0x24`; signed
`DamageBonus i16` "this must be signed!!!", `Item.h:138`), disc-proved by
`BLUN01` reading 1d6 spd4 (`itm-real-disc.test.js` now asserts the header
tables for BLUN01/DAGG01/BLUN17 and the mephit claws through
`findWeaponExtHeader`). `sim/combat.js` got the sign law from
`PerformAttack` (bonus-summed to-hit, `roll + tohit > defense`,
:6994–6996/:7574): in our THAC0 form a "+N" weapon **subtracts** from the
threshold (old code added — a +2 weapon had been making mephits _worse_),
and a landed hit now floors at 1 damage (:7559). CRE weapons ride CRE slot 9
at area boot with `resRef` for the inspector; the web host re-derives
`sim.pc.weapon` from the equipped weapon-slot mask on every equip/unequip
click, so equipping BLUN17 shows `2d4+2` swings in the combat log. op 7's
"spell-level immunity" label was also corrected to its real name from
`unhardcoded/bg2/effects.ids:8` — `Color:SetPalette`, a wearer tint (still
an unimplemented FX). Law + measured tables:
[`specs/equipment-effects.md`](./specs/equipment-effects.md) §10.

Landed (round 36): the **UI consolidation round** (user request: wider
movable resizable bottom-docked dialog; vitals in their own window; debug
panel layout). `#dlg` completed its migration to the window layer —
`DialogWindow` is now a `WindowPanel` (wide `min(880, vw−48)`, bottom-
centred default, drag + resize + persisted geometry from `windows.jsx`),
the page-level host div and second render root are gone (`#dlg` is the
window root; `#dlg-text`/`#dlg-opts` ride inside), and the speaker-anchor
law is retired (the store field stays, placement ignores it). Options flow
in columns (`grid auto-fit minmax(240px,1fr)`). The character sheet split
into two windows toggled independently by `c` (vitals, rule-6 id
`#char`) and `e` (paperdoll, `#equip` — separate since 2026-11-09)
(`stats.jsx` exports `VitalsWindow` + `EquipWindow`). The inspect panel's sections flow into
`auto-fit` columns so the window sets its own scan density; `h4` headers
became pills and `n/m` values get a mini ratio bar (presentation only).
Fixes along the way: `snapToWalkable`'s log templates used `{x}`/`{y}`
placeholders the fmt-lite logger doesn't speak (logging.js:60), now `{}`;
the chest e2e raises the PC's MOVEMENTRATE to 30 as a marked e2e
convenience so the ~2000 px walk-then-open stays inside the budget (the
world's law rate 9 stays untouched).

Landed (round 38): the **per-damage-type AC round**. Finished the other half
of opcode 0: the `parameter2` bits 1/2/4/8 now write the four AC modifier
stats (`IE_ACCRUSHINGMOD/ACMISSILEMOD/ACPIERCINGMOD/ACSLASHINGMOD` = 3/4/5/6,
`ie_stats.h:220–223`; `HandleBonus` = permanent→base else per-tick additive,
`FXOpcodes.cpp:876–890, 1022–1033`), and `sim/combat.js` learned that a hit
check is not one AC number: `Actor::GetDefense` (:7219–7300) adds the
modifier matching `ConvertDamageType` (:4729–4779) of the weapon's header
damage type — collapsed to a switch for BG2 (1→piercing, 3/7→slashing,
4→missile, 5/9→none, else→crushing; fists count as piercing). Disc proof:
LEAT01's `p1=−2 p2=4/2` now makes its wearer genuinely easier to stab and
shoot, asserted end-to-end. Two lore errors corrected along the way: op 27
is `AcidResistanceModifier` (`effects.ids:28`; handler `FXOpcodes.cpp:2066–
2075`), not a THAC0 bonus — the real one is op 54 `fx_to_hit_modifier`
(`0x36`, `:2550–2577`), both backlog (no elemental damage application /
caster-side THAC0 line yet). Law: [`specs/equipment-effects.md`](./specs/equipment-effects.md) §5.

Landed (round 39): the `#status` HUD moved onto the window layer — it is now
a `.grb-win` root (rule-6 id intact; the e2e regexes read it inside the
window), always open, draggable/resizable/persisted, no close button, with
main.js pushing `{ text, error, paused }` into a store instead of writing
DOM strings (the ` · PAUSED` suffix composes in the view). The header row
that held it is gone, retiring its canvas-reflow hazard. Also this round:
the banter dig landed as [`specs/banter.md`](./specs/banter.md) — party
banter, area comments, BanterBlock and the `GetPartyComment` routing, with
the demo-data verdict (no `banttimg`/`comment`/`interact` tables on disc,
solo party) that keeps the port deferred until the INTERACT.2DA/verbal dig
and a party model make it real.

Landed (round 40): the **banter timer ported** per that spec —
`sim/banter.js` (`verbalConstant`, `actorInteract`, `checkInteract`,
`beginBanter`, `getPartyComment`, `checkPartyBanter`, `areaCommentTick`,
`banterTick`) runs from `worldTick` after `advanceTime(1)` with the
BanterBlockTime decrement in `updateScripts`, and the
`BanterBlockFlag`/`BanterBlockTime`/`Interact` script actions reach the
game. Proof is 27 synthetic-table tests — the demo ships none of the five
banter tables, so nothing fires on the disc yet; the seam (`actor.
verbalRefs`, `game.banterTables`) stands ready for real data. Two law
findings in decisions.md: interact.2da's default value must be `*` for
upstream's `case '*'` to be reachable at all, and `ieStrRef::INVALID` is
`-1`, not 0.

Landed (round 41): **op 54 ToHitModifier** — the first opcode feeding the
combat hit check. Upstream stacks it in `ToHitStats` (`CombatInfo.cpp`);
we split that object: the base stays the `target.thac0` field
(`BaseStats[IE_TOHIT]` stand-in), `STAT.TOHIT = 7` carries the fx/generic
bonus stack, and `combat.js` subtracts it in the hit line — every GemRB
delta arrives negated because upstream is bonus form (`roll + tohit >
defense`, `Actor.cpp:7574`) while we kept the THAC0 threshold form
(specs/stat-mods.md "ToHitModifier"). `spells.js fxToHitModifier` mirrors
`FXOpcodes.cpp:2551–2579` branch-for-branch (additive/absolute/percent ×
permanent/transient, unknown p2 → additive verbatim); 7 handler tests + 1
combat consumer test. Also: **the web host turns Subtitles on** — BG2
ships that engine var on via initvar, the engine fallback is off
(`GSUtils.cpp:473`), and the demo disc has no initvar table, so the host
configures it (rule 5) while the sim default stays Node-faithful.

Landed (round 42): **damage-type resistances**. All ten per-damage-type
resistance opcodes (27–30, 84–89 → the `RESIST*` slots; 31
MagicDamageResistance always writes the Modified stack and stays queued)
landed in `spells.js`, and — the point — `damageActor` now consults them: a
port of `Actor::HandleDamageTypeMods` (`Actor.cpp:7811–7871`) reads the
`dmginfo.2da` row for the damage bit and reduces by that stat's percent
(truncating), with the `maximum_values` buggy-data guard, `DR_IMMUNE`, and
BG2's `HEAL_ON_100PLUS` heal-back. The plan's "`resists.2da`/`dmgtypes.2da`"
were lore errors — neither exists upstream; `dmginfo.2da` is the real table
(`Interface.cpp:938–950`, already vendored). **Melee was rerouted through
`damageActor`** (with `ConvertDamageType` for the header type) so hits and
spells share the one HP-write path — that rerouting also pins two ordering
laws: `LastHitter` is post-resist (`:4412`), took-damage/hit-by fire even at
0. Tests: `damage-resistance.test.js` (17).

Landed (round 43): **CRE resistance-byte seeding** — disc creatures now
carry their real resists into combat. The eleven resistance bytes seed
`RESIST* 14–24` in GetActorBG order (`CREImporter.cpp:1311–1321`), and
two format laws came out of the dig: the saves/resists/luck block decodes
**signed** (GemRB reads `ieByteSigned` — IESDP's unsigned `0-100` labels
lose the parity contest; a −50 resist _raises_ damage, and reading the
byte unsigned silently zeroed it through the buggy-data guard), and the
import path **bypasses `ClampStat`** (the importer writes straight into
`BaseStats`; `SetBase` clamps `Actor.cpp:2563`) — hence the new
`StatTable.seedBase` raw import write. Real-disc assertions: Fire Mephit
125 fire/magic-fire, Steam Mephit 100/100. Tests: +3 (+1 core signed
CRE byte round-trip, +2 `seedBase`/clamp laws; the disc seeding assertion
rides the existing AR0601 boot test).

Landed (round 44): **saving throws** — the save bytes got their slots and
spells now consult them. Boot seeds saves `0x54–0x58` → stats 9–13 and
luck `0x6d` → 32 (raw `seedBase`, same import bypass as the resists), and
the old `CheckSaves` stub became the real port: `SavingThrowType` is a
**bitmask** mapped through GemRB's `{spell, breath, death, wands, poly}`
table (`Actor.cpp:3276` — bit 0 is spells; the naive sequential-order
port fails the new bit-0/bit-2 tests), one shared five-d20 set per spell
application under the `IF_USEDSAVE` law (armed **before** the dead check,
`:3281`; re-rolled only after a consuming pass), saved + not-save-for-half
drops the effect, and `Parameter1 /= 2` is C **unsigned** division
(`(x>>>0)>>>1`, `:1050`). Both SaveForHalf variants are EE-only — all
1,980 save-bit effects on the demo disc are plain "saved → dropped".
Deviation: lazy dice priming at the first save-bearing fan-out instead of
upstream's constructor prime (same draws per application, different stream
offset). Law doc: `specs/saving-throws.md`. Tests: +15
(`saving-throws.test.js`) +2 real-disc (mephit save block, RIBALD luck
20). (Next in this vein: the remaining combat backlog — chunky-death,
sleep-on-fists, op 56 poison resist.)

Landed (round 88): **authored opening and play viewport**. The campaign
executes `NEWGAME.bcs` on CSJon, then Imoen unlocks and opens Cell03
and starts her original dialogue. The real-disc and Chromium checks
walk through the door from the authored spawn. Cinematic presentation
and party recruitment remain partial. The camera starts centered
on the player at room scale, east-facing humanoids and VHR2 bodies
mirror around their feet, and the dev panel offers Normal, 5× and
10× tick rates. [Opening runner](./specs/bcs-interpreter.md#cutscene-runner)
and [avatar reflection](./specs/avatar-animation.md#horizontal-reflection).

Landed (round 87): **campaign actors and mouse controls**. The default
browser campaign mounts Imoen, Jaheira and Minsc from `BALDUR.GAM`,
and AR0602's script now creates CSJon. The two actual cell-opening
actions run with these actors in a headless check. Right-click moves over ground and opens actions over
objects. Right-drag pans, left-click inspects and left-drag selects the
party. [Area boot](./specs/area-boot-sequence.md#persistent-npcs-at-campaign-boot)
and [browser controls](./specs/interaction.md#4-browser-mouse-controls).

Landed (round 86): **compiled action overrides and scripted unlock**.
The real demo's `NEWGAME.bcs` orders clear and open `Cell03` on Imoen's
queue once she is present. The test supplies the cutscene actors.
[BCS spec §18](./specs/bcs-interpreter.md#18-compiled-action-overrides-and-the-opening-cell).

Landed (round 85): **door art swap + boot-open law + door/chest color law** —
user-reported "opened door renders closed and unhighlighted". The WED door
tile swap (the last deferred `ToggleTiles` limb) is ported: a door is
ordinary overlay-0 cells with a second frame run (`Tile { anim[2] }`,
`GetAnimation() = anim[tileIndex] ?: anim[0]`, `Tile.h:18–50`);
`ToggleTiles` sets `tileIndex = State ? !closedIndex : closedIndex`
(`Door.cpp:103–124`) ⇒ the secondary run shows iff `open XOR closedIndex`.
`composeAreaView` exposes `doorArt` (WED door cells ↔ ARE doors by short
name, `WEDImporter.cpp:219–252`; secondary RGBA from the floor TIS), the
host `drawDoors` blits it iff `isDoorOpen() !== closed`; art layout pinned
empirically on AR0602/DOOR01 tile (54,19): baked primary = **open**
doorway, secondary = closed door. Boot law corrected: the v3 ARE load
re-toggles each door into its OWN authored state
(`AREImporter.cpp:1627–1631`) — 31 of 831 demo doors boot open (AR2900
eyes census test). Open-door "blocking" proven non-bug (swing-arc
`openImpeded` stays impassable, `Door.cpp:65–101`, flood-fill verified).
Debug outlines: doors/chests **open green / openable-closed orange /
locked red** under `#ents` + new `#hl-doors` (stated deviation: GemRB
draws no colored outlines). Law: `specs/doors.md` §14 + §3/§5 rework.
Tests: `area.test.js` +2 (fixture pairing ≡ `Found door without WED
entry!`; AR0602 census 21 doors/87 cells/100 % secondary),
`doors.test.js` +1 (AR2900 boot-open census).

Landed (round 83): **chargen v2 + the GUIScript levelup laws + hero regen +
PlayerHud**. The numeric laws BG2's character creation actually applies live in
the Python GUIScripts, not the C++ engine: `levelup.js` ports THAC0's exact
header-name column read (`TableMgr.h:51–53` → `2DAImporter.cpp:131–138`;
`LUCommon.py:262–295` under internal-0-based levels `CharGen3.py:18` → class
row `L−1`), SetupHP's hpclass `TABLE` indirection + Difficulty<3 **average-die**
max HP `max(1, round(rolls·sides+bonus))` per level (`LUCommon.py:331–455`,
`:431–447`), and strtgold `Roll×MULTIPLIER` with the `multiplier==0`
closest-class guard MONK→FIGHTER/SORCERER→MAGE (`CharGenEnd.py:56–71`,
`:59–65`). Demo census: THAC0/HPCLASS/HPWAR/HPWIZ/HPROG/STRTGOLD all
KEY-resolvable (hpclass THIEF→HPROC but the disc ships HPROG — aliased);
fallback constants are proven equal to the real rows. `makeDefaultPC` now rolls
a random FIGHTER/THIEF/MAGE at **level 3–5** with prime-ability +2, a
level-scaled thief thieving spread (cap 95; fixed a budget-overshoot bug that
could produce negative luck) and mage innates, so combat/thieving/casting are
testable. Host: `⚒ new hero` rerolls in place through the `applyChargen`
(equip-effects→fields→inventory→store-push) seam — travel never rerolls; dev
buttons collapsed into a `devtools` pill; new 3-line always-visible
`PlayerHud` (name/class/lvl · HP bar · HP/THAC0/AC/APR/gold, click opens
Vitals). Tests: `levelup.test.js` +4, `chargen.test.js` rewritten ×5
(xorshift32 adjacent-seed correlation → property tests stride seeds).

Landed (round 82): **one integrated dungeon encounter**. The browser
plays Ilyich's own dialog, observes the resulting enemy allegiance,
and verifies both sides deal damage. It takes the real exit key from
Shelf 2, opens Door0601 and walks the AR0602 ↔ AR0601 round trip.
The encounter and door state survive the return. The test stages
positions between the verbs. [Feature audit](./specs/feature-audit.md#integrated-dungeon-encounter).

Landed (round 81): **authored startup flags and scoped BCS variables**.
Compiled and dialog-text variable addresses share the same scope rules.
The area wrapper uses the map's ID and runs on tick one before resuming
its stagger. The demo AR0602 script sets `NEWGAME`, then
`TAKEIMPORTITEMS` and Chapter 1. The first-match response scheduler
and cutscene actions remain open. [BCS spec §16](./specs/bcs-interpreter.md#16-compiled-variable-scopes).

Landed (round 80): **stateful region travel**. `AreaMap.moveActorTo` moves
the same actor, clears its old path and footprint, and binds the destination
grid (`GSUtils.cpp:1382–1417`, `Map.cpp:2588–2600`). Browser travel stages the
destination before activation and uses an in-memory adapter for revisits.
The real AR0601 ↔ AR0602 route retains actor and game identity, HP, inventory,
globals, journal, clock and modified NPC state. Missing destinations keep
the source session playable. [Area transfer law](./specs/area-placement.md#live-area-transfer-and-return-trips).

Landed (round 79): **player body and authored campaign start**. The player
joins the feet-Y sorted body pass with NPCs (`Actor.cpp:8670–8848`).
Fresh browser boot uses the normal `START` / `STARTPOS` / `STARTARE` rows
(`Game.cpp:393–431`), placing the demo player at AR0602 (3741, 2801).
Explicit previews and named travel use entrance placement. Browser tests
pin the start and observe body draws at rest and during movement. The
[feature audit](./specs/feature-audit.md) prioritizes a continuous playable
loop with scripts, fighting, dialog and travel before the UI and harness
rework.

Landed (round 78): **inventory presence triggers**. `PartyHasItem` (66),
`HasItem` (97), and `Contains` (117) query live inventories using
case-insensitive resrefs and CREItem flag masks (`Triggers.cpp:1020–1081/1217–1229`,
`Inventory.cpp:298–313`). Area boot mounts CRE items per saved slot and
reuses the random-treasure resolver (`CREImporter.cpp:1116–1135`,
`Interface.cpp:3251–3254`). The shared object resolver now reads simple
BG2 BCS filters at field 7 and uses the parsed name for named operands.
`script-inventory.test.js` verifies transfers, the party scan, and two
compiled demo scripts. Bag stores, container script scheduling, and
`LastSeenBy` remain open. See [BCS spec §15](./specs/bcs-interpreter.md#15-inventory-presence-triggers-round-78).

Landed (round 77): **orientation law + equip slot domain — two user-reported law bugs fixed at the source** — GemRB `orient_t` is S=0/W=4/N=8/E=12 running **clockwise through the west** (`Orientation.h:16–45`); the sim's atan2 formula was the value `^ 8`, so actors faced 180° backwards. `sim/orientation.js` (enum + `getOrient` verbatim) is now the single facing home — movement (`Movable.cpp:540`), script/spell face, ARE/CRE/BCS raw passthrough, renderer BAM sector = enum (`CharAnimations.cpp:1281`); `specs/actor-animations.md` §Orientation, `orientation.test.js` +7. Equip "doesn't work at all" was three stacked bugs: SLOTTYPE **row NAME = slot index** (`Interface.cpp:2740–2743`) with col5 bit0 = **stealability only** (`Inventory.cpp:2108` — our `slotExists` gate had rejected armor/belt/boots/cloak/helmet/shield); AUTOEQUIP missing the MAGIC-row + inventory-band skips (`Inventory.cpp:610–652` — BG2 rows 18–33 "Personal Item" carry mask −1); WhyCantEquip subset (2H refuses LEFT `:2017–2062`; `CanUseShieldSlot` `:2002–2015`) with two-handed/not-offhand flags from the ITM header dword (`Item.h:30/45`); disc pins `SW1H01`→slot 9, `POTN54`→row 15, sync-`itemTypeOf` contract; host backpack grid = pack entries only (`(location ?? -1) < 0`) with raw `idx` plumbing; `specs/inventory.md` §slot domain + `equip{,-real-disc}.test.js` reworked. UI batch: Vitals APR → STAT.APR doubled read (`CREImporter.cpp:1302–1305`), journal Personal filter fix, log emoji filter chips in the window header + autoscroll, gold in the title bar + inert coin tile, quick-slot strip under the paperdoll (toolbar deviation).

Landed (round 76): **RealTime timers, ChangeAIScript, MoveToObjectNoInterrupt + the ids-masking law** — `TRIGGER.ids` values carry the write-only dead `TF_CONDITION 0x4000` (`GameScript.h:253`); `SetupTriggers` binds `i &= 0x3fff`, ignores `i >= MAX_TRIGGERS (300)` (`GameScript.cpp:1394–1395`), `SetupActions` masks nothing — demo `0x40B5–7` bind at **181/182/183**. `game.realTime` (`Game.h:254`, three `GlobalTimer.cpp:30/161/186` increment sites) ticks per `worldTick` **immune to dialog freezes** (deviation: pauses/fades unmodeled); `RealSetGlobalTimer` (268, `Actions.cpp:176–182`) stamps `int0*configTps + RealTime`; the `RealGlobalTimerExact/Expired/NotExpired` trio (`Triggers.cpp:778–805`) require present-**and-nonzero** vars, Exact is a one-tick `==`, Expired strict `<` — releases §9's deferral. `ChangeAIScript` (60, `Actions.cpp:897–905` + `Scriptable.cpp:120–139`): MAX_SCRIPTS silent release, empty/`"NONE"` clears; new `sim/script-loader.js` seam (`peek() === undefined` → hold one pass, async load, miss **cached null** = inert slot) shared with `area-boot.js`; atomic swap `Scriptable.replaceScript` (no running/dead lifecycle, no `.bs`/AI_SCRIPT_LEVEL — deviations). `MoveToObjectNoInterrupt` (208) = `MoveToObjectCore` (`GSUtils.cpp:1425–1475`) `IF_NOINT`: unresolved operand releases **without** interrupt; `PersonalDistance < 40` (`GameScript.cpp:53`; circle-1 pair releases below **64 px center gap**) → `Interrupt()` (clears IF_NOINT, `Scriptable.cpp:592`) + release (+ `mv.stop` — deviation, prevents retry ping-pong). Law: `specs/bcs-interpreter.md` §14. Tests: `script-real-timers.test.js` +8, `script-registry.test.js` re-pinned +1.

Landed (round 75): **trap detection — the Ctrl+D cheat path** — upstream's only runtime caller of `Highlightable::DetectTrap` is the cheat key (`GameControl.cpp:945–952`, behind the Ctrl gate `:1153–1157` + `CheatEnabled()` `:886–893`); the web host ports it (deviation: debug host ≡ cheats on) over the stored cursor point + `pickTarget`: hovered door `tryDetectSecret(256, pc.gid)` (`Door.cpp:283–297`: secret-only, visible-bail, strict `skill > (signed) DiscoveryDiff` — u16 wrap quirk kept — `DOOR_FOUND` + `trigger_detected 0x54` with actorID), then `detectTrap(256, …)` via the new `Door.canDetectTrap()` virtual (`(Flags & DOOR_DETECTABLE) && Trapped`, difficulty ignored `Door.cpp:137–142`); `thieving.js canDetectTrap` duck-types the virtual (Container body `Trapped && diff != 0` BG2, `Container.cpp:174–177` — old doc cite corrected). Invisible-door cursor law (`:1382–1390`) makes the secret leg unreachable upstream — ported quirk. **FindTraps NOT ported**: pure `SetModal(Modal::DetectTraps)` state (`Actions.cpp:6025–6032`; `ModalSpellSkillCheck` `IE_TRAPS > 0` `Actor.cpp:11005–11035`) driving the unported modal/GUI cursor — no detector behind it upstream; backlog with the modal round. Law: `specs/thieving.md` new section + `specs/doors.md` §13. Tests: `doors.test.js` +3, e2e Ctrl+D find + cursor-swallow on real AR0602.

Landed (round 74): **RemoveTraps BCS action (ACTION.ids 28)** — `GameScript::RemoveTraps` (`Actions.cpp:2439–2518`) ported in `script-actions.js` with `disarmMount` over the existing `thieving.js tryDisarm` (roll/trigger/spring law unchanged; the fail limb springs inside `tryDisarm`): non-Actor/unresolved release (`:2442–2451`), door `IsOpen()` silent release + `GetClosestApproach` (`:2464–2471`), container plain-`Pos` `Point×Scriptable` distance (`:2475–2476`, `Core.cpp:36–42`), gate `Trapped && TrapDetected` (`:2471/2477`), silent no-trap limb that still `SetWait(1)`s (`:2509–2517`), `MoveNearerTo` walk branch (`:2513–2514`). Deviations: ST_PROXIMITY unported — InfoPoints lack Scriptable identity/globalId, upstream's waypoint is self-flagged "incorrect!" (`:2481–2483`) and its `SetDisarmingTrap` handoff (`Actor.h:1092–1093`) exists only for the unported `InfoPoint.cpp:196` fire-suppression; XP/sound dropped by the mount. Host: `orderDoor("disarm")` queues the opcode; `game.thieving = { tables, strings }` now wired (the engine door path ran on the degraded fallback since round 71). Law: `specs/doors.md` §12 (menu-deviation resolved: `specs/interaction.md` §9). Tests: `doors.test.js` +10, e2e Remove-traps-verb on real AR0602.

Landed (round 73): **door GUI hover/click path** — `Door::HitTest` (`Door.cpp:171–188`: hidden → false; current-state trigger polygon else current-state bbox; half-open) ported on `Door`, `TileMap::GetDoor(Point)` record-order first-winner ported as `interaction.js doorAt`; `hoverTarget` inserts the door leg between actor and container (`GameControl.cpp:1382–1418`) with the hidden-door swallow (`:1385–1390`); left click reproduces `HandleDoor` (`:2036–2064`) — stamp `TRIGGER_CLICKED 0x70` on the door + queue the real `toggledoor` opcode (locked doors included; the engine's `DoorLocked` refuses, not the menu), door default = always open, host skips `INTERACT_RANGE_PX` for doors (ToggleDoor self-walks, `Actions.cpp:2651`); menu = Move/Open/Lock pick/Disarm/Bash (`doorActions`). Spec correction: `interaction.md` §2 — `TryToPick` never searches targets, it dispatches per type (`:1820–1841`). Law: `specs/doors.md` §11 + `specs/interaction.md` §9. Tests: `doors.test.js` +3, `interaction-doors.test.js` +9, e2e click-to-open on real AR0602 doors.

Landed (round 72): **web host — mini actor info on mouse hover** — `apps/web/main.js updateActorTip` paints a DOM chip above the hovered actor (name / hp / race · class via IDS / hostility from `isHostileTo`/`isTalkable`), refreshed every frame from draw phase 3, PC excluded, content-keyed rebuild, viewport-clamped. Deviation law: upstream tooltips are GUI chrome only (`GUI/Tooltip.h:35`, `Interface.cpp:1973`, `WindowManager.cpp:37`, `tooltips.2da` via `Item.h:123`) — no world actor tooltip exists; all chip data is live sim state read-only. e2e-only coverage; no manifest entry. Entry: `decisions.md` 2026-11-10 round 72; law `specs/interaction.md` §8.

Landed (round 71): **ToggleDoor + PickLock BCS actions** — `GameScript::
ToggleDoor` (`Actions.cpp:2612–2655`, `"nidspecial9"` `AF_BLOCKING`,
`GameScript.cpp:834`, no ACTION.ids name) is the engine door-**use** action
the `GameControl::HandleDoor` click path (`GameControl.cpp:2036–2064`) will
queue once the GUI lands: door found **by global ID** (`GetDoorByGlobalID
:2622`), **null door and unlock refusal release** (unlike OpenDoor's retry),
out of range **walks** (`MoveNearerTo` Point, 40 px, `MNT::None`), refusal
shows the iwd2 `DOOR_LOCKEDINFOTEXT` 0x8000 custom `LockedStrRef` ungated or
`HCStrings::DoorLocked` under `FT_MISC` + `trigger_failedtoopen 0xaf` on the
**door** (`:2634–2640`), success `SetDoorOpen(!IsOpen(), TRUE, actorGID)`
(sound + triggers **on**, the opposite of OpenDoor) + `SetWait(1)`
(`:2647–2654`). `PickLock` (`:2520–2569`, `"picklock"`) — open door → **silent
release**; door `GetClosestApproach` / container plain-distance branch; pick
only under `IsLocked()` via `tryPickDoorLock`/`tryPickLock` (`pickLockMount`
helper, triggers land on the mount, `onResetTargetMode` seam); same walk
branch; `SetWait(1)`. New constants `TRIGGER_CLICKED 0x70`,
`TRIGGER_FAILEDTOOPEN 0xaf`, `DOOR_LOCKEDINFOTEXT 0x8000`. `RemoveTraps`
(`:2439–2518`) dug and **deferred** (TryDisarm + trap subsystem). **Correction
of the round-70 docs:** there is no `Door::Trigger` auto-close timer upstream
(`specs/doors.md` §9) — doors only change state via scripts/GUI/boot/BG1
`AutoLockDoors`. Tests: `doors.test.js` +12 (refusal triggers/message,
custom-string leg, toggle both ways + SetWait, null-door release, walk
branch, open-door silent release, container personal-distance limb). Full
entry: `decisions.md` 2026-11-10 round 71; laws `specs/doors.md` §8–9,
`specs/bcs-interpreter.md` §13.

Landed (round 70): **door open/close state machine** — `Door.setDoorOpen`
runs the whole `Door::SetDoorOpen` leg order (`Door.cpp:231–272`):
**trigger-first** (`0x52/0x53` trapped, `0x9d/0x9e` harmless, opener global
id as param), **auto-unlock on open when `Ticks > 0`** even with
`addTrigger = false` (`:255–257`), `ToggleTiles` (`DOOR_OPEN` flip +
`toOpen[0]` sound event), `UpdateDoor` (`Door.cpp:65–101`: integer-half bbox
center, `pmdflags` 32/48, **opposite cells cleared / current painted** through
the new `searchmap.paintDoor` — `setDoorBlocked` deleted; linked-InfoPoint
`INFO_DOOR` 2048 flip), `EF_TARGETMODE` host seam; ARE boot calls
`setDoorOpen(false, {addTrigger: true})` (`AREImporter.cpp:424–428`) so every
booted door self-queues `0x9e` and `Door0708` **stays locked** (`Ticks 0`);
`Door::TryUnlock` (party scan + `DOOR_KEY` 1024 consumption,
`Door.cpp:274–281`), `Door::TryPickLock` → `thieving.js tryPickDoorLock`
(fixed a latent `0xffffffff` custom-strref guard bug), BCS **OpenDoor**
(`Actions.cpp:2572–2592`, `addTrigger = false`, null/unlock = no release) and
**CloseDoor** (`:2594–2611`, openerID 0, trigger-on), door record
`linkedInfo` now decoded/encoded, and `Door` ticks (inherits
`Scriptable::update`). ~~`Door::Trigger` timers~~ — the round-70 claim that an
open→auto-close `Door::Trigger` timer was backlog was **wrong**: upstream
`Door` has no `Trigger()` override (only scripts/GUI/boot change door state,
`specs/doors.md` §9); WED tiles and door scripts still unported. Full entry:
`decisions.md` 2026-11-10 round 70; laws `specs/doors.md`,
`specs/bcs-interpreter.md` §13, `specs/are-entities.md` §3.10.

Landed (round 69): **doors — ARE record, Door model, TryBashLock, BashDoor,
AttackCore lock-mount** — the V1 door record decodes in full (stride `0xC8`,
`AREImporter.cpp:802–993`): shared-pool open/closed polygons, impeded **cell**
indices, bboxes, sounds/trap/key/script refs, discovery difficulty,
**lockRemoval@140 ⇒ LockDifficulty**, `toOpen[2]` waypoints, `openStrRef 0 →
0xffffffff`, outdoor forces TRANSPARENT; `sim/doors.js` `Door extends
Scriptable` (`TYPE` corrected to upstream `Scriptable.h:106–114` — the sim's
numeric literals were wrong), `scriptName` **case-preserved** (`MakeVariable`
`ie_types.h:198–209`), `Pos` = state-polygon bbox center (`Door.cpp:70–74`;
closedBBox center stand-in), `bootArea` stamps closedImpeded through
`setDoorBlocked`; `tryBashDoor` = the `Highlightable::TryBashLock` body
(`Highlightable.cpp:134–167`: STR-bonus d10, fail iff `roll < diff || diff ==
100`, `DoorBashFail` display on fail; `TRIGGER_UNLOCKED` lands **on the door**,
`DoorBashDone`, unlock + `DOOR_BROKEN` — a bash never opens a door and bashing
an unlocked one still succeeds), shared law with container bash
(`specs/containers.md` §7); the **BashDoor** BCS action (`Actions.cpp:6594–6641`)
measures doors by **plain hypot to the nearer `toOpen`** (no radius term),
containers by Point `PersonalDistance` (sender radius only), gates at
`MAX_OPERATING_DISTANCE` 40 px and approaches with the **Point overload of
`MoveNearerTo` — a raw `WalkTo` with no radius correction**; `AttackCore`'s
lock-mount limb (`GSUtils.cpp:1569–1571, 1590–1597`) finally landed —
`weaponRange += 10` ft for mounts, `IsLocked() ⇒ TryBashLock(attacker)`, and
release **also when unlocked** (no swing, action just ends). Door open/close
timers, WED tiles and door scripts unported (`Door.update()` a documented
no-op). Full entry: `decisions.md` 2026-11-09 round 69; laws
`specs/bcs-interpreter.md` §13, `specs/are-entities.md` §3.10,
`specs/containers.md` §7.

Landed (rounds 65–68): **the AttackCore approach chain completed** — the ITM
weapon-range read (`GetEquippedItem` + extended-header range, +10 ft
doors/containers limb) feeds `withinPersonalRangeFeet`, the walk-or-swing limb
replaces the old constant-distance guess; the goal test went **pixel-exact**
(`goalDistancePx`, first popped cell-center strictly within px of the dest,
dest cell always ends the search) killing a brawl livelock; line of sight
landed — `GridRayCast` DDA + the `SearchMapFixupEntry` law (SIDEWALL blocks,
IMPASSABLE/ACTOR don't, DOOR_OPAQUE collapses to SIDEWALL) as `isVisibleLOS`
in the pathfinder, wired into `attackCore` (out of sight ⇒ MoveNearerTo walk);
and `PF_SIGHT` (the default goal-visibility filter of `FindPath`, ORed by
every `WalkTo`) gates the minDistance stop — sightless stop cells are refused
and the route goes around the wall. Full entries: `decisions.md` 2026-11-09
rounds 65–68; laws `specs/bcs-interpreter.md` §12, `specs/movement-pathfinding.md` §4/§7.

Landed (round 63): **the phantom boot dialog → the map activation law** — an
invisible NPC↔NPC dialog at AR0602 boot had frozen movement; digging the real
activation order out of GemRB produced the new
`specs/area-boot-sequence.md` (boot order LoadGame→GetMap/LoadMap→ChangeMap→
AddActor; per-tick `Map::UpdateScripts` order: `has_pcs` gate — scripts run
**area-wide** while any party member is in the area (`InParty`, Map.cpp:430/450),
area script first, `DF_FREEZE_SCRIPTS` early return :475, then the
stagger/hibernate-partitioned actor queue (16-tick stagger
Scriptable.cpp:187–190; hibernate = on-screen-or-every-3-ticks
Map.cpp:2395–2430 + Actor::ForceScriptCheck — **deviation**: no hibernate
partition in the sim yet, `runModeFor` always runs); PC spawn moved to the ARE
entrance (`map.entrances[0]` + the 2×16 px offset law). Trigger port batch:
`See`/`Detect`/`SeeCore`/`WithinRange` (ellipse `Feet2Pixels`,
`IE_VISUALRANGE 147` seeded 28, LOS deviation), `Range` (raw squared px,
`(int0+1)²`, DiffMode int1), clock `Time/TimeGT/TimeLT` + `Schedule` mask law
incl. the upstream `TimeLT(1)` fires only in the hour-24 window quirk,
`CheckStat{,GT,LT}` (int1=stat, int0=value, **signed**, ENCUMBRANCE refused),
unsigned `XPGT/XPLT`, `LevelGT` slot averaging, `Alignment` two-nibble-band
(zero nibble = wildcard), `InParty`/`InPartySlot`; actions `NoAction`,
`ClearActions`, `ClearAllActions`, `AddJournalEntry`. **`LeaderOf` =
`objects.LastFollowed`** (Objects.cpp:408–421): writers are only the
follow/protect actions — JoinParty never sets it, so town NPCs resolve it to
null and the EE greeting blocks never fire upstream; our case-2 "group leader"
fallback was wrong and killed the phantom for good (it also inverted the
banter.js swap law). `beginConversation` corrected: dialog file from the
**Sender** even after the protagonist swap; `BD_TALKCOUNT` lands on the
InitDialog **target** (DialogHandler.cpp:233–241). Host: `game.activeDialog`
mirror re-renders `#dlg` — a dropped panel can no longer mean a silent
freeze. Laws: `specs/area-boot-sequence.md`, `specs/bcs-interpreter.md` §10,
`specs/banter.md`. Pin tests `script-stats-identity.test.js` (13). Full entry:
`decisions.md` 2026-11-09 rounds 59–63.

Landed (round 58): **timer/state/status BCS batch** — a full-disc census
(2725 `.bcs`, 0 parse failures; action gap 8538/30108 = 28.4 %, trigger gap
8262/27678 = 29.9 %) picked the highest-usage implementable opcodes: actions
`SetGlobalTimer` (0x73), `StartTimer` (0x3d), `StartCombatCounter` (0x113,
upstream plays the area battle song — logged no-op), and triggers
`GlobalTimerExpired`/`NotExpired` (0x40/0x41 — a global timer is just a
global variable holding an absolute expiry tick; both arms **strict**,
zero/missing invalid on both), `TimerExpired` (0x22 — `<=` expiry, entry
**erased on first true**), `StateCheck`/`NotStateCheck` (0x37/0x38 — `stat &
~mask`, not negation; zero-state actors fail both arms), `HPPercent{EQ,GT,LT}`
(0x2c–0x2e — integer `hp×100/max` with zero guards), `AreaCheck` (0x7e),
`CombatCounter{,LT,GT}` (0x83/0x84/0x85, unsigned), `Exists` (0x0d). A law
correction came out of it: `GetScriptableFromObject` defaults the **empty**
operand to the sender but a **named-but-unresolvable** object is NULL and
every O: trigger returns false — the old `resolveObject(...) ?? owner`
fallback in `HPEQ/GT/LT` and the `NumTimesTalkedTo` family answered "sender"
instead; one shared `resolveTarget` helper now encodes the distinction.
Laws: `specs/bcs-interpreter.md` §9. Deferred with reasons (HaveSpell →
spellbook, Real*-timers → `RealTime` clock, doors/containers, LeaveAreaLUA →
worldmap, Clicked/visuals → host) are catalogued in the same spec. Full
entry: `decisions.md` 2026-11-09 round 58.

Landed (round 57): **script engine batch + sim-wide logging overhaul** —
actions `Wait`/`SmallWait` (0x3F/0x53), `MoveToPoint`/
`MoveToPointNoInterrupt` (0x17/0xCF), `Attack` (0x3), `Dialogue`/
`StartDialogueNoSet` (0x8/0xC6) and `SetInterrupt` (0x56), the
`NumTimesTalkedTo`/GT/LT triggers (0x39–0x3b), plus the banter
`beginConversation` entry hook — the laws with upstream cites now live in
`specs/bcs-interpreter.md` §8. Two boundary laws corrected the model:
`Wait` durations are **int0** (`Actions.cpp:1079`; the `ParseBCS.cpp:241`
text-dump layout puts int0 first — our sim had read int1 and two fixtures
were pinned to the wrong slot, both fixed), and the **same-cell stop
limb** of `Movable::WalkTo` (`Movable.cpp:838–843`) releases `MoveToPoint`
when destination and actor share a searchmap cell (`ClearPath(true)` clears
path _and_ Destination; head-turn is presentation, unmodelled) — without
it same-cell `MoveToPoint` livelocked. Alongside, the standing logging ask
landed across `packages/sim`: every world-state mutation now logs, with a
level law recorded in `sim/src/log.js` (DEBUG routine mutations, COMBAT
hits/damage/death ≡ GemRB's combat channel, MESSAGE rare important events,
WARNING refusals) and `dbgEnabled()` gating label-building on hot paths.
Full entry: `decisions.md` 2026-11-09 round 57. (Sim suite 409/384/0.)

Landed (round 56): **GetDefense decoded — invisibility, DEX→AC, deflection
bypass** — the whole `Actor::GetDefense` body (`Actor.cpp:7219–7300`) now
feeds the hit check in `combat.js getDefense` (round 43 contributed only the
damage-type limb). New on-disc table: `dexmod.2da` (probed present, 26×3
R/M/A) materialized as `game.dexMods` via `ensureDexMods` beside
`ensureStrMods` (`ability-bonuses.js`, `dexterityBonus` ≡
`Interface::GetDexterityBonus` `Interface.cpp:3982–3994` incl. the −9999
column sentinel and the [0, MaximumAbility] clamp); the AC column (col 2) is
folded into the flat AC slot by `refreshDexterityAc` once per
`refreshActorEffects` pass (`Actor.cpp:2806` ≡ per-pass reset at `:2683` +
refold; AC column pinned disc-true: dex 18 → −4, dex 0 → **+5**). Invisibility
limbs verbatim: invisible **target** `defense += 4` (`:7296–7299` — the GemRB
quirk that makes it _easier_ to hit); invisible **attacker** with
`wflags & WEAPON_MELEE` and unsigned `getStat(56) > 1` strips the victim's
DEX-AC row (`:7282–7294`, the wrapped-negative gate quirk pinned), stat 56 fed
by the new op 263 `fxBackstabModifier` (`FXOpcodes.cpp:7261–7272`, FX_APPLIED;
its timing rewrite a documented skip). `IsInvisibleTo` (`:11482–11512`) as
`isInvisibleTo`: SEEINVISIBLE (81) escape, STATE_INVISIBLE|STATE_INVIS2
(0x10|0x400000) mask, ankle-stance limb skipped (no anim model).
WEAPON_BYPASS (0x10000, ITM RechargeFlags via `Inventory.cpp:1534`) defense =
`acTotal − deflectionBonus` (`:7265–7278`), deflection recorded by the timed
op-0 p2=16 branch under `SetDeflectionBonus(p1 − natural)` replace semantics
(`CombatInfo.cpp:38–44/62–66`) — bypass arm synthetic (KEY has zero ITMs).
Dead limbs documented not ported: weapon-style AC (`:7247–7263`),
third/RULES_3ED arms, PST `pstflags` tail, wisdom-AC twin (`:2803`).
(`specs/stat-mods.md` "GetDefense, decoded"; `defense.test.js` 9 synthetic
incl. disc-pinned AC column + `dexmod-real-disc.test.js` real-disc pin). Next
in this vein: the combat re-census is down to chunky-death/weapon-style AC —
both now **dug dead** (no proficiency-star writers, STATE_EXPLODING has zero
consumers).

Landed (round 55): **LuckyRoll full — one dice helper, luck rides the
combat dice** — `Actor::LuckyRoll` (`Actor.cpp:10866–10919`, flags
`Actor.h:44–47`) lands as `combat.js luckyRoll`, replacing the thieving
port's argument-luck stub (deleted; bash lock `:149` and pickpocket
`:4721–4723` repointed, their tests keep passing because `luckOf` accepts
a model actor's `.thieving.luck` where no StatTable exists). All three
ported call sites ride it: the hit d20 `LuckyRoll(1,
ATTACK_ROLL_DICE_SIDES, 0, LR_CRITICAL)` (`:7530` — `ATTACK_ROLL_DICE_SIDES`
= 20 hardcoded with cite, upstream's `GetMiscRule`/`miscrule.2da` read is
disc-absent, `ITEM_CASTERLEVEL` precedent) and both damage rolls —
normal `:7557` + MC_LARGE alternative `:7555`, `LR_DAMAGELUCK` no
opponent — the old `max(1,…)` damage floor dropped (the ported `dice < 1`
short-circuit, `:10886–10888`, already guarantees ≥ 1 and consumes zero
RNG: the 0d6 drow weapons roll nothing). Quirks verbatim: misses/hits
counted from the raw pre-luck roll (`:10892–10897`), per-die clamp
(`:10898–10903`), LR_CRITICAL nat-extreme early-outs, and the
**overbearing-luck hack** `:10912–10917` (luck can never fake a nat 20 —
the hit chain tests the returned d20, so raw 15+luck 10 is an ordinary
hit at 19); saving throws stay off LuckyRoll (raw d20 + luck, `:3238`/`:3288`). `IE_DAMAGELUCK` (145) declared and read under the flag — op-only
stat, disc-unseeded, golden combat tests inert at luck 0. Deviations:
GetSafeStat PrevStats → Modified; `assert(this != opponent)` omitted
(`specs/stat-mods.md` "LuckyRoll, decoded"; `lucky-roll.test.js` 11
synthetic cases incl. attackRoll + damage-wiring tests).

Landed (round 54): **sleep-on-fists — lethal stunning damage sleeps
instead of killing** — the `Actor::Damage` limb (`Actor.cpp:4438–4454`)
lands in `spells.js damageActor` just after the LastHitter write: under the
**unsigned** `hp <= dmg` guard (negative stun-damage passes too — quirk
ported verbatim), `Modified[IE_MINHITPOINTS] 83 <= 0`, and
`dmgType & DAMAGE_STUNNING` (0x800 — melee header damageType 5 reaches it
via the round-45 `convertDamageType`), it queues `State:Helpless` op 39 —
Duration **seconds** upstream `2 × roundSec + below1hp × 15 s` (ticks in the
sim, ×tps at both sites), extending a live record instead of duplicating via
`HasOpcodeWithParamPair` (`EffectQueue.cpp:1796–1820` — MATCH_LIVE_FX so
tombstones are **not** live, the inverse of poison's `CountEffects`
dedupe, and "0 is always accepted" for p1) — then clamps `damage = HP − 1`,
a 1-HP sleeper that feeds the round-49 auto-hit limb. New
`fxSetUnconsciousState` (op 39, `FXOpcodes.cpp:2203–2243`):
STATE_SLEEP|STATE_HELPLESS per pass (BASE write only for
INSTANT_PERMANENT, :2225), returns `FX_PERMANENT` so the re-assertion law
lifts the bits on expiry; the BG2-always NOAWAKE limb (:2228–2230) and the
EE bloodrage/IWD2-race/SS_PRONE branches are dead code here, the sleep
stance/icon limbs are presentation. Disc census: **zero** op-39 users and
**zero** stun-damage headers (blun17 is bludgeoning; `KEY` indexes no
ITM/SPL/EFF, round 53) — limb proven synthetically incl. the heal quirk
(`sleep-on-fists.test.js`) +2 real-disc negative census
(`sleep-on-fists-real-disc.test.js`) (`specs/stat-mods.md`
"Sleep-on-fists"). Next in this vein: invisible-attacker DEX-loss,
LuckyRoll full, WEAPON_BYPASS (AC decomposition).

Landed (round 53): **poison completed — State:Poisoned, Cure:Poison,
PoisonResistanceModifier** — `fxSetPoisonedState` ports the whole
`FXOpcodes.cpp:1921–2024` switch over the shared RPD enum (`opcode_params.h:
17–26`): PERCENT (`HandlePercentageDamage :958–968` pool on `fx._poisonPool`,
per-second decrement-before-damage, spent pool → `FX_RESULT.REMOVE` ≡
upstream `FX_ABORT` tombstone `:1961` + `EffectQueue.cpp:1256–1261`),
POINTS/SECONDS/ROUNDS/TURNS, SNAKE (no damage — `IE_HELD` + `STATE_HELPLESS`
refresh), RPD_7 (p3-seconds interval), ENVENOM (direct `NewStat(CON, p1)` +
self-removal); the cadence is the §6 `adjustedTimeStep` (haste ÷2, slow ×2)
but the gate is modulo — `GameTime % interval == 0` (`:2018–2021`), so a
poison cast on a boundary ticks on the first apply (unlike regen's +1-drift
clock) and `tmp == 0` damages every pass (`:2019`). The dedupe quirk
(`:1930–1939` — `CountEffects` with P1/P2 wildcards + non-empty-resource
filter vs. the **opcode-only** `GetEffectOrder`) is ported verbatim and
locked by synthetic tests (`poison.test.js`). `fxCurePoisonedState` (op 11:
`BASE_STATE_CURE` + tombstone all op-25, returns NOT_APPLIED) and
`fxPoisonResistanceModifier` (op 173: `NewStat(IE_RESISTPOISON 74, p1, p2)`)
close the triangle; damage rides `damageActor`'s dmginfo reduction (round
45). Disc census: the demo KEY indexes zero ITM/SPL/EFF; opcode 173 exists
exactly three times — vampreg*/ITM equipping blocks at p1=100 — proven
equip→immunity end-to-end from disc bytes (`poison-real-disc.test.js`);
opcodes 25/11 have zero demo users, so the tick law is synthetic-record
proven (`specs/equipment-effects.md` §11). Next in this vein: sleep-on-fists,
invisible-attacker DEX-loss, LuckyRoll full, WEAPON_BYPASS (AC decomposition).

Landed (round 52): **regeneration completed — all RPD modes + GetAdjustedTime +
the CON limb** — `fxRegeneration` now carries the whole
`FXOpcodes.cpp:3478–3535` switch: SECONDS (`p1`-s interval, `p3||1` HP),
POINTS (`p1` HP/s), PERCENT (self-converts to `maxHP×p1/100` spread over its
duration on first apply — integer division, `:958–966`), ROUNDS/TURNS (`p1 ×
round_sec 6` / `× rounds_per_turn 10` = 60 s, Interface.cpp:903–906) and the
`p3||1`/s default. GemRB's enum is law (SECONDS = 3, not IESDP's 0) and the
EE ROUNDS rewrite is dead BG2 data (`EnhancedEffects = 0`). The clock obeys
upstream's strict `Parameter5 >= gameTime` guard — first heal one tick past
the set clock, +1 drift per heal (the real-disc vampreg test re-times to
1030-silent/1031-heal) — and the `p4||1`-s cadence base passes through
`adjustedTimeStep` (GetAdjustedTime `Actor.cpp:11699–11709`: haste ÷2
truncated, slow ×2 — the haste-matches-on-_Parameter1_ quirk ported as-is).
`map.js` also gained `applyConRegen` before the haste APR tail: the
`Actor.cpp:3117–3125` InitStats limb — +1 HP on `GameTime % (hpconbon col3 ×
tps) == 0`, not rest-only; hpconbon.2da is absent from the demo so the
lazy loader (`ability-bonuses.js` `ensureHpConMod`) misses silently and the
limb is synthetic-table proven. Tests: +5 net (mode matrix, haste/slow
cadence, CON tick), one obsolete NOT_APPLIED test retired.
Landed (round 51): **haste APR consumed at the recompute-pass tail** —
`map.js` `refreshActorEffects` is now the single per-actor recompute
bracket (reset → refresh → endPass, then the `Actor::RefreshEffects` tail
block :2837–2855: `STATE_HASTED` guard, signed `IE_IMPROVEDHASTE` rank
scales the doubled APR — ×2 / `+= 2 - apr%2` round-to-even / odd-only weak
flavor — with an unclamped direct slot write (`StatTable.setModifiedRaw`),
"possibly exceeding the limit of 5"); `attacksPerRound` keeps reading the
plain slot. The four hand-copied test brackets call the shared pass; five
tests cover the rank branches, expiry, and the clamp-bypass pin 6 → 12 >
max 10.
Landed (round 50): **MC_LARGE_CREATURE alternative damage dice** — a
weapon extended header with AltDiceSides swaps its damage dice to
AltDiceThrown × AltDiceSides against targets whose IE_MC_FLAGS (slot 215,
ie_stats.h:514) carry MC_LARGE_CREATURE (0x2000, :191), and only the
weapon's own DamageBonus is exchanged for AltDamageBonus
(Actor.cpp:7548–7558). The CRE flags dword seeds the slot at ARE boot via
seedBase, mirroring the raw import read (CreImporter.cpp:829). Upstream's
"unused, but working" comment is wrong for BG2: the disc probe found ten
alt-bearing headers (all d6 — the nine 0d6 drow blades land in LuckyRoll's
dice<1 short-circuit, zero dice, max(bonus,1); MORSWORD alone 5d6) and two
wielders in placed areas (SWSHAMAN/AR0404, FIRKRA02/AR1203); SAHZOMB
(flags 0xffffffff) is the only flagged CRE, set-spawned so no demo boot
exercises the swap end-to-end. LuckyRoll kept as a dice-helper deviation
(per-die IE_LUCK clamp; damage rolls pass LR_DAMAGELUCK without
LR_CRITICAL; upstream rolls damage before the hit check — RNG-stream
divergence). (specs/stat-mods.md)
Landed (round 49): **Immobile/sleep auto-hit** — the hit chain is a
precedence ladder (Actor.cpp:7563–7574): critical, then
Immobile()/STATE_SLEEP auto-hit — which runs BEFORE the natural-1 limb, so
even a nat 1 lands on a sleeper — then the strict threshold.
combat.js `immobileTarget()` reads the Immobile fields (HELD 58 /
CASTERHOLD 70 effect stacks, STATE_STILL = stun|freeze|petrify,
ie_stats.h:132) plus STATE_SLEEP; time-stop unmodelled. New STATE_*
exports + STAT.HELD/CASTERHOLD slots; disc asserts everyone boots mobile
and awake. (specs/stat-mods.md)
Landed (round 48): **strmod DAMAGE row** — round 47's tables gained their
other melee consumer. `Actor::WeaponDamageBonus` (`Actor.cpp:7675–7689`,
`damage +=` inside the `PerformAttack` roll at `:9669`) adds
`GetStrengthBonus(1, …)` — the DAMAGE column of the same `strmod`/
`strmodex` arrays — under a **different** header gate than the hit row:
raw `IE_ITEM_USESTRENGTH|IE_ITEM_USESTRENGTH_DMG` (`Item.h:55/57` →
`Inventory.cpp:1527/1528`, bits 0x01|0x04) vs the hit gate's 0x01|0x08,
so a `USESTRENGTH_HIT`-only weapon hits harder but not deeper — two
masks (`WEAPON_USESTRENGTH_HIT_FLAGS` / `_DMG_FLAGS`) kept apart
deliberately. The value ADDS (damage form — no negation; the `:7213`
sign law is per-consumer), lands inside the min-1 damage floor, and
shares one `abilityRowBonus` helper with the hit row. IWD2 `third`
branch (150 % two-handed / 50 % off-hand, `:7679–7684`) unreachable on
BG2. Disc DAMAGE pins: 18→+2, 19→+7; strmodex ex50→+1, ex100→+4. Law
doc: `specs/stat-mods.md` "The STR ability rows". Tests: +1 combat
(all four flag combinations) +4 disc column-1 assertions.

Landed (round 47): **STR→THAC0 ability row** — strength reaches the hit
check through the weapon's own header flags. Melee consults it only when
the ITM extended header carries `IE_ITEM_USESTRENGTH` / EE
`IE_ITEM_USESTRENGTH_HIT` (`Item.h:55/58`, → `WEAPON_USESTRENGTH(_HIT)`
`Inventory.cpp:1527/1529`), then reads `GetStrengthBonus(0, IE_STR,
IE_STREXTRA)` (`Actor.cpp:7168–7172`): score clamped to `MaximumAbility`
(BG2: 25 — `Interface.cpp:1581`; the thieving port's 18 default was wrong
and now matches), `strmodex` consulted only at score exactly 18, tables
flat column-major per `ReadAbilityTable` (`Interface.cpp:140–162`, whose
fix hack duplicates row 0 into slot `fix`). Upstream negates the result
(`:7213`), so the THAC0 threshold loses the positive value. The law moved
to shared home `sim/ability-bonuses.js` (thieving's open-doors column 2
imports it now). The round's real catch was a **dead law**: the dagger/
shortsword finesse XOR (`ITMImporter.cpp:301`) feeds a DEX branch gated on
`HasFeat(WeaponFinesse)` (`Actor.cpp:7176`), which reads `IE_FEATS1..3` —
IWD2-only CRE fields (`CREImporter.cpp:1521–1524`) — so it never fires on
BG2 and no DEX code was ported. Boot exposes the header `rechargeFlags`
(AR0702: AMWYVERN/GERETH `USESTRENGTH`, BRELM/STEALGRD `USESTRENGTH|
BREAKABLE`) and `ensureStrMods` loads the tables lazily beside
`ensureDmgInfo`. Law doc: `specs/stat-mods.md` "The STR→THAC0 ability
row". Tests: +5 synthetic +2 disc +2 combat.

Landed (round 46): **CRE AC-mod seeding** — the four damage-type AC
mod stats learned they have a second writer. The BG2 CRE importer fills
`IE_ACCRUSHINGMOD/ACMISSILEMOD/ACPIERCINGMOD/ACSLASHINGMOD` directly from
four consecutive `ieWordSigned` words after the AC words
(`CREImporter.cpp:1294–1299`, file order crushing/missile/piercing/
slashing); ARE boot now seeds those slots with the raw `StatTable.seedBase`
import write, joining the round-43 `GetDefense` per-weapon-damage-type
consumer. Disc facts: 99/3,155 CREs non-zero; only placed one in the demo
is AR0702's AMWYVERN (missile −2) — the disc test pin, with its street
mates asserting 0. Bonus law: the importer skips the natural-AC word and
gives the _effective_ word to `AC.SetNatural` (`:1290–1293`), matching our
`STAT.AC = effectiveAc` seed. Law doc: `specs/equipment-effects.md` §5.

Landed (round 45): **THAC0/APR parity** — two boundary laws in the melee
core. The hit check is **strict** `>`: under BG2's `ReverseToHit`
(`Actor.cpp:122`, `:1673`) `PerformAttack` succeeds on `roll + defense >
tohit` (`:7565–7574`), so an exact-threshold d20 now misses (two fixed-d20
unit tests shifted one roll accordingly; disc combat had no boundary
coincidences). And the CRE APR byte @0x53 is folded at import — `byte×2;

> 10 → −11; (ieByte)` (`CREImporter.cpp:1302–1305`) — with `InitRound`swinging`(S + secondround) >> 1` and skipping the min-1 floor for true
zero-APR creatures (`:6814–6849`; 4 rats on the disc, 352/3155 CREs need
the fold). Both bytes decode signed (`ieByteSigned`), area-boot applies the
fold into `numAttacks`+`STAT.APR`, and the pure `attacksPerRound()`runs
the InitRound math with the`secondRound`toggle on the attacker.
Deviations: toggle flips per`attackPass`; haste/monk/dual-wield deltas
unported. Law doc: `specs/stat-mods.md` "ReverseToHit and the THAC0/APR
> import". Tests: +35 unit lines incl. a pure law table (steady/alternating/
> zero-exempt) +2 disc pins (mephit folded 4, RIBALD raw 5/3).

Selection principle: **the sim must reach "an actor walks, sees, casts,
dies, and the game can save/load around it" with zero rendering, zero
audio, zero Python GUI.** Everything else is a mock that records calls.

## 1. Phase order

| #   | Deliverable                                                                         | Spec                                         | Mocks used                                                                           | Proof                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ARE entity decode (`parseAREEntities`) + entity overlay in the web viewer ✅        | [are-entities.md](./specs/are-entities.md)   | none (pure decode)                                                                   | golden offsets on AR0601/AR0500; synthetic ARE writer round-trip                                                                          |
| 2   | CRE V1.0/V1.1 codec (stats, items, effects, script slots) ✅                        | [cre-format.md](./specs/cre-format.md)       | none                                                                                 | round-trip on real CREs from demo BIFs; field spot-checks vs IESDP                                                                        |
| 3   | Tick loop + World/Game/Map skeletons, `advanceTicks(n)`, freeze/pause ref-count ✅  | [tick-loop.md](./specs/tick-loop.md)         | renderer (no-op), audio (recorder), GUI (event queue)                                | clock math unit tests; determinism trace (two runs identical)                                                                             |
| 4   | Searchmap + A* + DoStep/ScaleDeltas movement ✅                                     | movement-pathfinding.md                      | door _state_ kept but door _scripts_ stubbed; bump/backoff = hold + 15-tick re-issue | maze fixtures; golden DoStep traces (BG2 rate-15, sub-pixel, diagonal)                                                                    |
| 5   | BCS subset: parse → slots → staggered TickScripting → action queue with ~30 actions | bcs-interpreter.md                           | unimplemented triggers/actions = logged stubs with allowlist                         | CI: every trigger/action id in demo BCS files resolves or is allowlisted; scripted scenarios (guard chases intruder) as integration tests |
| 6   | EffectQueue + RefreshEffects + ~25 opcodes; ITM/SPL decode                          | effects.md                                   | remaining opcodes = allowlisted no-ops                                               | golden stat snapshots; delayed-mode transitions; dispel tests                                                                             |
| 7   | Combat & projectiles subset (melee swing, one projectile spell end-to-end)          | effects.md §4 + Projectile facts in overview | GUI targeting click → direct `CastSpell()` call in harness                           | `Magic Missile` hits scripted dummy: HP change + trace                                                                                    |
| 8   | Dialog: DLG decode → DialogHandler state machine → JS overlay                       | dialog.md                                    | TextArea → DOM overlay (web) / headless driver (node)                                | scripted conversation changes journal/globals; external-link retarget test                                                                |
| 9   | Save/load: SAV archive, GAM, area swap-out round-trip                               | savegame.md                                  | BMP preview (skip), stores (no-op)                                                   | synthetic Game → save → load → deep-equal; swap-out idempotence                                                                           |
| 10  | Rest-time pass, spawn reactivation, day/night swap                                  | tick-loop.md §spawns, are-entities.md §3.9   | none left                                                                            | scripted rest interrupted by spawn (fixture area)                                                                                         |

Each phase's tests are listed at the bottom of its spec — the specs _are_
the test plans; this table only sequences them.

## 2. Mock table (less-important subsystems)

| Subsystem                 | GemRB has                              | Mock for phases 1–10                                                                                                            |
| ------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Video/OpenGL renderer     | full SDL/OpenGL pipeline               | **none** — headless sim; `apps/web` viewer reads state, never writes it                                                         |
| Audio (OpenAL)            | positional mixer                       | `packages/sim/src/adapters/audio-recorder.js` — collects `{resref, pos, channel}` events, assertible in tests                   |
| GUIScript (Python)        | embedded interpreter + 100s of scripts | JS event bus: `dialog:open`, `gui:button`; the web overlay implements the handful we need; scripts' logic lives in sim, not GUI |
| Movie/AVI, MVE audio      | cutscene players                       | skipped; `PlayMovie` action = allowlogged stub                                                                                  |
| Pathfinding worker thread | async queue                            | sync A* (see movement spec); Web Worker later behind same interface if needed                                                   |
| BMPWriter portraits       | save previews                          | omitted in saves (GAM/SAV carry everything playable)                                                                            |
| Plugins/loader            | runtime dlopen-ish                     | plain ES imports + object-map opcode/action tables                                                                              |
| Steam/cloud, ini config   | platform glue                          | `SaveWriter`/`SaveReader` interfaces; node-fs + memory adapters only                                                            |

The rule that keeps mocks honest: **a mock records and never decides.**
If a mocked subsystem can change sim state, it's not a mock anymore and
must move up the phase table.

## 3. Cross-cutting test strategy

1. **Golden fixtures** (committed, synthetic, generated by repo
   scripts): tiny KEY/BIF wrappers around hand-built ARE/CRE/BCS/SPL
   files — deterministic, reviewable, no game data in git.
2. **Real-disc checks** (run only when `_blobs_/bg2-demo` present,
   `GRB_TEST_DATA=1`): stride/count assertions on AR0601, AR0500,
   real CREs, real BCS compile-whole-file tests.
3. **Differential traces vs GemRB** (phase 5+): run the _same_ scripted
   scenario under a stock GemRB build with `DEBUG` pathfinder/script logs
   (manual, out-of-band), diff tick-by-tick actor positions/decisions.
   We keep expected traces as fixtures; GemRB itself never enters the
   test harness.
4. **Determinism fuzz**: seeded splitmix64 injected everywhere RNG is
   touched; any `Math.random`/`Date.now` in `packages/sim` fails lint —
   same-seed reruns must match byte-for-byte on state dumps.
5. **Property tests** for pure math: ScaleDeltas, A* never crosses
   IMPASSABLE, explored-bitmap round-trip, fx record offsets.

## 4. Definition of "engine core done" (exit criteria for this plan)

A scripted, headless scenario — party enters `AR0601` (Waukeen's
Promenade), an actor runs a real BCS script, walks a path, a hostile
action starts dialog, a spell with a projectile damages and applies an
effect, the game saves, reloads, and the world continues — with **all**
assertions above green on Node 20+ and the web build merely watching the
same state. That is the moment this becomes "an engine capable of
running old classics", and everything after is breadth (opcodes, GUI
coverage, other engines' variants), not architecture.

## 5. Deferred (deliberately)

PixiJS renderer swap (Canvas2D viewer suffices until sprites/animations),
combat rules depth (critical hits, THAC0 tables beyond the subset),
stores, worldmap travel, PST/IWD format drift, WASM acceleration (only
if A*/effects profiling demands it), multiplayer.
