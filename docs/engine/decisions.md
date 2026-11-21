# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) and
[2026-11-20 action and level parity](archive/decisions-2026-11-20-action-and-level-parity.md) preserve the earlier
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

## 2026-11-21 — CHU slider sprites and step geometry

- Sliders bind their MOS track and both BAM knob sprites from cycle zero.
  The imported position is signed, and a missing knob leaves the track
  visible (`CHUImporter.cpp:167–203`, `DataStream.cpp:76–81`).
- Window previews draw backgrounds through the shared View pass, followed
  by the knob at its authored origin plus the step offset. Headless tests
  cover the two knob states, point selection, and shipped EE options
  resources (`View.cpp:204–235`, `Slider.cpp:22–81`).

## 2026-11-21 — CHU scrollbar sprites and vertical movement

- Scrollbars inherit Control's bounded value and draw the authored BAM
  cycle in the window preview. Zero or negative thumb travel is treated as
  zero. Dragging keeps the grab offset local, addressing GemRB's shared
  sprite mutation FIXME (`Control.cpp:119–145`, `ScrollBar.cpp:37–239`,
  `ScrollBar.h:70–83`).
- CHU binds an already-created text area or scrollbar by the reference's
  low word and preserves the original dword for inspection. The regular
  font at `0x0e` determines the line step. IESDP's CHU V1 table reverses the
  names of the two font fields. GemRB and NearInfinity agree on their
  order (`CHUImporter.cpp:258–289,337–373`, `TextArea.cpp:520–523,652–678`,
  NearInfinity: `src/org/infinity/resource/chu/Control.java:214–222`).
- The static preview keeps the linked controls at their authored window
  positions. ScrollView will own the bar and scroll the text content when
  its content view is ported (`ScrollView.cpp:111–147,179–217`).

## 2026-11-21 — ScrollView content and TextArea ownership

- A CHU TextArea expands to contain its authored scrollbar, updates its
  margins, and reparents the bar into its ScrollView. The importer attaches
  both controls to the window before linking so it can convert their
  coordinates. The scroll view sets the range from the measured overflow
  and hides the bar when the content fits (`TextArea.cpp:652–678`,
  `CHUImporter.cpp:258–289,337–373`, `ScrollView.cpp:111–217`).
- Content scrolling moves the view origin and keeps the bar's value in
  sync. Window-relative drawing and clipping preserve the authored bar
  location after reparenting. The preview remains static while text layout
  and event dispatch are pending (`ScrollView.cpp:65–84,209–217,236–258,308–391`,
  `View.cpp:194–201,319–338`).
- Missing bars are left empty until the shared `SBGLOB` window template
  is available. JavaScript detaches a replaced bar and clears its action
  so callers can reuse it (`ScrollView.cpp:111–147`, `Control.cpp:44–55`).

## 2026-11-21 — Plain TextArea measurement and BAM font lookup

- TextArea feeds its measured text height into ScrollView. It uses
  Font's bounded word measurement and reflows at the content width minus
  the authored margins. Replacing text resets the origin before measuring
  the new content (`Font.cpp:539–665`, `TextContainer.cpp:81–210,556–615`,
  `TextArea.cpp:288–309,381–389,730–750`). The initial port covers
  one plain font. Markup, drop caps, and editable text require the remaining
  TextContainer span and cursor behavior.
- BAM fonts now use cached animation factories for frame lookup, baseline,
  line height, and glyph aliasing. State icon anchor corrections affect the
  glyph only. The loader keeps RGBA glyph buffers for the existing preview
  label projection (`BAMFontManager.cpp:34–100`).
- The preview resolves the authored BAM font during CHU window creation.
  Text content layout is ready for a browser text-area projection and for
  porting the records script's stat overview (`GUIScripts/GUIREC.py:81–86,256–277`).

## 2026-11-21 — Interactive CHU scrolling and record text

- Window dispatches local hits, wheel events, and tracked drags. The web
  preview converts DOM pointer coordinates and captures the primary pointer
  so a scrollbar keeps receiving motion and releases outside the window.
  Capture loss and preview close also reset the control (`Window.cpp:361–419,540–611`,
  `View.cpp:662–684,749–770`, `EventMgr.h:250`, `ScrollBar.h:61`).
- The JS records script adds lore, saves, and resistances to the authored
  TextArea. Other stat sections, markup, and record button actions still
  need ports. The preview rebuilds from the selected actor on open
  (`GUIScripts/GUIREC.py:81–86,447–453,516–531,578–635`).
