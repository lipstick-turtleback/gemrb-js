# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) preserve the earlier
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

## 2026-11-20 — Truthfulness sweep 8: casting glows, spell hits, effect sounds

- **`fx_casting_glow` (op 0x8c)** relied on an unset `playCastingGlow` hook, and
  `gameData.castingGlows` was never filled. Every casting glow therefore did nothing, and
  the effect returned APPLIED where upstream returns NOT_APPLIED, so it lingered in the
  queue.
  - The table is now loaded from cgtable.2da on first use (`GameData.initCastingGraphics`,
    the SPLImporter Initializer, SPLImporter.cpp:16–40).
  - The handler ports FXOpcodes.cpp:4561–4605: the glow VVC (or, with Parameter4, the iwd2
    hit) on the caster, offset by `Projectile::GetStartOffset`, at the ProHeights height
    (Dragon for GA_BIGBAD), blended and static, for the effect's duration or 10000. A type
    outside the table becomes a Sparkle copy. The termination sound plays in the last tick.
- **`fx_iwd_visual_spell_hit` (op 0xe9)** ported (FXOpcodes.cpp:8289–8320). It launches
  projectile 0x1001+type at the target as a fake target, or the sheffect index (> 200, with
  Parameter4) at the point. It returned APPLIED; it now returns NOT_APPLIED.
- **`PlayRemoveEffect`** (FXOpcodes.cpp:934–939) is a handler helper. The decrementing
  protections play fx.Resource, or EFF_E02 for the spell-level ones.
- **`fx_unsummon_creature`** plays its vanish VVC at the creature (FXOpcodes.cpp:2907–2912).
- **`fx_remove_item`'s sound** follows Parameter1: DS_ITEM_GONE (default EFF_M02), AMB_D02B
  or Resource2 (FXOpcodes.cpp:3749–3756).

Left as host or feature seams: the party-wipe death window (GUIWORLD DeathWindowPlot) and
movie playback (movies are skipped). Pinned by the new CastingGlow, IWDVisualSpellHit and
PlayRemoveEffect cases in `fxopcodes.test.js`.

## 2026-11-20 — Truthfulness sweep 9: script actions, by how often BG2 scripts use them

Started on `ActionLinks.js`'s 343 "unverified" handlers, ranked by use in the EE's compiled
BCS (`scripts/review-queue.mjs`). Findings:

- **Undeclared `Point`.** `EscapeArea`, `EscapeAreaNoSee` and the like built a `Point` that
  ActionLinks never imported, so the first `EscapeArea` (520 script uses) threw a
  ReferenceError. Biome's `noUndeclaredVariables` is now an error in `biome.json`, with the
  esbuild `__GRB_DEV__` define declared; the repo is clean under it.
- **Field-name slips.** Ten reads used `action.variable0`/`variable1`, which don't exist; the
  union aliases are `variable0Parameter`/`variable1Parameter` (GameScript.h:155–163).
  Affected:
  - **SavePlace (SaveLocation):** its `LOCALSsavedlocation` default never applied, so the
    point was saved under an empty name.
  - **AmbientActivate's primary lookup** (with SetCorpseEnabled, which maps to it).
  - **TakeObjectGoldGlobal**, **ForceRandomEncounter**, **AttachTransitionToDoor** and
    **MoveContainerContents**.
    No other short field names remain.
- **CreateCreature (3285 uses):** verified against `CreateCreatureCore` (GSUtils.cpp:849–931)
  with one fix. At-feet placement used `TrapLaunch` for any sender that has one, doors
  included; upstream uses it only for proximity and trigger regions.
- **Verified with no change:** EscapeArea (with `FindEscapePosition`/`EscapeAreaCore`; the
  point is now a real `Point`, and the invalid check is the exact (-1,-1)), SpellNoDec and
  AmbientActivate's flags.

Pinned in `escape-area.test.js`: the EscapeArea handler end to end, and SavePlace's default
variable.

- **Store/RestorePartyLocation** (Actions.cpp:1525–1558) are verified; their logic already
  matched.
- **`FindOffScreenPoint`** (CreateCreatureOffScreen, 89 uses) had two small divergences:
  - it drew `rand(0, max - 1)`, but upstream's `RAND(0, maxRandExclusive)` is inclusive
    (`uniform_int_distribution`, RNG.h:56);
  - it centred the 640×480 box with `floor`, while the C++ int division truncates.
    Both now match.
- **More of the ranked actions:**
  - **AddXP2DA/AddXPVar (`AddXPCore`, GSUtils.cpp:1050–1078):** the XP-change message is now
    gated on `HasFeedback(FT_MISC)`. The forced divide (AddXPVar) uses `atoi` on the raw
    value as upstream does; the port had stripped a `P_` prefix there.
  - **SetHomeLocation:** copies the point rather than aliasing the action's parameter.
  - **Verified as already matching:** PolymorphCopy, MoveGlobal, SetName (SetApparentName),
    FindTraps, GiveItem, ApplyDamagePercent, ReputationInc and RevealAreaOnMap.

## 2026-11-20 — Truthfulness sweep 10: resrefs compare without case

GemRB's `ResRef` is a `FixedSizeString<8, strnicmp>`, so every resref equality ignores case
and looks at 8 characters. About 26 port sites compared area, spell, item and store resrefs
with `===`/`!==`, while scripts and save data spell them in any case. Among them:

- MoveGlobalsTo's source-area match;
- WorldMap's area-link search;
- an actor's dead-area check;
- GameControl's ChangeMap check;
- Spellbook's CountSpells, memorization and unlearning filters;
- the Store's item lookups;
- Inventory's item merge, find and launcher checks;
- the fist-slot check;
- three script actions (store name, item scans);
- the FXOpcodes slot match.
  These could silently miss on a case difference. A shared `resRefEquals` in `ie_types.js` now
  does the comparison, and every one of those sites uses it.

