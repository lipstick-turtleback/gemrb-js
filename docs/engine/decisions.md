# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md) and [early boot](archive/decisions-early-boot.md) preserve the earlier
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

## 2026-11-17 — report scripted area transfer failures

`MoveBetweenAreasCore` (`GSUtils.cpp:1382–1417`) loads synchronously in GemRB,
but the browser cache can miss when a one-shot scripted transfer executes.
Unlike the clicked-exit path, this action is currently consumed without retry.
Add engine diagnostic events for this failure and successful cross-area actor
transfers, and log them in the browser. Same-area placement emits neither;
idle ticks produce no transfer messages. These diagnostics do not implement
the missing async retry, an authored-campaign blocker documented in
`specs/area-boot-sequence.md`.

## 2026-11-17 — scripted destination loading and BG2 new-game audit

GemRB's `MoveBetweenAreasCore` obtains maps synchronously (`GSUtils.cpp:1382–1389`).
The browser prepares ARE data, terrain and floor asynchronously. Travel action
dispatch now retains an action and its queue while the host prepares an uncached
destination, then retries; a failed preparation reaches the ordinary failed-load
path and emits a diagnostic for persistent actors. Nonpersistent actors retain
the movement-effect path; its direct fallback still needs asynchronous handling
if the effect is unavailable. The host suspends subsequent ticks and its logical
clock during map/view loading. An already-running map update may finish first,
so this is not yet an exact synchronous-load boundary. Headless tests cover
ordering, failure, entry parameters and an overridden target.

Audited the BG2 entry path from `GUIScripts/bg2/Start2.py:124–131`,
`CharGen.py:10–22`, `CharGenEnd.py:26–140`, `Game.py:20–24`,
`core/Interface.cpp:853–875,2507–2609`, and `core/Game.cpp:393–430`.
Recorded the reference sequence and browser gaps in `specs/bg2-new-game-audit.md`.
In particular, the provisional protagonist, incomplete save path, permissive
missing campaign resources and changed map/roster initialization order remain
to be resolved and validated in the live browser.

## 2026-11-17 — install the global campaign script and fix initial roster order

The setup audit found Game's global BCS slot was empty. GemRB installs
`core->GlobalScript` in `Game.cpp:69–72`, defaulting to `BALDUR`
(`Interface.h:370`); `Interface.cpp:2653–2657` replaces it on a master-script
change. Boot now prepares the global script and its static dependencies and
installs it after runtime construction, an injection-order deviation. Reuse
the area's dependency walker rather than introducing another BCS parser.
The real demo's BALDUR PlayEndMovie response changes a global through the
ordinary game loop, pinned headlessly; a synthetic cyclic cutscene dependency
graph verifies preparation terminates.

The host now creates/positions the provisional protagonist and consolidates
the roster before map entry (`Interface.cpp:864–874`, `Game.cpp:393–430`).
The opening test follows that order, verifies the actor attaches exactly once,
and still reaches Imoen's rescue dialogue. Browser observation renders AR0602
with one PC and 32 sprites. NEWGAME's three absent optional Player2–4 runners
remain errors as in GemRB (`GameScript.cpp:1960–1974`), but the diagnostic now
includes object filters so it identifies those selectors. Full browser opening,
travel and save continuity remain to be verified.

The same audit found Game's constructor table service missing from boot.
Wire `loadTable` to GameData so `mastarea.2da` populates master-area names
(`Game.cpp:76–84`); the real-demo boot test verifies all authored row names
are registered, rather than leaving every loaded area ordinary.

## 2026-11-17 — stage required campaign resources before applying state

Follow `Interface.cpp:2507–2511,2573–2589,2607–2609`: validate required NPC CREs
and the WMP before applying the fresh GAM's state. This bridge still owns an
empty Game rather than swapping a live Game pointer; the fresh-only guard is
explicit. Missing/invalid resources reject loading and leave globals, NPCs,
clock and worldmap unapplied, so the engine can retry. Missing NPCs previously
warned and were omitted; GemRB's `GAMImporter.cpp:191–195,475–484` hands each
result to `AddNPC`, whose actor requirement is visible at `Game.cpp:955–970`.
Rejecting an invalid actor is our controlled failure rather than continuing
with an incomplete campaign. Synthetic and real-demo tests pin the rejection
and successful retry.

Wire the existing `Game.resolveItemExpiry` after restoring the clock and NPC
roster, matching `GAMImporter.cpp:198–200`. A headless test pins that ordering.
Movies remain intentionally skipped and audio output deferred per owner;
gameplay and authored script state retain GemRB's sequence.

Additional finding for the pending default-variable path: despite its current
comments, `VarFile.js`'s 40-byte record size is wrong. GemRB's PST-specific
`Interface.cpp:1855–1884` reads 40 text bytes **plus** a dword, skips the first
record and filters the scope. Documented this 44-byte correction in the setup
audit and save spec before anyone connects the parser to startup.

## 2026-11-17 — execute End-dialogue transitions and recruit Imoen

The stronger opening test exposed a real regression: the boot End button wrote
`DialogChoose=-2`, directly ending the conversation and discarding its final
transition actions. GemRB's End and Continue buttons both call
`GUIWORLD.CloseContinueWindow` and choose `DialogOption`
(`GUIScripts/GUIWORLD.py:69–103`). Follow that flow; the demo's final rescue
transition now executes `JoinParty()`, retains the original Imoen actor, removes
her from the NPC store and assigns `IMOENJ`. Prefetch PDIALOG and its joined/
post-party dialogue variants before importing the creature so these synchronous
actions and later conversations can load their authored resources. The opening
test verifies recruitment and the joined dialogue instead of accepting only a
closed window and successful walking. The pre-existing diagnosis above did not
exercise that final transition and overstated recruitment coverage.

Expose actual party joins/departures through engine diagnostics and project
them to the browser console. Duplicate joins/leaves and idle ticks remain
silent, pinned by a headless test. Movies stay skipped and sounds deferred.

The owner asked for a quick UI refresh, then clarified that it should remain a
minimal gameplay test harness. Keep the active plain-DOM host rather than
recreating the archived Preact application. Use a wrapping toolbar, collapsible
debug controls, readable dialogue/actions and a full-height canvas; preserve the
existing IDs and engine command paths. ResizeObserver tracks the real viewport
when toolbar text wraps. World keyboard shortcuts no longer intercept focused
host controls, and Shift-Tab can leave the canvas. This is interim host chrome,
not a port of the original CHU UI.

## 2026-11-17 — corpse state and level actor-loading audit

The user's standing-thief screenshot exposed a lost live-import field:
AR0602 places six DSTHIEF creatures whose CRE carries HP 5 and STATE_DEAD
(0x800). Preserve MC flags, XP value, XP, gold and state in BaseStats, including
the HP<=0/signed-negative-XP death sentinel (`CREImporter.cpp:829–844`).
`InitStatsOnLoad` already selects corpse/sleep poses and flags
(`Actor.cpp:6177–6211`); it now receives the original state. Synthetic and
real-disc tests pin the poses and all six authored corpses.

`GetMap` used a shortcut instead of the existing `LoadMap`, missing
`InitActors` on newly entered areas. Route it through the canonical method,
wire the resource factory to `loadMapResource`, and treat an absent fresh-game
SAV extractor as GEM_OK (`Game.cpp:847–889`). Remove manual host/test duplicate
initialization. Tests pin initialization once and real travel destination
backlinks.

Port the ARE actor overrides from `AREImporter.cpp:1100–1180`: embedded CRE
selection, destination/home, walk radius, spawned state, schedule, name
override, orientation, talk count, removal time, nonempty script overrides
(including NONE clearing), and RefreshEffects. Use the same CRE importer for
embedded and external data. Synthetic serialized-ARE tests cover embedded
corpses without an external resource; real AR0603 verifies its actual external
CRE sources and actor links. Corrected the older avatar spec's "embedded"
label for Frennedan. IWD2 flags/difficulty and restoring live CRE stored effects
and spellbooks remain audit follow-ups. Movies stay skipped; sounds deferred.

## 2026-11-17 — dialog panel: pinned choices + scrollable auto-bottom speech (host UI)

Owner request: the dialog window must be flexible — answer buttons (1, 2 or 5) always
visible pinned at the dialog bottom, while the speech text is scrollable, fills all
leftover space, and is always scrolled to the bottom. Restructured #dialog from a single
overflow:auto box (which pushed choices out of view) into a flex column: #dialog-lines
flex:1/min-height:0/overflow-y:auto (scrollable speech), #dialog-options flex-shrink:0
(pinned choices). Host shows display:flex; scrollDialogToBottom() targets #dialog-lines
on every added line and rendered choice. Verified with a 25-line/5-choice synthetic
dialog: choices fully visible within the panel, speech scrollable and scrolled to bottom.

## 2026-11-17 — fx_play_visual_effect (opcode 215) VVC limb wired + area VVC render

