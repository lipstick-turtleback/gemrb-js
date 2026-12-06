# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) and
[2026-11-20 action and level parity](archive/decisions-2026-11-20-action-and-level-parity.md) and
[2026-11-21 early parity](archive/decisions-2026-11-21-early-parity.md) and
[2026-11-21 party, actors and GUI](archive/decisions-2026-11-21-party-and-gui.md) and
[2026-11-21 inventory and actor rules](archive/decisions-2026-11-21-inventory-and-actor-rules.md) and
[2026-11-21 action and effect rules](archive/decisions-2026-11-21-action-and-effect-rules.md) and
[2026-11-21 save, GUI and boot](archive/decisions-2026-11-21-save-gui-and-boot.md) and
[rounds 1101–1124 (export window, dialogue law, hotkeys, spellbook, options)](archive/decisions-rounds-1101-1124.md) and
[2026-11-22 authored GUIW panel, options windows and proficiency flow](archive/decisions-2026-11-22-authored-guiw-and-windows.md) and
[2026-11-25 to 2026-11-27](archive/decisions-2026-11-25-to-27.md) and
[2026-11-28 to 2026-11-29](archive/decisions-2026-11-28-to-29.md) and
[2026-11-30 to 2026-12-03](archive/decisions-2026-11-30-to-12-03.md) preserve the earlier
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

## 2026-12-03 · Quality/sanity/compatibility sweep — findings first, fixes next

A six-slice, read-only sweep re-read the engine against the oracle (2 P0 · 26 P1 · 46 P2;
report [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md), rows in
[`found-issues.md`](found-issues.md)). It made no code change; it settles two documentation
questions and lays out the fix order.

`getPC(onlyAlive)` is **disproven as a bug** (the 2026-12-02 P0#2): `Game.cpp:229–236` runs
`--slot;` for every element, so a dead PC consumes its slot and the call answers `nullptr`
rather than shifting to the next living PC. `Game.js:298–302` is faithful and its comment now
records the contest. The `fx strPre` STREXTRA tail, BMP `normShift` and TIS `pvrzName` items
are likewise disproven by tracing the oracle's own data flow, not by reading the port more
carefully.

Two structural gaps outrank their severity labels. The `damageInfoMap` seam is injected as a
plain object and consumed as a `Map` (`boot.js:3302` vs `Item.js:483`), which throws for any
weapon with an `fx_damage` feature — the two ends of one seam must share one shape and one
test. And the purity gate cannot see `globalThis.process` (substring match defeated by `?.`)
nor any `node:` import, so three sweeps have reported "0 violations" about a check that does
not cover the rules it names; the gate is fixed before its verdict is quoted again.

Fix order chosen: the `damageInfoMap` seam, the PST overlay `*Global` refs, the host's
`GameControl::DrawSelf` stand-in (port the mechanism, make it the visible path, delete the
host copy), then the purity gate, the duplicate TIS/PVRZ decoder, and the backfilled
unported branches (PST `ITM V1.1`/`SPL V2.0`, `AREImporter` corpse rule, `GUISTORE` PC change,
`GUIOPTExtra` Cancel). A mechanical `File.cpp:NNNN` cite check is proposed so the stale-cite
class stops recurring in every sweep.

## 2026-12-03 · r1702 — the sweep's fixes land (2 P0, 26 P1 closed)

Every P0/P1 row of [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md)
is fixed except row 16 (a mechanical stale-cite pass) and row 17 (a documented deviation);
each fixed row names its pinning test in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--full-engine-quality--sanity--compatibility-sweep-6-slices).
New pins live in `packages/engine/test/r1702-audit-fixes.test.js` (16 tests) plus additions to
`gui-options.test.js`, `spl-decode.test.js`, `pro-decode.test.js`, `item.test.js` and
`platform-web/test/time-input.test.js`. Suite: 5 762 passed / 0 failed / 212 skipped (was
5 745/0/212).

Three of the fixes are structural rather than local, and set the pattern for later rounds:

- **One seam, one shape.** `damageInfo()` was injected as a plain object and consumed as a
  `Map` (`boot.js` vs `Item.js`), so any weapon carrying `fx_damage` threw on the record-sheet
  path. The seam now hands out the `Map` the consumer reads (`Interface.cpp:937–955`) and one
  test walks both ends.
