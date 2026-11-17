# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) preserve the earlier
entries, dates and headings. Append new decisions at the end of this file.
Record the reason and authority for each decision. Put behavioral detail in
[engine specs](specs/) and use [port status](port-status.md) for progress.
When this log grows past ~500–700 lines, archive the older entries verbatim
into `archive/` (owner directive, round 864) — never edit past entries.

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

## 2026-11-16 — round 894: IWD2 Shroud of Flame (spell-state variant)

Ported fx_shroud_of_flame2 (cease on dead/petrified/frozen; gate on SS_FLAMESHROUD; set
the shroud extended state + a red color mod; on each round boundary cast the fire-damage
spell — Resource or the default effsof1 — and Resource2 or the default effsof2 on the
target), registered ShroudOfFlame2 (0x116). Both ShroudOfFlame and ShroudOfFlame2 carry
the 0x116 annotation in the source; the registry stores descriptors by name and
effects.ids determines the opcode→handler binding, so both coexist. Dug resref_sof1 =
"effsof1" / resref_sof2 = "effsof2" (IWDOpcodes.cpp:1463–1464). Sanity-checked the
first-apply casts, custom resources, dead/already-set/off-tick branches. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 895: IWD2 Rod of Smithing

Ported fx_rod_of_smithing (roll 1d100 < 5 as the five-percent gate; vs golems
(CheckIWDTargeting type 27) that means instant death — a Death effect Parameter2 8 —
else 1d8+3 blunt damage; vs outsiders (type 92) the five-percent branch deals 8d3;
otherwise nothing), registered RodOfSmithing (0x123). Dug fx_death_ref = "Death"
(opcode 0xd). Sanity-checked the golem death/damage, outsider damage, and the
no-five-percent / neither-target no-effect branches. Unverified. Totals: unit
3171/3240/0.

## 2026-11-16 — round 896: IWD2 Mace of Disruption

