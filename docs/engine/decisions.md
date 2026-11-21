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
[2026-11-21 early parity](archive/decisions-2026-11-21-early-parity.md) preserve the earlier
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

## 2026-11-21 — Boot a native BG2 saved campaign

- The GAM importer restores the party and NPC rosters, selection, PCStats
  and quick slots. The save's viewed party member picks the starting area.
  The clock and rosters are restored before item expiry
  (`GAMImporter.cpp:158–200,309–318,336–356,423–452,459–532`).
- Before publishing the save, boot checks the starting ARE, world map and
  auxiliary talk table. A lazy SAV source provides saved ARE, STO and WMP
  bytes through the resource search in place of GemRB's on-disk CachePath.
  Classic BG2 takes the slot's loose WMP. EE resolves the archive WMP
  (`Interface.cpp:2507–2611`, `SAVImporter.cpp:44–55`,
  `SaveGameAREExtractor.cpp:98–127`).
- The browser accepts a relative slot path in its startup URL and enters the
  saved area without moving or reselecting the party. The development file
  mount decodes URL escapes so native slot names containing spaces resolve.
  Full save-menu and save-writing support remain pending.

## 2026-11-21 — Saved-game viewport and Enhanced Edition GAM header

- Save startup follows EnterGame: consolidate the party, enter the first
  selected PC's map with the usual slot-1 fallback, center through
  ChangeMap, then restore the scale (`Interface.cpp:864–876,3573–3594`,
  `GameControl.cpp:2726–2764,2902–2913`). GemRB keeps the GAM per-PC view
  coordinates in its ignored fields for round trips (`GAMImporter.cpp:497,873`).
- With the EE feature flag, the GAM codec decodes and writes its 52-byte
  header suffix. The live game restores zoom, encounter area and entrance,
  world map and campaign identifiers, and familiar owner. Persisted zero
  becomes the live 100% scale (`GAMImporter.cpp:146–155,838–846`).

## 2026-11-21 — Authored BG2 Load menu

- `SaveGameIterator` lists `save/` slots read-only: names match
  `SaveGameIterator.h:16`; classic slots need the BMP preview and every world
  map, EE only the preview (`SaveGameIterator.cpp:213–305`). Game dates follow
  `ParseGameDate` (`SaveGameIterator.cpp:42–50,74–110`). The read-only mount
  cannot create a missing `save/` folder, so it lists nothing.
- `GUILOAD` binds the four authored rows, the scrollbar and the GUIOPT
  window 4 confirmation (`GUILOAD.py:22–150`). Delete stays disabled while the
  mount is read-only. The window's event proxy takes wheel events, one row
  per notch, because ScrollBar is not per-pixel scrollable
  (`View.cpp:749–770`, `ScrollBar.cpp:211–221`).
- `Button.SetPicture` scales oversized pictures down to the button width and
  draws them centered (`Button.cpp:154–181,598–614`).
- The browser reloads into the chosen slot with the same game source. Pending:
  the mouse-scroll-speed scaling for larger wheel deltas, deleting slots and
  saving.

## 2026-11-21 — Derived mouse scroll speed

- `GetMouseScrollSpeed` is not the raw "Mouse Scroll Speed" variable.
  `Interface::Main` sets `(speed + 1) * 2`, then replaces it with
  `max(1080 * speed / 36 / fps, 1) * 2` using the display refresh rate when
  `CapFPS` is 0, or the cap when it is at least 30 (`Interface.cpp:996–1013,
3541–3549`). Edge scrolling therefore moves the same distance per second at
  any refresh rate. The previous raw value scrolled twice as fast at 120 Hz.
- Browsers have no refresh-rate API. The web video reports the median of 31
  animation-frame intervals through `Video.getDisplayRefreshRate`
  (`Video.h:137`, `SDL20Video.cpp:252`). Since that measurement finishes after
  boot, the engine derives the step on each read instead of fixing it once
  in Main. Until it finishes, GemRB's unknown-refresh fallback applies.

## 2026-11-21 — Mouse-wheel speed scaling

- SDL multiplies each wheel click by `GetMouseScrollSpeed` unless the device
  reports pixels (`SDL20Video.cpp:919–938`). The browser hosts treat each DOM
  wheel event as one click and apply the same multiplier.