- Text rows are DOM elements positioned by the engine's layout and scroll
  origin. They use the CHU foreground RGB and a system serif font. Canvas
  remains the projection for existing window art and scrollbar sprites
  (`CHUImporter.cpp:271–281`, `TextContainer.cpp:293–346`).

## 2026-11-21 — Keyboard focus in CHU previews

- The engine now routes keys through window-local hotkeys and the focused
  view or its event proxy, with Escape closing the window and Enter
  invoking a bound default control action. EventMgr owns the shared key
  codes. Window's root scroll container is still pending
  (`Window.cpp:293–314,463–483,629–695`, `View.cpp:67–74,686–699`,
  `Control.cpp:70–93,326–333`, `EventMgr.h:31–58`).
- A focused plain text area scrolls by ten pixels. Its scrollbar uses the
  font line step and ignores arrow input during a pointer gesture
  (`TextArea.cpp:739–746`, `ScrollView.cpp:294–299,354–379`,
  `ScrollBar.cpp:241–262`). The browser supplies native Tab focus targets
  for text areas and bars, forwards keyboard events to the CHU Window,
  and restores canvas focus on close.

## 2026-11-21 — Scrollable window roots and the BG2 scrollbar template

- Window now inherits ScrollView. Its direct view children are the content
  view and any root bar. Runtime CHU control lookup uses Window's control
  collection, which includes authored bars reparented under TextArea.
  Ancestor notifications track ownership, focus, and captured pointers
  when a subtree moves (`Window.cpp:18–29,79–119`, `View.cpp:419–488`).
- Window scrolls at the root on wheel input and on arrows left unhandled
  by its focused control. Drawing leaves the backdrop and root bar fixed.
  The preview recomputes the ancestor content clips for DOM text and
  scrollbar hit targets (`Window.cpp:540–566,673–695`, `ScrollView.cpp:65–84`).
- The BG2 preview supplies cached `GUISCRCW` sprites for the shared bar
  template. Window and TextArea receive their own copies. A CHU-authored
  scrollbar takes the place of the TextArea copy (`GUIScripts/Main.py:44–50`,
  `GUIScripts/GUIClasses.py:15–41`, `GUIScript.cpp:2021–2042`,
  `ScrollView.cpp:111–147`, `TextArea.cpp:214–235,652–678`).

## 2026-11-21 — CRE import fills the actor's own inventory; seam cleanup

- CREImporter no longer replaces the actor's inventory. ReadInventory (CREImporter.cpp:1088–1145)
  now sizes the Actor's own constructor-made creature inventory (Actor.cpp:267–270) to 38+1 slots.
  The actor is built with the same import services, so behaviour is unchanged.
- With every actor owning an inventory, the `actor.inventory ?? services.inventory` fallbacks are
  removed. They were in Actor (7 sites), Game.checkExpiry, StatTriggerLinks.invOf,
  GSUtils.numItemsCore, ActionLinks and the FXOpcodes handlers.
- The constructor's injected `services.inventory` remains the only headless-test stand-in.
- The gsutils-cores case that pinned the removed fallback is dropped.
- `Video/Pixels.js` was reformatted, formatter only, so `npm run check` has no errors.

## 2026-11-21 — Actor::Panic ported; PanicMode values fixed

- `Actor.panic` was an unset `services.panic` hook, so morale breaks, turn undead and the panic
  action did nothing. It is now Actor::Panic (Actor.cpp:4040–4090):
  - the already-panicked guard (action ids 184/85/124/29);
  - party deselect;
  - MoraleBerserk+mode-1 feedback and the Panic verbal;
  - RunAway degrading to RandomWalk without an actor attacker;
  - RunAwayFromNoInterrupt (RunAwayFrom under IWD_MAP_DIMENSIONS), RandomWalk or Berserk;
  - STATE_PANIC, or IE_CHECKFORBERSERK=3 for Berserk;
  - ReleaseCurrentAction + AddActionInFront.
- Actors now get the global GenerateAction/GenerateActionDirect from the script compiler.
- Added `PanicMode` (Actor.h:93–98: None, Berserk, RunAway, RandomWalk). Turn's two calls passed
  `1 /* RunAway */`, which is Berserk upstream. They now pass `PanicMode.RunAway` (Actor.cpp:5422,
  5451).
- Demo check on AR0703: panicking an NPC from a PC queues action 184 and sets STATE_PANIC.

## 2026-11-21 — ResetCommentTime from Rest/WalkTo; real CFGCache.boredTimeout