Ported fx_mace_of_disruption (the race/level chance table: tanari (race 164) 5%;
ghoul/skeleton/undead (108/115/167) by level — 100% at 1–4, 95/80/65/50/35% stepping
down to 20% above level 10; on a successful 1d100 roll apply an IWDVisualSpellHit and a
Death effect, both Parameter2 8 / FX_TARGET_PRESET / the effect's Power), registered
MaceOfDisruption (0x11c). Dug fx_iwd_visual_spell_hit_ref = "IWDVisualSpellHit"
(opcode 0xe9). Sanity-checked the undead level chances, tanari, other-race miss, and
the default high-level chance. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 897: IWD2 Harpy Wail

Ported fx_harpy_wail (default the spell to SPIN166 and the sound to EFF_P111; cease on
dead/petrified/frozen; play the wail sound at the target's position — the
AudioPreset::Spatial / SFXChannel::Monster playback is behind a new ctx.playSound seam —
then cast the spell on every other actor within personal distance 300, the gaze
pattern), registered HarpyWail (0x126). Sanity-checked the resource/sound defaults,
custom resources, near-only targeting, and the dead no-sound/no-cast branch. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 898: IWD2 Summon Pomab

Ported fx_summon_pomab (load the "pomab" 2DA — or Resource as a gemrb extension; row
count minus one must be ≥ 2; pick a random row via RAND(0, cnt−1), rendered as
roll(1, cnt, −1); read the two creature resrefs from row 0 and summon, at each listed
(x, y) position, resrefs[real != i] with EAM_DEFAULT), registered SummonPomab (0x106).
Added a ctx.loadTable seam; the engine Table already supports the numeric-index
queryField/queryFieldSigned/getRowCount API. Sanity-checked the real-index creature
swap, positions, eamod, and the no-target/no-area/no-table/short-table branches.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 899: IWD2/HOW Call Lightning

Ported fx_call_lightning (cease on dead targets; ret = NOT_APPLIED when Parameter1 ≤ 1;
set DELAY_PERMANENT timing and Duration = time + 10 rounds, decrement Parameter1; strike
a random seen enemy via Map.getRandomEnemySeen — the resource spell in IWD2 style, or
electricity dice damage in HOW style; show LightningDissipate when no victim is seen),
registered CallLightning (0x449). Added a ctx.displayConstantStringName seam.
Sanity-checked the resource/dice branches, timing/charge decrement, no-victim dissipate,
last-charge ret, dead, and no-map. Unverified.

Gate note: one GRB_TEST_DATA run again showed the transient assertion failure first seen
in r887; it did not reproduce across four re-runs. Still unrelated to these ports
(buildIwdOpcodes is not wired into the sim; batch58 is deterministic) — pre-existing
real-data flakiness, name not yet captured. Totals: unit 3171/3240/0.

## 2026-11-16 — round 900: IWD2 Day Blindness

Ported fx_day_blindness (no effect without an area, in an extended-night area
(AreaType & (AT_OUTDOOR|AT_DAYNIGHT|AT_EXTENDED_NIGHT)) == AT_EXTENDED_NIGHT, or at
night; gate on SS_DAYBLINDNESS; the race hack via CheckIWDTargeting — dark elf (82)
penalty 1, duergar (84) penalty 2, other races keep the spell state but take nothing;
then the dayblindness icon, −penalty to all saves and to hit, and −penalty to every
skill stat via getSkillStat), registered DayBlindness (0x435). Added the
AT_OUTDOOR(1)/AT_DAYNIGHT(2)/AT_EXTENDED_NIGHT(0x40) MapEnv constants (Map.h:69–75).
Sanity-checked the elf/duergar penalties, other-race no-op, and the
extended-night/night/already-set/no-map gates. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 901: IWD2 Soul Eater

Ported fx_soul_eater (if the target bears the eye-of-spirit extended state, dispel it —
removeAllEffects("EyeOfTheSpirit"), removeSpell(SevenEyes[4]), clear the base bit — and
ABORT; otherwise deal Parameter1 soul damage, rolling 3d8 when it is 0; when the target
really died (IF.REALLYDIED) summon the "souleatr" 2DA creature at the effect position
and grant the caster — when the owner is an Actor — +1 strength/dexterity/constitution
for one turn), registered SoulEater (0x115, EFFECT_FLAGS.NO_LEVEL_CHECK). Imported
Actor/IF/EFFECT_FLAGS and added a ctx.turnSec seam (default 60). Dug EYE_SPIRIT = 4 and
fx_eye_spirit_ref = "EyeOfTheSpirit". Sanity-checked the eye dispel/abort, the kill
summon + three bonuses, the no-kill dice branch, and the non-Actor-owner no-bonus case.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 902: IWD2/HOW Cloak of Fear

Ported fx_cloak_of_fear (cease on dead/petrified/frozen or a zero charge count; dispel
the eye-of-mind extended state and ABORT if present; set DELAY_PERMANENT timing with
Duration = time + 3 defaultTicksPerSec and decrement the charge; IWD2 style casts the
resource spell on the target, HOW style applies an UmberHulkGaze effect for every other
actor within personal distance 20 — upstream applies that effect to the target itself,
not the victim, kept verbatim as a quirk), registered CloakOfFear (0x109). Sanity-checked
the resource/gaze branches, timing/charge, dead/zero-count/eye-mind/no-area gates.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 903: IWD2 EffectsOnStruck

Ported fx_effects_on_struck (a simpler CastSpellOnCondition: resolve the last hitter via
map.getActorByGlobalID(objects.LastHitter); when a hitby trigger matches
(getMatchingTrigger(TRIGGER.hitby, TEF_PROCESSED_EFFECTS)) and the spell's casting
distance is non-zero and the hitter is within it, cast the resource spell back at the
hitter), registered EffectsOnStruck (0x429). Imported TRIGGER/TEF_PROCESSED_EFFECTS and
added a ctx.getSpellDistance seam. Sanity-checked the in-range cast and the
out-of-range/zero-distance/no-trigger/no-actor/no-map no-cast branches. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 904: IWD2 Animal Rage

Ported fx_animal_rage (Parameter2 set → only the SS_ANIMALRAGE spell state + animal-rage
extended state; otherwise the dead/petrified/frozen gate, skip if already berserking
(IE_BERSERKSTAGE1), set IE_CHECKFORBERSERK = 1, and on the 6-tick boundary with no
current target build an EA_ENEMY/EA_ALLY object trigger by the target's EA alignment and
SeeCore the nearest enemy, then FaceTarget the LastSeen actor), registered AnimalRage
(0x117). Added a ctx.seeCore seam (the GSUtils.seeCore perception core needs the
GameScript runtime). Sanity-checked the spell-state mode, the rage see/face + berserk
flag, and the dead/berserking/off-tick/last-target/no-see branches. Unverified. Totals:
unit 3171/3240/0.

## 2026-11-16 — round 905: IWD2 Cleave

Ported fx_cleave (dormant after first apply; SeeCore the closest living enemy via the
EA_ENEMY/EA_ALLY object trigger; when it is within the weapon's personal range, reset
attackcount to Parameter1 and the attack timers, FaceTarget it, copy LastSeen into
LastTarget/LastTargetPersistent, PerformAttack, and emit the ROLL20 feedback with the
max to-hit bonus under a temporary EnableRollFeedback dictionary toggle), registered
Cleave (0x442). Imported withinPersonalRange/ieStrRef and added
getDictionaryValue/setDictionaryValue/displayRollStringName seams. Sanity-checked the
cleave retarget/attack/feedback and the dormant/no-map/no-see/out-of-range branches
(the range check needs real Point positions — angleFromPoints dispatches on `instanceof
Point`). Dug Control2 = fx_control (0x412) and ControlUndead2 = fx_control_undead (0x425)
aliases. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 906: IWD2 Control Undead

Ported fx_control_undead (blood-rage and protection-from-evil spell states grant charm
immunity; the Parameter1 general-type gate; eye-of-mind dispel/abort; resolve the
caster's EA alignment to decide enemy/ally; on first apply the five Parameter2 modes —
charmed neutral/hostile, cleric-controlled, hostile-controlled, turn-undead — with the
Charmed/Controlled feedback, EA base changes, SS_DOMINATION and morale reset; then set
STATE_CHARMED and the EA via STAT_SET_PCF = setStat(stat, value, 1)), registered
ControlUndead (0x107) and the ControlUndead2 alias (0x425). Sanity-checked all five
modes, the enemy/ally EA outcome, and the immunity/general/eye-mind gates. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 907: IWD2 Control (charm)

Ported fx_control (protection-from-evil deflects via fxqueue.hasEffect; the slippery-mind
feat arms a one-round delayed saving throw on first apply, resolved on a later tick;
resolve the caster's EA alignment for enemy/ally; first-apply feedback Charmed /
DireCharmed / Controlled by Parameter2; set STATE_CHARMED and the EA via STAT_SET),
registered Control2 (0x412). Sanity-checked the three feedback modes, the prot-from-evil
deflection, and the slippery-mind timer/save-success/save-fail paths. Unverified. Totals:
unit 3171/3240/0.

## 2026-11-16 — readiness reports: count all unverified markers + compute structural LOC

Updated the readiness reporting (owner request). verify-status.mjs now counts BOTH
unchecked-marker spellings — the runtime warn "unverified, mechanically translated: X"
and the JSDoc comment "Unverified, mechanically translated." (owner r3) — so the
comment-marked ports from rounds 860–907 are included (previously only the 805
runtime-warn markers were counted). The structural LOC figure is now computed from the
ledger (same law as port-status "Realistic coverage") instead of the stale hardcoded
~83.6%. meta.round advanced 858→907. Current readiness: 1089 mechanical ports — 884
unchecked (81.2%), 95 reviewed (8.7%), 110 verified (10.1%), proven 205 (18.8%);
structural realistic coverage 89.7% LOC (10.3% remaining). The engine is NOT ready: the
unverified ports must be reviewed/test-pinned and their injected services wired. Also
archived rounds 824–893 (this log had grown to 1356 lines, past the r864 threshold).
Totals: unit 3171/3240/0.

## 2026-11-16 — OWNER PIVOT: make the game bootable (new active plan)

Owner redirected the goal: stop polishing the ledger for its own sake and get the game
**bootable** — read all files from a real game folder, render map/UI, take mouse input,
start gameplay. The mechanical copy continues but is now **ordered by what boot needs**.
Explicitly skipped for now: **movies** (entirely), **sounds** (no-op proxy seam now, must
be implementable later), and rare/high-level spells / non-essential gameplay. New active
plan: [boot-plan.md](boot-plan.md) (supersedes full-port-roadmap as the priority). Owner
authorized archiving the old web UI + plans as reference; the web-UI archive lands once
the new host foundation exists (so the build is never left without a host).

First wiring milestone — `packages/engine/src/boot.js` (new, platform-free): the ported
engine now **reads a real game folder**. `createResourceCache` bridges async file reads to
the engine's sync importers (prefetch + peek, the sim createTableLoader pattern);
`createGameDataServices` feeds GameData.loadTable/item/spell/store/effect/creature from the
cache; `bootEngine` assembles createGameSources (chitin.key + BIF + override/data +
unhardcoded) + GameData + Game + the injected platform proxies. Verified headlessly against
the BG2 demo disc: chitin.key indexed **31,024 resources / 111 BIFs**, mastarea 73 rows,
classes 22, itemtype/slottype 39; Game + GameData construct. Pinned by boot.test.js (4 mock

- 1 real-disc). Item/spell/store loaders currently return parsed objects; building full
  engine-class instances + the CRE→Actor importer, then Game/Map boot and rendering, are the
  next wiring steps. Totals: unit 3175/3245/0 (3245 with GRB_TEST_DATA).

## 2026-11-16 — boot wiring: Item importer (parsed ITM → engine Item)

Fixed the boot resource-cache parser invocation (core parsers take `{bytes,name}`;
parseEff takes `(bytes,name)`). ITMImporter.js was an 8-line stub despite the ledger's
"ported" mark — added `importItem(parsed)` building a faithful engine `Item` +
`ITMExtHeader` ability headers (ITMImporter.cpp GetItem/GetExtHeader field order, incl.
the MaxStackAmount 1→0 non-stack hack :171), wired into boot.js `loadItem`. The byte
decode stays in core parseItm; ability/equipping `Effect[]` and the header fields parseItm
does not read (usability bitmask, min abilities, lore, desc icon) keep defaults until the
full decode is wired. Verified vs the demo disc: SW1H01 → engine Item (strref 6646, type
20, price 25, weight 10, 1 ability, icon ISW1H01). Pinned by boot.test.js (mock + real).
Next boot-critical importer: CRE→Actor (spawn the party), then Spell/Store. Totals: unit
3176/3246/0 (3246 with GRB_TEST_DATA).

## 2026-11-16 — boot wiring: CRE→Actor importer (spawn-ready actors)

CREImporter.js was an 8-line stub; added `importCreature(parsed)` building a faithful
engine `Actor` — core BaseStats (abilities STR/STREXTRA/INT/WIS/DEX/CON/CHR, EA/general/
race/class/specific/sex/alignment/kit, HP/maxHP/level/morale/animation-id) per
CREImporter.cpp GetActor, base mirrored into Modified so getStat reads work pre-refresh;
carries portraits/dialog/scriptName/CRE scripts/xp/gold for the later wiring. Wired into
boot.js `loadCreature`. Byte decode stays in core parseCre; TLK name resolution,
inventory/spell memorization, and the CRE effect block are pending; actor position comes
from the ARE entity (Game::LoadArea), not the CRE. Verified vs the demo disc: IMOEN →
engine Actor (STR 12, DEX 10, HP 6/6, EA 128, animId 0x6310). Pinned by boot.test.js
(mock + real). Next: Game/Map boot (load starting area + place these actors), then render.
Totals: unit 3177/3247/0 (3247 with GRB_TEST_DATA).

## 2026-11-16 — boot wiring: Game/Map boot (load a real area + place actors)

AREImporter.js was an 8-line stub; added `importArea(record)` mounting a parsed ARE onto
a faithful engine `AreaMap` (area header via services.area/areaEntities; ARE-placed actors
resolved through GameData.getCreature and placed at their stub pos/orientation with
HomeLocation/dialog; entrances via AddEntranceToMap). Wired as the Game `services.loadMap`
seam; boot.js `cache.prefetchArea` pre-fetches the ARE + every actor CRE so importArea stays
sync (the async-file/sync-engine bridge again). Byte decode stays in core
parseAre/parseAreEntities. Doors/containers/info-point machinery, area animations, and the
WED tilemap/searchmap are the next boot steps (tileMap=null degrades fog/searchmap
gracefully). Verified vs the demo disc: **AR0601 → AreaMap with 9 actors placed** (matches
the real-disc ARE entity count), 1 entrance. Pinned by boot.test.js (mock + real). The
engine now boots a real area headlessly; next is the browser host + rendering. Totals:
unit 3178/3249/0 (3249 with GRB_TEST_DATA).

## 2026-11-16 — boot host: new browser host (apps/game) boots + draws a real area

Stood up the new engine-driven browser host `apps/game` (the old apps/web is kept until
this host reaches parity, then archived per the owner pivot). index.html + main.js: mount
a game folder (File System Access `showDirectoryPicker` → WebFilesystem, or `?game=<url>`
→ HttpFilesystem), `bootEngine` with the platform proxies (video/input/time + a **no-op
audio proxy** keeping the seam for later), load the starting area (`?area=`, default
AR0601) via cache.prefetchArea + game.getMap, then draw the area floor (core
composeAreaView ARE→WED→TIS RGBA canvas) through the **video proxy blit**, with actor
position markers until BAM sprites are wired. Added gameOptions() to build-web.mjs (builds
both hosts) and a `/boot` route + watch to dev-web.js. Verified: the dev server serves
/boot (200) + the bundle; headless boot+render gives AR0601 floor **2560×1920** RGBA +
searchmap + 9 actors. Pinned the render path in boot.test.js (real-disc). Movies skipped;
sound no-op. Next: actor BAM sprites, input→game-control, the tick/present loop, then
archive apps/web. Totals: unit 3178/3249/0 (3249 with GRB_TEST_DATA).

## 2026-11-16 — boot host: actor BAM sprites render in the area

Copied the browser-free sprite-resolution module to apps/game/sprites.js (avatar-table
ladder resolveActorBody, cycleForStance/bodyLayout stance-cycle selection, bodyPaletteFor
paperdoll palette, drawActorFrame) and added renderActors to the host: for each engine
Actor it resolves the body BAM from BaseStats[IE_ANIMATION_ID], parseBam (BAMCV1 inflate),
selects the READY stance cycle, decodes the frame to RGBA (decodeFrame + palette) and
draws it at the ARE position via drawActorFrame, with a red-dot fallback. Verified vs the
demo disc: **all 9 AR0601 actors decode sprites** (MEPAIR01→MIMPG1 37×51, etc.). Pinned the
decode path in boot.test.js (real-disc). The area now shows real creatures, not markers.
Next: input→game-control (select/move), the tick/present loop, then archive apps/web.
Totals: unit 3178/3249/0 (3249 with GRB_TEST_DATA).

## 2026-11-16 — playable: click-to-move works (CRE→speed→pathfind→DoStep)

Wired the full movement chain so a creature actually walks to a clicked point. Dug the
GemRB laws (all cited): the CRE importer now calls **InitStatsOnLoad** (CREImporter.cpp:929
→ Actor.cpp:6177), whose **SetAnimationID** derives the movement rate (Actor.cpp:403–428:
fallback 9 → `moverate.2da` per-animID override → WALK-cycle frame count) and then
**SetSpeed** (walkScale = 1500/rate for BG2). To make that run: boot provides a
**createCharAnimations** factory (CharAnimations.cpp ctor back-to-front avatar-row scan,
core avatar rows → engine AvatarStruct), the **selection-circle colors + EA ladder**
(RGBAColor.h:95–106, MAX_CIRCLE_SIZE=3 Interface.h:194) for SetCircleSize, and the
**creature inventory** created on the CRE path (Actor.cpp:267–270 value member;
ReadInventory CREImporter.cpp:1090 sizes 38+1 slots for V1_0) so SetupFist works. Vendored
**moverate.2da** for classic bg2 (Actor.cpp:410–418). Set **stepTime=566** (Interface.cpp:1558
gemrb.ini resources/StepTime, the DoStep per-step denominator Movable.cpp:499). The tick
loop must call **Game.updateScripts** (Scriptable.update bumps the Ticks counter DoStep
reads, Movable.cpp:329) — not Map.updateScripts alone. Host: searchmap composed before
getMap (Map.tileProps), initActors, click→pc.walkTo, 15Hz game.updateScripts+advanceTime
loop redraws cached sprites. Verified headless: AR0601 actor walks (975,814)→(1128,810)
reaching its destination; pinned in boot.test.js. Inventory stays an injectable seam
(`this.inventory ?? services.inventory`) — creating it in the Actor ctor broke 3 encumbrance
tests, so it is created in importCreature instead. Next: proper party/GAM load, selection +
GameControl input, then archive apps/web. Totals: unit 3178/3249/0 (3249 with GRB_TEST_DATA).

## 2026-11-16 — archive old web UI; from-zero server; startare; GemRB viewport rendering

Owner directive: archive the previous web UI + related tests/code and recreate the web
server from zero. Moved `apps/web` (Preact UI + harnesses + its tests), `e2e`, the old
`scripts/dev-web.js`/`build-web.mjs`/`esbuild-scss.mjs` and `playwright.config.js` into
`_archive_/` (gitignored + biome-excluded reference; still in git history). Removed the
now-unused deps (preact, sass, @playwright/test). Wrote **scripts/server.mjs** from zero:
serves `apps/game` at `/`, read-only `/game/**` mount (GRB_DEV_GAME) with case-insensitive
traversal-guarded resolution + the `/game/-/ls` listing endpoint HttpFilesystem.list needs,
esbuild watch + SSE live-reload; **scripts/build-web.mjs** rebuilt for `apps/game` only.
`npm run dev` → server.mjs. Verified in a real headless Chromium: boot + floor + sprites +
click-to-move all work over HTTP.

**Starting area from data, not hardcoded:** the demo `startare.2da` (a BIF resource,
Game.cpp:425 LoadTable("startare")) gives START_AREA=**AR0602**, START_XPOS=3666,
START_YPOS=2878 (Irenicus's dungeon, 4928×3584, 28 creatures) — the host reads it instead
of the old AR0601 hardcode. Fixed a browser-only sprite bug: ImageData needs a
Uint8ClampedArray (decodeFrame returns Uint8Array). Added click-to-select + click-to-move
(any creature; the selected one becomes the controllable party member).

**Viewport rendering (owner: render only what's in view, at location + zoom; check the
original):** dug the GemRB model into specs/rendering-order.md — viewport=Region(origin,
frame.size) (GameControl.cpp:101), DrawSelf→Map::DrawMap(viewport) (:577,:591), terrain
culled via TileMap::DrawOverlays(viewport) (Map.cpp:975), actors at Pos−viewport.origin
(Actor.cpp:8761), camera centers on the protagonist (GameControl.cpp:422–435). Host: the
composed floor is an offscreen source; the visible canvas is the window-sized viewport;
each frame clears then blits only the source rect (view.x,view.y,w/zoom,h/zoom) and draws
actors culled to the view under the zoom/−origin transform. Initial character location =
startare START_XPOS/YPOS, camera centered on it, zoom=1; wheel zoom (cursor-anchored),
right-drag/arrow pan, clamped to map bounds. Frame cleanup: full-viewport clear each frame
(no stale pixels) + ImageBitmap registry closed on area reload. Verified: viewport canvas
1280×851 (not the 4928×3584 map), camera (3026,2452.5) centered on (3666,2878), zoom 1→1.1
on wheel, golem walks. Test totals drop 3249→3223 (archived apps/web tests leave the suite).
Totals: unit 3152/3223/0 (3223 with GRB_TEST_DATA).

## 2026-11-16 — party control: multi-select + group movement

Extended the host from single-creature control to group control (the RTS party feel, a step
toward a real party): `selected` is now a Set — click selects, **shift-click** toggles/adds,
**left-drag box-select** picks every creature in the rect (drawn live in screen space), and
click-floor walks the whole group, spread on a ring so they don't stack on one cell. All
selected creatures are flagged InParty/Selected (the demo stand-in for party membership until
GAM/char-gen loads); selection circles draw for each. Left-drag is distinguished from a click
by a 6px threshold + a suppressClick flag so a box-drag doesn't also issue a move. Verified in
headless Chromium: shift-click selects 2 (InParty count 2), click-floor moves both (golem +
wolf each reach their spread destination). Note: the demo has no GAM/CHR party (empty
characters/, no saves) and its CREs are monsters/NPCs, so a real PC party still needs the
char-gen/GAM path — group control of area creatures is the interim playable model.
Totals: unit 3152/3223/0 (3223 with GRB_TEST_DATA).

## 2026-11-16 — real demo party: createPartyMember + avatar-law sprites

The player now controls actual characters, not just area creatures. Added
**bootEngine.createPartyMember({classId,level,sex,race,animId,hp,abilities,name})**: builds an
Actor on the same wired services as CRE import (circle colors/EA/createCharAnimations),
sets base stats + EA_PC + a 39-slot creature inventory, and runs InitStatsOnLoad so
SetAnimationID derives the movement rate (walkScale=166). The host spawns a **fighter/mage/
cleric** at the startare position, adds them with **addActor(pc,true)** (init=true sets the
actor's map — without it DoStep's getCurrentArea guard blocks movement), and selects them as
the initial party. Verified in headless Chromium: 3 PCs selected, click-floor moves all 3.
Pinned createPartyMember in boot.test.js (real-disc).

**Avatar-law sprite path:** human PC BAMs (CHMB1G1 etc.) have 99 cycles that defeat the
structural stance-block heuristic, so actorFrame now tries the **law path first** —
avatarStance(row, stance) + stanceAnimRef(row, st, orient) (CharAnimations GetAnimResRef)
gives the stance file + cycle (human READY = cycle 9) — and falls back to cycleForStance for
table-less creatures. This also lifted area-creature rendering from 15 to **31/31 sprites**.
Still a demo party (hand-set stats/abilities, no full char-gen rules, no inventory/spells);
the real char-gen/GAM load remains the follow-up. Totals: unit 3152/3224/0 (3224 with
GRB_TEST_DATA).

## 2026-11-16 — interactive area: doors/containers/info-points (hover + click)

Added the interactive-objects layer (rendering-order.md step 5, Map.cpp:1021 outlines): the
host builds interactives from area.entities — **21 doors, 42 containers, 38 info-points** in
AR0602 — and draws door outlines subtly + a gold highlight on the hovered object (ray-casting
point-in-polygon, bbox fallback for pile/vertex-less records). Hover sets a pointer cursor;
click takes priority over select/move: a **door toggles open/closed** (openPolygon/closedPolygon

- bbox swap), a container reports its item count, an info-point reports its destination.
  Verified in headless Chromium: DOOR01 click flips closed→open, all 101 objects registered,
  party movement unaffected. This is a host-side demo interaction — the faithful
  Door::SetDoorOpen state machine (specs/doors.md: triggers, searchmap repaint, unlock/pick) and
  the door tile-art open/close repaint (specs/doors.md §14 secondary-over-floor blit) are the
  next wiring steps. Totals: unit 3152/3224/0 (3224 with GRB_TEST_DATA).

## 2026-11-16 — doors really open/close: tile-art repaint + searchmap collision

Doors now both LOOK and BEHAVE open/closed. **Tile-art** (specs/doors.md §14): each ARE door
is matched to its WED doorArt by short name; the secondary (alternate-state) tile cells are
pre-rendered to a per-door offscreen canvas and blitted over the baked floor in drawWorld iff
`isOpen !== art.closed` — the documented GemRB law (floor bakes one state, secondary shows the
other). **Collision** (Door.cpp:57–63 ImpedeBlocks): on load and on every toggle, repaintDoor
clears the door bits (`& ~(DOOR_OPAQUE|DOOR_IMPASSABLE)`) on both open/closed impeded cell sets,
then stamps DOOR_IMPASSABLE on the active state's cells via tileProps.paintSearchMap. Verified
in headless Chromium: a still-closed door's impeded cell reads flags=33 (PASSABLE|DOOR_IMPASSABLE
→ blocks pathfinding), clicking it open clears to flags=1 (passable), and the door art canvas
renders. So the party can now walk through opened doors and is blocked by closed ones. The
full Door::SetDoorOpen trigger/unlock/pick limbs remain a later engine-wiring step.
Totals: unit 3152/3224/0 (3224 with GRB_TEST_DATA).

## 2026-11-16 — container loot + UI strategy: minimal temp harness now, real game UI later

**Container loot** (minimal DOM panel): clicking a container opens a panel listing its items
(the ARE item-table slice at itemIndex/itemCount, resref + charges); Take/Take-all imports the
ITM (cache.prefetchItem → gameData.getItem) and adds it to the first selected party member's
inventory, removing it from the container. Fixed a real bug: Inventory.addItem → calculateWeight
→ Weight_add reads `slot.Usages[0]`, but importItem returns a bare Item with no Usages/ItemResRef,
so it threw _after_ pushing (inventory grew, container never decremented). The host now sets the
instance fields (ItemResRef + Usages) before addItem. Verified: Chest 1 take → fighter inv 39→40,
container 6→5.

**UI strategy (owner decision):** keep a **super-minimal HTML/CSS/Preact temp UI** for now —
purely a test harness to exercise game mechanics/logic, as small and easy as possible. **Later,
port the real game UI** (its logic, look — CHU/BAM windows/controls/BAM fonts — and GUI scripts).
Confirmed the demo ships the CHU resources (GUIINV/GUIMG/GUIREC/GUILOAD load from the BIF) and the
GUI logic is largely ported (WindowManager/CHUImporter/controls/fonts), so the real UI is a future
milestone, not a blocker. This relaxes the old "chrome → DOM" law: DOM is the interim harness, the
faithful end-state is the real GUI. Recorded in AGENTS.md (rendering-split note) and boot-plan.md
(new "Current status", "UI strategy", "Next moves" sections). Next moves ordered: combat/interaction
loop → full char-gen/GAM party → real GUI milestone → render fidelity (depth sort/fog/walls) →
remaining importers + audio. Totals: unit 3152/3224/0 (3224 with GRB_TEST_DATA).

## 2026-11-16 — combat prerequisites: Table wrapper, slot config, weaponInfo, getItem

Wired the prerequisites so an equipped weapon resolves (attacks themselves are the next step):
(1) boot `GameData.loadTable` now returns the **engine Table wrapper** (`new Table(coreTable2da)`),
not the raw Table2da — engine subsystems need getRowCount/queryFieldUnsigned/findTableValue; this
unblocked **Game's SlotTable** (Interface.cpp:2730–2800) which now configures all 39 inventory
slots (SLOT_MELEE=35 etc.) from slottype.2da. (2) Actor ctor initializes **weaponInfo[2]**
(Actor.h:516 value member, WeaponInfo struct Actor.h:258–274). (3) actorServices supplies
**getItem** so Inventory.CacheWeaponInfo resolves the equipped item's resource. Verified headless:
fighter with SW1H01 in slot 35 → getWeapon returns the melee ext header (AttackType 1). Attacks do
not land yet: performAttack needs attacksperround from initRound (APR/proficiency computation) —
the next combat step. Updated the boot loadTable test to the wrapper API (getRowCount).
Totals: unit 3152/3224/0 (3224 with GRB_TEST_DATA).

## 2026-11-17 — round 920: combat lands — the game fights back (boot combat loop)

**The hit chain is live end-to-end.** A click on a hostile commands the selected PCs to
attack; swings roll THAC0 vs AC, damage flies as an attack projectile, creatures die and
finalize to STATE_DEAD, and enemies retaliate. Verified headlessly (boot-combat.test.js,
6 pins) and in headless Chromium (scripts/probe-boot-combat.mjs: boot → click-attack →
HP 28→24 → death → click-to-move still works).

Engine ports (all cited, all pinned):

- **PerformAttack tail** (Actor.cpp:7548–7666) replaced the unwired `resolveAttack` seam:
  damage dice (+ the unused 2E alt-dice-vs-large limb), `GetDefense` vs the roll under
  **ReverseToHit** (BG2=1, Actor.cpp:122/1673 — now a ctor init from the feature flag),
  the eye-sword guard (SevenEyes[1]=spin127, GameData.h:32 + opcode_params.h:69), the
  FT_TOHIT roll log, crit-miss threshold + ApplyCriticalEffect, ModifyWeaponDamage, and
  UseItem — which carries the Damage effect on the internal attack projectile.
- **Projectile travel + payload** (Projectile.cpp:215–338 Setup, 681–792 DoStep, 411–493
  Payload, 518–526 ApplyDefault): the pixel-path stepping (2× empirical slowdown kept),
  arrival → ProcessEffects split (PRESET/ORIGINAL ride the projectile queue) →
  AddAllEffects → fx_damage → Actor.damage. Raster/audio limbs stay host seams (rule 5).
- **check_type** (EffectQueue.cpp:774–949) — the immunity/bounce gauntlet was an unwired
  seam returning undefined→0, which silently "resisted" every projectile; now ported in
  full (level/source/projectile/school/sectype immunities, decrementing variants,
  spelltrap absorb, bounce redirect). CreateEffect gained the EffectRef& overload
  (:356–363, resolve-first) — useItem passes refs, not numbers.
- **Die** (Actor.cpp:5613–5752): REALLYDIED|JUSTDIED, DIE stance, GEN_DEAD, die/killed
  triggers, cure effects via ApplyEffect, ProcessKillXP, reputation mods, EXTRACOUNT.
  STATE_DEAD itself lands later in **CheckOnDeath** (:5839) once the dying stance
  sequences DIE→TWITCH — driven by UpdateDrawingState (Map.cpp:1051, the render pass);
  the host drives it for dead actors (interim: full animation playback is the
  render-fidelity milestone).
- **PROImporter**: the engine ProjectileMgr contract over the existing core parsePro
  decode (the r91 census had marked it ported, but only the core parser existed — the
  engine plugin + ProjectileServer wiring were missing). ProjectileServer now indexes
  projectl/gemprjtl and lazy-loads every named PRO from the cache.

Boot wiring (boot.js): OpcodeRegistry + buildFxOpcodes bound from effects.ids; per-actor
EffectQueue factory; **InitializeIEScript** from the game's IDS tables — the first real
caller of the ported script-table builder; attacks are commanded exactly like upstream
GameControl::TryToAttack (GameControl.cpp:1803–1807):
`textCompiler.generateActionDirect("NIDSpecial3()", target)` + `commandActor` → the
action queue → AttackCore (walk-into-range + PerformAttack). gametime.2da TimeStruct
(round 90 ticks, attack round 100); GlobalTimer drives the faithful tick order
(fog → effects → projectiles → advanceTime); TLK string cache bridges async dialog.tlk
to the sync getString seam; ApplyEffect/ApplyEffectQueue (Interface.cpp:3679–3719) with
the immunity/bounce redirect; map seams updateActorState (projectile launch at swing
frame 8) + checkOnDeath.

Bug fixes found by the end-to-end pin (each would have been silent in isolation):

- **SearchmapPoint ctor** only duck-typed `Point` instances — `setPos({x,y})` corrupted
  SMPos (object-as-coordinate) → NaN raycast → **infinite loop** in isVisibleLOS. Fixed
  the ctor to accept any point-like record + a non-finite guard in gridRayCast (port
  safety: the C++ walk on garbage is UB, here it must not hang the browser).
- **CREImporter voodoo ranges** (CREImporter.cpp:827–828) were unported — visual range 0
  clamped GetWeaponRange to 0, so attacks never fired. Now IE_VISUALRANGE=28/DIALOGRANGE=15.
- **useItem constants**: PSF_FLYING cleared bit 1 (SPARKS) instead of 2; PTF_TIMELESS set
  bit 1 (COLOUR) instead of 0x4000; `target.type` vs `Type` case; Item.getEffectBlock
  called `self.GetGlobalID`/`pro.SetEffects` (uppercase, non-existent). All fixed.
- **registerDefaultPCFs** now runs in the Actor ctor (upstream post_change_functions is a
  static table, Actor.cpp:1525) — pcf_hitpoint death routing was opt-in before.
- **getConHealAmount()** no-arg call from RefreshPCStats crashed (game param required) —
  defaults to the injected game with the upstream null guard.
- **checkAreaComment** guards an empty party (upstream Roll(1,0) asserts).

Host (apps/game): click-hostile attacks (interim for BG2's attack-button target mode),
game.joinParty for the demo PCs (the real roster, not a manual InParty flag), fighter
starts with SW1H01 equipped, combat log panel fed by eng.onDisplayString, HP bars over
selected/hit actors, stance-aware sprite cache (death/corpse poses re-decode), interim
creature AI (attacked hostiles retaliate via the same NIDSpecial3 command until BCS AI
is wired). The mid-flight Preact harness set is complete (sprites/icons/sound/combat/
inventory/dialog/charbuilder, .jsx entries + sibling HTML pages) and the web build is
green again. puppeteer-core added (dev) for the repeatable browser probe.

**Demo-data note:** the demo disc ships a custom dialog.tlk — the HCStrings strrefs
(175–178 etc.) resolve to demo dialog text, not the retail combat words; the engine
faithfully displays what the TLK gives (retail data shows the correct strings).

Next: BCS creature AI (the script runtime is now wired — readScriptStream + the area
script slots are the remaining seam), full char-gen/GAM party, then the real GUI
milestone and render fidelity (animation playback, depth sort, fog).
Totals: unit 3154/3230/0 (3230/3230 with GRB_TEST_DATA).

## 2026-11-17 — round 921: authored AI — BCS scripts, CRE combat stats & items live

**Creatures now run their authored scripts.** The mephit beside the party sees the PC
(`See(NearestEnemyOf(Myself))`), equips its creature weapon, and attacks — no host
command involved (pinned: boot-scripts.test.js, seed 123, first swing ~tick 33; browser
probe AI phase). The AR0602 opening-dungeon area script executes its authored actions
(211 in 300 ticks — including PlayDead on the PC, the authentic intro beat).

Wiring (the script pipeline itself was already ported — GameScript/ScriptRuntime/
ParseBCS/Matching/executeScript; this round connected it to real data):

- **BCS cache + readScriptStream** (boot.js): prefetchBcs/peekBcs; prefetchCreature now
  also fetches the CRE's five script resrefs and its items; prefetchArea fetches the
  area script + every placed actor's scripts. runtimeOptions.readScriptStream wraps the
  cached bytes in a MemoryStream for the sync CacheScript path (GameScript.cpp:1816).
- **CRE script slots** (CREImporter.cpp:1008–1012): override/class/race/general/default
  → SCR_* slots 0/4/5/6/7 via setScript (guarded on scriptRuntime).
- **ARE scripts** (AREImporter.cpp:1172–1176, 1507–1512): placed-actor script overrides
  (override/specifics/class/race/general/default → 0/2/4/5/6/7) and the area's own script
  in slot MAX_SCRIPTS-1 ("for some reason the area's script is run from the last slot").
- **CRE combat stats** (GetActorBG, CREImporter.cpp:1286–1335) — the missing block that
  made creatures harmless: natural AC → AC.SetNatural, AC mods, THAC0 byte → ToHit.SetBase
  (signed, raw), **APR byte ×2/>10→−11 fold** → IE_NUMBEROFATTACKS (InitRound halves it),
  signed saves/resists, skills, 20 proficiency bytes, turn-undead, tracking.
- **CRE items** (ReadInventory, CREImporter.cpp:1088–1145): 38 slot→item indices +
  equipped slot/header words; items land via QuerySlot(i+1) (the fist slot isn't saved);
  eqslot −1 → EquipBestWeapon(EQUIP_MELEE). The MEPFIR creature weapon now resolves a
  melee header; other creatures equip lazily on the first AttackCore pass (GetWeapon
  null → EquipBestWeapon, the upstream flow).
- **Fist/slot services**: querySlot/querySlotEffects from Game's SlotTable
  (Interface.cpp:2813–2850), fistStat = IE_CLASS (Interface.cpp:1530 BG2 default),
  FIST item + fistweap.2da prefetched at boot — SetupFist now lands the innate weapon
  in the real fist slot (10), not slot 0.
- **GameControl viewport stub** returns a real Region (tickScripting calls pointInside;
  the plain object crashed once scripts kept actors busy). Default "everything" region;
  eng.setViewportRegion lets the host sync its camera.

Host: the interim retaliate-AI now only orders **script-less** creatures — authored BCS
owns scripted ones. Combat tests detach the area/creature scripts for isolation (the
intro script PlayDeads the PC; the AI pins live in boot-scripts.test.js).

Demo-data note: several AR0602 creatures (DSTHIEF/SKELDED) ship with no scripts — the
area script drives them; the fallback AI covers the rest.
Totals: unit 3156/3235/0 (3235/3235 with GRB_TEST_DATA).

### Round 921 addendum — the demo intro is live content

With area scripts running, AR0602's authored intro now executes in the host: it
PlayDeads the party and **strips their equipment** (ActionOverride → DestroyItem on
the PCs — the demo starts the player captured). The boot-time convenience sword is
destroyed by design; the player loots it back (the container loot panel works). The
browser probe detaches the intro immediately after boot (and re-equips if a DestroyItem
pass already ran) so the mechanics phases stay deterministic; the creature-AI phase
keeps creature scripts intact. Dialog support (next boot step) is what the intro
expects for its full beat sequence.

## 2026-11-17 — round 922: dialog — Imoen talks, the journal fills, PLAYER1 gates

**Conversations work end-to-end.** Clicking a friendly/neutral creature (or a party
member) commands NIDSpecial1 (GameControl::TryToTalk, GameControl.cpp:1978–1990);
the ported DialogHandler runs the authored DLG tree; the DOM panel projects lines
and options; choices execute transition actions and journal entries; the talk ends
cleanly. Pinned on the real demo: Imoen's tree opens with trigger-filtered options
(3 of 5 pass), option 0 emits the reply + a journal entry + state 1, and the
textless-FINAL path opens the end window (boot-dialog.test.js, 3 pins).

Wiring:

- **DLG cache** (prefetchDlg/peekDlg) — fetched with the CRE (dialogResRef) and the
  ARE actor overrides; PLAYER1 prefetched at boot. loadDialog → importDialog
  (the ported DLGImporter compiles triggers/actions through the script runtime).
- **DialogHandler assembly** (boot.js): game/gameControl/runtime/journal/loadTable/
  dictionary/emit seams; runtime.dialogHandler back-linked after InitializeIEScript.
- **GameControl stub grew real dialogue flags** (setDialogueFlags with the full
  BitOp switch, inDialog, hasDialogParticipant, cutscene mode) — DialogHandler and
  beginDialog drive them; moveViewportTo stays a host-camera no-op seam.
- **The dialog pump** — HandleGUIBehaviour's dialog portion (Interface.cpp:1924–1955)
  ported as eng.updateDialogBehaviour(), called once per tick by the host: the
  DialogChoose variable (-3 noop / -2 close / -1 open / ≥0 option) drives
  dialogChoose; DF_OPENCONTINUEWINDOW/DF_OPENENDWINDOW become {type:"continue"/"end"}
  events (the GUI-script callbacks are presentation — the DOM panel is the interim
  GUI, per the UI strategy). Host responses: chooseDialogOption/continueDialog/
  closeDialogChoice write the variable (the GUIWORLD.py role).
- **tryToTalk** (eng API): the SEX_ILLUSION/puppet guards + SetModal(None) +
  setTarget hack + NIDSpecial1 command, verbatim from GameControl.cpp:1978–1990.
- **Demo PCs get DialogResRef "PLAYER1"** (GAM/char-gen supply the real one later).

Bug fix: **CRE/ARE importers set `actor.DialogResRef` — a field that doesn't exist
on the engine Scriptable** (upstream field is `Dialog`, Scriptable.h:256; getDialog
reads it). ReadDialog (CREImporter.cpp:802–810, "NONE"→empty) and the ARE override
(AREImporter.cpp:1170) now go through setDialog. Every creature's dialog was silent
before this.

**Parity finding — BG2 dialog does NOT freeze scripts.** gemrb.ini bg2
ForceDialogPause=0 → DLG Flags=1 (DLGImporter.cpp:46) → DialogHandler.cpp:123 skips
DF_FREEZE_SCRIPTS: time flows during conversation (you can be attacked mid-talk —
faithful BG2). IWD/BG1/PST set ForceDialogPause=1 and freeze. The pin asserts the
BG2 behavior.

PLAYER1 parity: the protagonist tree's top-level states are story-gated
(Global("SelfTalk","GLOBAL",1) etc.) — a fresh PC has nothing to say (NothingToSay
feedback, pinned); setting the global opens state 0. Demo AR0602 ships no
dialog-bearing creatures (Imoen is spawned by the intro flow / pinned via spawn).
Totals: unit 3156/3238/0 (3238/3238 with GRB_TEST_DATA).

## 2026-11-17 — round 923: rule-derived party — the chargen numeric laws land

**The demo party is no longer hand-set.** createPartyMember now builds PCs the way
the engine's chargen does: the **charbase.cre template** (CharGen.py:20
CreatePlayer("charbase") — THAC0 20 / saves 20) plus class/level/abilities, then
the ported numeric laws derive the real stats from the disc tables. Verified:
fighter L7 CON16 → THAC0 13, saves 10/12/11/12/13 (SAVEWAR), HP 84 (7×10 + warrior
CON 2×7), lore 7, APR 2, gold 5d4×10; mage L7 → THAC0 18, HP 28, lore 21; cleric
L7 → THAC0 16, HP 56 (boot-chargen.test.js, 4 pins).

New engine module **core/CharGen.js** (the GUI-script numeric laws, cited):

- **InitActorTables** (Actor.cpp:1977–2060, BG2 branch) — the r863 census's genuine
  gap: classes.2da + clastext.2da + xpcap.2da → levelStats / className2ID /
  multiclassIDs / maxLevelForHpRoll / classesiwd2 / xpCap. getClassLevel /
  GetFighterLevel / GetHpAdjustment all ride on it. **First-row-wins ID→name**:
  BARBARIAN shares FIGHTER's CLASSID 2 and must not shadow it (ClassText.FindValue
  semantics) — caught by the pin.
- **SetupSavingThrows / SetupThaco / SetupLore / SetupHP** (LUCommon.py:192–457):
  class save tables + racial (racedata SAVE) + class SAVEBONUS; thac0.2da
  [class][level+1] only-if-better; lore RATE × level; hpclass → per-class HP table
  summed over levels (BG2 default maximum rolls; the difficulty>=3 MIN_ROLL branch
  kept). Single-class focus; multi/dual limbs ported structurally, unexercised.
- **CharGenEnd.py OnLoad core** (:34–77): APR 2, zero HP, the four setups, class
  abilities, strtgold ROLLS/SIDES/MODIFIER×MULTIPLIER, EA_PC. Plus starting XP
  (GUICG2.py:154 clskills STARTXP).
- **ResolveClassAbilities** (GUICommon.py:137–157): clskills ABILITIES → applyClab
  (the r868 port). Demo CLAB tables are empty (****) — faithful no-op on the demo,
  live on retail data.
- **GetConstitutionBonus** (Interface.cpp:3996–4011): hpconbon column lookup; wired
  as the getConstitutionBonus service with statConHpNormal/Warrior, so
  GetHpAdjustment/RefreshHP give warriors their CON bonus (the class-level services
  getFighterLevel…getShamanLevel = getClassLevel(ISCLASS) are now wired too).

Wiring: clastext vendored from GemRB unhardcoded/bg2 (the demo lacks it; the
sanctioned engine-table exception, via scripts/vendor-unhardcoded.mjs allowlist) —
loadTable falls back to it like GemRB's lowest-priority mount (Interface.cpp:328–401).
Per-class save/HP/CLAB tables prefetched dynamically from classes/hpclass/clskills.
CHARBASE + the starting kit (SW1H01/LEAT01/POTN54, demo-verified resrefs — the CLAB
starting-items column is not on the demo; documented deviation, same kit as
sim/chargen.js) prefetched at boot; the kit is equipped via EquipBestWeapon.

**TLK creature names**: getLongName/getShortName now resolve the CRE long/short
strrefs through the host's prefetched string cache (getString seam); getDefaultName
added for the combat-feedback TARGETNAME token. The host prefetches every area
actor's name strrefs and the log/dialog panels use getName().

Bug fixes found by the pins: RAND(min,max) is uniform, not dice — chargen gold/HP
rolls now use a rollDice helper (GemRB.Roll semantics); Table mixed string-row +
numeric-column queries crash columnIndex — MIN_ROLL queried by name.
Totals: unit 3156/3242/0 (3242/3242 with GRB_TEST_DATA).

## 2026-11-17 — round 924: spellcasting — Magic Missile and Bless land, six latent bugs fixed

**The party casts spells.** The mage's Magic Missile damages a target through the
full authored chain (Spell action → castSpell → spellCast → projectile travel →
payload → fx_damage) and depletes a memorization; the cleric's Bless buffs the
party through an area projectile (+1 to hit, stable). Pinned on the real demo
disc (boot-spells.test.js, 4 pins) and in the browser probe (spells phase).

Wiring:

- **importSpell** (SPLImporter.cpp:90–220): parsed SPL → engine Spell/SPLExtHeader;
  the projectile-animation decrement ("0 and 1 are the same", :210–212), the
  splspec dead/area-target hack, casting-feature PRESET→SELF. **importFeature**
  (core/FeatureBlock.js) maps the embedded EFF V1 records shared by SPL/ITM;
  ITMImporter now fills ability features + equipping_features (both were deferred).
- **Spellbook per PC** + **setupSpellSlots** (LevelUp.py:565–591): wizard slots from
  clskills MAGESPELL (MXSPLWIZ), priest from CLERICSPELL (MXSPLPRS). Starting spells
  (demo-verified SPWI112/SPWI114 mage, SPPR101/SPPR103 cleric — the CLAB GA_ cells /
  priest auto-learn list are the upstream source; documented deviation like sim).
- **eng.castSpellCommand(caster, ref, target)** — the GUI's spell-target-mode role:
  Spell action with the numeric spell id (resolveSpellNumber) + a global-ID target
  placeholder (Spell's "Myself" default object would filter the target out).
- Services: getSpell (the svc default returns null — every cast aborted at canCast),
  displaymsg facade, makeQueue/applyEffectQueue/resolveEffect on actorServices
  (Spell.getEffectBlock gets the raw services, not itemServices),
  getProjectileByIndex on projectileServices (SecondaryTarget spawns children),
  createPCStats (RegisterFavourite), resetCleanup (below).
- Host: spell bar (usable memorized spells of the selected caster, TLK names) +
  click-to-cast target mode; probe spells phase.

**Six latent bugs the spell chain exposed (all fixed, all pre-existing):**

1. **EFFECT_DICED missing on Damage/MaximumHPModifier** (FXOpcodes.cpp:506–507/595):
   CheckLevel pre-rolls Parameter1 for diced effects (EffectQueue.cpp:696); without
   the flag, spell damage dice were never rolled (weapon damage worked only because
   PerformAttack pre-rolls into p1). Registered flags now match upstream.
2. **fx roll seams used uniform RAND, not dice Roll(dice,sides,add)** — with DICED
   wired, RAND(0,0,p1) zeroed weapon damage. Both fxctx/fxServices now use RNG.roll.
3. **resetCleanup unwired** (ResetStats, Actor.cpp:2669–2684): ToHit/AC boni,
   spellStates, projectileImmunity, PCStats.States must reset before effects
   re-apply each refresh — without it Bless's +1 accumulated every tick (THAC0
   drifted to -100). Now wired; the Bless pin asserts stability across refreshes.
4. **Point reference sharing**: LastTargetPos = target.Pos (and nextTarget's
   Destination) shared the live Point — ResetCastingState's invalidate() corrupted
   the target's actual position (fighter teleported to -1,-1; walk targets went
   haywire). Upstream Point assignment is a value copy; all four sites now copy.