- `View::MouseWheelScroll` divides the delta by the speed, keeping at least one
  step, when the receiver (the event proxy, if set) is not per-pixel
  scrollable; only ScrollBar opts out (`View.cpp:749–770`, `View.h:123`,
  `ScrollBar.h:91`). Per HandleEvent, the scaled delta goes to the proxy or,
  when unhandled, bubbles to the parent (`View.cpp:673–684`). The speed
  reaches the GUI through a `WindowManager` service in place of `core`.

## 2026-11-21 — BG2EE boot log triage (AR0701)

- Boot no longer preloads every `class2kits` clab table. Reads are now
  synchronous, so the warm-up had become an eager copy of what
  `ApplyClab_internal` does lazily (`Actor.cpp:586–589`). It also logged EE
  multiclass cells such as `FI01,PR01`, which GemRB never loads because
  `ApplyClab2MC` applies each base class's clab (`Actor.cpp:760–784`).
- An empty IDS resource is an empty table, because `IDSImporter::Open` accepts
  an empty stream. GemRB's `unhardcoded/bg2ee/gemtrig.ids` is empty and
  shadows the shared copy, so BG2EE applies no gemtrig overrides and
  `NextTriggerObjectID` stays 0 (`GameScript.cpp:1590–1612`). The boot
  fallback to the shared table now applies only when the resource is missing.
- Messages left in place because GemRB prints them for the same data:
  missing KB* scripts, the `CLABMA0x` and `CHMB1` tables, the `SPCONEFI` PRO,
  and the `RNDMAG03` random item. `RANDITEM.2da` maps `RNDMAG` to
  `RNDMAGIC.2da`, which defines only two rows (`Interface.cpp:3158–3219,3427`).

## 2026-11-21 — Ledger refresh and next targets (round 976)

- The ledger round is now 976. TlkOverride is assessed at 55% (.cpp) and 50%
  (.h): the read side is ported and the mutation API is pending. No must-port
  partial file is left unassessed.
- The `core-mirror-gemrb` pending item is closed because `@grb/core` was
  absorbed and deleted (`core-absorption-audit.md`).
- Curated entries now point at the archived web-UI and e2e files, the retired
  BinaryReader's replacement (DataStream and `streams.test.js`) and the engine
  tests that replaced `apps/game/anim.test.js`. The hygiene checker keeps the
  `_archive_/` prefix when it extracts paths.
- New queue items: `save-writing` (P0), `verify-unchecked-live`,
  `interface-hub-slices` and `gsutils-gamescript-h` (P1). The rationale is in
  `boot-plan.md` § "Coverage quality" and "Next moves".

## 2026-11-21 — Save writing foundations (round 977)

- The filesystem contract gains an optional sync write seam (`makeDirectorySync`,
  `writeFileSync`, `unlinkSync`, `removeDirectorySync`). VFS ports `MakeDirectory`,
  `MakeDirectories`, `DelTree`, `UnlinkFile` and `RemoveDirectory` over it
  (`VFS.cpp:439–498,637–655`). A host without the seam stays read-only, as the
  original data folder is.
- `PosixFile` `OpenNew`/`OpenRW` buffer the file like stdio and `fclose` flushes
  the whole file through `writeFileSync`. `OpenNew` creates the empty file
  immediately, as `fopen "wb"` does. One whole-file write per close is the
  thinnest seam that works for both Node and a future OPFS host.
- `BMPWriter` is ported (`BMPWriter.cpp:16–51`) for save previews and portraits.
  Its output matches `BMPImporter` input byte for byte.
- `SaveGameIterator` gains `CreateSaveGame` for a named slot, `CreateSavePath`,
  `DeleteSaveGame` and `DoSaveGame` (`SaveGameIterator.cpp:385–446,547–714`). The
  live-state writers DoSaveGame calls (SwapoutArea, SaveAllStores, WriteWorldMap,
  CompressSave, WriteGame) are injected, and boot does not wire them yet. The ledger
  had marked `SaveGameIterator.cpp` as a 100% seam; it is now a 60% port.

## 2026-11-21 — Live GAM writing (round 978)

- `exportGame` is the live-state half of `GAMImporter::PutGame`. It reads the
  header fields, each actor's GAM record (selection, party order, position, the
  view position from `Pos` minus half the 640×480 screen, modal state, `PCStats`
  quick slots and statistics) and the locals, journal, familiars and saved/plane
  locations (`GAMImporter.cpp:568–1249`). `serializeGam` keeps the byte layout,
  so there is still one GAM writer. `putGame` writes BG2/ToB only and refuses
  the other layouts. `Interface.writeGame` creates `<GameName>.gam`
  (`Interface.cpp:3821–3845`).
