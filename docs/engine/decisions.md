# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) preserve the earlier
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

## 2026-11-20 — Action-bar targeting through GemRB.SpellCast / GemRB.UseItem

The last host-side input seam is gone. The Preact action bar used to arm its own
"pending spell/item" state and build `Spell(...)`/`UseItem(...)` actions itself. It now
calls ports of the Python module entry points, in `plugins/GUIScript/GUIScript.js`, which
had been an empty stub:

- `spellCast` ports `GemRB_SpellCast` (GUIScript.cpp:11194–11290).
- `useItem` ports `GemRB_UseItem` (GUIScript.cpp:11347–11427).

How each target type is handled:

- **Self** (Shield, potions): `SetupCasting`/`SetupItemUse` and then `TryToCast(actor, actor)`,
  so it casts at once.
- **None:** `ResetTargetMode` and `ApplySpell`, or `Actor::UseItem`.
- **Creature, dead or area:** arms GameControl's cast target mode with
  `GA_NO_DEAD`, `0` or `GA_POINT | GA_NO_DEAD`.

The next map click resolves the armed mode through the milestone-5 path, `PerformActionOn`
or `PerformSelectedAction` and then `TryToCast`. The bar's armed highlight and Cancel read
and reset that target mode.

Host side (the ActionsWindow.py part):

- A spell button finds its index in the spell info list for its book type after
  reinitialising it, as `SpellCast(pc, -1, 0)` does.
- An item button passes its first quick or backpack slot holding the item, with header 0.

Deviations: the -2 quick-spell slots and the UAW_ALLMAGE `ActionLevel` are not wired, since
the interim bar has neither. A normal `UseItem` slot is the engine's inventory index; the
GUI's `QuerySlot` mapping belongs to the host. The old boot helpers `castSpellCommand` and
`useItemCommand` remain for the Lab panel.

**Bug fixed:** `Core.js` called the PascalCase `GetVisualRange`, `CircleSize2Radius` and
`GetStat` that existed only on test fakes. `WithinAudibleRange` therefore crashed the first
time a hostile's AI ran `Shout`, which happened when a PC cast at it. The helpers now call
the Actor's camelCase methods. A new `core.test.js` check asserts that the real Actor has
them.

Verified in the browser on AR0601:

- Magic Missile: the button shows as armed, the cast cursor (20) appears, and clicking the
  Air Mephit queues `NIDSpecial6` with SPWI112. The spell is spent, and the log shows the
  cast and two hits of 2 damage.
- Shield casts at once on the mage.
- The potion is drunk at once.
- The Protection From Acid scroll arms an item target (slot 19).

Pinned by `guiscript-spellcast.test.js` (7 tests).

## 2026-11-20 — Truthfulness sweep 1: calls to methods nothing defines

A scan compared every method name the engine calls against every method it defines. Calls
to an undefined method either crash, or with `?.()` silently do nothing. Fixed:

- **Opcode context, 62 of 78 hooks unset.** `buildFxOpcodes(fxctx)` in boot supplied 9
  members, while the handlers call 78 through `ctx.x?.()`. Every summon, cast-spell-on-target,
  apply-EFF, sound, display-string, screen-shake, sparkle and panic-flight effect was a
  silent no-op in the real game. Now wired:
  - `summonCreature`: a new port of `Interface::SummonCreature` (Interface.cpp:1691–1828) in
    `core/Interface.js`. It handles the EAM allegiance rules, the SEX_SUMMON mark, the
    party's summoning limit, the XP-budget loop, the AvatarRemovalModifier while the VVC
    plays, and copies the unsummon effect. Ops 67, 127, 151 and 331 use it.
  - `applySpell`/`applySpellPoint`/`applyEffect` (Interface.cpp:3648–3689); the script runtime
    now shares the one `applySpellPoint`.
  - `playSound`, `getString` and `personalDistance`.
  - `displayStringCore` (DS_HEAD), `displayStringName` and `displayConstantStringName`.
  - `setScreenShake` (GlobalTimer) and `sparkle` (Map::Sparkle).
  - `setEventFlag`/`setDictionary` (the Interface event flag and dictionary).
  - `querySlot`/`querySlotEffects`.
  - `panicFlee`: fx_set_panic_state's flight (FXOpcodes.cpp:1891–1911). It deselects the
    target, plays the panic verbal constant, and puts RunAwayFromNoInterrupt (or RunAwayFrom
    on IWD maps, or RandomWalk without a caster) in front of the queue.
