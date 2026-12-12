# Decision log archive · 2026-11-21 party, actors and GUI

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