Also verified in this pass, already matching: FakeEffectExpiryCheck, FillSlot, VerbalConstant
and MoveGlobalsTo (including upstream's own `FindMap` truthiness quirk, kept).

Pinned by `truthfulness-sweep.test.js`: the helper, and CountSpells across cases.

- **Script names too.** `ieVariable` is `FixedSizeString<32, strnicmp>`. These four
  comparisons were case-sensitive:
  - Highlightable's AR1401 "muck" lava-trap hack;
  - the EE item-usability check by script name;
  - CheckOnDeath's TNO gear check;
  - GameControl's PST exit names.
    A shared `variableEquals` in `ie_types.js` now handles them. TileMap's and Map's private
    copies of the comparison reuse it; Map's copy had also ignored the 32-character limit.
- **More verified as already matching:** DestroyGroundPiles, Formation, SetAreaRestFlag, and
  JoinParty with SetBeenInPartyFlags.

## 2026-11-20 — Two bugs from the live AR0601 log

- **"Couldn't find sto 'SW1H01'" / "'FIST'".** `Inventory.countItems` (looking inside bags)
  and `depleteItem` (sparing weapons) tested `querySlotType(item.ItemType)`. That reads the
  _slot_ table at an index equal to the item's _type_. For a long sword (type 20) it returned
  a backpack slot's mask, which allows bags, so every item counted as a bag and its "store"
  was opened. Upstream uses `core->CheckItemType(item, SLOT_BAG/SLOT_WEAPON)`, the item
  type's slot mask (Inventory.cpp:286, 753). Inventory now calls a `checkItemType` service,
  which boot wires to `ItemTypeTable.checkItemType`. Pinned in `inventory.test.js`.
- **"tileset AR0601 references missing PVRZ page A06014294967295".** Page 0xFFFFFFFF marks a
  blank EE tile. Upstream formats the name and misses it through a _silent_
  GetResourceHolder (TISImporter.cpp:118–120), leaving the tile transparent. The
  milestone-4 boot loader warned on it. It now skips that page quietly, like the older
  AreaView loader. Real missing pages still warn.

The log's other lines need no change. The missing CHMB1.2da sound table is loaded non-silently
upstream too (Actor.cpp:8912). The script and "target not found" lines are the game's own
scripts running.

- **The same slot/type mix-up in the script triggers.** StatTriggerLinks' `bagChecker`, used by
  HasItem, PartyHasItem and the like through `HasItemCore`, also did
  `querySlotType(item.ItemType)`. So every script item check opened a "store" for each carried
  item; this was most of the `.sto` noise in the log. It now uses `checkItemType`. Pinned in
  `boot-items.test.js`: on the demo, HasItem finds the potion and a miss opens no STO.

## 2026-11-20 — The action-flag table, and three crashes from the live log

- **Action flags now match upstream.** A new test, `action-flags-parity.test.js`, reads
  GemRB's `GameScript/GSUtils`/`GameScript.cpp` action tables from `_blobs_` and compares
  each action's `AF_*` flags with ours, using the first link that matches. 45 actions
  disagreed. Most were missing `AF_BLOCKING`, `AF_INSTANT`, `AF_DLG_INSTANT` or `AF_SCRIPTLEVEL`;
  a few had flags upstream does not set. All 45 are fixed. Upstream spells one action
  `createvisualeffectobjectSticky` in mixed case; that is harmless, since lookup lowercases. The test is
  skipped when `_blobs_` is absent.
- **"tm.rowIndex is not a function" on a party member's death.** `Game.hasSpecialDeathReaction`
  (Game.cpp:1330–1336) called the inner 2DA API on a `Table`. It now uses
  `Table.queryField(row, column)` with the reacting and dead names; a missing row gives the
  default "0". The test now uses a real `Table` instead of a fake that had the wrong API.
- **"Invalid scripting action: 'runtopoint([0.0])'" on every click.** `CanRun` probed the action
  on every call. Upstream probes once into a function-level `static bool hasRun`
  (GameControl.cpp:290). We cache the result on the GameControl instance, and there is one per
  game. BG2 has no RunToPoint, so the probe fails once, logs once, and the party walks.
- **`IndexSizeError: Failed to construct 'ImageData'` blitting a light.** `createLight` passed
  `{ paletted: true }` as its pixel format instead of `PixelFormat::Paletted8Bit(pal, true, 0)`
  (Light.cpp:63). That stand-in had no `Bpp`, so the web driver took the 1-byte intensity buffer
  for RGBA. Its `createSprite` also fixed the pitch at `w * 4`. Light now builds the real
  PixelFormat, and the driver's pitch is `w * Bpp`: upstream's Sprite2D pitch is the frame width,
  and the surface scales it by bytes per pixel. A short RGBA buffer from any other producer now
  draws with the missing rows transparent and logs one warning, instead of throwing every frame.
  Pinned in `platform-web/test/canvas-video.test.js`, whose ImageData now checks the length the
  way the browser's does.
- **Projectile lights never existed.** `Projectile.setup` asked a boot hook, `createLight`, for its
  `PTF_LIGHT` sprite, and boot wired that hook as `() => null`. The draw side
  (`drawTravel`, `DrawingRegion`) was already ported, so every lit missile drew unlit. Projectile now
  calls `createLight(Size(LightX, LightY), LightZ)` itself (Projectile.cpp:324), and the stub is
  gone. `createLight` falls back to the engine-wide `VideoDriver` when none is injected, as
  upstream does (Light.cpp:64); before, it returned null without one.

## 2026-11-20 — Images as ImageMgr: BMPImporter, palettes, projectile colours

- **No image ever reached GameData.** `GameData.getPalette`, `getAnySprite` and
  `Map.setBackground` all ask a `getImageMgr` service, and boot never set one. Every named
  palette was therefore null. That includes the creature "special palettes" CharAnimations
  reads, such as MBER_BL for the black bear (CharAnimations.cpp, through GameData::GetPalette).
  - The fix: `BMPImporter` is now a real `ImageMgr` (BMPImporter.cpp:16–262), with Import,
    GetSprite2D and GetPalette, built over `decodeBmp`. Boot wires
    `GetResourceHolder<ImageMgr>` as `cache.peekImageMgr`: a fresh importer on each call.
  - Deviation: there is no PNG decoder yet, so only BMP resolves.
  - `GameData.getPalette` used to keep the `-1` return code of a zero-argument `getPalette()`
    as the palette. It now builds `Palette(true)` and calls `GetPalette(256, palette)`
    (GameData.cpp:145–146). Its cache key ignores case.
  - Checked live on EE data: MBER_BL, AR0602LM (8-bit) and AR0602SR (4-bit) give palettes.
    MPALETTE is true-colour, so it gives none, as upstream.
- **Projectile colours and tints did nothing.**
  - `PEF_TINT` called a `staticTint` service nothing set; upstream calls the projectile's own
    `StaticTint(pal32[PALSIZE/2])`, falling back to entry 6 when that is black
    (Projectile.cpp:278–287).
  - `PTF_COLOUR` called a `setupPalette` service nothing set, instead of the projectile's
    own `SetupPalette` (:317–318).
  - `SetupPalette` called a `setupPaperdollColours` service nothing set. It now uses
    `CharAnimations.setupPaperdollColours` over `GetPalette16`.
  - `GetPaletteCopy` returned the frame's own palette, not a copy (:169).
  - `AddTrail` indexed PAL32 with 128 and spaced the gradients 256 apart. `PALSIZE` is 32 (:29).
  - Boot's `getPalette` / `getPalette32` were null stubs. `GetPalette32` is now
    `LoadPalette<32>` over MPALETTE (Interface.cpp:538; gemrb.ini `Palette32`). It shares the
    row loader with Palette16 and is also given to CharAnimations, for PST's COLORCOUNT slots.

## 2026-11-20 — Services nothing set: VEF objects, wall polygons, avatar statics

These come from a scan of every service Projectile calls against what boot provides.

- **GetVEFObject.** It asked a `getVEFObject` service nothing set, so projectile trails
  (`AddTrail`) never spawned. It is now ported (GameData.cpp:259–280): a VEF resource, else a 2DA
  composition, else a lone VVC/BAM. Upstream's GameData _is_ a ResourceManager, so GameData gains
  `exists` and `getResourceStream`, and boot wires them over the sync scheduler. Checked live:
  `SPFIREPI` resolves to a single-object VEF.
- **VEFObject read `game.GameTime`.** Our Game's field is `gameTime`, so every schedule start
  and end was NaN, and UpdateDrawingState skipped or kept entries at random. The old tests stubbed
  the same wrong field.
- **SetupWall.** It asked a `createPolygon` service nothing set and fell back to `{ verts }`.
  That object has no `pointIn`, so a wall-shaped AoE threw on its first hit test (Projectile.cpp:990).
  It now builds `GemPolygon(verts)`, like upstream's `Gem_Polygon newWall` (:1184).
- **CharAnimations::GetAvatarsCount / GetAvatarStruct.** Upstream these are statics over
  the one avatar table (CharAnimations.cpp:219–227). Nothing provided them to the Actor,
  Projectile or Map services. That left four paths dead: CalculateSpeedFromINI, GetNextAnimation,
  Projectile::GetSmokeAnim and Map's bestiary marking. The CharAnimations factory now exposes the
  statics over its AvatarStruct table, and boot hands them to all three.
- **No change for "Couldn't find table 'CEMB1'" / 'CIMB1'.** These come from swings in AR0601.
  `GetSoundFrom2DA` loads the avatar's ResRefBase table non-silently (Actor.cpp:8912), and the BG2
  avatars.2da prefixes CEMB1/CIMB1 have no 2DA. GemRB also logs these. It caches no misses, so it
  logs on every swing; we log once per table.

## 2026-11-20 — More services nothing set: item type data, ClearActions, hiding, IDS symbols

These come from a scan of every `services.X?.()` call in the engine against what boot or a
host defines. About 100 were unset; most are deliberate host seams (audio, GUI, movies). These
were behavior:

- **Item type data** (Interface.cpp:2703–2727, 2866–2922). `ItemTypeTable` now loads
  `itemdata.2da`: armor failure, crit range, crit multiplier and skill penalty, with weapons
  defaulting to 20 / x2. It answers GetArmorFailure, GetShieldFailure, GetArmorPenalty,
  GetShieldPenalty, GetCriticalMultiplier and GetCriticalRange. Before, Inventory's
  CacheWeaponInfo and Actor's spell-failure and skill-penalty code asked unset services. BG2 has
  no itemdata.2da, so its numbers equal the old fallbacks; IWD2-style data now applies.
- **ClearActions** (Scriptable.cpp:441–486) asked unset services for two methods:
  - `ResetAttackProjectile` (Actor.h:711). A swing cut short by ClearActions kept its pending
    attack projectile, which fired on the next frame-8 launch.
  - Clearing the dialog target. It now goes through GameControl's dialog handler.
- **Modal state and anim type.** Scriptable's boredom check now reads `Modal.State` from the
  actor. Movable's ankheg emerge/hide now asks `GetAnims()->GetAnimType()`, so ankhegs emerge.
- **TryToHide** (Actor.cpp:11099–11169):
  - `HideFailed` is ported (:11036–11063). A failed hide now disables the Stealth button for a
    round, so it can no longer be retried at once. 3rd-edition games also get the roll strings.
  - `ref_lightness` is 43 (:53); the port read an unset service and used 0. The light math is
    unsigned upstream: below 43 it wraps. That is kept bit for bit.
- **IDS symbols for actors.**
  - `loadSymbol` was never given to actor services, so the racial kill counter
    `KILL_<RACE>_CNT` (Actor.cpp:5873) never counted. Boot now gives a SymbolMgr view of the IDS
    table: GetValue(int) is IDSImporter's forward scan.
  - `GetVarName` (:5510) is ported over it, for the PST faction/team death variables.

## 2026-11-20 — The Verbal table, banter, roll strings and core->Roll

- **Verbal** (Actor.h:381–438) is a fixed enum upstream. The port read it through about 30
  `services.verbalX` names plus a `services.verbal` table. Boot set only CritHit and CritMiss, so
  these never resolved:
  - death cries, damage grunts, battle cries;
  - the Attack0–4 swing slots and the selection sounds;
  - Hide, Tired, Insult, Compliment and Special.

  `Verbal` is now exported from Actor.js and used everywhere. ActionLinks also hard-coded
  InventoryFull as 110; upstream's value is 68.

- **GetPartyComment / CheckInteract** (Actor.cpp:3661–3741):
  - CheckInteract was an unset service. It is now ported over interact.2da, including PST's
    multi-slot cells.
  - The port tested I_DIALOG as `1`, which is I_INSULT. The interaction types are now the
    Actor.h:160–166 constants.
  - Note: 2DA `*` cells read as the table default (2DAImporter.cpp:110), and so does our Table.
- **Roll strings.** Six `services.displayRollStringName(services.rollN, …)` calls had no
  provider. They cover sneak attack, arterial strike, hide, stealth, the turn-undead check and
  spell disruption. They now call `displaymsg.displayRollStringName(ieStrRef.ROLLn,
LIGHTGREY, …)`, as upstream does. `ID_ClassMask` (Objects.cpp:1326) moved to StatTriggerLinks,
  so the script object filter and IWD2 spell disruption now share one implementation.
- **core->Roll.** Actor, Map and Projectile asked a `services.roll` that boot never set. Each fell
  back to a constant:
  - the dice-count AoE target count (`extensionTargetCount`) was 0, so "affects NdM creatures"
    projectiles affected none;
  - weather was a constant 50;
  - BG1-style weapon breakage never happened;
  - sound-set choices and the WM level mod always used slot 0;
  - light-armour sounds were always the same.

  Each now uses `(services.roll ?? RNG.roll)`. Tests still inject a roll for determinism. The
  service scan missed these because its regex took any `roll(` call for a definition.

## 2026-11-20 — Rest messages, the dictionary, the token map, and DisplayMessage's sink

- **The boot DisplayMessage had no sink.** It was built with only `loadTable` and `getColor`,
  so every engine-side `displaymsg` call went nowhere unless an overhead-text fallback caught
  it. That covers constant strings, roll strings and rest messages. It now has `getString`
  (TLK), `displayMessage` and `displayMarkup` (both to the host's `onDisplayString`), and
  `getPalette16` for speaker colours.
  - Gap: TLKImporter's tag resolution (`<CHARNAME>`, `<PRO_HESHE>`, `<DURATION>`, …) is not
    ported, so tokens show literally. It is the next port item.
- **RestParty's four hooks** are now upstream code (Game.cpp:1920–2010):
  - "Heal Party on Rest" from the dictionary;
  - `Exists("player1d", BCS)`, the PlayerDream test;
  - HealingRest / HealingRestFull through displaymsg;
  - the Rested message, which first sets the HOUR and DURATION tokens.
- **Game had no `getDictionary`.** "Bored Timeout", "infravision" and "PlayMode" always fell
  back to their defaults. Game now reads the same dictionary as the GUI and scripts.
- **One token dictionary.** Boot owns one `Map` (core->GetTokenDictionary) and gives it to the
  script runtime, Game and Actor. Actor's damage and concealment feedback had written TYPE,
  DAMAGER, DAMAGEE and TARGETNAME onto a throwaway `{}`.
- **Parity note:** the BG2 demo's own strings.2da has HEALING_REST at -1. Upstream's
  unhardcoded/bg2 table maps it to 54346, but game data wins in the search path, so the demo
  shows no healing-rest line, as GemRB would.

## 2026-11-20 — TLK tag resolution ported (TLKImporter)

- Until now `<CHARNAME>`, `<PRO_HESHE>`, `<DURATION>` and similar tags in dialog.tlk text
  showed literally. The parsed TLK (`Tlk`) only read raw entries.
- A `TLKImporter` class now mirrors TLKImporter.cpp:24–452:
  - the gender.2da token map;
  - GetActorFromSlot, Gabber, CharName, ClassStrRef, RaceStrRef, GenderStrRef;
  - BuiltinToken: DAYANDMONTH through the Calendar, FIGHTERTYPE, CLASS, RACE, PLAYERn,
    GABBER, CHARNAME, PRO_CLASS, PRO_RACE, MAGESCHOOL, TM;
  - ExternalToken over tokentxt.2da;
  - ResolveTags: `<TOKEN>` lookup, `%d` → `{}`, and dropped `[voice directives]`;
  - GetString(strref, flags): resolves on RESOLVE_TAGS or on entry type bit 4, plus STRREFON
    and the ending-newline trim.
- Boot's core `getString(strref, flags)` now goes through it, including DisplayMessage's.
  Early-boot reads, before the game tables exist, stay raw.
- The token dictionary compares keys without case, like upstream's `CstrHashCI`.
- Deviations: the override TLK (strrefs ≥ 450000 and the BIO strings) and string-sound
  playback are not wired.
- Checked live on BG2 EE: strref 158 reads "FIGHTER, your presence here would be
  appreciated…", and none of the first 12,000 strings keeps an unresolved tag.
- **Found on the way:** SetToken2DA and SetPCStatsTokens wrote `tokenDictionary[name] = …`
  onto the Map, so those tokens were never visible. They also looked cells up in the TLK.
  Upstream stores `StringFromTLK(cell)` / `StringFromTLK(resref)`: the text itself
  (Actions.cpp:7679, 7781).
- **EXTRACOUNT** (Actor.cpp:5725–5743): the death-time decrement of the area's EXTRACOUNT
  variables wrote `area.locals[varname] = …` onto the ieVarsMap. That made a plain property,
  so the ToB challenge scripts' counters never went down. It now uses `locals.set`.

## 2026-11-20 — GameData.getStore returns a Store (user-reported crash)

- **"store2.removeItemByName is not a function" from RemoveStoreItem.** `GameData.getStore`
  cached the raw parsed STO record. Upstream builds a `Store` through
  `sm->GetStore(new Store())` (GameData.cpp:358–376). So every script store helper crashed:
  RemoveStoreItem, AddStoreItem, StoreHasItem, StoreCountItems and StoreGetItemCore (bag
  pulls).
- Boot's `loadStore` seam (the StoreMgr role) now returns a Store built with the existing
  `storeFromRecord`, the STOImporter::GetStore mapping. getStore caches it by ResRef, ignoring
  case. The build lives in the seam, not in GameData, because Store.js → Inventory would make
  an import cycle back into GameData.
- The host's barter session now opens that same cached Store, as Interface::SetCurrentStore →
  gamedata->GetStore does. Before, it built a fresh copy, so script edits to a store never
  showed in the shop.
- Deviation, recorded in GameData.saveStore: upstream SaveStore writes the STO into the cache
  directory and evicts it. With no STO writer wired, the modified Store stays cached in memory,
  which gives the same state for the session.

## 2026-11-20 — ActionLinks sweep, batch 1; ReadItem, random treasure and SanitizeItem

- **ActionLinks verification.** 69 more handlers were checked side by side against Actions.cpp.
  They cover morale, the Global* family, area flags, attacks, gold, map notes, familiars and
  world-map flags. 249 remain. Drifts fixed:
  - GlobalShL: an `ieDword` count, so a negative count clears the variable.
  - GlobalMaxGlobal / GlobalMinGlobal: compare as `ieDword`.
  - AddMapnote: the colour is cast to `ieWord` before the 0–8 clamp, so -1 is 8.
  - SetEncounterProbability: uses `GetWorldMap(area)`, the map holding the area, not the current
    one.
  - CreateItemNumGlobal: gained its party feedback (the InventoryFull voice, InventoryFullItemDrop
    / GotItem).
  - GlobalMax / GlobalMin (Actions.cpp:3527–3541) are upstream no-ops: they re-write the CURRENT
    value only when the comparison already holds, and never clamp toward int0Parameter. The port
    mirrors that exactly; the sweep test pins the write/no-write behaviour so nobody "fixes" it.
- **Interface::ReadItem's tail was never applied** (Interface.cpp:3229–3256). The CRE and ARE
  importers and the STO build made CREItems from the raw fields and stopped there. So:
  - no loaded item was sanitized: MaxStackAmount, the item flags copied into slot flags
    (MOVABLE, CURSED…), charge fixes and auto-identify were all missing;
  - random treasure was never resolved;
  - the IWD extra-gold roll never happened.

  The tail is now `readItem` in Interface.js. `sanitizeItem` is a standalone export of
  Inventory.js (core->SanitizeItem), and the method delegates to it. The CRE and ARE importers
  use readItem and drop bad random entries, as upstream does. The STO build follows
  STOImporter::GetItem: ReadItem, IdentifyItem, RechargeItem, CopyCREItem, a 0-stock fix-up to
  1, and Weight -1.

- **ReadRandomItems never ran at boot** (Interface.cpp:611–615), so `RtRows` was empty and
  ResolveRandomItem passed every placeholder through. It now runs right after GameData exists.
  Nightmare Mode is read as 0 at that point, its default.
- **CreateItemCore's services.** None of its ActionLinks callers passed them: ResolveRandomItem,
  GetItem (for default charges with `a == -1`) and SanitizeItem. `itemCoreSvc(runtime)` now
  provides them. Inventory's own calls get `resolveRandomItem` through actor services.
- Checked live on BG2 EE: 16 random-treasure rows load, and all 158 creature items in AR0602
  carry sanitized slot flags.
- **Batch 2** (27 handlers verified). Fixes:
  - SaveLocation never applied its `LOCALSsavedlocation` default. variable0Parameter aliases
    string0Parameter in the upstream union.
  - IncrementProficiency, SetInternal and IncInternal now reject a negative index, as upstream's
    `unsigned int idx` does.
  - SetStartPos copies the point instead of aliasing it.
  - JumpToSavedLocation passes a real Point.
- **Batch 3** (14 handlers verified). Fixes:
  - SetRestEncounterChance stores `ieWord` values.
  - RemovePaladinHood and RemoveRangerHood gate their fall messages on FT_STATES feedback.
  - **ACT_STEALTH is 0** (PCStatStruct.h:29). TryToHide's disabled-button test used bit 3,
    which is QSPELL1, so a disabled Stealth button never stopped hiding. Last round's HideFailed
    port inherited the 3, so a failed hide disabled the QSPELL1 button instead of Stealth. Both
    now use 0.
- **Batch 4** (24 handlers verified). Fixes:
  - `FollowOffset` is a Point (Actor.h:502). It was never initialized. FollowCreature, RunFollow
    and ProtectObject replaced it with plain objects; they now keep the Point or invalidate it.
  - SaveObjectLocation and FaceSavedLocation apply the `LOCALSsavedlocation` default.
  - DropItem uses `Distance` (centre to point), not the personal distance.
  - GlobalShLGlobal, GlobalShR and GlobalShRGlobal use unsigned counts, and the right shifts are
    logical (`ieDword >>=`), not sign-filling.
- **Batch 5** (19 handlers verified, plus a field-name scan of every `game.X` access in the
  engine). Fixes:
  - **Banter blocking never worked.** BanterBlockFlag and BanterBlockTime wrote
    `game.BanterBlockFlag`/`BanterBlockTime`, but CheckPartyBanter and the per-tick decrement
    read `banterBlockFlag`/`banterBlockTime`. I had marked them verified in batch 1 from the
    side-by-side alone; the field check caught it.
  - `game.GameTime` was read in IniSpawn, Particles, Map.drawMap and PSTOpcodes, but Game's field
    is `gameTime`. Map.drawMap's tint timing, particle lifetimes, IniSpawn timers and the PST
    opcode timers all saw `undefined`.
  - `game.LastMasterArea` in Map and GameControl is `lastMasterArea`.
  - `game.protagonist` in Actor and the opcode handlers is `protagonistMode`. Party petrification
    saved `undefined` as the old mode and restored it, wiping the protagonist mode.
  - Game now declares `version` (GAMVersion.GemRB, Game.h:234) and `randomEncounterEntry`
    (Game.h:277).
  - SetRestEncounterProbabilityDay/Night store `ieWord`.
  - Old test stubs that used the wrong names (`GameTime`, `protagonist`, `BanterBlock*`) were
    corrected.
- **Batch 6** (24 handlers verified). Fixes:
  - TakePartyItemRange uses `Distance`, not the personal distance.
  - GivePartyGoldGlobal treats the amount as `ieDword`: a negative variable now takes all the
    actor's gold. Before, it subtracted a negative amount, which added gold.
- **Batch 7** (9 handlers verified). Fixes:
  - UseContainer refused in dialog too. Upstream only refuses in cutscenes, despite its comment.
  - **Sprite dithering scripts did nothing.** Enable/DisableSpriteDither wrote
    `runtime.ditherSprites`; the map read `services.ditherSprites`, which nothing set. Boot now
    holds one `core->DitherSprites` flag (Interface.h:696, default true). The runtime and every
    map read it through accessors.
  - AREImporter spread `mapServices` into each map, which freezes any getter. It now copies the
    property descriptors, so live accessors stay live.
- **Batch 8** (9 handlers verified). Fixes:
  - **PickLock** called `setOrientation(actor.Pos, p, false)`. That is upstream's from/to
    overload, but our `setOrientation(value, slow)` took the Point as the orientation value, so
    every lockpicker's facing became a Point. It now calls `setOrientationFromPoints`. No other
    three-argument calls exist.
  - PickLock measures containers by `Distance`, not the personal distance.
  - SetNamelessDeathParty passes its reserved int.
- **Batch 9** (9 handlers verified). Three script hooks were never set:
  - **SetWorldmap** called `runtime.updateWorldMap`. It is now Interface::UpdateWorldMap
    (Interface.cpp:2624–2650): load the new WMP, carry each known area's status into it, swap.
    This matters for ToB, which swaps world maps.
  - **FloatMessageFixed / FloatMessageFixedRnd** called `runtime.floatMessageAtPoint`. It is now
    the static FloatMessageAtPoint (Actions.cpp:1696): the area's overhead text, fixed at the
    point.
  - **FloatMessageRnd & co.** read `runtime.srcManager`. The SrcMgr port existed but was
    attached nowhere. GameData now owns `SrcManager` (GameData.h:263) over its own resource
    access.
- **Batch 10** (11 handlers verified). Fixes:
  - **DestroyAllEquipment destroyed one item.** `Inventory.destroyItem` takes an `ieDword`
    count, and callers pass `~0` for "all". In JS that is -1, so the `destructed >= count`
    break fired after the first item. The function now normalizes the count to unsigned.
    This also covers DestroyAllDestructableEquipment, ground-pile destruction and the chunking
    death in Actor. Its ResRef compare also ignores case now.
  - ReturnToSavedLocation and ReturnToSavedLocationDelete walk to a real Point.
- **Batch 11** (9 handlers verified). Fixes:
  - CopyGroundPilesTo treated (0,0) as "no point". Upstream's `Point::IsInvalid` is (-1,-1)
    (Region.h:44), so (0,0) is now a valid target.
  - `returntosavedplace` is correctly labelled as upstream's ReturnToSavedLocation synonym
    (GameScript.cpp:913).
- **Batch 12** (8 handlers verified). Fixes:
  - RemoveTraps uses `Distance` for containers and proximity traps.
  - **The CreateVisualEffectCore overloads were mixed up** (GSUtils.cpp:952–979). Upstream's
    `(Scriptable, Point, effect, iterations)` overload puts the effect **on the area**; the
    3-argument `(Actor, effect, iterations)` one sticks it to the actor. The port called an
    "actor overload" that took a position and attached the VVC to the actor. That affected
    CreateCreature's PLAY_ANIM, the polymorph-copy puff and JumpToObject. These now use the point
    overload. Its VEF branch, deferred until GetVEFObject existed, is ported. Both overloads use
    GSUtils' `getVVCEffect`; the inline sticky copy was removed.
- **Batch 13** (about 40 entries verified). Fixes:
  - ToggleDoor showed a locked door's own info text overhead. Upstream shows it in the message
    window: `displaymsg->DisplayString(strref, LIGHTGREY, SOUND|SPEECH)`. The script runtime now
    holds the engine's `displaymsg`.
  - SetupWishCore reads cells with `atoi` semantics: a non-numeric cell is 0, not NaN.
  - RunToSavedLocation walks to a real Point.
  - The 54 synonym entries (`X → Y`) were checked mechanically against upstream's actionnames
    table. Every alias maps to the same upstream function.

## 2026-11-20 — Two from the live log: container outlines and RNDMAG03

- **"Cannot read properties of undefined (reading 'r')" in Container.drawOutline.**
  Highlightable had no constructor, so none of its member defaults existed (Highlightable.h:28–40).
  `outlineColor` was undefined until a debug path or hover assigned it, and the first
  highlighted container crashed in ApplyFlagsForColor. Highlightable now initializes them all:
  `outlineColor` ColorBlack, Cursor, Highlight, TrapLaunch (-1,-1), the trap fields, KeyResRef,
  EnterWav, OriginalName.
- **"Couldn't find itm 'RNDMAG03'" then "Invalid item index (0)".** These come from the new
  random-treasure pass, and they match GemRB. BG2 EE's RNDMAGIC table has only the LOW and HIGH
  rows, so a creature's `RNDMAG03` is a dangling reference. Upstream's ResolveRandomItem then
  does a silent GetItem, logs "Nonexistent random item (bad table entry)" and drops the item;
  the CRE importer logs "Invalid item index" (CREImporter.cpp:1133). Two fixes for parity:
  - the `Couldn't find itm` warning is gone. The resource cache's `memo` reported every miss,
    ignoring GameData.getItem's `silent`; the flag now reaches it;
  - upstream's ERROR line is logged. GameData now has a `log` service, which also makes its
    SPLImporter cgtable message visible.
- **Batch 14** (17 entries verified). Fixes:
  - UseDoor calls the OpenDoor handler instead of an inline copy, so OpenDoor has one home.
  - TakeCreatureItems loops over `core->SlotTypes` (the slottype.2da row count), not the
    inventory's slot count.
- **Batch 15** (about 20 entries verified). Fixes:
  - MarkSpellAndObject measures range by `Distance` (Actions.cpp:5653). Every remaining
    personal-distance use in ActionLinks was checked against upstream and matches.
  - NIDSpecial2's "go closer" throttle used `game.gameTime`, but Map's own LastGoCloser check
    uses `game->Ticks`, as upstream does. Both now use Ticks.
  - The Click family and the NIDSpecial3–12 aliases match GameScript.cpp:571–644 and 826–836.
  - Open gap, not wired: NIDSpecial2 ends in `GUIMA.OpenTravelWindow(direction)`, a GUI-script
    call. `runtime.openTravelWindow` has no provider yet, so edge travel stops there.

## 2026-11-20 — Quick-weapon selection and ground-item targeting

- The temporary DOM action bar now uses the actor's quickslot indices. The engine
  follows the weapon-button target mode, checks the equipped weapon for curses,
  and reports equip failures through DisplayMessage (ActionsWindow.py:549–567,
  1581–1635, GUIScript.cpp:10939–10984). The temporary bar displays a single
  magic-weapon button when the magic slot overrides the quickslots.
- Actor table initialization reads numwslot.2da into the active-class slot counts.
  ReinitQuickSlots reads the count on the actor so a fighter keeps the third and
  fourth weapon mappings (Actor.h:542, Actor.cpp:2096–2110, 6083–6099, 10519–10520).
- The same bar exposes charged wands through its existing first-ability item
  buttons. Item targeting now uses the Actor.h:169–174 constants so intermediate
  targets skip charge depletion and aura checks (GameControl.cpp:1893–1905,
  1962–1975). Actor item use calls the point-to-point facing overload before
  launching (Actor.cpp:9528–9532, 9917–9919). The BG2 demo Wand of Fire test
  covers the compiled UseItemPoint action, projectile destination and charge.
- Edge travel still needs the separately scoped world-map window. GemRB's
  NIDSpecial2 hands the travel direction to GUIMA.py:176–182, which sets
  the WorldMapControl's Travel variable and disables Done during travel.

## 2026-11-20 — Class-granted innates become usable

- Spellbook construction derives the innate mask from the active book layout
  (`Spellbook.cpp:28–40`). The zero default let `LearnSpell` add a known record
  but left it without a slot to memorize. Resref removal now invalidates the
  cast list when it removes a known spell (`Spellbook.cpp:429–444`).
- CLAB prefixes compare case-insensitively, matching `ieVariable::BeginsWith`
  (`Actor.cpp:547–582`, `ie_types.h:103`, `CString.h:203–209`). The demo paladin
  test covers character creation, level-up and removal on the actual CLAB.
- GemRB's level-up screen calls SetPlayerStat and leaves class/kit abilities
  to the core (`LevelUp.py:163–172,471–478`, `Actor.cpp:949–975,1530–1534`).
  This corrects the earlier census entry that assigned all level-stat callbacks
  to IWD2. The port continues to use its explicit class CLAB call until the
  stat callbacks are wired.

## 2026-11-20 — Starting quickslots and CRE inventory diagnostics

- The action bar now skips the `0xffff` marker before querying the inventory
  (`ActionsWindow.py:1601–1607`). Creating the provisional player also allocates
  `PCStats` before adding the starting kit. GemRB's `LoadCreature` calls
  `JoinParty` first, so `EquipItem` has `PCStats` available to record the mapping
  (`GameData.cpp:100–104`, `Game.cpp:435–437`, `Inventory.cpp:995–1003`). The
  demo test enters the starting map with a mage carrying the starter sword and
  two disabled quickslots.

- AR0602's `SKELDED.CRE` has a valid item record at index 0 for `RNDMAG03`.
  The demo and BG2:EE both have two RNDMAGIC rows and no `RNDMAG03.ITM`.
  The port leaves that slot empty and retains the resolver's missing-resource
  error (`Interface.cpp:3423–3428`).
- GemRB repeats `Invalid item index` when `ReadItem` returns null, including
  for authored `no_drop` (`CREImporter.cpp:1128–1134`, `Interface.cpp:3464–3465`).
  The port now emits that message on the actual bounds check. The resolver
  reports missing resources and now logs the upstream cycle error at its
  existing ten-hop limit (`Interface.cpp:3473`).

## 2026-11-20 — Level stats drive class and kit progression

- `pcf_level` updates the class-level sum and fist, then applies the relevant
  CLAB on level changes. The callbacks use the shared BG stat IDs and guard the
  additional IWD2 stats. `pcf_class` resets multiclass state before initializing
  the action buttons and spontaneous book (`Actor.cpp:949–1092,1530–1556`).
  XP feedback remains with the unported `pcf_xp` (`Actor.cpp:1258–1274`).
- Class initialization reads `BOOKTYPE` and `SPLTYPE` from `clskills.2da` and
  the first component's `MC_WAS_ID` for dual-class order (`Actor.cpp:1736–1747,
2032–2086`). The BG class-ID table and barbarian kit value now match
  `Actor.cpp:142–145,610`. The active-class lookup uses the shared `mcwasflags`
  mapping (`Actor.cpp:127–130,11655–11681`).
- The temporary level-up UI writes the level stats and lets the engine apply
  the CLAB synchronously (`LevelUp.py:163–172,471–478`). Dual-classing removes
  the old class or kit's CLAB and stages the level layout with PCFs disabled
  before the class change (`DualClass.py:159–177,187–223`). The final level
  write handles the new class's grants in place of the GUI's separate grant.
  `ApplyKit(true)` now reaches the remove-only integer mode from `Actor.cpp:814–824`.

## 2026-11-21 — Disabled weapon slots and browser boot diagnostics

- A direct equip of a disabled quick weapon falls back to fists and clears the
  equipped header (`Actor.cpp:9390–9399`, `Inventory.cpp:1325–1349`). The demo
  test now pins that branch alongside the action bar's empty-slot check.
- Paired weapon switching checks whether the old offhand has an item before it
  calls the strict inventory accessor through `UnEquipItem`
  (`GUIScript.cpp:10966–10970`).
- The browser status still shows the startup error, and its `Boot` log event
  now includes the exception stack. Reopening a saved folder handle reports
  startup exceptions through the same path.

## 2026-11-21 — MOS bitmap decoding for original and Enhanced Edition data

- MOS V2 now opens `mos%04d.pvrz` through the resource search path when the
  first block needs it, then reuses the last page and copies each rectangle
  in block-table order (`MOSImporter.cpp:38–41,47–75,86–110`). A missing
  page or an out-of-bounds rectangle raises an import error in JavaScript.
- MOS V1 now applies GemRB's pure-green color key
  (`MOSImporter.cpp:164–171`). MOS and TIS share the PVRZ wrapper and RGBA
  conversion (`PVRZImporter.cpp:17–33,105–123`).
- The existing browser window renderer passes the game resource source and
  checks the CHU background flag (`CHUImporter.cpp:404–420`). The export
  command uses the same MOS importer. Synthetic tests pin rectangle placement,
  alpha and page reuse. The opt-in EE suite reads two real MOS V2 resources.

## 2026-11-21 — BAM sprite factories and Enhanced Edition texture pages

- The BAM importer builds its animation factory from physical sprites and
  retains the frame lookup table (`BAMImporter.cpp:250–274`).
  BG2:EE's `NBEGHG1E` stores `0xffff` in ten lookup slots. JavaScript
  preserves their timing and returns an empty sprite for each slot to avoid
  the out-of-range access in `AnimationFactory.cpp:36,54`.
- BAM V2 reads each frame's block range and shares the PVRZ block reader
  with MOS. The reader retains the last page across frames
  (`BAMImporter.cpp:59–70,87–89,177–231`). Frame origins use signed words
  for both BAM versions (`BAMImporter.cpp:78–79`, `DataStream.cpp:76–81`).
- The EE area suite permits only the exact missing `SPCONEFI` diagnostic when
  that resource is absent. The game uses the upstream default projectile
  path (`ProjectileServer.cpp:127–139`).

## 2026-11-21 — CHU backgrounds use engine sprite pixels

- Window creation attaches its flagged MOS background through the resource
  cache. The browser preview draws the window's sprite
  (`CHUImporter.cpp:412–425`, `View.cpp:224–233`). Both classic MOSCV1 and
  Enhanced Edition PVRZ backgrounds use the synchronous load path.
- `Sprite2D` uses the engine's pixel iterator for hit testing. Row pitch,
  mirror flags, unsigned packed color keys and RGBA masks are exercised with
  real byte buffers (`Sprite2D.cpp:13–37,67–88`, `Pixels.cpp:157–204`).
  RLE pixels are expanded through the clip so a start inside a transparent
  run can be sampled correctly.
- Views mark background changes dirty and let zero-alpha hits pass through
  to the next view unless the background color is opaque
  (`View.cpp:49–55,491–530`).

## 2026-11-21 — CHU buttons bind BAM sprites in the engine

- CHU resolves four button images with AnimationFactory cycle lookups. It
  applies the game flags and preserves the text-only GUICTRL placeholder
  (`CHUImporter.cpp:41–116,439–442`).
- Button image selection and transparent hit testing use the model's sprites
  (`Button.cpp:52–83,107–143,645–655`). The preview uses the shared video
  blitter so sprite origins and control clipping follow `Video.cpp:178–202`.

## 2026-11-21 — AR0703 water: checked against GemRB, not changed

- **Report:** BG2 EE's AR0703 shows whole 64×64 tiles washed blue-grey where the pool's water
  overlay (`WTPOOL`) is drawn.
- **Our draw path is GemRB's exactly**, checked line by line:
  - TileMap::DrawOverlays (TileMap.cpp:143), TileOverlay::Draw/DrawOverlay
    (TileOverlay.cpp:21–95), WEDImporter::AddOverlay/GetTileMap (:80–190), TISImporter::GetTile
    and GetTilePaletted (:54–205), DXT1 decoding (PVRZImporter.cpp:216–285), and the DrawMap
    flags (Map.cpp:961–977);
  - the draw: base tile with no blend flag, then each overlay's water half-transparent over the
    whole tile, then the tile's secondary frame blended on top. BG2/BG2EE set
    `LayeredWaterTiles = 1`;
  - the blend modes follow SDL20Video SetTextureBlendMode (:589–611). It is not a z-order
    problem: the overlays draw before reticles and actors, as upstream does.
- **What differs is the data layout.** In classic BG2 (the demo's AR0603, `WTSEW`) the primary
  tile of a water cell is fully opaque, and the secondary tile is the terrain with the water area
  colour-keyed out (314 and 2080 key pixels). GemRB's order then gives terrain, translucent
  water, and the terrain restored around the hole. In BG2 EE's AR0703 the PVRZ tiles are the
  other way round: the primary has the transparent hole, and the secondary is opaque only inside
  the hole. The two are exact complements on every water cell checked (546/3550,
  279/3817, …). The same GemRB order then leaves the half-transparent water over the terrain
  outside the hole.
- **Not changed:** upstream has no EE-specific path, so a faithful port reproduces this. Fixing
  it means either confirming GemRB's own output on this data (it may look the same) or choosing a
  deliberate EE deviation. That is an owner decision under rule 11.

## 2026-11-21 — ActionLinks sweep finished; stores, CanMoveItem, effect names

- **Every ActionLinks handler is now checked against Actions.cpp / GSUtils.cpp.** None is still
  marked "unverified". Last fixes:
  - **The current store was a stand-in.** `runtime.setCurrentStore` returned
    `{ Name, owner }`, so ChangeStoreMarkup wrote its new sell/buy/depreciation onto a throwaway
    object. It is now Interface::SetCurrentStore/CloseCurrentStore (Interface.cpp:3510–3539)
    over `gamedata->GetStore`: the real cached Store, owner set, saved when closed. The barter
    steal-failed path reads `getOwnerID()`.
  - **PickUpItem never picked anything up.** It called an unset `runtime.canMoveItem`, read the
    result as 0 ("can't move") and returned. `canMoveItem` is now ported in Interface.js
    (Interface.cpp:3632–3645) and wired.
  - **SpellCastEffect's glow never resolved.** It asked for "IWDCastingGlow"; upstream's
    EffectRef is "CastingGlow2" (Actions.cpp:7417).
  - PickPockets: the 3E roll line goes through `displaymsg->DisplayRollStringName(ROLL12)`, and
    gold uses `core->GoldResRef` from GameData instead of an unset runtime field.
  - PermanentStatChange: ported PST's PermanentStatChangeFeedback (Actions.cpp:296–335) for
    DM_RAISE.
  - SetFavouritesTokens: BESTKILL was another property written onto the token Map.
- **Effect-name audit.** Every name passed to `resolveEffect` was checked against the
  registered descriptors, and the registered names against upstream's `EffectDesc` tables.
  Fixes:
  - petrification removed "EyeOfTheStone", which is not a registered name; upstream's is
    "EyeOfStone" (FXOpcodes.cpp:839);
  - IWDOpcodes registered "FadeRGB" and "ACvsDamageType", where upstream has "Color:FadeRGB"
    and "ACVsDamageTypeModifierIWD2" (IWDOpcodes.cpp:163, 166).
  - Known unported (IWD/IWD2/PST only): AreaEffect, ProjectileUseEffectList, TurnUndead2,
    TurnUndead3, Overlay, TintScreen.

## 2026-11-21 — Actor overlays (sanctuary, globes, entangle, web, grease, bounce)

- Before this change no overlay VVC was ever drawn or removed. `findOverlay`, `RemoveVVCells` and the
  `IE_DISABLEOVERLAY` skip all got the resref from an unset `services.overrideVVC` hook, so they
  looked up "". `pcf_sanctuary` only raised an `onOverlayChange` host event that nothing listened to.
- The fix ports upstream's mechanism:
  - `OverrideVVC` (Actor.cpp:1289–1322), including the EE `Overlay:*` resource overrides and the
    large resilient sphere `ORSPHEB`.
  - `handle_overlay` (:1324–1350): creates the VVC, applies `SetBlend`, skips invisible actors outside
    the party unless the overlay has HC_INVISIBLE, and sets ZOffset -1 for UNDER overlays.
  - `pcf_entangle`, `pcf_sanctuary`, `pcf_shieldglobe`, `pcf_minorglobe`, `pcf_grease`, `pcf_web` and
    `pcf_bounce` (:1352–1443), registered on their stats as in `post_change_functions`
    (:1533–1534, 1557).
  - The overlay.2da `hcOverlays`/`hcLocations` load from InitActorTables (:1805–1814), as
    `loadOverlayTables`. Boot merges it into the actor services. The bg2 and bg2ee overlay.2da files
    are identical, and the bg2ee file is already mounted.
- Also fixed: the `IE_DISABLEOVERLAY` skip compared against overlays 1/2. Upstream uses OV_BOUNCE (24)
  and OV_SPELLTRAP (2).
- Also fixed: `cureSanctuary` used `OV.SANCTUARY`, which does not exist. It now uses `OV_SANCTUARY`.

## 2026-11-21 — The rest of post_change_functions

- `registerDefaultPCFs` now registers every slot of upstream's table (Actor.cpp:1525–1558) through
  `PCF_NAMES`. The ports added in this change:
  - pcf_state, which locks stone/ice palettes and otherwise re-runs Infravision and unlocks;
  - pcf_extstate, which faces the seven-eyes overlays;
  - pcf_animid, pcf_berserk, and pcf_ea, which deselects actors turning hostile;
  - pcf_avatarremoval, which clears or blocks the search map;
  - pcf_dbutton;
  - pcf_intoxication, which applies intoxcon.2da caps and makes the change permanent;
  - pcf_gold, GemRB's party gold pool, skipped with useAsLibrary;
  - pcf_color and pcf_armorlevel;
  - pcf_reputation and pcf_alignment, with UpdateHappiness (:870–931).
- RefreshEffects step 2 used an unset `setLockedPalette` service. It now calls
  `this.setLockedPalette(fullstone|fullwhite)` (STONE_GRADIENT 93, ICE_GRADIENT 71, :198–199,
  2747–2752).
- Boot now gives actors `setEventFlag`. Before this change, every actor `EF_PORTRAIT`/`EF_ACTION` raise
  was a no-op.
- Boot also adds `removeRangerHood`/`removePaladinHood`, which call the GameScript action handlers
  directly with a null action, as upstream does (:924–928).
- Not ported: pcf_xp. It needs the GUIScript `LUCommon.CanLevelUp`.
- Test pins corrected to upstream:
  - IntoxicationModifier STAT_MOD now changes the base stat, because pcf_intoxication makes it
    permanent.
  - The Cure:Intoxication fixture now keeps Modified in step with Base.
- Live AR0703 (BG2 EE) results:
  - SANCTRY attaches and is released.
  - GREASED draws under the actor (ZOffset -1).
  - SetOverlay passes pcf 0, as upstream does. The VVC appears on the next RefreshEffects
    re-assert.

## 2026-11-21 — Party join/leave, SetPersistent, CreateStats

- `Game.joinParty` is now the full JoinParty (Game.cpp:433–508). The previous version left out:
  - EF_PORTRAIT;
  - the default `JP_JOIN`;
  - protagonist-portrait replacement via portrait.2da;
  - setting party reputation from the first joiner;
  - the `trigger_joins` trigger;
  - JP_OVERRIDE, which drops a stored NPC copy with the same script name;
  - `SELECT_NORMAL|SELECT_QUIET`.
- `Game.leaveParty` is now the full LeaveParty (Game.cpp:335–388). The previous version left out:
  - EF_PORTRAIT;
  - the HAS_DPLAYER script reset and MULTIJ dialog;
  - EA_NEUTRAL;
  - returning critical items through MoveItemCore under SELLABLE_CRITS_NO_CONV;
  - `trigger_leaves`;
  - the `NPCs.size() - 1` return value.
- Join, leave, AddNPC and DelPC all selected through `services.selectActor`. That reached
  `GameControl.selectActor(whom, type)` with an actor object where a PC index belongs, so nothing
  was ever selected or deselected. They now call `Game.selectActor(actor, select, flags)`, as
  upstream does.
- `Actor.setPersistent` is now ported (Actor.cpp:5755–5776): CreateStats, InitButtons, and
  weapon quick slots via the static `Inventory::GetWeaponSlot(i)`. It replaces the unset
  `initPersistentStats` hook.
- `Actor.createStats` now builds `new PCStatsStruct()` (Actor.cpp:6522–6527). It replaces the
  `createPCStats` service, which fell back to `{}`.
- Attempted and reverted: making the inventory a member created in the Actor constructor
  (Actor.h:478, Actor.cpp:267–270). About 12 tests build actors that rely on having no inventory or
  an injected one. Still CREImporter-created, recorded as follow-up.

## 2026-11-21 — Ability bonuses reach actors; SetSpeed is CalculateSpeed

- Boot gave actors only `getConstitutionBonus`, and that came from a CharGen duplicate. It read
  hpconbon by row name, outside the ability tables. As a result every actor's strength to-hit,
  strength damage, carry limit (`GetMaxEncumbrance`), dexterity AC/missile bonus, lore, wisdom XP,
  weapon-style AC and monk bonuses were 0 in boot.
- Boot now wires them to the faithful `GameData` ports of `core->Get*Bonus`: the ability tables
  (Interface.cpp:75–138, 3955–4041) plus GetWeaponStyleBonus and GetMonkBonus. The CharGen
  duplicate is deleted.
- Demo check on AR0703: STR 18/50 gives to-hit +1, damage +3 and carry 220; STR 16 carries 150;
  STR 14 carries 120.
- `Actor.setSpeed` is now upstream's `walkScale = CalculateSpeed(feedback)` (Actor.h:719). Before,
  it reimplemented the same logic through three unset hooks (`calculateSpeed`, `getMaxEncumbrance`,
  `getMovementScales`/`encumbranceFeedback`). The faithful CalculateSpeed*/GetEncumbranceFactor
  methods already existed.
- Tests now drive that path through `getStrengthBonus`/`getAvatarStruct`.

## 2026-11-21 — pcf_xp; stale Sprite2D tests; gold pool check

- `pcf_xp` is ported (Actor.cpp:1258–1275), with the `GotLUFeedback` latch (Actor.h:499) and its
  reset in pcf_level (:969). Every post_change_functions slot is now registered.
- The GUIScript call `LUCommon.CanLevelUp` is the injected `canLevelUp`, backed by the existing
  core/LevelUp.js port (LUCommon.py:80–145).
- Demo check on AR0703: a level-7 fighter at 94,010 XP is not announced. At 130,000 XP it shows
  HCStrings.LevelUp once, and further XP stays silent.
- batch43-sprite2d tests: the uncommitted `Sprite2D.getIterator` builds the real
  `PixelFormatIterator` over the sprite's pixels (Sprite2D.cpp:13–37), replacing the old
  `format.makeIterator` stub hook. Three tests still fed a stub format with no pixels. They are
  rewritten over a real paletted 2×2 buffer, and the suites are at 0 failures.
- Gold pool, checked live: changing a party member's IE_GOLD moves it into the party pool
  (pcf_gold). The debug party keeps per-member gold only because the gold is set before joining,
  and the PCF runs on change, as upstream does.

## 2026-11-21 — Actor owns its inventory (Actor.h:478)

- Every Actor now creates its creature Inventory in the constructor (Actor.cpp:267–270: CREATURE
  type, owner = this). ReadInventory still sizes it, and the CRE importer still installs its own
  instance with the import services.
- Thin deviation: an injected `services.inventory` stands in, for headless tests.
- Removed SetMap's port concession `effinit && this.inventory`.
  - That guard skipped the whole first-area block for actors without an inventory, including
    upstream's early `IF_GOTAREA` return (Actor.cpp:5102).
  - So an area transfer wrongly stamped the destination search map a second time.
  - The area-transfer pin is corrected to upstream's order: source clear ×2, dest clear ×2, dest
    block.
- Tests now build realistic actors:
  - a sized 39-slot inventory, matching CREImporter.cpp:898;
  - an `a.inventory` fake instead of a `services.inventory` swapped in after construction.