- **Still unset, each still a silent no-op:**
  - polymorph stats, find traps (`detectDoors/Containers/TrapRegions`, `resolveStatBonus`),
    set trap (`placeTrap`, `getTrapCount`), project image (`copySelf`) and familiars;
  - wish, `checkCastCondition`, `getNearestOf`/`getNearestEnemyOf`/`getEnemies`/
    `getRandomEnemySeen`, `staticChargeStrike`, `buffetImmune` and `alterAreaAnimations`;
  - the projectile list and cleanup, `runCutScene2`, `setDeathVars` and `playMovie`;
  - the random-string lookups and about a dozen feedback-only `display*` and `play*` hooks.
    These are the next sweep.
- **`OverHeadText` was a PascalCase island:** `SetText`, `GetText`, `Empty`, `IsDisplaying`,
  `Display` and `GetHeightOffset`. Callers that used camelCase either crashed, as
  `Actor.js`'s `overHead.setText` in four places and `GameControl.getOverheadOffset` did, or
  silently skipped, as `GameControl.displayString` and `Inventory`'s depletion text did. The
  class is now camelCase like the rest of the engine. Its `isDisplaying` field is renamed
  `displaying`, so it no longer shadows the method.
- **`Inventory.addSlotItem`'s autoequip** tested `Owner.GetQuickSlot`, which never exists, so
  a disabled weapon quick slot (0xffff) was still autoequipped (Inventory.cpp:643–646). It now
  calls `getQuickSlot`.
- **`Map` never built its `TraversabilityCache`** (Map.cpp:195): `MarkNewFrame` was called on
  an unset service and `getTraversabilityCacheData` returned null. Immediate pathing rebuilt a
  fresh actor snapshot on every request; GemRB keeps one per tick
  (PathFinderScheduler.cpp:93, `Update` only after `MarkNewFrame`). The Map now owns the cache
  and marks a new frame in `UpdateScripts`. The pathing pin now steps a tick before an NPC's
  new stance counts.
- **Wrong event-flag values from milestone 5:** `EF_ACTION` is 8, not 32 (32 is
  EF_SEQUENCER), and `EF_TARGETMODE` is 4096, not 1024 (Interface.h:154–167).
- `CREImporter`'s assignment-in-expression lint error is fixed.

Pinned by `summon-creature.test.js` (allegiance, sex mark, limit, XP budget),
`boot-summon.test.js` (on the demo, op 0x43 on a PC puts a controlled creature on AR0601),
`inventory.test.js` (disabled quick slot), `find-path.test.js` (per-tick snapshot), and the
renamed `overhead-text` pins.

## 2026-11-20 — Truthfulness sweep 2: contingencies, snares, class levels

- **`fx_cast_spell_on_condition` (op 0xe8)** handed its whole condition check to an unset
  `checkCastCondition` hook, so Fire Shield, contingencies, spell triggers and item "cast
  on condition" effects never fired. The handler now ports FXOpcodes.cpp:6513–6704 itself:
  - the 22 `COND_*` cases, over `GetMatchingTrigger(..., TEF_PROCESSED_EFFECTS)`,
    `GetNearestEnemyOf`/`GetNearestOf` and `WithinPersonalRange`;
  - the per-round gate on (Adjusted)Ticks;
  - the half-second same-target marker in Parameter4/5;
  - the fire-shield range check (`GetSpellDistance`), with ContingencyFail feedback;
  - `DirectlyCastSpell(…, no deplete, keep stance)`, with the SpellResRef saved and
    restored;
  - a contingency (Parameter3) returns NOT_APPLIED after it fires.
    A hook could not do this, because the condition decides the effect's return value.
- **`fx_set_area_effect` (op 0xfc, Set Snare)** ported in full (FXOpcodes.cpp:7061–7114):
  - the saved-trap limit (`Map::GetTrapCount`) and the under-attack guard;
  - the IE_SETTRAPS roll, which the bg2 HLA `SPCL9*` traps never fail;
  - a 25% chance that a failure springs the `<res>F` spell on the setter;
  - the trap is cast at the point at the thief's level.
