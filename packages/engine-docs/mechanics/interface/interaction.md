# Click interaction — hover law, default action, context menu, range

[Executable tests](../../test/interface/interaction.test.js) · [Early cursor arms](../../test/interface/interaction.cursor-early.test.js) · [Hint and cursor law](../../test/interface/interaction.tooltip.test.js) · [Hint size and wrap](../../test/interface/interaction.tooltip-size.test.js) · [Reproducible gap: a real click end-to-end](#gap) · [Window drawing](window-drawing.md) · [Doors](../world/doors.md)

Law source: `_refs_/gemrb-master/gemrb/core/GUI/GameControl.cpp` (+ `Actions.cpp`).
Implementation: `packages/engine/src/core/GUI/GameControl.js` (with
`GameControlDefs.js`), a port of `GameControl.cpp`. The retired sim's own
interaction layer (a right-click action menu, its range gate and its door
menu) is [archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/interaction-sim-menus.md).

## 1. Hover determines the cursor (`GameControl.cpp:1356–1497`)

Port deviation (rule 25; TALKHOVER-1): during a talk the map takes no clicks, so nothing on it is looked up or lit, and the
cursor is the plain hand. Upstream goes on colouring doors, chests and ways out under the pointer.

For the hovered target (actors beat containers/doors — GemRB hovers the closest actor first):

- `allegiance >= EA::EVILCUTOFF (200) || allegiance == 28 (EA_GOODBUTRED)` → hostile →
  attack cursor (`IE_CURSOR_ATTACK`). 28 = "friendly if it attacks first" (BG2's hostile-looking
  neutrals).
- else if `allegiance > EA::CHARMED (6)` → talk cursor (`IE_CURSOR_TALK`). `EA > CHARMED` covers
  "can talk" neutrals/goodies (PC=2 and CHARMED=6 are below; a charmed creature is not talkable).
  In this arm only, a creature with `IE_NOCIRCLE` makes the whole function **return early**
  (`:1444`), so the previous cursor survives — it is not a fall-through to the plain cursor.
- container / door / travel → pick cursor (`IE_CURSOR_PICK`).
- else — a party member, or any EA at or below `CHARMED` (6) — `IE_CURSOR_NORMAL` (**0**, the
  default arrow) at `:1451–1453`. This is _not_ the walk cursor: `IE_CURSOR_WALK` is 4
  (`includes/ie_cursors.h:15`) and comes from the ground query below, so an actor-arm zero and
  a walk are different cursors that happen to sit next to each other in the table.

Six returns happen **before** the EA decision, and the player sees each of them:

| when                                                                                                         | cursor    | cite         |
| ------------------------------------------------------------------------------------------------------------ | --------- | ------------ |
| no current area                                                                                              | `BLOCKED` | `:1351–1355` |
| the ground query says `IE_CURSOR_INVALID` (invisible area)                                                   | `BLOCKED` | `:1360–1363` |
| the ground says `BLOCKED` **and** an invisible actor stands there                                            | `WALK`    | `:1363–1371` |
| the infopoint under the cursor returns `INVALID` after its own visibility recheck                            | `BLOCKED` | `:1398–1401` |
| the cell is `IE_CURSOR_TRAVEL` and only NPCs are selected                                                    | `BLOCKED` | `:1404–1407` |
| a door or container returns `INVALID` after the recheck (bg2 ar0801's long-block door over the vampire beds) | `BLOCKED` | `:1423–1426` |

The third row is the one a re-derivation is most likely to miss: an enemy standing in a
blocked cell must not leak its presence through the cursor, so the cell answers `WALK`
(`:1364` — "don't leak that an enemy is invisible and treat its space as passable") even
though the same actor, if visible, would reach the EA decision and give `ATTACK`. The
fifth row is upstream's summon rule: a travel region is a normal cursor, but with
`OnlyNPCsSelected()` it is refused outright rather than queued. A `DNJ_BIRD` actor
(`IE_DONOTJUMP == 3`) is the last early return, after the EA lookup but before the EA
decision (`:1430–1431`, "don't change the cursor for birds").

The six returns and the invisible-actor arm are pinned by
[the early-arm test](../../test/interface/interaction.cursor-early.test.js); the EA
decision itself by [the executable test](../../test/interface/interaction.test.js).

**The frozen/stoned gray bit uses XOR, not OR** (`:1441`, `:1456`):
`state & (STATE_CANTMOVE ^ STATE_SLEEP)`. `STATE_CANTMOVE` already contains `STATE_SLEEP`
(`includes/ie_stats.h`), so the XOR _removes_ the sleep bit: an asleep creature keeps the plain
talk cursor while a stunned/helpless/dead one gets `IE_CURSOR_TALK | IE_CURSOR_GRAY` (128).

Target modes then override the hover cursor (`:1449–1485`), and each adds its own gray rule:

- **Talk** — gray when nothing is hovered or the hovered creature is frozen/stoned (same XOR mask).
- **Attack** — gray only when nothing is hovered and the region under the cursor is absent or
  `Type <= ST_TRIGGER` (a travel region suppresses it).
- **Cast** — the local named `blocked` in the source is the cell's
  `PASSABLE|TRAVEL|ACTOR` mask, i.e. it is **true on walkable ground**:
  `if (!ignoreSM && (!blocked || (!(targetTypes & GA_POINT) && !lastActor))) nextCursor |= GRAY`.
  So impassable ground always greys the cast, walkable ground greys a creature-only spell with
  no actor under the cursor, and `GA_POINT` (64, `Actor.h:131`) or an `AreaTarget` special spell (32,
  `SpecialSpell::AreaTarget`, `GameData.h:59`) clears it.
- **Defend** — gray without a hovered actor.
- **Pick** — a hovered actor gives `IE_CURSOR_PICK`; nothing hovered gives
  `IE_CURSOR_STEALTH | IE_CURSOR_GRAY`.

`if (nextCursor >= 0) lastCursor = nextCursor` (`:1487–1489`): a mode that decides nothing leaves
the previous cursor in place. The whole decision is pinned by
[the executable test](../../test/interface/interaction.test.js) against literal cursor ids.

EA table: `includes/ie_stats.h:20–40` (PC 2, CHARMED 6, GOODBUTRED 28, NEUTRAL 128, EVILCUTOFF
200, ENEMY 255). Our mirror is not a helper: the same two tests are written inline twice, in
`performActionOn` (`GameControl.js:2592`) and in the cursor update (`:2926–2935`) —
`type >= IE.EA_EVILCUTOFF || type === IE.EA_GOODBUTRED` → attack, `type > IE.EA_CHARMED` →
talk, else party — exactly as upstream duplicates them (`GameControl.cpp:1441`, `:2591`).
`actor.allegiance` is set to `cre.ea` (u8 @ CRE 0x270) at area boot.

## 2. Left click = target mode (`GameControl.cpp:2315–2327`)

Cursor mode at click decides the queued action: `IE_CURSOR_TALK` → `WA_TALK`, `IE_CURSOR_ATTACK`
→ `WA_ATTACK`, pick (creature/container/door/travel) → `WA_PICK`, else plain move.
The mode comes from the last hover (`GameControl.cpp:2312–2331`). If that creature walked on before
the click, nobody is hit, and upstream stays in talk or attack mode. The port drops a mode that the
click itself armed (STICKY-MODE-1, rule 25); one chosen on the action bar still waits for its target.
The hover reads the position in the event it is given: the global mouse monitor runs after
`OnMouseOver`, so its stored point is one move old and a single jump onto a creature used to miss it
(HOVER-LAG-1).
A window hears the motion that enters a view as `MouseEnter` only (`Window.cpp:370–373`), and a
finger's tap has no motion at all, so upstream's tap on a creature does nothing and one on the ground
goes to the creature seen last. The port also looks where a press lands, every time: under a pointer
that rests the view scrolls and people walk (HOVER-STILL-1). The cursor decides what a release does and is picked when a frame is drawn, so a motion, press and
release within one frame acted by the cursor of the place before; the press picks it anew (**port deviation, rule 25; HOVER-TAP-1**).
Left click resolves the target in two stages: an actor **under the click wins
before the hover target is consulted at all** (`area->GetActor` →
`PerformActionOn`, `GameControl.cpp:2386–2389`); otherwise `overMe` (the hover
target, §9) is dispatched by type — `ST_DOOR` → `HandleDoor` (`:2394`),
containers/thieves via `TryToPick` (`:1853–1874`, it dispatches **per type** on
the already-resolved `Scriptable*`: `ST_ACTOR` → `PickPockets`, `ST_DOOR`/
`ST_CONTAINER` → `RemoveTraps` iff `Trapped && TrapDetected` **else** `PickLock`,
`:1863–1869`). Doors are ST_DOOR targets;
AR ground containers (spec [`containers.md`](../world/containers.md)) are ST_CONTAINER.

## 3. Walk first (`GameControl.cpp:2346`)

`ST_DOOR`/`ST_CONTAINER`/`ST_TRAVEL` targets are walked to before the action is executed. GemRB
has **no distance check at all** for talking/attacking (`DoAction` just enqueues `WA_*`
unconditionally — `GSUtils.cpp:1542–1590` builds the action, range never inspected) — the script
side may refuse but the click always queues.

## 4. Mouse and keyboard (GameControl, draw-move milestone 5)

The platform feeds `EventMgr` in logical screen pixels. `WindowManager` routes events to
CHU views and to `GameControl`. At 100% zoom, GameControl removes the view and window
origins. At other zoom levels it scales the raw screen coordinates
(`GameControl.cpp:2949–2960`). Edge scrolling always uses the unscaled View
conversion (`GameControl.cpp:1710–1737`). Touch and controller clicks retain the source
screen position in the synthesized mouse event, and touch keeps its modifiers
(`View.cpp:773–809,814–833,846–851,875–880`).

| Input                           | Behaviour (GameControl.cpp)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hover                           | `OnMouseOver` (:1305–1354) makes the actor under the mouse the last actor (hover circle); `UpdateCursor` (:1356–1497) picks the cursor and `overMe` door/region/container.                                                                                                                                                                                                                                                                                                                    |
| Left click on an actor          | The cursor decides (:2315–2327): attack → every selected member attacks (`NIDSpecial3`); talk → the talk initiator talks (`NIDSpecial1`); a party member → select it, Shift adds.                                                                                                                                                                                                                                                                                                             |
| Left click on door/container    | The main selected actor walks there, then `HandleDoor`/`HandleContainer` queue the toggle or `UseContainer` (:2069–2098, 1993–2033).                                                                                                                                                                                                                                                                                                                                                          |
| Left click on an exit           | Every selected member flags `UseExit` and walks there (:2411–2425).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Left click on ground            | `CommandSelectedMovement` (:2435–2485): the party walks to integer formation points (`GetFormationPoint`, :137–229). Shift appends a waypoint; double click runs and centres.                                                                                                                                                                                                                                                                                                                 |
| Left drag                       | Selection rectangle (`OnMouseDrag`, :1530–1572); `WillDraw` highlights controllable actors inside; the release selects them (`MakeSelection`, :2714–2726).                                                                                                                                                                                                                                                                                                                                    |
| Right click                     | Press plays the hovered actor's selection sound (`TryDefaultTalk`); release cancels a target mode, else moves to the press point.                                                                                                                                                                                                                                                                                                                                                             |
| Right drag                      | Browser binding for the engine's pan handler. Deltas are previous minus current (`GameControl.cpp:1530–1554`, `EventMgr.cpp:398–400`).                                                                                                                                                                                                                                                                                                                                                        |
| Wheel-button drag / click       | Drag rotates or aligns the formation through the engine's right-drag handler (`GameControl.cpp:1555–1560,2172–2185`). A stationary wheel click resets zoom to 100%.                                                                                                                                                                                                                                                                                                                           |
| Wheel                           | Wheel magnification is limited to 100–200% (WHEELZOOM-1, owner directive 2026-12-30). Each notch changes viewport scale by 5 points within 50–100%, replacing the upstream 27 levels. Restored and scripted scales keep their wider range until vertical wheel input. The wheel zooms unless `Zoom Lock` is on (the page starts with it off) (`OnMouseWheelScroll`, :2487–2507); the viewport scales about its centre and screen points scale with it (`ConvertPointFromScreen`, :2949–2960). |
| Arrow keys                      | Scroll while held, at "Keyboard Scroll Speed" × 60 px a second after a short ramp (upstream: that many px per frame, [KEYSCROLL-1](options-window.md#keyboard-scroll-speed-keyscroll-1)); the newest of two opposite keys wins (:704–816, 1153–1189).                                                                                                                                                                                                                                         |
| Space / `0` / `-` / `=` / `7–9` | Pause toggle; select the first half of the party; the second half; everyone; pairs 1&2, 3&4, 5&6.                                                                                                                                                                                                                                                                                                                                                                                             |
| Escape                          | `DispatchEvent` raises `EF_RESETTARGET`; boot's `HandleEvents` slice resets the target mode on the next frame.                                                                                                                                                                                                                                                                                                                                                                                |

Action bar (the GUIScripts' part): a spell button calls `GemRB.SpellCast` and an item button
`GemRB.UseItem` (GUIScript.cpp:11213–11441, ported in `plugins/GUIScript/GUIScript.js`).
Self-target spells and items (Shield, potions) cast at once (`TryToCast(actor, actor)`);
no-target ones apply directly without spending; creature, dead and area targets arm the
cast target mode (`SetupCasting`/`SetupItemUse`), so the cursor turns to cast and the next
map click casts through `PerformActionOn`/`PerformSelectedAction` → `TryToCast`
(`NIDSpecial6`/`NIDSpecial7`/`NIDSpecial5` or `SpellPoint`/`UseItemPoint`). Escape, a right
click or the bar's Cancel resets the mode.

The action bar clears each spell's Shift-click callback when the row changes.
Left and Right belong to the active paging buttons. They are released when
those buttons are reused for a spell or item (`Spellbook.py:258–260,329–331,354–356`;
`Button.cpp:690–696`).

The weapon buttons read the actor's quickslot mapping, with fist and magic-weapon
overrides (`ActionsWindow.py:1581–1635`, `Actor.cpp:9425–9436`). The active class's
`numwslot.2da` row supplies the count for quickslot reinitialization
(`Actor.cpp:2099–2113,6123–6139,10593–10594`). The action bar skips the `0xffff`
empty marker before the inventory lookup (`ActionsWindow.py:1601–1607`).
Player creation allocates `PCStats` before starting equipment is added so
`EquipItem` can record the quick-weapon mapping (`GameData.cpp:100–104`,
`Game.cpp:438–440`, `Inventory.cpp:974–1009`). Clicking a different
quickslot switches weapons. Clicking the current quickslot arms attack targeting with
the dead, self and hidden filters, and clicking again clears the mode
(`ActionsWindow.py:549–567`, `GUIScript.cpp:3206–3222,11023–11046`). The equip call checks
the main-hand weapon for curses before switching. For paired weapon sets it unequips the
old offhand only when that slot contains an item, then equips the new offhand if the
weapon switch succeeds. It sends any refusal to the message window
(`GUIScript.cpp:10958–11003`). A direct equip of a disabled weapon slot falls back to
fists and resets the equipped ability header (`Actor.cpp:9465–9473`,
`Inventory.cpp:1333–1357`).

The point-item action carries the inventory slot and ability header to `UseItemPoint`.
An intermediate shot of a multi-target item sets `UI_NOAURA | UI_NOCHARGE`, so the last
shot spends the charge and applies the aura cooldown (`GameControl.cpp:1886–1938,1942–2008`,
`Actor.h:169–174`). A successful point use turns the actor toward the target and launches
the projectile there (`Actions.cpp:6951–6997`, `Actor.cpp:9562–9609`). Creature-targeted
item use also sets facing before launching its projectile (`Actor.cpp:9991–9993`).

The browser routes window hotkeys (`I`, `C`, `R`, `W`, `P`, `B`, `L`, `Z`) to the GUI.
Holding Tab uses `DisplayHeadHPNames` (`GameControl.cpp:651–683,1160–1168`): classic BG2
shows party HP ratios, and EE also names visible actors. Releasing Tab clears the overhead text.
The stock EE highlight toggle and held Tab contribute separate container and
door outlines. The port combines them with GemRB's Alt and touch draw flags
(`GameControl.cpp:587–590,1574–1610`). Releasing Tab clears the temporary
outlines even if an authored page has taken keyboard focus.
The browser page adds the [creature glow](../../../finer-pictures/docs/how-it-works.md#outlines-and-glow) while Tab is held.
Edge scrolling works at 5 pixels from the edge (`InterfaceConfig.h:79`, `GameControl.cpp:1695–1747`).
The step per frame comes from the frame cap, which the host states as `CapFPS`
(`Interface.cpp:997–1014`): 14 pixels at 60 frames and the default speed.
Port deviation (rule 25, EDGESPEED-3): the step counts for that span of time, not for a drawn frame. A
144 Hz display draws 48 frames of the 60 and scrolled a fifth slower (`GameControl.scrollStep`).
Port deviation: the view stops as soon as the pointer leaves the canvas. Upstream has this as an
option (`GUIEnhancements & 8`, `SDL20Video.cpp:970–975`), which also turns input back on during a
dialogue when the pointer returns. Input is ignored in
dialog and cutscenes (`ignoreEvents`, GemRB's `IgnoreEvents` window flag).

Scripted ARE type-1 regions mount as clickable switches
(`TileMap.cpp:246–268`, `AREImporter.cpp:606–692`). Hit testing skips
deactivated and door-linked regions and uses the polygon or bounding
box (`TileMap.cpp:276–308`). The click supplies `Clicked` and
`LastTrigger` to the authored script, which runs immediately
(`GameControl.cpp:2123–2145`, `Triggers.cpp:1714–1717`,
`Scriptable.cpp:637–658`, `Objects.cpp:156–165`). Range checks from
switches use searchmap cells (`Triggers.cpp:1564–1587`, `Region.h:92–100`).
The demo's demon release wheel verifies that the script can change its
area variable through a click. The port uses region centers and supports
existing action handlers. The keyed Jail Portal transfers the party
through its original script. Authored use-point walking remains pending.

The pointer uses frame 0 of the chosen cycle in the configured cursor BAM
(`Interface.cpp:1195–1224`). In the world, `GameControl::Cursor` uses the odd
cycle while a button is held and separates the disabled grey bit from the
sprite index (`GameControl.cpp:1291–1302,1499–1506`). The portrait pane uses the
current action cursor (`GameControl.cpp:1263–1289,2685–2691`). The game-window
override for item drags and scroll arrows takes precedence over the hover
cursor, followed by the pressed or released default (`WindowManager.cpp:499–528`;
the full draw rule, including "no arrow while a text hint is up", is §8).
The canvas keeps `cursor: none` so the browser's arrow cannot double the engine arrow:
`SDLVideo.js:236` calls `SDL_ShowCursor(SDL_DISABLE)` at driver init
(`plugins/SDLVideo/SDLVideo.cpp:29`; the proxy's `showCursor` sets the host cursor,
`packages/sdl/src/web/video.js:122–123`). Doors, containers and discovered traps keep their engine outline
rules (`GameControl.cpp:466–554`), and so does a hovered clickable information or
travel region — that is `GameControl.outlineInfoPoints` (`core/GUI/GameControl.js:2510`,
a marked owner-requested port addition to `GameControl.cpp:466–484`), not a host outline. A region that only tells something
gets a line without a fill, since some are as large as a room, and one that answers no click gets nothing (REGIONLINE-1).

GemRB's ordinary movement click queues a `MoveToPoint` through
`Actor::CommandActor`, which clears previous actions and the path
(`GameControl.cpp:259–284`, `Actor.cpp:3821–3827`). The port does the
same since milestone 5 (`GameControl.createMovement`).
Imoen's `WTASIGHT` default slot starts `AttackReevaluate` on `See`,
without an `ActionListEmpty` check. GemRB's party AI button can limit
party members to the override slot (`Scriptable.cpp:339–340`,
`GUIScripts/MenuWindow.py:287–304`). The demo's `BALDUR.GAM` has the
party AI bit clear in the control flags at offset `0x60`
(`GAMImporter.cpp:128–135`, `Game.h:68`). The browser initializes Party
AI from that field and provides a checkbox that changes the same flag
for the live session. The override slot and manual orders still run
with Party AI disabled.

An attack command uses `Actor::CommandActor` with a direct target
(`GameControl.cpp:1836–1840`, `Actor.cpp:3821–3827`). `NIDSpecial3`
binds to `Attack` (`GameScript.cpp:832`), so the command lasts until
its target becomes invalid or the player gives a new command.

## 5. Hint and cursor law (`WindowManager::DrawMouse`/`DrawCursor`/`DrawTooltip`)

The hint and the cursor are one decision made per frame in `WindowManager::DrawMouse`
(`core/GUI/WindowManager.cpp:478–497`):

- `cursorPos = EventMgr::MousePos()` and `tooltipPos = cursorPos` — the hint is **centered on the
  pointer by design**: `Tooltip::Draw` (`core/GUI/Tooltip.cpp:107–126`) does `Region textr(pos,
textSize); textr.x -= textr.w / 2;` under the comment "the tooltip is centered at pos", and with a
  background also `textr.h = maxs.h; textr.y = pos.y - textr.h / 2;`, then `Print` with
  `IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE`.
- Only PST lifts it: `if (HasFeature(GFFlags::ONSCREEN_TEXT) && gc && gc->IsOverLastActor(tooltipPos))
tooltipPos.y -= gc->GetOverheadOffset();` (`:486–491`, the method at `GameControl.h:225`). `ONSCREEN_TEXT` = "OnScreenText"
  (`Interface.cpp:1447`); BG2 does not set it, so BG2 never lifts.
- **The arrow is not drawn at all while a hint with text is up**:
  `if (tooltip.tt.TextSize().IsZero() || HasFeature(GFFlags::ONSCREEN_TEXT)) DrawCursor(cursorPos);`
  (`:493–495`). `DrawCursor` has exactly this one call site, so on BG2 the unrolling paper
  (`TooltipBackground`, `Tooltip.h:14–33`: `margin = 5` at `:17`, `animationPos` at `:16`) _is_
  the pointer visual while the hint shows. `TooltipBackground::Draw` (`Tooltip.cpp:47–80`) widens
  the text region by `margin*2` and shifts it left by `margin` (`:49–50`), blits the paper and then
  the two curls (`:63–68`), clips the screen to the unrolled region (`:71`), and advances
  `animationPos` towards `min(MaxTextSize().w, rgn.w) + left.w + right.w` (`:74–79`). The port ends
  the paper one pixel inside the right curl's drawn edge where upstream stops at
  `animationPos + 1 − leftW − rightW` (`:57–58`) — the two agree for classic `TOOLSCRL` (w 10,
  xpos 9) and differ for BG2:EE's curl (w 15, xpos 7), which is why it is a marked deviation
  ([`2026-11-30-to-12-03.md` "tooltip right curl gap"](../../../../docs/engine/archive/decisions/2026-11-30-to-12-03.md#2026-12-02--tooltip-right-curl-gap-the-paper-reaches-the-curl)).
  Both cases are pinned in
  [the engine's tooltip geometry test](../../../engine/test/gui-tooltip.test.js).
- Draw order is cursor then tooltip (`:494–496`), so even where both exist the hint wins the pixel.
- **Port addition (STATWHY-1).** The paper holds three lines; upstream cuts off the rest. A longer text gets a dark plate
  beside the pointer, wholly on the screen, and the arrow stays.

`DrawCursor` (`:499–529`): `if (cursorFeedback & MOUSE_NO_CURSOR) return;`; sprite priority
`gameWin->View::Cursor()` ("gamewin cursor trumps all (we use this for drag items)") →
`hoverWin->Cursor()` → `(EventMgr::MouseDown()) ? CursorMouseDown : CursorMouseUp`; then
`hoverWin->IsDisabledCursor()` blits with `GREY | BLENDED` and `ColorGray`, else `BlitSprite(cur, pos)`.
There is **no hot-spot offset anywhere**: `pos` is the sprite's top-left corner (`:524`, `:527`),
so a cursor BAM's first pixel is its hot spot — a reader looking for a separate hot-spot field
should stop; the hint test pins that the arrow is blitted exactly at `MousePos()`.
`CursorMouseUp`/`CursorMouseDown` are `WindowManager` statics (`WindowManager.h:45–46`), assigned from
`Cursors[0]`/`Cursors[1]` in `Interface.cpp:1223–1224` (cleared `:679–680`). Virtuals: `View::Cursor()`
returns `cursor` (`View.h:253`), `View::IsDisabledCursor()` (`View.h:184`), overridden by
`Window::Cursor()/IsDisabledCursor()` (`Window.h:128–129`) and `GameControl::Cursor()/IsDisabledCursor()`
(`GameControl.h:196,123`).

The table those statics point into is filled by `Interface::LoadSprites` (`Interface.cpp:1194–1224`, called
from `MainInit` `:548`): `MainCursorsImage` (assigned `:1516`) is loaded, and either — for a BAM —
`GetFrame(0, i)` runs once per cycle frame (`:1197–1204`), or — for a non-BAM pack — `"{resref}{NN}"`
names are read with a two-digit index until 99 or the **first miss** (`:1206–1218`; an odd index is the
pressed frame). Fewer than `IE_CURSOR_WAY` (46, `includes/ie_cursors.h:36`) loaded cursors is fatal: `ThrowException` (`:1219–1221`).
`Cursors` (`Interface.h:376`) is then what `GameControl::GetTargetActionCursor`
(`GameControl.cpp:1263–1289`) indexes for the talk/attack/cast/defend/pick sprites, and
`GameControl::SetTargetMode` (`:2683–2691`) **installs** that sprite on the portrait window
(`GetWindow(0, "PORTWIN")` → `Window::SetCursor`, the alias registered by `PortraitWindow.py:261`) —
upstream has no separate cursor channel, so a target mode reaches the pointer purely through
`DrawCursor`'s priority chain; `ResetTargetMode` (`:2661–2665`) runs the same call with `None`, i.e.
`SetCursor(nullptr)`.

`DrawTooltip` (`:531–586`): `MOUSE_NO_TOOLTIPS` returns (:533); a held press pushes `TooltipTime`
(:538–540); `ToolTipDelay` applies **only while the text is empty** (:543); the `DS_TOOLTIP`
sound plays once per reset, after stopping the previous handle and only when the text is non-empty
(:557–568, pinned in [the engine's tooltip-sound test](../../../engine/test/r1486-tooltip-sound.test.js));
then the position is clamped with
`halfW = TextSize().w / 2 + 16`, `halfH = TextSize().h / 2 + 11`,
`pos.x = Clamp(pos.x, halfW, screen.w − halfW)`, `pos.y = Clamp(pos.y, halfW, screen.h − halfH)`
(:576–580 — the y lower bound using `halfW` is an upstream quirk we keep).

That clamp is where the hint can look wrong and still be upstream-faithful, so it is pinned
line by line in [the hint and cursor test](../../test/interface/interaction.tooltip.test.js):
an 18×10 text gives `halfW = 25`, `halfH = 16`, so a hint at the top-left corner lands at
`(25, 25)` — the same `halfW` on both axes, not `(25, 16)` — a hint one pixel off the
bottom-right lands at `(screen.w − 25, screen.h − 16)`, and on a screen narrower than
`2 · halfW` the `hi < lo` case yields `lo` because `Clamp` is `max(lo, min(n, hi))`
(`includes/globals.h:263–266`). The same file pins the three draw-side laws that make the
hint readable: `ToolTipDelay` applies **only while the text is empty** (so the first paint is
exactly at `TooltipTime + delay`), a held press pushes `TooltipTime` to now, and `DrawMouse` blits no
arrow while `TextSize()` is non-zero — including the `MOUSE_NO_TOOLTIPS` case, where the arrow comes
back. Two corrections the probes measured (**TT30-2/3**, r2122): **the delay is not 500 ms** — it is
`Interface::ApplyTooltipDelay` (`Interface.cpp:4257–4274`, applied at `:479`): `Tooltips × 25` for
everything but PST (`× 21`, and `0 → 0`), with the highest setting meaning _never_;
a real BG2:EE boot with `Tooltips` 50 therefore waits **1250 ms**. And the constant does **not** only
gate the first hint: the text is sticky, because `DrawTooltip` re-arms `TooltipTime` only while a press
is held and the hint only changes when `TooltipTime` does — measured `t=1380` painting `T1` while `T2`
was already hovered, a press at `t=1390` refreshing to `T2`, nothing-hovered keeping it at `t=1400`,
and a press at `t=1410` clearing it. Upstream behaves the same. Port deviation (rule 25; TIPLIVE-1): a hint that is
on screen takes the new text of what the pointer rests on, without a sound, so the health of a creature is the one of now and the
hint goes when the creature dies or walks away.

The size the clamp consumes is measured, not guessed: `Tooltip::SetText` (`Tooltip.cpp:89–100`)
hands the font `metrics.size = background->MaxTextSize()` — `(background.w − 2·margin,
background.h)`, `:42–45` — with `forceBreak`, so a hint wraps at the paper's inner width on the
strict `lineW + w > stop->w` boundary (`core/GUI/TextSystem/Font.cpp:574–575`) and its height is
`LineHeight × lines` (`:657`); with no background the fallback is `128×128` (`Tooltip.cpp:95`) and
the text does not wrap at all. That is pinned in
[the hint-size test](../../test/interface/interaction.tooltip-size.test.js): a 40 px paper
gives `MaxTextSize` `(30, 20)`, "abcde" (30 px) stays on one line because the boundary is strict,
"abcdef" (36 px) breaks mid-word to a 30×20 box, a `setMargin(0)` paper fits the 36 px word again,
and `setText` re-arms the unroll through `background->Reset()` (`:98–99`, `:22–30`).

The text comes from the hovered view: `Window::TooltipText()` (`Window.cpp:226–231`) →
`hoverView->TooltipText()`, with `Button::TooltipText()` (`Button.cpp:396–437`) reading the control's
`Tooltip` strref and an equipped item's `tooltips.2da` entry (`ItemMgr.h:29 tooltipTable`,
`Item.h:123 ieStrRef Tooltip`); worldmap points of interest use `WorldMap.h:66 GetTooltip`. **A
world-space actor hint does exist** — `GameControl::TooltipText` (`GameControl.cpp:1196–1261`) builds
`Name\nHP/MaxHP` (or `Name\n<injured>` for a wounded creature) and is reachable because
`Interface.cpp:879` parents the game control on the game window, so `Window::TooltipText` asks it while
the pointer is over the world. The port implements it; measuring it was TT30-1's whole finding (12
assertions, the doc said otherwise).

### Who may hold the keyboard

`Window::DispatchKey` sends a key to `keyView` and then to the window's event proxy
(`Interface.cpp:878–882`), so **the focus answer of a view is a routing decision**, not a cosmetic flag:
a view that cannot lock focus is not a key target at all. Two overrides carry the whole of it, and both
are one line upstream:

- **`GameControl::CanLockFocus()` is `return true`, unconditionally** (`GameControl.h:140`). The base
  view answers `!(flags & (IgnoreEvents|Disabled))` (`View.cpp:643–648`), and entering a dialog or a
  cutscene _sets_ `IgnoreEvents` (`GameControl.cpp:2739,2819`) — so a port that inherits the base answer
  drops the world view's focus exactly when the world must keep it: Space stops pausing, `=`/digits stop
  selecting, and ESC falls through to `Window::OnKeyPress`'s arm that hides the game window (KEY30-1,
  r2122).
- **`SpanSelector::CanLockFocus()` is `false`** (`TextArea.h:127`). The dialog option rows are a click
  target; letting them lock the focus means a click on the option _margin_ takes the keyboard, and the
  next typed character is dispatched to a view with no text target (KEY30-2, r2122).

`EventMgr`'s repeat counter is `static unsigned char` (`EventMgr.cpp:190`), so a held key's
`e.repeats` wraps 255 → 0 → 1 and the hotkey chain re-fires every 256 presses (KEY30-3, r2122). The
live hotkey law is `RegisterHotKeyCallback`/`UnRegisterHotKeyCallback` plus `WindowManager::HotKey`;
`Interface::KeyPressed`, `WindowManager::OnSpecialKeyPress` and `EventMgr::RegisterKeyPressCallback` do
not exist in this master (disproved by measurement, round 32).

**Host stand-ins, retired (rule 13):** the browser-native `title=`/`aria-label` hint that
stood in for `DrawTooltip` on CHUI buttons is **gone** — `packages/host/src/windows.js` sets no
`title`/`aria-label` on a control, and the tooltip a player sees is
`WindowManager.drawTooltip` (`core/GUI/WindowManager.js:657`, reached from `drawWindows`
`:491` ≡ `WindowManager.cpp:531–586`). The host's DOM cursor canvas is gone too (r1058):
`DrawCursor` (`WindowManager.js` ≡ `WindowManager.cpp:499–527`) is the visible path and
`SDLVideo.js:236` disables the browser cursor so it cannot double the engine arrow.

The last interim seam on the cursor path is **gone too** (wave 34, SEAM-CURSOR-1):
`boot.js getGameCursor` — the "interim host seam" for chrome panes that no longer exist —
was deleted, because nothing under `apps/` called it and every fact it computed had a ported
home: the target-action sprite (`GameControl::GetTargetActionCursor`, `GameControl.cpp:1263–1289`,
installed by `SetTargetMode`, `:2683–2691`), the world cursor (`GameControl::Cursor`, the
`MouseDown` index) and the hidden-in-cutscene rule (`Interface::Cursor`). The test that used it
now pins the engine's own answer (`getTargetActionCursor(Talk)` is CURSORS frame `(0, 18)`), so
the seam is not survived by a copy of itself.

## 6. Door targets (round 73)

Hover law (`GameControl::UpdateCursor`, law detail in [`doors.md`](../world/doors.md) §11):
`overMe = area->TMap->GetDoor(pos)` (`:1389`) runs **before** the InfoPoint and
container overrides (`:1399–1425`) — a door beats travel spots and piles under
the cursor, first HitTest winner in ARE record order (`TileMap.cpp:75–80` ≡
`TileMap.getDoor`, `TileMap.js:142`). A door failing `Visible()` blanks `overMe` **without falling
through** (`:1385–1390`): a hidden door swallows what is beneath it.

Click law (`PerformSelectedAction :2361` → `GameControl::HandleDoor :2036–2064`):
plain left click on a door stamps `TRIGGER_CLICKED (0x70)` with the actor's
globalId **on the door** (`:2048–2051`) and queues ToggleDoor `int0 = door
globalId` (`:2056–2060`) — **even on a locked door**: the refusal is the
opcode's law (`DoorLocked` + `TRIGGER_FAILEDTOOPEN`, [`doors.md`](../world/doors.md) §8),
not the click's. ToggleDoor carries its own walk limb
(`MoveNearerTo` via `Door.getClosestApproach`, `Door.js:436`, `Actions.cpp:2654`) and re-waits
(`SetWait(1)`) until in range. ATTACK modal on a door → BashDoor (`:2048–2050`).

## 7. Engine selection law — `Game::SelectActor` (round 672, Batch 295)

Pinned by `batch295-game-selectactor.test.js`. `SelectActor(actor, select, flags)`
(`Game.cpp:578–642`) is the engine-side selection primitive the host rectangle /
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

## 8. Touch-input law — one shared `EventMgr::TouchInputEnabled` static (round 1216)

Pinned by `touch-static-parity.test.js`. GemRB keeps touch state as a **class
static**, not per-instance (`GUI/EventMgr.cpp:47–49`: `DCDelay=250`,
`DPDelay=250`, `TouchInputEnabled=false`); every reader consults the one value:

- **Latch** — `Interface::Setup` sets it once, right after `InitVideo`:
  `config.TouchInput < 0 ? VideoDriver->TouchInputEnabled() : config.TouchInput`
  (`Interface.cpp:322`; `CoreSettings.TouchInput` defaults −1, `InterfaceConfig.h`).
  The driver probe is the video boundary (`Video.h:146 TouchInputEnabled()`).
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
  circle by **1.4 on touch, else 1.1** (`Projectile.cpp:2176`); the `IsTouchGUI`
  trigger is `return EventMgr::TouchInputEnabled` (`Triggers.cpp:4322–4325`).
  No host may set a private touch flag — the engine owns the latch (rule 13);
  hosts only supply the video driver's probe.

A single touch refreshes the hovered actor and cursor at both press and release
before the mouse handler runs. A one-finger gesture starts selection only when
either axis exceeds the drag radius from the press, unless a target mode is active
(`GameControl.cpp:1574–1688`).

## Gap

What the executable test cannot reach, and why: the test drives `UpdateCursor`
with a synthetic area, so it pins the **decision** (EA → cursor, the gray
bit, the target-mode overrides), not the **routing** that feeds it — the OS
event becoming `EventMgr::MousePos`, `WindowManager` walking the window list and
hit-testing each one before dispatching into the game window
(`HIT_TEST`, `WindowManager.cpp:360–361,383`), and the
queued `WA_*` action actually running in `Contract`/`MoveNearerTo`. Those need
a live area and an input device; `packages/engine-docs/test/world/doors.md`'s test pins the
door share through the same synthetic seam. A real click end-to-end stays a
host/e2e concern (rule 8: e2e is skipped until full code parity).

## The click of a script (SCRIPTCLICK-1)

`ClickLButtonObject` and its family press the mouse on a place of the map. Upstream hands that place over as one of the screen
(`GSUtils.cpp:261`). The port's `GameControl.clickMap` turns it into the place on the screen first, at any zoom, and afterwards the
real pointer counts again. The tutorial of Baldur's Gate selects with it who is to act.

## Lists and items in a page (PAGESTILL-1, WHEELLIST-1, DRAGTWICE-1, DRAGDROP-1)

- **A page stands still.** Upstream gives every window a bar of its own as soon as its content is taller than it
  (`ScrollView.cpp:178–202`), and the content only grows: one control that stood outside for a moment is enough. Then the wheel and
  a drag moved all controls away from the picture behind them. A window read from a game's file is drawn for its exact size, so
  here it never scrolls as a whole.
- **The wheel moves a list.** Over a page it goes to the bar beside the pointer, at most 250 points away and at the same
  height, one row at a time. Upstream scrolls the window instead, so the items in a shop, a container or on the ground
  moved only by their bar. A page with an event proxy (`SetEventProxy`) gives the wheel to that, as before.
- **An item can be dragged again and again.** `Control::DragOperation` picks the item up in a timer (`Control.cpp:234–251`) and
  keeps the timer after it ran. The next drag from that place was refused, and its release taken for a click. A drop in the same
  sweep as the pick-up found an empty hand. Both are mended in the control.
- **Icewind Dale II** binds its slots to the variable `ItemButton` (`iwd2/GUIINV.py:117`), and a control takes only what comes from
  one of the same variable (`Control.cpp:253–263`): nothing could be dragged to the ground or onto the figure. Its slots have no
  variable here. Its list of the ground also took the last row for its position (`:146`) and jumped there with every item.
- **An item can be dropped in another window (DROPACROSS-1).** Upstream gives the release to the window of the press alone
  (`WindowManager.cpp:408–418`), so an item on its way to a portrait stayed in the hand until a second click. Here the control under the
  pointer gets it, if it takes items. [Test](../../../engine/test/gui-windowmanager.test.js)

## What stands on a portrait (PORTRAITFLAG-1)

The EE games print `hit points/maximum` in the top row, a port addition (`PortraitWindow.js` `addHPLabel`). Upstream
puts the dialogue, shop and level-up icons there (`PortraitWindow.py:219–226`), so the level-up cross covered the last
digit. In the EE games the cross stands at the **top right edge** (owner directive 2026-12-24). While it shows, the hit
points are centred in the room on its left, wide enough for "129/129". The dialogue and shop icons go under that row, the
effect icons stay at the bottom.

## The portrait pane re-derives its slots every refresh (r2116)

`GUIPortraitWindowUpdate` walks `GetPortraitButtons(Window)` **on every call**
(`PortraitWindow.py:384`), and that walk is what _creates_ the generated slots: when the party is
larger than the six authored controls, `GetPortraitButtons` appends `controlId 1000+i` buttons for
the rest, up to `MaxPartySize` (`:100–141`; the config is clamped to 1..10 at
`InterfaceConfig.cpp:178–179`). The port captured the button list once, when the pane was bound, so a
party that grew past six afterwards never got slots 6…9: no picture, no HP overlay, no status icons,
and **no way to select those members from the bar at all** (`PORT26-PT-1`). The pane now re-derives
the list each refresh and runs the one-time setup per button through a `WeakSet`, so the actions and
anchors are bound exactly once and a new slot appears on the first refresh after the party grows.

Two neighbouring laws from the same round: the blood overlay is set through
`Button.SetHorizontalOverlay`, whose binding clamps its argument to `[0,1]` before the call
(`GUIScript.cpp:2453–2458`) — with `hp > maxHP` the port stored clip 2 and
`Button::SetHorizontalOverlay`'s `Clipping > clip` restart test (`Button.cpp:671`) restarted the tint
animation every refresh (`PORT26-PT-2`). And the port keeps one documented deviation:
`PortraitWindow.py:386` tests only `pcID > GetPartySize()`, while the port also requires a resolvable
actor, because a roster with an `InParty` hole (`Game::DelPC`, `Game.cpp:262–277`, splices without
renumbering) makes upstream draw a blank slot and then raise `Actor not found` from `GetPlayerName`
(`PORT26-PT-3`).

Nothing else can drop a portrait: the leave path — sheet → Reform Party → Remove → confirm →
`GemRB.LeaveParty` → `Game::LeaveParty` — matches the oracle end to end (74/74 roster, 75/76 reform,
75/76 bar), and the three other member-drop paths (`BCS LeaveParty()`, `DelPC`, `JoinParty`'s
`portrait.2da` swap) cannot fire from the party bar.

The reform window hides every place without a companion and leaves the number of those who must go blank when it
is 0 (REFORMSLOT-1). Upstream stops after the first empty place (`PartyReform.py:41–43`) and prints a bare 0.

Two kept deviations guard the Remove step. `UpdateReformWindow` clears the Remove action for an
exportable selection, where `PartyReform.py:31–35` leaves an earlier callback bound (party20-F4).
The confirm handler refuses when its slot no longer holds the companion the prompt named.
`RemovePlayerConfirm` (`PartyReform.py:78–87`) calls `LeaveParty(select)`, and `GET_ACTOR_GLOBAL`
resolves a number up to 1000 through `FindPC` at confirm time (`GUIScript.cpp:123–129`). Upstream's prompt
is not modal, so two Remove presses leave two prompts: after the first leave the next companion
shifts into the slot, and upstream's second confirm would dismiss them (party20-F3).
The prompt also lies on the page that asked it, two bright "Remove" buttons side by side, so the
port shows it as a modal window over the greyed page and gives each portrait its owner's name as a
tooltip, where upstream shows the slot's number (**port deviation, rule 25; REFORMASK-1**).
`gui-partyreform.test.js` pins all of this.

## Overhead text runs on the live clock, and the option sliders quantise (r2117)

Two laws the GUI reaches through `core->Time` and `core->GetDictionary()`, both pinned in
`r2117-round27-pins.test.js`:

- **A floating string's lifetime scales with the frame rate.** `OverHeadText::SetText`'s queue gap is
  `(150 + 30·lines) · TicksPerSec / DefaultTicksPerSec` (`OverHeadText.cpp:51`) and the display
  start is `core->Time.Ticks2Ms(gameTime)` (`:140`), i.e. `ticks·1000/DefaultTicksPerSec` in an
  `unsigned int` (`Interface.h:118`). The port's `OverHeadText.svc()` hard-coded `ticksPerSec = 15`, so
  with any non-default Maximum Frame Rate a string lived 1800 ms instead of the clock's
  `1800·ticksPerSec/15` (3600 ms at 60 fps), the PST anti-overlap gap never scaled, and an out-of-range
  tick count did not wrap. It now reads the live clock and keeps 15 only as the fallback
  (SCREENTEXT-27-1/2).
- **A slider option is `factor · knob`, written back on bind.** `Control_SetVarAssoc`
  (`GUIScript.cpp:1864–1881`) binds, then for a slider runs `UpdateState(value)` and stores
  `factor · GetPosition()` (`Slider.cpp:84–90`). `UpdateState` divides by the factor and **keeps the
  knob where it is when the step exceeds `KnobStepsCount`** — so a config value past `steps·factor`
  persists a value derived from the current knob, not the config value. Upstream's
  `Keyboard Scroll Speed = 64` (11 steps, factor 5) therefore becomes 0 when Gameplay Options opens; the
  port's default is inside the range ([KEYSCROLL-1](options-window.md#keyboard-scroll-speed-keyscroll-1)). The page used to clamp into range before the bind and restore the raw
  value after it, which is a different law twice. 17 slider sites share `optSlider`, and
  `gameplayOptionDefaults` now agrees with the vendored `unhardcoded/shared/defaults.ini`
  (OPT-27-1/2). The Hotkeys stub is one function (`GUIOPT.py:528–531`), not two (OPT-27-4).

## The window pack and the scroll bar's value law (r2118)

- **The pack is chosen by the script, from the screen and the install.** `GUICommon.GetWindowPack()`
  (`GUICommon.py:21–53`) reads `SV_WIDTH`/`SV_HEIGHT`, `GameCheck.IsPST/IsBG1/IsAnyEE`,
  `HasWideScreenMod()` and `HasResource(pack, RES_CHU, 1)`, and returns `GUIW20` (h≥1500) → `GUIW19`
  (h≥768 ∧ w≥1920) → `GUIW13` (h≥768 ∧ w>1200) → `GUIW10` (the port takes `GUIW10` first, see the
  [message window](message-window-and-action-bar.md#chu-pack-selection-getwindowpack)); the non-EE chain is `GUIW10` @768 →
  `GUIW08` @600 → the family default (`GUIWORLD` for PST, `GUIW` otherwise); a wide-screen-modded
  non-BG1/PST install always takes `GUIW10`. The port now answers this from both GUI facades
  (`GUICommon.windowPack(svc)`), so a host-less boot resolves the same pack a hosted one does, and the
  host asks the engine (`eng.getWindowPack()`) instead of computing its own. **One deviation, marked
  and ledgered:** the EE arm's final `GUIW10` is guarded by the same `HasResource` probe as the
  branches above it, because PST:EE ships only `GUIWORLD` and `GUIW08` — unguarded, PST:EE called
  `LoadWindow` on a pack that does not exist and had no HUD at all (WP28-2).
- **A scroll bar's range and value are `value_t`, and `Clamp<int>` narrows before clamping.**
  `Init` stores `SliderPxRange()` through `SetValueRange(0, …)` as an unsigned value (a bar shorter
  than its chrome gets 4294967281, not −15); `AxisPosFromValue` uses `std::round`'s
  away-from-zero tie rule; and `ScrollBySteps` narrows **both** range endpoints to `int` before the
  clamp (`ScrollBar.cpp:88–91`, `globals.h:263–266`), so a bar still on `BindDictVariable`'s default
  `(0, value_t max)` collapses to 0 rather than stepping. The press branches of `OnMouseDown` issue no
  repaint of their own — the only redraw comes from `SetValue` when the value actually moves
  (`Control.cpp:124–130`). `Font::StringSizeWidth` truncates **every** glyph advance to `ieWord`
  (`Font.cpp:553`), the first one included (TA28-1…5).