5. **START_ACTIVE missing from the boot feature defaults** (bg2 gemrb.ini:155
   StartActive=1): spawned actors lacked IF.ACTIVE, so the cast visibility gate
   (Scriptable.cpp castSpell's target check) rejected every target. Also
   getNextExplosionState was missing the SecondaryTarget() call
   (Projectile.cpp:1757) — area projectiles never applied their effects.

6. **EffectQueue service loss in area projectiles**: SecondaryTarget/ProcessEffects
   built plain `new EffectQueue()` — upstream's default ctor binds the core
   singleton (opcode handlers, rolls, saves); the port's empty services made the
   child payload's applyEffect abort at getOpcodeDesc (area spells silently did
   nothing in the browser; headless only passed via a casting-feature side path).
   Both queues now carry the projectile's services.

Guards: initButtons/setActionButtonRow tolerate the demo's missing guibt.2da
(keep DefaultButtons). Known gap (deferred, pre-existing pathfinder edge):
touch-range approach (Cure Light Wounds, range 1ft) — FindPath returns empty when
the goal tile is blocked by the target even with minDistance; hostile projectile
and area spells are unaffected. Totals: unit 3156/3246/0 (3246/3246 with GRB_TEST_DATA).

## 2026-11-17 — round 925: touch spells — the "pathfinder edge" was a PersonalDistance overload bug

**Cure Light Wounds works.** Round 924 deferred touch-range casting as a
"pre-existing pathfinder edge" (FindPath returns empty for a target-blocked goal
even with minDistance). Digging into it this round showed the pathfinder is
faithful — the _spell_ was wrong: it demanded an approach it should never have
asked for.