- **Class-level accessors.** `Actor` had only `getMageLevel`, through an injected service.
  `EffectQueue`'s evasion check calls `target.getThiefLevel?.()`, so it always read 0 and
  evasion never applied. The twelve accessors now exist on Actor as
  `GetClassLevel(ISCLASS)` (Actor.h:1010–1021), and boot no longer injects
  `getXLevel` services. A service with that name is still honoured, as a test-injection
  point only. Callers in `Actor.js`, `GSUtils`, `StatTriggerLinks` and `IWDOpcodes` now call
  the actor.
- **`Rest.estimateHealing`** read `caster.services.getAnyActiveCasterLevel`, which no service
  provides, so the healing-on-rest caster-level bonus was always 0. It now calls the actor
  (Game.cpp:2019).
- **`summonCreature`** read `game.GameTime`; the port's field is `gameTime`.

Pinned by the rewritten CastSpellOnCondition and SetTrap cases in `fxopcodes.test.js`
(every-round cast, the contingency removing itself, HP-half holding back, the snare
success path) and the class-level index test in `core.test.js`.

## 2026-11-20 — Truthfulness sweep 3: polymorph, copies, PCStats, the core dictionary

- **`fx_polymorph` (op 0x87)** waited on unset `getPolymorphStats`/`applyPolymorphStats`
  hooks, so druid shapeshifts and Polymorph Other did nothing. It is now ported in full
  (FXOpcodes.cpp:4356–4459):
  - `GameData.getPolymorphStats` reads the polystat.2da stat list once (`PolymorphStats::Get`);
  - the `Actor.polymorphCache` (Actor.h:523) keeps the last form's resref and stats, so a
    repeat form isn't reloaded;
  - `CopyPolymorphStats` resets the stance;
  - Parameter2 copies only the animation ID; 0 copies every stat.
- **`Actor::CopySelf`** (Project Image, Mislead, Simulacrum; op 0xec) was unreachable, since
  the `copySelf` hook was unset. It was also broken:
  - it built the copy with `Object.create(prototype)`, which has no constructor state;
  - it added the copy through `this.area`;
  - it defaulted `effects` to false, where upstream's default is true;
  - it shallow-copied `PCStats`, losing the struct's class.
    It now constructs a real Actor with its own inventory, adds it through `getCurrentArea()`,
    copies the effects, and copies `PCStats` with its class. `Inventory.copyFrom` now takes the
    source actor, as `CopyFrom(const Actor*)` does (Inventory.cpp:99–128); it used to take an
    inventory, so the call from `CopySelf` threw.
- **`PCStatsStruct` was a PascalCase island.** Its callers used camelCase, and
  `GetSlotAndIndex` returns `{slot, headerindex}` while callers read `{idx, headerIndex}`. As a
  result these never ran:
  - quick-item lookups (`GetItemSlotInfo` for header < 0);
  - quick-slot refresh;
  - favourite weapons and spells;
  - kill records (`NotifyKill`).
    Its methods are now camelCase and the callers read the right fields.
- **`Actor.modifyDamage`** set its attacker with `hitter?.isActor?.()`, and nothing defines
  `isActor`. The attacker was therefore always null, and weapon enchantment never reached
  `HandleDamageTypeMods`. It now uses the Type check (`Scriptable::As<Actor>`), as does
  the damage opcode's FistOnly source. That opcode also called a non-existent
  `inventory.fistSlot()`; it now uses `Inventory.getFistSlot()`.
- **One core dictionary.** Boot had a GameControl dictionary and a separate dialog one, and
  the script runtime had none, so ZoomLock, QuitGame and the StoryMode/Nightmare reads were
  no-ops. All three now share the one Map that `core->GetDictionary()` stands for. The
  runtime calls use the Map's `get`/`set`.
- **Added `Movable.getRandomWalkCounter`** (Movable.h:178). Without it, Map's
  return-home pass skipped everyone.
- **Ported `Game.hasSpecialDeathReaction`** (death.2da, Game.cpp:1330–1336). Without it,
  party members never gave a named reaction to a death.

Pinned by the rewritten Polymorph case in `fxopcodes.test.js`, the Project Image case in
`boot-summon.test.js` (on the demo: an illusion with its own inventory), the quick-item
and kill-record tests in `pc-stat-struct.test.js`, and `truthfulness-sweep.test.js`.

