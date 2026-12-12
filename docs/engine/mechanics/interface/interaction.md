# Click interaction — hover law, default action, context menu, range

Law source: `_blobs_/gemrb-master/gemrb/core/GUI/GameControl.cpp` (+ `Actions.cpp`).
Implementation: `packages/sim/src/interaction.js` (pure law) — the web viewer is a projection
of it (`apps/web/main.js`); the DOM menu never decides behavior itself.

## 1. Hover determines the cursor (`GameControl.cpp:1435–1462`)

For the hovered target (actors beat containers/doors — GemRB hovers the closest actor first):

- `allegiance >= EA::EVILCUTOFF (200) || allegiance == 28 (EA_GOODBUTRED)` → hostile →
  attack cursor (`IE_CURSOR_ATTACK`). 28 = "friendly if it attacks first" (BG2's hostile-looking
  neutrals).
- else if `allegiance > EA::CHARMED (6)` → talk cursor (`IE_CURSOR_TALK`). `EA > CHARMED` covers
  "can talk" neutrals/goodies (PC=2 and CHARMED=6 are below; a charmed creature is not talkable).
- container / door / travel → pick cursor (`IE_CURSOR_PICK`).
- plain ground → walk cursor.

EA table: `includes/ie_stats.h:20–40` (PC 2, CHARMED 6, GOODBUTRED 28, NEUTRAL 128, EVILCUTOFF
200, ENEMY 255). Our mirror: `isHostileTo` / `isTalkable`. `actor.allegiance` is set to
`cre.ea` (u8 @ CRE 0x270) at area boot.

## 2. Left click = target mode (`GameControl.cpp:2282–2294`)

Cursor mode at click decides the queued action: `IE_CURSOR_TALK` → `WA_TALK`, `IE_CURSOR_ATTACK`
→ `WA_ATTACK`, pick (creature/container/door/travel) → `WA_PICK`, else plain move.
Left click resolves the target in two stages: an actor **under the click wins
before the hover target is consulted at all** (`area->GetActor` →
`PerformActionOn`, `GameControl.cpp:2353–2356`); otherwise `overMe` (the hover
target, §9) is dispatched by type — `ST_DOOR` → `HandleDoor` (`:2361`),
containers/thieves via `TryToPick` (`:1820–1841`, it dispatches **per type** on
the already-resolved `Scriptable*`: `ST_ACTOR` → `PickPockets`, `ST_DOOR`/
`ST_CONTAINER` → `RemoveTraps` iff `Trapped && TrapDetected` **else** `PickLock`,
`:1830–1836`). Doors are ST_DOOR targets;
AR ground containers (spec [`containers.md`](../world/containers.md)) are ST_CONTAINER.

## 3. Walk first (`GameControl.cpp:2313`)

`ST_DOOR`/`ST_CONTAINER`/`ST_TRAVEL` targets are walked to before the action is executed. GemRB
has **no distance check at all** for talking/attacking (`DoAction` just enqueues `WA_*`
unconditionally — `GSUtils.cpp:1512–1560` builds the action, range never inspected) — the script
side may refuse but the click always queues.

## 4. Mouse and keyboard (GameControl, draw-move milestone 5)

The platform feeds `EventMgr` in logical screen pixels. `WindowManager` routes events to
CHU views and to `GameControl`. At 100% zoom, GameControl removes the view and window
origins. At other zoom levels it scales the raw screen coordinates
(`GameControl.cpp:2916–2927`). Edge scrolling always uses the unscaled View
conversion (`GameControl.cpp:1682–1704`). Touch and controller clicks retain the source
screen position in the synthesized mouse event, and touch keeps its modifiers
(`View.cpp:773–809,814–833,846–851,875–880`).