- The GAM name is written only when the actor's long strref is invalid, as
  BG1/BG2 do (`GAMImporter.cpp:959–968`). GemRB keeps one `LongStrRef`; ours
  splits the CRE value into `creLongStrRef`, so the writer reads both.
- Import now sets `game.version` from the GAM signature, following `LoadGame`
  with the default `SaveAsOriginal = 1` (`GAMImporter.cpp:70–80`). Without it a
  loaded BG2 game would have saved in GemRB's extended layout.
- A loaded game writes back byte for byte. An empty first quick-weapon slot is
  refilled on load by `SetPersistent` (`Actor.cpp:5770–5774`), as in GemRB, so
  such slots do not round-trip unchanged.
- Embedded CREs still come from an injected actor manager. Next is
  `CREImporter::PutActor`, the live actor → CRE writer.

## 2026-11-21 — Live CRE writing and import fixes (round 979)

- `exportCreature` is the live-state half of `CREImporter::PutActor` for BG1 and
  BG2 (`CREImporter.cpp:1817–2312,2433–2588,2625–2786`), and `serializeCre`
  keeps the layout. It covers:
  - HP without the constitution bonus, and APR folded back to the stored byte;
  - every spell page the book holds, with BG1's priest wisdom bonus;
  - items in slottype `SAVEORDER`, so the cloak moves, with flags masked as
    BG1/BG2 store them;
  - saved effects as V2 records (`PutEffectV2`, `EFFImporter.cpp:197–284`), or
    48-byte V1 records for BG1;
  - locals as `FAKE_VARIABLE_OPCODE` effects (`:2541–2588`).
- Empty sections are written with a zero offset. `exportGame` now embeds
  actors through `putActor` unless the caller injects another writer.
- Import gaps found by the round trip, each now matching `GetActorBG`:
  - `creVersion` comes from TotSCEFF (`:861–868`), and the `ignoredFields`
    (gender byte, save global/local ids, original script name) are kept;
  - `IE_LEVEL2`, `IE_LEVEL3`, `IE_MORALEBREAK`, `IE_HATEDRACE` and
    `IE_MORALERECOVERYTIME` are now read;
  - the 21st proficiency byte goes to `IE_UNDEADLEVEL` (`ie_stats.h:360`). It
    was written to `IE_TURNUNDEADLEVEL`, which GemRB derives from class levels;
  - the hair colour (`IE_COLORS+6`, which shares a stat with `IE_COLORCOUNT`)
    is no longer reset to 0. The 2026-11-17 entry claimed upstream preserves
    the count, but `CREImporter.cpp:849–858` writes all seven colours. Every
    BG2 creature's hair colour changes as a result. This hasn't been checked
    in the browser.
- Without a script runtime, the writer uses the CRE's loaded script names. GemRB
  always holds them in its script slots.

## 2026-11-21 — PutActor checked against the BG2 demo (round 980)

- All 3154 demo CREs go through load + `putActor`. The output keeps identity,
  stats, items, known/memorized spells and spell pages, and every persistent
  effect. A second write is byte-identical, so the writer reaches a fixpoint
  after one save. `cre-real-disc.test.js` pins this under `GRB_TEST_DATA=1`.
- No writer bug turned up. No file comes back byte-identical, because GemRB
  writes differently from the original creature files:
  - sections in its own order, and zero offsets for empty sections;
  - `NONE` as the dialog of a V1_0 creature without one;
  - the effective AC as the natural AC;
  - BG2 (V1_1) pages without the stored priest wisdom bonus;
  - items in `SAVEORDER`, with only the low three flag bits (`:1997–2006`);
  - the equipped slot chosen on load by `EquipBestWeapon` (`:1139–1144`);
  - FirstApply blank;
  - while-equipped (timing 2) effects not saved, since `Persistent` refuses
    them (two in the demo).

## 2026-11-21 — Live ARE writing and SwapoutArea (round 981)