**The bug**: `SpellCore` (and five sibling action cores) called the JS
`personalDistance(a, b)` — the **Point,Scriptable** overload (Core.cpp:45–56,
subtracts ONE circle) — with two scriptables. Upstream `PersonalDistance(tar,
Sender)` with `Scriptable*` args resolves to the **Scriptable,Scriptable**
overload (Core.cpp:84–98, subtracts BOTH circles). At 34px apart with circle
radius 4×DistanceFactor 4 = 16px each: upstream 34−16−16 = 2 ≤ the 1ft touch
range (16px) → cast from where you stand; the port computed 34−16 = 18 > 16 →
MoveNearerTo → a bogus approach → the action abandoned. Fixed six call sites in
ActionLinks.js to `personalDistanceScriptables`: SpellCore (:688), Interact
(:893), party item-give (:5161), plunder (:5270), marked-spell target validity
(:6030), UseItemCore (:6128). Point-argument sites (SpellPointCore etc.) keep
the one-circle overload, as upstream.

**The pathfinder dig (why the approach failed, and why it is faithful):**

- Searchmap tiles are anisotropic **16×12** (SearchmapPoint divides y by 12).
- `GetBlockedInRadiusTile(point, size)` inspects a circle of radius `size−2`
  (PathFinder.cpp:712–720) — size 2 (ordinary actors) = the tile itself; the
  GetBlockedTile fixup clears PASSABLE for stamped ACTOR bits (PathFinder.h:170).
- When the goal tile is blocked, `AdjustPositionDirected` (PathFinder.cpp:938)
  searches a sparse cone of 3 offsets toward the source (W/NW/SW for a westward
  approach — "OrientedOffset is wrong for radius > 1" upstream NOTE), radii
  size−1..2·size−1, picks the closest passable candidate ≤ minDistance, else the
  closest overall. With the mover's own mark cleared (ClearSearchMapFor,
  PathFinder.cpp:652) and walls on the other sides, the closest candidate can be
  the **mover's own tile** → adjusted goal == start tile → FindPath returns empty
  (PathFinder.cpp:322–327). Upstream has the identical geometry; it simply never
  requests that approach at touch range because PersonalDistance already passes.
- The immediate-mode scheduler (boot default; no workers) runs
  Map.calculateImmediatePath synchronously: clear the mover's mark, search,
  re-block — matching PathFinderScheduler.cpp:766–786.

Pinned: boot-spells.test.js adds the Cure pin (heal + depletion + caster stays
put); the browser probe spells phase now wounds the fighter, casts Cure from
touch range, then Bless (sequenced — a second commandActor would clobber the
first cast's action). Totals: unit 3156/3247/0 (3247/3247 with GRB_TEST_DATA).

## 2026-11-17 — round 926: equipping — armor protects, the SetMap init lands

**Leather armor now gives AC 8.** The equipping chain was ported but unwired at
three seams; this round connects them and ports the missing AC branch. Pinned on
the real demo disc (boot-equipping.test.js, 3 pins) + the browser probe boot phase
(fighter AC 8).

The chain (upstream): AddSlotItem → EquipItem (Inventory.cpp:923–1064) →
AddSlotEffects (:173–200) → Item::GetEffectBlock(usage=-1) → Actor::AddEffects;
and on first area entry, Actor::SetMap (Actor.cpp:5081–5135) re-equips the
non-weapon effect slots + the equipped weapon + SetEquippedQuickSlot. CRE import
delays equipping effects until the actor has an area (CREImporter.cpp:1106).

Fixes/wiring:

- **Inventory svc seams were stubs**: `equipItem: () => true`,
  `removeSlotEffects: () => {}`, `cacheAllWeaponInfo: () => {}` — AddSlotItem
  called the stub, so EquipItem never ran for kit items. Defaults now delegate
  to the real methods; **RemoveSlotEffects** ported (Inventory.cpp:203–212:
  RemoveEquippingEffects + RefreshEffects).
- **Actor.setMap ported** (Actor.cpp:5081–5135): effinit on first area (IF_GOTAREA
  guard), clear old area's searchmap, equip armor/shield/etc. slots (skip
  NONE/FIST/MELEE/MISSILE), EquipItem(GetEquippedSlot()), SetEquippedQuickSlot,
  block the new area. **Map.addActor aligned with upstream** (Map.cpp:1741–1751:
  SetMap + MarkVisited only — SetMap owns the stamping; the old addActor block
  was a stand-in for the missing SetMap). Two existing pins updated to the
  faithful searchmap call sequence (SetMap's own clear/block: Actor.cpp:5084/5135).
- **addSlotEffects passes services to Item.getEffectBlock** — same service-loss
  class as r924's projectile child queues (upstream binds the core singleton;
  the port's empty services made applyEffect abort at getOpcodeDesc). Plus an
  idempotency guard (removeEquippingEffects(index) first) since SetMap re-equips
  slots already equipped at item-add time; tombstones sweep via the per-tick
  EffectQueue::Cleanup (Map.updateScripts).
- **op 0 AC handler completed** (fx_ac_vs_damage_type_modifier,
  FXOpcodes.cpp:980–1035): the p2=0 generic branch (AC.HandleFxBonus) and the
  **p2=16 natural-cap branch** were stubbed — leather's main effect (op0 p1=8
  p2=16, WHILE_EQUIPPED) did nothing. Now: non-permanent sets
  DeflectionBonus(p1 − GetNatural()) when GetTotal() > p1 (10 → 8); permanent
  caps GetNatural(); the IsVariable shield/two-handed deflection guard ported.
- **createPartyMember resets charbase's eqslot** (points at an empty weapon slot)
  to IW_NO_EQUIPPED before the kit, so AddSlotItem→EquipItem actually equips and
  applies effects; the manual setEquipped(0,0) is gone.
- **Spellbook is now an Actor ctor member** (Actor.h:479 by-value upstream):
  imported creatures had none, so an equipping fx_disable_spellcasting on an
  area creature crashed at book.isIWDSpellBook once SetMap started applying
  creature equipping effects. Also removed a duplicate RemoveSlotEffects port
  (the older copy called refreshEffects() instead of the no-arg overload).

Port concessions for headless mocks (documented in code): setMap guards on
`this.inventory` (mock actors have none), cacheAllWeaponInfo guards on Owner,
map searchmap calls use optional chaining. Totals: unit 3156/3250/0 (3250/3250 with GRB_TEST_DATA).

## 2026-11-17 — round 927: item use — potions drink, the string/resref union lands

**The party can drink potions.** UseItem → Actor.useItem → item projectile →
payload effects → ChargeItem, on the real demo disc: the fighter's Potion of
Healing (POTN08) heals and the spent charge breaks the item. Pinned
(boot-items.test.js, 2 pins) + a browser probe item phase (click the item bar).

Three port bugs fixed along the way:

- **The string/resref parameter union** (GameScript.h:155–163,196–204): upstream
  Action/Trigger store string0Parameter / variable0Parameter / resref0Parameter
  in a UNION — one field, three names. The port made them separate properties,
  so text-compiled actions (which fill string0Parameter, ParseText.cpp:251) never
  satisfied handlers reading resref0Parameter (UseItem, Spell, ...). New
  core/GameScript/ActionParams.js installs accessor aliases on every action /
  trigger record at creation (ParseText + ParseBCS); writes through any name
  land in the same field, exactly as upstream.
- **ChargeItem's switch had scrambled case numbers** (Actor.cpp:9957–9970):
  CHG_BREAK=1 / CHG_NOSOUND=2 / CHG_DAY=3 (Item.h:95–98); the port treated 1 as
  CHG_DAY and 2 as CHG_BREAK, so spent potions were never removed. Now uses the
  CHG constants with the upstream BREAK→NOSOUND fall-through. The two
  `useCharge(...) === 1 /* CHG_DAY */` guards in useItem/useItemPoint were wrong
  the same way (CHG_DAY is 3) — fixed.
- **The kit potion was unusable**: POTN54 has zero ability headers on the demo
  disc; swapped to POTN08 (Potion of Healing, op17 heal). Kit charges now pass
  -1 for potions so createItemCore uses the item's default charge (1) instead
  of 0 (a 0-charge potion is inert, Item.cpp UseCharge).

Host: an item bar (right of the spell bar) lists the selected PC's usable
potions with TLK names; clicking commands UseItem("<ref>",Myself) — the interim
GUI for the quick-item slots. Totals: unit 3156/3252/0 (3252/3252 with
GRB_TEST_DATA).

## 2026-11-17 — round 928: scrolls — resistance and cast-spell, the gemact fallback

**Scrolls work.** Both families verified on the real demo disc: a Scroll of Acid
Resistance (SCRL03, op 27) raises acid resistance +50 on self-use; a Scroll of
Agannazar's Scorcher (SCRL1B, op 146 Spell:Cast) casts SPWI217 at a clicked
target through ForceSpellRES and rolls 3d6 damage. Both consume the scroll
(CHG_BREAK). Pinned (boot-items.test.js, now 4 pins) + a browser probe scroll
phase; the host item bar lists scrolls with a click-to-target mode.

The chain: UseItem → item projectile → payload op 146 → fxCastSpell
(FXOpcodes.cpp:4741, mode 0) → ForceSpellRES action → spellCore → the spell's
own projectile. Two gaps fixed:

- **ScriptRuntime dropped generateActionDirect**: initializeIEScript passes it
  (ScriptTables.js:298) but the ctor only assigned generateAction/generateTrigger,
  so fxCastSpell's `runtime.generateActionDirect(...)` was undefined. Added the
  destructure + assignment (GameScript.js).
- **The demo gemact.ids is partial — no ForceSpellRES** (opcode 113). GemRB mounts
  unhardcoded/shared as a fallback resource source (Interface.cpp:328–401); the
  vendored shared gemact.ids has ForceSpellRES/ForceSpellPointRES. boot's
  loadSymbol now merges the shared gemact/gemtrig under the game's: it parses
  `sharedText + gameEntriesText` (IdsTable.findString scans backward, last match
  wins, so game entries appended last take priority). Verified safe: the only
  text-generated spell cast is Spell(31), which the shared table does not
  override; compiled BCS uses stored params, not prototypes.

Also: **eng.useItemCommand(caster, ref, target?)** — the GUI quick-item role,
building UseItem("<ref>",target) with a clean global-ID target object (the
"Myself" default object's filters reject a clicked target; same placeholder trick
as castSpellCommand). Defaults to self-use. The fighter kit now carries SCRL03 so
the host has a scroll to try. Totals: unit 3156/3254/0 (3254/3254 with
GRB_TEST_DATA).

## 2026-11-17 — round 929: actor animation — stance cycles play instead of static poses

**Actors animate.** The host now decodes the full BAM cycle for an actor's current
stance and advances through it over time: looping stances (WALK/READY/AWAKE) cycle,
once-plays (ATTACK/CONJURE/DIE/…) play through and hold the last frame. Movement
visibly walks, attacks swing, deaths play out. Previously the host showed a single
static frame per stance (first frame for loops, last for once-plays).

Implementation (host render pass, apps/game):

- actorFrame decodes every frame of the resolved stance cycle (law path
  stanceAnimRef cycle, else cycleForStance) into ImageBitmaps and caches
  {stance, orientation, frames, once, born}; re-decodes when stance OR orientation
  changes (the spritePending guard prevents stacking async decodes).
- sprites.js animFrame(cache, now) picks the frame: looping →
  floor((now−born)/ANIM_FRAME_MS) % n; once → min(step, n−1). The draw pass calls
  it with performance.now().
- **ANIM_FRAME_MS = 100 (~10fps) is an interim fixed rate.** The faithful
  per-animation timing is CharAnimations/UpdateDrawingState (Actor.cpp drives
  anim.nextFrame() per game tick with per-stance rates) — porting that pipeline to
  drive the host is the full render-fidelity milestone. The cycle structure and
  once/loop classification ARE faithful (STANCE_ONCE cites CharAnimations.cpp:
  1030–1056); only the clock is interim.

Pinned: apps/game/anim.test.js (5 pins — wrap, once-hold, single-frame, clamp,
empty). Browser probe still PROBE OK (31 sprites, combat/death/move/dialog/spells/
items/scrolls/AI all pass, no page errors). Totals: unit 3161/3259/0 (3259/3259
with GRB_TEST_DATA).

## 2026-11-17 — round 930: depth-sorted painter pass — occlusion + visible projectiles

**Entities draw back-to-front.** The host now merges actors and projectiles into
one painter pass sorted by feet-row Pos.y ascending (Map.cpp:1024–1143, actor
depth key = Pos.y), so nearer entities occlude farther ones. Previously actors
drawed in map.actors insertion order — a farther actor spawned later painted over
a nearer one. And **projectiles are now visible** (they were simulated but never
drawn): an interim bright streak at the projectile Pos, interleaved by Pos.y in
the same pass, until the projectile BAM animation pass lands.

Implementation: sprites.js painterOrder(actors, projectiles, inView) — pure,
returns the merged sorted list ({y, actor|proj}); the draw pass supplies the live
lists + viewport cull and renders each entry (actor → animFrame cycle, projectile
→ interim dot). The full interleaved pass also sorts ground piles / area
animations / spell VVCs by their height keys (rendering-order.md §6) — those
layers are still ahead.

Pinned: apps/game/anim.test.js adds 3 painterOrder pins (back-to-front sort,
projectile interleave, cull + Pos-less skip). Browser probe PROBE OK (spells now
show their projectiles; all phases pass, no page errors). Totals: unit
3164/3262/0 (3262/3262 with GRB_TEST_DATA).

## 2026-11-17 — round 931: projectile BAM art — spells render their real animation

**Projectiles render their BAM animation.** Last round's interim streak is
replaced by the projectile's actual art: the host decodes BAMRes1 (e.g. SPMAGMIS
for Magic Missile, 6 frames) and animates it in the depth-sorted painter pass.
Magic missiles now visibly fly as missiles, not dots.

Implementation (apps/game):

- projectileBam(eng, ref) decodes every cycle of the projectile BAM into
  ImageBitmaps (embedded V1 palette, decodeFrame(idx, null)), cached per resref in
  projBamCache; triggered on first sight in the tick loop (projBamPending guard),
  freed by cleanupSprites. The draw keeps the interim streak until the cycles land
  (and for BAM-less projectiles).
- sprites.js projectileFrame(cache, orientation, now): cycle = orientation %
  cycles.length (single-cycle BAMs → 0; 16-cycle → the orientation cycle), frame
  loops at ANIM_FRAME_MS. **The orientation→cycle modulo is interim** — the
  faithful mapping is the PRO per-orientation travelData.anim setup
  (Projectile.cpp / PROImporter), part of the remaining render-fidelity work.
  Multi-cycle BAMs exist (SPFLAMES 18 cycles, SPMETSWA 5, SPFIRESB 4).

Pinned: apps/game/anim.test.js adds 3 projectileFrame pins (single-cycle loop,
multi-cycle orientation modulo, empty). Browser probe PROBE OK (spell projectiles
render; all phases pass, no page errors). Totals: unit 3167/3265/0 (3265/3265
with GRB_TEST_DATA).

## 2026-11-17 — round 932: fog of war — the dungeon reveals as you explore

**Fog of war renders.** The engine already computed the explored/visible masks
(Map.updateFog each tick via GlobalTimer, Map.cpp:3086–3118 — ray-cast visibility
per exploring actor, IE_EXPLORE + visualRange + LOS); this round connects the
host raster. Unexplored cells draw opaque black, explored-but-not-visible cells
draw half-black (shrouded), visible cells clear. The dungeon now reveals as the
party explores — the classic IE feel.