## 2026-11-20 — Truthfulness sweep 4: find traps, feedback strings, wish, familiars

More opcode-context hooks that were never set, now ported into the handlers themselves:

- **`fx_find_traps` (op 0x96)** sent its door, container and trap-region scans to unset
  hooks, so Find Traps and Detect Secret Doors only ever dispelled illusions. The scans now
  run in the handler (FXOpcodes.cpp:4878–4931): `TryDetectSecret`, then `DetectTrap` on
  visible doors, containers and info points within half the visual range. The detect-secret
  roll's `dstable` bonus reads `GameData.resolveStatBonus`.
- **Feedback strings.** Eight `display…` hooks are now the upstream HCStrings messages:
  - SequencerDupe, ResResisted, DisabledMageSpells and ContingencyDupe;
  - FamiliarBlock and FamiliarProtagonistOnly;
  - StaticDissipate;
  - SpellFailed + OffhandUsed.
- **`fx_detect_alignment`** now shows the alignment message and the 30-tick colour glow
  (FXOpcodes.cpp:3789–3845). It returns NOT_APPLIED, as upstream; the port returned
  APPLIED.
- **`fx_floattext`:**
  - mode 1 now falls through to mode 2, a random CYNICISM line;
  - modes 3 and default return NOT_APPLIED (FXOpcodes.cpp:8390–8427);
  - mode 3 shows the verbal constant (`DisplayStringCoreVC`).
- **`fx_display_string`'s random lists** read `GetListFrom2DA`. SRC lists are PST-only and no
  SrcMgr is loaded; that is recorded in the handler.
- **`fx_generate_wish` (op 0x137, Wish)** ported (FXOpcodes.cpp:7966–7998): the wishcode.2da
  range scan from a random row, with its unsigned index wrap, then ApplySpell.
- **`GetFamiliar` (FXOpcodes.cpp:5603–5659)** ported for Find Familiar and the ToB upgrade:
  - the familiar is created as EA_FAMILIAR with LastSummoner, placed at the effect point
    and made an NPC;
  - it gets FamiliarBond (half its HP) and the FamiliarMarker (2 on ToB);
  - the summoner gets +half-HP max HP;
  - Resource2 plays once.