- `exportArea` is the live-state half of `AREImporter::PutArea` for BG2 V1.0
  (`AREImporter.cpp:1686–2614`), and `serializeAre` keeps the layout. It covers:
  - saved actors with their CREs embedded through `putActor`, and stubs written
    as GemRB writes them (the CRE's script name, a starred reference for V1_1,
    a blank dialog and blank non-specifics scripts);
  - regions, doors and containers in one vertex pool, in `PutVertices` order
    (containers, doors, regions);
  - container items after `ConsolidateContainers`;
  - spawns, entrances, locals, BG2 map notes (with the 11 + i id), animations
    and the explored bitmap.
- The port keeps weather, songs, the rest header and ambients only on the
  loaded record (`services.area` / `areaEntities`), so the writer reads them
  there. `GetSongs` and the `Ambient` objects are not ported, which means
  script changes to ambients are not saved yet. Player-set traps and tiled
  objects are not written yet.
- `Interface.swapoutArea` writes the area into the in-memory `CachePath`, where
  the resource search finds it first. AF_NOSAVE areas and failed writes are
  removed from the cache (`Interface.cpp:3739–3770`).
- Verified on all 8 BG2 demo areas: load, swap out, drop the live map, reload
  from the cache, write again. Everything matches except two things GemRB
  also changes: same-height animations reverse order on every load, because
  `Map::AddAnimation` inserts before equal heights, and morale recovery runs
  during load.
- Bugs found and fixed:
  - `GameScript.getName()` (`GameScript.h:364`) was missing. Any
    `Actor.getScript` on a live script slot threw.
  - `exportCreature` mapped CRE slot rows to inventory slots by identity. It
    now uses the actor's own `querySlot` and slottype seams, as the import did.
    The CRE unit test had passed only because both sides used identity.
  - Reading `IE_MORALERECOVERYTIME` (round 979) turns on morale recovery
    (`Actor.js:7360–7369`). It used to reset morale to 10.
- Area switching still parks live maps in `Game.swappedOutMaps`. Moving it onto
  `swapoutArea` also needs the saved-game source behind `CachePath`. GemRB
  extracts the SAV into the cache, so swapped-out areas overwrite it.

## 2026-11-21 — Stores, world map and SAV packing; saves work end to end (round 982)

- `GameData.saveStore` now does what GemRB does: it writes `Cache/<name>.sto`
  through `putStore` (`STOImporter.cpp:219–370`) and evicts the store, so the
  next `GetStore` rereads that file. The boot memo of the parsed STO is dropped
  (`forgetStore`). The STO reader keeps the 8 unknown header bytes and both
  rumour refs. Upstream writes `unknown3`, not `unknown2`, as the 36-byte tail;
  the port keeps that, so BG2 writes zeros there. All 107 demo stores keep
  their meaning. The only differences come from load behaviour: empty stock
  becomes 1, and `CopyCREItem` clears `PurchasedAmount`.
- `putWorldMap` (`WMPImporter.cpp:184–360`) writes one file, or two when the
  array is not single. The reader keeps the 124-byte `endGarbage`. The demo's
  `worldmap.wmp` writes back byte for byte. `Interface.writeWorldMap` targets
  the slot folder, or `CachePath` for the EEs, which keep the WMP in the SAV.
- `createArchive`/`addToSaveGame` are synchronous ports of `SAVImporter.cpp:57–112`
  over the platforms' `deflateSync`. `serializeSav` now uses them, so there is
  one SAV writer.
- `Interface.compressSave` (`Interface.cpp:3895–3950`) packs cached
  `.are/.sto/.wmp`, then `.tot/.toh`. GemRB extracts the running save into the
  cache and retains its AREs. The port reads the running SAV in place, so its
  entries not overridden by a cache file stand in for those extracted files,
  with the retained AREs first (`copyRetainedAREs`). The archive stays in
  memory, so overwriting its own slot needs no `ares.blb`.
- On loading a save, saved files leave the cache (`Interface.cpp:2530`), and
  the SAV source now sits right behind `CachePath` instead of in front of it.
  A swapped-out area or saved store therefore replaces the saved copy, as the
  extracted cache does in GemRB.
- Boot wires `DoSaveGame` with the real writers (`eng.saveGame`). On the demo a
  game saves, lists in `GetSaveGames`, loads in a fresh engine and saves again
  with the untouched area carried over from the running save.
- The save slot's date shows `<HOUR> hours` on the demo. That matches GemRB:
  BG2 has `AllStringsTagged = 0` and the demo TLK entries lack the token flag.
  The missing `Interface::GetString` layer (Strref On, ALL_STRINGS_TAGGED)
  matters for BG1/IWD/PST and is queued.