- **Port the mechanism, then delete the stand-in.** `apps/game` re-implemented
  `GameControl::DrawSelf` and never called the ported one, so `drawTrackingArrows`, the
  `lastActor` arrow and the `ONSCREEN_TEXT` print were absent from the product. The host now
  calls `GameControl.drawSelf(gameVideo, worldScreen, worldScreen)` and its own outline,
  draw-map and selection-rect copies are deleted (rule 13's order, completed in one round).
  The `?nofog` debug switch rides `gc.mapDebugFlags` instead of a host branch.
- **A gate that cannot see is worse than no gate.** `scripts/engine-purity.mjs` matched raw
  substrings, so `globalThis?.process` and every `node:` import slipped past it while three
  sweeps quoted "0 violations". The gate now normalizes `?.`, checks `node:` imports and host
  timers, and has its own pin.

Two fixes were reverted on evidence, and the docs say so instead of the code pretending:

- **`GUIJRNL` section order is a deviation, not a bug (row 17).** Upstream writes `Section = 1`
  before the radio binds, so the journal always reopens on Quests; writing that order here
  regresses the chapter breadcrumb that `apps/game/hud-entergame.test.js` pins (CHAPTER 0 vs 2
  on the enter-game path). The port keeps restoring the remembered section and the comment's
  false parity claim is deleted — a documented deviation beats a comment that lies (rule 1).
- **`Tileset` dedup had to keep raw bytes at the seam.** Delegating `boot.js` to the engine's
  single `decodeTileset`/`resolveTilesetPages` broke ZLib inflate until the shared `getPage`
  was made raw-byte and decoded once into a `decodedPages` cache; passing pre-decoded pages
  through the seam is what failed. Both caches now share one decoder.

Also this round: PST gained its real header tails (`ITM V1.1` with `pstDialogName`/`pstWieldColor`,
`SPL V2.0` with the V2 flags move, PST corpse banishment on area load), the PST opcode handlers
stopped substituting slot-local colour refs for the `*Global` ones, `PROImporter` parses ABGR
(low byte = red) instead of ARGB, `Button::OnMouseEnter` takes upstream's `(event, drag)`, the
invented `Slider.onKeyPress` is gone (upstream scrolls via `ScrollView`), `GUISTORE`'s PC-change
law (`GetPC` resets index/righthand/marks) is on the focus handlers, `showOptionsDialog` gives
Done and Cancel distinct actions, and the web input queue is capped at 512 with a logged drop
(rule 12/21).

**Open after r1702:** row 16's mechanical cite check — the `EffectQueue.js` bodies are verified
correct, only their `File.cpp:NNNN` references are stale. A script that re-resolves every cite
against the oracle is the proposed fix so the class stops recurring in each sweep.

## 2026-12-03 · r1703 — the sweep's bug-shaped P2s, and a gate for the stale-cite class

Continuation of r1702 (the same sweep's P0/P1 rows). Five findings landed and two were
disproven on evidence; the ledger rows are archive rows 29–34.

- **`bonusAgainstCreature` was stricter than the oracle.** A bonus aimed at an ids table
  outside the nine `ids_stats` entries hit a `continue` in the port; upstream's `default:
break;` (`EffectQueue.cpp:1913–1927`) falls out of the switch and still adds the bonus. The
  port now falls through, so an unsupported ids table counts as an unconditional bonus.
- **`Item.buildGlowEffect` resolved its opcode by value.** `Item.cpp:230–241` declares
  `static EffectRef glowRef = { "Color:PulseRGB", -1 }` and lets `CreateEffect` resolve it;
  the port inlined `9`. Identical in every shipped `effects.ids`, but a rule-15 shape break, so
  it now asks the same `resolveEffect` seam its sibling reads use. Without a resolver the
  shipped value is the fallback (named in one table, warned once); a resolver that answers -1
  is a reported refusal, not a silent 9.
- **DelMap now releases the map's terrain.** `MAX_MAPS_LOADED 1` and `delete map`
  (`Game.cpp:67`, `:817`) mean upstream holds one Map and its TileMap at a time, but the port's
  resource cache lives for the whole boot, so every visited area's WED and decoded TIS stayed
  resident — growth with the number of areas travelled. `Game.delMap` calls a new
  `forgetMapResources` seam after `swapOutArea`, and the cache's `forgetMapTerrain` drops that
  map's WED (day and `{wed:.7}N`) plus every TIS its overlays name; the item/spell/BAM memos
  stay, because upstream's GameData caches persist too.
- **PathFinder's bail-out was ported for shape, and the hang claim disproven.** The sweep
  called `PathFinder.js` a latent unbounded loop because it dropped `PathFinder.cpp:145`'s
  `|dx|<=0.333 && |dy|<=0.333` guard. Tracing the port's own `normalizeDeltas` (:632–637) shows
  the deltas are whole numbers after rounding away from zero, so a non-zero delta is ≥ 1 and
  every probe moves ≥ 3 px — the loop already terminated; `!dx && !dy` was equivalent to
  upstream's test. The guard is ported anyway (rule 11: upstream's own progress argument, not
  an accident of rounding) and termination is now pinned on fully blocked terrain.
- **`MapControl`'s per-repaint buffer is faithful, not a leak.** Upstream's `DrawFog`
  allocates `std::vector<BasePoint> points; points.reserve(rgn.w * rgn.h)` on every call
  (`MapControl.cpp:51–52`); the port's `Int32Array` holds the same 2-int entries and nothing
  survives the frame, so rule 21 has nothing to bound. Left alone deliberately.

**The stale-cite class gets a gate.** Seven sweeps in a row found `File.cpp:NNNN` citations
that no longer point at the code they name, and each was fixed by reading the oracle again.
[`scripts/check-oracle-cites.mjs`](../scripts/check-oracle-cites.mjs) (`npm run check:cites`,
now part of `npm run check`) checks the machine-decidable half for every cite in
`packages/engine/src`, `packages/engine/test` and `apps`: the named file must exist in the
pinned checkout and the cited range must fit inside it. It cannot say the lines _mean_ what the
comment claims — that still needs a reader — but it catches drift, and it caught 30 out-of-range
cites plus one wrong-file cite (`Highlightable.cpp:638`, a call that lives at `Map.cpp:638`).
`docs/` is excluded on purpose: audit reports and dated entries quote ranges as they stood, and
rewriting history is worse than a stale quote in a log. A checkout without the local oracle
prints SKIPPED and exits 0 (the GemRB sources are never shipped, rule 2).

Correction recorded rather than deleted: the test comment claiming a `Door.cpp:2634` door
feedback call cited a line that does not exist (the file is 389 lines); the owner/trigger split
it describes is `DisplayMessage.cpp:379–388`, and `Spell.clone` is a port addition (upstream
uses the compiler-generated `Spell` copy ctor, `Spell.h:89`), now said so in both places.

## 2026-12-03 · r1705 — the defensive P2 batch: bounds, boolean contracts, one stray update

Same sweep, the rows the report grouped as "bounds/typing" and "wrong-branch drillings". Two
of them were behaviour the port had _pinned wrong_, so their tests were rewritten to the
oracle's contract and the ledger records that.

- **`CTlkOverride::Init` is a boolean.** A malformed `default.toh`/`.tot` logs and leaves the
  save without an override table; `TLKImporter::OpenAux` (`TLKImporter.cpp:62–70`) closes the
  override and carries on. The port threw `BinaryFormatError` out of the constructor, which
  aborted the whole `LoadSavedGame` — three throws became logged `false` answers, `initialized`
  reports the outcome, and boot keeps loading. The four old pins that asserted the throw (and
  one real-data test that expected the load to reject) were rewritten to the faithful contract,
  with a throwaway boot for the broken-TOH case so the fresh-game rule stays intact.
- **`Game`'s two fixed arrays.** `getXPFromCR` indexed `crtable[level - 1][c - 1]` raw (UB
  upstream) and threw on a party level past the table; it now clamps into the table
  `MatchCRTable` built and logs the clamp. `getFamiliar`/`setFamiliar` now refuse slots outside
  `ResRef Familiars[9]` instead of letting a JS array grow.
- **`PersonalLineDistance` is float math.** `t` is `float_t` and only the (int) numerator and
  the division narrow; the port computed in double. Both `t` and the projected point now round
  to float32 at each C++ step, like `feet2Pixels` already did.
- **A lost pointer is not a click.** `Window.cancelPointerTracking` dispatched `onMouseUp(point)`
  with no event, which still toggles a Button and can run a `DragDropDest` action. It now
  unwinds via `onMouseCancel` only, and `ScrollBar` gained the twin of Button/Slider's
  `onMouseCancel` so a tracked scroll thumb still releases.
- **`OrderFront`/`OrderBack` assert a non-empty list.** The port passed `undefined` to
  `orderRelativeTo` and reported "not an open window"; it now names the real cause and returns
  false.
- **`parseChitinKey` keeps the first duplicate.** Upstream's `resources.emplace` is first-wins,
  the port's `set` was last-wins, and `open()` on the same cache already kept the first — one
  cache disagreed with itself.
- **`updateTextFrame` updates the scrollview once, after `setFrame`** (`TextArea.cpp:288–305`).
  The extra pre-update re-derived the scroll deltas from the old container height.
- **A mislabeled TIS is refused.** A stream starting `TIS` whose 8-byte signature is not
  `TIS V1  ` now logs "Not a Valid TIS file!" and refuses, instead of being decoded as a
  headerless tile slice; only a stream with no TIS marker takes the BIF slice path.

Two findings end as **documented deviations rather than code changes**, because the fix
belongs at the platform seam:

- A TIS tile section length other than `0x1400`/`0xc` throws. Upstream uses whatever the header
  says as the per-tile stride and silently reads garbage; refusing is the rule-12 behaviour.
- `PLTImporter` forces pure-green pixels transparent. Upstream writes the palette RGB and marks
  the surface `HasColorKey` (green mask), leaving keying to the SDL blit; the video seam only
  keys paletted sprites (`paletteToRGBA`), so the import-time skip yields exactly the pixels
  that blit would. Porting SDL's RGB `SetColorKey` for `rgba32` surfaces is the real fix.

## Round 1707 — behavioural-gap sweep: Inventory, GameData/Game, Map/Scriptable/Movable

`npm run port:methods` settles the framing first: **1073/1073** upstream method names in the 22
class-based "partial" files already exist in the port (`core/Inventory.cpp` 87/87, `Game.cpp`
97/97, `Map.cpp` 139/139, `GameData.cpp` 49/49), and per-file body line counts are comparable.
The manifest's `portPercent` values and the report's "42.8% partial" line are therefore **stale**;
what remains is behavioural depth. Three read-only slices therefore re-read the oracle
function-by-function for the three largest subsystems, tracing every `svc()`/`this.services` seam
into `boot.js` — a stub nothing overrides is a silently skipped law. Report:
[`audit-gaps-2026-12-03.md`](audit-gaps-2026-12-03.md) (18 findings: 0 P0, 8 P1, 10 P2); ledger
rows 52–69; pins: `packages/engine/test/r1707-gap-audit-pins.test.js` (20 tests).

What the sweep found, by class:

- **Unwired seams that answered nothing** (the dominant class, 6 of 18): `storeCountItems`
  (`Inventory.cpp:286`) defaulted to `() => 0`, so `CountItems(…, true)` counted zero inside bags
  and `PartyHasItem` was false for bagged loot; `displayMsg` (Inventory.cpp:523) defaulted to a
  no-op, so "Item Lost" and the Container/Door bash messages never appeared; `overrideTarget`
  (`Item.cpp:76`, `Spell.cpp:269`) defaulted to `() => false`, so `EFFECT_PRESET_TARGET` opcodes
  kept their file target. Each is now wired to the real implementation at boot, and each default
  names itself once (rule 12) instead of answering quietly. `opcodeFlags` is now part of both
  `actorServices` and `fxctx` so every `getEffectBlock` caller can reach the opcode table.
- **Host stand-ins with no provider, deleted** (rule 13's order: port the mechanism, make it
  visible, delete the stand-in): `Map.clearSearchMapFor`/`blockSearchMapFor` forwarded to
  `services.*` keys that no host defines, making both total silent no-ops whenever an area's
  `tileProps` were not decoded — `Map.cpp:701–709` has one unconditional limb each. The limbs are
  gone and the tolerance logs once per map. `Map.updateFog` likewise returned early into
  `services.updateFog`, which also skipped the actor/exploration/`TriggerSpawn` half (spawns never
  fired); now only the `VisibleBitmap.fill(0)` is guarded.
- **Constants and branch shapes**: `FX_DURATION.INSTANT_LIMITED_TICKS` (10) instead of
  `INSTANT_LIMITED` (0) in the cutscene NPCBump fallback (`Map.cpp:554`) made a 90-tick nudge last
  6; `weaponInfo[usedLeftHand]` indexed a 2-element array with a boolean (`Inventory.cpp:1716`),
  so thrown weapons resurrected their `ReplacementItem`; `ResolveRandomItem` compared `ResRef`s
  case-sensitively (`Interface.cpp:3437,3464`), so a lowercase `up` cell spawned a literal item.
- **Missing limbs**: `Game::SetExpansion`'s `case 0` (`PlayMode = 2` + `InitActorPos` per PC,
  `Game.cpp:2372–2382`), `GetMap`'s `AREA_OVERRIDE` `Maze.CustomizeArea` (`Game.cpp:706–714`),
  and the constructor's `restmovies` fill from `restmov.2da` (`Game.cpp:87–97`) — the last made
  `GetDream`'s area-type fallback dead.
- **Retention the oracle does not have** (rule 21): `ItemCache`/`SpellCache` were plain `Map`s
  keyed exactly where upstream's are `ResRefRCCache` (`CstrHashCI`), so the same resource under a
  second spelling made a second entry whose refCount no `DecRef` could ever release — `RCCache` now
  takes the template's HASH parameter and GameData builds both caches with the ResRef fold.
  `consolidateParty` also fetched a bardsong `Spell` with no paired `FreeSpell` (`Game.cpp:328`).

Two deliberate decisions:

- **A dead script's slot is still released — deviation kept, now documented.** `executeScript`
  copies the `Holder` upstream, so `script.reset()` on a dead script drops only the local
  reference and the slot keeps it; `GameScript::Update` has no `dead` test
  (`GameScript.cpp:1859–1875`), so a script that cleared itself keeps re-evaluating its response
  blocks for the rest of the area. `GameScript.h:361` says the opposite ("should be deleted when
  done running"), the port has done the header's intent since r926, and the behaviour is pinned
  (`script-tick.test.js`). Rather than trade a fixed behaviour for a literal reading of the code,
  the port keeps disposing and releasing the slot, and the branch now carries the deviation and
  its cites in the source (rule 1/13).
- **`Map.addActor`'s `setSpeed(false)` (W-4) becomes unconditional.** The recorded headless
  deviation stays — headless actors have no animation to derive `walkScale` from and `walkTo`
  early-returns without it — but it no longer depends on `this.tileProps`, so the same `AddActor`
  cannot behave differently on a decoded area and a synthetic one.

Verification: `npm test` **5798 passed / 0 failed / 212 skipped** (peak tree RSS 2.24 GiB under
the 4 GiB guard), `npm run check` exit 0 (purity 0/0 in 438 engine files, 16 212 cites, 0 stale —
the two `Spell.cpp:396` cites became `Spell.cpp:269`, the oracle's real OverrideTarget line), and
`npm run build:web` exit 0.

## 2026-12-04 · Records resolves old kit values and refreshes the race label

Kit Info uses the shared `GetKitIndex` lookup to resolve older usability
flags and indexed kit values (`GUIScripts/GUIREC.py:792–811`,
`GUIScripts/GUICommon.py:304–323`). The stock button test checks the
Fighter and Berserker descriptions from the local game tables and TLK.
The Records page also uses the shared base-race lookup on selection
changes. When a race row is unavailable, the port clears the label
(`GUIScripts/GUIREC.py:191–195`, `GUIScripts/GUICommon.py:249–261`).

## 2026-12-04 · Level Up opens during the Records press

The Records button now completes Level Up preparation and opens the
modal in the same input dispatch. The engine preparation already runs
synchronously, so deferring display left an interval for another
Records input after gains were prepared (`LevelUp.py:52–90,148–182,269–277`).
The header uses GetPlayerName's default short display name
(`LevelUp.py:80–84`, `GUIScript.cpp:5452–5467`). The stock CHU test
clicks through Records, verifies the name, toggles the forecast, and
exercises Escape before and after the proficiency pick.

## 2026-12-04 · Party Reform uses the live roster and party-slot IDs

The Records path now supplies the roster count, and the automatic
overflow path supplies the configured cap
(`GUIScripts/PartyReform.py:17–29`, `GUIScripts/GameCheck.py:13`).
LeaveParty resolves the party-slot argument through the same ID split
as the upstream binding (`GUIScript.cpp:123–132,10417–10455`).
The port clears the Remove action on a protected selection, hides every
empty portrait, and rejects a stale confirmation if its slot now holds a
different actor (`GUIScripts/PartyReform.py:31–58,78–87`). Real-data
HUD input covers Records, overflow, the portrait, cancellation, and
removal with the companion's post-dismissal dialogue.

## 2026-12-04 · Dual Class preserves the new wizard book

The browser forwards the new-mage flag to the class switch, preserving
wizard slots assigned by the authored picker
(`GUIScripts/DualClass.py:158–172,515–519`). When Back discards the
pending picks, the port disables Done until the player completes them
again (`GUIScripts/DualClass.py:274–287,537–538`). The header uses the
short name and requests the authored portrait fallback when needed
(`GUIScripts/DualClass.py:97–109`, `GUIScript.cpp:3385–3397`).
The stock test enters through Records on the live HUD and verifies
wizard spells and slots after confirmation and the thief Back gate.

## 2026-12-04 · PNG portraits reach CHU controls

The shared ImageMgr lookup tries PNG after BMP, using the existing
registered PNG format and decoder
(`ResourceManager.cpp:185–226`, `PNGImporter.cpp:198–202`).
The PNG importer now produces the same Sprite2D contract as other
decoded game art and fills a supplied palette for indexed images
(`PNGImporter.cpp:125–196`). With the video driver active, the stock
Records window resolves its original fallback. Selecting another
character through the HUD replaces the fallback with the PNG and
preserves its alpha (`Actor.cpp:6478–6485`).

## 2026-12-04 · Action-bar weapon and quiver picks follow the selected slot

The ability picker receives a native quick-slot ID from the character,
so SetupQuickItemSlot uses it without translation. The quiver picker
retains the slot-table row for DragItem and DropDraggedItem
(`ActionsWindow.py:130–204`, `GUIScript.cpp:8993–9050,9220–9615`).
The stock action-bar tests use the returning dagger and two real
ammunition stacks with remapped rows. They check the saved header, the
equipped stack, and the unchanged counts.

## 2026-12-04 · Quick-spell buttons cast the stored spell

The SpellCast binding handles mode -2 using the resource and book mask
saved in the quick slot. It finds the matching ready memorization and
routes it through the same targeting code as an ordinary cast
(`GUIScript.cpp:11217–11228,11252–11271`,
`Spellbook.cpp:1006–1023,1109–1124`). The stock bar test assigns
Magic Missile with Armor ahead of it, confirms the resulting cast
action, and confirms that a depleted assignment cannot cast.

## 2026-12-04 · Equipment paging uses equipment entries

The stock action bar pages through the actor's equipment headers.
The port uses GetEquipmentInfo to validate Next on this row because
the upstream shared right-arrow handler clamps using a spell count
(`ActionsWindow.py:696–724`, `GUIScript.cpp:10646–10723`).
The regression uses a noncaster and confirms the last page dispatches
the equipment index shown. The same test checks that a real quick-slot
potion shows the stack count, queues use from its native slot, and
refuses use at zero charges (`GUIScript.cpp:11369–11375`).

## 2026-12-04 · Rest runs companion pre-rest scripts

The browser's Rest control now calls the RunRestScripts binding before
arming the ordinary timer (`MenuWindow.py:307–319`). The binding uses
the original `PDIALOG` column for the campaign expansion and releases
each temporary GameScript after evaluating it
(`GUIScript.cpp:11536–11574`, `GameScript.cpp:1804–1814`).
The port visits all roster positions and skips dead actors so a dead
slot cannot hide a later living companion (`Game.cpp:222–239`).
The stock HUD test covers a companion response and an ordinary,
delayed refusal shown in the message pane.

## 2026-12-04 · Quick Loot window load recovery

The scripted container window verifies the current container and loads the CHU
before hiding the action and message panes. If the window load fails, the port
logs the pack and window id and releases the current container through the same
binding as Done, so the GUI loop can exit container mode
(`Container.py:112–143,244–247`, `Interface.cpp:1959–1967,3482–3492`).
The BG2:EE HUD integration test clicks Quick Loot, draws the original arrow
icon and count, transfers the stack between the pile and backpack, and closes
the window with both Done and Escape.

## 2026-12-04 · Sequencer choices retain their spell resource references

The spell-choice helper restores the dictionary's `SpellResRef` field
when gathering memorized spells (`Spellbook.py:127–148`,
`GUIScript.cpp:8365–8382`). The port normalizes each choice for the
exclusions table and skips unreadable entries before adding them to the
list of aggregated spells. Stock BG2:EE casts now exercise the original
Minor Sequencer and Contingency editors, including icons, descriptions,
selection, cancellation, confirmation, the stored effects list and
dispelling a contingency from that list.

## 2026-12-04 · Records export preserves the provisional character's display name

Set both display names when creating the named provisional party member,
as `SetPlayerName` does (`GUIScript.cpp:5497–5509`). The CHR header takes
the short name (`CREImporter.cpp:545–547`), so leaving it on the creature
template wrote a placeholder even when the Records page showed the
character's name. The stock BG2:EE Records test uses screen input to name,
cancel and save an export, re-imports the character, verifies the edited
BIO, and checks that reopening the window lists the new CHR.

## 2026-12-04 · Records lists and previews localized BG2:EE voices

The Records voice picker includes the localized directory already mounted for
audio lookup (`Interface.cpp:265–272`). The port folds duplicate voice names
and connects the Play control to the existing speech binding
(`GUIScript.cpp:3738–3751`). It advances the selection after identifying a
playable sample because the advance-before-play order in
`GUIRECCommon.py:194–201` can produce a missing WAV. The stock BG2:EE HUD
test uses the installed list and verifies Play, Done, Cancel and Escape.

## 2026-12-04 · Records custom PNG picker and portrait refresh

Profile portraits now have the resource mount that corresponds to their
directory listing (`Interface.cpp:262–263,352–354`). PNG availability
uses the plugin registry (`Interface.cpp:1287–1290,2276–2281`). The frame
loop resolves `PORTWIN` through the scripting alias table
(`GUIScriptInterface.cpp:39–43`, `Interface.cpp:728–735`).
The stock BG2:EE test checks built-in browsing and confirmation, custom
preview and cancellation, and the sidebar pixel after applying separate
medium and small profile PNGs through the original controls.

## 2026-12-04 · r1708 — whole-engine validation pass (wave 12), report first

Owner goal: validate the whole ported engine, report, fix, and polish 1:1 parity. Report
first (rule 20): [audit-engine-validation-2026-12-04.md](audit-engine-validation-2026-12-04.md).

- **Method.** Every engine file was cross-referenced against every prior audit and ledger. The
  ones no audit named (Targets, DialogLinks, BucketPriorityQueue, opcode_params, ScriptEngine,
  GUICG2/4/22, SDLAudio) were read function by function against the oracle, plus a re-read of
  Matching. Whole-engine censuses cover what file reading cannot: stub seams vs `boot.js` (the
  INV-1 class), silent `catch`, `while (true)`/`for (;;)` progress, RNG/clock bypass, plus the
  existing purity / stale-cite / method-name gates.
- **The baseline was red on a stale pin**, not on the engine: the AI-script picker test built
  its expected description with the `<script>` token unset. `GUIRECCommon.py:241` sets the
  token to the matched row before `GetString`, so "(aGen)" is the faithful text. The test now
  sets the token the way the loop does.
- **Rule-12 additions (marked in code).** `ov_open` logs a decoder throw and the stb_vorbis
  error code behind a null open. `ScriptEngine`'s host seams log once per missing seam (a
  four-entry set). `Matching.getAllActors` logs a map-less sender once (a `WeakSet`, so no
  retention); upstream null-derefs there (`Matching.cpp:261–278`).
- **GUILOAD BG1 slot date** (`GUILOAD.py:75–78`): `bindLoadWindow` takes a `formatDate`
  seam and `loadSlotDate` prefixes the chapter title on BG1 only. BG2:EE output is unchanged.
- **Ledger hygiene.** Open rows 7 (accepted, recorded kerning deviation), 8 (disproven:
  upstream's own walk), 12 (fixed) and 13 (already fixed in r1702) moved to the archive. Row
  11 stays open pending a classic-demo probe.
- **Rule 7 debt.** This log had grown to 14 291 lines. Entries from round 1125 through the
  2026-12-02 CHU follow-up moved verbatim into three dated archives. Their relative links were
  re-pointed with `../`, and the five `decisions.md#…` anchors elsewhere in the repo now point
  at the archive file that holds the heading.
- **Generated headers vs the ledger (V12-6).** `port:report` rewrote six hand-corrected
  port headers because the ledger lagged behind them. The manifest now carries the
  corrected DataFileMgr/ResourceMgr purposes (no more `@grb/core`). The generated
  CharAnimations / PNGImporter / WAVReader readiness lines are accepted as the ledger truth.
  DialogFlags stays open (row 96): the ledger has no truthful home for the
  `GameControlDefs.h:9–17` block, so its committed header is kept.
- **Open for the owner (D-1).** The 2026-12-02 StringSize kerning deviation contradicts strict
  rule 13 but fixes a measured EE tooltip mis-wrap. It is kept until the owner decides.

Pins: `packages/engine/test/r1708-validation-pins.test.js` (V12-2…V12-5) and
`apps/game/hud-entergame.test.js` (V12-1).

## 2026-12-04 · r1708 (second pass) — dead seams, one home for GameControlDefs.h, D-1 back to 1:1

Same round, after the first outcome. Report section: "Second pass" in
[audit-engine-validation-2026-12-04.md](audit-engine-validation-2026-12-04.md); ledger rows
96–106 in the archive.

- **Two new whole-engine checks.** (1) Every numeric `#define` in the oracle against the
  same name in the port: 1 104 definitions compared, 0 real mismatches. (2) Every optional
  call whose method name is defined nowhere, the `anims.LockPalette?.()` class: 46 found,
  all triaged; eight families were real defects, the rest are classified fallbacks or
  PST/IWD seams.
- **GameControlDefs.h has one home** (`core/GUI/GameControlDefs.js`). `core/DialogFlags.js`
  is deleted rather than kept beside it (rule: no scattered files, one canonical home per
  GemRB module). That closes row 96: the generated header and the ledger agree.
- **D-1 resolved by the rule, not by taste.** Rule 13 says improvements come later as
  overrides of a proven 1:1 port. So `Font.stringSize` returns to `Font.cpp:590–601`, and
  the 2026-12-02 "StringSize kerning matches RenderLine" deviation is retired. GemRB itself
  mis-wraps that EE tooltip the same way.
- **Effect ctx wiring.** IWD/PST handlers copy `fxctx` at registration. The r1456 seams on
  `fxServices` never reached them, so `boot.js` now hands every missing key over from
  `fxServices` (one implementation, two consumers). The PST-only seams are wired to the
  WindowManager, GlobalTimer, RNG, audio and GameData homes their upstream calls name.
- **Palette locking was dead engine-wide** (`LockPalette` vs `lockPalette`), despite a
  "verified r1332" marker. Lesson for `lessons-learned.md`: an optional call proves
  nothing, because a misspelt method answers `undefined` silently. Prefer direct calls on
  engine-owned objects; keep `?.()` for seams that are genuinely host-optional, and log when
  they are absent.
- **Right-hand store** is the module's `rhstore`, mirroring `GUIScript.cpp:100`'s static,
  so GetPC and CloseStoreWindow close it.

Pins: `r1708-validation-pins.test.js`, `fxopcodes.test.js` (stoneskin/sanctuary gradients,
setLockedPalette, LearnSpell feedback), `font-render.test.js` (StringSize law).

## 2026-12-04 · r1708 (third pass) — the classic-demo failures, and the attach that never ran

`npm run test:data` showed 7 failures that also fail on a clean `HEAD`. One was a real engine
defect: `runEnterGame` returned early without a host `enterGame` hook, skipping upstream's
unconditional gamewin attach (`Interface.cpp:877–881`). A host hook may add host work, but it
never gates engine work (rule 13). The test that should have caught it died of OOM instead,
because a failing `assert.equal` on the GameControl rendered the whole engine graph
(Lesson 43). It now compares scalars. The other five were stale test expectations, each
re-pinned to the oracle; the table is in the report's "Third pass".

## 2026-12-04 · r1708 (fourth pass) — the last unwired seams, and row 15 seen in play

Row 15 is verified in an unthrottled headless Chromium (one portrait pane after the AR0602
opening) and archived. The seams the first passes left unwired are ported on engine homes
rather than host hooks: IWD2 AddBonusSpells, SetSoundFolder on the ported DirectoryIterator
(keeping GemRB's directories-only listing), Map::LoadIniSpawn with an IniSpawn services bundle
plus an unconditional InitialSpawn (`IniSpawn.cpp:119`), and the PST rest-error window. C++-cased
alias calls and the legacy display fallbacks are removed; test fakes now use the port's real
method names. Ledger rows 109–113.

## 2026-12-04 · r1708 (fifth pass) — `destroyInterface`, and evidence for every engine file

- **One Interface per process.** GemRB deletes `core` before constructing a new one
  (`~Interface`, Interface.cpp:676–699). The port's Interface members are module stores, so a
  second in-process boot kept the previous Game graph alive (`gameHolder`, `textCursorSource`,
  boot's `activeResourceCache`) while it built its own. `destroyInterface()` returns every
  store to its constructed state and runs the audio driver's destructor; `bootEngine` calls it
  first. This closes row 114: test:data passes at the owner's four workers.
- **Rule 19 raise, recorded.** Parsing the heap snapshot that found these retainers needed a
  2.5 GB heap for one throwaway script (`grb-tmp/snap-summary.mjs`, `snap-path.mjs`), run under
  the 3 GB memory guard. No test or tool keeps the raise.
- **Coverage.** The report's evidence table classifies all 437 engine files; the 23 code
  modules that had neither audit nor test evidence were read against the oracle (one fix,
  GUICG7's kit value; 13 utilities pinned in `r1708-utility-pins.test.js`).

## 2026-12-05 · r1709 — parity wave 13 fixes; the browser Video driver seams

- **Wave 13 batch 1a (S3-01, S2-12).** `DisplayMessage::DisplayString(stridx, GUIColors, flags)`
  is a separate upstream overload that resolves the enum through `GetColor` before delegating
  (`DisplayMessage.cpp:262–265`); the port only had the `Color` arm, so every script call site
  (`Actions.cpp:305,314,323,330,2632`) threw inside `ProcessActions` once the MsgSys window
  resolved. `displayStringRef` now mirrors `:264`, and the `GemRB.DisplayString` boot seam passes
  the `STRING_FLAGS::SOUND` it had dropped (`GUIScript.cpp:12064`). `PathFinderCosts`
  (`AREImporter.cpp:60–111`) reads `terrain.2da` with upstream's `*` = keep-default rule; the
  built-in array stays as the _fallback_, not the law (it disagrees at terrain ids 0, 11, 13).
- **One home for the browser driver seams.** The 33 `Video` driver seam names are dispatched by
  `Video#host`; the canvas backend was missing 12 of them (S1-14), which silently voided
  `blitVideoBufferFully` — `Window.cpp:208` composits every scaled window through it — and the
  text-input trio. Both browser backends now spread `packages/platform-web/src/video-driver-seams.js`,
  and `canvas-video.test.js` pins the full seam list so a future removal fails loudly instead of
  logging "Missing video driver seam".
- **Recorded adapter deviations** (browser has no equivalent; the seam exists, the behaviour is
  minimal and logged once under rule 12): `configurePointer` (SDL relative-mouse speed /
  acceleration / dead zones) is a no-op; `startTextInput`/`inTextInput` report the field state but
  the canvas backend has no hidden `<input>` — CHU text controls still receive characters through
  the host's key events. `setGamma` applies SDL's own multipliers
  (`SDL20Video.cpp:1071–1076`: `1 + b*0.0015`, `1 + c*0.05`) as CSS filters.

## 2026-12-05 · r1710 — core globals are Interface's, not per-object services

- `Highlightable::TryUnlock` reads `core->CheckItemType` (`Highlightable.cpp:118`) and
  `Inventory`'s bag search does the same (`Inventory.cpp:286`) — both are **core globals**, not
  members of the object. Doors and containers are not `Actor`s, so no map/door/container services
  bundle ever carried a `checkItemType` seam: the port's `Highlightable.tryUnlock` reported
  "missing gameData/checkItemType" and refused every key, so AR0602 Cell01's cell door never
  opened for a player holding MISC4B, and a container's `CountItems`/bag search could not see
  bags. The canonical home for a `core->` global in the port is `core/Interface.js`, exactly as
  `GSUtils::HasItemCore` already reads it; both call sites now fall back to
  `Interface.checkItemType`, and `AreaMap` still lets a bundle override the seam. Pinned by
  `r1710-core-checkitemtype-doors.test.js` (a live door/container bundle with no seam, the key
  check, and the bag search).

## 2026-12-05 · r1709 (cont.) — the EE user-profile arm, and absolute host paths

- **S1-11: `AddGameOverrides(home=true)` replaced a stand-in.** The port had two hand-made
  sources (`Profile portraits`, `Profile scripts`) under `<UserProfilePath>/<GameProfile>` with
  `GameProfile` left at GemRB's `gemrb` default (`InterfaceConfig.h:66`), and never read
  `engine.lua`. A stock BG2:EE install keeps the player's own files in
  `~/Documents/Baldur's Gate II - Enhanced Edition/` — the name in `engine.lua` — so nothing the
  player dropped there was visible, and `GetResourceDirectory(..., true)`
  (`Interface.cpp:2273`), `WriteCharacter` (`:3791`) and the character lookup
  (`GameData.cpp:68`) pointed at a folder that does not exist. One faithful
  `addGameOverrides(rm, config, home, deps)` now ports `Interface.cpp:208–283` whole: the seven
  sources and their upstream flags (`RM_SILENT` on the home arm, 0 on the game arm; the two i18n
  sources exist only on the game arm), `readEngineName` with upstream's quote-at-column-11 token
  walk (`:232–242`), the `"Infinity Engine - Enhanced Edition"` fallback with its `MakeDirectory`
  (`:245–247`), a missing folder mounting nothing (`:252`), and the home arm running before the
  game arm (`:353–354`) so a profile drop-in wins. Both arms append rather than replace on a
  duplicate description — `ResourceManager::AddSource` only replaces with
  `RM_REPLACE_SAME_SOURCE` (`ResourceManager.cpp:93–102`), which neither arm passes.
- **One `CoreSettings`, as upstream.** `AddGameOverrides(true)` sets `config.GameProfile`
  (`:253`) and three other modules read it back; the port's `createGameSources` builds its own
  `settings`, so it now publishes the resolved name to the caller's config. Without this,
  `bootEngine`'s `characterConfig` kept `gemrb` and the CHU portrait/script pickers listed the
  wrong folder (the host test `apps/game/hud-entergame.test.js` caught it).
- **Absolute host paths are a real seam.** The profile folder lives outside the install root, so
  `NodeFilesystem` resolves both forms through every read/list/write method (`#locate` splits a
  POSIX or Windows absolute path into root + parts; the listing cache is keyed by absolute
  directory). GemRB's VFS takes any OS path and its directory sources list and open files there,
  so a read seam that only knew the install root could not serve `~/Documents/...`.
  `resolveSync`/`resolve` now return absolute paths; `open`, `exists`, `list`, `stat` and the
  write seams consume them unchanged.
- **Accepted log lines.** On a host where macOS TCC denies `~/Documents`, the profile probe
  reports `ResolveCase`/`DirExists` `EPERM` warnings (rule 12; upstream's `DirExists` is silent
  and returns false). Recorded in `known-issues.md` ("The EE user-profile probe"); the
  `ee-real-data.test.js` accepted-line set allows them by pattern because the path is
  machine-specific.

## 2026-12-05 · r1710 (second pass) — the ACTIONS trace's exact buffer; two data-true log lines

Same live AR0602 session as the entry above. Of its three console lines, one was the
`core->CheckItemType` defect already recorded there; the rest are settled here.

- **The ACTIONS trace prints upstream's buffer** (`GameScript.cpp:2175–2178` `PrintAction` +
  `:2276–2281`): `Action: {id} {ids value}` / `Sender: {script name}`. The port printed
  `{name} Sender: {name-or-Type}` — the `Action:` prefix was missing, and an empty script name
  fell back to the numeric `Type`; neither deviation was documented. The two deviations that ARE
  documented stand (MESSAGE level, once per action start). Pin: `log-sites.test.js`.
- **`nidspecial9() Sender: None` is data-true.** `action.ids` row 78 is literally lower-case
  `nidspecial9()` in BG2:EE, the action is the ported `ToggleDoor` override, and "None" is the
  sender's CRE script name. The line appears only because `DebugMode.ACTIONS` is on.
- **`Couldn't find 'ERROR02'... Tried ERROR02.wav` is data-true.** `dialog.tlk` 16485 ("This door
  is locked.") points its sound at a file BG2:EE does not ship: `chitin.key` carries audio only
  for `ERROR01`/`ERROR10`. `TLKImporter.cpp:401–415` plays an entry's sound on `SOUND`-flagged
  draws, so upstream logs the same miss and plays nothing (`ResourceManager.cpp:180`). Recorded
  in `known-issues.md` and in the open ledger's verified-clean rows.

## 2026-12-05 · r1712 — `hasinnateability` is HaveSpell; the XP message is a strref

- `GameScript.cpp:187` binds `hasinnateability` to `GameScript::HaveSpell` and comments
  "these must be the same"; `Triggers.cpp:1260`'s `HasInnateAbility` (which reads the trigger's
  _object parameter_) is never registered, so upstream can only reach it through that name — and
  it means HaveSpell. The port had bound the name to a copy of the dead function, so
  `HasInnateAbility(...)` read the object's spellbook instead of the Sender's and skipped
  `LastMarkedSpell` (`Triggers.cpp:1281–1283`). The entry now uses the `haveSpell` handler; the
  unused copy is gone (rule 13: no stand-in for a mechanism upstream never runs).
- `AddXPCore`'s feedback is `displaymsg->DisplayString(ieStrRef(int0), GUIColors::XPCHANGE,
STRING_FLAGS::SOUND)` (`GSUtils.cpp:2529–2531`). The port called a one-argument
  `runtime.displayString` seam that the host rendered as the literal `Experience: <strref>`;
  it now goes through `displayStringRef` with the colour and flag constants, so the TLK text is
  shown in XP gold and the sound flag is set.

## 2026-12-05 · r1713 — the ITM THAC0 bonus is an `ieWord`; ReverseToHit supplies the sign

- `ITMExtHeader::THAC0Bonus` is `ieWord THAC0Bonus = 0` (`Item.h:135`) and the importer reads it
  with `ReadWord` (`ITMImporter.cpp:288`); the sign arrives later, in `GetCombatDetails`:
  `int THAC0Bonus = hittingheader->THAC0Bonus + wi.launcherTHAC0Bonus; if (ReverseToHit)
THAC0Bonus = -THAC0Bonus;` (`Actor.cpp:6993–6996`), which the port already had. The importer
  read it signed "so cursed weapons work without porting that stat" — but the stat IS ported
  (`Actor.ReverseToHit`, set from `GFFlags::REVERSE_TOHIT` at `Actor.cpp:1673`, and BG2 enables
  it), so a cursed weapon's stored penalty was negated twice and came out as a to-hit _bonus_.
  The header now reads unsigned and the engine's `ReverseToHit` negation is the only sign change;
  `itm-decode`/`format-crossref` fixtures updated to model the stored value.

## 2026-12-05 · r1714 — the first-area block runs ApplyFeats and ApplyExtraSettings

- `Actor::SetMap` calls `ApplyFeats()` then `ApplyExtraSettings()` in the `effinit` block
  (`Actor.cpp:5106–5110`) for **every** game. The port had skipped both behind a `third` gate
  with a comment claiming they were IWD2-only; neither function has such a gate (`:6213–6223`
  runs `LUCommon.ApplyFeats` through the GUI script engine, `:6225–6235` applies the `mdfeats`
  rows flagged in `PCStats->ExtraSettings`), so a BG2:EE actor arriving in its first area never
  received its scripted feats or persistent feat spells. Both calls are in, in upstream's order,
  and `r1714-actor-setmap-first-area.test.js` pins the once-only behaviour (`IF_GOTAREA`).

## 2026-12-05 · r1715 — the text exclusion advance is one line, not a row skip

- `TextSpan::LayoutContents` (`TextContainer.cpp:100–145`) trims the line against the parent's
  content regions and, when nothing is left, sets `newline` and jumps to the `newline:` label —
  which starts the next line one `lineheight` lower and ends the layout after two character-less
  lines (`:199–202`). The port also advanced `lineRgn.y` to the exclusion's bottom, so a blocked
  line was placed below the obstruction where upstream leaves it where it is (or gives up).
  The skip is gone; `r1715-textcontainer-exclusion.test.js` pins the two-blocked-line layout
  (rows 0 and 10, zero width) and fails if the row skip returns.

## 2026-12-05 · r1716 — spontaneous casting (PrepareSpontaneousCast) is ported

- `GemRB.PrepareSpontaneousCast(globalID, spell, type, level, spell2)` (`GUIScript.cpp:11148–11169`)
  depletes the memorized copy with `UnmemorizeSpell(resref, true, 2)`, rebuilds `spellinfo` from
  every _known_ spell of the book type (`SetCustomSpellInfo(data, ResRef(), 1 << type)`) and
  returns `FindSpellInfo(header, replacement, 1 << type) - 1`. All three Spellbook primitives
  already existed; only the binding was missing, so `ActionsWindow.SpellShiftPressed` fell back to
  a plain cast and BG2:EE's shift-cast (cure/harm conversion) did nothing. The binding is
  `GUIScript.prepareSpontaneousCast`, exposed to the scripts as the `svc.prepareSpontaneousCast`
  seam, and the action bar now ports the Python flow: class row → `clskills.SPONCAST`, a `*`
  table means "as if nothing happened", the alignment picks column 0/1 (`alignment % 16 == 3` is
  the harm column), the replacement comes from row `level - 1`, and a differing replacement is
  cast through the new index. Pinned by `r1716-prepare-spontaneous-cast.test.js` (depletion flag,
  rebuilt spellinfo order, the 1-based-minus-one index, an unknown replacement → -1, the column
  choice).

## 2026-12-05 · r1719 — cite-name checks, and the ledger stops contradicting itself

- **Cites are now checked by name, not just by range.** `check-oracle-cites` accepts any in-bounds
  line, so 26 `Actor.js` cites (S3-03) and eight `DisplayMessage.js` cites (S3-05) pointed at
  neighbouring functions while the gate stayed green. Both files are re-cited from the oracle and
  pinned by oracle-gated tests that assert the cited line _defines the symbol the comment names_
  (`r1719-actor-cites.test.js`, `r1719-displaymessage-cites.test.js`; they skip when
  `_blobs_/gemrb-master` is absent). S3-04's duplicate `forceScriptCheck` comment is gone with them.
- **One port file, one status.** The done ledger claimed `core/Scriptable/Actor.cpp` →
  `Actor.js` as `verified 100%` while `Actor.h` → the same file sat in the active ledger at 68%
  (S3-09). `Actor.cpp`'s own note already said "bulk mechanical translation complete,
  unverified", and the missing methods are real (`CheckSilenced`, `ConcentrationCheck`,
  `HandleCastingStance`, `CureInvisibility`, `ResetCommentTime`, `WMLevelMod`, the later
  animation-loading stages, `wildSurgeMods`/`WSTC`). The entry moved back to the active ledger at
  `partial 95%` with that list; the report now says the same thing in one place.
- **Split modules are registered, not implied.** `core/Journal.js` implements `Game.cpp:1009–1127`
  but appeared in no ledger row (S3-10). It is now a `splitTargets` entry under
  `core/Game.cpp` (the sanctioned place for a port module that shares an upstream source), which
  is what the ledger's own `port-metadata.test.js` checks.

## 2026-12-06 · r1735 — the Python module surface: names kept, interpreter not ported

GemRB's GUI is a Python plugin (`plugins/GUIScript`), and every window/BAM script in the
original game reaches the engine through the `GemRB` module: 278 `GemRB_*` functions bound
in `GUIScript.cpp:12811–13136`, plus the `guiscript_svc` helpers they call.

- **What is ported 1:1 — the module surface.** `PY_BINDINGS`
  (`packages/engine/src/plugins/GUIScript/GUIScript.js`) holds one entry per bound
  function, under its exact upstream name, and `installPythonBindings(svc)` installs them
  on the port's facade (`boot.js` builds the svc, then returns the installed object). Each
  entry is either the ported body or the name of an existing camelCase seam, so callers
  written against the real module (our JS GUIScripts, hosts, tests) resolve the same
  names, arguments and return shapes. Coverage is **278/278**: ChangeStoreItem /
  IsValidStoreItem / StealFailed (the store transaction law now lives in
  `StoreSession.changeStoreItem` / `changeSelectedStoreItem`, GUIScript.cpp:7441–7609),
  CreateView / RemoveView / RemoveScriptingRef (the runtime control factory over
  `GUIClasses.createView` and the `ViewScriptingRef` registry), CheckFeatCondition (stat
  pairs through `diffCore`, plus the `Feats.Check_<cb>` seam) and
  WorldMap_GetDestinationArea (the control's own `getDestinationArea`).
- **The deviation: no interpreter.** We do not embed Python, and there is no `Feats`
  module: the port's GUIScripts are plain JS modules (`packages/engine/src/GUIScripts/*`),
  and the game's own `.py` files are never executed. This is the AGENTS.md-sanctioned
  replacement ("no Python GUI"), and it is why `CreateView` returns the port's
  `ViewScriptingRef` object directly instead of a Python proxy, and why
  `CheckFeatCondition(callback)` looks for `svc.feats.Check_<callback>` and logs a refusal
  when the module has no such check. Anything a Python script could only reach through
  the interpreter (undefined globals, `import` inside a callback) has no counterpart.
- **The name contract is a test, not a promise.** `r1720-python-bindings-gui.test.js`
  ("the GUI/Table half of the oracle method table is covered") parses
  `GUIScript.cpp:12811–13136` out of the oracle backup and fails when a bound name has no
  `PY_BINDINGS` entry or when an entry names a `guiScriptSvc` seam that does not exist.
  A new upstream binding therefore cannot be forgotten silently; the test skips only when
  the read-only oracle checkout is absent.

## 2026-12-06 · r1736 — InitVideo/InitAudio: the ctor laws are the live path

Wave-13 S1-15 found `Interface.initVideo`/`initAudio` ported but dead: `bootEngine`
hand-rolled a weaker copy (video driver set without `Init()`, audio driver built inline,
music list read inline with its own feature check), so the ported laws were only exercised
by their unit tests.

- **The laws are split, not duplicated.** `initAudio` keeps upstream's call order
  (Interface.cpp:1097–1148) but delegates to the same exported steps the early boot uses:
  `initAudioDriver` (:1097–1106), `initAudioMusicManager` (:1108–1112),
  `initAudioMusicList` (:1114–1122), `initAudioResdata` (:1124–1133),
  `initAudioSoundChannels` (:1136–1140). Boot calls the first driver step and the music-list
  step where its own ordering needs them (audio precedes GameData — the r1185 deviation),
  then the members later; `initAudio` remains runnable as a whole for other hosts.
- **Video Init is mandatory now.** `bootEngine` runs `initVideo({ config, getDriver })`,
  which requires the driver's `Init()` to answer `GEM_OK` — the video seam is the same
  contract GemRB's `Video` plugin has. Headless test stubs answer `init: () => 0`
  explicitly instead of relying on boot to skip the call. The no-driver branch keeps its
  logged WARNING (headless harness deviation, rule 12).
- **Audio driver failures are logged, not thrown, at boot.** Upstream's `InitAudio` throws
  on a missing/failed driver; boot keeps the rule-12 log and continues with a null driver so
  the headless harness still boots. The law itself (`initAudioDriver`) still throws.

## 2026-12-06 · r1738 — one cache law, one pixel-buffer name, no silent short reads

Four small wave-13 P3s shared one theme: a second implementation or a stale description of
a law that already had a home.

- **`AudioBufferCache` is `LRUCache<BufferCacheEntry, BufferInUse>`, not a copy.** The
  generic `core/LRUCache.js` (LRUCache.h) was ported but unused while `BufferCache.js`
  hand-wrote the same map + recency queue + evict. The class is now a typed wrapper
  (`lookup`/`touch`/`remove`/`setAt`), `BufferCacheEntry.evictionNotice()` is what the
  generic evict calls (upstream `/* No need. */`), and `AudioPlayback`/`AmbientMgr` keep
  their capacities 40/60. One law, one home.
- **`RgbaCanvas` → `RgbaSurface`, `AreaView.canvas` → `AreaView.surface`.** AGENTS rule 14
  forbids browser vocabulary in the engine; the software RGBA pixel buffer we draw terrain,
  doors and overlays into is a surface, not a DOM canvas. Only the engine-side name changed
  — the hosts' real DOM canvases in `@grb/platform-web` keep their own names.
- **`sliceStream` keeps upstream's full-size stream on a short parent read.** GemRB
  `malloc`s `size`, reads what it can and still hands a `size`-byte `MemoryStream` to the
  caller (SlicedStream.cpp:82–99). The port now reproduces that observable shape with a
  zero-filled body and logs the shortfall (rule 12) instead of returning a smaller stream
  silently.

## 2026-12-06 · r1739 — the memo layer is bounded, and music reads survive a dead file

Two wave-13 P3s on the port-invented resource layer (no upstream counterpart, so both are
recorded port additions):

- **Every resource memo map is capped.** GemRB keeps one Interface per process and never
  evicts, which is safe for a C++ lifetime but not for a long browser session: `boot.js`
  memoises every parsed ITM/SPL/CRE/STO/EFF/DLG/BCS/VVC/BAM and searchmap it has ever
  touched. `remember()` now evicts the oldest key past 512 entries (256 for 2DA/IDS
  tables), logging the eviction at DEBUG. The loaders are pure over the resource bytes, so
  an eviction costs one re-read, never correctness — the S1-19 finding named exactly this
  unbounded growth.
- **A music file that cannot be opened is a logged miss.** The filesystem adapter contract
  throws ENOENT (`@grb/platform-node/filesystem.js:142–151`), and `MUSImporter`'s `getSound`
  seam called `openSync` unguarded between `existsSync` and the read: one vanished track
  aborted the whole playlist load. `readMusicBytes()` (exported, unit-tested) catches,
  logs `open music file <path>: <err>` and reports a miss, which the importer treats like
  upstream's failed `GetResourceHolder` (MUSImporter.cpp:265–270).

## 2026-12-06 · r1740 — the movie clock, NullSound, upstream's WAV count, GemRB.log, previous-frame timers

Five wave-13 P3 rows (`S1-07`, `S1-09`, `S1-16`, `S1-17`, `S1-18`), four of them seams that
existed but were never fed, one an upstream quirk we had "fixed":

- **`MoviePlayer` gets a real clock.** `Interface::PlayMovie` hands the player
  `core->GetMicroseconds` (MoviePlayer.cpp:102–126 samples it around the frame). The port
  constructed the player with no `getMicroseconds`, so every frame's `steady_clock::now()`
  sample was a frozen constant and the `sleep_for` pacing never slept. `Interface.playMovie`
  now passes the injected platform clock (`Math.round(getMilliseconds()*1000)`, the same
  monotonic source the main loop uses); a host that supplies no clock still gets the frozen
  seam rather than a hidden `Date.now()` inside the engine (rule 14).
- **`plugins/NullSound` is a real port, not a bare null.** SDL's `"none"` driver
  (NullSound.cpp) is now `NullSound.js` with `NullSoundSourceHandle` /
  `NullSoundStreamSourceHandle` / `NullSoundBufferHandle`: every create returns a handle that
  admits and drops, streams report `POLLING` (not `WAITING`) and `hasFinishedPlaying()`
  immediately, so callers never wait on a driver that will never finish. `bootEngine`
  installs `new NullSound()` when the host supplies no audio device — Interface.cpp:1095–1105
  picks that driver by name, and the previous `null` left `core->audio` undefined for every
  `if (audioDriver)` guard.
- **`WAVReader.ReadSamplesIntoChannels` keeps upstream's double count.** WAVReader.cpp:94–99
  accumulates `totalSamples` from the per-channel loop, so a 2-channel 4-frame read returns 8,
  not 4 (the frame count is added, then the sample count again). The port had "corrected" it
  to the frame count; the row is right that a caller comparing against GemRB sees a different
  number, and rule 11 says port the quirk. The comment names it, and both call-site
  expectations were re-pinned.
- **`GemRB.log` is attached at plugin load.** `Logging.cpp:98–118`'s `addGemRBLog` plugin
  initializer now exists as `addGemRBLog()` in `Logging.js`: `<GamePath>/GemRB.log`, then
  `<CachePath>/GemRB.log`, else `Log(WARNING, "Logger", "Could not create a log file,
skipping!")`, attaching upstream's color-free `createStreamLogWriter` (Stdio.cpp:167–170).
  Deviation: `fopen(path,"wb")` is the injected `openWrite` host seam (the same boundary as
  every other file write, decisions r1101), and `bootEngine` supplies it through
  `VFS.writeFileSync`, so a read-only game mount falls through to CachePath exactly like a
  failed `fopen`. Because our harness reboots the engine in one process while upstream loads
  a plugin once, `Logger.removeLogWriter` + `Logging.removeLogWriter` are port additions
  (rule 21): each boot releases the previous boot's buffered sink instead of retaining one
  per boot.
- **Timers sweep with the previous frame's clock.** `Interface::Main` assigns the new sample
  _after_ the timer sweep (Interface.cpp:1029–1052), so a frame's timers see the time as of
  the end of the last frame. `mainLoopFrame` keeps the sample in `opts.frameClock` and now
  reads it before updating the timers, then stores the fresh one, which also makes the
  headless loop's `updateTimers` cadence match GemRB's instead of using a clock that advanced
  mid-frame.

## 2026-12-06 · r1741 — the two `Game.js` rest/load additions, recorded

Wave-13 S2-16 named two port additions in `core/Game.js` that had no entry here. Both are
observable-equivalence choices, not behavior changes:

- **A cache-hit `LoadMap` re-attaches pending persistents** (`Game.js`, `LoadMap`). Upstream's
  `Game::LoadMap` (Game.cpp:685–715) always rebuilds the area through `GetArea`, so a party
  transfer that started while the destination was resident is picked up by that construction.
  The port keeps resident areas in memory and returns them from the LRU, so nothing rebuilt
  them and a transfer began after the load never landed. The extra `placePersistents(map, name)`
  call is the same pass the rebuild would have run, on the map that already exists.
- **Rest-until-healed uses a private flag, not dictionary 99.** `Game::RestParty`
  (Game.cpp:1927–1950) signals the repeat loop by temporarily storing 99 in the
  `Heal Party on Rest` dictionary entry and restores the old value in a `finally`-equivalent
  path. The port instead sets `#restHealOnly` and keeps `=== 99` as an _additional_ accepted
  input (a script may still set it), so a host reading the dictionary never sees the transient
  99 and an interrupted rest cannot leave it behind. The time-transition replay
  (`GameTime -= 8 * hour_size; AdvanceTime(...)`) is ported as-is.

## 2026-12-06 · r1742 — wave-13 batch 18: journal chapter, protection guard, ProjectileType UB, STORV9.0

Five recorded decisions from the S3/S4 batch of parity wave 13:

- **`addJournalEntry` takes the chapter from the CHAPTER global, not a parameter.**
  `Game::AddJournalEntry` (Game.cpp:1042–1045, 1057–1060) always stamps the entry with
  `GetGlobalVar("CHAPTER")`; only `AddJournalEntry`'s quest variant resolves the chapter from
  the user entry. The port had an invented 6th `entryChapter` argument that callers could use
  to override the global, so a caller could write an entry the oracle would have stamped
  differently. Dropped; the single GUIScript call site now passes the four upstream arguments
  and the chapter always comes from the global. The HUD journal pin followed: the test used
  to expect a note written while viewing chapter one to land under chapter one, but
  `GemRB.GetJournalSize` pages by the entry's `Chapter` (GUIScript.cpp:5013–5017) and
  `AddJournalEntry` has already stamped that from the global, so the viewed chapter is only
  the entry's `Group` (GUIScript.cpp:5123). `apps/game/hud-entergame.test.js` now asserts
  that law (both notes on the campaign chapter's page, an empty page for the other, and
  `group === 1` on the note filed from the chapter-one view).
- **`ArmorClass`/`ToHitStats` gained the upstream `dump()` methods** (CombatInfo.cpp:172–182,
  312–322). Upstream prints them to `stderr` under `#if 0`-style debug calls; the port logs
  through `Log`/`LogLevel.DEBUG` like every other engine dump (rule 12 — no `console`, no
  host vocabulary inside `packages/engine`). The verbose text is not load-bearing: the
  structured getters remain the law, `dump()` only formats them for a developer.
- **The Protection:String guard in `EffectQueue` is upstream's single condition.**
  `EffectQueue.cpp:1242` skips a `Protection:String` application when the target already has
  the same `(Parameter1)` pair; the port also tested a second, invented condition
  (`s.hasEffectWithParamPair(target, …)`) that upstream never evaluates. Removed, so the
  guard now fires exactly where upstream's does. Targets in real play always carry a
  `fxqueue` (the test stubs were given one).
- **`ieWord ProjectileType` — documented UB, read as one byte.** `ITMImporter::GetExtHeader`
  declares `ieWord ProjectileType;` uninitialised and reads one byte into it
  (`ITMImporter.cpp:270, 284`), so its high byte is indeterminate when the BG1 "practicing
  arrows" hack shifts it (`:337`). The file format stores a single byte at 0x10, so the port
  reads that byte: identical to upstream whenever the high byte is 0, and deterministic where
  upstream's result would be unspecified. No invented behaviour — the value never leaves the
  shift.
- **STORV9.0 (IWD/IWD2) stores now parse and save.** `STOImporter::Open` accepts the
  signature as version 90 (`STOImporter.cpp:36–37`), `GetStore` reads the header word into
  `Capacity` and then **overwrites** it from a dword after the 36-byte padding, plus an
  80-byte filler block (`:70, 94–99`); `CalculateStoredFileSize` adds 84 bytes of header for
  that version (`:228–230`) and `PutHeader` writes the 0 capacity word, the padding, then the
  real capacity dword and the saved fillers (`:296–321`). The port did all of that for 10/11/0
  only and rejected the signature. It now carries `unknown2` (36 B) and `unknown3` (80 B) on
  the parsed record and on `Store`, maps `STORV9.0` → version 90 in `storeFromRecord`, and
  writes the extra header for 90. Pinned by `test/sto-decode.test.js` (parse + full
  round-trip through `storeFromRecord`/`putStore`).

## 2026-12-06 · r1743 — wave-13 batch 19: invented FNT module out, TTF manager class, label feature seam

- **`plugins/TTFImporter/FNT.js` left the engine.** GemRB has no FNT reader at all
  (`grep -ri fnt gemrb/` finds no parser and no `IE_FNT_CLASS_ID` registration; the id itself
  lives in `includes/SClassID.h:35` and stays in `SClassID.js`), the module had no consumer,
  and its `Upstream: TTFFontManager.cpp` header was false. Rule 11 forbids keeping an invented
  parser inside the faithful port, so the decoder and its pins moved to `_archive_/fnt/` with
  a header naming the situation; the `index.js` export is gone. It re-enters only if a target
  game ships `.fnt` fonts and GemRB grows a reader.
- **`TTFFontManager` is the upstream class, with FreeType as the seam.**
  `Import`/`Close`/`GetFont(pxSize, style, background)` (`TTFFontManager.cpp:37–151`) were
  collapsed into one `loadTtfFont` helper; the class now owns the resource, the
  `Palette(ColorWhite, ColorBlack)` + luminance-alpha law (`:89–108`), the fixed-size clamp for
  non-scalable faces (`:132–146`) and builds `TTFFont` from the metrics FreeType reports
  (`:112–151`, `style`/`background` unused exactly as upstream leaves them). `loadTtfFont`
  survives as the one-Import/one-GetFont wrapper the boot path calls. The native library
  boundary is documented in the file: `loadFace(bytes, pxSize)` is `FT_Open_Face` +
  `FT_Set_Pixel_Sizes`, and a fixed-size face may re-apply the clamped size through
  `face.setPixelSize`.
- **`Font.getGlyph` falls back like `AtlasIndex`.** Upstream's dense index makes the fallback
  the glyph of the **lowest registered char code** (`Font.cpp:235–244`); the port's `Map`
  iteration gave insertion order, so a missing glyph could render as a different character.
  The walk is now code-ordered and bounded by `atlasIndexSize` — upstream's `for (size_t i =
0; !g; i++)` runs off the end when no entry has a glyph, so the bound (and the blank glyph)
  is a marked rule-21 port addition. A test that wrapped text over unregistered letters had
  been leaning on the old fallback and now registers the widths it asserts.
- **`LOWER_LABEL_TEXT` is read from a live feature source.** `Label.cpp:39,61` consults the
  `core` global, which exists before a control is parented; the port read it through
  `label.window.manager.services`, so CHU labels created ahead of parenting (and any label
  whose alignment pass runs before attachment) silently lost the pass. `GUIScriptInterface.js`
  now carries the seam (`setLabelFeatureProvider` / `labelFeature`, next to the GUI dictionary
  seam) and `Interface.setWindowManager` installs it from the manager's service bag; the
  window path stays as the fallback. Note the pass only fires for an **exactly** centered
  label, because upstream compares the alignment value _after_ adding the single-line/no-calc
  bits — that quirk is preserved and pinned.
- **A degenerate exclusion rectangle no longer aborts the wrap.** `TextContainer.cpp:135–145`
  has no validity test; the port's rule-21 guard returned the partial layout, losing the rest
  of the text. It now logs a WARNING naming the rectangle's size and lays the line out
  untrimmed (the marked port addition), so a bad provider cannot cost the whole paragraph.
- **`registerHotKeyCallback` logs its refusal.** `EventMgr.cpp:328–332` rejects keys below
  `0x20` silently; rule 12 requires a line, so the refusal is a marked port addition
  (`WARNING [EventMgr] RegisterHotKeyCallback: key N below 0x20 refused`).

## 2026-12-06 · r1744 — wave-13 batch 20: CHU contests, dead draw branch, script-table deviations

- **CHU textarea/scrollbar link ids are read as dwords here, words upstream (S5-13).**
  `CHUImporter.cpp:283,345` read the two linked-control ids as `ieWord`; IESDP `chu_v1` types 5
  and 7 declare dwords, and the port reads dwords. The contest is invisible on every shipped
  pack because the sentinel is matched with `(id & 0xffff) === 0xffff` in `getLinkedControl`,
  so the low word decides. Recorded rather than "fixed": a real pack with id bits above
  0xffff would distinguish them, and then GemRB's word read is the law we follow.
- **CHU textarea font order: 0x0e is the MAIN font (S5-14).** `CHUImporter.cpp:267–281` reads
  the first resref as `textFont` and the second as `initialsFont`; IESDP labels 0x0e as the
  initials font. The port follows GemRB. A later IESDP-driven "fix" must not swap them.
- **`View::Draw`'s cancel branch is a marked port extension (S5-15).** Upstream `WillDraw`
  returns `void` (`View.cpp:237–252`) and assumes a `VideoDriver` that always allocates;
  `Window::WillDraw` (`Window.cpp:170–179`) has no failure path. The port's platform buffers can
  refuse an allocation, and `Window.willDraw` then answers `false` so `View::Draw` restores the
  clip and skips the draw instead of painting into the wrong target and letting `DidDraw` pop a
  buffer that was never pushed. The branch is now commented as exactly that extension (it is
  pinned by `gui-window-buffers.test.js`), and no other override may use it.
- **`ViewInterfaces.h`'s two protocols are folded, not missing (S5-16).** `Scrollable` lives in
  `ScrollView`'s ContentView (`canLockFocus() → false`, ScrollView.h:29) and `ActionResponder<T>`
  in `Control` (`controlActionKey` = `ControlActionKey::BuildKeyValue`, `ACTION_DEFAULT_KEY`,
  `responderStack`, `PerformAction`) with `Window` consuming `Responder`/
  `isExecutingResponseHandler` (Window.cpp:363–367,383–385,621). JS needs no vtable, so the
  interfaces have no file of their own; `ViewInterfaces.js` now says where each fold lives.
- **Cursor-comment line windows (S5-18) and `Console::Console` (S5-19) corrected.**
  `DrawCursor` is `WindowManager.cpp:499–527` (MOUSE_NO_CURSOR guard :501–503) and its only call
  site is `:494` inside `DrawMouse` (:478–497); `Console`'s `TextEdit(frame, -1, Point(3, 3))`
  is the ctor initializer at `Console.cpp:14` (ctor :13), not `:98` (which is `HistoryBack`).
- **Six script-table names are port additions (S6-02), and the census now guards both
  directions (S6-09).** GemRB leaves `continuegame`, `disableai`, `waitforvoicechannel`,
  `playsoundthroughvoice` and `playdeadinterruptible` unbound — `Actions.cpp:7884–7890,
7947–7952` are comment-only TODOs, so its table logs "Couldn't assign function". The port
  binds them (four as logged no-ops with the reason, one as speech playback) so BG2:EE scripts
  load without that warning; upstream registers only the `playdeadinterruptable` spelling, which
  the alias map also keeps. `followpath` (IESDP action 37, `unknown: true`) is **removed**: it has
  no implementation anywhere, so it keeps upstream's unbound warning instead of swallowing the
  action. `r1336-gamescript-links-census.test.js` now asserts the reverse direction too, with
  those five names as the explicit allow-list.
- **`ScriptRuntime` declares `core->Roll` (S6-04).** The dice limb (`Interface.cpp:2250–2265`)
  was patched onto the runtime by boot only, and the two callers used `runtime.roll?.(…) ?? 0`,
  so a runtime built anywhere else silently rolled 0. `roll` is a constructor default (the
  shared `RNG.roll`) and both callers call it directly; the pin builds a bare `ScriptRuntime` and
  checks `StartRandomTimer`'s dice range.
- **`ParseText`'s merged-string cap is documented (S6-07).** Upstream writes 6 `*` bytes plus up
  to 40 name bytes into a 40-byte `StringParam` (`ParseText.cpp:288–296`), i.e. a 6-byte
  overflow; the port keeps the 34-byte name cap and the comment now says why, so a future
  "fix" to 40 does not look correct.
- **Game-type detection replaces `Autodetect*.py` (S6-08).** Upstream's eight Autodetect modules
  probe START.CHU/STARTPOS.2DA/KITLIST.2DA/SONGLIST.2DA (plus the demo's TTFs) and register a
  priority-90 hint; the port has no such module, and `detectGameType` treats an `engine.lua`
  beside the data as the EE marker with `config.gameType` as the explicit override. The code
  now cites this entry, and every consumer stays data-driven so IWD2/PST slot in later.

## 2026-12-06 · r1744 (cont.) — BAM importer: the three missing limbs (S5-12)

`BAMImporter` was missing two accessors and the `allowCompression` parameter:

- **`GetCycleCount()`** (`BAMImporter.h:47`) — `cycles.size()`, what `BAMFontManager` asks for.
- **`GetPalette()`** (`BAMImporter.cpp:278–289`) — the debug accessor returning the 256 palette
  indices as a 16×16 paletted sprite. Upstream calls `VideoDriver->CreateSprite`; here the sprite
  is a `Sprite2D` with the paletted format, so no video driver is needed to inspect it.
- **`GetAnimationFactory(resref, allowCompression = true)`** (`.h:52`, cpp `:250–274`) — the
  parameter only decides whether an RLE frame stays compressed inside the sprite
  (`frameInfo.RLE && allowCompression`, `:258`). The port's blit path takes explicit pixels, so
  `#decodeV1` expands RLE at load time and **both flag values produce identical pixels** — a
  load-time memory/CPU trade, not a behavior difference. The parameter is accepted for API
  parity and the deviation is stated at the call site; the pin asserts both values agree.

## 2026-12-06 · r1745 — the glyph atlas is ported (S5-06), closing wave 13

`Font.js` kept a per-char `Map` and blitted one sprite per glyph; upstream packs glyphs into
1024-wide `GlyphAtlasPage`s and blits one sheet segment per glyph. The atlas is now ported:

- **`GlyphAtlasPage`** — `AddGlyph` (Font.cpp:68–112), `GlyphForChr` (:114–123), `Draw`
  (:124–167), `DumpToScreen` (:169–181) and `MapSheetSegment`, with the page growing in height
  when a taller glyph arrives (`:80–98`). `Font` keeps `Atlas`, `CurrentAtlasPage` and the dense
  `AtlasIndex` (`CreateGlyphIndex`, :182–192), so `FindGlyph`/`GetGlyph` are the upstream dense
  lookups and `atlasIndexSize` is `AtlasIndex.length`.
- **`BlitGlyphToCanvas`** (Font.cpp:20–61) is ported and is what `AddGlyph` uses to place a
  glyph's rows into the page (negative x/y clipped, the upstream bounds `break` kept).
- **Page pixels are RGBA, not paletted.** Upstream keeps a paletted sheet when the font has a
  palette (`PixelFormat::Paletted8Bit`, `:128–133`) and derives the inverted sheet from a
  flipped palette (`:139–149`). The engine's glyph sources are already palette-applied
  (`BAMFontManager`/`TTFFont` hand `Font` finished RGBA), so a page stores RGBA and the inverted
  page stores the flipped channels of the same glyphs — the same `255 - c` law at the same
  place. This is the one deviation the atlas needs; it removes the per-glyph sprite pair the
  port carried since r1016 (memory per font drops from a sprite per glyph to pages of
  `1024 × LineHeight × 4`).
- **The sheet segment covers exactly the rows `AddGlyph` wrote.** Upstream maps
  `Region(pageXPos, pos.y < 0 ? 0 : pos.y, w, h)` (`:107`) while it blits the bitmap at row
  `pos.y < 0 ? -pos.y : 0` (`:104`), so a positive `pos.y` makes the mapped rows disagree with
  the pixels; `Draw` would show the wrong band. The port maps the written rows, which is also
  what the retired per-glyph sprite blitted, so rendering is unchanged and a page is correct.
- **`GetGlyph`'s fallback is the dense walk** (lowest registered char code) — unchanged from
  r1743 — and the unbounded upstream loop keeps its rule-21 bound.

Tests were moved onto the new container: `bam-font.test.js` reads a glyph through its page
(`glyphRows` helper uses `glyph.pitch`), `font-core.test.js`'s real-data pin walks the page
stride, and `ttf-font.test.js` reads its single-row glyph the same way. The drawing law itself
(`Draw`'s four blit cases) is untouched and still pinned by `font-render.test.js`.

## 2026-12-06 · r1746 — the movie players are ported (S1-08), wave 13 complete

The three shipped movie plugins were eight-line metadata stubs, so `Interface::PlayMovie` had no
player to build. They are now real ports, one module per upstream file:

- **BIK (Bink1)** — `plugins/BIKPlayer/`: the container header and frame/audio tables, `Import`,
  `DecodeFrame`, the tree/VLC codebook path (`GetBitContext`, `get_vlc2`, `read_dct_coeffs`,
  `read_residue`), `bink_idct` with the upstream pixel copies, `DecodeVideoFrame`'s plane/row/block
  walk and YV12 hand-off, and the audio half (`sound_init`/`DecodeBlock`/`DecodeAudioFrame`) left
  dormant behind the `createAudioStream` seam — exactly upstream's `if (!audioStream) return 0`
  path (:293). `dct.cpp`/`fft.cpp`/`rdft.cpp`/`mem.cpp`/`rational.cpp` and `binkdata.h` are
  ported as their own modules, keeping AV names. Deviation (rule 21): an out-of-bounds plane or
  bundle access is refused and logged where upstream would corrupt the heap, so a movie whose
  plane is not a multiple of 8/16 pixels is refused rather than overrun.
- **MVE (Interplay)** — `plugins/MVEPlayer/`: the chunk/segment dispatch (0x0–0x13), the timing and
  palette handling, both video decoders (`mvevideodec8`/`mvevideodec16`, the full opcode switch
  tables) and `mveaudiodec`. The two video decoders and the audio decoder were compiled from the
  **unmodified** GemRB sources against a stand-in header and differentially compared over 1060
  random/per-opcode fixtures: 0 pixel mismatches. `gstmvedemux.h` is header-only upstream — no
  demuxer body exists — so its module records that and implements only the record/readers.
  Deviation, documented in the file: `MVEPlayer::Import` compares the signature through
  `FixedSizeString::operator!=` (`core/Strings/CString.h:206–216`), which compares a `strnlen`
  length against a 26-byte view and therefore **rejects every real MVE**; the port compares the
  26 bytes the literal describes.
- **VLC (libvlc)** — `plugins/VLCPlayer/`: the Opening/Playing/Paused/Stopped state machine, the
  time/seek handling and the frame handoff, with libVLC itself as an injected backend seam (the
  FreeType pattern: `setVLCBackend`, one object exposing libvlc's own C entry points, loud refusal
  and a logged ERROR when a host supplies none). This is the default movie path for BG2:EE, which
  ships `.wbm` (WebM) movies.
- **The `PLUGIN_RESOURCE` dispatch now exists.** `Interface::PlayMovie` gets its player from the
  resource manager (`Interface.cpp:2140`), i.e. the extensions the plugins declare; the port had
  neither the declarations nor a caller. `core/MoviePlayer.js` gained
  `registerMoviePlayerResource` (the `PLUGIN_RESOURCE`/`PLUGIN_IE_RESOURCE` shape, backed by
  `PluginMgr.registerResource`), each player module registers itself on import (boot imports the
  three), and `createMoviePlayer` walks the candidates for an extension in registration order and
  keeps the first that opens — `ResourceManager::GetResource`'s fall-through (:192–212), which is
  what lets a Bink stream behind an `.mve` name fall through the native MVE decoder. `mve` has
  both plugins upstream (MVE first, then BIK); `bik` is a port addition (GUIScript.cpp:4195 names
  `.bik`, and Bink files outside IWD2 carry it).
- **Base-class fixes found while wiring the players**: `MoviePlayer.play` never passed the pushed
  drawing buffer to `decodeFrame` (:79–80) and passed `framePos` as the subtitle buffer (:87–88);
  `movieFormat` (`MoviePlayer.h:74`) was missing; `timerWait` with a non-positive wait spun
  forever (`:113–121`) and now logs and returns; `Interface::PlayingMovie` called a non-existent
  `isPlaying()` (the port's `IsPlaying` is `isPlayingNow`, since `isPlaying` is the boolean
  member) and now reads it (Interface.cpp:4277–4281).

## 2026-12-05 · r1747 (audit only) — parity wave 14: six-auditor re-verification, 61 rows recorded

Second full 1:1 verification sweep (wave 13 closed its 97 rows through r1746). Six auditors on the
same disjoint scopes, but **scoped against wave 13's own blind spots**: each slice had to re-verify
its wave-13 fixes in code _and_ in the pinning test, deep-read every file wave 13 marked
`mechanical only`, sweep the siblings of each fix, and cover the remainder no report had named.
Reports: [`audit-parity-wave14-2026-12-05.md`](audit-parity-wave14-2026-12-05.md) (+ six slice
reports); rows in [`found-issues.md`](found-issues.md). **No engine, test, ledger or doc code was
changed by the wave** — this entry records the sweep and its method, not a fix batch.

Decisions taken (and why):

- **The audit is verification-only.** Wave 13's fix batches are 1–3 rows each because a parity fix
  needs its own oracle limb and pin; a 61-row audit cannot carry them. The rows stay `open` with a
  batch order in the report's §10, so the next rounds drain them the way wave 13's were drained.
- **`Actor` got the dedicated second pass wave 13 asked for.** Census in three dimensions is now
  complete (294/294 `Actor::` names, 51/51 `post_change_functions` indices, 256/256
  `maximum_values` values — the last two value-diffed, not name-grepped), and ~35 % of the lines
  were read function by function. The named residual risks (`performAttack`, the sound bank,
  `useItem*`, `tryToHide*`, `applyClab*`) stay declared blind spots rather than being called clean.
- **The defect family has shifted from record to wiring.** Eight rows are a correctly ported law
  handed to a provider that does not exist (`avBase`/`avPrefix`/`avStance` read as instance fields,
  `this.skillstats`, `svc().hasEffectWithParam`, `setBaseAPRandAB`, `services.isReceivingEvents`,
  `pointerOverWorld`, 43 `runtime.*` seams, three dead `initAudio*` wrappers). The lesson is
  structural: a DI default that is not the actor's own law (S1-04's `hasPlayerClass: () => false`)
  makes the harness silently skip the very law the test claims to pin. Fixes must delegate to the
  owning method, and pins must not stub the method under test (S1-01) — both are recorded in the
  report's §4 tally.
- **The Python-surface claim is restated, not glossed.** Three wave-13 rows (S5-01/02/03) assert
  278/278 bound `GemRB` names; the table holds 211, and the "oracle-gated" test filters to exactly
  the families where the 67 are missing. Two slices found it independently (S5 from the table, S6
  from the test). Wave 15 either aliases the 67 names or restates the contract as "control/table
  half name-for-name, engine half reachable under the port's camelCase seam" — and drops the test
  filter so the claim is enforceable (rows S5-02/S5-03/S6-02/S6-07).
- **Two upstream-faithful shapes are nonetheless filed under rule 21** (`Rest|HealAll`'s unbounded
  loop, S3-01) and rule 12 (`fxSetDiseased`'s `gameTime ?? 0`, S4-05): an upstream hang or silence
  does not license a JS hang or a silent law change; both need the port's usual bounded-with-a-log
  treatment.
- **Oracle-snapshot fact worth recording:** this pinned GemRB snapshot has **no** `core/Journal.cpp`,
  `LevelUp.cpp`, `Rest.cpp`, `Spawn.cpp`, `Searchmap.cpp`, `VarFile.cpp`, `DualClass.cpp`,
  `CharGen.cpp` or `Table.cpp`. The port's same-named modules are folds with cites
  (`Journal` → `Game.cpp:1009–1127`, `Rest` → `Game.cpp:2014–2134`, `Spawn` → `Map.cpp:49–84`,
  `Table` → `TableMgr.h`), so a future file-level census must not read those as invented modules.

## 2026-12-06 · r1749 — wave-14 batch B1: the dead DI wiring comes back to life

The nine rows of batch B1 (`audit-parity-wave14-2026-12-05.md` §10) shared one shape: a law ported
correctly, handed to a provider that does not exist, with a pin that could not see it. Each is now
wired to its owner, and each pin exercises the real body.

- **`Actor`'s `avprefix.2da` statics (S1-01, P2).** Upstream keeps `avBase`, `avStance` and
  `avPrefix` as _file-statics_ (`Actor.cpp:252–259`) filled once by `InitActorTables`
  (`:2247–2270`). The port read them as instance fields nothing assigned, so `newAnimID` was
  always 0 and `UpdateAnimationID` returned 1 on its first guard — the sex-change avatar bump and
  `GemRB.FillPlayerInfo`'s `-1/-2/-3` error arms were unreachable. They are module state again
  (`applyAvatarTables`, one pass from boot right after `skillsta`) and the pin drives the real
  table shape instead of injecting fields. Lesson for the rest of the wave: a DI default that is
  not the owning law, and a pin that stubs the method it verifies, both hide exactly this.
- **`getSkillStat` / `pcf_stat` / `hasPlayerClass` / `SetBaseAPRandAB` (S1-02…S1-05).** The first
  reads the module `skillStatsTable`; the second asks the EffectQueue's own
  `hasEffectWithParam` instead of a `svc()` key that never existed; the third and fourth now
  delegate to the actor, like every sibling gate in the same literal.
- **`GSUpdate` has no "advanced" without a clock (S2-04).** `timer?.update?.() ?? true` reported
  success when the seam was absent, so `UpdateScripts` ran on frozen time and began the next
  round. A missing seam now logs and returns `false` (upstream cannot reach the state at all).
- **`InitAudio`'s steps are live laws (S2-07).** Boot had three of the five inline: it called
  `readSoundChannelsTable` directly, built the `MUSImporter` and called `setMusicMgr` itself, and
  parsed `resdata.ini` in place. All three now go through their law —
  `initAudioSoundChannels`, `initAudioMusicManager({ makeMusicMgr })` (the `MUSImporter` _is_ the
  MusicMgr upstream, `MUSImporter.h:29`, so the holder is real) and `initAudioResdata`. The split
  of `InitAudio` across boot phases stays the recorded r1185 deviation; what changed is that every
  step is reachable. Port addition: the resdata INI holder is a small object whose `data` is the
  parsed INI (C++ keeps a `DataFileMgr*`), and `initAudioResdata` now reads `seams.hasFeature`
  like its siblings so it can be driven by injection.
- **`GameControl` obeys its own view law (S5-01, S5-07).** Key-scroll cancellation asks the
  inherited `View::IsReceivingEvents` (not a service key nobody supplies), and `UpdateCursor` runs
  unconditionally as `WillDraw` does (`GameControl.cpp:419`).
- **Runtime core seams are filled and reported (S6-03).** `ScriptRuntime` now calls the new
  `fillCoreSeams`, which copies the `core->` stand-ins the game's service bag can answer
  (`displaymsg`, `gameData`, `gameControl`, `timer`, `dialogHandler`, `ambientManager`,
  `autopause`, `checkItemType`, `generateAction`, `timeStruct`, `playDefaultSound`) and logs the
  ones still absent once per construction (rule 12). `addXPCore` no longer drops the experience
  line silently when `displaymsg` is missing — it logs a WARNING naming the strref.
- Two pins were rewritten rather than patched, because they asserted the dead shape:
  `r1575-actor-updanimationid` (instance fields) and `batch62`'s `GetSkillStat` (same field), and
  `log-sites`' ACTIONS filter now matches its own name (the MESSAGE line) so the new DEBUG
  seam note is not counted as a trace.

## 2026-12-06 · r1749 — wave-14 batch B2: the Python module surface is really 278/278

Wave 13 recorded this as fixed three ways (the archive row, the r1735 decision entry, and an
"oracle-gated" test) and wave 14 found two independent slices disagreeing: `PY_BINDINGS` held 211
of the oracle's 278 names, and the test's family filter skipped exactly the 67 that were missing.
No behaviour was ever absent — each of the 67 resolved to a live `guiScriptSvc` seam under the
port's camelCase spelling.

- **The 67 are aliases now.** `PY_BINDINGS` uses the mechanism the table already had: a string
  entry names the seam, and `installPythonBindings` installs a forwarding wrapper under the
  upstream name. So `GemRB.DisplayString`, `GemRB.GetVar`, `GemRB.ExecuteString`,
  `GemRB.CreateCreature`, `GemRB.SaveGame`, … all work the way a script written against the real
  module expects, and the table is 278/278.
- **The test asserts the whole table.** `r1720-python-bindings-gui.test.js` no longer filters to
  the `Button_/Control_/View_/Table_/Window_` families — it parses all 278 `METHOD(...)` rows and
  fails on any absent name (empty `PENDING`). Its alias-resolution check now validates every
  string entry against a real `boot.js` seam definition instead of three stub keys on the local
  facade.
- **The booted facade is the authoritative pin.** `r1749-wave14-b2-bindings.test.js` boots BG2:EE
  and asserts all 278 names are callable on `eng.guiScriptSvc()`, plus one forwarding call
  (`GetPartySize`). A source-level census is not enough here: the facade is assembled at boot, and
  that is exactly how the claim stayed wrong for a round.
- **The ledger row follows.** `port-manifest.done.json`'s GUIScript row now records
  `functions: 291` and `round: 1749` with a note naming what the count covers, closing the
  wave-13 archive's "291" against the live `13`.

## 2026-12-06 · r1750 — wave-14 batch B3: the two gameplay P2s (movie controls, shift-cast type)

- **`MoviePlayer::Play` installs its control overlay (S2-02).** The port had the
  `MoviePlayerControls` class but `play(win)` never created it, so every movie was unskippable:
  no key reached `OnKeyPress` and no click reached `OnMouseDown`. Now `play(win)` builds the
  overlay, sizes it to the window, adds it as the window's front subview and focuses the window
  (`MoviePlayer.cpp:41–45,73`), and removes it in a `finally` (`:94`) so an early exit or a
  throwing decoder cannot leave a view that keeps eating the next window's keys. The class is the
  `View` upstream declares (`MoviePlayer.h:104–122`) — that is what makes the window's own
  `SubviewAdded` focus it (`Window.cpp:88–89`: "MoviePlayer at least relies on this") — with
  `DrawSelf` empty, `OnKeyPress` ('s' toggles the subtitles, anything else stops) and
  `OnMouseDown` (stop). `OnKeyPress` takes the keyboard event, not a bare keycode, so the two
  older pins now pass `{ keycode }`.
  Deviation kept: the drawing/subtitle buffers still arrive from the video seam instead of
  `VideoDriver->CreateBuffer` (host raster, documented in the file header); a caller that passes
  no window at all still plays the frames but logs the unreachable controls (rule 12).
- **The shift-cast hands `PrepareSpontaneousCast` the book-type index (S6-01).** Python passes
  `Spell['BookType']`, set from `UnshiftBookType(Type)` (`ActionsWindow.py:1102–1117`), and
  `GUIScript.cpp:11161–11167` shifts it back (`1 << type`). The port passed the already-shifted
  mask, so a priest's shift rebuilt spellinfo from the wizard book: the lookup missed, the arm
  logged "did not resolve to a spellinfo row" and recast the original spell. The call now passes
  `spell.bookType`; `spellPressed` still receives the mask, exactly like `SpellIndex + 1000 * Type`.
- **BG2:EE cannot exercise the arm, so its pin supplies the tables.** The retail install sets
  `clskills.2da` SPONCAST to `*` and ships no `sponcast.2da` (the demo install's GemRB data is the
  only place the mechanism is live), so `r1750-s6-01-shift-cast.test.js` boots the real action bar
  and installs the minimal `clskills`/`clastext`/`sponcast` set in-process. The pin fails on the
  old code (`actual: 1`, the priest mask) and passes on the index.

## 2026-12-06 · r1751 — wave-14 batch B4: the rule-21/12 debt

- **The GemRB.log sink is a real stdio stream (S2-01).** Upstream opens `fopen(path,"wb")` and
  every `fwrite` lands at the file position, so `fflush` writes only the pending buffer
  (`Logging.cpp:98–118`, `Logger.cpp:48–60`). The port kept the whole session in one string and
  re-wrote the file on every message — O(n²) sync I/O and an unbounded retention. The sink now
  queues the pending chunks and flushes them through a new platform operation,
  `appendFileSync` (`core/System/VFS.js` + `MemoryFilesystem` + `platform-node` +
  `platform-web/save-filesystem`), so the file is written once at open and then appended.
  Deviation: `fwrite` is a libc call upstream, while the port's filesystem contract had only
  whole-file writes; the append is the thinnest seam that plays `FILE*`. A host without it logs
  the refusal and the bytes stay pending for the next flush (rule 12).
- **Every memo map outside the resource cache is bounded (S2-03).** `wrapped` (one `Table`
  wrapper per 2DA, 256) and the GUI family-probe cache (256) go through the new
  `rememberBounded`. Evicting a wrapper is safe because `peekTable` re-reads and re-parses on a
  miss: an eviction costs one read, never correctness — the same argument the resource cache's
  `remember` makes. Without the bound the wrapper map also defeated the parsed-table cap by
  keeping evicted tables reachable.
- **The `Rest|HealAll` loop's progress is the copies it casts (S3-01).** Upstream's
  `DirectlyCastSpell` spends one memorized copy per cast, which is what makes `HaveSpell` go
  false; the port trusted the injected cast seam to do that, so a `splspec.2da` row with a 0
  heal estimate could spin forever. The arm now counts the copies across the book's types (the
  same `CountSpells` the single-target branch reads) and stops there, logging when copies are
  still held (rule 12).
- **`fx_ac_vs_damage_type_modifier` reads the inventory unconditionally (S4-04).** As
  `FXOpcodes.cpp:983–991` does: the optional chains turned a stub target into a silent
  generic-AC bonus. The pin also records that the two-handed arm is _dead upstream_ — `SLOT_MELEE`
  is -1 (`Inventory.cpp:31`), so `slot > 0` never holds — rather than "fixing" it.
- **The two mandatory core globals are named when absent (S4-05).** `Time.defaultTicksPerSec`
  and `Game::GameTime` still fall back to 15 and 0, but `ticksPerSecond`/`coreGameTime` log once
  what that means (a missing clock makes tick damage fire every cycle). Nine sites in the
  FXOpcodes handlers now go through them.
- **`ScriptRuntime` declares the seams its bodies read (S6-03).** `gameData`, `displaymsg`,
  `hasFeedback`, `gameControl`, `timer` and `playDefaultSound` are constructor options with
  explicit fields, so a runtime built outside `boot.js` reads `null` instead of `undefined`.
  `fillCoreSeams` keeps its inventory at DEBUG: boot patches the late seams _after_
  construction, and a warning there would fire on every healthy boot — the bodies that actually
  drop behaviour log on their own (as `addXPCore` does since r1749).

## 2026-12-06 · r1752 — wave-14 batch B5 (part 1): the ARE writer's header and door sounds

- **The header layout is `PutHeader`'s, field by field (S3-03, S3-04).** `InfoPointsOffset`,
  `EntrancesOffset` and `VerticesOffset` are written unconditionally — upstream prints them
  without a count test (`AREImporter.cpp:1830,1832,1838`) while the counts keep
  `Count ? Offset : 0` where upstream has it. The `0xe4` RestHeader block likewise always exists:
  `RestHeader = headersize; headersize += 0xe4` runs before any count is known
  (`:1696–1697`) and `PutHeader` writes that offset straight through (`:1867–1868`); an area
  with no rest header gets the zero/`0xffffffff` block a fresh area carries. PST's automap fill
  is the one feature-gated field: an extra `0xffffffff` dword between RestHeader and the note
  table, which also shrinks the reserved tail from 56 to 52 bytes (`:1869–1874`). It is written
  only when the area has `AUTOMAP_INI`, because without the feature the note table follows
  RestHeader directly — an unconditional write would shift every later offset by four (the
  first attempt did exactly that and the trap table landed outside the file).
- **Door sounds are sanitised against the four door rows only (S3-06).** Upstream reverts a
  written `OpenSound` to empty only when it equals `defaultSounds[DEF_HOPEN]` or
  `[DEF_OPEN]`, and a `CloseSound` only for `DEF_HCLOSE`/`DEF_CLOSE` (`:1930–1941`). The port
  blanked any ref that appeared anywhere in defsound.2da, so a door whose sound was a legitimate
  non-door default lost it on save.
- **Pins.** `r1752-are-writer.test.js` covers the three laws directly (an empty area's offsets and
  rest block, the automap dword at header offset `0xc4` with the feature and `noteOffset` 0
  without it, and the door-sound pair). Two existing pins moved with the law: the ar0100
  round-trip now expects the always-written empty rest block, and the INFOPOINT_DIALOGS size
  assertion counts the extra `0xe4`.

## 2026-12-06 · r1753 — wave-14 batch B5 (part 2): the V9.1 body, PST flags, outline deviation

- **The V9.1 writer writes a V9.1 body (S3-02).** Three differences from V1.0, all read from
  `GetStoredFileSize`/`PutHeader`/`PutActors`: the header is 16 bytes longer
  (`headersize = static_cast<int>(map->version) + 0x11c`; `AREVersion::V9_1` is 16,
  `AREImporter.cpp:1690`) and those bytes hold OrigAreaDifficulty + 12 reserved (`:1825–1830`);
  an actor stub's tail is the SCR_AREA script + 120 reserved bytes instead of the alternate name
  - 96 (`:2272–2280`, mirrored on read at `:1090–1099`); and a door's flags are written through
    `FixIWD2DoorFlags(flags, true)` (`:1893–1896`) to undo the reader's `false` mapping
    (`:842–844`). The first attempt padded 100 bytes instead of 12 (`ByteWriter.pad` counts bytes,
    not a target offset) and the probe caught the header at 332 instead of 300.
- **PST's animation flags are remapped on load (S3-11).** `AdjustPSTFlags`
  (`AREImporter.cpp:1637–1676`) is a _different_ flag vocabulary, not a tweak — the source
  comment warns that mixing them "tends to break things (like stopping early, hiding under FoW)".
  With `AUTOMAP_INI` the parser clears everything, forces `A_ANI_SYNC`, keeps Active and maps
  PST's BLEND/NO_WALL bits to BlendBlack/NoWall, while the raw value stays in `originalFlags`
  because `PutAnimations` resaves `(originalFlags & ~Active) | (flags & Active)`
  (`:2300–2302`) — a merge the export side already had.
- **Two outlines stay guarded, and now say so (S3-05).** Upstream constructs a `Gem_Polygon` for
  any non-zero outline count, but the constructor asserts at least three vertices, a valid bbox
  and `BBox.h >= 1` (`Polygon.cpp:14–25`): malformed retail data would abort it. The port keeps
  the container/door and drops only the unusable outline — the same `{rasterize:false}`-style
  shape the WED reader took in r1741 — and both sites now carry the DEVIATION comment.
- **S3-10 is disproven, not fixed.** `PutTiles` writes `WriteDword(0)` for both tile index fields
  with the comment "can't write tiles, otherwise now we should write a tile index"
  (`AREImporter.cpp:2493–2506`), and `GetTile` reads the indices only to discard them
  (`:1415–1430`). The port's writer matches; the row moves to the archive marked `disproven`.

## 2026-12-06 · r1754 — wave-14 batch B6: the stale-cite and deviation-record drain

- **The opcode headers describe the real scope, and the ledger follows them (S4-06).** All three
  plugins registered every active `EffectDesc` row already (`FXOpcodes.cpp` 375, `IWDOpcodes.cpp`
  113, `PSTOpcodes.cpp` 25 — the wave-14 census §4.1 found 0 missing), but their headers still
  advertised "the first batch/slice" and "the remaining handlers land in subsequent slices", and
  the ledger percentages (99/99/80 %) measured the registered rows against _active names_ only.
  Left alone that reads as "almost done" while a third of each file is unmirrored. The labels now
  state both facts: registration completeness (375/375, 113/113, 25/25) and the whole-file ratio
  the percentage means (375/666, 113/224, 25/44 → 56 %, 50 %, 57 %). The realistic LOC-weighted
  progress figure moved 95.3 % → 91.4 % in the same regeneration: the honest number, not a
  regression. Pin: `r1754-wave14-b6.test.js` asserts each builder's table size and that every row
  carries a callable handler — dropping one `makeEffectDesc` line fails it (mutation-checked).
- **`NullSound` is a port, not a replacement (S2-08).** The `none` audio driver was ported
  (`CreatePlaybackSource`/`CreateStreamable`/`LoadSound` return the null handles, so every caller
  keeps upstream's accepts-and-drops contract) and pinned by `r1740-nullsound.test.js`, but the
  ledger row still said `kind: replaced` — the label was the only defect. It is now
  `kind: port · status: verified · 100 %`, so `port-files.md` and the module header agree with the
  code. No behaviour changed.
- **A short `SliceStream` records its deviation instead of claiming zero-fill is upstream (S2-11).**
  `SliceStream` `malloc`s `size` bytes and `Read`s what it can, so a short parent leaves the tail
  _uninitialized_ (`SlicedStream.cpp:86–95`); the old comment claimed upstream "stays zeroed". The
  port keeps its deterministic zero-fill — and now says DEVIATION out loud — plus the rule-12 log.
  Pin: `r1754-wave14-b6.test.js` (32-byte slice of an 8-byte parent → full-size zero body and the
  `SliceStream: 32 bytes at 0 are not available` line; a complete read stays silent).
- **`FindPath`'s scratch storage is cited where it lives (S3-07).** The `TODO(unverified)` is gone:
  the module-scope `searchState` is `PathFinder.cpp:100–131`, the per-search reuse
  (`open.clear()`/`reserve`/generation bump) is `:347–366`. Pin: two searches keep the same
  `isClosed`/`parents`/`distFromStart`/`genOf`/open-set objects and only bump `searchGen`, so a
  future "allocate per call" refactor fails instead of quietly re-introducing the clearing.
- **Three documentation-only rows (S3-08, S5-10, S6-08).** The ARE writer's block comment now
  describes what it writes (V1.0 + the V9.1 body, tiles/notes/variables/doors/traps/ambients/
  songs/rest header/explored bitmap, and the two tile-index fields left 0 exactly as `PutTiles`
  does), `DrawCursor`'s cite spans `WindowManager.cpp:499–529` with `assert(cur)` at `:520`, and
  the three `GameScript/{Objects,Actions,Triggers}.js` placeholders are redirect stubs that name
  their real home (`ScriptLinks.js` / `ActionLinks.js` / `StatTriggerLinks.js`). Behaviour for all
  three was already pinned (`r1752-are-writer.test.js`, the GUI cursor tests, the script-link
  tables); the defect was the text.

## 2026-12-06 · r1755 — wave-14 batch B6 (part 2): cites, the font atlas, GameControl, GUI records

- **Cite sweeps, verified against the checkout (S1-06, S1-07, S4-01).** Five `Actor.cpp`
  ranges were re-derived and each endpoint checked by name: `GetDexterityAC` `2365–2391`,
  `GetWisdomAC` `2394–2406`, `GetSkill` `10397–10419`, `RefreshPCStats` `3031–3156`,
  `GetArmorCode` `11751–11763`; the duplicate `getArmorCode` doc comment (whose second range
  started inside `HasPlayerClass`) is gone. `PCStatStruct.js`'s whole constant block was 4–7
  lines early: `SetQuickItemSlot` `33–39`, `InitQuickSlot` `41–128`, `GetSlotAndIndex`
  `131–168`, `GetHeaderForSlot` `172–182`, `RegisterFavourite` `225–236`, `GetStateString`
  `238–248`, `EnableState` `250–262`, `DisableState` `264–272`, `RegisterFavorite` `192–223`.
  `Spellbook.js`'s header block now cites `Spellbook.h:27,30,32–37,39–46,48–54,56,58–70,72`
  (and the structs `74–78`, `80–83`), with the IWD2 count moved under its enum, as upstream.
- **The font atlas note was wrong; the blit now adds `glyph.pos` (S5-05).** Upstream's
  `BlitGlyphToCanvas` starts from `p + glyph.pos` (`Font.cpp:30`), and `AddGlyph` passes
  `p.y = (pos.y < 0) ? -pos.y : 0` (`:99`) while mapping
  `Region(pageXPos, (pos.y < 0) ? 0 : pos.y, …)` (`:100`) — so the mapped row and the blitted
  row agree for both signs. The r1745 claim that upstream's two rows disagree is disproved; the
  port gained the `+ glyph.pos` origin and maps `pos.y` like upstream. The one remaining
  difference is documented in place: the negative-origin clip advances by `glyph.pitch` rows
  where upstream advances `-blitPoint.y * size.w` bytes (`:33`, `:40`), identical while
  `pitch == size.w` (true for every glyph source the engine builds) and unreachable from
  `AddGlyph` because `p` compensates `pos`. Pins: `r1755-wave14-b6b.test.js`.
- **`StringSizeWidth`'s advance is an `ieWord` (S5-12).** `chrW -= GetKerningOffset(...)`
  (`Font.cpp:551–555`) is a 16-bit unsigned subtraction, so a glyph narrower than its left
  kerning wraps to ~65532 instead of going negative — `stringSize` already kept the `& 0xffff`
  (`Font.js:377`); the single-line width now does too. Pin: a 1 px glyph with 5 px kerning
  advances 65532.
- **`BAMImporter.getPalette` uses the C++ default format arguments (S5-06).**
  `PixelFormat::Paletted8Bit(palette)` (`BAMImporter.cpp:286`) is `(false, 0)`, not the frame
  path's `(true, CompressedColorIndex)` (`:170`). Pin: `bam.test.js` asserts
  `format.HasColorKey === false` and `ColorKey === 0`.
- **`EdgeScrollOffset` comes from the config, and the click lookup stops inventing an argument
  (S5-08, S5-09).** `GameControl.cpp:1683` reads `core->config.EdgeScrollOffset`
  (`InterfaceConfig.h:81` default 5); `boot.js` now supplies it, and a hand-built control falls
  back to the `CoreSettings` default instead of 0 — with 0, `mask.expandAllSides(-0)` left the
  mask equal to the frame and `OnGlobalMouseMove` could never set a scroll vector.
  `PerformSelectedAction` passes `GetActor(p, flags)` only (`GameControl.cpp:2355`,
  `Map.cpp:1922`); the third argument that kept the hover self-filter (`:1334–1336`) on the
  click path is removed — it was an invented behaviour (rule 11), and upstream deliberately lets
  a click land on the main selected actor. Pins: `r1755-wave14-b6b.test.js` (the ctor fallback,
  a real border scroll, and the two-argument call).
- **`StringSizeWidth`/`BlitGlyph` pins bite on the old code** — both were mutation-checked
  (`p`-only origin, `segment.y = top`, no `& 0xffff`, two-argument `getActorAt` removed).
- **GUISTORE's InfoWindow deletes control 9 (S6-05).** `GUISTORE.py:1577–1579` removes the
  empty button for BG2/EE and IWD2 (`Window.DeleteControl(9)`); the port only hid it, leaving a
  control that still takes focus/hotkey/mouse dispatch. `infoWindow` is now exported
  (`openStoreInfoWindow`) because a Python module function is part of that module's surface; the
  pin drives the real window and asserts both branches.
- **`housekeeping` walks the live set (S2-12).** `Playback.cpp:211–220` erases from
  `activeSources` while walking it; the port copied the set (`[...activeSources]`) on every play
  cycle. A `Set` iterator tolerates deleting the current element, so the copy is gone. Pin: a
  source added mid-sweep is visited (a snapshot would miss it).
- **The `hasinnateability` pin now supplies a differing object (S6-06).** `GameScript.cpp:187`
  binds the name to `HaveSpell`, which reads the Sender; `Triggers.cpp:1260`'s object-resolving
  `HasInnateAbility` is never registered. The pin asserts both directions with a trigger object
  pointing at another actor, so a regression to the object-resolving body fails.
- **Two records (S4-08, S6-04).** `EffectQueueFactory.js` is a deliberate port addition: a leaf
  module both `Spell.js` and `EffectQueue.js` can import, because the direct edge closes a
  module cycle that made `Selectable extends Scriptable` evaluate before `Scriptable`
  (r1686 W10-FXA-10). And `GUIJRNL`'s note edit/delete implement two TODOs that upstream's own
  Python leaves open (`GUIJRNL.py:124–142` passes no strref; `:220–222` says the edit flow is
  "too annoying to implement"), backed by the port-only `updateJournalNote`
  (`GUIScript.js:2024`) which writes through the engine's journal API — recorded here as a
  documented extension of the GUI script layer, not an engine mechanism.

## 2026-12-06 · r1756 — wave-14 batch B8 (part 1): the PST armour pool, feat gates, overlay blend

- **The PST `spwi102` armour pool is ported (S1-08).** `ModifyDamage` now runs upstream's
  pseudo-soak between the guardian-mantle block and the weapon-enchantment read
  (`Actor.cpp:7742–7751`): with `pstflags` and a live `ACVsDamageTypeModifier` whose source is
  `spwi102`, `DecreaseParam3OfEffect(ref, damage, -1)` consumes the pool; a non-zero remainder
  means the pool is exhausted, so every effect of the spell is removed and `ModifyDamage`
  returns with the damage **unchanged** — upstream throws the remainder away
  (`decreaseParam3OfEffect`'s result is used as a boolean only), a quirk the pin keeps. The
  resref removal is `EffectQueue.removeAllEffectsOfSpell` (`EffectQueue.cpp:1421–1471`); its
  second half — re-applying the inverse of each instant/permanent `EFFECT_SPECIAL_UNDO` feature
  so a clab's permanent stat mods are undone (`:1432–1469`) — is **not** ported yet and is
  documented in place: no live port path calls that overload, while the PST pool needs exactly
  the first half. The scope note that claimed the IWD2 ironskin branch was unmodelled (it has
  been ported since r1045, `:7789–7796`) is corrected.
- **`DecreaseParam3OfEffect`'s `Parameter2` match is an ieDword compare.** The PST block passes
  `-1`, which is `0xffffffff` in the stored field; a strict JS `!==` never matched it, so the
  pool silently never consumed. It now compares `>>> 0`, like the C++.
- **Boolean feat gates use `HasFeat` (S1-09).** Six sites (`SubvocalCasting`,
  `CombatCasting`, `BlindFight`, `WeaponFinesse`, `PreciseShot`, `StrongBack`) called
  `getFeat()`, whose `GetFeat` law answers the _mapped stat_ — 0 for a feat mapped to a stat
  that happens to be 0, and `-1` (truthy) for an out-of-range index. `HasFeat` is the bitfield
  (`Actor.cpp:10442–10452`), so the gates now ask for the bit. `ArmoredArcana` and
  `ArmourProficiency` keep `GetFeat` because upstream compares its numeric answer
  (`:2354`, `:11389`). Pin: `r1756-wave14-b8.test.js` maps `StrongBack` onto a 0-valued stat
  and asserts the encumbrance bonus still applies.
- **The overlay blend is feature-gated, and the decision is a pure projection (S5-11).**
  `TileOverlay::DrawOverlay` draws the water with `HALFTRANS` only under
  `LAYERED_WATER_TILES` and then blends the tile's _secondary_ animation over it; without the
  feature the water is opaque and the _base_ animation is the mask (`TileOverlay.cpp:74–92`).
  `AreaView` hard-coded 0.5 and always used the secondary index. The branch now lives in
  `overlayCellBlend(layeredWater, cell, indices)` — a pure function the bake calls — so both
  arms are pinnable without a baked surface (`r1756-wave14-b8.test.js`).
- **The `AreaView` host bake is the recorded interim seam (S5-13).** `core/Video/AreaView.js`
  bakes floor + overlay layers into one `RgbaSurface` for the web host instead of driving
  `Map::DrawMap`/`TileOverlay`'s per-frame blits, and 27 test files consume it. It is the
  documented form of the rule-13 problem: the target is the ported `Map.drawMap` →
  `TileOverlay::Draw` path drawing through the video seam, with `AreaView`'s straight-line bake
  deleted in the same commit that switches the host over. Until then it stays an engine-owned
  projector (no host code inside), it keeps citing the oracle at every law it re-implements
  (overlay gating above, tile-order rules in `renderOrder`), and it must not grow new
  behaviour that `Map`/`TileOverlay` does not have. Its removal is tracked by S5-13's
  follow-up, not by a new row: switching the host to the ported raster is the milestone.

### r1756 addendum — the movie loop's `SwapBuffers(0)` (S2-10)

`MoviePlayer::Play`'s loop condition is `SwapBuffers(0) == GEM_OK` (`MoviePlayer.cpp:91`), and `0` is
the "refresh cap" argument (`Video.cpp:121–140` → `GetVirtualRefreshCap`) — not the seam's default
30, which is what `this.services.swapBuffers?.()` silently passed, capping every movie at 30 fps.
It also trusted an absent seam: `undefined !== false` counted as success, so a codec that never
ends spun forever (rule 21). The loop now goes through `swapMovieBuffer()`: it calls the video
seam's `swapBuffers(0)` and, when the seam has no `swapBuffers`, logs once and returns false. The
seam lives on `services.video` like the buffers the same loop pushes (`drawingBuffer`,
`subtitleBuffer`); the movie tests that stubbed a top-level `services.swapBuffers` moved with it.

## 2026-12-06 · r1757 — wave-14 batch B8 (part 3): the last four rows

- **`Main`'s own `time` is the tick stamp (S2-05).** `mainLoopFrame` writes its `:1052` sample
  into the driver's `frameClock.lastGameUpdate` when the gate fires (`Interface.cpp:1060`), and
  boot's two loops (`updatePregameLoop`/`updateGameLoop`) no longer re-read the clock after the
  frame. A driver that re-sampled measured the next gate from a later instant, so a tick could
  slide a frame whenever the second read crossed a boundary. Pins: the stamp is that frame's
  value under a per-frame-constant clock, no read happens after the loop, and a frozen frame
  leaves the stamp alone.
- **The custom font directory is a search source (S2-06).** `initializeSearchPath` mounts
  `config.CustomFontPath` as `"CustomFonts"`, last and lowest priority, with a plain
  `DirectoryImporter` (`Interface.cpp:424–425`, "Purposely add the font directory last since we
  will only ever need it at engine load time"). A TTF the game names but only the system ships
  now resolves.
- **The 8-bit channel split is a recorded deviation (S2-09).** Upstream's
  `ReadSamplesIntoChannels` copies RAW bytes (`WAVReader.cpp:81–110`) and then asks OpenAL for
  16-bit samples anyway (`OpenALAudio.cpp:617–625`) — an 8-bit WAV is reinterpreted, which is
  its own defect. The port decodes through `ReadSamples` (`:57–76`), keeps upstream's chunk
  geometry and doubled accounting, and now says DEVIATION at the site. Pins cover both depths
  (8-bit decoded values, 16-bit byte-identical).
- **S4-07 is disproven, not fixed.** "65 of 498 registered names never named in a test" is a
  coverage metric, not a behaviour that can break. The laws behind it are already pinned:
  `r1754-wave14-b6.test.js` counts each plugin's registrations and requires a callable handler
  per row, and `r1514-iwdopcodes-registration.test.js` binds real names through
  `OpcodeRegistry.init` over an effects.ids table. Writing 498 per-name tests would add no law;
  the row moves to the archive marked `disproven` with that reasoning (rule 18 keeps the record).
- **Wave-14 is drained: 61 of 61 rows.** 59 fixed, 2 disproven (`S3-10`, `S4-07`). Every batch
  landed with its own pinned tests, a dated entry here, and the row moved to
  `found-issues-archive.md` with fix, test and commit.