| Input                           | Behaviour (GameControl.cpp)                                                                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                           | `OnMouseOver` (:1298–1347) makes the actor under the mouse the last actor (hover circle); `UpdateCursor` (:1349–1490) picks the cursor and `overMe` door/region/container.        |
| Left click on an actor          | The cursor decides (:2282–2294): attack → every selected member attacks (`NIDSpecial3`); talk → the talk initiator talks (`NIDSpecial1`); a party member → select it, Shift adds. |
| Left click on door/container    | The main selected actor walks there, then `HandleDoor`/`HandleContainer` queue the toggle or `UseContainer` (:2036–2065, 1993–2033).                                              |
| Left click on an exit           | Every selected member flags `UseExit` and walks there (:2378–2392).                                                                                                               |
| Left click on ground            | `CommandSelectedMovement` (:2402–2452): the party walks to integer formation points (`GetFormationPoint`, :137–229). Shift appends a waypoint; double click runs and centres.     |
| Left drag                       | Selection rectangle (`OnMouseDrag`, :1523–1565); `WillDraw` highlights controllable actors inside; the release selects them (`MakeSelection`, :2681–2693).                        |
| Right click                     | Press plays the hovered actor's selection sound (`TryDefaultTalk`); release cancels a target mode, else moves to the press point.                                                 |
| Right drag                      | Browser binding for the engine's pan handler. Deltas are previous minus current (`GameControl.cpp:1523–1547`, `EventMgr.cpp:397–399`).                                            |
| Wheel-button drag / click       | Drag rotates or aligns the formation through the engine's right-drag handler (`GameControl.cpp:1548–1554,2139–2152`). A stationary wheel click resets zoom to 100%.               |
| Wheel                           | Zoom in 27 steps of 5% (`OnMouseWheelScroll`, :2454–2474); the viewport scales about its centre and screen points scale with it (`ConvertPointFromScreen`, :2916–2927).           |
| Arrow keys                      | Scroll by "Keyboard Scroll Speed" (64 px) per frame while held; the newest of two opposite keys wins (:704–809, 1153–1189).                                                       |
| Space / `0` / `-` / `=` / `7–9` | Pause toggle; select the first half of the party; the second half; everyone; pairs 1&2, 3&4, 5&6.                                                                                 |
| Escape                          | `DispatchEvent` raises `EF_RESETTARGET`; boot's `HandleEvents` slice resets the target mode on the next frame.                                                                    |

