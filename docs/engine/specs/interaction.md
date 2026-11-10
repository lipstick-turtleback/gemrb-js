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
`TryToPick` (`GameControl.cpp:1820–1841`) walks actors → containers → doors in that order —
so **actors win over containers at the same pixel** (`hoverTarget`). Doors are ST_DOOR targets;
AR ground containers (spec [`containers.md`](containers.md)) are ST_CONTAINER.

## 3. Walk first (`GameControl.cpp:2313`)

`ST_DOOR`/`ST_CONTAINER`/`ST_TRAVEL` targets are walked to before the action is executed. GemRB
has **no distance check at all** for talking/attacking (`DoAction` just enqueues `WA_*`
unconditionally — `GSUtils.cpp:1512–1560` builds the action, range never inspected) — the script
side may refuse but the click always queues.

## 4. Our deviations (all in `interaction.js` comments)

- `INTERACT_RANGE_PX = 48` + walk-then-act: click on an out-of-range target orders a walk with
  goal distance `INTERACT_RANGE_PX` (`Movable.walkTo(dest, goalPx)`), and the action executes
  when `destination === null` (arrival signal, `movable.js`). The range gate applies at **order
  time only**: on arrival the queued action runs unconditionally, because the nav grid parks only
  within one cell (12 px) of the requested circle and GemRB has no range gate at all
  (`GSUtils.cpp:1512–1560`) — a second strict re-check would fight the grid's quantization.
  Chosen because a walk sim on a web page wants touch-friendly, deterministic feedback.
- **Left click never attacks**: hostile hover defaults to plain walk (attack is menu-only). One
  accidental click must not start a crime in a first-look web viewer. `defaultActionFor`:
  disabled container → null (walk); unlocked container → `open`; locked container → `move`
  (walk to it — then the menu); talkable + has dialog → `talk`; hostile → null.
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
!trapDetected || trapped`), Bash open.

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

## 8. Hover info chip (web host, not engine)

`apps/web/main.js updateActorTip` paints a DOM chip above the hovered actor's head every frame
(`draw()` phase 3), showing name / `hp cur/max` / race+class (CRE bytes resolved through the IDS
tables) / hostility word. **Deviation:** upstream tooltips exist only for GUI chrome — the
Tooltip widget class (`GUI/Tooltip.h:35`, built by `Interface::CreateTooltip`
`Interface.cpp:1973`, hung on the `WindowManager` `WindowManager.cpp:37`), content fed from
`tooltips.2da` (`ItemMgr.h:29 tooltipTable`) via `Item.h:123 ieStrRef Tooltip`, plus worldmap
points of interest (`WorldMap.h:66 GetTooltip`) — **no world-space actor tooltip exists
anywhere in the tree**. The chip is a web-native convenience (text → DOM per the rendering
split); every field it shows is live sim state read-only: `hp/hpMax` from Actor, race/class
from the parsed CRE, and the same hostility verdict as §1 (`isHostileTo` → _hostile_,
`isTalkable` → _talkable_, else _friendly_). It never mutates the sim (rule 5); the PC is
excluded. It sits alongside the canvas hover-HP bar, not instead of it.