The cutscene spells (SPIN726/720/794) carry opcode 215 (PlayVisualEffect) + 174
(PlaySound). The handlers existed (fxPlayVisualEffect/fxPlaySound) and effects.ids binds
215→PLAYVISUALEFFECT, but ctx.playVVC was never wired in fxctx, so VVC effects never
played. Wired fxctx.playVVC (FXOpcodes.cpp:6123): GetScriptedAnimation(fx.Resource),
setPos (effect point for Parameter2==2 else target), playOnce, sticky→target.addVVCell
else area.addVVCell. Host: generalized renderVvcEffects to renderVvcQueue (uses each
VVC's own Pos) and render map.vvcCells (Map.AddVVCell) each frame. Pinned with
fx-play-vvc.test.js (real SPIN726 215 feature → area VVC cell). Gate 2218/2218.

## 2026-11-17 — ForceSpell dependency prefetch: cutscene spells now cast + apply

The cutscene FORCESPELL actions (SPIN726/720/721/794) aborted silently: resolveSpellName's
existence check uses the cache getSpell, but the BCS dependency scan skipped spell actions
(they carry the spell in int0/resref0, not string0, and the scan's `if (!string0) continue`
dropped them). Added a scan branch prefetching Spell/ForceSpell spells via
prefetchParsed(res,"spl",objParser(parseSpl)) (prefetchSpell is only a service method, not
in cache scope — a ReferenceError there had rejected the whole area scan). Browser-verified:
cutscene VVC cells peak 44 and the player takes spell damage (84→82); previously no effects
applied. Note: these spells target PLAYER1 (the torture cutscene), not the assassin; the
assassin's death is a separate later script event. Gate 2218/2218.

## 2026-11-17 — VVC spell blend/alpha fix (host render)

Spell VVCs (Transparency=BLENDED 0x8) rendered as opaque black boxes: the host drew the
BAM frame source-over, so the black padding pixels obscured the scene (and read as
"ghosting"). GemRB ScriptedAnimation::Draw blends BLENDED with ONE_MINUS_DST (black src
invisible) and TRANSPARENT with HALFTRANS. Host renderVvcQueue now sets
globalCompositeOperation="lighter" for BLENDED and globalAlpha=0.5 for TRANSPARENT,
wrapped in save/restore so the per-frame clear stays source-over (no accumulation).
Browser-verified: the lightning/ring spell now draws as an additive glow, black padding
transparent. (IE_VVC.BLENDED=0x8, TRANSPARENT=0x2; ScriptedAnimation.cpp:562–566.)

## 2026-11-17 — sticky spell VVCs: dedup + follow + timeout (no accumulation trail)

Targeted (sticky, Parameter2==1) spell VVCs accumulated a trail as the target moved:
fx_play_visual_effect re-applied each tick added a NEW VVC every time. GemRB
(FXOpcodes.cpp:6141–6149) reactivates an existing cell instead (GetVVCCells range) and
only adds on FirstApply. Added that dedup to fxPlayVisualEffect; playVVC now bounds a
sticky cell's life to the effect duration (setDefaultDuration, loops not playOnce) and
the host draws actor-attached cells at the actor's current Pos (follow) and prunes the
vfxDict multimap on expiry so re-apply never reactivates a dead cell. Pinned: 5 sticky
re-applies → vfxQueue=1/vfxDict=1. (fx-play-vvc.test.js sticky case.)

## 2026-11-17 — explosion spread/fragment children + center VVC (Projectile.cpp)

Implemented the explosion limbs that were stubs: SpawnChildren (1675–1712, child count
(radius+15)/16 with APF_FILL/SPREAD/BOTH/MORE multipliers; FILL expires previous children
so they don't accumulate and switches to SCATTER after the first application),
SpawnFragments (1476–1489, fragment grid over the radius), SpawnChild tail (register child
in this.children + update so UpdateChildren expires it), and InitExplodingPhase1
(1491–1545, center explosion VVC via getScriptedAnimation + playOnce/setBlend + addVVCell).
Wired projectileServices.createDefaultProjectile/getScriptedAnimation/randomFlip/
playAreaSound. Host draws projectile children (DrawChildren) + decodes their BAMs.
Pinned with projectile-explosion.test.js (count/FILL-expiry/MORE/BOTH). Gate 2223/2223.

## 2026-11-17 — faithful actor animation frame timing (replace interim ANIM_FRAME_MS)

The host animFrame used a fixed 100ms/frame (10fps). GemRB Animation.cpp NextFrame times
frames by the cycle fps (ANI_DEFAULT_FRAMERATE=15; animfps.2da absent in the demo → all
default). The sprite cache now carries a createAnimation state (fps/once) and animFrame
advances it via advanceAnimation (Animation.cpp:105–117 catch-up + wrap/once-hold), falling
back to ANIM_FRAME_MS only for caches without an anim. Pinned in anim.test.js (fps loop +
once-hold). Boot-plan render-fidelity item 3. Gate 2225/2225.

## 2026-11-17 — PRO per-orientation projectile cycle mapping (CreateOrientedAnimations)

projectileFrame used orientation % cycleCount (interim). Now faithful
Projectile.cpp:99–140: Aim=cycleCount; 16→orient, 9→SixteenToNine[orient] (+mirrorX past
south), 5→SixteenToFive2[orient] (right-half mirrorX; mirrorY quadrants a host limb),
else single seq cycle 0. Added SixteenToFive2 (Projectile.cpp:32) to Orientation.js +
barrel. Host passes frame.mirrored to drawActorFrame for projectiles + children.
Pinned in anim.test.js (16/9/default). Boot-plan render-fidelity item 3. Gate 2227/2227.

## 2026-11-17 — area-animation InitAnimation flags (Active/Mirror/BlendBlack/RandStart)

Host area-anim draw ignored the ARE animation flags. Added areaAnimStartFrame
(AreaAnimation.cpp InitAnimation: stored frame + RandStart random offset, memoised) to
the existing core/AreaAnimation.js, and host areaAnimFrame honoring Active (invisible
otherwise), sequence cycle, Mirror (mirrorX), BlendBlack (additive). Restored the
AreaAnimation class (a prior draft had clobbered it; AREImporter imports it). Demo
AR0602: 30/31 animations Active. Pinned in anim.test.js. Render-fidelity item 3.
Gate 2231/2231.

## 2026-11-17 — GetNextAreaAnimation NotInFog bit fix + assassin-death data gap

GetNextAreaAnimation used `a.flags & 1` (Active) for the fog check; GemRB uses NotInFog
(0x80). Fixed to AreaAnimationFlags.NotInFog; cleared the stale warn; pinned with
map-area-animation.test.js (explored/NotInFog/schedule).

Assassin death traced: m05pcspy.bcs block0 = `Global("ar2800m05spiesdie") → DESTROYSELF`.
The engine runs this correctly, but the global's setter is absent from the demo subset
(not in newgame/AR0602/AR2800 scripts; CSJON.dlg missing). So the assassin not dying in
the demo is a DATA gap (missing setter script), not an engine bug — the death flow and
script trigger are verified working.

## 2026-11-17 — item usability law completed (ITM bitmask + itemuse + ResolveTableValue)

The usability chain was broken in three places: (1) ITMImporter skipped the 0x1e
UsabilityBitmask + min-ability/kit bytes (GemRB ITMImporter.cpp:142–156) — now parsed and
mapped in importItem; (2) itemuse.2da wasn't prefetched so GetItemUse returned [] — added
to BOOT_TABLES; (3) Actor.CheckUsability's resolveTableValue service was unwired — added
GameData.resolveTableValue (Actor.cpp:10117–10166, classes/racetext split lookup via
clastext/racedata) and wired it into actorServices. Verified: mage cannot wear PLAT01,
fighter can; EnforceUsability moves unusable equipped armor to the backpack. Pinned with
inventory-usability.test.js; cleared the EnforceUsability/Unusable stale warns.
Gate 2237/2237.

## 2026-11-17 — overhead combat presentation: damage number + criticals only (owner)

Owner: overhead should show only the actual damage (no attack-roll formula), except
criticals. The log keeps the full "Attack Roll X + Y = Z : Hit/Miss". Host onDisplayString
now routes through overheadFor(): criticals pass through; attack-roll lines are log-only
(null overhead); damage strings ("X did N damage to Y", "Damage (N)", "Takes N …") reduce
to the number N. View-layer change (rule 5); engine feedback unchanged.

## 2026-11-17 — quickslot law verified (GetQuickSlot / SetEquippedQuickSlot)

GetQuickSlot (magic-slot override, no-PCStats fallback) and SetEquippedQuickSlot
(equip quickslot weapon/header, fist-slot fallback) match GemRB Actor.cpp:9352–9401.
Cleared the GetQuickSlot stale warn; pinned with quickslot.test.js (magic override +
equip). Boot-plan item 1 (quickslots) engine side verified. Gate 2239/2239.

## 2026-11-17 — shield/offhand + ranged equip laws verified

CanUseShieldSlot (two-handed/not-offhand → TwohandedUsed, ranged → NoRangedOffhand,
empty → count) and CanEquipRanged (cursed → fist/false, best ranged damage) match GemRB
Inventory.cpp:2002–2015/1754–1788. Cleared stale warns; pinned with
inventory-shield.test.js. Gate 2241/2241.

## 2026-11-18 — equipment part z-order tables (GetZOrder)

GetZOrder relied on unwired services.zOrderMirror16/zOrder8. Added the faithful
ZORDER_MIRROR16/ZORDER_8/ZORDER_TWOPIECE tables (CharAnimations.cpp:18–47) as module
constants and switched getZOrder to them (weapon/shield flip behind/in-front of the torso
per orientation). Cleared the warn; pinned with charanimations-zorder.test.js.
Gate 2244/2244.

## 2026-11-18 — CharAnimations AddLRSuffix stance law verified

AddLRSuffix (LR avatar stance → g2/g1 suffix + cycle block, east "e" mirror for
orient>9) matches GemRB CharAnimations.cpp:2369+. Cleared the stale warn; pinned with
charanimations-lrsuffix.test.js (attack/cast/shoot/walk/ready + east mirror). Part of the
CharAnimations (55%) long tail. Gate 2249/2249.

## 2026-11-18 — CharAnimations two-file + VHR suffix laws verified

AddTwoFileSuffix (g1 + stance cycle blocks + east "e") and AddVHRSuffix (weapon-type
attack prefixes a1-a9/sa-sx-ss, SixteenToNine cycle, awake g17+63) match GemRB
CharAnimations.cpp. Cleared stale warns; pinned in charanimations-lrsuffix.test.js.
CharAnimations long tail continues. Gate 2252/2252.

## 2026-11-18 — WED wall geometry: buildWallPolygons (occlusion data step)

Added WEDImporter.buildWallPolygons(wed) → WallPolygon[] (ReadWallPolygons → baseline +
flags), skipping null/degenerate/zero-area slots. Exposed via the barrel. Pinned
WallPolygon.pointBehind (no-baseline/disabled/baseline-split) + real-disc AR0602 build.
This is the data half of the deferred "WED geometry commit"; host occlusion draw follows.
Gate 2282/2282.

## 2026-11-18 — host wall occlusion (painter-sorted wall redraw)

Wired the WED wall geometry into the host draw: buildWallPolygons(area.wed) cached per
area; wall polygons join painterOrder at their bottom row (BBox.y+h); drawWall clips to
the polygon and re-blits the baked floor region, covering actors behind (north) while
actors in front (south) draw over it — the painter-sort approximation of GemRB's wall
stencils (Map.cpp:983–985, rendering-order.md). Browser-verified AR0602 (no regression,
walls occlude correctly). Completes the WED geometry commit's visible half. Gate 2282/2282.

## 2026-11-18 — Map wall-geometry queries (BehindWall/WallsIntersectingRegion/GetNextPile)

Added AreaMap.setWallGeometry(wed): builds the polygon table (wallPolygonFromRecord,
sparse by index) + resolves readWallGroups buckets to WallPolygon objects;
wallsIntersectingRegion lazy-loads it and uses WF_DISABLED=0x80 (was &1). BehindWall
delegates. Host calls map.setWallGeometry(area.wed) alongside the painter walls.
GetNextPile iterates pile containers only. Cleared warns; pinned (real-disc AR0602 +
synthetic pile). Gate 2291/2291.

## 2026-11-18 — holistic browser verification (integrated game)

After the audio/occlusion/overhead/VVC work, a full browser boot of AR0602 (debug party)
renders correctly with no page errors: party selection circles + HP bars, wall occlusion
over the cage geometry, ground loot pile, and the item action bar. Combat/spell/dialog
paths exercised in prior probes; the integrated loop (boot → render → input → tick) is
stable. Gate 2310/2310.

## 2026-11-18 — milestone: zero unverified mechanical-port warnings

Across rounds 30–97 every `unverified, mechanically translated` warning in
packages/engine/src was checked against the GemRB C++ oracle and cleared (behavior
verified + unit-pinned, or confirmed a thin host-service delegation). CharAnimations,
FogRenderer, Projectile, Video, Actor, Game, GameControl and Map are fully verified;
the last eight (PurgeArea/SetTileMapProps/DrawOutline/Container.Draw/CreateAnimations/
Inventory.dump/Game.DrawWeather/EffectQueue.dump) cleared this round. The portable core
now carries no unverified mechanical-port warnings; ~2389 unit tests pin the laws.
Remaining work is host-side GUI/raster polish and the deferred full game-UI milestone,
not unverified engine behavior. Gate 2389/2389.

## 2026-11-18 — host BAM-smoothed fog borders

Wired the host fogRenderer to the fogowar BAM: services.blitGameSprite draws the
edge/corner sprite at the cell (world transform) with the per-direction BAM_FLAGS mirror

- HALFTRANS alpha; fogSprites loaded async (N/W/NW frames, S/E/SW/NE/SE share via mirror).
  Falls back to hard-cell fill when fogowar is absent. Browser-verified AR0602: feathered
  fog boundary, no regression. Completes the FogRenderer border law end-to-end. Gate 2392/2392.

## 2026-11-18 — round 100 milestone: faithful portable engine + playable web host

At round 100 the engine core is a fully-verified GemRB mirror (zero unverified
mechanical-port warnings; ~2393 unit tests): combat hit chain, effect queue (~50+
opcodes), script engine, spells/projectiles, dialog, stores, travel, level-up, GAM/SAV
save/load, animation selection (CharAnimations), fog of war (incl. BAM-smoothed borders),
wall occlusion, day/night tint, and audio (ACM/WAV) all ported + pinned. The web host
(apps/game) boots from a real folder and plays: render (floor/actors/VVC/fog/occlusion/
tint), input (select/move/attack/talk/cast), overhead damage-only text, flexible dialog.
Drawing/sound/input/filesystem are the only platform seams. Remaining: the deferred full
game-UI milestone (CHU/BAM windows/GUI scripts) and host raster polish; the assassin
death is a documented demo-data gap (engine side verified). Holistic browser probe at
round 100: stable, no page errors.

## 2026-11-18 — host game-UI: real CHU inventory window renders (milestone)

Added apps/game/gui-window.js renderGuiWindow: decode a CHU window (background MOS +
Button/Label controls) to a canvas via the ported CHUImporter/createWindowFromChu +
loadBamFont + parseMos/parseBam, resolving label strrefs through the TLK cache. Wired an
'I' toggle in the host. Browser-verified: the original BG2 INVENTORY window (INVENTOR
MOS, REALMS/STONESML BAM-font labels, guictrl button-slot frames) renders from the
original data. Dynamic "<NO TEXT>" labels are runtime GUI-script strrefs (expected for a
static render). Also fixed the GUI barrel exports (biome had reordered specifiers,
breaking earlier anchor-based export insertions). Gate 2415/2415.

## 2026-11-18 — host game-UI: inventory/record/store windows ('I'/'R'/'S')

Generalized the host GUI overlay to multiple cached CHU windows: 'I' GUIINV win2
(inventory), 'R' GUIREC win2 (character record), 'S' GUISTORE win2 (buy/sell). All three
render from the original MOS backgrounds + BAM-font labels + guictrl button frames via
the ported pipeline; browser-verified. Dynamic values (stats/prices/item names) are
GUI-script tokens pending the GUIScript layer. Gate 2415/2415.

## 2026-11-18 — opening cutscene spell visuals expire

Opcode 215 now owns the complete VVC lifecycle in its engine handler. The
temporary canvas host advances the area and actor queues through their engine
methods before presenting the current frames. This prevents a refresh from
replaying a one-shot visual and lets sticky cells finish when their effect ends.
The demo regression exercises the original opening spells and advances game and
animation clocks headlessly. See [PlayVisualEffect](specs/effects.md#playvisualeffect-opcode-215).

## 2026-11-18 — actor health, speech and combat labels in the web host

Use one DOM stack above the BAM cycle for the actor's name, HP ratio and health
bar. Keep speech and damage in dedicated rows with independent lifetimes.
Carry the script's overhead flag through boot feedback and drive damage labels
from positive damage events on the target. The combat log uses the structured
attack result, roll and modifier. See [Overhead speech](specs/rendering-order.md#overhead-speech).

## 2026-11-18 — dialog UI redesign, cutscene camera/fade/shake, audio, area narration

- Dialog control now shows only the most recent message + answers; the answer area
  reserves 4 button rows (fixed height, scrolls when >4) so the panel does not jump
  between phases. The full conversation goes to the game-log window (200-line buffer)
  - debug console.
- Cutscene camera/fade/shake (audit bug 4): the script runtime now shares the global
  timer (runtime.timer); the boot GameControl viewport stub actually pans/shakes and
  notifies the host; the host syncs its real camera region (setViewportRegion) so
  MoveViewPoint centering uses the true viewport size (was 0x7fff -> negative goal ->
  stuck cutscene), follows the engine viewport, and draws the fade overlay. The intro
  now progresses past CSJon to Imoen's dialog.
- Audio wired (owner): host uses the platform Web AudioService (ACM/WAV); boot
  resolveSpeech resolves the TLK soundRef, plays it, and sets the speaker wait from the
  audio length (audit bug 5, GSUtils.cpp:524–557); DisplayStringWait honors the audio
  wait (round only as fallback). soundDurationMs reads the ACM/WAV header without a
  full decode.
- Area narration / info-trigger text (DS_AREA/DS_NONAME) renders as a wall-of-text
  world overlay (#worldinfo) + a speaker-less log row, never as an NPC dialog replica.
- spell-cast-delivery test: deterministic clock (was Date.now-flaky).
  Gate 2417/2417.

## 2026-11-18 — Cutscene-mode wiring audit (Interface::SetCutSceneMode / InCutSceneMode)

Audit of boot → cutscene flow against GemRB found the boot.js GameControl stub
diverging from `Interface` (Interface.cpp:2429–2463):

- `InCutSceneMode(checkDialog = true)` is the screen flag **or** in-dialog; the stub
  exposed only the flag. Added `gameControl.inCutSceneMode()`; callers that mirror
  `core->InCutSceneMode()` (Map lastPos bump, Map fog clear, Movable wall-block,
  wild surge, script trigger/runtime, ChangeMap centering) use it. Callers that mirror
  `ScreenFlags::Cutscene` directly (Scriptable::ExecuteScript, Scriptable.cpp:282)
  keep the flag-only `inCutscene()`.
- Actor/Game/Map read `services.inCutSceneMode` / `getCutsceneRunner`, which boot never
  provided, so those cutscene gates (no XP/level-up/rest/autosave in cutscenes,
  Map.CanFree keeping the runner, ...) were silently dead. Now injected.
- `SetCutSceneMode(false)` clears the runner (Interface.cpp:2447); `DestroySelf`'s PST
  runner check read a never-set `runtime.cutSceneRunner` — now `getCutSceneRunner()`.
- Not ported (host view seams): ToggleViewsVisible("HIDE_CUT"), CloseTopWindow GUI call.
  Pinned in boot-scripts.test.js (NEWGAME cutscene). Gate 2456/2353/0 (GRB_TEST_DATA=1).

## 2026-11-18 — Load/boot audit: NPC level replacement (npclevel.2da)

Audit of Interface::LoadGame / HandleFlags(QF_ENTERGAME) / ChangeMap / Game::GetMap / LoadMap
against `boot.js` + `Game.js`. LoadGame staging, GameLoop order, ChangeMap and GetMap/LoadMap
matched; one gap found:

- `Game.npclevels` was never populated (Game.cpp:99–115) and `PlacePersistents` never
  called `CheckForReplacementActor` (Game.cpp:828–844), so low-level persistent NPCs were
  never swapped for their party-level `npclevel.2da` version on first area load. Ported the
  table load, the replace-and-skip loop (only on a fresh LoadMap, not re-entry), and fixed
  `CheckForReplacementActor` to create the replacement via `GameData.getCreature` + `AddNPC`
  (the old path called a `loadCreature` seam with an incompatible contract).
- Script-name prefix match is case-insensitive (`ieVariable` = `FixedSizeString<32, strnicmp>`).
- Deviation: with an empty party the upstream divides by zero; we keep the authored creature.
- Boot: `npclevel` joins BOOT_TABLES; `loadCampaignTemplate` prefetches replacement CREs for
  NPCs whose script name matches a row (creature reads are synchronous in the port).
- Not changed: host enters the first area via `getMap(change)` rather than `ChangeMap(pc, true)`
  and does not reset GlobalTimer on enter (Interface.cpp:830–836) — fresh timer at boot, so no-op.
  Pinned in `npc-replacement.test.js`. Gate 2459 pass / 0 fail (GRB_TEST_DATA=1).

## 2026-11-18 — runtime.gameControl was never wired (script actions silently dead)

`ScriptRuntime.gameControl` was never assigned in boot, so every action/trigger written as
`runtime.gameControl?.…` was a no-op: LockScroll/UnlockScroll, the CenterOnActor disable in
MoveViewPoint(UntilDone) (Actions.cpp:1152–1186), PauseGame, Formation/FollowObjectFormation
(released immediately), UseDoor, ZoomLock/StoreZoomLevel/RestoreZoomLevel, NIDSpecial3 and the
OnScreen trigger. boot.js's host GameControl object now owns one ported `GameControl` for the
state slice (ScreenFlags incl. CenterOnActor/Cutscene, zoom, target mode, selection, formation
offsets) and delegates to it; `runtime.gameControl = gameControl`. ScreenFlags live in one place
(the initial CenterOnActor bit matches GameControl.h); the formation table is
`Formations::GetFormation` over `formatio.2da` (GameControl.cpp:50–73, clamped to the last row).
Pinned in boot.test.js (real disc). Gate 2460/0.

## 2026-11-18 — Interface seams missing from the script runtime / actor services

Found by diffing every `runtime.<name>` the action/trigger tables read against what boot
assigns. Were unset (so the dependent actions were silent no-ops): `roll`, `applySpell`,
`applyEffect`, `applySpellPoint`, `worldmap`, `calendar`. Also `actorServices.applySpell` was
never installed, so Actor-side `services.applySpell?.()` calls (CLAB abilities, feat/modal
spells, OHS modes) did nothing. Now wired: `worldmap` = `core->GetWorldMap()` (current area's
map in the campaign WMP; Reveal/HideAreaOnMap, Add/RemoveWorldmapAreaFlag, SetEncounterProbability,
ForceRandomEncounter), `calendar` over `months.2da` (GetCalendarDay triggers),
`applySpellPoint` (Interface.cpp:3662–3674), and ApplySpell now goes through the full
ApplyEffectQueue immunity/bounce path (Interface.cpp:3691–3719). Still host seams (unwired,
need UI): setEventFlag, store open/close, playMovie, autopause/setPause, displayConstantString*,
updateWorldMap, openTravelWindow, ambientManager.

## 2026-11-18 — Area state survives DelMap (in-memory stand-in for SwapoutArea)

`Game::DelMap` (Game.cpp:747–824) calls `Interface::SwapoutArea` (Interface.cpp:3739) which
writes the area to the cache; `LoadMap` re-extracts it, so looted containers, opened doors and
dead non-persistent creatures persist across area changes. The port has no ARE writer
(AREImporter::PutArea is unported) and no cache, so leaving an area dropped all of that state
(re-entry re-imported the pristine ARE). Interim, behavior-preserving fix: `delMap` parks the live
Map in `Game.swappedOutMaps` (skipped for `AF_NOSAVE` areas, which are dropped per
Interface.cpp:3747–3752) and `loadMap` re-adopts it (PCs + persistents re-attached, `InitActors`).
Deviation: memory instead of disk; replaced by the real PutArea/cache once save-game writing is
ported (`swapOutArea` service takes over when a host provides it). Pinned in area-swapout.test.js.

## 2026-11-18 — DelMap runs PurgeArea / unselect / familiar warp itself

`Game.delMap` delegated PurgeArea, "unselect non-party actors of the area" (Game.cpp:803–811) and
the familiar warp (Game.cpp:788–792) to optional services nobody provides. It now calls
`Map.purgeArea(false)`, unselects summons inline and warps familiars via `Actor.setPosition`
(services still override). Persistent actors are detached from the parked map by area-name
bookkeeping (PurgeArea has already cleared their map backlinks). Pinned in area-swapout.test.js.

## 2026-11-18 — SendDiedTrigger was a no-op seam (Died() never fired)

`Actor.sendDiedTrigger` only forwarded to an unset `services.sendDiedTrigger`, so nobody ever
received `trigger_died`: the `Died(...)` script trigger could never be true, and the ally morale
penalty on a nearby death (-1 for PC/PC or identical creatures, +2 for enemies >30 EA apart)
never ran. Ported Actor.cpp:5539–5561 (+ OfType, 5521–5537) inline; a host service still overrides.
Pinned in area-swapout.test.js. Remaining unset Actor seams worth a later pass: learnSpell,
getClab, idClassMask, getModalState, leaveParty, applyNPCBump.

## 2026-11-18 — More unset-seam fallbacks (DeleteActor, NPCBump, text dream)

- `Map.DeleteActor` called an unset `services.leaveParty`; it now calls `Game.leaveParty`
  (Map.cpp:1779) so a PC removed from an area is demoted to NPC.
- The cutscene "stuck actor" bump (Map.cpp:552–559) needed an unset `applyNPCBump` service; the map
  now builds the `NPCBump` effect (1 param, `round_sec` duration, INSTANT_LIMITED_TICKS) and applies it
  through the actor's `applyEffect`.
- `Game.TextDream` called `actor.services.learnSpell`; it now calls `Actor.learnSpell` with
  LS_MEMO|LS_LEARN (Game.cpp:1716–1741).

## 2026-11-18 — class2kits / kit lookups were never built

`Actor.services.class2kits` (the `std::map<int, ClassKits>` of Actor.cpp:157) was never populated,
and `getIWD2KitIndex`/`getClab` were unset services, so `GetKitIndex` always returned row 0:
kit names, specialist-mage spell checks, `ApplyKit` CLAB resolution and kit-inactive logic were
dead. Ported the table build (clskills ABILITIES/rowname per class key, kitlist UNUSABLE(hex)/CLASS/
ABILITIES/ROWNAME per kit; Actor.cpp:1689–1761, 2113–2131) into `CharGen.buildClass2Kits`, plus
`getIWD2KitIndex` (623–652) and `getClabForKitRow` (714–731); boot wires them (+ `kitlist` in
BOOT_TABLES). `LearnSpell`'s specialist check now calls `this.getKitIndex` instead of a unset
service. Not done: CLAB tables and the spells they grant are not prefetched, so a level-up that
applies a CLAB needs the host to prefetch them first (sync cache); chargen's own ResolveClassAbilities
path is unchanged. Pinned in class-kits.test.js.

## 2026-11-18 — Preact game UI over the canvas (menu, roster, inventory/character/spells/barter)

`apps/game/ui/gameui.jsx` mounts into `#gameui` (inside `#stage`): a BG2-style left menu (Inventory I,
Character C/R, Spells W/P, Barter B; Shift+I/R/S keeps the original-CHU renderer), a party roster
on the right (portrait tile, HP bar, click = select) and draggable, raise-on-focus windows. All read
engine state at 4 Hz (rule 5: view only; no mutation except explicit player actions: Use/Drop an
item, Buy/Sell, arm a spell via the host's pendingSpell). Inventory uses the BG2 slot layout (helm 0 …
quiver 13–15, quick 17–19, backpack 20–35) with real ITM icons; the Barter window reads the prefetched
STO record (Price × sell/buy markup — interim, the Store.cpp discount chain is not in the UI).
Engine side: `runtime.setCurrentStore/getCurrentStore/closeCurrentStore/setEventFlag(EF_OPENSTORE)`
now exist, surfacing `eng.onStoreOpen(ref)` so StartStore opens the barter window; `id2ClassName`
is exposed on the actor services for class labels. Portraits/paperdoll art are placeholders
(letter tile / label) until the BAM/BMP assets are wired. Verified in the browser pane against the demo
(ribald3.sto lists stock with names, icons and prices).

## 2026-11-18 — Barter pricing follows GetRealPrice

`apps/game/ui/pricing.js` ports GUISTORE.py:1747–1801: store→party uses SellMarkup + best-party
charisma bonus (`GetCharismaBonus`) then `repmodst` reputation scaling (skipped with SHOP_NOREPADJ
0x2000); party→store uses BuyMarkup minus depreciation per copy held (floor 20 %, gems/rings/
amulets exempt); stacks/charged items scale by usages; 1gp minimum. `repmodst` joined BOOT_TABLES.
Pinned in barter-price.test.js. Remaining Barter gaps: identify/steal/cures/drinks/rooms tabs.

## 2026-11-18 — Host UI pass: action bar, game log window, dialogue panel; CLAB prefetch

- The bottom-right Potion/Scroll/spell buttons were replaced by a bottom **action bar** for the selected
  PC (ui/gameui.jsx): quick weapons (click = equip via `setEquippedQuickSlot`, equipped highlighted),
  usable potions/scrolls (potion = drink, scroll = arm target) and memorized spells grouped by level with
  count badges; an armed target pulses and shows Cancel. Hooks: `gameUI.onCast/onUseItem/onCancel/getArmed`.
- **Game log** (ui/gamelog.js): closeable (×, L, menu button with unread badge), resizable (top-right grip),
  draggable title bar, All/Combat/Speech filters, Clear, sticky-bottom + "New messages" pill; state persists.
- **Dialogue panel**: docked bottom, speaker header, running transcript (current NPC line highlighted, your
  chosen answer echoed), numbered answers in table order (keys 1–9, Enter/Space for Continue/End); option
  text is resolved together so order no longer depends on TLK arrival.
- CLAB tables for every class/kit are prefetched at boot; `eng.prefetchClassAbilities(clab, level)` fetches
  the GA_/AP_ spells for a level-up. Verified in the browser pane.

## 2026-11-18 — Inventory rules audit: slot layout, usability, WhyCantEquip, moves

Auditing what the UI needs found the inventory layer permissive: `querySlotType/Flags` were never
provided (AddSlotItem ignored slot types), the real `Inventory.whyCantEquip` was shadowed by a permissive
service default, and `Interface::CanUseItemType` (Interface.cpp:2924–3009) + the `InitItemTypes` slot matrix
(2676–2700) were unported. Ported `ItemTypeTable` (Interface.js), wired slot type/flags and the real
WhyCantEquip, added `eng.slotLayout()` (derived from slottype.2da — the UI's hardcoded IESDP slot numbers
were wrong for BG2: amulet 0 … helm 6 … quick 15–17 … backpack 18–33 … weapons 35–38),
`eng.moveInventoryItem` (type/usability check, merge, swap, rollback, refusal reason) and
`getNextLevelExp` (xplevel.2da). Remaining gaps are tabulated in docs/web/ui-design.md §9. Gate 2471/0.

## 2026-11-18 — Spellbook memorize/unmemorize for the host

`Spellbook.memorizeSpell`/`unmemorizeSpell` were missing the `ClearSpellInfo()` cache invalidation
(Spellbook.cpp:761,804). Added, plus `eng.memorizeSpell(pc,type,level,ref,usable=false)` (known spell,
free slot at that level; new picks are not ready until the party rests) and `eng.unmemorizeSpell`
(depleted copies first). The Spells window now shows Known (book tabs, level pager, memorize on click)
and Memorized (slots per level; ready = green, needs rest = amber, click forgets). Pinned in boot.test.js.

## 2026-11-18 — StoreSession: engine-backed store transactions

GemRB does store transactions in the GUI layer (GUIScript ChangeStoreItem, GUISTORE.py), so the port had
the `Store` data class and pricing but no transaction rules. Added `core/StoreSession.js` (+ `storeFromRecord`,
`getRealPrice` moved to `core/StorePricing.js`): buy with stock/gold/space checks and rollback, sell gated by
`Store.acceptableItemType` and priced with depreciation, identify at `IDPrice`, inn rooms by tier and
availability, tavern drinks, temple cures (cast via applySpell). `eng.openStoreSession(ref)` prefetches the
STO and its items and injects charisma/reputation pricing. Barter UI now only calls the session. Stealing
(skill check + fence rules) remains unported. Tests: store-session.test.js, boot.test.js (real STO).

## 2026-11-18 — GetCombatDetails report for the host

`GemRB.GetCombatDetails` (GUIScript.cpp:12089–12179) is GUI-side glue over `Actor::GetCombatDetails`, so the
port had the computation but no report. `core/CombatDetails.js` assembles the same dict (slot/flags/enchantment/
range/proficiency, damage dice and bonuses, APR, crit range/multiplier, AC and to-hit component breakdowns, damage
opcodes) and `damageRange` derives min–max (dice + folded bonus + strength). Exposed as `eng.combatDetails` /
`eng.damageRange`; Inventory shows Damage and an AC tooltip, Record's Overview shows AC and to-hit breakdowns.

## 2026-11-18 — Pause and formation commands for the host

`Interface::SetPause` (Interface.cpp:4051–4074) was only a script-action seam. Added `eng.setPause/isPaused`
(freezes via DF_FREEZE_SCRIPTS so `updateGameLoop` stops the timer; refuses soft pauses in cutscenes/dialogue
unless forced; emits the Paused/Unpaused string) and `eng.setFormation/getFormationInfo` (Game.WhichFormation;
a game with all-zero saved presets gets table order 0..4). UI: Space/menu pause with a PAUSED badge and a formation
select in the action bar. Pinned in boot.test.js; verified in the browser pane.

## 2026-11-18 — Stack splitting through inventory moves

`moveInventoryItem(pc, from, to, count)` now supports partial moves: `Inventory.removeItem(slot, count)`
(Inventory.cpp:530–555) splits the stack, the remainder stays, the part merges/places at the destination, and a
refusal merges it back (no swap for partial moves). Inventory UI shows a quantity stepper for stacked items.

## 2026-11-18 — Class progress, lore and Stop

`getClassProgress` ports LUCommon.GetNextLevels' even XP split across a multiclass row ("FIGHTER_DRUID": levels ride
IE_LEVEL/2/3 in name order) with GetNextLevelExp per class; `eng.classProgress(pc)` feeds the Record sidebar, which
also shows Lore (GUIREC.GetLore: IE_LORE floored at 0). Dual-classed characters are not modelled. `eng.stopParty()`
is the Stop button: `stop()` on each selected PC, refused while commands are blocked (cutscene/dialogue). Pinned in
class-kits.test.js and boot.test.js.

## 2026-11-18 — Rest command with refusal reasons

`Game.canPartyRest` (Game.cpp:1743–1846) already returned a reason; nothing in the host called it. Added
`eng.restParty({checks, hp})`: checks default to area/scattered/control/enemies; a refusal resolves the HCStrings
key (e.g. MayNotRest, CantRestMonsters) or strref to text and emits it to the log; success rests 8 hours via
`Game.restParty` and reports the hours. Menu button + `Z` hotkey. GemRB has no party-AI toggle in the oracle
(the original BG2 AI button swaps the class script slot), so that item is dropped from the gap list.

## 2026-11-18 — Store stealing

`StoreSession.steal` ports GUISTORE.StealPressed + GemRB.StealFailed: success when IE_PICKPOCKET beats
Roll(1,100)+StealFailureChance (chance shown in the UI as skill−failure−1 %), the copy lands in the thief's pack
flagged STOLEN (not in PST), stock drops, no gold moves. Failure closes the store and runs `stealFailed`: the
reputation modifier (`GetReputationMod(2)`), the owner's `StealFailed` trigger and, with STEAL_IS_ATTACK, an
attack on the thief. Barter shows a Steal tab for stores with the Steal flag.

## 2026-11-18 — Level-up (single class)

LUCommon's level-up logic lived in Python GUI scripts. `core/LevelUp.js` ports `CanLevelUp`, `GetNextLevelFromExp` and the
numeric core: the actor's level moves to the level its XP qualifies for, `setupHP` rolls only the gained levels (new
`fromLevel` option; returns the HP gained), saves/THAC0 follow the new level, lore adds `levels × rate`, CLAB entries for
the gained levels are applied (`resolveClassAbilities(…, diff)` — remove pass for the range then apply) after
`prefetchClassAbilities`, and caster slots are raised. `eng.canLevelUp(pc)` / `eng.levelUp(pc)`; Record's "Level up"
button. Unsupported (reported as such): multiclass, dual-class, level drain, TNO per-class XP. Pinned in boot.test.js and
class-kits.test.js.

## 2026-11-18 — Draggable HUD panels with layout modes

Menu, roster and action bar share a `Panel` component (ui/gameui.jsx): grip drag clamped to the stage, vertical /
horizontal / grid toggle, per-panel persistence, double-click reset. The menu now defaults to a vertical strip on
the left edge. Also removed a duplicate `StoreSession.steal` method left by a failed scripted edit.

## 2026-11-18 — Multiclass level-up; THAC0/saves off-by-one fixed

`actorClasses` reads a class row's classes ("FIGHTER_MAGE" → IE_LEVEL/IE_LEVEL2 in name order); `setupSavingThrows`,
`setupThaco`, `setupLore`, `setupHP`, `resolveClassAbilities`, `setupSpellSlots` now take that list (LUCommon._SetupLevels):
best save/THAC0 across classes, class bonuses summed, lore summed over gained levels, HP rolled per gained level and divided by
the class count (rounded half up, min 1). `levelUpActor` (replaces the single-class function) splits XP evenly, advances every
class that reaches its threshold and applies only those classes' CLABs. Dual-class and TNO remain unsupported.
**Bug fixed on the way:** chargen read THAC0 with column name `level+1` and saves with column `level` — LUCommon uses level-1
offsets, so a level 1 fighter got THAC0 19 (not 20) and even levels got the next pair's save. Pinned in boot.test.js; the
boot-chargen expectation (13 → 14 for a level 7 fighter) was the bug's own pin.

## 2026-11-18 — Level-up for dual-classed characters

`dualClassInfo` (GUICommon.IsDualClassedDetailed): the class row names both classes, `classes.2da MC_WAS_ID` matches the
MC_WAS bit to the old class, the other is the new one (its level stat is IE_LEVEL/IE_LEVEL2 by name order). `canLevelUp`
checks only the new class against the full XP (CanLevelUp's dual branch); `levelUpActor` advances it, applies its saves /
THAC0 / lore / CLAB / slots, and rolls HP only once its level exceeds the inactive class (SetupHP's "reactivated" rule).
Not ported: the act of dual-classing (GUIREC dualclass window) and TNO per-class XP.

## 2026-11-18 — Dual-classing action; racetext fix

`core/DualClass.js` ports `CanDualClass` (race CANDUAL, alignment via aligns/alignmnt, ability minimums, level) and the numeric
core of `DCMainDonePress` (old CLAB removed, MC_WAS bit, combined class row, levels moved into the dual layout, XP 0, THAC0/saves
to the new class's level 1, new CLAB). Pick screens (proficiencies/spells/skills) and kits are not ported. `eng.canDualClass` /
`eng.dualClass`. **Bug fixed:** chargen looked up the race row in a non-existent `race.2da`, so racial save bonuses (gnome,
dwarf, halfling) never applied; GemRB uses `racetext.2da` (now vendored from the pinned checkout) via `raceRowName`.

## 2026-11-18 — Map load/draw dig; host perf fixes

Dug GemRB's area lifetime (`MAX_MAPS_LOADED 1`, synchronous `LoadMap`, swapout to save cache), TIS/WED terrain
(per-64×64 paletted tile sprites, animated at 15 fps, never pre-baked), stencil-buffer wall occlusion with dithering,
lightmap tinting, `AreaAnimation` draw/update, and the GameData factory/palette caches. All recorded in
[`specs/map-loading-and-drawing.md`](specs/map-loading-and-drawing.md) with a 12-row gap table for the web host.
Host changes this round: FPS/TPS overlay + 60 fps frame cap; wall redraws culled to sprite footprints (a `clip()` per wall per
frame dominated draw cost); parsed body BAMs and decoded cycle frames cached across stance/orientation/actors (previously one entry
per actor, re-decoded on every turn); area-animation BlendBlack now `screen` (ONE_MINUS_DST) instead of `lighter`.

## 2026-11-18 — Lazy BIF reads

`openBifArchive(file, {lazy:true})` (used by `KeySource`) now reads only the 20-byte header + entry tables of an uncompressed
`BIFFV1` archive and serves entries by ranged `file.read` — GemRB seeks per entry (BIFImporter.cpp GetStream) rather than holding
the archive; before, up to 8 whole BIFs (100+ MB each in full BG2) sat in the heap. Handles close on LRU eviction (`BifArchive.close`;
an in-flight read on an evicted archive reopens it once). Compressed BIFs still inflate whole (unavoidable without a disk cache).
`HttpFilesystem` (dev `?game=`) does ranged `fetch` for files >4 MB and `scripts/server.mjs` answers `Range`. Also: host evicts the
previous area view on swap and drops the baked floor's CPU RGBA after upload.

## 2026-11-18 — Fog layer cache (host)

The faithful `FogRenderer.drawFog` still runs unchanged but now targets an offscreen canvas (`fogCanvas`), rebuilt only when the integer
camera origin / viewport size or a hash of both fog bitmaps changes; otherwise one `drawImage` per frame. Deviation from GemRB's
per-frame draw (C++ batches cheaply; JS per-cell canvas calls + `FogPoint` allocation did not).

## 2026-11-18 — Arrival placement, special body palettes, creature outlines

- **Debug-area party placement** now follows GemRB's arrival: `Map.resolveEntrance` (named entrance ±32 px by facing, else a direction-flag edge;
  the preview uses `ADIRF_CENTER`, which Map.h:109 marks "not in the original engine") then `Actor.setPosition(point, jump=true)` per member
  (Actor.cpp:5139–5156), so `AdjustPosition` spirals each onto the nearest free passable cell. The old host called the raw `setPos(p, true)`,
  which ignores `jump` and dropped members into walls (AR0603).
- **Special avatar palettes** (CharAnimations.cpp:530–548): an `avatars.2da` PALETTE value other than `0`/`1` (e.g. `HU` for MSPI) names a BMP
  palette `{prefix4}_{pal2}` (+`1` for nine-frame types) that replaces the part palette; the host previously always applied paperdoll gradients,
  garbling spiders. `decodeBmp` now also returns the palette.
- **Creature outlines** (host convenience): hover and an optional "Highlight creatures" toggle draw a cached 1 px silhouette ring — friendly green,
  hostile red, neutral dark orange.
- Wall pass no longer covers area animations unless the wall has `WF_COVERANIMS` (AR0604 fountain).

## 2026-11-18 — Referee report; draw-flow fixes; icon tiles

[`specs/map-load-referee.md`](specs/map-load-referee.md) compares `GetMap`/`DrawMap` with our importer and host. Two discrepancies fixed in the
host straight away: actors are drawn only when explored **and** visible (birds/dead/party exempt — `Map.cpp:1048–1056`), and the selection circle is
drawn under the sprite in its depth slot (`Actor.cpp:8726–8742`) instead of over everything after the fog. BAM spell/item icons are 1-bit-alpha art
authored for BG2's sand UI, so the UI seats them on a sand tile rather than recolouring them.

## 2026-11-18 — importArea follows GemRB GetMap order; area locals + notes; Node reads without held handles

`importArea` now mounts in GemRB's order (script → regions → containers → doors → actors → animations → entrances → variables → notes → door
`SetDoorOpen` last, AREImporter.cpp:1505–1636), fills `Map.locals` from the ARE variable block and adds the BG2 built-in automap notes. **Regression
found by the real-data suite and fixed:** lazy BIF reads kept `FileHandle`s open, which Node 26 reports as an error when they are garbage-collected;
`NodeFilesystem` files now hold no handle between reads (open+pread+close per read). Lesson: run `GRB_TEST_DATA=1 npm test` after any resource-layer change.

## 2026-11-18 — Lightmap loaded; actor lighting tint; single wall decode

`composeAreaView` now loads `<wed:.6>LM` into the searchmap record (`lighting` indices + `lightPalette`) and `TileProps` resolves it — before this
`Map.getLighting` returned black everywhere (the `LM` file was never read). The host tints actors with a cached multiply of the lightmap colour
(AR0604 is mostly `(90,74,90)`, which is why party sprites looked too bright). Wall polygons are decoded once, by the engine map.

## 2026-11-18 — Night-mode area loading

`composeAreaView` takes `night`: forced to day unless the area has `AT_EXTENDED_NIGHT` (AREImporter.cpp:1434); night swaps in `{wed:.7}N`, the `LN`
lightmap and `…N` TIS for 6-char tilesets (WEDImporter.cpp:80–91), keeping the day SR/HT. Missing night files fall back to day instead of failing
(GemRB's ChangeMap would error and keep the day map). The host passes `!game.isDay()` when entering an area; no live swap at dusk yet. The BG2 demo disc
contains no night variants, so tests pin only the selection logic.

## 2026-11-18 — Actor translucency/visibility gates; animations over static art; sand icon buttons

- `Actor::Draw` gates are now honoured by the host (Actor.cpp:8670–8708): not `IF_VISIBLE` or `IE_AVATARREMOVAL` ⇒ not drawn (also no label/hover);
  alpha = `255 − IE_TRANSLUCENT`; invisible enemies fully hidden; `STATE_BLUR` ⇒ 160. AR0602's opening-cutscene helper `m05pcspy` (invisible, translucent 184) was drawn opaque with a name label.
- **Product deviation (owner):** area animations always draw over static art — the host's wall pass repaints overlapping animations for every wall, so
  the `WF_COVERANIMS` exception of GemRB's stencil is not honoured.
- Icon buttons (`.slot/.ab/.mslot/.spell`) use one sand background for the whole button; empty slots stay recessed.

## 2026-11-18 — Painter order re-verified against SelectObject/SetPriority

Re-read `Map.cpp:86–140,2402–2485`. Host now draws only queued actors (`displayQueue ∪ runQueue`; Priority::Ignore is not drawn), paints Display-queue
(dead) actors first, then pile markers, then everything else by depth — correcting an earlier note that put piles on top. See
[`specs/rendering-order.md`](specs/rendering-order.md) (pile + queue rules).

## 2026-11-18 — Browser-storage read cache (OPFS)

`@grb/platform-web/cache-filesystem` wraps any `GameFilesystem` (picked folder or `?game=` HTTP): `open()` tries the OPFS cache first, then the inner source,
and a miss is copied into OPFS in the background (chunked `.part` file promoted on completion; quota guard at 90 %, per-file cap 512 MB). Measured on the
demo: first load stores 26 files / 253 MB; the second load is 280 cache hits, 0 misses. `exists()`/`list()` still ask the inner source (path resolution needs
the real listing), so this is a read cache, not an offline mode; no staleness check — `window.__grbFileCache.clear()` empties it, `?nocache=1` bypasses it.

## 2026-11-18 — Tick rate independent of fps; cast stance held; frame perf breakdown

- **GlobalTimer** (GlobalTimer.cpp:183 resets `startTime` to "now"): that quantises the tick rate to whole frame multiples — a 29 ms frame needs 3 frames per 66 ms tick
  ⇒ 11.5 tps instead of 15, so the game ran slow at ~34 fps. `update()` now keeps the remainder (`thisTime − elapsed % interval`). Deviation; pinned by
  `time.test.js` (45 ticks in 3 s at 29 ms frames).
- **Cast stance**: `Actor.updateActorState`'s no-animation fallback forced `AWAKE` every tick, erasing the CAST stance one tick after `HandleCastingStance` set it
  (the engine has no animation data — the host decodes sprites), so scripted/forced spells never showed a cast pose. The fallback now holds CAST until
  `CastSpellEnd`, plays CONJURE as a ~9-tick one-shot, then READY (`actor-update-state.test.js`). Found with a deterministic cutscene trace
  (fake clock, per-tick stance/spell/position of `CSJon`).
- **Host frame cost** (profiled with `?perf=gpu`): wall redraws only for walls overlapping an already-painted sprite rect (148 → ~32 `clip()` per frame) and
  interactive outlines batched into two `Path2D` strokes (102 → 2); GPU-synced frame time went from ~25 ms to ~3 ms in the test pane. `?perf=1|gpu`
  shows per-stage ms (`upd` is per _engine tick_).
- **AR0602 assassin (Ishad-Dud) survives Disintegrate** — traced, not fixed: the spell's projectile (PRO 217 `SMLLNPC`) is an enemies-only explosion
  (`AFlags 64`), and both CSJon and ISHADDUD are EA 128 (neutral) in the demo data, so `Projectile::CalculateTargetFlag`/`Actor::ValidTarget` (ported faithfully)
  exclude him. If the original kills him, an allegiance change happens that this build does not perform.

## 2026-11-18 — Engine tick 4× cheaper (profile-driven)

A V8 CPU profile of 600 AR0602 ticks (Node, warm) showed 3.5 ms/tick, ~60 % of it overhead: `Scriptable/Movable/Actor.svc()` rebuilt ~25 closures and three
service spreads on every call, and `OpcodeRegistry.findEffect` did a linear scan with two `toUpperCase()` per entry per lookup. Fixes: `core/ServiceCache.memoSvc`
(per-instance cache, rebuilt when the injected `services` object / any value in it / the layer below changes; live fields such as `gameTime`, difficulty mods and
`stateInvisible` are refreshed on the cached object unless the services supply them) and a name→desc map in `findEffect` (same first-match-wins answer).
Result 0.84 ms/tick; both suites green (2380 unit / 2498 with real data).

## 2026-11-18 — Lab panel (Debug tools)

`apps/game/lab.js` + a "Lab" section in Debug tools: pick a preset (visual effects, spells, sounds, camera/fades, animations, text, creature spawns) or type any BCS
action and run it on the selected actor (`textCompiler.generateAction` → `actor.addAction`). Resources named in quotes are prefetched first (VVC/BAM/SPL/CRE),
because the engine's importers are synchronous and read from the resource cache. Verified in the browser: all 21 presets compile; fire pillar VVC, skeleton spawn
and Fireball projectile all appear. It is a manual harness (rule 8: e2e stays archived); `lab.test.js` pins the preset shapes.

## 2026-11-18 — EffectQueue.svc memoised; assassin evidence

`EffectQueue.svc()` now uses `memoSvc` too (tick 0.84 → 0.81 ms; remaining top entry is the cache's own validation, which is deliberately not weakened — a time/epoch-based skip would
serve stale services to instances whose `services` are patched right after creation).

**Ishad-Dud / Disintegrate (open):** scanning every BCS/DLG/ARE/CRE on the demo disc, only `NEWGAME.bcs` and the two CRE files mention `ISHADDUD`/`CSJON`, so no script changes either
allegiance (both EA 128). `Projectile::CalculateTargetFlag`'s neutral-caster branch returns `GA_NO_NEUTRAL` for the enemies-only `SMLLNPC` explosion, which excludes a neutral target. Our port
matches that code; if the retail intro kills him, retail data/semantics differ from this demo build. Left unchanged rather than guessing.

## 2026-11-18 — Lab scenarios: objects, stores, dialog

The Lab (Debug tools) gained world scenarios: pick any door/container of the current area and **Lock** (difficulty 60) / **Unlock** / **Trap** (detect 30, remove 40) / **Detect** /
**Use** (`clickContainer` or `OpenDoor`) / **Pick lock** (`PickLock`) / **Disarm** (`RemoveTraps`); a store box (`StartStore("REF",Myself)` — `eng.onStoreOpen` is a write-only host hook,
so the script action is the only path that reaches it, same as a real visit) and **Talk to nearest** (`tryToTalk`). Verified on AR0602 (56 selectable objects): lock/trap state changes,
PickLock queued on Chest1, SHOP01 opens the Barter window, talking starts with the Jailkeep Golem. Presets/scenarios are manual harness tools (e2e stays archived, rule 8).

## 2026-11-18 — Real ground icons for loot piles

Piles draw the first ≤3 items' `GroundIcon` BAMs (cycle 0 frame 0 at the pile position, `Container::RefreshGroundIcons/Draw`, Container.cpp:45–131). Palette entry 1 (the selection outline)
is blanked unless the pile is hovered/highlighted, via two cached decoded variants per BAM; the old diamond marker stays as the fallback while icons decode or for items without a ground icon.
Verified in the browser with a hand-built pile (leather armor + potion icons overlap at the pile, as in the original); items without a ground icon (FIST) draw nothing.

## 2026-11-18 — GSUtils parity pass: two behavior fixes, duplicate consolidation, CRE P0 closed

Re-audited the 13 unchecked `GSUtils.cpp` cores branch-by-branch against the oracle and pinned each with a
headless test (`gsutils-cores.test.js`, 13 tests). Two were **wrong**, not just unverified:

- **`GetTalkPositionFromScriptable` used `TrapLaunch` for InfoPoints** — upstream talks from `ip->TalkPos`
  (GSUtils.cpp:1063); only **`GetPositionFromScriptable(dest=true)`** falls through to `TrapLaunch`
  (GSUtils.cpp:1097–1103). The two were conflated (the talk variant even carried a bogus "intentional
  fallthrough" comment). Split them: talk → `TalkPos`, position(dest) → use-point else `TrapLaunch`.
  The default limb leaves the caller's fresh `Point` (BeginDialog passes `Point{}`, GSUtils.cpp:1184), so the
  return-style port yields (0,0). Pinned both limbs and the contrast.
- **`ParamCopy`/`ParamCopyNoOverride` dropped the string/resref/variable union aliases.** In C++ the string
  parameters are unions with the `ResRef`/`ieVariable` views (GameScript.h:152–160,196–204), so copying
  `string0Parameter` carries the resref bytes; the JS copies returned plain literals, losing
  `resref0Parameter` — an `ActionOverride("X", CreateItem(...))`/`Spell(...)` would execute with an empty
  resref. Both now wrap the copy in `defineStringUnion` (the same helper ParseBCS uses) and reset `flags` to
  the `MakeAction` default 0. `ObjectCopy` keeps the name-union view via spread but no longer force-adds an
  `objectName: undefined` key to selectors that have none (pinned by the existing ActionOverride test).

**Duplicate consolidation (rule 4):** `StatTriggerLinks` had local `numItemsCore`/`spellLevelCountCore` and
`TravelLinks` a local `getEntryPoint`, all re-implementing GSUtils cores. The GSUtils versions are now canonical
and the links delegate: `numItemsCore` gained the 8-char ResRef union view (`GameScript.h:152`) + the
`services.inventory` harness seam; `getEntryPoint` models `sscanf("%d.%d")` partial conversion (a literal `.`
does not skip preceding whitespace, the second `%d` skips following whitespace) and returns a `Point`;
the spell-level cores keep the `0xFFFFFFFF`/`Parameter1` shape and the exact `"Protection:Spelllevel"` spelling.
The `fxqueue` null guard is the JS harness seam (upstream value member). Trigger comparison operands verified:
NumItems → `int0Parameter` (Triggers.cpp:953–968), NumBouncing/NumImmune → `int1Parameter` (Triggers.cpp:4443–4500).

**CRE effects/spellbooks P0 closed.** The pending entry claimed `importCreature` did not restore authored CRE
effects/spellbooks, but the path is ported (`ReadEffects` CREImporter.cpp:1209 → CREImporter.js:258;
`ReadSpellbook` CREImporter.cpp:1147 → CREImporter.js:37) and proven on the demo disc: Imoen restores her
authored op233 proficiency + saved spell stock, and an imported mephit casts a restored innate and spends one
saved charge (`cre-runtime.test.js`, GRB_TEST_DATA=1). Removed the stale pending item.

**Gate hygiene:** fixed 8 pre-existing biome errors (behavior-identical) so `npm run check` is green —
`forEach` callbacks returning a value (DualClass.js:119, LevelUp.js:94), parameter reassign / assign-in-expression
(main.js fog hash + outline/lightmap caches, cache-filesystem.test.js `fakeFile`), and the draggable window grip
now `role="toolbar"` (gameui.jsx; `separator` maps to childless `<hr>`, `button` would nest a button).
Totals: unit 2514/2395/0 (GRB_TEST_DATA=1 2514/0).

## 2026-11-18 — GameData parity pass: random treasure + save/2DA helpers verified

Re-audited the 10 unchecked `GameData.js` cores (all `Interface.cpp` ports) branch-by-branch and pinned them
headlessly (`gamedata-cores.test.js`, 11 tests). Unlike the GSUtils pass, **no behavior bugs** — the mechanical
translation was faithful:

- **Save helpers** — `SavedExtension`/`ProtectedExtension` compare the _whole remainder from the first dot_
  (Interface.cpp:3052/3069), so `x.are.bak` → 0; `IsBlobSaveItem` requires `.blb` as the final 4 chars (:3888).
- **2DA lookups** — `GetListFrom2DA` caches column-0 unsigned lists incl. the empty-list-on-missing case
  (:4128); `GetAnimationFPS` row-name lookup with the `ANI_DEFAULT_FRAMERATE` fallback (:4240).
- **`ResolveStatBonus`** (:4177) — master table row-name → subtable, `checkcol -1` selects by row name else
  `FindTableValue`, `flags&1` keeps the supplied value vs re-reading `GetSafeStat` per row.
- **Random treasure** — `ReadItemTable` (:3158, `WeightOdds` = odd count + column title 2, emplace keeps first),
  `ReadRandomItems` (:3185, gold resref + single-table/count paths), `ResolveRandomItem` (:3407, gold/stack/
  no_drop/regular + 10-hop loop) and `UpgradeRandomItem` (:3359, "lmrvvvvv" tier ladder). The JS
  `targetUpgradeTier !== undefined` guard never fires for valid tiers (max index 3+3=6 < 8).

Two **comment corrections** (rule 10, behavior unchanged): `translateStat`'s unknown-name path returns 0 here but
upstream returns `~0` with a warning (Interface.cpp:4166) — the old comment wrongly claimed they match; and
`explodeStar` trims both parts fully while `Explode` (String.h:121) trims trailing whitespace on the last part
only — both inert on real data, now stated as deviations.

Test-harness notes: the 2DA parser **uppercases row names**, so a subtable loaded by row name needs a
case-insensitive loader (the real resource path is); a `*` cell resolves to the table **default**, so star-gold
needs a `*` default. Random rolls pinned deterministically via single-element rows / `*1` stacks.
Totals: unit 2525/2406/0.

## 2026-11-18 — Long-running script pins; BG2:EE data census; EE TLK + script-table loader fixes

**Long-running mock tests** (`long-running-script.test.js`): drive the ported action loop for many ticks against
the C++ temporal law — nonblocking actions chain within one tick, `Wait(N)` blocks `N*defaultTicksPerSec`
(Scriptable::ProcessActions / Actions::Wait), `Wait(0)` releases immediately, and global timers expire at
`GameTime + N*TPS` then stay inactive (StartTimer/TimerExpired). All faithful; no drift found.

**BG2:EE census** (`ee-real-data.test.js`, `GRB_TEST_EE=1`, local-only data): re-verified parser quality on the
Enhanced Edition corpus — 810 CREs round-trip byte-identically; 475 ITM / 349 SPL / 35 STO parse clean. The
classic parsers handle EE resources without change.

**EE TLK loader fix** (real bug): EE ships `dialog.tlk` under `lang/en_US/` as UTF-8, not at the root as
windows-1252. `createTlkStringCache` now mirrors GemRB Interface.cpp:502–507 (root then language path) and
LoadEncoding :1606–1612 (EE ⇒ UTF-8), opens/parses the TLK once (shared across strrefs), and closes invalid
candidates. This removed ~all "TLK missing text strref" warnings when loading EE AR0604.

**EE script-table fixes** (GemRB-grounded): registered EE synonym symbols bound to the _same_ classic handler
instance (forcespellres→forcespell, useitemslotability→useitem, startcutsceneex→startcutscene, … per GemRB
actionnames), made the `eigth*` object typo-aliases reuse the `eighth*` handler reference (GemRB shares one
function pointer; distinct closures caused false collisions), and bound `nexttriggerobject` (GemRB NULL/inline).
AR0604 EE load warnings dropped 26 → 8.

**Remaining EE gaps (documented, not bugs):** `FollowPath/DisableAI/ContinueGame/WaitForVoiceChannel/
PlaySoundThroughVoice` are EE-only symbols absent from GemRB's own tables (GemRB logs the same "couldn't assign");
`restpartyex`/`movetosavedlocation` already have faithful handlers but collide on EE synonym ids. The ARE
**serializer** also fails byte-round-trip on EE areas (−96 B: section ordering + EE map-note stride) — a
preservation gap separate from loading (parseAre/parseAreEntities load EE fine). Tracked in the pending queue.
Totals: unit 2530/2409/0 (GRB_TEST_DATA=1 2530/0; GRB_TEST_EE=1 census 2/2).

## 2026-11-18 — EE AR0604 zero-warning load: PVRZ tilesets, decrypt scope, EE script actions; full-corpus census

**Full-corpus census** (`scripts/ee-census.mjs`, local BG2:EE): every chitin.key resource run through its parser —
ARE 423, BAM 17188, CHU 35, CRE 4732, DLG 2884, EFF 559, GAM 1, IDS 72, ITM 2867, MOS 617, PRO 243, SPL 1648,
STO 172, WED 400, WMP 2 parse clean. Remaining: 3 EE CREs (`OHHGHST*`) fail the strict section-contiguity check
(memorized-spells offset is garbage but count is 0 — GemRB ignores the offset; tracked), 141 "2DA"-typed EE
creature-anim text files are not 2DA format (GemRB never opens them as 2DA).

**Real bugs fixed** (found by AR0604 / census):

- **PVRZ-backed TIS** (EE): tile entries are headerless 12-byte `{page,x,y}` refs (or a `TIS V1` header with section
  length 0xC). `Tis` now has a PVR mode mirroring TISImporter.cpp:40–48,88–135 (GetTilePVR/Blit; page resource
  `<TIS[0]><TIS[2..6]><page:02d>`; missing page ⇒ transparent). `composeAreaView` preloads referenced PVRZ pages
  (zlib via injected `compression`, new optional param; apps/game passes `webCompression`). Headerless PVR vs
  paletted is inferred (len%12==0 && len%5120!=0) because we have no HAS_EE_EFFECTS flag at this layer.
- **Scheduler over-decrypted**: GemRB calls `DataStream::CheckEncrypted` only in IDSImporter::Open:15 and
  2DAImporter::Open:21. The scheduler decrypted every type, corrupting binary data starting `FF FF` (EE tile refs,
  2 bytes lost). Now IDS/2DA only.
- **EE script tables**: `movetosavedlocationn` aliased to the same handler (GameScript.cpp:819–821). EE-only actions
  `FollowPath/ContinueGame/DisableAI/WaitForVoiceChannel/PlaySoundThroughVoice` (GemRB TODO stubs, Actions.cpp:7884, 7947) bound as documented no-ops (PlaySoundThroughVoice plays speech). Deviation: at id 230 EE lists RestParty then
  RestPartyEx; we let RestPartyEx win (GemRB's first-wins runs RestParty with Ex's parameter layout).
  Result: AR0604 on EE loads with 0 warnings/errors (pinned by `ee-real-data.test.js`, GRB_TEST_EE=1); floor 72% opaque.
  Totals: unit 2534/2412/0 (GRB_TEST_DATA=1 2534/2531/0; GRB_TEST_EE=1 3/3).

## 2026-11-18 — CRE empty-section offsets; host defaults (25% volume, Tab = character info)

- **CRE**: an EMPTY section's offset is never dereferenced by GemRB (sections are read only when count ≠ 0). `parseCre`
  now skips the contiguity check for zero-size sections and keeps the raw value (`cre.emptyOffsets`) so
  `serializeCre` stays byte-identical. Clears the 3 EE `OHHGHST*` census failures (EE CRE 4735/4735 round-trip).
  `cre-decode` gap test now corrupts the item-slots offset (never empty).
- **Host (apps/game)**: web audio master gain defaults to 25% (`DEFAULT_MASTER_VOLUME`, `setMasterVolume` still
  overrides; mute restores the chosen level). Tab keeps GemRB's overhead names/HP toggle (GameControl.cpp:651–684);
  names/HP are now ON by default (`showNames = true`).
  Totals: unit 2536/2414/0.

## 2026-11-18 — EE all-area sweep (385 AR areas): effect-VVC prefetch, optional backstab.2da

`scripts/probe-ee-area.mjs all` loads every EE `ARxxxx` area (view + map + initActors) and lists warnings/errors:
92 → 86 remaining, all genuine data gaps (86 `missing BCS script` — scripts referenced by actors but absent from the
EE key; GemRB logs the same).

- **Effect VVC prefetch** (real bug): opcode 215 (fx_play_visual_effect) resolves its VVC/BAM synchronously, but the
  browser-style prefetch only discovered VVCs from script actions. `prefetchParsed` now scans CRE saved effects
  (`decodeCreEffect`), ITM equipping/ability effects and SPL casting/ability effects for opcode 215 and prefetches
  the VVC (+ its BAM). Cleared SPMINDAT/AMYAG_B/AMYAG_F/SPFIRESR/SPFIREST "visual effect not loaded".
- `backstab.2da` is optional (Actor.cpp:10504–10509 falls back to (level+7)/4): lookup is now silent — EE ships none.
  Totals: unit 2536/2414/0 (GRB_TEST_DATA=1 2533/0; GRB_TEST_EE=1 3/3).

## 2026-11-18 — ARE serializer on EE: the "−96 B" gap was section order + cp1252 resrefs (no data loss)

Re-measured the ARE round-trip on all 422 EE areas: `serializeAre(parseAreEntities(...))` re-parsed gives identical entity
sections for every area **once header fields are passed** (the writer takes areaFlags/areaType/probabilities/
scriptName/dreams explicitly), except `restHeader` in 397 areas. Root cause (real bug): `writeFixed` wrote
`charCodeAt(0)` but readers decode windows-1252 (DataStream::ReadRTrimString), so uninitialized non-ASCII bytes in EE
rest-header creature slots (e.g. 0x96 → U+2013 → 0x13) were mangled. `writeFixed` now re-encodes cp1252.
The remaining byte-level difference is only the section _order_ (EE places ambients before the vertex pool; our writer
the reverse) — GemRB reads by offset, so this is cosmetic; OH8100 has an actor without embedded CRE bytes (writer
contract). Pinned by `ee-real-data.test.js` (semantic round-trip) + a `streams.test.js` cp1252 case.
Totals: unit 2538/2415/0 (GRB_TEST_DATA=1 2538/2534/0).

## 2026-11-18 — EE non-ARxxxx areas (38): unreadable embedded CRE must not fail the area

`probe-ee-area.mjs all` now also covers OHxxxx areas. Only real bug: OH8100 has an actor ("Lounge Guard 1") with a
non-zero embedded-CRE offset but size 0. GemRB (AREImporter::GetActor:1102–1111) logs "Couldn't read actor" and skips
that actor; we threw and the whole area failed to load. `prefetchArea` now catches the CRE parse error per actor
(logs the same ERROR, `embeddedCreature = null`) and `importArea` skips it. Remaining 12 warnings are
genuinely-absent BCS scripts. Pinned by `ee-real-data.test.js`.
Totals: unit 2538/2415/0 (GRB_TEST_DATA=1 2534/0; GRB_TEST_EE=1 5/5).

## 2026-11-18 — BG2 demo census + GAM round-trip check (no new bugs)

`scripts/ee-census.mjs "_blobs_/bg2-demo/game"` (archives absent from the demo are counted as `missing`, not errors):
ARE 356, BAM 9502, CHU, CRE 3155 (byte round-trip), DLG 2721, EFF, ITM 1941, SPL 965, STO, TIS/MOS/WED, WMP, 2DA/IDS parse
clean. One failure: demo `MISCBF.ITM` is a 114-byte zeroed stub (data artifact; GemRB rejects it too). The start-game
`BALDUR.GAM` (EE + demo) re-parses to an identical model after `serializeGam`; the 2000-byte size delta is two
count-100 tables the reader never consumes for the template game, so nothing GemRB reads is lost.

## 2026-11-18 — Soak test over all EE areas; IDS tables named by script signatures

`scripts/soak-area.mjs [areas|all] [ticks] [root]` loads each area, drops a level-7 party in, runs N `updateGameLoop`
ticks and reports every thrown exception / logged ERROR. All 423 EE areas × 150 ticks: **0 exceptions**; 3 issues, one
real: AR0015 scripts use `Wait(I:Time*GTimes)` / `Face(I:Dir*Dir)` but only a fixed IDS list was prefetched, so the
synchronous script compiler logged "Missing IDS file gtimes/dir" (GemRB opens IDS lazily). Boot now also prefetches every
IDS named after a `*` in ACTION/TRIGGER/OBJECT signatures. (Other two: OH8100's unreadable embedded CRE — logged as in
GemRB; demo soak noise = areas absent from the partial demo install.) Pinned by `ee-real-data.test.js`.
Totals: unit 2539/2415/0 (GRB_TEST_DATA=1 2534/0; GRB_TEST_EE=1 6/6).

## 2026-11-19 — Combat soak (FIGHT=1): Projectile.moveTo value-copy

`FIGHT=1 node scripts/soak-area.mjs all 500` pits the party against nearby creatures (hostile EA) for 500 ticks per EE
area. Found one crash: `Projectile.moveTo` stored the caller's object by reference, and secondary-projectile spawning
(Projectile.js ~1843) passes a plain `{x,y}`, so the next `doStep` threw `this.Pos.equals is not a function`. GemRB
copies Points by value (Projectile.cpp:893–906); `moveTo` now stores `Point` copies of Origin/Pos/Destination. After the
fix: 423 areas × 500 ticks of combat, 0 exceptions. Pinned in `batch18-projectile.test.js`.
Totals: unit 2541/2416/0.

Follow-up (same day): the soak's HP check used wrong stat indexes; fixed to `IE.IE_HITPOINTS/IE_MAXHITPOINTS/IE_EA`
(the earlier hostile flag was also a wrong index). With real combat (5–11 creatures per area below max HP) all 423 EE
areas × 600 ticks still show 0 exceptions; the demo's only errors are cutscene ActionOverrides targeting Imoen, who is
not in the synthetic party.

GAM size delta traced (GAMImporter.cpp:101–103): header 0x28/0x2c is the "party inventory offset/count" pair that GemRB
documents as "not really used by any engine, and never saved". The start-game template carries 100 × 20 B = 2000 B
there; `parseGam` ignores it (as GemRB does) and `serializeGam` writes 0/0, so the whole −2000 B delta is that unused
stub — every field GemRB reads (party, NPCs, globals, journal, familiars, saved/plane locations) round-trips.

Review pass (verify-status tiers): SpellCore, SpellPointCore, GetItemDistance, ClickCore re-read line-by-line against
GSUtils.cpp:2236–2517/2050–2070/263–292 — all branches match (deviations: log-only lines, NoSeeNoCast colour arg, tolerated
null spell). Promoted from "unverified, mechanically translated" to "reviewed against upstream" (unchecked 504 → 500).

## 2026-11-19 — Unwired script-runtime seams; ToggleDoor strref sentinel

Systematic scan: every `runtime.X?.(…)` optional seam that nothing defines. 21 were never wired, so those actions silently
did nothing. Wired in boot (plain-text projection of DisplayMessage.cpp:186–349): `displayMsgCentered`,
`displayStringCore`, `displayConstantStringValue`, `displayConstantStringAction`, `setTokenAsString` (quest-XP / item-gain /
kill-count / locked-door / DisplayStringHead… feedback and tokens). Still unwired on purpose (audio/movie/UI hosts):
`playDefaultSound`, `displayStringCoreVC` (verbal constants need the soundset + audio), `playMovie`, `switchPlayList`,
`openTravelWindow`, `floatMessageAtPoint`, `updateWorldMap`, `setNextScript`, `canMoveItem`, `beastsINI`, `setDebugMode`,
`getScreenshotPreview`, `getMusicPlaylist`, `disableMusicPlaylist`, `setCursorFeedback`, `writeCharacter`,
`displayConstantStringValue`'s colour. Also fixed ToggleDoor's locked-text check comparing against `-1` while the strref
sentinel is `ieStrRef.INVALID` (0xffffffff) — an invalid strref was shown instead of the generic "door locked" message.
Totals: unit 2541/2416/0 (GRB_TEST_EE=1 7/7).

`playDefaultSound` wired (Audio::PlayDefaultSound, defsound.2da loaded as `GameData::defaultSounds`, Interface.cpp:543):
script runtime + actor services map a `DS_*` index to column 0 of that row (`*` = silent; EE leaves GOTXP blank) and play
the WAV through the injected audio service — door open/close failure, item-gone, XP-gain cues now sound. Pinned by
`ee-real-data.test.js`. Totals: unit 2543/2416/0 (GRB_TEST_DATA=1 2535/0; GRB_TEST_EE=1 8/8).

`DisplayStringCoreVC` wired (GSUtils.cpp:434–466) for both the script runtime (VerbalConstant/VerbalConstantHead actions,
spell-disrupted, picked-pocket) and actor services (`Actor.verbalConstant`: selection/command/battle-cry lines, which never
sounded before): an actor's own strref → console text; otherwise (or for exportable creatures) the soundset WAV through the
audio seam. Documented gap: a TLK entry's attached sound is not exposed by the string cache, so strref-backed lines are
text-only. Actor `displayStringCore` (non-PC verbal constants) also wired (text). Pinned in `ee-real-data.test.js`.
Totals: unit 2543/2416/0 (GRB_TEST_DATA=1 2535/0; GRB_TEST_EE=1 9/9).

## 2026-11-19 — Review queue + 4 more unwired script-runtime seams

`scripts/review-queue.mjs` ranks the still-"unverified" action handlers by how often real EE scripts use them (CreateCreature,
Spell*, ForceSpell*, ApplySpell, CreateVisualEffect*, AttackReevaluate, JumpToPoint, Enemy, UseItem, DestroySelf, Shout …).
Reviewed line-by-line against Actions.cpp/GSUtils.cpp and promoted to "reviewed against upstream" (unchecked 488 → 471):
JumpToPoint(+Instant), Enemy, DestroySelf, Shout/GlobalShout, AttackReevaluate/AttackOneRound, Spell/SpellPoint/*NoDec,
the ForceSpell/ReallyForceSpell family, ApplySpell, CreateVisualEffect(+Object), ClearAllActions, ChangeAIScript,
TriggerActivation, OpenDoor, EscapeArea, Fade{To,From}Color, MoveViewPoint, CutSceneID, EquipMostDamagingMelee/Ranged, Kill,
CloseDoor, Unlock, DestroyItem, AddXPObject — all bodies match (notes: CreateVisualEffect's VEF branch is deferred; only 2 VEFs
ship in EE). Second seam sweep found 4 more never-wired script-runtime hooks that ~15 call sites silently skipped:
`displayConstantString`, `displayConstantStringName` (spell disrupted / can't see target / paladin & ranger fall …),
`hasStringReference` (AddXPObject always took the plain-XP branch), `hasFeedback` — now wired in boot.
Totals: unit 2544/2416/0.

Review pass 2 (unchecked 471 → 454): ClearActions, MakeUnselectable, RemoveSpell, CreateItem, TakePartyItem,
TakeItemReplace, StartCutScene, SetPlayerSound, SelectWeaponAbility (MAX_QUICK*SLOT 8/5, EF_ACTION 8 verified),
MoveViewObject, ScreenShake, LeaveParty, UseItem (UI_NOAURA 16, TARGET_DEAD 3 verified), MoveToObject{,NoInterrupt,UntilSee,Follow}.
**Real bug**: `MakeUnselectable` dropped Actions.cpp:3808–3818 (the actor branch: quiet `SelectActor(actor,false)` when the
duration is non-zero, then `SetCircleSize()`), so scripted unselectable actors stayed selected with a stale circle. Fixed;
pinned by `make-unselectable.test.js`. `scripts/review-queue.mjs` prints the next handlers to review by real-script usage.
Totals: unit 2546/2418/0 (GRB_TEST_DATA=1 2546/2537/0).

Review pass 3 (unchecked 454 → 441): AddStoreItem, TransformItem, ApplyDamage, MoveToOffset, PlayDead, Lock, Polymorph,
DayNight, SoundActivate, DisplayStringHeadOwner, Hide, Activate, Deactivate. **Real bug**: Activate/Deactivate skipped the
`!tar → AmbientActivateCore` fallback (Actions.cpp:2764–2796, "deferred" in the port although the core was already ported), so
scripts toggling named area animations (fires, glows, PST/BG2 ambient props) did nothing. Wired; pinned by
`activate-animation.test.js`. Totals: unit 2547/2419/0.

## 2026-11-19 — Spell/effect soak (`scripts/soak-spells.mjs`): 5 crashes found across all 1648 EE spells

`node scripts/soak-spells.mjs [prefix|all] [ticks]` casts every spell in the key (ReallyForceSpell by number, else
ApplySpellRES by resref) from a level-20 caster at an adjacent creature and ticks the engine, reporting exceptions/ERRORs.
First run: 4 distinct crashes (462 spells had no number and went unexercised until the ApplySpellRES fallback). Fixed:

- **ApplySpell / ApplySpellRES** (a top-5 action in real scripts: 1681 uses) crashed on every call: `projectileServices.applySpell`
  passed `fxServices` to `Spell.getEffectBlock`, which then used its bare-array default queue (no `checkImmunity`). It now gets a
  real `EffectQueue` factory + apply seam.
- **fx_set_map_note (0xfd)** called `AreaMap.addMapNote(point, color, strref)` — only the `(point, note)` overload existed (and
  stored the caller's Point by reference). Both Map.cpp:2770–2785 overload families are ported; Pos is a Point value copy.
- **EffectQueue.createUnsummonEffect** (fx_summon_creature with absolute timing) called `svc.defaultTicksPerSec()` — it is a number.
- **fx_select_spell / CastFromList** used `GameData.readResRefTable(res)`'s return value as the list; it fills an out-array.
- **Prefetch gap**: spells cast by other effects (opcodes 0x92/0x94/0xe8 `fx_cast_spell*`) were never prefetched, so
  `DirectlyCastSpell`'s `getSpell` (cache-only here, lazy in GemRB) silently dropped the cast; `prefetchParsed` now follows them.
  `Scriptable.castSpell` additionally aborts cleanly (logged ERROR) instead of dereferencing a missing spell.
  Existing unit mocks had encoded the wrong shapes (list-returning `readResRefTable`, reference-identity `Pos`); updated to the real
  contracts. Result: 1648/1648 spells × 25 ticks, 0 exceptions. Totals: unit 2548/2420/0 (GRB_TEST_DATA=1 2539/0; GRB_TEST_EE=1 9/9).

## 2026-11-19 — Item / dialog / creature soaks; CharAnimations.lockPalette shadowing

New soaks over the whole EE corpus: `soak-items.mjs` (2867 items: give → EquipItem → UseItem, 15 ticks), `soak-dialogs.mjs`
(2884 dialogs × first/last-option walks), `soak-creatures.mjs` (4735 CREs spawned hostile beside a party, 40 ticks). Items and
dialogs: 0 exceptions. Creatures found one real bug: `CharAnimations` had a `lockPalette` bool field **and** a `lockPalette()`
method (C++ `lockPalette` vs `LockPalette`); the instance field shadowed the method, so `Actor.setLockedPalette` →
`anims.lockPalette?.()` threw "not a function" for every animated actor receiving fx_stoneskin/palette-lock effects. Method
renamed `LockPalette` (C++ spelling). A scan for other field/method name collisions found only `GameControl.viewport`
(dead `viewport()` method; callers use the host facade or `getViewport()`), left as is. 4735/4735 creatures now clean.
Totals: unit 2549/2421/0.

Store soak (`scripts/soak-stores.mjs`): all 172 EE stores opened as sessions; 1477 buys, 1473 sells (+ identify, steal, inn rooms,
tavern drinks, temple cures) → 0 exceptions. (Harness note: `Inventory.getSlotItem` throws for out-of-range slots exactly like
GemRB's `[[noreturn]] InvalidSlot`.) Review pass 4 (unchecked 441 → 436): Help, AddExperienceParty, SetCursorState (CS_HIDEGUI 16),
TakePartyItemAll (MIC enum −2/−1/0/1 verified), DropInventory. Totals: unit 2549/2421/0.

## 2026-11-19 — AR0700 host warnings: vcdetail via unhardcoded fallback; MOVE soak notes

Host log for AR0700 (user's classic install) showed `missing stats table VCDETAIL.2da` / `CHMB1.2da`. `vcdetail.2da` is loaded
silently by GemRB (GameData.cpp:1042) and ships in its `unhardcoded/` dirs, which GemRB mounts as the lowest-priority source
(Interface.cpp:328–401). `GameData.getVBData` now loads silently and the boot table loader falls back, for ANY missing table, to the
vendored `unhardcoded/<game>` then `unhardcoded/shared` text (previously only `clastext`). `CHMB1.2da` could not be reproduced (not
requested by the engine on EE/demo; `avprefix` loading is not ported, so it is not that) — needs the user's install to trace.
The "missing BAM file NSIMG1 …" lines are NPC animation BAMs absent from that install (data, not a bug).
`soak-area.mjs` gained `MOVE=1` (random connected targets, direct WalkTo, 3 legs) — findings: pathing/walking has no exceptions; the
"stuck" signals were all environment: an earlier area's script leaves the game paused (harness now unpauses per area).
Totals: unit 2550/2422/0.

## 2026-11-19 — AR0700 host "missing BAM" warnings were a naming bug (GemRB CharAnimations law)

User log: `missing resource: BAM file NSIMG1 / NBOYG1 / NNOWG1 (civilians), SNOMCG1 / SNOWCG1 (nobles)`. Verified against the key: the
files exist as `NBOYHG1`/`NBOYLG1`(+`E`) and `SNOMC`. The host (`apps/game/sprites.js resolveActorBody`) named every body
`PREFIX+"G1"`; GemRB names by animation type (CharAnimations::GetAnimResRef → AddSuffix family, CharAnimations.cpp:931,1085–1130,
1280–1330): `IE_ANI_ONE_FILE` is the bare prefix (`NewResRef = ResRefBase`, no suffix); `IE_ANI_FOUR_FILES_3` (civilians) is
`[NAME][H|L]G1[/E]` (AddHLSuffix). Fixes: (1) `Avatars.AV_TYPE.FOUR_FILES_3` + `stanceAnimRef` ported for it (H/L by orientation parity, WALK
first in H, 'E' files for the mirrored half); (2) `resolveActorBody` uses the stance-law name for ported types and the engine's own
`CharAnimations.getAnimResRef` (READY, orientation 0) for every other type. Checked against both installs: all 341 avatar rows now
resolve to existing BAMs except genuinely absent ones (IWD types, a few EE-only). Pinned by `apps/game/body-resref.test.js` +
`avatars.test.js`. Totals: unit 2554/2425/0.

## 2026-11-19 — script-named tables, debug campaign load, and why prefetch-guessing is retired

User logs: AR0602 `missing stats table IMPORT01–03.2da` (TakeItemListPartyNum), AR0607 `Aerie` not found
(MoveGlobal/Polymorph/SetBeenInPartyFlags), `missing BCS script cutskip2` (SetAreaScript inside the `newgame` cutscene).
Common cause: GemRB reads every resource lazily and synchronously on first use (`GameData::LoadTable/GetItem/…` →
`ResourceManager::GetResourceStream`, core/ResourceManager.cpp:166 → `KEYImporter::GetStream`, KEYImporter.cpp:207–236 →
`BIFImporter::GetStream`, BIFImporter.cpp:137–157); our engine reads from an async-prefetched cache, so anything the boot
scan did not predict is "missing". Landed now: (1) the BCS scan also prefetches the 2DA operand of TakeItemList/
TakeItemListParty/TakeItemListPartyNum/SetToken2DA (Actions.cpp:4798,4811,4828,7667); (2) the host's `?debug=1&area=` path
now loads BALDUR.GAM too, whose non-party NPCs are global script targets (Matching → `game.findNPC`), so Aerie exists.
Tried and **rejected**: a complete operand table + recursive script/dialog/creature scan. Unbounded, it never finished from
BALDUR.BCS; bounded to 3 hops, it still ran for minutes, and any bound still misses. Owner decision: replace guessing with
GemRB's synchronous on-demand read path (next work), and AGENTS.md rule 11 — mirror GemRB, no home-grown mechanisms.
The `newgame` "Failed to find CutSceneID target" errors are faithful (GameScript.cpp:1970) with a 1-PC party.
Totals: unit 2556/2425/0.

## 2026-11-19 — sync resource read path ported (stage 1 of "GemRB-faithful synchronous loading")

Plan: replace the async ResourceScheduler + boot prefetch/peek cache with GemRB's own synchronous on-demand path
(AGENTS.md rule 11). Stage 1 (this entry) ports the read layer; GameData/boot/host switch over next, then the web host
moves the engine into a Worker (the only browser context with blocking reads).
Ported, mirroring upstream file by file: `core/System/VFS.js` FileExists/DirExists/DirectoryIterator (VFS.cpp:196–215,
655–774) over one injected platform filesystem (`setPlatformFilesystem`; sync `openSync/readSync/existsSync/
isDirectorySync/listSync`); `core/Streams/PosixFile.js` + `FileStream.js` (FileStream.cpp); `FileCache.js`
CacheCompressedStream (FileCache.cpp:20–43); `plugins/ZLibManager` (sync `inflateSync` codec seam); `BIFImporter` class
OpenArchive/ReadBIF/GetStream + DecompressBIF/BIFC (BIFImporter.cpp:23–188); `KEYImporter` class Open/FindBIF/
MergeBifsFromPath/HasResource/GetStream (KEYImporter.cpp:13–252, one BIFImporter per GetStream like upstream);
`DirectoryImporter`/`CachedDirectoryImporter` (DirectoryImporter.cpp); `ResourceManager` AddSource/AddPathToSource/
Exists/GetResourceStream/GetResource (ResourceManager.cpp:72–229); `initializeSearchPath` in Interface.js
(Interface.cpp:205–279, 328–401). Deviations: no platform write seam yet → CachePath is FileCache's in-memory map
(decompressed BIFC lives for the realm); home/user-profile overrides skipped (no OS profile dir); GemRB's shipped
`unhardcoded/` dirs are the vendored static maps (`StaticDirectoryImporter`). Measured: EE search path builds in ~40 ms;
IMPORT01.2da / CUTSKIP2.bcs / AERIE.cre each read in ~1 ms on first request. Node platform gained the sync methods
(`fs.*Sync`, `zlib.inflateSync`); persistent byte caching stays platform-side (owner: outside the engine copy).
Pinned by `test/resource-manager-sync.test.js` (KEY→BIF lazy read, override > KEY > unhardcoded order, BIFC cache).
Totals: unit 2560/2429/0.

## 2026-11-19 — engine switched to GemRB's synchronous on-demand loading (stage 2)

The engine now reads every resource the moment it is asked for, like GemRB (GameData::LoadTable/
GetItem/… → ResourceManager::GetResourceStream). `createGameSources` builds the ported search path
(stage 1) and returns `ResourceBytes`, a thin byte facade (`getBytesSync/getTextSync`; async forms
only wrap them). `createResourceCache` is now a memoised lazy loader: every `peek*` reads on a miss,
`prefetch*` is the same read behind a promise. **Deleted**: the async `ResourceScheduler`,
`KeySource`, `DirectorySource`, `StaticSource`, the boot prefetch lists (BOOT_TABLES/COMBAT_TABLES/
CHARGEN_TABLES/SCRIPT_IDS + referenced-IDS scan + starting-kit prefetch), the BCS dependency scan
(`prefetchScriptDependencies`, SCRIPT_TABLE_ACTIONS), creature-dependency and effect-visual scans, and
the loadTable unhardcoded fallback (the search path ends in unhardcoded sources, Interface.cpp:395–401).
Also synchronous now: TLK strings (`Tlk.getStringSync`, TLKImporter reads its FileStream on demand),
BAM decode (`parseBamSync`, BAMC via ZLibManager), the area searchmap/lightmap
(`loadAreaSearchmap`, read on first `peekSearchmap` like AREImporter::GetMap), `GameData.getEffect`
(services return an imported Effect, GameData.cpp:211–235 — previously masked because EFFs were never
prefetched). Behaviour change, faithful: ChangeMap → GetMap loads an unprefetched destination at
once (AR0602→AR0601 travels with no "travel-unavailable" host round-trip). Browser: `HttpFilesystem`
gained synchronous XHR reads (256 KiB range blocks; dev server `/-/ls?long=1` listing with types and
sizes) and `webCompression` gained `inflateSync` (fflate). Verified in the browser on EE: AR0602 boots,
IMPORT01–03 and cutskip2 load on demand; remaining warnings (KBARCH01.bcs, CHMB1.2da) are files absent
from the install. Deviation/next: the folder picker cannot boot until the engine runs in a Worker
(FileReaderSync / OPFS sync access handles) — the next host milestone.
Totals: unit 2555/2424/0.

## 2026-11-19 — stage 3: picked folders + OPFS cache read synchronously on the page (no Worker)

Owner choice over the original "engine in a Worker" plan, after two browser experiments: (1) Chromium
routes async fetch/XHR through a Service Worker but **synchronous XHR bypasses it** (404 from the real
server) — so a SW cannot serve the engine's blocking reads; (2) a synchronous XHR of a `blob:` URL made
from `file.slice(a, b)` works on the page for picked `File`s and OPFS files (200 random reads, 26 MB,
~180 ms, byte-exact). Platform-only change (thinnest seam, AGENTS rule 11): `platform-web/blob-sync.js`
(readBlobSync, BlobRandomAccessFile); `WebFilesystem.prepareSync()` indexes the picked tree (entries +
File objects) and serves `openSync/existsSync/isDirectorySync/listSync` from it; `CachedFilesystem.prepareSync()`
indexes the OPFS namespace, serves hits through blob slices and copies misses in the background via the
source's async `open`. `createGameSources` awaits an optional `filesystem.prepareSync()` once before
installing the filesystem. Verified on EE via the /game mount: session 1 cached 22 files (518 MB);
session 2 booted AR0602 with 603 OPFS hits / 58 misses (all Patch24.bif, 576 MB > the 512 MB per-file
cap). The picker dialog itself cannot be automated; its sync path is pinned by platform-web unit tests.

## 2026-11-19 — one-time "copy game into browser" import (platform only)

Owner request: read the game folder once, then play from browser storage. `CachedFilesystem.importAll()`
walks the source through its synchronous listing, copies every not-yet-cached file into OPFS (one at a time,
8 MiB chunks, through the source's async `open`) and writes an `__tree.json` manifest of what is available
offline; `ImportedFilesystem` (OPFS-only GameFilesystem) boots from that manifest + the stored files.
Default exclude `movies/` and `music/` (subsystems skipped for now); per-file cap raised to 2 GiB (EE's
Patch24.bif is 576 MB) — the storage quota stays the real limit and files that do not fit are reported as
skipped and omitted from the manifest. Host: "Copy game into browser" after a cached boot, "Play from browser
copy" on the start screen. Sprites need no separate cache: the engine's normal KEY → BIF slice path reads the
stored BIFs. Verified on EE in the in-app browser (2.6 GB quota): 575 files / 2.33 GB stored (1082 skipped,
quota), then a fresh session with no source booted AR0602 with all 36 sprites and zero `/game/` requests.
Pinned by `packages/platform-web/test/cache-filesystem.test.js` (import → offline boot).

## 2026-11-19 — NEWGAME intro audit: spell-hit VVC, cast-message strref, script sounds, MR on self

Headless trace of the AR0602 NEWGAME cutscene (Irenicus `CSJon` → Dimension Door, SPIN794, Disintegrate on
`ishaddud`) on the demo and on BG2:EE, against GemRB. Fixed (GemRB parity):

- **op 141 `fx_visual_spell_hit`** (`FXOpcodes.cpp:4610–4642`) delegated to a `ctx.playSpellHit` seam that
  nothing provided and returned APPLIED, so the effect lingered in the queue and re-ran every tick while
  drawing nothing (demo SPWI402's `SPDIMNDR` portal never appeared). Now a faithful port: lazy `shtable`
  read into `gameData.spellHits`, VVC at the target (Parameter1) or `fx.Pos`, `ZOffset += 45`, palette
  `Parameter2 >> 2` for types < 32, blend + PlayOnce, area cell, always FX_NOT_APPLIED; unknown type logs ERROR.
- **HCStrings vs TLK strrefs** — `Scriptable.displaySpellCastMessage` / `spellcraftCheck` /
  `checkWildSurge` passed the HCStrings _enum index_ to `getString` (a TLK strref), so the cast prefix read
  TLK row 56 (ActionCast's index: "A gem? Why, certainly…"). Upstream uses the `GetString(HCStrings)` overload
  (`Scriptable.cpp:903`, `:1204`, `:1470`); they now use the `getHCString` seam (strings.2da mapping).
- **Script sounds** — `ScriptRuntime.playSound` was never wired in boot, so every PlaySound /
  PlaySoundPoint / PlaySoundNotRanged / PlaySoundThroughVoice was a silent no-op (the intro's eff_m20 etc.).
  Wired to `playSoundRes` with GemRB's `PlaySound({})` MESSAGE (`Actions.cpp:1933–1955`). Deviation: the
  web audio seam has no spatial/speech channels, so position and isSpeech are dropped.
- **Missing sounds now warn** — `playSoundRes` read asynchronously and swallowed misses/errors. It now reads
  synchronously like `AudioPlayback::GetBuffer` (`Playback.cpp:186–205`) and logs ResourceManager's WARNING
  `Couldn't find 'X'... Tried X.wav` (`ResourceManager.cpp:221–224`) even without an audio driver. The web
  AudioService now reports decode/playback failures with the resource name instead of an unhandled rejection.

Dug, not changed (recorded so nobody re-digs):

- **Disintegrate does not kill `ishaddud`, and that is GemRB behaviour.** SPWI056's projectile 217 `SMLLNPC`
  is an AoE with `AFlags 0x40` (PAF_ENEMY). Caster and victim are both EA 128 (demo and EE CREs), so
  `Projectile::CalculateTargetFlag` (`Projectile.cpp:908–966`) returns `GA_NO_NEUTRAL` for a neutral caster
  ("make everyone an enemy of neutrals") and `SecondaryTarget` skips the neutral assassin; the primary
  target gets no payload because Extension projectiles only explode (`Projectile.cpp:571–573`). Our port
  matches line for line; the original engine evidently differs. Left as GemRB has it (rule 11).
- **SPIN794's `SPFLSRIN` plays on the caster, not the point** — faithful: a point projectile's payload
  falls back to the caster (`Projectile.cpp` Payload) and op 215 mode 0 plays at `target->Pos`
  (`FXOpcodes.cpp:6181–6184`).
- **EE: Irenicus resists his own Dimension Door.** EE SPWI402's self effects carry Resistance 1 and Irenicus
  has magic resistance; `CheckMagicResistance` exempts self-casts only under `SELECTIVE_MAGIC_RES`
  (`EffectQueue.cpp:951–957`), which BG2EE's gemrb.ini sets. Our boot's `hasFeature` is a two-flag stub
  (REVERSE_TOHIT, START_ACTIVE) and never runs `Interface::LoadGemRBINI`'s `[resources]` feature loop
  (`Interface.cpp:1584–1588`), so every gem.ini feature is off. Open: port that loader (bg2 classic's
  gemrb.ini is not vendored yet; only `bg2ee.js` carries one).
- Side findings for later: ITMImporter skips `ProjectileAnimation--` and the melee→78 override
  (`ITMImporter.cpp:303–312`; SPLImporter does decrement); ~58 optional `ctx.*?.()` opcode seams in
  FXOpcodes/IWD/PST handlers have no provider in boot (e.g. `setFadeColor`, `summonCreature`,
  `playRemoveEffect`) and silently no-op.

Pinned by `fxopcodes.test.js` (VisualSpellHit one-shot), `batch76/77/83` (HCStrings prefixes),
`boot-scripts.test.js` (PlaySound reaches audio; missing sound warns, real disc).
Totals: unit 2560/2428/0 (GRB_TEST_DATA=1: 2560/2548/0).

## 2026-11-19 — LoadGemRBINI feature flags + GameType (closes the EE Dimension Door gap above)

Boot's `hasFeature` was a two-flag stub (REVERSE_TOHIT, START_ACTIVE); every other GFFlags was off, so
e.g. SELECTIVE_MAGIC_RES never exempted self-cast effects from magic resistance (EE Irenicus resisted his
own Dimension Door). Ported the GFFlags half of `Interface::LoadGemRBINI`: the `game_flags` name table
(`Interface.cpp:1402–1494`, enum order, 91 = `GFFlags.COUNT`) and the `[resources]` set/clear loop
(`:1584–1591`, absent key = off) as `game_flags` / `loadGemRBFeatures` in `core/Interface.js`; boot builds
`hasFeature` from it unless a host injects one. Classic bg2's `gemrb.ini` is now vendored alongside bg2ee's
(`scripts/vendor-unhardcoded.mjs` allowlist); as flags they differ only in HasEEEffects and NameEveryoneOnTab.

Deviations (thin seams):

- **GameType.** GemRB takes it from GemRB.cfg and only autodetects classic games ("auto" →
  `GUIScripts/<game>/Autodetect.py`; there is no bg2ee hint). Our hosts have no cfg, so
  `createGameSources` uses `config.gameType`, else `bg2ee` when `engine.lua` exists at the game root (the
  EE marker GemRB itself checks, `Interface.cpp:219–225`), else `bg2` (the demo and SoA/ToB).
- **Which gemrb.ini.** Upstream reads `gemrb` through the resource manager after mounting
  `unhardcoded/<GameType>`. Our search path keeps its older order (bg2ee set first for every game), which
  would give the classic demo EE's `HasEEEffects = 1`, so boot reads the vendored file for the detected type
  directly. The search-path mount itself is unchanged.
- Other gemrb.ini keys (fonts/cursors/tooltip resrefs, FistStat, StepTime, GroundCircleBAM*, INIConfig,
  MaximumAbility, TextScreenSpeed, MaxFXOpcode) remain unported.

Verified: headless EE NEWGAME — SPDIMNDR at both ends, Irenicus at (3036,3443) 15 ticks after the cast;
in the browser on EE the bg2ee ini loads (SelectiveMagicRes, HasEEEffects on). No suite regressions from
enabling the full flag set. Pinned by `gemrb-ini-features.test.js`.
Totals: unit 2565/2432/0 (GRB_TEST_DATA=1: 2565/2553/0).

## 2026-11-19 — web sync reads cached per original file in memory (block cache)

Owner report: the first EE load made ~6000 blob reads. Cause: the engine reads like GemRB — many small
FileStream reads (ReadDword…, ≤16 KiB SliceStream copies) and a fresh BIFImporter per KEYImporter::GetStream
(KEYImporter.cpp:230–236) — and each became one blob XHR, with no memory between opens. Fix (platform only,
engine untouched): `platform-web/block-cache.js`, one page-wide LRU of 1 MiB blocks keyed by the original file
(File identity for picked/OPFS files, URL for HTTP), used by `BlobRandomAccessFile` and `HttpSyncFile`
(replacing its per-open 256 KiB blocks). Measured EE boot to AR0602 over /game: 5804 engine reads → 84 fetches,
76 MB resident. Parsed sprites/tables are still not persisted (owner: original files only).

## 2026-11-19 — standardized, filterable logging (one LogEvent stream, fixed categories)

Owner request: dev-console logging that is predictable and filterable live, covering every kind of
game event, with no silent failures (missing sprite, sound, animation, effect, spell or target always
warns). Before this change, lines came from five shapes: `MainLogger` `[Owner]` lines, the host's
`[script]`/`[world]`/`[render]` `console.info` JSON, `onDebugEvent`, GemRB `Log()` (which went
**nowhere**: `toggleLogging` was never called, so `Scriptable`'s "Spell not found, aborting cast!" was
dropped), and ad hoc `runtime.log`/`services.log` adapters (game-sources downgraded MESSAGE to debug).

Mirrored GemRB first (rule 11). Its filter is LogLevel per writer plus DebugMode bits for verbose
traces (`Debug.h:14`, `InDebugMode(ACTIONS)` at `GameScript.cpp:2276`, `ScriptDebugLog`
`GameScript.h:342`). Both are kept, and engine call sites keep `Log(LEVEL, "Owner", fmt)`.

- **Bridge.** `routeGemRBLog(logger)` installs one `LogWriter` (`Logging.cpp:77`), so the global
  `Log()` reaches `createLogger`. `bootEngine` routes to its injected logger.
- **Shape.** `{time, level, levelName, category, owner, message, data?, text}`. `logData()` and
  `LogMessage.data` carry a JSON-friendly payload (port addition).
- **Categories (port addition; GemRB has none).** A fixed set of 15, derived from the GemRB owner
  through `OWNER_CATEGORY`, so engine sites need no new argument. A filter change syncs each
  category's DebugMode bits: shown at MESSAGE or chattier turns them on.
- **Upstream lines ported at their sites.** PerformAttack's COMBAT lines and "Attack" buffer
  (`Actor.cpp:7382–7664`), DisplayCombatFeedback (`:4604/4658/4671`), the ACTIONS trace and the
  ActionOverride/sleep `ScriptDebugLog`s (`GameScript.cpp:2254–2281`), the invalid-variable warning
  (`GSUtils.cpp:1792`), and the targetless opcode (`EffectQueue.cpp:1237`).
- **Contest: ACTIONS trace level.** Upstream uses WARNING so the trace survives its single global
  level. The port uses MESSAGE, once per action start, so warnings stay reserved for problems; the
  per-category filter makes WARNING unnecessary.
- **Port-added observation points** (marked at each site, behavior unchanged): missing action
  target, opcode without a handler (once per opcode), death, cast start, SetVariable trace,
  PickPockets outcomes, StoreSession transactions (refusals warn with the reason), dialog events,
  pause, cutscene mode, door/region/party/area events (`logDebugEvent`), and the loop tick (DEBUG,
  guarded). A resource the boot cache asked for and did not get is reported once: WARNING for
  content, MESSAGE for tables and IDS, which are optional probes like `LoadTable(silent)`. Host
  sprite, GUI, fog and projectile art that is missing or undecodable now warns once instead of
  falling back silently.
- **Host.** `apps/game/log-console.js` provides `window.__grbLog` (list, level, enable, disable,
  set, only, all, reset, recent, debugMode), saved in localStorage, plus Debug tools › Log filter.
  The host's own `console.*` lines were removed; it only filters and projects.

Spec: [`specs/logging.md`](./specs/logging.md). Pinned by `logging.test.js`, `log-sites.test.js`,
and `apps/game/log-console.test.js`.
Totals: unit 2592/2459/0 (GRB_TEST_DATA=1: 2592/2580/0).

## 2026-11-19 — Real GUI (CHU) port: feasibility census

Owner asked how hard it would be to replace the interim DOM panels with the game's own UI files
and logic. Census against the oracle (`_blobs_/gemrb-master/gemrb`):

- **Data side is ready.** `plugins/CHUImporter` is ported and verified; BAM/MOS/BMP decode,
  TLK strings and 2DA tables all work, so every window, control and image the GUI needs can be
  read today.
- **GUI runtime is mostly seams, not ports.** `core/GUI` upstream is ~10.1k C++ lines
  (`View.cpp` 966, `WindowManager.cpp` 807, `TextArea.cpp` 753, `Window.cpp` 737,
  `Button.cpp` 724, `EventMgr.cpp` 535, `ScrollView.cpp` 402, `Control.cpp` 352, plus
  `GameControl.cpp` 2930) and `core/GUI/TextSystem` ~1.9k more. On our side only `GameControl.js`
  is substantial (1275). View, Window, WindowManager, Button, Label, TextArea, ScrollBar,
  Slider, TextEdit, EventMgr and Font are 28–225-line seams, and Console, GUIAnimation,
  GUIFactory, MapControl, Progressbar, ScrollView, Tooltip, WorldMapControl and
  TextSystem's GemMarkup/TextContainer are 8-line stubs. `boot-plan.md` § "UI strategy" overstates this ("much of the GUI logic …
  already ported").
- **The GUI logic is Python.** The in-game windows are GUIScripts, not C++: `ActionsWindow.py`
  1671, `GUISTORE.py` 2011, `InventoryCommon.py` 1194, `Spellbook.py` 928, `GUIMG.py` 839,
  `GUIREC.py` 824, `GUICommon.py` 820, `PortraitWindow.py` 443, `GUICommonWindows.py` 407,
  `Container.py` 300, `MessageWindow.py` 245, `GUIWORLD.py` 153, `bg2/GUIINV.py` 228 … about
  16k lines for in-game play, 24.6k counting char-gen. They talk to the engine only through the
  `GemRB` module: **278** `GemRB_*` entry points in `plugins/GUIScript/GUIScript.cpp`
  (13.6k lines). Our `plugins/GUIScript/*` are 8-line stubs.
- **Two routes; the second follows rule 11.**
  1. Hand-port the Python windows to JS. That is 16k+ lines of transliteration, which would
     drift from upstream and become our own GUI code.
  2. Run the **original `.py` files unmodified** in a browser Python (Pyodide, about 10 MB of
     wasm), and port `GUIScript.cpp`'s `GemRB` module to JS as the binding layer. The scripts
     are GPL-2.0-or-later GemRB files, which can be vendored the way `unhardcoded/` already is.
     Only the 278-function binding plus `core/GUI` is our port. This is the GemRB architecture
     itself (C++ core, Python GUI), not a workaround.
- **Rendering.** The faithful GUI draws CHU windows as pixels through the Video seam. That is
  the end state `boot-plan.md` names, and it supersedes the AGENTS.md "windows → DOM" split once
  the port lands. The DOM panels stay as the harness until then.
- **First milestone that shows something** (smallest end-to-end slice): `View`/`Window`/
  `WindowManager` draw + `Button`/`Label` + BAM `Font` + `EventMgr` hit-testing, Pyodide boot,
  and the `GemRB` calls that `Container.py` (GUICONT) reaches: 17 direct, 72 with its imports (`GUICommon`, `GUIClasses`, `InventoryCommon`, `CommonWindow`, `GameCheck`). The real container window
  would then replace the DOM loot panel, which was rebuilt in this round as interim chrome.

No code changed for this entry; it is the census the "Real GUI milestone" (`boot-plan.md` Next
moves #2) starts from.

## 2026-11-19 — Interim DOM UI rebuilt (host only)

The `apps/game` panels were rebuilt from the ground up as one system. The engine was not
touched, and every panel still only projects engine state (rule 5).

- **One stylesheet:** `apps/game/ui/gameui.css` replaces every panel rule in `style.css`. It
  holds one token set (brass accent shared with the header, plus a sand icon ground for BAM
  art), and `style.css` keeps only the host chrome (header, debug drawer, stage, world labels).
- **Fixed docks instead of floating panels:** a menu rail on the left, a party column on the
  right, and the action dock (one icon row, resizable sections) along the bottom. The draggable
  Panel with layout modes is gone.
- **One window shell (`Win`):** Inventory, Character record, Spells, Barter and Loot share it.
  Drag the title bar to move, double-click it to recentre; the position is kept per window and
  stays on screen, and Esc closes the frontmost window. The party picker shows portrait chips.
  The inventory is a paper-doll grid with stat tiles; the record shows per-class XP bars.
- **Dialog, game log and area text** use the same tokens and sit above the dock.
- **Debug tools** moved into a tabbed drawer (World / Lab / Log), toggled with ` . The area
  switcher stays in the header.

This is still interim chrome until the CHU port (see the census entry above).

## 2026-11-19 — Whole-engine gap audit (what is missing)

Independent check of the ledger (`port-status.md`, last generated round 920, 2026-11-16)
against the code and the oracle.

- **Script surface is complete by name.** A runtime diff of every link array against
  `GameScript.cpp`'s tables shows actions 637 bound vs 624 upstream with a handler, triggers
  429 vs 421, objects 139 vs 139. Only `CreateVisualEffectObjectSticky`
  (`GameScript.cpp` actionnames) is unbound. The no-op handlers (`buystuff`, `layhands`,
  `movecursorpoint`, `setcutscenebreakable`, the `assign`/`eval` triggers) match upstream no-ops
  and TODOs. The risk is verification: `ActionLinks.js` carries 347 "unchecked" methods.
- **Rendering and input orchestration sit in the host, not the engine.** `Map.drawMap` (Map.cpp:937+),
  `drawStencil`/`drawWallPolygons`/`drawOverheadText`, and `GameControl.drawSelf`/`onMouseDown`/
  `onMouseUp` forward to `services.*`. `apps/game/main.js` (2,558 lines) re-implements the
  draw order, fog edges, ground piles, projectile streaks and click→select/move/attack/talk,
  with 10 "interim" markers. That is engine behavior living in the view, against AGENTS rules
  4 and 5. The host should only blit and forward events.
- **Save/load is format-only.** `serializeGam`/`serializeSav`/`serializeAre`/`serializeCre`
  exist, but no path writes live Game state, `SaveGameIterator` is an 8-line seam, and
  `loadCampaignTemplate` throws "A saved party requires save-game loading".
- **Audio: sounds only.** ACM/WAV effects play through the platform audio service. Music
  (`MUSImporter`, the ACM `decoder`/`unpacker`), `core/Audio/*` (Ambient, AmbientMgr,
  MusicLoop, Playback, SpatialMonitor) are 8-line seams, so there are no area ambients,
  playlists or positional falloff.
- **Character generation:** `core/CharGen.js` exists, but the host boots a provisional
  fighter (CharGen.py:20 / CharGenEnd.py:112–140); there is no chargen flow.
- **Real GUI:** see the CHU census entry above; there is no journal, area map, world-map
  window, options or save screens.
- **Largest unported slices (ledger):** `Interface.cpp` 35% (2.8k LOC left), `GSUtils.cpp`
  53%, `GameScript.h` 40%, `Inventory.cpp` 68%, `VFS.cpp` 40% (write side), `GameData.cpp`
  70%, `Container.cpp` ~82%.
- **Verification debt:** 751 bulk-translated methods; 430 (57%) are unchecked, 186 reviewed,
  135 test-pinned.
- **Ledger drift:** `TlkOverride.js` says "100% ported" but targets
  `packages/core/src/formats/tlk.js` in the deleted `@grb/core`; there is no TOH/TOT reader.
  The report's hygiene warnings still point at archived `apps/web` / `e2e` files.

## 2026-11-19 — Moving world drawing into the engine: state and plan

Owner asked to move drawing out of `apps/game/main.js` into the engine. The behavior law is
`specs/rendering-order.md`. This entry records what the engine actually has, dug from
`Map.cpp`, `SDLVideo.cpp` and `SDL20Video.cpp`.

**Upstream mechanics (not yet in the spec):**

- `SDLVideoDriver::BlitGameSprite` (SDLVideo.cpp:376–381) builds the source rect from the
  sprite frame and the destination as `p - Frame.origin`, then calls `BlitSpriteClipped`
  (:406–482). That function clips against `ClippedDrawingRect`, XORs the sprite's own
  MIRRORX/MIRRORY `renderFlags`, ORs in its `BLEND_MASK`, drops BLENDED when the sprite has no
  transparency, and blanks palette colour 0 for ONE_MINUS_DST/DST/SRC blends. All of that is
  platform-free and belongs in engine `Video`. Only the native copy is the driver's job.
- Stencils (SDL20Video.cpp:387–441): a STENCIL_* blit renders into a scratch buffer, masks it
  with one channel of the stencil texture, applies ALPHA_MOD/HALFTRANS, then copies to screen.
  `Map::DrawStencil` (Map.cpp:2357–2386) fills each wall polygon with channels R = 0xff, or
  0x80 for WF_DITHER (all walls); G = R for WF_COVERANIMS, else 0; B = 0xff (always opaque);
  A = 0x80 (always dithered).
- `SetDrawingStencilForScriptable` (Map.cpp:1343–1392): birds never occluded; behind a wall →
  STENCIL_DITHER plus ALPHA for selected or hovered actors and highlighted containers, else
  RED. Area animations use GREEN unless NoWall (:1394–1415); VVCs and projectiles use BLUE
  (dither on) (:1417–1462). A per-object stencil is built when an object is both in front of
  and behind walls (`SetDrawingStencilForObject`, :1292–1341).
- `WallsIntersectingRegion` (Map.cpp:1238–1290) indexes walls in 640×480 groups and splits them
  into in-front and behind by `PointBehind(loc)`.

**What the engine has today** (headless probe on the demo, AR0601/AR0602):

- Per-object draw methods are ported and call `videoDriver.blitGameSprite*`. They cover
  `TileOverlay.draw`, `AreaAnimation.draw`, `ScriptedAnimation.draw`, `Particles.draw`,
  `Projectile.draw`, `Container` piles and `Actor.draw` (whose sprite part forwards to
  `services.drawActor`). But nothing hands them a Video driver.
- `Map.drawMap`, `redrawScreenStencil`, `drawStencil` and every `setDrawingStencilFor*` only
  forward to `services.*`. The host re-implements the stack in `main.js` `drawWorld`.
- Area animations load with **0 animation parts**. `map.wallGroups` is undefined. The TileMap
  has **0 overlays**: the floor is the host's `composeAreaView` bake.
- `CharAnimations.getAnimation` ports stance substitution and sequencing
  (CharAnimations.cpp:813–905) but ends in `return null` ("host raster seam"). Its
  `SetupColors`/`DropAnims` are empty, and `createCharAnimationsFactory` passes empty services.
  The ledger's "100% verified" for CharAnimations is therefore overstated: `apps/game/sprites.js`
  is the host's stand-in for the missing loading half.

**Plan (each milestone lands on its own and keeps the browser host working):**

1. Video: port `BlitGameSprite`/`BlitSpriteClipped`, buffers and stencil channels into engine
   `Video`, plus a canvas driver in `@grb/platform-web` (a Sprite2D→bitmap cache and the
   MIRROR/ALPHA_MOD/HALFTRANS/COLOR_MOD/BLENDED/ONE_MINUS_DST/GREY/SEPIA/STENCIL_* flags).
   Pin the flag semantics with a recording driver.
2. `Map::DrawMap` loop, the stencil functions and `DrawHighlightables` in the engine. Area
   animations, VVCs, projectiles, piles, sparks and fog draw through engine objects with their
   factories wired. Actors and terrain go through two named interim seams.
3. `CharAnimations::GetAnimation` loading half + `SetupColors` palettes, so actors draw through
   `Actor::Draw`; `sprites.js` resolution is deleted.
4. Terrain: WED/TIS → TileMap/TileOverlay tiles, door tiles and water. Retires the floor bake.
5. Input: `GameControl` OnMouseDown/Up/Over, target modes and cursors. Retires the interim
   attack/talk input.

**Contest to resolve:** the owner's 2026-11-18 call ("animated map parts always draw over the
static art"; WF_COVERANIMS not honoured) conflicts with faithful STENCIL_GREEN. Milestone 2 has
to either keep it as a recorded engine deviation or drop it.

## 2026-11-19 — Draw-move milestone 1: engine Video + canvas driver

First milestone of the plan above. The engine draws through its own `Video`, and the browser
host's fog of war is the first consumer.

- **Engine `Video` (core/Video/Video.js):** `VideoBuffer` (Video.h:27–47), `blitGameSprite`,
  `blitSpriteRegion` (BlitSprite(src, dst)), `blitSpriteClipped`, `blitVideoBuffer`,
  `canDrawRawGeometry`, `getScreenSize`. Upstream gets BlitGameSprite and BlitSpriteClipped
  from SDLVideoDriver (SDLVideo.cpp:368–482), but their clipping and flag bookkeeping are
  platform-free, so they live in `Video` and every JS driver shares them. Only the native copy
  (`services.blitSpriteNativeClipped`) is the driver's. `BlitSprite(p, clip)` now hands off to
  that path instead of a separate `blitSpriteImp` seam. Skipped: the RLE branch and the
  colour-key palette hack, since engine sprites are decoded RGBA.
- **BAM frames report transparency.** `boot.js` gives decoded BAM frames an RGBA
  `PixelFormat`. Upstream BAM frames are colour-keyed, so `HasTransparency` is true; with a
  null format `BlitSpriteClipped` would have dropped BLENDED from every frame.
- **Canvas driver (`@grb/platform-web/canvas-video`):** mirrors SDL20VideoDriver. Shading
  follows the GL path (`Shaders/BlitRGBA.glsl`): COLOR_MOD multiplies, GREY is the channel
  mean, SEPIA lifts red 21 and drops blue 32, and ALPHA_MOD/HALFTRANS become a global alpha.
  Stencil blits cut a scratch copy with one stencil channel, or a checkerboard under
  STENCIL_DITHER. The blend table follows `SetTextureBlendMode`: ONE_MINUS_DST is canvas
  `screen`, ADD is `lighter`, MOD/MUL are `multiply`. Primitives replace pixels unless BLENDED
  or MOD (`UpdateRenderTarget`); filled polygons draw their rasterized spans.
  Deviations (canvas limits): DST/SRC blends draw additively; a NONE sprite blit is
  source-over; brightness/contrast stay 1.0; dither parity uses top-left screen coordinates.
- **FogRenderer:** `FillFog` (DrawRect, FogRenderer.cpp:389–393) and `DrawFogCellBAM`
  (BlitGameSprite, :186–189) draw through the driver. The constructor loads the fogowar
  sprites (:43) and enables geometry only when the driver can draw it (:38–44). `apps/game`
  dropped its `FogRenderer` subclass and its own fogowar decode: the fog layer is a driver
  buffer drawn by the engine, and the host only composites it.
- **Ledger:** CharAnimations.cpp corrected from verified to partial (85%), per the audit above.

Pinned by `packages/engine/test/video-blit.test.js` (11) and
`packages/platform-web/test/canvas-video.test.js` (13).

## 2026-11-19 — Draw-move milestone 2: the engine's DrawMap draws the world

`AreaMap.drawMap` now ports `Map::DrawMap` (Map.cpp:920–1180), and `apps/game` calls it
every frame. The host's own painter sort, wall repaint, pile, projectile, area-animation and
VVC drawing, and its separate fog cache are deleted.

- **Ported in `Map.js`:** `drawMap` (layer stack, `SelectObject` merge, the actor visibility
  and hibernate rules, VVC expiry), `drawHighlightables` (:728–772, containers, doors and info
  points with the debug flags), `redrawScreenStencil`/`drawStencil` (:2336–2386), and
  `setDrawingStencilForObject/Scriptable/AreaAnimation/ScriptedAnimation/Projectile`
  (:1292–1462). `selectObject` (:86–140) is exported and tested.
- **GameControl:** `OutlineInfoPoints/Doors/Containers` (GameControl.cpp:465–553) ported. The
  host sets `gameControl.overMe` on hover, the state GemRB's mouse-over sets, until
  milestone 5. Boot now creates a real `DisplayMessage` over colors.2da (`preloadColors` was
  never called), so outline colours are the game's.
- **Engine-wide `VideoDriver`** (Video.h:206): a live ES binding plus `setVideoDriver`. The
  drawables (`SpriteSheet`, `TileOverlay`, `AreaAnimation`, `Particles`, `ScriptedAnimation`,
  `Projectile`, `Container`, `Highlightable`, `Actor`) use it, unless a test injects one.
- **Drawables now load their frames as upstream does:**
  - `Map.addAnimation` stores a copy whose constructor runs `InitAnimation`
    (AreaAnimation.cpp:33–41). Before this, area animations had 0 parts.
  - `Projectile.setup` calls its own `createAnimations` (Projectile.cpp:45–70) instead of a
    stub. `Projectile.drawView` ports `Draw(viewport, flags)`'s phase dispatch.
  - `Container.refreshGroundIcons` ports Container.cpp:115–131 over `GameData.getBAMSprite`.
- **BAM frames are paletted** like `BAMImporter::GetFrameInternal` (Paletted8Bit + colour key,
  BAMImporter.cpp:143–175); V2 frames stay RGBA. The canvas driver builds each texture from
  the current palette, cached per palette version. That makes `Container::Draw`'s
  "hide palette colour 1" outline trick work, and actor recolouring (milestone 3) will rely
  on it.
- **Bugs found and fixed:**
  - `Actor.drawingRegion` shared one name between upstream's member and its getter, so
    `Actor.draw` could never draw. It is now `_drawingRegion` plus the `drawingRegion()`
    override (Actor.h:527/900).
  - `drawActorSprite` used literal 1/2 for COLOR_MOD/ALPHA_MOD (2 is HALFTRANS), and
    `Actor.draw` used 4 for HALFTRANS.
  - `Projectile.draw` called the pixel format as a function.
  - Area containers got no outline polygon (`AREImporter` now builds one, as GetContainer
    does).
  - `Door.updateDoor` never set `outline` (Door.cpp:68).
- **Interim seams (named, to be removed):**
  - `services.drawTerrain` (the host's baked floor + door art + global-tint multiply), until
    milestone 4.
  - `services.drawActorInterim` + `actorDrawingRegion` (the host's actor frames as
    Sprite2Ds, drawn like `Actor::Draw`), until milestone 3.
- **Deviations:**
  - The owner's 2026-11-18 call is kept: area animations are not hidden by WF_COVERANIMS walls
    (`services.honourCoverAnims` switches back to GemRB).
  - The baked floor ignores GREY/SEPIA until milestone 4.
  - Zoom is done by scaling the world buffer.
  - Fog is redrawn every frame as upstream does; the host's cached fog layer is gone. 60 fps
    in AR0601/AR0602.

Verified in the browser on AR0601 and AR0602: floor, fog with BAM borders, area animations,
actors with selection circles and lighting, walls, outlines. Pinned by `map-stencil.test.js`
(stencil channels, stencil choice, per-object stencils, SelectObject, DrawMap layer order),
`map-drawables.test.js`, the updated container/actor/projectile tests, and the canvas driver's
paletted-texture test.

## 2026-11-20 — Draw-move milestone 3: actors draw through CharAnimations and Actor::Draw

The engine now loads and draws actor animations itself. The host's interim actor seam,
`apps/game/sprites.js` (its stand-in for CharAnimations: avatar rows, stance→cycle
heuristics, MPALETTE colouring and frame clocks) and that file's three test files are
deleted. `listAreaRefs` moved to `apps/game/area-list.js`.

- **`CharAnimations.getAnimation`, the loading half** (CharAnimations.cpp:900–1150):
  - per part, `GetAnimResRef` / `GetEquipmentResRef` → `GetFactoryResource` → `GetCycle`;
  - the first load of each palette type copies frame 0's palette and calls `SetupColors`;
  - Once and reversed sequencing per stance, and mirroring of orientations above 8 for the
    mirrored types;
  - the `Anims[stance][orientation]` cache, including the paired storage of
    half-resolution types.
- **`SetupColors` and `DropAnims` ported** (:496–583, :645–648). `SetupColors` covers PST
  colour slots, named palettes (`MBER_BL` etc. through `GameData.getPalette`), the paperdoll
  gradients through `GetPalette16`, and the RGB colour mods.
- **Boot wiring:**
  - CharAnimations gets services: the BAM factory, `GetPalette16` over `MPALETTE` (loaded
    once, `Interface::LoadPalette<16>`), named palettes, the clock and a log.
  - BAM animations run on the engine's injected clock (`AnimationFactory` → `Animation`), as
    upstream reads `GetMilliseconds()`, instead of `Date.now()`.
- **`Actor.draw` is a full port of `Actor::Draw`** (Actor.cpp:8670–8850):
  - under-VVCs, with upstream's dither→BLUE stencil rule for videocells;
  - circle or target reticle;
  - mirror images and blur copies, using the OrientdX/dY and MirrorImageLocation/ZOrder
    tables;
  - shadow, infravision tint, the actor, over-VVCs.

  `Selectable.drawCircle` is ported (Selectable.cpp:32–59) with the ellipse fallback. The
  ground-circle BAMs aren't loaded; the hover blend is a fixed midpoint because
  GlobalColorCycle isn't ported.

- **Bugs fixed:**
  - `Actor.updateDrawingRegion` spread a `Region` (`{...frame.Frame}`), whose x/y/w/h are
    prototype getters, so every drawing region was NaN.
  - The mirror-image passability test now uses the real PathMapFlags values.
- **Host:**
  - Hover sets the engine's `Selectable.Over`, as GemRB's mouse-over does.
  - "Highlight creatures" sets `Over` on every living creature, replacing the host's sprite
    outlines, which GemRB doesn't have.
  - Labels take their head height from `actor.drawingRegion()`.
- **Headless timing is now faithful.** The attack's swing frame and the death hand-off wait on
  the real animations, which advance in `UpdateDrawingState` (called by `DrawMap` every
  frame). The real-disc combat tests now run that per-frame pass (`drawFrame`) as the render
  loop does.

The only interim drawing seam left is terrain (`services.drawTerrain`, milestone 4).

Verified in the browser: AR0601 (party recoloured, with circles, 54 fps) and AR0606
(creatures, the fight: attacks land, HP drops, 59 fps). Pinned by
`charanimations-load.test.js` (loading, caching, Once/reverse, pair storage, missing BAM,
palette copy + paperdoll recolour, DropAnims, DrawCircle), the `boot.test.js` engine
animation check, and the real-disc combat tests.

## 2026-11-20 — Draw-move milestone 4: terrain from the WED/TIS TileMap

The engine now builds and draws the area floor. The host's `composeAreaView` floor bake,
its water-animation recompositor, its door tile-art canvases and the `drawTerrain` seam are
gone. `composeAreaView({ floor: false })` still supplies the host's hit-test records and the
searchmap (with the night lightmap).

- **TISImporter:**
  - `Tis.getTileSprite` ports `GetTile(int)` (:81–85): a 64×64 Paletted8Bit sprite over the
    tile's own palette, with HasColorKey only when the AR1700 green key is found
    (`GetTilePaletted`, :144–200), the PVRZ region on EE (`GetTilePVR`), and one shared blank
    tile past the data.
  - `Tis.getTile` ports `GetTile(indexes, secondary)` (:54–79): a `Tile` of animations that
    pause with the game.
- **WEDImporter:**
  - `getTileMap`/`addOverlay` port `GetTileMap`/`AddOverlay` (:76–190). Each cell becomes a
    Tile with its overlay mask and animation speed. Used overlays load their day and rain
    versions; unused ones stay null. Extended night prefers the `N` tileset and rain the `R`
    one.
  - Deviation: upstream passes `&secondary` (one word) as an index array. Every frame of the
    alternate animation repeats that one tile here, rather than reading past it.
- **`TileMap.drawOverlays`** ports `DrawOverlays` (:143–146), which had been an empty host seam.
- **`Door.toggleTiles`** ports `ToggleTiles` (Door.cpp:103–124): the door's overlay tiles take
  the open or closed slot (`closedIndex` from the WED door entry), the open/close sound plays
  through boot's sound path, and the open flag is stored.
- **Boot:** sync WED/TIS loaders, with PVRZ pages inflated through `compression.inflateSync`.
  `loadAreaTerrain` runs in the area load as `AREImporter::GetMap`/`ChangeMap` do: the `N`
  WED at night for extended-night areas, the TileMap, door tile indices
  (`GetDoorIndices`), `updateDoors`, and the walls. The host no longer installs walls.
- **Bug fixed:** `Video.createSprite` (Video.h:150) was missing as a method, so
  `Light::CreateLight` (VVCs with a light) would throw.
- **Host:**
  - The map size comes from the TileMap (`XCellCount × 64`).
  - "Highlight objects" now starts unticked. It is GemRB's Alt key, and the game's own
    colors.2da makes ALTDOOR magenta, so leaving it on by default filled every door with
    magenta.

Verified in the browser: AR0601 and AR0602 floors match the old bake. A door toggled in the
engine changes the rendered terrain and closing it restores the same pixels.
`drawMap` takes 0.7 ms median for a 1024×724 view on AR0602; the first frame takes 34 ms to
build the tile textures. Water is ported (`TileOverlay.drawOverlay`) but untested in the
browser: the demo areas checked have no water overlays. Pinned by `terrain-tilemap.test.js`
(TIS sprites + key, Tile alternates, GetTileMap masks/null slots/rain, missing base tileset,
night N tileset, DrawOverlays), the door ToggleTiles test and the `createSprite` test.

## 2026-11-20 — Draw-move milestone 5: input through GameControl

The last milestone of the draw-move plan (2026-11-19). The host's click, hover, box-select,
pan, zoom and arrow-key code is gone; it now turns DOM events into GemRB's
`MouseEvent`/`KeyboardEvent` in canvas pixels and calls the ported `GameControl`.

- **GameControl input ported:**
  - `OnMouseOver` (:1298–1347) and the full `UpdateCursor` (:1349–1490): doors before
    regions, containers over regions, the actor's EA picks attack/talk/normal, and the
    target-mode overrides with the GRAY bit.
  - `OnMouseDown`/`OnMouseDrag`/`OnMouseUp` (:1523–1565, 2164–2350), `OnGlobalMouseMove`
    (:1667–1714) and `OnMouseWheelScroll`/`ScaleViewport` (:2454–2489).
  - `OnKeyPress`/`OnKeyRelease` (:704–809, 1153–1189) and `DispatchEvent` (:687–701).
  - `WillDraw` (:406–463): cursor, AlwaysCenter, key/edge scrolling, the selection-rect
    highlight.
  - `ConvertPointFromScreen` (:2916–2927), `GetMainSelectedActor`, `GetTalkInitiator`, and
    `TryToCast(Actor*, const Actor*)` (:1909–1976).
  - `TileMap::GetDoor(Point)`/`GetContainer(Point, type)` (TileMap.cpp:75–81, 175–197).
- **Bugs fixed in the earlier mechanical port:**
  - `PerformSelectedAction`, `UpdateCursor` and `TooltipText` called `Map.getActor(point)`,
    which is the name/index overload; they now use `getActorAt`.
  - `GetFormationPoint` used float points, so a group move generated
    `MoveToPoint([2061.23.1655.7])`. It now uses the truncating `RotatePoint` and integer
    `*= 0.75`, as upstream.
  - `SetScalePercent` called an injected seam instead of `ScaleViewport`.
- **One GameControl in boot:**
  - The wrapper's own dialogue flags and viewport are gone. `DialogueFlags` and the viewport
    `Region` live on the ported control, and `MoveViewportTo` clamps as upstream (64 px
    sideways, 50 px plus the message window below).
  - The extra `containerControl` instance is gone.
  - Boot gains `Interface::EventFlag` and the `HandleEvents` target-mode slice
    (Interface.cpp:792–802), run at the start of the game loop. `EF_RESETTARGET` must be
    deferred: `HandleDoor` raises it before it checks the attack target mode.
- **Host seams kept:**
  - The keymap.ini GUI hotkeys open the interim DOM windows.
  - The Preact action bar's spell and item target clicks target `GetLastActor()`, because
    the GUIScript `SetupCasting` caller is not ported.
  - TAB toggles the overhead names (owner preference).
  - CSS cursors stand in for the BAM cursor sprites.
  - Edge scrolling is ported but off: a browser window edge is not a screen edge, and a
    pointer leaving over the DOM dock would scroll forever.
- **Behaviour changes for players:**
  - Middle drag now pans; right drag no longer does.
  - Right click plays the hovered actor's selection sound, cancels a target mode, or walks.
  - The wheel zooms in GemRB's 5% steps (25–160%).
  - A group walks in formation.
  - Clicking the map closes an open container (`CloseCurrentContainer`).

Verified in the browser on AR0601:

- hover cursors (walk, attack, talk, door/container);
- a click walks the party in formation;
- click-select, Shift-add and box-select;
- the arrow keys scroll and stop on release;
- the wheel zooms to 95% and middle drag pans;
- Space pauses and unpauses;
- clicking a hostile makes all three PCs attack;
- clicking a container walks the fighter there and opens it.

On AR0606, map input was correctly ignored once Kalah's scripted dialog had started.
Pinned by `gamecontrol-input.test.js` (17 tests) and the updated `batch54-gamecontrol` and
`gamecontrol-cursor` pins.