Action bar (the GUIScripts' part): a spell button calls `GemRB.SpellCast` and an item button
`GemRB.UseItem` (GUIScript.cpp:11194–11427, ported in `plugins/GUIScript/GUIScript.js`).
Self-target spells and items (Shield, potions) cast at once (`TryToCast(actor, actor)`);
no-target ones apply directly without spending; creature, dead and area targets arm the
cast target mode (`SetupCasting`/`SetupItemUse`), so the cursor turns to cast and the next
map click casts through `PerformActionOn`/`PerformSelectedAction` → `TryToCast`
(`NIDSpecial6`/`NIDSpecial7`/`NIDSpecial5` or `SpellPoint`/`UseItemPoint`). Escape, a right
click or the bar's Cancel resets the mode.

The action bar clears each spell's Shift-click callback when the row changes.
Left and Right belong to the active paging buttons. They are released when
those buttons are reused for a spell or item (`Spellbook.py:255–257,326–328,351–353`;
`Button.cpp:690–696`).

The weapon buttons read the actor's quickslot mapping, with fist and magic-weapon
overrides (`ActionsWindow.py:1581–1635`, `Actor.cpp:9351–9362`). The active class's
`numwslot.2da` row supplies the count for quickslot reinitialization
(`Actor.cpp:2096–2110,6083–6099,10519–10520`). The action bar skips the `0xffff`
empty marker before the inventory lookup (`ActionsWindow.py:1601–1607`).
Player creation allocates `PCStats` before starting equipment is added so
`EquipItem` can record the quick-weapon mapping (`GameData.cpp:100–104`,
`Game.cpp:435–437`, `Inventory.cpp:969–1004`). Clicking a different
quickslot switches weapons. Clicking the current quickslot arms attack targeting with
the dead, self and hidden filters, and clicking again clears the mode
(`ActionsWindow.py:549–567`, `GUIScript.cpp:3205–3221,11004–11027`). The equip call checks
the main-hand weapon for curses before switching. For paired weapon sets it unequips the
old offhand only when that slot contains an item, then equips the new offhand if the
weapon switch succeeds. It sends any refusal to the message window
(`GUIScript.cpp:10939–10984`). A direct equip of a disabled weapon slot falls back to
fists and resets the equipped ability header (`Actor.cpp:9390–9399`,
`Inventory.cpp:1325–1349`).

The point-item action carries the inventory slot and ability header to `UseItemPoint`.
An intermediate shot of a multi-target item sets `UI_NOAURA | UI_NOCHARGE`, so the last
shot spends the charge and applies the aura cooldown (`GameControl.cpp:1853–1905,1909–1976`,
`Actor.h:169–174`). A successful point use turns the actor toward the target and launches
the projectile there (`Actions.cpp:6923–6970`, `Actor.cpp:9488–9535`). Creature-targeted
item use also sets facing before launching its projectile (`Actor.cpp:9917–9919`).

The browser routes window hotkeys (`I`, `C`, `R`, `W`, `P`, `B`, `L`, `Z`) to the GUI.
Holding Tab uses `DisplayHeadHPNames` (`GameControl.cpp:651–684,1153–1161`): classic BG2
shows party HP ratios, and EE also names visible actors. Releasing Tab clears the overhead text.
The stock EE highlight toggle and held Tab contribute separate container and
door outlines. The port combines them with GemRB's Alt and touch draw flags
(`GameControl.cpp:587–590,1569–1595`). Releasing Tab clears the temporary
outlines even if an authored page has taken keyboard focus.
Edge scrolling is ported but off: the browser window
edge is not the screen edge, so the host passes no `EdgeScrollOffset`. Input is ignored in
dialog and cutscenes (`ignoreEvents`, GemRB's `IgnoreEvents` window flag).

Scripted ARE type-1 regions mount as clickable switches
(`TileMap.cpp:242–264`, `AREImporter.cpp:615–681`). Hit testing skips
deactivated and door-linked regions and uses the polygon or bounding
box (`TileMap.cpp:272–304`). The click supplies `Clicked` and
`LastTrigger` to the authored script, which runs immediately
(`GameControl.cpp:2090–2112`, `Triggers.cpp:1704–1707`,
`Scriptable.cpp:634–655`, `Objects.cpp:156–165`). Range checks from
switches use searchmap cells (`Triggers.cpp:1554–1577`, `Region.h:92–100`).
The demo's demon release wheel verifies that the script can change its
area variable through a click. The port uses region centers and supports
existing action handlers. The keyed Jail Portal transfers the party
through its original script. Authored use-point walking remains pending.

The pointer uses frame 0 of the chosen cycle in the configured cursor BAM
(`Interface.cpp:1194–1223`). In the world, `GameControl::Cursor` uses the odd
cycle while a button is held and separates the disabled grey bit from the
sprite index (`GameControl.cpp:1284–1295,1492–1499`). The portrait pane uses the
current action cursor (`GameControl.cpp:1256–1282,2652–2658`). The game-window
override for item drags and scroll arrows takes precedence over the hover
cursor, followed by the pressed or released default (`WindowManager.cpp:499–528`;
the full draw rule, including "no arrow while a text hint is up", is §8).
The interim host cursor surface uses the sprite hotspot and lets inputs reach the
underlying control. Doors, containers and discovered traps retain their engine
outline rules (`GameControl.cpp:466–554`). The host also outlines a hovered
clickable information or travel region, as requested.

GemRB's ordinary movement click queues a `MoveToPoint` through
`Actor::CommandActor`, which clears previous actions and the path
(`GameControl.cpp:259–284`, `Actor.cpp:3808–3814`). The port does the
same since milestone 5 (`GameControl.createMovement`).
Imoen's `WTASIGHT` default slot starts `AttackReevaluate` on `See`,
without an `ActionListEmpty` check. GemRB's party AI button can limit
party members to the override slot (`Scriptable.cpp:335–337`,
`GUIScripts/MenuWindow.py:286–304`). The demo's `BALDUR.GAM` has the
party AI bit clear in the control flags at offset `0x60`
(`GAMImporter.cpp:128–135`, `Game.h:68`). The browser initializes Party
AI from that field and provides a checkbox that changes the same flag
for the live session. The override slot and manual orders still run
with Party AI disabled.

An attack command uses `Actor::CommandActor` with a direct target
(`GameControl.cpp:1803–1807`, `Actor.cpp:3808–3814`). `NIDSpecial3`
binds to `Attack` (`GameScript.cpp:828`), so the command lasts until
its target becomes invalid or the player gives a new command.

- `INTERACT_RANGE_PX = 48` + walk-then-act: click on an out-of-range target orders a walk with
  goal distance `INTERACT_RANGE_PX` (`Movable.walkTo(dest, goalPx)`), and the action executes
  when `destination === null` (arrival signal, `movable.js`). The range gate applies at **order
  time only**: on arrival the queued action runs unconditionally, because the nav grid parks only
  within one cell (12 px) of the requested circle and GemRB has no range gate at all
  (`GSUtils.cpp:1512–1560`) — a second strict re-check would fight the grid's quantization.
  Chosen because a walk sim on a web page wants touch-friendly, deterministic feedback.
- The right-click popup menu has no BG2 equivalent (BG2 uses cursor modes). Precedent:
  **PST's float menu** — an on-target action list. Menu content = `availableActions` (the same
  law), so the UI can never offer an action the sim would refuse.

## 5. Menu action law (`availableActions`)

Actor target: Move; Attack iff hostile (`isHostileTo`); Talk iff `isTalkable && has dialog
resref`; Steal iff NOT `allegiance > EA::EVILCUTOFF` — `Actions.cpp:4692` refuses steal only
for `> 200`, so even EA 200 enemies are stealable — otherwise the actor must pass
`FindStealableItem` (our probe: any equipped/`IE` slot item) and have `IE_PICKPOCKET` skill > 0
(CRE skill table u8 @ 0x64..0x6d, pickpocket = index 6, lockpicking = 3). Disabled entries carry
their refusal `reason` for gray-out (`IE_CURSOR_GRAY` analog).
Container target: disabled container → single disabled "Broken"; else Move, Open,
Pick lock (iff `lockDifficulty` — DC in `sltlock`, deferred), Remove traps (iff `trapped &&
!trapDetected || trapped`), Bash open. Door target: see §9 — Move, Open (never grayed),
Lock pick, Disarm, Bash open.

## 6. Findings from data (disc census, AR0602)

- **Journal**: all 23 dialog-carrying actors split 11 real DLGs / 12 literal `"None"` (quirk,
  below). The real ones — rielev, aataqah, idryad1–3, igolem1–2, iliyich, idjinni, igolfle1–2 —
  carry 313 transitions total and **13** `DLG_TR_JOURNAL`-flagged ones (Rielev ×3, dryads ×7,
  djinni ×2, golem ×1), so talking to them _can_ record entries (`chooseOption` records on
  `trans.flags & DLG_TR_JOURNAL` → `game.addJournalEntry`). The journal is empty in a fresh
  demo state because no such transition has run yet — correct behavior, not a bug.
- Some CRE dialog fields contain the literal `"None"` — a data quirk; `openDialog` then fails
  with "dialog … not found" (GemRB would hit the same missing-resource path).

## 7. Deferred edges

`TryPickLock`/`TryBashLock` d20 rolls vs `sltlock.2da` DCs, steal roll + `sltsteal.2da`, crime →
`Reputation`/guard aggro on theft/attack, attack execution (`Scriptable.processActions` stub —
APR/saving throws/moverate.2da), container item transfer window (`OpenContainer`
`GameControl.cpp:2040`), door `openText`/`unlockUI`, spellcasting-on-target cursor, party AI
follow-on-click.

## 8. Hint and cursor law (`WindowManager::DrawMouse`/`DrawCursor`/`DrawTooltip`)

The hint and the cursor are one decision made per frame in `WindowManager::DrawMouse`
(`core/GUI/WindowManager.cpp:476–497`):

- `cursorPos = EventMgr::MousePos()` and `tooltipPos = cursorPos` — the hint is **centered on the
  pointer by design**: `Tooltip::Draw` (`core/GUI/Tooltip.cpp:107–128`) does `Region textr(pos,
textSize); textr.x -= textr.w / 2;` under the comment "the tooltip is centered at pos", and with a
  background also `textr.h = maxs.h; textr.y = pos.y - textr.h / 2;`, then `Print` with
  `IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE`.
- Only PST lifts it: `if (HasFeature(GFFlags::ONSCREEN_TEXT) && gc && gc->IsOverLastActor(tooltipPos))
tooltipPos.y -= gc->GetOverHeadOffset();` (`:486–490`). `ONSCREEN_TEXT` = "OnScreenText"
  (`Interface.cpp:1446`); BG2 does not set it, so BG2 never lifts.
- **The arrow is not drawn at all while a hint with text is up**:
  `if (tooltip.tt.TextSize().IsZero() || HasFeature(GFFlags::ONSCREEN_TEXT)) DrawCursor(cursorPos);`
  (`:492–495`). `DrawCursor` has exactly this one call site, so on BG2 the unrolling scroll
  (`TooltipBackground`, `Tooltip.cpp`, `margin` + animated `animationPos`,
  `MaxTextSize() = (bg->Frame.w − margin*2, bg->Frame.h)`) _is_ the pointer visual while the hint shows.
- Draw order is cursor then tooltip (`:494–496`), so even where both exist the hint wins the pixel.

`DrawCursor` (`:499–527`): `if (cursorFeedback & MOUSE_NO_CURSOR) return;`; sprite priority
`gameWin->View::Cursor()` ("gamewin cursor trumps all (we use this for drag items)") →
`hoverWin->Cursor()` → `(EventMgr::MouseDown()) ? CursorMouseDown : CursorMouseUp`; then
`hoverWin->IsDisabledCursor()` blits with `GREY | BLENDED` and `ColorGray`, else `BlitSprite(cur, pos)`.
`CursorMouseUp`/`CursorMouseDown` are `WindowManager` statics (`WindowManager.h:45–46`), assigned from
`Cursors[0]`/`Cursors[1]` in `Interface.cpp:1222–1223` (cleared `:679–680`). Virtuals: `View::Cursor()`
returns `cursor` (`View.h:253`), `View::IsDisabledCursor()` (`View.h:184`), overridden by
`Window::Cursor()/IsDisabledCursor()` (`Window.h:128–129`) and `GameControl::Cursor()/IsDisabledCursor()`
(`GameControl.h:194,121`).

The table those statics point into is filled by `Interface::LoadSprites` (`Interface.cpp:1192–1224`, called
from `MainInit` `:548`): `MainCursorsImage` (assigned `:1515`) is loaded, and either — for a BAM —
`GetFrame(0, i)` runs once per cycle frame (`:1196–1204`), or — for a non-BAM pack — `"{resref}{NN}"`
names are read with a two-digit index until 99 or the **first miss** (`:1205–1217`; an odd index is the
pressed frame). Fewer than `IE_CURSOR_WAY` (46) loaded cursors is fatal: `ThrowException` (`:1219–1222`).
`Cursors` (`Interface.h:374`) is then what `GameControl::GetTargetActionCursor`
(`GameControl.cpp:1256–1282`) indexes for the talk/attack/cast/defend/pick sprites, and
`GameControl::SetTargetMode` (`:2650–2658`) **installs** that sprite on the portrait window
(`GetWindow(0, "PORTWIN")` → `Window::SetCursor`, the alias registered by `PortraitWindow.py:262`) —
upstream has no separate cursor channel, so a target mode reaches the pointer purely through
`DrawCursor`'s priority chain; `ResetTargetMode` (`:2661–2665`) runs the same call with `None`, i.e.
`SetCursor(nullptr)`.

`DrawTooltip` (`:531–586`): `MOUSE_NO_TOOLTIPS` returns (:533); a held press pushes `TooltipTime`
(:538–540); `ToolTipDelay` (500 ms) applies **only while the text is empty** (:543); the `DS_TOOLTIP`
sound plays once per reset (:557–568); then the position is clamped with
`halfW = TextSize().w / 2 + 16`, `halfH = TextSize().h / 2 + 11`,
`pos.x = Clamp(pos.x, halfW, screen.w − halfW)`, `pos.y = Clamp(pos.y, halfW, screen.h − halfH)`
(:575–581 — the y lower bound using `halfW` is an upstream quirk we keep).

The text comes from the hovered view: `Window::TooltipText()` (`Window.cpp:226–231`) →
`hoverView->TooltipText()`, with `Button::TooltipText()` (`Button.cpp:396–437`) reading the control's
`Tooltip` strref and an equipped item's `tooltips.2da` entry (`ItemMgr.h:29 tooltipTable`,
`Item.h:123 ieStrRef Tooltip`); worldmap points of interest use `WorldMap.h:66 GetTooltip`. **No
world-space actor tooltip exists anywhere upstream.**