Implementation: the ported FogRenderer (FogRenderer.cpp:46–108, cell iteration +
horizontal coalescing) drives a host subclass whose fillFog seam paints canvas
rects (OPAQUE_FOG → #000, TRANSPARENT_FOG → rgba(0,0,0,0.55)), CELL_SIZE=32 world
px. Drawn after the entity painter pass (covers floor + entities in fogged cells)
and before the UI (selection rings / HP bars stay on top). FogMapData carries the
engine's exploredBitmap/visibleBitmap + viewport + fogMapSize.

Interim: hard cell edges — the BAM-smoothed fog borders are the drawVisibleCell/
drawExploredCell/drawVPBorders raster seams (still stubs); the fog mask logic and
coalescing ARE faithful. Verified the masks populate headlessly (PCs IE_EXPLORE=1,
visualRange 28; ~67 fog bytes explored around the party, far tiles unexplored).

Pinned: boot-fog.test.js (2 — updateFog exploration on the real disc; drawFog
opaque/shrouded/clear cell fills on synthetic masks). Browser probe adds a fog
assertion (party explored/visible, far tile unexplored) — PROBE OK, all phases
pass, no page errors. Totals: unit 3168/3267/0 (3267/3267 with GRB_TEST_DATA).

## 2026-11-17 — round 933: area animations — the dungeon scenery comes alive

**Area animations render.** AR0602 ships 31 ambient animations — bubbling water
(BUBBLES2 ×12), torch flames (FLAME2S ×6), a portal (PORTL1A/B), area-specific
AM0602* pieces. importArea now loads them into map.animations (height-ordered via
Map.AddAnimation, Map.cpp:1588–1600) and the host renders their BAM cycles in the
depth-sorted painter pass. The dungeon now bubbles and flickers.

Wiring:

- **importArea** (AREImporter.cpp:1184 GetAreaAnimation) constructs AreaAnimation
  records from the parsed ARE animation section (name/BAM/Pos/sequence/frame/flags/
  height/…) and map.addAnimation them. The heavy InitAnimation/AnimationFactory
  frame pipeline is the render-fidelity milestone; the host renders the BAM cycle
  directly from the records meanwhile.
- **Painter pass**: area animations join at `Pos.y + getHeight()` (Map.cpp:95–98) —
  the Background flag (BUBBLES2 0x100) yields ANI_PRI_BACKGROUND (−9999), drawing
  behind actors; a positive height (canopies) covers actors south of them.
  painterOrder gained an optional animations list.
- **Host raster**: area-animation BAMs decode through the same cycle cache as
  projectiles (projectileBam); the cycle is picked by `sequence` (projectileFrame
  modulo), frames loop at ANIM_FRAME_MS. Interim: startFrameRange/startchance
  (random start frame) and the Mirror/Palette flags are not yet applied.

Pinned: boot-fog.test.js adds an importArea pin (31 animations, BUBBLES2 Background
height −9999, FLAME2S present, height-ordered); anim.test.js adds a painterOrder
area-animation height pin. Browser probe PROBE OK (no page errors). Totals: unit 3169/3269/0 (3269/3269 with GRB_TEST_DATA).

## 2026-11-17 — round 934: the kill → loot loop — corpses drop gear, piles are lootable

**Dead creatures drop loot and the party can pick it up.** A dying actor drops its
droppable inventory + gold into a ground pile (heap container) at its feet; the
host renders the pile as a clickable loot marker and loots it through the engine
Container inventory. This completes the core combat reward loop.

Four engine gaps fixed (the chain was ported but disconnected):

- **Inventory.DropItemAtLocation resref overload** (Inventory.cpp:842–889) was
  missing — the merged port only handled the numeric-slot path, so CheckOnDeath's
  `DropItem("",0)` (Actor.cpp:5808) dropped nothing. Added the resref path: empty
  resref drops every droppable item (marking them unequipped) plus the actor's gold
  (CreateItemCore MISC07, zeroes IE_GOLD); a non-empty resref drops the first match.
- **Map.GetPile** called an unwired `services.addContainer` seam; upstream calls the
  map's own AddContainer (Map.cpp:3247). Fixed to `this.addContainer`.
- **The engine Map had no TileMap** — boot's loadMap now passes `new TileMap({})`
  (the container/door registry; fog/pathfinding use the searchmap, not this, so an
  empty registry is safe — every tileMap use is optional-chained).
- **sanitizeItem was never wired into Inventory.svc()** — CreateItemCore
  (GSUtils.cpp) sanitizes via core->SanitizeItem; without it the ITM flags (<<8)
  never reached the slot, so the MOVABLE bit (0x400) was absent and CalculateWeight
  (Inventory.cpp:137–171, "BG2 portal key") marked EVERY item UNDROPPABLE — blocking
  all loot drops. Added `sanitizeItem: (item) => this.sanitizeItem(item)` to the svc
  defaults. Side effect: stackable items (scrolls MaxStack 5) now stack correctly;
  the resistance-scroll pin updated (the fighter kit already carries one SCRL03 —
  re-adding merged into a stack of 2), and the GetPile pin updated to the faithful
  map.AddContainer behavior.

Host (apps/game): registerPiles picks up new heap containers each tick as clickable
interactives; a gold diamond marks non-empty piles (interim — the real ground icons
are Container.refreshGroundIcons BAM); clicking opens the loot panel sourced from
the engine Container.inventory.Slots; Take/Take-all uses Container.removeItem →
PC inventory.addItem (real CREItem instances).

Pinned: boot-loot.test.js (2 — sanitizeItem MOVABLE flag; death drops sword + 25 gold
into a pile, actor gold zeroed). Browser probe adds a loot phase (kill a loaded
mephit, click its pile, take-all → sword in party). Totals: unit 3169/3271/0 (3271/3271 with GRB_TEST_DATA).

## 2026-11-17 — round 935: zone loader — a dropdown to load any game area

**Any game zone is loadable from a dropdown.** The host toolbar gains a `#areas`
<select> listing every ARE in the game key (358 in the BG2 demo); choosing one
reloads into that zone via the host's existing `?area=` override. Previously the
host booted only START_AREA (AR0602) or a manual `?area=` debug param.

Implementation (apps/game):

- listAreaRefs(resourceKeys, areType) (sprites.js, pure, pinned) filters the KEY
  resource keys ("NAME:TYPE") to the ARE type (TYPE_BY_EXT.are = 1010) and sorts.
  boot() populates #areas after the map loads, selects the current area, and wires
  onchange → location.assign with ?area=<ref> (preserving the rest of the query).
- **Reload, not in-place re-boot**: boot() registers per-boot DOM listeners + a
  requestAnimationFrame loop, so re-entering it would duplicate them. A page reload
  is a clean re-boot of the chosen zone. The game source survives the reload:
  ?game= stays in the query; a **picked folder** is persisted to IndexedDB
  (FileSystemDirectoryHandle is structured-cloneable) and recovered on load with a
  read-permission re-request (best-effort — may need a fresh user gesture).

This is a host convenience for exploring the ported engine across areas, not a
faithful GUI control (the real game uses the world map / area transitions); it
rides the interim DOM harness. Pinned: anim.test.js listAreaRefs pin;
scripts/probe-areas.mjs (dropdown enumerates 358 areas, reflects the loaded area,
selecting AR0601 reloads into it with 12 actors, no page errors). Totals: unit
3170/3272/0 (3272/3272 with GRB_TEST_DATA).

## 2026-11-17 — round 936: mechanical-port verification sweep + archive hint mine

**Systematic verification of the `unverified, mechanically translated` ports.**
Owner directive: mine the archived web UI for hints (without overriding ported
engine code), and test/fix/verify the mechanical warnings fired during initial
load + gameplay. New doc [`archive-web-ui-hints.md`](archive-web-ui-hints.md)
catalogs the archive (`_archive_/web-ui`) and maps the first-load warnings to
upstream cites + existing specs. New tool `scripts/capture-warnings.mjs` boots
AR0602 + a party and drives idle/attack/cast/item/move, collecting the unique
warnings that actually fire — the regression baseline (was **35 unique**, now
**23** after this round).

**Two real bugs found + fixed:**

- **UpdateActorState walk-sound mask** (Actor.cpp:7959): the port used `& 8`
  (DF_FREEZE_SCRIPTS only); upstream masks `DF_IN_DIALOG | DF_FREEZE_SCRIPTS` = 9
  (GameControlDefs.h:9,12). Walk sounds played during dialog. Fixed to the OR.
- **RefreshPCStats thieving block** (Actor.cpp:3151–3173): delegated to an
  `adjustThievingSkills` seam that was **never wired**, silently dropping all
  thieving-skill bonuses. Inlined the upstream logic (GetSkillBonus per skill +
  tiefling +20 + IWD2 lay-on-hands) and wired skilldex/skillrac table loading in
  boot (Actor.cpp:2192–2235; absent on the demo → 0 there, faithful for installs).

**Verified + de-warned (reviewed branch-by-branch vs upstream, unit-pinned):**
Actor.SetColor, ClearCurrentStanceAnims, UpdateActorState, UpdateModalState,
AdvanceAnimations, RefreshPCStats, GetSkillBonus, CreateStats, InitButtons,
SetActionButtonRow, IncrementDeathVariable, SetColorMod, DropItem;
CharAnimations.PulseRGBModifiers, SetWeaponRef, SetOffhandRef, SetHelmetRef;
Inventory.CacheAllWeaponInfo, CacheWeaponInfo, AddSlotEffects, SetEquippedSlot,
UpdateWeaponAnimation, BreakItemSlot; Map.UpdateProjectiles, AddContainer,
AddAnimation; Game.CheckBored, CheckAreaComment, CheckPartyBanter (the banter trio
gained the port's `services.rand ?? RAND` seam for deterministic tests). ~37 new
pins across actor-update-state / charanimations-pulse / actor-refresh-pcstats /
game-banter / small-leaf-batch test files.

**Area-reload spawn fix (host):** the zone dropdown reload booted every area at the
global STARTARE coords (AR0602's start) — off-map elsewhere. Non-start areas now
spawn the party at the area's first entrance (GemRB area-transition law), falling
back to the map center; probe-areas.mjs asserts the party lands in-bounds.

**Remaining runtime warnings (23)** — the next verification batches, by impact:
PerformAttack (615 fires), Inventory.EquipItem (399), the stat cluster
(InitStatsOnLoad / CreateDerivedStats / CreateDerivedStatsBG / ResetMC / SetupFist,
35 each), SetEquippedQuickSlot (32), ReinitQuickSlots (19), ShouldStopAttack (13),
ResetState (8), EquipBestWeapon (6), Projectile.GetTarget/ProcessEffects (5),
UpdateShieldAnimation/SetupQuickSlot/TryUsingMagicDevice (3), WeaponDamageBonus /
AddWeaponEffects / CreateIteration (2), Map.InitActors / ProcessKillXP /
SetEffectsCopy (1). Level-loading mechanics are already specified in
[`specs/area-boot-sequence.md`](specs/area-boot-sequence.md) (boot order, per-tick
script gate, stagger, activation table, dialog freeze, persistent NPCs) +
area-placement.md / area-spawns.md / savegame.md.

## 2026-11-17 — round 937: verification sweep continued — 23 → 10 runtime warnings

Continued the mechanical-port verification (capture-warnings.mjs baseline). This
round reviewed + de-warned the **equip cluster** and **state cluster**, all matched
branch-by-branch against upstream:

- Actor.SetEquippedQuickSlot (Actor.cpp:9365–9401), ReinitQuickSlots (5993–6099),
  SetupQuickSlot (6237–6243), ResetMC (3340), ResetState (10960–10966), SetupFist
  (6502), ShouldStopAttack, ProcessKillXP (3580), TryUsingMagicDevice, WeaponDamageBonus.
- Inventory.EquipBestWeapon (1784–1825), UpdateShieldAnimation (1911–1934).
- Map.InitActors.
  ~14 new pins (equip-cluster.test.js, state-cluster.test.js). No divergences found
  this round (the ports were faithful; several omit upstream FreeItem/assert/Log —
  JS GC / port safety, documented).

**Remaining 10 runtime warnings** — the hard core, next batches:
Actor.PerformAttack (615 fires) + Inventory.EquipItem (399) — the combat/equip
giants; the derived-stat cluster InitStatsOnLoad / CreateDerivedStats /
CreateDerivedStatsBG (35 each); Projectile.GetTarget / ProcessEffects (5),
EffectQueue.AddWeaponEffects (2), Projectile.CreateIteration (2) / SetEffectsCopy (1).

### Round 937 (continued) — runtime warnings 10 → 0

Finished the sweep: reviewed + de-warned the **projectile cluster**
(Projectile.GetTarget, ProcessEffects, SetEffectsCopy, CreateIteration;
EffectQueue.AddWeaponEffects — all match upstream, the EffectQueue port injects
services where upstream binds the core singleton), the **derived-stat cluster**
(Actor.InitStatsOnLoad, CreateDerivedStats, CreateDerivedStatsBG — backstab
multiplier fallback `(level+7)/4` cap 5, swashbuckler x1, barbarian backstab
immunity, monk AC, lay-on-hands = paladin level × 2, turn-undead level sum), and
the **two giants**: Actor.PerformAttack (Actor.cpp:7353, the faithful hit chain —
initiative/range/concealment/crit/alt-dice/defense/ReverseToHit, probe-proven) and
Inventory.EquipItem (Inventory.cpp:923–1064, FIST/LEFT/MELEE/MISSILE/HEAD/ITEM
branches, goto-free equivalent). ~11 new pins (projectile-cluster, derived-stats,
combat-equip-giants).

**capture-warnings.mjs now reports 0 unique warnings** during initial load +
idle/attack/cast/item/move gameplay — every mechanical port exercised on the boot
path is reviewed against upstream. (315 `unverified` markers remain in source for
rare/unexercised paths — Video draw stubs, projectile drawing, Map stencils, IWD2
branches — to be cleared as those paths are reached.)

## 2026-11-17 — authored startup priority and AR0602 script diagnostics

The active game host was starting an invented three-character sandbox; the
user directed that original new-game state and the opening scene become the
normal path, with a separately invoked debug-party/area mode. The detailed
work and acceptance criteria are in [authored-start-plan.md](authored-start-plan.md).
The archived web UI and `packages/sim` supply scenarios and hints, not proof
that the active engine host runs the campaign.

AR0602's `ActionOverride` error named no target because the script logger
only received a generic message. Diagnostics now include target, action ID and
sender. The actual missing target was `Shelf1`: `AREImporter.cpp:703–800`
registers containers and their item instances, but the active engine had an
empty TileMap. Importing those records lets the action resolve, and the
interim loot panel reads the same engine inventory. Container geometry and
full script services are still incomplete. `GameScript.cpp:588,663,849,
949–952,974,1105–1108` aliases use the same function pointers; binding the
same JS handler removes seven false collision warnings without suppressing
real collisions. `FOLLOWPATH` remains unresolved: the upstream action table
has no binding. Selection uses `Game::SelectActor` (`Game.cpp:575–640`) and
no longer overwrites party slots. Synthetic tests and the demo-disc shelf and
selection test pin these changes; the authored opening remains unfinished.

## 2026-11-17 — campaign template and opening scene wiring

The default browser path now loads `BALDUR.GAM` before AR0602, places its
persistent roster through `Game::PlacePersistents` (`Game.cpp:828–844`), and
uses a clearly labelled provisional fighter until character generation is
wired. `START`/`STARTPOS`/`STARTARE` feed `Game::InitActorPos`
(`Game.cpp:393–431`). The three-character test party and area previews now
require the explicit debug controls and restart into a fresh in-memory world.
They do not write saves.

The fresh-template import carries core GAM header fields, globals, journal and
NPC CRE placements (`GAMImporter.cpp:76–225,459–503`); saved-party PCStats,
quick slots, `var.var` defaults and save loading remain outstanding. It
explicitly rejects a GAM with a party. Area prefetch scans compiled area BCS
for statically named cutscenes and creature resources because the engine's
`CacheScript` and creature importers are synchronous (`GameScript.cpp:1816–1849`,
`Actions.cpp:757–760,851–855`). The script runtime now calls the existing
`EvaluateAllBlocks` port and the game-control cutscene flags. In a headless
demo-disc run, AR0602 creates CSJon, runs `NEWGAME.bcs`, and reaches `IMOEN10`
with a dialogue line and controls. It does not establish complete presentation,
choice handling, or post-rescue gameplay; the host still has provisional doors,
missing scene VFX and other gaps in [authored-start-plan.md](authored-start-plan.md).

### Event-oriented developer diagnostics

The browser now subscribes to an observational engine diagnostic seam. Script
`ExecuteAction` (`GameScript.cpp:2234–2316`) reports the first dispatch of an
action, its sender and operands; repeated dispatches of the same blocking action
and wait/interpreter bookkeeping are omitted. This reports attempted actions,
including ones that subsequently fail, rather than claiming every action changed
state. `PerformAttack` emits its resolved roll and `Damage` emits actual HP
changes (`Actor.cpp:7353–7550,4517`). Dialogue lines, choices and lifecycle and
normal game feedback are logged by the host. Empty simulation ticks produce no
diagnostic event. Tests pin suppression of wait/repeated blocking dispatch and
actual combat roll/damage events.

## 2026-11-17 — authored doors and the opening cell

`apps/game` no longer owns an independent door-open map. The engine ARE import
creates doors with authored lock/open flags, script names, searchmap impeded
cells and geometry (`AREImporter.cpp:802–993,424–428`); `Door::UpdateDoor`
repaints collision and linked info-point flags (`Door.cpp:57–99`), while the
browser projects state and sends `NIDSpecial9` for player door clicks
(`GameControl.cpp:2036–2064`, `Actions.cpp:2612–2655`). Door blocked-actor
handling, wall stencils and linked-region import are still pending.

**Reference correction:** the previous `doors.md`/`bcs-interpreter.md`
claimed `TileMap` name lookups were case-sensitive. `TileMap.cpp:96–102,
162–170,307–316` compares `ieVariable`, whose definition is
`FixedSizeString<32, strnicmp>` (`ie_types.h:103`); its equality invokes that
comparator (`Strings/CString.h:184–189`). GemRB therefore preserves case but
compares without it. This matters in real data: `NEWGAME.bcs` names `DOOR11`,
while AR0602 stores `Door11`. Correcting the port lets Imoen open the door and
reach the player. A demo-disc test follows the cutscene through both door
changes, chooses a rescue dialogue reply and walks the protagonist into the
corridor. This does not establish complete opening presentation or dungeon play.

### Scripted scene text

`DisplayString*` actions call the runtime seam with `(target, strref, flags)`
(`Actions.cpp:1656–1671,1750–1788`); the boot wiring had treated the target
object as the text, producing `[object Object]` in the browser. The host seam
now resolves TLK strings in dispatch order and retains the target as speaker.
It currently forwards scene text to the temporary log regardless of the
individual presentation flags; engine-owned overhead-text rendering and the
full DisplayMessage flag policy remain pending. The demo opening test checks
that scene feedback consists of strings associated with CSJon.

The TLK string cache opens a random-access file for each uncached lookup and
closes it after reading, including parse failures. Concurrent requests for the
same strref share one in-flight read. This avoids abandoned Node file handles
and keeps the engine independent of host filesystem APIs; the returned text is
still cached for synchronous `getString` calls.

## 2026-11-17 — active area regions and scripted interaction

ARE info points now mount as engine `InfoPoint` scriptables before doors, so
linked exits receive `INFO_DOOR` during initial door state application
(`AREImporter.cpp:615–699`, `Door.cpp:91–98`). Region scripts and their
statically named creature/cutscene dependencies are prefetched. The temporary
host routes clicks on trigger regions through the engine's clicked-trigger,
last-marked and script-processing path (`GameControl.cpp:2068–2135`); entry
regions run through `Map::UpdateScripts` (`Map.cpp:586–642`). Console events
report actual region entry and clicks. The demo tests click `Vision Pool 1`
twice and verify `POOL1` advances its area variable, enter the `ELROOM03`
trap region, and verify `Door0601` controls `Tran0601`.

Area travel is still incomplete: the browser has no asynchronous destination
load and viewport handoff. A destination unavailable to the synchronous
engine loader is now reported once rather than every tick while the party
stands on the exit. `Map::ClearTrap` intentionally clears a bbox-only region's
latch on the next update when it has no polygon (`Map.cpp:3387–3397`); this
matches upstream despite the bbox entry fallback (`AREImporter.cpp:615–635`).

## 2026-11-17 — first-region area travel wired (AR0602 ↔ AR0601)

The opening dungeon now plays through its authored exits. The travel law is
ported end to end and documented in
[area-boot-sequence.md](specs/area-boot-sequence.md) § "Area travel":

- **Click gate.** ST_TRAVEL regions fire only after the player clicks the exit:
  `GameControl::PerformSelectedAction` calls `Actor::UseExit(exitID)` on each
  selected actor (`GameControl.cpp:2378–2392`), setting `IF_USEEXIT`/`lastExit`;
  `Map::UpdateScripts` then passes `CannotPassEntrance` and runs `Map::UseExit`
  (`Map.cpp:617–631`, `Actor.cpp:10823–10859`). Walking in alone does not travel.
  The host click mirrors this (`useExit` + walk). `walkTo` preserves the flag;
  only `MovementCommand` clears it (`Actor.cpp:11547`).
- **Game-loop switch.** `Interface::GameLoop` runs
  `gc->ChangeMap(GetFirstSelectedPC(true), false)` before `UpdateScripts`
  (`Interface.cpp:1903–1906`). Ported `GameControl::ChangeMap`
  (`GameControl.cpp:2726–2764`) onto the boot `gameControl` stub and
  `GetFirstSelectedPC` (`Interface.cpp:3573–3594`) onto `Game` (no Interface
  class in the port — documented placement). The host tick loop calls it in the
  same order; `MoveBetweenAreasCore`'s center flag rides
  `game.services.centerOnActor` → `gameControl.requestCenterOnActor`.
- **Async seam (deviation).** GemRB loads destinations synchronously; the browser
  cache may miss. `Map::MoveToNewArea` and `changeMap` emit `travel-unavailable`
  once per destination; the host prefetches (floor + searchmap + ARE) on that
  event and swaps its projected view when `game.currentArea` changes. A failed
  load keeps the source intact (`GSUtils.cpp:1389`).

Pinned: `first-selected-pc.test.js` (slot/fallback law) and the demo-disc
"first-region travel" test (entrance landing, once-per-destination miss,
`ChangeMap` enter/center, same-area no-op, return trip). Browser probe
`scripts/probe-boot-travel.mjs` verifies the live view swap both ways
(AR0601 renders its bridge floor, fog, sprites and authored area line).

## 2026-11-17 — owner directive: @grb/core must mirror GemRB; old port is hints-only

Audit of the import graph: `@grb/engine` mirrors GemRB `core/` + `plugins/` 1:1
and imports nothing from `@grb/sim` or `_archive_/`; the old web-ui/e2e are
archived. `@grb/core` is the exception — a sim-era consolidation (`formats/`
flattening, an invented bounds-checked `BinaryReader` that duplicates the
engine's faithful `core/Streams/DataStream.js`, `render/canvas.js` +
`world/area.js` host helpers, duplicated `logging.js`/`avatars.js`). It does not
mirror GemRB names/locations. **Owner decision:** recreate `@grb/core` to mirror
GemRB as closely as possible — fold each format's decode into
`@grb/engine/plugins/*Importer/` on the faithful `DataStream` (like GemRB's
single-file importers), retire the invented/duplicated core modules, archive the
superseded `@grb/sim` to `_archive_/` (hints-only, out of the active gate), and
update AGENTS.md rule 4 + the port plan, which currently sanction the split.
Sequenced **after** the first-region travel increment (owner choice). 139 files
import `@grb/core` (59 engine, 54 sim, 9 host, 16 core, 1 cli); archiving sim
first removes 54 of them.

## 2026-11-17 — archived the legacy @grb/sim (Phase 2 step 1)

Owner approved the full-fidelity restructure, starting by archiving the
superseded sim. `packages/sim` moved to `_archive_/sim` (the established
local-only hints convention — gitignored, not built/linted/tested, like the old
web-ui/e2e). It is removed from the workspaces (`packages/*` glob), the
`npm test` gate, and `package-lock.json` (`npm install` regenerated; no other
package depended on `@grb/sim`). The engine/host import graph was already clean
of sim, so the gate stays green: unit 2134/2203 (2203/2203 with
`GRB_TEST_DATA`), down from 3338 only because the legacy sim tests left the gate
— their behavioral pins are re-homed to `@grb/engine` incrementally as decode
folds into the engine plugins (owner choice: re-map, not rewrite history).

`scripts/port-status.mjs` no longer imports `@grb/sim` for the opcode census
(the faithful engine is the single live layer); the report notes the archived
sim entries as historical. The hygiene check skips archived `packages/sim/`
targets (114 entries) so they read as legacy hints, not broken links. AGENTS.md
rule 5 is now "Engine is model, host is view"; workspaces + repo layout updated.
The 8 remaining hygiene warnings are pre-existing `apps/web/`+`e2e/` targets
from the round-913 web-ui archive, unrelated to this change.

Next (Phase 2): fold each format's decode into `@grb/engine/plugins/*Importer/`
on the faithful `core/Streams/DataStream.js` (mirroring GemRB's single-file
importers), retire core's invented `BinaryReader`/`RgbaCanvas`/`composeAreaView`
and duplicated `logging`/`avatars`, shrink `@grb/core` to shared GemRB-core
primitives, and update rule 4 + the port-plan conventions accordingly.

## 2026-11-17 — _archive_ is committed (durable hints), reversing local-only

Owner decision: the archived reference code (old web-ui/e2e/server + the legacy
sim) is now **committed**, not gitignored/local-only. Rationale: the sim is an
active reference for the core restructure (re-mapping 114 legacy ledger entries
to engine), so the hints must survive a fresh clone / new machine rather than
live on one disk; this also fits the preservation mission. The earlier
local-only convention ("the active history still holds it") traded durability
for leanness; with the archive now guiding ongoing work, durability wins.

Verified the archive is free code only (js/scss/jsx/html/mjs/json, ~3 MB, no IE
game-data binaries — rule 2); `.DS_Store` stays globally ignored. It remains
**out of the gate**: biome excludes `**/_archive_`, `.prettierignore` lists it,
and the test glob (`packages/**` + `apps/**`) and web build (`apps/game` only)
never touch it. `.gitignore` comment + AGENTS.md repo layout updated to
"committed hints, excluded from build/lint/test". Gate green (2203/2203 demo).

## 2026-11-17 — core-mirror-gemrb target architecture + first proven decode-fold (STO)

Owner chose the **most faithful** end-state: **absorb `@grb/core` into
`@grb/engine`**. GemRB has no separate parser package — its `core/` _is_ the
engine and each `plugins/XImporter/` does decode + import in one file off a
`DataStream`. The JS `@grb/core` (flattened `formats/`, invented bounds-checked
`BinaryReader`, `RgbaCanvas`/`composeAreaView`, duplicated `logging`/`avatars`)
has no GemRB counterpart and is retired as its pieces move:

- **Decode → engine plugins.** Each format's byte decode moves into
  `@grb/engine/plugins/XImporter/`, reading through the faithful
  `core/Streams/DataStream.js` (`MemoryStream`), mirroring GemRB's single-file
  importer. The boot prefetch cache keeps calling a `parseX` (now exported from
  the engine plugin) so async dependency scanning is unchanged.
- **`composeAreaView`** (floor composition) is rendering, not a format parser —
  it moves to engine/host (GemRB: `Map`/`TileOverlay` + WED/TIS importers + Video).
- **Engine-equivalent primitives** (resource scheduler, stream/platform-interface
  types, logging, avatars) move into engine; the invented `BinaryReader` and
  duplicated `logging`/`avatars` are retired in favor of the faithful engine
  ports. `@grb/core` shrinks to nothing (absorbed); rule 4 + the platform
  adapters + the port-plan conventions are updated accordingly (P2.4).

**First proven template — STO.** `parseSto` + `STO_V1`/`STORE_TYPE`/`STORE_FLAGS`
now live in `engine/plugins/STOImporter/STOImporter.js` on `MemoryStream`
(`readU32→readDword`, `readU16→readWord`, `readResRef→readResRef`,
`seek→GEM_STREAM_START`). `core/formats/sto.js` deleted; `core/index.js` export
removed; `boot.js` imports `parseSto` from the engine plugin; the test moved to
`engine/test/sto-decode.test.js`. Behavior-preserving: STO resrefs are null-padded
ASCII (no rtrim divergence) and the only error pin is the explicit version gate.
The engine `STOImporter.js` was an empty placeholder, so the fold is clean. Gate
green (2203/2203 demo); ledger STO record → verified, target = engine plugin.
This is the per-format template for the remaining ~39 formats (next: pick leaves
with no cross-format decode deps, e.g. IDS/FNT/CHU/VVC use raw DataView; ITM/CRE
pull in `effect.js`, so fold `effect` first or together).

### CHU folded (second template instance)

`parseChu` + `CHU_CONTROL`/`CHU_HEADER_SIZE`/`CHU_WINDOW_SIZE` now live in
`engine/plugins/CHUImporter/CHUImporter.js` on `MemoryStream` (signature read raw
8 bytes like `CHUImporter.cpp:29–31`; windows/controls seek + sequential read).
`core/formats/chu.js` deleted, core export removed, test moved to
`engine/test/chu-decode.test.js`. CHU has **zero active consumers** (the real GUI
is a later milestone), so the fold is clean. The pinned parser contract is
preserved: `UnsupportedFormatError`/`BinaryFormatError` (still shared from
`@grb/core`, absorbed in P2.3) and upper-cased ResRefs for inspection. Gate green
(2203/2203 demo); ledger CHU record → verified, target = engine plugin.

### PRO folded (third instance — completes an existing plugin)

`parsePro` + the `PRO_*`/`PSF`/`PEF`/`PTF`/`PAF` flag tables now live in
`engine/plugins/PROImporter/PROImporter.js` on `MemoryStream` (seek-per-field at
the IESDP/GemRB offsets, mirroring `PROImporter.cpp` Open/GetProjectile/
GetAreaExtension). The plugin already existed importing core's `parsePro`; folding
the decode in completes GemRB's single-file importer shape. `core/formats/pro.js`
deleted, core export removed; both tests moved (`pro-decode.test.js`,
`pro-real-disc.test.js`). All normalizations preserved (ExplProjIdx off-by-one
:114–116, ConeWidth clamp :120–121, tileCoord 0→64). The only active consumer was
the plugin itself. Gate green (2203/2203 demo, incl. the 94 flagged real-disc
area-extension records); ledger PRO target = engine plugin only.

### IDS folded (fourth instance — location fold of a text format)

`IdsTable` + `parseIds` moved into `engine/plugins/IDSImporter/IDSImporter.js`,
mirroring `IDSImporter.cpp`'s location. IDS is a **text** format (GemRB reads it
line by line via `ReadLine`, :17–21); the boot cache supplies text through
`getText`, so the parser keeps its text-in shape — this fold is location-only,
not a `DataStream` transport conversion. `core/formats/ids.js` deleted, core
export removed. The decode is a closed island, but `parseIds` is a ubiquitous
test helper, so it was re-pointed in `boot.js` + 23 engine tests + 2 core tests
(`resources.test.js`, `gemrb-oracle-ids.test.js` reach the engine source via a
relative path — transitional; those IDS suites logically belong with the engine
port and can be relocated later). Behavior preserved (first-wins forward scan,
backward `FindString`/`FindValue`, prototype stash); the GemRB
`Test_IDSImporter.cpp` oracle suite stays green. Gate green (2203/2203 demo).

### DataStream gains readByteSigned (GemRB ReadScalar<ieByteSigned>)

Added `readByteSigned()` to `core/Streams/DataStream.js` — sign extension at byte
width (`(v << 24) >> 24`, null on error), the `ieByteSigned` reads CREImporter
uses for HP/ToHit/APR/saves/resists (`CREImporter.cpp:1299–1321`). Pinned in
`streams.test.js` (0x80→−128, 0xCE→−50, 0x7F→127, 0xFF→−1, EOF→null). This
completes the signed-scalar ladder (byte/word/dword) and unblocks the CRE decode
fold, whose layout-preserving round-trip (verified across all 3154 demo CREs)
needs the signed byte read.

### Cluster fold scoped (effect/cre/itm/spl)

The effect/cre/itm/spl decodes form a **closed dependency island** in core
(itm/spl → effect → cre; no other core format imports them), and the engine
plugins consume only the _parsed records_ (boot.js calls the four decoders). So
the cluster can fold into the engine plugins atomically without inverting
layering. Deferred to a dedicated round because CRE guarantees a byte-identical
`serializeCre(parseCre(x))` round-trip across all 3154 demo CREs — the transport
conversion must preserve that invariant exactly (signed bytes, `readFixed`
NUL-trim, `.Pos`, view-vs-copy). `readByteSigned` (above) is the first prerequisite.

### Cluster folded — location first (fifth fold, verbatim)

The effect/cre/itm/spl island moved into the engine plugins **verbatim** (a
location fold): `parseCre`/`Cre`/`serializeCre`/`decodeCreEffect`/`encodeCreEffectV2`
→ `CREImporter.js`; `readEffectV1`/`parseEff` → `EFFImporter.js`; `parseItm`/
`findWeaponExtHeader` → `ITMImporter.js`; `parseSpl`/`spellNumberToResRef` →
`SPLImporter.js`. The cross-deps became engine→engine (CREImporter ← EFFImporter ←
ITM/SPLImporter), no layering inversion. `core/formats/{cre,effect,itm,spl}.js`
deleted + barrel exports removed; `ByteWriter`/`writeFixed` added to the core
barrel (the CRE writer needs them). `boot.js` re-pointed to the four plugins; the
6 cluster tests migrated to `engine/test/` and `gam`/`format-crossref`/`are-writer`
core tests re-pointed to the engine plugins (transitional reach, like IDS).

**Why verbatim first:** the cluster has three reader styles (sequential
`BinaryReader` for CRE/ITM, random-access `DataView` for SPL/EFF) and per-format
resref normalization (CRE preserves case + NUL-trim for the round-trip; EFF/ITM/
SPL upper-case). Converting all to `DataStream` in one step risks the CRE
byte-identical round-trip. Moving the decode verbatim into the GemRB-mirrored
plugin locations is zero-risk structural progress; the **`DataStream` transport
conversion is the next step**, guarded by the round-trip suite. Gate green
(2203/2203 demo, incl. the 3154-CRE byte-identical round-trip + the real-disc
ITM/CRE layout pins); ledger CRE/EFF/ITM/SPL → verified, targets = engine plugins.

### CRE transport converted to DataStream (round-trip preserved)

`parseCre` + `decodeCreEffect` now read through the faithful
`core/Streams/MemoryStream`/`DataStream` instead of the invented `BinaryReader`:
`readU32→readDword`, `readU16→readWord`, `readU8→readByte`, `readI16→readWordSigned`,
`readI8→readByteSigned` (added last round), `readBytes(n)→read(n)`,
`seek→GEM_STREAM_START`. ResRefs read via `decodeFixed(ms.read(8))` — NUL-trim,
case-preserved, **no rtrim** — exactly matching the old `BinaryReader.readResRef`
so the layout-preserving round-trip holds (GemRB's own `ReadResRef` rtrims, but the
CRE decoder deliberately keeps raw bytes; documented deviation). The
`decodeCreEffect` variable-name seek dance maps to `ms.Pos`/`seek`. `serializeCre`/
`encodeCreEffectV2` keep `ByteWriter` (the writer primitive, absorbed in P2.3).
The stream variable is `ms` (parseCre's section loop already uses `s`). **The
3154-CRE byte-identical round-trip stays green**, proving the conversion faithful.
EFF/ITM/SPL transport conversion follows (their `readEffectV1` is DataView
random-access with upper-cased resrefs — a coordinated signature change).

### EFF/ITM/SPL transport converted — cluster fully on DataStream

The coordinated conversion landed, completing the cluster's faithfulness
(location + transport):

- **EFF:** `readEffectV1(ms, offset)` now seeks the `MemoryStream` to `offset` and
  reads the 48 B sequentially (`readWord`/`readByte`/`readDword`/`readDwordSigned`);
  the resource ResRef is NUL-trimmed + upper-cased (no rtrim, matching the original
  feature-block reader). `parseEff`'s signature reads through `MemoryStream`. The
  signature changed from `(dv, offset)` to `(ms, offset)`, so ITM/SPL and the
  `format-crossref` test now pass a `MemoryStream`.
- **ITM:** `parseItm`'s header reads on `MemoryStream`; the version uses a raw
  8-char read (`"ITM V1  "` carries trailing spaces that `readRTrimString` would
  strip); header ResRefs are NUL-trimmed **case-preserved** (BinaryReader semantics,
  distinct from the upper-cased effect ResRefs). Effect blocks call
  `readEffectV1(ms, offset)`.
- **SPL:** `parseSpl`'s random-access `DataView` reads became `MemoryStream`
  seek-per-field helpers (`u32`/`u16`/`u8`/`ref`/`ascii`) preserving every offset;
  ResRefs NUL-trimmed + upper-cased. Effect blocks call `readEffectV1(ms, offset)`.

The per-format ResRef normalization is deliberately preserved (CRE/ITM-header
case-preserve for the round-trip; EFF/ITM-effects/SPL upper-case). Gate green
(2203/2203 demo): the 3154-CRE byte-identical round-trip, the real-disc ITM/CRE
layout pins, the SPL layout pins, and the `format-crossref` NearInfinity/IESDP
offset pins all pass. The gameplay-critical decodes (CRE/EFF/ITM/SPL) now mirror
GemRB's single-file importers in **both location and DataStream transport**; the
invented `BinaryReader`/`DataView` decode paths are gone from the cluster.

### INI folded (sixth location fold — cleanest leaf)

`KeyValueGroup`/`IniFile`/`parseIni` moved verbatim into
`engine/plugins/INIImporter/INIImporter.js`, mirroring `INIImporter.cpp`'s
location. INI is a text format (GemRB `ReadLine` loop), so the parser keeps its
text-in shape. `core/formats/ini.js` deleted + barrel export removed; `ini.test`
migrated to `engine/test/ini-decode.test.js`. INI has **zero active engine
consumers** (the `IniSpawn` wiring comes later), making this the cleanest fold yet
— no re-pointing beyond the test. The empty-section quirk (`INIImporter.cpp:24–40`)
and case-insensitive section lookup are preserved. Gate green (2203/2203 demo).

### WMP folded + converted (seventh fold, location + DataStream)

`parseWmp` + `WMP_V1` moved into `engine/plugins/WMPImporter/WMPImporter.js` on the
faithful `MemoryStream`/`DataStream`, mirroring `WMPImporter.cpp`
Open/GetWorldMap/GetAreaEntry/GetAreaLink. `core/formats/wmp.js` deleted + barrel
export removed; `wmp.test` migrated. ResRefs NUL-trimmed case-preserved; the
32-byte script/entry names NUL-truncated (`readText(n).replace(/\0.*$/,"")`
semantics via a windows-1252 `readFixed` helper); the 128-byte garbage tails
skipped. Like INI, WMP has **zero active engine consumers** — `WMP_ENTRY`/
`WMPDirection` already live in engine `WorldMap.js`, and the `getWorldMap` boot
seam wires `parseWmp` later. Gate green (2203/2203 demo).

### GAM + TLK absorbed into engine plugins (boot.js core-dependency cleanup)

Owner flagged that `boot.js` still imports un-ported logic from `@grb/core`.
Started absorbing those into their GemRB homes. First two:

- **GAM:** `parseGam`/`serializeGam`/`parseGamControlStatus`/`parseGamNpcRoster`
  moved into `engine/plugins/GAMImporter/GAMImporter.js` (alongside
  `importCampaignTemplate`). `core/formats/gam.js` deleted + barrel export removed.
- **TLK:** `Tlk`/`parseTlk`/`TLK_FLAG_*` moved into
  `engine/plugins/TLKImporter/TLKImporter.js`. `core/formats/tlk.js` deleted +
  barrel export removed.

`boot.js` now imports both from the engine plugins; `apps/cli` from the
`@grb/engine` barrel (added the dep); `journal`/`gam`/`tlk`/`tlk-real-disc` tests
re-pointed. The engine plugins import core primitives (`BinaryReader`/`ByteWriter`/
errors) transitionally — `boot.js` itself is now free of GAM/TLK core imports.
DataStream transport conversion follows. Gate green (2203/2203 demo). The
remaining boot.js core imports (parse2da/parseAre/parseAreEntities/parseBcs/
createGameSources/extToType/mainLogger/avatarTablesFromUnhardcoded/UNHARDCODED_*)
are next.

### Group A absorbed: 2DA + avatar law + unhardcoded data (boot.js cleanup)

Continuing the boot.js core-dependency cleanup, moved the coupled
`parse2da ↔ avatars ↔ UNHARDCODED` unit into the engine together (no layering
inversion):

- **2DA:** `Table2da`/`parse2da`/`queryRow` → `engine/plugins/2DAImporter`
  (from `core/formats/table-2da.js`, deleted). GemRB oracle 2DA suite green.
- **Avatar law:** `core/avatars.js` → `engine/core/Avatars.js` — the
  avatar-table/stance/animation-selection portion of `CharAnimations.cpp`
  (`LoadTable` :58, `GetAnimResRef` :615–641). The animation-class portion stays
  in `engine/core/CharAnimations.js` (`AvatarStruct`/palette); the two are
  complementary, not merged (both define `MAX_ANIMS`/`IE_ANI`, so the barrel
  keeps exporting those from `Movable`/`CharAnimations`, not `Avatars`).
- **Unhardcoded data:** the vendored GemRB tables (`bg2`/`bg2ee`/`shared`) →
  `engine/data/unhardcoded/` (from `core/data/unhardcoded/`, deleted).

`boot.js` now imports `parse2da`/`avatarTablesFromUnhardcoded`/`UNHARDCODED_*`
from the engine; `Table.js`, host `sprites.js`/`main.js`, `apps/cli`, and the
avatars/unhardcoded/oracle-2da/resources tests re-pointed. `core/game-sources.js`
imports the engine data transitionally (resolved when `createGameSources` moves).
Engine barrel exports the new symbols. Gate green (2203/2203 demo). boot.js core
imports now: `createGameSources`, `extToType`, `mainLogger`, `parseAre`,
`parseAreEntities`, `parseBcs`.

### parseBcs absorbed into engine GameScript (boot.js cleanup)

The compiled-BCS decoder (`parseBcs` + `ScriptObject`/`Action`/`Response`/`Trigger`/
`Condition`/`ResponseBlock`/`NEXT_TRIGGER_OBJECT_ID`) moved from
`core/formats/bcs.js` (deleted) into `engine/core/GameScript/BCS.js`. GemRB has no
BCS plugin — BCS loading lives in `GameScript::CacheScript` + `ParseBCS.cpp`, so
the engine GameScript module is the faithful home. This is the boot prefetch
dependency-scanning parser; the structural streaming reader stays
`core/GameScript/ParseBCS.js`. `boot.js` + the bcs/bcs-real-disc/parse-bcs tests
re-pointed; engine barrel exports the records. Gate green (2203/2203 demo).
boot.js core imports now: `createGameSources`, `extToType`, `mainLogger`,
`parseAre`, `parseAreEntities`.

### mainLogger absorbed into engine Logging (boot.js cleanup)

The convenience logger facade (`createLogger`/`mainLogger`/`LOG_LEVEL`/
`parseLogLevel`/`logFormat`) moved from `core/logging.js` (deleted, self-contained)
into `engine/core/Logging/MainLogger.js` — the behavioral logging port
(`LogLevel` threshold `Logging.cpp:80`, fmt-style `Log` `Logging.h:31`). The
structural `Logger`/`LogWriter`/`LogMessage` classes stay in `Logger.js`/`Logging.js`;
the two are complementary. `boot.js` imports `mainLogger` from engine; the core
resource modules (`game-sources`/`key-source`/`scheduler`/`world-area`) import it
transitionally (resolved when the resource pipeline moves). Engine barrel exports
the facade. Gate green (2203/2203 demo). boot.js core imports now:
`createGameSources`, `extToType`, `parseAre`, `parseAreEntities`.

### Resource pipeline + KEY importer absorbed (boot.js down to 2 core imports)

The behavioral resource pipeline moved from `@grb/core resources/` (deleted) into
`engine/core/Resources/`: `createGameSources` (= GemRB
`Interface::InitAddResourceSources`), `ResourceScheduler`, `DirectorySource`/
`KeySource`/`StaticSource`/`MemoryFilesystem`, `resource-types`
(`extToType`/`TYPE_BY_EXT`/`EXT_BY_TYPE`), and the platform `contracts` typedefs.
`chitin.key` decode (`parseChitinKey`/`ChitinKey`/`normalizeResRef`/`splitLocator`)
moved into `engine/plugins/KEYImporter` (from `core/formats/key.js`, deleted).
`bif`/`encr`/`base64`/`errors` stay core transitionally (the engine Resources
modules import them). `boot.js`, host, `apps/cli`, ~36 tests, and the 9 platform
adapters (JSDoc contract types) re-pointed to the engine. The engine barrel keeps
its structural `ResourceSource.typeExt` (distinct from the pipeline's; no core
consumer of the latter). Gate green (2203/2203 demo). **boot.js core imports now
only `parseAre`/`parseAreEntities`** (coupled to `composeAreaView`).

### ARE decode absorbed — boot.js is now fully core-free 🎯

The last two boot.js core imports (`parseAre`/`parseAreEntities`) moved into the
engine. The ARE byte decode/writer (`parseAre`/`parseAreEntities`/`Are`/`AREA_TYPE`/
`serializeAre`/`actorCreBytes`/`AF_CRE_NOT_LOADED`/`MAX_RESCOUNT`/`ARE_VARIABLE_SIZE`)
from `core/formats/are.js` + `are-writer.js` (both deleted) landed in
`engine/plugins/AREImporter/AREFormat.js`. **Split rationale:** merging the decode
into `AREImporter.js` (which mounts via `importArea` onto `Map`/`Scriptable`)
created a cycle — `Scriptable → AREA_TYPE → AREImporter → Map → Scriptable`
("Cannot access 'Scriptable' before initialization"). `AREFormat.js` is pure data
(only core primitives), so `Scriptable → AREA_TYPE → AREFormat` no longer cycles;
`importArea` stays in `AREImporter.js`. `boot.js`, the 6 engine `AREA_TYPE`
consumers, core `world/area`+`areas`, and the ARE tests re-pointed. The ARE
round-trip + real-disc area pins stay green.

**Milestone: `boot.js` now has ZERO `@grb/core` imports** — every one of the 12
flagged imports (avatarTablesFromUnhardcoded, createGameSources, extToType,
mainLogger, parse2da, parseAre, parseAreEntities, parseBcs, parseGam, parseTlk,
UNHARDCODED_BG2, UNHARDCODED_SHARED) is absorbed into its GemRB home in the engine.
Gate green (2203/2203 demo). Core still holds the remaining formats
(BAM/MOS/TIS/WED/DLG/SAV/image/audio) + primitives (BinaryReader/ByteWriter/errors/
encr/bif/base64) + composeAreaView, absorbed in subsequent rounds.

### DLG absorbed into engine DLGImporter (continuing core→engine)

`parseDlg` + the `DLG_TR_*` transition flags moved from `core/formats/dlg.js`
(deleted) into `engine/plugins/DLGImporter/DLGImporter.js` (alongside `importDialog`),
mirroring `DLGImporter.cpp`'s single-file location. `DialogHandler.js`, the dialog
tests, and the dialog harness re-pointed; engine barrel exports the flags. No
import cycle (`Dialog.js` imports only RNG, unlike the ARE/Map case). Gate green
(2203/2203 demo). Core now holds the rendering/image/audio formats + primitives +
`composeAreaView`.

### SAV absorbed into engine SAVImporter

`parseSav`/`serializeSav` moved from `core/formats/sav.js` (deleted) into
`engine/plugins/SAVImporter/SAVImporter.js`, mirroring `SAVImporter.cpp`. Like
INI/WMP, SAV has zero active engine consumers (the `SaveGame` wiring comes later);
only `sav.test` re-pointed. Core primitives imported transitionally. Gate green
(2203/2203 demo).

## 2026-11-17 — rendering group absorbed; Palette + RLE dual ports reconciled

The rendering decoders moved into their GemRB Importer plugins on the **canonical
engine Palette** (`core/Palette.js`, Color-array per `Palette.h`): BMP→`BMPImporter`,
BAM→`BAMImporter`, MOS→`MOSImporter`, TIS→`TISImporter`, PAL→`PLTImporter`,
paperdoll→`core/Paperdoll.js`. The sim-era `core/formats/palette.js` (rgba-buffer
Palette) and `core/formats/rle.js` were **deleted** — their logic reconciled into
the engine: `Palette` gained `fromBGRA`/`fromBGR`/`fromBGRX`/`fromRGBA` byte-loaders
(GemRB reads palette bytes into Colors then CopyColors, BAMImporter.cpp:107–121),
`applyPalette` (the Video-driver blit expansion), and `rgbaBytes`/`get` raster
accessors; RLE uses the faithful `core/Video/RLE.js` (`decodeRLEData(p,{w,h},ck)`).
The TIS AR1700 green-screen fixup now mutates `palette.colors` instead of a flat
rgba buffer. Verified byte-identical palette output vs the old core implementation;
the bam/bmp/mos/tis/pal/paperdoll real-disc tests stay green. `composeAreaView`
(core world/area.js) + host re-pointed to the engine plugins. Gate 2198/2198 (the
core rle.test duplicate removed; engine batch23-rle covers RLE). BinaryReader/errors
still imported from core transitionally; DataStream transport conversion follows.

## 2026-11-17 — primitives + software-raster helpers absorbed; core down to 3 files

- **errors**: `BinaryFormatError`/`UnsupportedFormatError` moved into
  `engine/core/errors.js` (the `includes/errors.h` home, alongside GEM codes;
  documented port additions over GemRB's GEM_ERROR returns). 31 consumers + 19 tests
  re-pointed (3203c90b).
- **software-raster helpers**: `RgbaCanvas` → `engine/core/Video/RgbaCanvas.js`,
  `composeAreaView` → `engine/core/Video/AreaView.js`, `keyAreaNames`/`loadableAreas`
  → `engine/core/Video/AreaCensus.js`. These are portable area-floor composition /
  census helpers used by the hosts (game/cli/harness); core `world/` + `render/`
  deleted. Browser travel probe PASS (AR0602 renders 32 sprites + floor, travels).

`@grb/core` is now **3 files**: `binary/reader.js` (the invented `BinaryReader`),
`binary/writer.js` (`ByteWriter`), `index.js`. Final step: retire `BinaryReader`/
`ByteWriter` by converting the remaining plugin transport onto the faithful
`DataStream`/`MemoryStream`, then delete `@grb/core`.

## 2026-11-17 — @grb/core deleted; engine self-contained (consolidation milestone)

The core→engine absorption completed: every decoder, primitive, and the software-
raster helpers now live in their GemRB homes inside `packages/engine`. The
`BinaryReader`/`ByteWriter` stream utilities moved to `engine/core/Streams/`
(transitional — the faithful `DataStream`/`MemoryStream` is the GemRB home; converting
plugins off `BinaryReader` is the remaining refinement). The 36 transitional core
tests + helpers + fixtures relocated to `engine/test/`. The **`@grb/core` package was
deleted**, its deps removed from engine/platform-node/platform-web/cli, workspaces
updated, `npm install` clean. AGENTS.md rule 4 now states "one self-contained,
platform-free engine" (do not reintroduce a separate core package). The engine is
independent and portable, mirroring GemRB's core/ + plugins/ tree; only canvas
drawing/sound/mouse+keyboard/fs remain platform-dependent (web UI target). Gate
2195/2195 (GRB_TEST_DATA), check + build:web clean, browser travel probe PASS.

## 2026-11-17 — boot worldmap loading (Interface::LoadGame WMP) + WMP direction fix

Studied GemRB's boot/start-game process (Interface::Main loop, LoadGame:2507 —
GAM import → UpdateActorConfig → WMP worldmap → SAV unpack → swap → OpenAux). The
engine's loadCampaignTemplate loaded the GAM but **not the WMP worldmap**, so
game.services.getWorldMap was undefined and world-map travel marking failed.

- **Fixed a real decode bug**: parseWmp used DIRECTIONS=8, but GemRB WMPDirection
  has count=4 (NORTH/WEST/SOUTH/EAST, WorldMap.h:27–34); 8 misaligned multi-area
  entries. Now 4 (test AREA_SIZE 272→240).
- **buildWorldMapArray** (WMPImporter) mirrors GetWorldMapArray/GetWorldMap/
  GetAreaEntry/GetAreaLink (WMPImporter.cpp:64–182), constructing WorldMapArray/
  WorldMap/WMPAreaEntry/WMPAreaLink from parseWmp. MOS/BAM map raster deferred to
  the world-map UI.
- **boot.loadCampaignTemplate** now loads worldmap.wmp (config.worldMap ?? "worldmap")
  and wires game.services.getWorldMap = FindAndSetCurrentMap(area) → GetWorldMap(idx)
  (Interface.cpp:1292–1302). Demo: 26 entries / 141 links; findNearestEntry(AR0602)
  → AR0500. Pinned by a boot.test demo-disc test. Gate 2196/2196.

Remaining boot gaps vs GemRB LoadGame/EnterGame: Calendar setup, UpdateActorConfig,
OpenAux save-dialog strings, full character generation (provisional fighter still).

## 2026-11-17 — UpdateActorConfig ported (boot difficulty config)

GemRB LoadGame calls UpdateActorConfig (Interface.cpp:2583 → Actor.cpp:1570–1633)
to refresh the static CFGCache from the config dictionary. The engine had the
seams (Actor.svc().difficultyLuckMod at RefreshEffects IE_LUCK, difficultySaveMod
in saves, difficultyDamageMod in Damage) but they were hardcoded 0/unpopulated.

Ported: `Difficulty` enum (Actor.h:101–109), static `CFGCache` (Actor.cpp:95–116),
and `updateActorConfig` — the difficulty slider (+1), Nightmare/HOFMode → Insane,
Story Mode → Easy + OHSMODE1/2 party spells, clamp Easy..Insane, and the difflvls.2da
mod trio (0=damage, 2=luck, 3=save). Sound/feedback fields cached for the deferred
audio layer. Actor.svc() now reads CFGCache; boot.loadCampaignTemplate calls
updateActorConfig with game/gameData/applySpell + a Difficulty-Level dictionary
bridge. Pinned by actor-config.test.js (5 tests). Gate 2201/2201.

## 2026-11-17 — verified parity: demo "newgame" cutscene targets absent CSJon

The runtime error `[Script] Failed to find CutSceneID target!` is **GemRB parity, not
a bug**. AR0602's area script calls StartCutScene("newgame"); EvaluateAllBlocks
(GameScript.cpp:1936–1992) resolves the first action's objects[1] as the cutscene
runner — `CSJon` (Irenicus). The demo AR0602 ships 31 actors (CSThief1 ×6, Rielev,
Ulene, Cania, Elyme, DuegarClanChief, Malaaq, Jaheira, Minsc, Imoen) but **no CSJon**
(demo has only helljon.CRE/helljon2.cre). getScriptableFromObject (Matching.cpp:348–391,
ported line-by-line) finds nothing and both GemRB (GameScript.cpp:1970) and the engine
log the identical ERROR. On a full install CSJon is present and the cutscene plays.
No code change warranted — suppressing it would deviate from GemRB.

## 2026-11-17 — BCS dual port reconciled (ParseBCS is the single parser)

GemRB has one BCS parser (core/GameScript/ParseBCS.cpp). The engine had two: the
faithful `ParseBCS.js` (runtime, used by GameScript/ScriptTables) and the sim-era
`BCS.js`/`parseBcs` (boot dependency scan + tests). Reconciled:

- **boot dependency scan** now uses `ParseBCS.readScript` (actionID/string0Parameter
  instead of parseBcs id/str0). Browser travel probe PASS — prefetch identical.
- **BCS.js retired from the engine** → `test/helpers/ParseBcsReference.js`, a
  test-only differential oracle preserving the parse-bcs.test real-disc cross-check
  (ParseBCS vs the independent decoder on 300+ scripts). Not part of the engine surface.
- `bcs.test.js` migrated to ParseBCS (faithful 7-field object layout: the "special 17"
  is objectFilters[0], OR flag is trigger.flags&16); redundant `bcs-real-disc.test.js`
  removed (parse-bcs.test:267 covers every demo script). Barrel BCS.js exports removed.
  Gate 2199/2199.

## 2026-11-17 — logging dual port analyzed (semantic nuance; reconciliation deferred)

The engine has two logging implementations: the faithful `Logging.js`+`Logger.js`
(Logging.cpp/Logger.cpp 1:1, used by Scriptable) and the self-contained sim-era
`MainLogger.js` facade (createLogger/mainLogger, used by boot + Resources + host).
**Key nuance:** they use OPPOSITE threshold directions. Faithful Logging.js keeps
GemRB's `msg.level >= LL` main gate (Logging.cpp:77–83; higher LogLevel = chattier,
FATAL=0..DEBUG=5), while MainLogger normalized to `level <= _level` (show warning
and more-severe — sane console behavior). MainLogger also adds `once()` dedup +
sink/env injection (documented port additions). Reconciling them is not a mechanical
merge: it must preserve the host's expected severity semantics while consolidating
onto the faithful Logger/LogWriter classes. Deferred for careful semantic handling;
BCS dual port reconciled this round (24fa2fba).

## 2026-11-17 — MoveNearerTo Point-overload crash fix + engine flow logging

**Crash fix:** `ToggleDoor` (Actions.cpp:2648) and `RemoveTrap` pass the closest-
approach **Point** to MoveNearerTo, which has a Point overload (GSUtils.cpp:1650) —
but the engine routed them to the Scriptable overload (`target.getCurrentArea()` on
a Point → TypeError). Both now call the faithful `moveNearerToPoint`.

**Engine flow logging** (owner request: clear logs of what happens + warnings for
any missed resource). The host-owned `mainLogger` (createLogger, LOG_LEVEL levels)
is injected through the engine `logger` seam; the host sets the level via
`?grbLog=<level>` (default MESSAGE). Added:

- Boot milestones (logger.message): game sources opened (resource count), boot
  tables loaded, campaign GAM loaded (NPC/party/global counts), worldmap loaded
  (areas/links), area parsed (actors/doors/containers/regions/spawn counts).
- Missing-resource warnings (deduped): TLK missing text strref (skips INVALID),
  2DA missing stats table (respects the silent flag, skips empty refs). Host
  warnMissing already covers BAM/sprite/animation gaps.
- Host event logs now inline JSON (script-action/combat/world/dialog) instead of
  collapsed `{…}`/`Array(n)`; `[render] sprites ready N/M` milestone.
  Browser-verified: boot flow + missing-table warnings (BACKSTAB/DIFFLVLS/VCDETAIL —
  demo lacks them; DIFFLVLS absence explains difficulty mods = 0) render clearly.

## 2026-11-17 — fix colorless party sprites (CRE colors → IE_COLORS stat range)

Party NPCs rendered as gray/brown paperdolls. Root cause: GemRB stores the 7 body
color bytes in the **IE_COLORS stat range** (CREImporter.cpp:1042–1046 reads them
into BaseStats[IE_COLORS+i]; Actor.cpp:7068 setColors slices that range), but the
engine's importCreature never copied parsed.colors into those stats, and the host
read a non-existent `actor.colors` field. Fix: importCreature now sets
base[IE_COLORS+i] = parsed.colors[i] (preserving IE_COLORCOUNT which shares the hair
slot, per upstream); the host reads BaseStats.slice(IE_COLORS, IE_COLORS+7) for the
paperdoll palette. Verified: IMOEN colors [25,61,45,13,23,22,0]; browser screenshot
shows Imoen/Minsc/Jaheira/fighter in their proper colors. (SetupColor/randcolr.2da
random-color remap remains a refinement for creatures storing random-color indices.)
Also moved the host `j` JSON-log helper to module scope (prefetchActorFrames used it
outside boot() → "j is not defined" boot failure).

## 2026-11-17 — fix right-facing sprites (draw-time mirror flip was never applied)

NPCs faced correctly left but always broken right. Root cause: the host draw call
sites passed `mirrored=false` to drawActorFrame unconditionally — mirrorsBodyFacing
existed but was never called. The cycle selection already folds the east half-circle
to the west art (stanceAnimRef SixteenToNine / cycleForStance foldOrientation), so
without the horizontal flip the east facing drew unflipped west art. Fix: actorFrame
computes `mirrored = mirrorsBodyFacing(body.row, orientation)` (Orient > 8 for
CODE_MIRROR/VHR2/BIRD, CharAnimations.cpp:1064–1067) into the cached sprite result;
the actor draw pass passes it to drawActorFrame (which flips around the BAM hotspot,
Animation.cpp:163–165). Browser-verified: PC forced east (12) vs west (4) renders
mirrored. Pinned by sprites-mirror.test.js (mirror law + SixteenToNine fold).

## 2026-11-17 — fix non-start-area party placement (AR0603 spawned mid-map)

The host boot used `initActorPos` (which reads the AR0602 START/STARTPOS tables) for
EVERY area, and fell back to map center when `entrances[0]` was missing. AR0603 has
0 entrances (verified in the ARE header), so the party landed mid-map. Fix: only the
start area uses initActorPos; other zones place the party at the entrance via
Map::resolveEntrance (Map.cpp:284–330) when a named entrance exists, else the south
map edge (canvas height−64, the Map.cpp:317 direction fallback) — never the center.
Browser-verified: AR0603 debug party now spawns at the south edge (1844,3136).
(Note: the engine's own travel via Map::useExit→moveToNewArea→resolveEntrance already
places correctly; this fixes the host's zone-picker/initial-load path.)

## 2026-11-17 — overhead speech, colored in-game log, HCStrings combat-label fix

**Overhead NPC speech** (owner request): dialog lines and game text now float above
the speaker's head (OverHeadText.cpp:158–196 presentation — ~6s lifetime, upward
scroll, fade, word-wrap, black outline). The engine owns the text model; the host
projects it (rule 5). Wired via onDisplayString + the dialog addLine seam. Browser-
verified: Jaheira's line renders above her head.

**In-game DOM log** (owner request): the combatlog panel now shows colored authors
(party green / hostile red / neutral amber via the EA ladder, getSpeakerColor) +
kind-colored text, and wraps long lines. Dialog panel authors colored too.

**HCStrings combat-label fix**: combat feedback showed dialog quotes ("Lea'liyl
14+7=21 : You have known us...") because the engine treated HCStrings enum values as
direct TLK strrefs. GemRB resolves them through DisplayMessage::StrRefs (strings.2da,
DisplayMessage.cpp:112–118): HCStrings[175]→14643 "Attack Roll", [177]→16460 "Hit",
[178]→16461 "Miss". Fix: export StrRefs, load strings.2da in boot (added to
BOOT_TABLES), prefetch the resolved strrefs, add a getHCString service, and route
Actor.js combat/damage feedback + the displaymsg facade through it. Browser-verified:
"Shadow: Attack Roll 3 + 10 = 13 : Miss". Gate 2203/2203.

## 2026-11-17 — creature display names + hover/TAB name-HP labels (GemRB-faithful)

**Display names**: the log showed script names ("CSJon") because dynamically created
creatures' TLK name strrefs were never prefetched (sync getString cache miss →
getName fell back to script name). GemRB resolves names at import (CREImporter.cpp:815–
825: SetName(GetString(LongStrRef),1); ShortStrRef==-1 → LongStrRef; SetName(...,2)).
Fix: importCreature applies the ShortStrRef==-1→LongStrRef fallback and warms the TLK
name cache via a new actorServices.prefetchString seam (fire-and-forget; resolves next
frame). CSJon now shows its TLK name ("Mage" in the demo) instead of the script name.

**Name/HP labels** (owner question — how GemRB does it): GemRB shows name+HP on HOVER
(TooltipText, GameControl.cpp:1189) and TAB toggles overhead names for visible actors

- HP ratios for the party (DisplayHeadHPNames:651–684, NAME_EVERYONE_ON_TAB). Implemented
  both: hoveredActor tooltip (name + HP/maxHP, EA-colored) and TAB toggle (showNames)
  drawing overhead labels. Not always-on by default — matches GemRB. Browser-verified:
  TAB shows FIGHTER 64/64 (green) + Jaheira/Minsc/Imoen/Shadow Thief (amber). Gate 2203/2203.

## 2026-11-17 — log cleanup: speakerColor crash fix + TLK warning aggregation

**Crash fix**: speakerColor called getStat on any display-string entity, but getStat is
abstract on non-Actor scriptables (InfoPoint/Trigger throw "Scriptable.getStat is
abstract"). AR0601's InfoTrigger4 text crashed the log. Guard: only read IE_EA when
Type === ST_ACTOR.

**TLK warning aggregation**: the demo dialog.tlk is a subset, so per-strref "missing
text" warnings flooded the boot log (23+ lines). GemRB's GetString just returns empty
for missing strrefs (no warning). The port diagnostic now aggregates missing strrefs
into one debounced summary per burst ("N missing text strrefs in dialog.tlk (demo
subset), e.g. ..."). Also removed the noisy per-boot Game.InitActorPos console.warn.
Browser-verified: AR0601 loads with no crash + a single TLK summary. Gate 2203/2203.

## 2026-11-17 — boolean IDS fix + missing-resource warnings (owner request)

**boolean IDS**: Minsc's dialog (and script conditions) use True()/False() triggers
resolved via boolean.ids (0 FALSE, 1 TRUE). It was absent from SCRIPT_IDS, so
"Missing IDS file boolean for symbol false)!" errored and dialog transitions (e.g.
opening his cell) failed. Added "boolean" to SCRIPT_IDS. Browser-verified: Minsc
dialog no longer errors.

**Missing-resource warnings** (owner: warn for anything missing needed for gameplay):

- Missing BCS scripts referenced by actors/areas now warn once each (readScriptStream,
  deduped) instead of silently loading a null script.
- GetScriptedAnimation's per-call console.warn flood replaced with a deduped VVC
  missing-effect warning via a boot service seam. (Full VVC BAM-factory loading +
  host render is a later milestone.)

Note: Imoen joining / assassin death at the end of the opening cutscene require the
full interactive dialog/cutscene flow to progress (headless tick probe doesn't trigger
JoinParty); the boolean fix unblocks True()/False() conditions but the cutscene
progression needs deeper script-flow verification. Gate 2203/2203.

## 2026-11-17 — straightforward faithful logs (owner: no dedup)

Owner: "no need for deduplication! just provide valid straightforward faithful logs."
Removed the TLK missing-strref aggregation and the missing-BCS/VVC dedup sets — each
missing resource now logs straightforwardly per occurrence (GemRB-style). Enriched the
CutSceneID error (GameScript.cpp:1970 logs the bare message + object dump in CUTSCENE
debug mode) to name the cutscene, the unresolved target object, and the sender inline:
'Failed to find CutSceneID target in cutscene "newgame": object "CSJon" not found
(sender "AR0602")'. Gate 2203/2203.

## 2026-11-17 — comprehensive warnings at silent-failure points (owner request)

Owner: warn at every potential problem place. Added runtime.log warnings where the
script actions previously failed silently:

- CreateCreature / ChangeAnimation: missing CRE named.
- Spell / item distance + cast-spell lookups: missing SPL/ITM named.
- 48 action handlers: getScriptableFromObject target null now warns the action ID
  (was a bare `if (!target) return;`).
  These join the existing missing-BCS/VVC/TLK/2DA/IDS warnings. All straightforward
  per-occurrence (no dedup, per owner). Gate 2203/2203.

## 2026-11-17 — opening cutscene/recruitment diagnosis (faithful behavior confirmed)

Drove the opening interactively in the browser:

- The `newgame` cutscene's block0 runner is CSJon (spawns via AR0602 area script
  CREATECREATURE csjon when a PC is present). Blocks 1–3 target PLAYER2/3/4 (object
  filters 22/23/24); in single-player those party slots are empty, so PlayerX returns
  null and EvaluateAllBlocks logs "Failed to find CutSceneID target" — **faithful**
  (GemRB Objects.cpp PlayerX + GameScript.cpp:1970 behave identically). Not a bug.
- Imoen's dialog starts correctly (Imoen10: "Wake up! Come on, we have to get out of
  here!" with 3 options). JoinParty lives deeper in IMOEN.dlg's transition tree; she
  joins when the player navigates to the join option. The recruitment mechanism is
  wired (dialog starts, options render, transitions compile JoinParty).
  So the opening is functional; recruitment is interactive dialog navigation, not an
  automatic script event. The earlier headless "Imoen not joining" was a probe artifact
  (no PC → area script idle; no dialog navigation).

## 2026-11-17 — VVC visual-effect pipeline (load + host render)

Implemented the VVC pipeline (GameData::GetScriptedAnimation, GameData.cpp:239–257):

- Cache: prefetchVvc (VVC bytes) + prefetchBamFactory (parseBam → AnimationFactory with
  frames decoded to Sprite2D, since Animation.mirrorAnimation reads Frame.x/y). The
  dependency scan prefetches VVC + its referenced BAM (header Anim1ResRef at offset 8)
  for CreateVisualEffect actions.
- getScriptedAnimation service (actorServices + gameData services): VVC bytes →
  ScriptedAnimation.loadVVC, else BAM factory → loadAnimationFactory (GemRB fallback).
- Host renderVvcEffects: advances the VVC phase machine (updateDrawingState) and blits
  the current frame Sprite2D pixels (cached ImageBitmap) at the actor + XOffset/YOffset/
  ZOffset; expired VVCs dropped from vfxQueue.
  Browser-verified: spcloud1 cloud puff renders above the fighter. spcloud1/spentang load
  (16 anims); icrmpari1's BAM is absent from the demo (warns). Gate 2203/2203.

## 2026-11-17 — paperdoll dual port reconciled (one canonical SetupPaperdollColours)

Paperdoll.js setupPaperdollPalette and CharAnimations.setupPaperdollColours were two
independent ports of GemRB SetupPaperdollColours (CharAnimations.cpp:2930). Verified
byte-identical output (0/1024 palette bytes differ for IMOEN colors), then made
setupPaperdollPalette delegate to CharAnimations.setupPaperdollColours (the GemRB home),
adapting the Palette[] gradient table to its getPalette16 (Color[]) lookup. Paperdoll.js
now only owns the BMP row-palette loader (palettesFromImageRows, Interface.h LoadPalette).
Paperdoll tests + full gate stay green; host colors unchanged.

## 2026-11-17 — logging dedup: MainLogger reuses faithful LogLevel

MainLogger.js (host-facing diagnostic seam, createLogger/mainLogger) defined its own
LOG_LEVEL enum duplicating Logger.js LogLevel. Now imports + re-exports LogLevel from
the faithful Logger port (LEVEL_NAMES filters the `count` key). Clarified roles:
MainLogger is the host adapter injected via the engine logger param (normalized
threshold for sane console diagnostics); Logging.js/Logger.js is the engine-internal
faithful GemRB logging (logMsg msg.level >= LL, Logging.cpp:80). They share LogLevel;
MainLogger is the host seam, not a second engine logging law. Gate 2203/2203.

## 2026-11-17 — BinaryReader fully retired (all 15 plugins on faithful DataStream)

Completed the BinaryReader retirement: GAM (explicit bounds checks throwing
BinaryFormatError on out-of-range to preserve test expectations; chained seek/skip
refactors; entity .pos reverted in writer) and ACM (BitReader .remaining→(size-Pos),
readU8→readByte). Fixed DataStream.readRTrimString to decode windows-1252 (IE
StringFromCString law) instead of latin1. Deleted BinaryReader.js + the redundant
reader.test.js (streams.test.js comprehensively covers the faithful MemoryStream/
DataStream transport) + the barrel export. No engine code uses BinaryReader; the
invented reader abstraction is gone — all resource decoding rides GemRB's DataStream.
Browser travel probe PASS. Gate 2195/2195.

## 2026-11-17 — SetupColor / randcolr.2da random-color remap (CREImporter.cpp:761–799)

Implemented the RANDCOLR.2DA color transformation: CRE color bytes that are random
indices (randcolr.2da row 0, cols 1..N = 201..253) remap to a random gradient from that
column; unknown indices fall back to the first column (browns). Cached like the upstream
static randcolors map. The remapped byte is replicated (t |= t<<8 | t<<16) into the
IE_COLORS dword as upstream; IE_COLORCOUNT (hair slot) preserved across the copy.
Added randcolr to BOOT_TABLES (the loadTable seam reads the prefetch cache). Verified:
CSTHIEF1 raw [226,242,241,201,228,226,200] → gradients [27,64,65,13,21,30]. Gate 2195/2195.

## 2026-11-17 — spell cast → projectile delivery verified + pinned

Investigated the "assassin not dead" report: the cast pipeline (Scriptable.castSpell →
castSpellEnd → createProjectile → Projectile.update/doStep/payload) is complete and
functional. The earlier headless probe used a bare Game.update (which does not tick
projectiles); the correct tick is GlobalTimer.update → Map.updateEffects/updateProjectiles
(GlobalTimer.cpp:170–171), exactly as the host runs it. Verified: a forced magic missile
(SPWI112) on CSTHIEF1 deals 4 damage (HP 5→1) and consumes the projectile. Pinned with
spell-cast-delivery.test.js (real-disc). Updated the stale Projectile "Stage 2 deferred"
header (Update/DoStep/Payload are landed; Draw/trails are host seams). The cutscene
FORCESPELL path rides this same pipeline. Gate 2196/2196.
