# Design decisions — 2026-11-21, early parity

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