**Host stand-ins to delete (rule 13):** the browser-native `title=`/`aria-label` hint on CHUI buttons
(`apps/game/gui-window.js`) still stands in for `DrawTooltip`. The host's DOM cursor canvas is **gone**
(r1058): `DrawCursor` is the visible path, the canvas keeps `cursor: none` so the browser arrow does not
double the engine arrow, and `GameControl::SetTargetMode` installs the action cursor on the portrait window
as upstream does. The remaining host-side cursor resolver (`boot.js getGameCursor`) survives only for the
interim DOM chrome panes and retires with them; since r1461 it resolves nothing of its own — it reads the
game window's `View::cursor`, the one channel upstream uses for both the dragged item
(`Interface.cpp:3155`) and the scroll cursors (`GameControl.cpp:439`), and that `DrawCursor` reads before
any hovered window (`WindowManager.cpp:503–510`). Together these stand-ins were exactly why a hint read as
unreadable — the host painted the arrow straight through the hint that upstream would have replaced.

## 9. Door targets (round 73)

Hover law (`GameControl::UpdateCursor`, law detail in [`doors.md`](../world/doors.md) §11):
`overMe = area->TMap->GetDoor(pos)` (`:1382`) runs **before** the InfoPoint and
container overrides (`:1392–1418`) — a door beats travel spots and piles under
the cursor, first HitTest winner in ARE record order (`TileMap.cpp:75–80` ≡
`doorAt`). A door failing `Visible()` blanks `overMe` **without falling
through** (`:1385–1390`): a hidden door swallows what is beneath it. Our
`hoverTarget` order: actor → **door** (hidden door → `point`, swallowing) →
container → point.