- New `fxctx` members: `displayStringCoreVC`, `displayConstantStringNameString`, and
  `evaluateString` (needed by `fx_cast_spell_on_condition`'s TimeOfDay and Died([ANYONE])).

Still unset: projectile list/cleanup, static-charge strike, wing buffet, teleport-to-target
enemies, petrify game-over, the replace-creature death vars, cutscene 2, area-animation
alteration, and the cosmetic sound/VVC hooks.

Pinned in `fxopcodes.test.js`: the FindTraps door/container/region scan, the DetectAlignment
glow and return, FloatText's return and CYNICISM fall-through, the Wish row pick for every
start row, and the GetFamiliar placement and effects.

## 2026-11-20 — Truthfulness sweep 5: teleport to target, static charge, wing buffet

- **`fx_teleport_to_target` (op 0x10e)** read an unset `getEnemies` hook, so it never moved
  anyone. Boot now resolves `GetAllObjects(map, target, [ENEMY], GA_NO_DEAD)` through the
  engine's own matcher, with the `[ENEMY]` object compiled by the script compiler. The
  handler now matches upstream (FXOpcodes.cpp:7519–7543): it picks `RAND(1, count) - 1`
  (it used `Roll`), measures `PersonalDistance` (it used an unset hook) and adds a real
  `SetColorMod(ADD)` (it passed strings).
- **`fx_static_charge`** left the strike to an unset hook. It now ports FXOpcodes.cpp:8458–8512:
  - `Map::GetRandomEnemySeen` picks the target;
  - the EE (0x14d) `<source>B` spell at the EE level;
  - the IWD2 spell at the effect power;
  - otherwise the HoW `DICE_ROLL(0)` electricity damage.
- **`fx_wing_buffet`'s immunity** asked `target.getCircleSize?.()`, which actors don't have, so
  nothing was ever immune. It now asks the animation, by circle size > 5 or the
  `AV_BUFFET_IMMUNITY` flag (FXOpcodes.cpp:6772).

Pinned by `fxopcodes.test.js` (the HoW static-charge strike and re-arm, both buffet
immunities) and `boot-summon.test.js` (on the demo, a PC teleports onto one of AR0601's
hostile mephits).

## 2026-11-20 — Truthfulness sweep 6: death variables, cutscene 2, area animations, projectiles

- **No death variable was ever set.** `Actor.checkOnDeath` and `incrementDeathVariable`
  wrote through `services.updateOrCreateVariable`/`incrementOrCreateVariable`, which no
  service provides. So `SPRITE_IS_DEAD<name>`, the KillVar, the IncKillVar,
  `<name>_KILL_CNT`, `PM_KILLED` and the PST death counters stayed empty, and authored
  `Dead("name")` checks never turned true after a kill.
  - The actor now writes the game's `ieVarsMap` itself, honouring NO_NEW_VARIABLES
    (Actor.cpp:5563–5571).
  - The non-KAPUTZ format fell back to `{}_DEAD`. It is now `Interface::GetDeathVarFormat`:
    `SPRITE_IS_DEAD{}`, or iwd2's `_DEAD{}` (Interface.cpp:168–169,584–586). That is the
    name the `Dead()` trigger reads.
  - The `PM_KILLED` write went through a non-existent `set?.()` and now uses
    UpdateOrCreate.
- **`fx_replace_creature`'s half-dead path** now sets those death variables itself,
  mimicking CheckOnDeath (FXOpcodes.cpp:4948–4956). It used an unset hook.
- **`fx_cutscene2` (op 0x152)** ported (FXOpcodes.cpp:7767–7815): it stores the party's saved
  or plane locations, enters cutscene mode and runs the cut250a (or Resource) script's blocks.
- **`fx_alter_animation` (op 0x153)** ported (FXOpcodes.cpp:8568–8600):
  - matches area animations by the Resource name prefix, within IsVariable of the point on
    the EE opcode;
  - sends a spell-hit projectile;
  - applies the Parameter1 BitOp to the sequence and restarts the animation.
- **`fx_remove_projectile`'s `HandleProjectile`** ported (FXOpcodes.cpp:7472–7485): flying
  projectiles of the type whose radius holds the point are cleaned up, and the list comes
  from `GetListFrom2DA` (clearair).

Pinned by `boot-summon.test.js` (on the demo, a creature dies, the game loop and the
animation step finish the dying, and `SPRITE_IS_DEAD<name>` is 1 with `Dead("name")` true)
and new `fxopcodes.test.js` cases for CutScene2, AlterAnimation and RemoveProjectile.

## 2026-11-20 — Truthfulness sweep 7: entering an area and the day/night tileset

- **`Game.getMap(name, change)`** handed its upstream tail to an unset `enterArea` hook, so
  none of this ran on entering an area. It now calls (Game.cpp:700–704):
  - `area->ChangeMap(IsDay())`;
  - `SetupAmbients`;
  - `ChangeSong(false, true)`;
  - `Infravision`.
- **`Map.changeMap`'s tileset swap** went to an unset `changeMapTileset` service, so
  extended-night areas never changed tiles at dusk or dawn, nor when entered at night by
  travel. Boot's terrain loader is now `changeMapTerrain(map, wed, day, keepDoorState)`, the
  WED/TIS half of AREImporter::ChangeMap (AREImporter.cpp:370–431). It:
  - reads the day or `N` WED;
  - rebuilds the TileMap's overlays;
  - re-reads each door's tile indices and keeps its open state (`SetDoorOpen(oldOpen)`);
  - sets `DayNight`.
    The area load and `changeMapTileset` share it. The night TileProps (searchmap and night
    lightmap) remain the host's composeAreaView.
- **Checked and left as is (inert on BG2 by upstream's own rules):**
  - the critical range and multiplier, and the armor and shield skill penalties: upstream
    reads them from `itemdata.2da`, "needed only for iwd2" (Interface.cpp:2707–2721), and
    falls back to 20/×2 and 0, the port's defaults;
  - "Heal Party on Rest": a config option, off by default.

The demo has no extended-night area, so the tileset swap isn't checked on data. The GetMap
calls are pinned by the rewritten `Game` map test (ChangeMap(IsDay()) on entry).