- `Actor.rest` and `Actor.walkTo` called an unset `services.resetCommentTime` hook. They now call
  the ported ResetCommentTime (Actor.cpp:11359–11368, called from Rest :9878 and WalkTo :8321).
- ResetCommentTime read `services.boredTimeout ?? 0`, so it always took the "no timeout" branch and
  zeroed party boredom. It now reads the ported `CFGCache.boredTimeout` (default 3000, "Bored
  Timeout" in UpdateActorConfig, :98, 1583).
- Tests now set CFGCache explicitly.

## 2026-11-21 — Actors use the engine DisplayMessage; backstab feedback; token writes

- Actors had a three-method `displaymsg` facade, so GetStringReference, DisplayConstantString and
  DisplayConstantStringValue were unset hooks. Boot now gives actors the engine's DisplayMessage
  (the one the script runtime already uses), and the facade is removed.
- Backstab/sneak-attack feedback (Actor.cpp:9764, 9784–9813) now goes through it. That includes
  ieStrRef::TOB_SEPTUPLE for ×7 and up, which was an unset `tobSeptuple` hook.
- The multiplier line passed a TLK strref number to a text sink. It now uses
  `displayStringNameRef`, the ieStrRef overload of DisplayStringName (DisplayMessage.cpp:343–348,
  364–367), with STRING_FLAGS::SOUND.
- `DisplayMessage.displayStringName` gains the GUIColors overload (:369–372). Callers passed
  GUIColors values, which the facade had hidden; through the real object they threw on
  `color.packed`.
- The damage feedback tokens and LEVELDIF went through an unset `setTokenAsString` hook. They now
  write the token dictionary directly, like SetTokenAsString (Interface.h:747–750).
- Demo check on AR0703: BackstabDouble resolves to TLK 16471 through strings.2da.
- The ledger JSON files are reformatted, with data unchanged, so `npm run check` has no errors.

## 2026-11-21 — Turn Undead sees and judges alignment; touch rolls; SeeAnyOne range

- `Actor.turn` began with `if (!services.canSee?.(…)) return`. That hook was never set, so Turn
  Undead and the paladin/evil-cleric branch never did anything.
- It now calls the ported GSUtils `canSee` (CanSee, Actor.cpp:5399) and StatTriggerLinks
  `idAlignment(cleric, AL_EVIL)` (GameScript::ID_Alignment, :5404). The alignment check was an unset
  `idAlignment`/`alEvil` hook pair.
- Demo check on AR0703: the party cleric at turn level 20 records TurnedBy on an undead and destroys
  a level-1 one.
- The touch roll (Actor.cpp:11890) now uses `this.isReverseToHit()` instead of an unset hook.
  Without the hook it always took the non-reversed branch.
- SeeAnyOne's seen-by check (:7560, :8320) now calls Core `withinRange` instead of an unset hook.
- Tests: the TurnedBy test's map now supplies line of sight and the cleric has a real evil
  alignment, instead of `canSee`/`idAlignment` stubs. A new test pins "no line of sight, no
  turning".

## 2026-11-21 — InvalidSpellTarget, one GetSpellDistance, HasSource case, CreateDerivedStats bonus spells

- `Actor.invalidSpellTarget(spellnum, caster, range)` (Actor.cpp:11262–11278) got the spell from an
  unset `resolveSpellName` hook and the range from an unset `getSpellDistance` hook. The spell was
  always "" and the distance always 0, so any ranged check failed. It now uses Spell.js
  `resolveSpellNameFromNumber` (GSUtils.cpp:167–177) and `getSpellDistance`.
- GetSpellDistance (GSUtils.cpp:2019–2046) was implemented twice, in Spell.js and ActionLinks.js.
  - Spell.js keeps the single implementation and gains upstream's "Spell couldn't be found" error
    log.
  - The ActionLinks export is now a delegate that turns the runtime's point or null into a Point.
- `EffectQueue.hasSource` compared SourceRef with `!==`. Upstream ResRef != is case-insensitive
  (EffectQueue.cpp:2108–2118, ie_types.h:104).
- `createDerivedStats` called `services.addBonusSpells`. That is unset; the default lives on
  `svc()`, which RefreshEffects already uses. So AddBonusSpells (Actor.cpp:6209) never ran there.

## 2026-11-21 — Gold feedback and tracking feedback through DisplayMessage

- `Game.addGold` raised an unset `goldFeedback` hook. It now shows HCStrings.GotGold or LostGold in
  GUIColors.GOLD through displaymsg (Game.cpp:1414–1427), with the clamped delta.
- `Map.displayTrackString` (Map.cpp:3406–3431) used unset `displayConstantStringName`, `setToken`
  and `displayStringName` hooks. It now:
  - shows TrackingFailed or Tracking in LIGHTGREY;
  - writes `<CREATURE>` into the token dictionary;
  - shows the raw tracking strref through DisplayStringName(ieStrRef).
- Boot hands maps the token dictionary and getString.
- Skipped: `Map.getItemByDialog` is PST-only (Morte's head, dmhead/mertwyn) and stays a stub.

## 2026-11-21 — ExecuteScript calls OverrideActions/IdleActions on the actor

- `Scriptable.executeScript` reached `act->OverrideActions()` and `act->IdleActions(...)`
  (Scriptable.cpp:340, 367) through `services` hooks.
  - `idleActions` was never provided, so Actor::IdleActions did not run. That covers the
    combat/cutscene comment-timer resets, existence sounds and the idle head-turn stance.
  - `overrideActions` only worked because the Actor constructor wrote it into the shared services
    object.
- Both are now direct method calls on the actor, and the constructor no longer writes into the
  services object.
- `panicMode` is declared as in Actor.h:511. Upstream never assigns it, so IdleActions' panic guard
  always passes.
- The script-tick test now overrides the instance methods instead of passing services.

## 2026-11-21 — Autopause, GetRandomEnemySeen, ActorSpottedByPlayer

- Autopause was fully inert:
  - actors had `autopause: () => {}`;
  - their flag constants (`autopauseDead` …) were unset;
  - the script runtime and maps had no hook.
- Ported Interface::Autopause (Interface.cpp:4076–4101) once in boot and gave it to actors, the
  script runtime and maps:
  - it checks the "Auto Pause State" bit and calls SetPause(On, PF_QUIET);
  - it shows ApUnusable+flag in red;
  - with "Auto Pause Center" it centres on the target and selects it.
- The AUTOPAUSE enum (Interface.h:170–182) now lives in Interface.js. Callers pass AUTOPAUSE.X
  instead of service constants.
- Demo check: "Auto-Paused: Enemy Sighted" appears only with the ENEMY bit set.
- Map.getRandomEnemySeen (Map.cpp:417–438) used an unset `getGroup` hook, so every origin counted as
  neutral and it returned null. That made the Static Charge opcode always dissipate. It now uses
  GSUtils `getGroup` (GSUtils.cpp:1920–1929) and the engine `RAND` instead of Math.random.
- Map.generateQueues called an unset `actorSpottedByPlayer` hook. It now calls the ported
  Map.actorSpottedByPlayer (Map.cpp:1684–1698, the bestiary).

## 2026-11-21 — Actor constants and InitActorTables tables that were unset services

A live check found 84 values that Actor reads from `this.services` that were undefined in the real
game. Fixed in this pass:

- **Upstream constants, now module constants.**
  - DR_IMMUNE already existed, but a local `services.drImmune ?? -1` shadowed it, so the immunity
    branches never matched.
  - WEAPON_BYPASS (Actor.h:254), FX_TARGET.PRESET, and IE.SEX_SUMMON/EA_CONTROLLED. Because of
    the last two, a controlled summon's kills never granted XP (Actor.cpp:5596).
  - Turn's ControlCreature/ControlUndead2 effect refs (:233, 238). They were undefined, so an evil
    cleric's turn would create an Effect with `Opcode: undefined`.
- **core->Time.** round_sec, round_size, hour_size and day_size now come from the game's TimeStruct
  (BG2 table when headless).
  - Corpses had `removalTime = now + 0` instead of a day (:5913).
  - The fatigue clock assumed a 300-tick hour instead of 4500 (:3185).
- **The clskills.2da/clswpbon.2da pass of InitActorTables** (:1676–1768) is ported as
  `loadClassSkills`: isclass, TURNLEVEL, BOOKTYPE, CASTING/SPLTYPE (3ed only) and ZERO_SKILL_THAC0.
  - CreateDerivedStatsBG's turn-undead level (:10485–10495) was 0 for every class. The demo cleric
    at level 7 now gets 7.
  - The non-proficiency penalty was 0 (:6877).
  - The monk AC check indexed isclass[10], which is ISSORCERER; ISMONK is 7.
- **Other tables.**
  - `xpCap` from initActorTables is now handed to actors.
  - ReadModalStates (:1634–1652) loads modal.2da: BARDSONG, FINDTRAP, SNEAK and TURN with their AoE
    flags. Bard song previously had no spell.
  - lvlmodwm.2da wild-magic modifiers (:2134–2148), as written upstream, including reading the
    default value past the last row.
- **Remaining unset reads** are IWD2/PST/HOW-only (feats, booksiwd2, csound, PST strings, dmginfo
  detail feedback), audio, or have exact upstream defaults inline.

## 2026-11-21 — Fatigue, weapon-slot and portrait-icon constants

- UpdateFatigue passed an unset `statConFatigue` as the hpconbon column. GetConstitutionBonus then
  returned undefined, and the `>=` compare zeroed IE_FATIGUE on every check. It now uses
  STAT_CON_FATIGUE 4 (Interface.h:208; Actor.cpp:3194–3205).
- The weapon test passed `slotWeapon ?? 1` (SLOT_HELM) to CheckItemType. It now passes
  SLOT_WEAPON 256 (Inventory.h:48).
- The quiver check compared with an unset `slotEffectMissile`. It now uses SLOT_EFFECT_MISSILE 5
  (Interface.h:225).
- Portrait icons PI::DRUNK, PI::FATIGUE and PI::PROJIMAGE (opcode_params.h:210+) came from unset
  services and so were never shown.

## 2026-11-21 — Action bar rows, DefaultButtons and the static CFGCache fields

- InitButtons read unset `guibTDefaults`/`otherGUIButtons`, so every PC's QSlots stayed at the
  uninitialized 0xff marker.
- Now ported:
  - The qslots.2da/qslot2.2da pass of InitActorTables (Actor.cpp:1837–1864), as
    `loadActionButtonTables`.
  - The static `DefaultButtons` row (:166–168).
  - `GUIBT_COUNT = MAX_QSLOTS + 3`; the old code used `services.guibTCount ?? 32`.
- Demo check on AR0703, against qslots.2da: the fighter gets weapons 1–4 + Defend, the mage quick
  spells + Cast, and the cleric Turn + quick spells.
- `setFistStat` and `setDefaultActions` wrote into the memoised per-instance `svc()` object. They now
  write GemRB's static CFGCache (`fistStat` default IE_CLASS, `qSlotTranslation`, Actor.cpp:110–114)
  and the static DefaultButtons.
- SetupFist's `getBase(svc().fistStat)` used to read `BaseStats[undefined]`.
- Tests are rewritten for the static model and restore the shared state afterwards.

## 2026-11-21 — FX handler context: cutscene mode, spell-ability die, monk level

- `buildFxOpcodes` fills its `ctx` with fallbacks, and boot's `fxctx` never overrode three of them,
  so the live game ran on constants:
  - `inCutSceneMode: () => false`. The six upstream `core->InCutSceneMode()` checks (FXOpcodes.cpp:1499,
    2402, 4097, 5324, 6083, 6727) never fired. They include MovementRateModifier's cutscene no-op and
    the kill opcode's no-XP-in-cutscenes rule. Now `gameControl.inCutSceneMode()`.
  - `getSpellAbilityDie: () => 6`. Now `gamedata->GetSpellAbilityDie` (:1532, 2347, 2369).
  - `getMonkLevel: () => 0`. Diamond Soul now reads `target->GetMonkLevel()` (:5177).
- Checked live and fine: the Map/Game/Scriptable/Inventory constant service reads. They are
  test-only overrides with upstream fallbacks (RAND, MISC07, RandomFlip default, the documented
  cover-anims product call), or audio/video seams.

## 2026-11-21 — Op 17 special heals and resurrect bit; Seven Eyes spellbook removal

- `fx_current_hp_modifier`'s special heal types went through an unset `ctx.getSpecialHealAmount`,
  so they healed 0:
  - lay on hands (IE_LAYONHANDSAMOUNT);
  - wholeness of body (monk level ×2);
  - Lathander's renewal (cleric level ×2).
    GetSpecialHealAmount (FXOpcodes.cpp:1592–1607) is now ported.
- The 0x10000 resurrect bit went through an unset `ctx.resurrect`. It now calls the already-ported
  `resurrectCore` (Resurrect, :942–953, :1613).
- The Seven Eyes preludes went through an unset `ctx.spellbookRemoveSpell` and so never removed the
  eye spell. They now call `target.spellbook.removeSpell(SevenEyes[…])` (:1161, 1424, 1878, 1930).
- The unused fallbacks `resurrect`, `getSpecialHealAmount` and `spellbookRemoveSpell` are dropped
  from `buildFxOpcodes`.

## 2026-11-21 — Spellbook bonus spells and NoClone through gamedata; script runtime audit

- `Spellbook.bonusSpells` read an unset `services.getBonusSpells`, so priests never got
  Wisdom-based bonus slots. `copyFrom`'s NoClone check read an unset `getSpecialSpell`. Both now
  call `gameData` as upstream does: gamedata->GetBonusSpells (Spellbook.cpp:662) and
  GetSpecialSpell (:80).
- Demo check on AR0703: the level-7, WIS 17 cleric goes from 3/3/2/1 priest slots to 5/5/3/1
  (mxsplwis +2/+2/+1).
- Audited the script runtime live. Every optional `runtime.X?.()` hook used by
  ActionLinks/Triggers/GSUtils is provided except GUIScript, music, movie and debug seams
  (OpenTravelWindow, SetNextScript("QuitGame"), playlists, PlayMovie, the PST bestiary). Those
  belong to the GUI milestone.
- Not changed: `FindSpellType` is IWD2-only (CREImporter, Spellbook.cpp:476).
- GameData.modifyColor, used by the SetTextColor action (Actions.cpp:3757–3763), named the color
  through an unset `getColorName` hook. Every override was stored under "". Boot now gives it
  displaymsg.getColorName (GameData.cpp:573–576), and the demo check shows no "" key.
- GameData.getFactoryResource's hook has no callers (maps use the cache's BAM factory directly).
- Projectile.addTrail (Projectile.cpp:650–680) asked an unset `services.getVEFObject`, so no
  projectile trail ever spawned. Projectile services now forward to GameData.getVEFObject (:652).
  Demo check: a trail VVC spawns, with duration 12. The Projectile's own optional calls
  (setupWall, getSmokeAnim, setFrames, …) all resolve to existing methods.

## 2026-11-21 — WindowManager routes CHU preview input

- EventMgr forwards preview keys and mouse events to WindowManager. The
  manager picks the focused or hit window, honors modal and disabled
  barriers, and keeps the original press window through motion and final
  release. It converts screen points before dispatching to each window
  (`WindowManager.cpp:334–474`, `Window.cpp:326–339,388–399`).
- Relative ordering uses the requested neighbor. Closing or moving a
  tracked window out of the front position clears its capture
  (`WindowManager.cpp:196–239,260–298`). The world still uses its existing
  GameControl input path.

## 2026-11-21 — CHU Records Information action

- The Records Information button now opens the authored `GUIREC` window 4.
  Its labels read live PCStats, the party totals, the class tables, and TLK
  time and favorite names. Done and Escape return to Records
  (`GUIScripts/GUIREC.py:31–74,666–769`, `GUIScripts/GUICommon.py:263–431,682–722`).
- The CHU preview projects the modal captions and accessible buttons as
  DOM text over a canvas in the same layer, above the interim HUD and combat
  log. Mouse down changes the BAM state and a
  tracked primary release dispatches the default action. Lost capture
  clears the press. Biography is disabled pending its GUI script
  (`Button.cpp:315–335,460–505`, `Control.cpp:271–294`,
  `Window.cpp:403–419`, `WindowManager.cpp:691–707`).

## 2026-11-21 — CHU Biography and CRE verbal references

- Records Information now opens the BG2 Biography modal and displays the
  selected actor's TLK entry from CRE slot 74. The importer restores the
  whole verbal table, and new BG2 characters use the standard biography
  (`GUIScripts/GUIRECCommon.py:25–28,402–417`, `CREImporter.cpp:1339–1342`,
  `GUIScripts/bg2/CharGenEnd.py:103–110`). Saved custom biographies still
  need auxiliary TLK support.
- Window follows GemRB's default destroy-on-close and DisplayModal path
  (`Window.cpp:18–26,32–50,73–77`). The browser restores focus at each
  level of the modal stack and includes scrollable text and scrollbars
  in keyboard navigation.

## 2026-11-21 — Read save-local strings from SAV

- `TlkOverride` reads the classic TOH index and follows the TOT segment
  chain on demand (`TlkOverride.cpp:19–47,56–108,251–285`). A malformed
  replacement leaves the current string table installed. Invalid offsets
  or loops affect only the damaged entry.
- GemRB's source covers the classic pair. For EE's combined TOH use
  NearInfinity's UTF-8 decoder (`StringEntry2.java:31–42`) where IESDP
  describes ASCII. The engine reads the SAV entries in memory at the
  equivalent of `Interface.cpp:2595–2611`. Saved-world loading can call this
  stage when it replaces the world.