Click law (`PerformSelectedAction :2361` → `GameControl::HandleDoor :2036–2064`):
plain left click on a door stamps `TRIGGER_CLICKED (0x70)` with the actor's
globalId **on the door** (`:2048–2051`) and queues ToggleDoor `int0 = door
globalId` (`:2056–2060`) — **even on a locked door**: the refusal is the
opcode's law (`DoorLocked` + `TRIGGER_FAILEDTOOPEN`, [`doors.md`](../world/doors.md) §8),
not the click's. In the browser, choosing **Open** from the door menu
issues this same order. The host `orderDoor` **bypasses `INTERACT_RANGE_PX`**:
the door is an engine target, ToggleDoor carries its own walk limb
(`MoveNearerTo` via `closestApproach`, `Actions.cpp:2651`) and re-waits
(`SetWait(1)`) until in range. ATTACK modal on a door → BashDoor (`:2045–2047`).

Menu (`availableActions` → `doorActions`): Move; **Open — never grayed**
(label from `describe()`: name → CRE longName → shortName → scriptName); Lock
pick iff `isLocked() && lockpicking skill > 0` (refusal reasons "it is not
locked" / "You have no lockpicking skill"); Disarm iff `trapped &&
trapDetected`; Bash open always. **Deviation:** upstream's `TryToPick` picks
exactly one of RemoveTraps/PickLock (`:1830–1836`); we show both, but since
round 74 each enabled verb queues the very opcode upstream would (Lock pick →
`picklock`, Remove traps → the real `removetraps` opcode, Actions.cpp:2439–2518
— law in [`doors.md`](../world/doors.md) §12), so the queued-action stream matches
TryToPick's dispatch whenever the menu gate is open.

## 6. Engine selection law — `Game::SelectActor` (round 672, Batch 295)

Pinned by `batch295-game-selectactor.test.js`. `SelectActor(actor, select, flags)`
(`Game.cpp:575–640`) is the engine-side selection primitive the host rectangle /
click paths drive:

- **null actor** → (de)select all: clear the current selection (each `Select(0)` +
  `SetOver(false)`), and if selecting, ask the area to `SelectActors()`.
- **select** → reject invalid targets (`ValidTarget(GA_SELECT | GA_NO_DEAD)`);
  `SELECT_REPLACE` first deselects the rest (a no-op if the actor is already the
  only selection); otherwise an already-selected actor is a no-op. Then
  `Select(1)`, push to `selected`, update the NPC-area viewer, and play the
  selection sound only when it becomes the sole selection.
- **deselect** → a non-selected actor is a no-op; otherwise remove from
  `selected` and `Select(0)`.
- Unless `SELECT_QUIET`, fire `EF_SELECTION` (128) and re-run `Infravision`.
  `Select` takes an int (1/0), matching upstream `Selectable::Select(int)`.

## 7. Touch-input law — one shared `EventMgr::TouchInputEnabled` static (round 1216)

Pinned by `touch-static-parity.test.js`. GemRB keeps touch state as a **class
static**, not per-instance (`GUI/EventMgr.cpp:47–49`: `DCDelay=250`,
`DPDelay=250`, `TouchInputEnabled=false`); every reader consults the one value:

- **Latch** — `Interface::Setup` sets it once, right after `InitVideo`:
  `config.TouchInput < 0 ? VideoDriver->TouchInputEnabled() : config.TouchInput`
  (`Interface.cpp:322`; `CoreSettings.TouchInput` defaults −1, `InterfaceConfig.h`).
  The driver probe is the video boundary (`Video.h:144 TouchInputEnabled()`).
  The JS port mirrors this as `setupInputStatics()` (`core/Interface.js`), called
  by `boot.js` after the video driver is installed; the same call lands
  `EventMgr.DCDelay`, `Control::ActionRepeatDelay` (`Control.cpp:22`) and
  `GameControl::DebugFlags` (`GameControl.cpp:80`) from config (`Interface.cpp:323–325`).
  Port addition (rule 12): with no driver headless the probe reads false — upstream
  `Setup` throws in `InitVideo` before reaching this line.
- **Dispatch filter** — `DispatchEvent` drops touch gestures while the static is
  false (`EventMgr.cpp:176–178`); mouse/keyboard never gate on it. Finger bookkeeping
  follows (`EventMgr.cpp:283–305`).
- **Consumers** — `TextArea::SpanSelector` uses the static to widen hit spans
  (`TextArea.cpp:52,92`); `Projectile::GetEllipseSize` multiplies the selection
  circle by **1.4 on touch, else 1.1** (`Projectile.cpp:2186`); the `IsTouchGUI`
  trigger is `return EventMgr::TouchInputEnabled` (`Triggers.cpp:4312–4315`).
  No host may set a private touch flag — the engine owns the latch (rule 13);
  hosts only supply the video driver's probe.
