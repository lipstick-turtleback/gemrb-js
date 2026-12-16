# Round 12 audit — display messages, the dialog/settings window, and the game clock

Three read-only sweeps against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior
wins, rule 11), run 2026-12-16. Probe scripts, dumps and the per-audit reports stay in
`grb-tmp/round12/{messages,dialog,time}/` (rule 16); this page is the consolidated record and was
written **before** any fix (rule 20).

Totals across the three sweeps: **269 assertions, 257 matched the oracle, 12 mismatches** — all 12
inside the seven findings below. Each id family was checked free before use
(`grep -c <family> docs/engine/found-issues*.md` → 0).

## 1. Display messages and overhead text (`MWD-`)

Oracle read whole: `core/DisplayMessage.cpp/.h`, `core/Scriptable/OverHeadText.cpp/.h`,
`core/GUI/TextSystem/Font.h:82–88`, `core/GameData.cpp:564–576`, `core/GameScript/GSUtils.cpp:468–557`,
`core/Interface.cpp:1354–1379,3024–3043,4051–4101`, `TLKImporter.cpp:401–424`,
`GUIScript.cpp:12050–12068`, `GUIScripts/{MessageWindow,GUIDefines,GUICommon,GUIMW}.py`.
Port read: `core/DisplayMessage.js`, `core/Scriptable/OverHeadText.js`, `core/GUI/TextSystem/{Font,TextContainer}.js`,
`core/GUI/{Label,Button,GameControl,View,WorldMapControl}.js`, `boot.js`'s display bag, `GUIScripts/GUICommon.js`.
124 assertions, 7 failing.

| id        | pri | port location                                                                                                                         | oracle cite                                                                                                                                                                   | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | state     |
| --------- | --- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **MWD-1** | P3  | `core/DisplayMessage.js:331` (`typeof color === "number" ? this.getColor(color) : color`), reached from `GUIScripts/GUICommon.js:660` | `core/DisplayMessage.cpp:201–207,262–265`; `DisplayMessage.h:120,122`; `GUIScripts/GUICommon.py:132–134`                                                                      | Upstream has **two** `DisplayString(ieStrRef, …)` overloads — `GUIColors` and `const Color&` — resolved by type. The port fuses them behind `typeof color === "number"`, so a **packed** colour is decoded as a GUIColors ordinal: `GUICommon.gain` passes the literal `0xffffffff` where upstream passes `ColorWhite`, so `getColorName(4294967295)` → `""` → the cache-miss `ColorRed` (`GameData.cpp:566–570`), and the level-up / chargen "gained a special ability" line paints `FF0000FF` instead of `FFFFFFFF`.                                                                                                                             | confirmed |
| **MWD-2** | P2  | `core/Scriptable/OverHeadText.js:75` + `core/GUI/TextSystem/Font.js:36–41`                                                            | `core/GUI/TextSystem/Font.h:82–88` (`Color fg; Color bg;`, `PrintColors(const Color& fg…) : fg(fg)` by **value**); `OverHeadText.cpp:141–152,163–166`; `GameData.cpp:564–571` | `PrintColors` stores the caller's `Color` **by reference** where upstream stores a value member, so the overhead fade (`fontColor.fg.a = 255 - time`) writes straight into the shared `colors.2da` cache entry (`boot.js:4225` → `getColor` → the map's own `Color`). That colour's alpha is then permanently overwritten — measured 254 after one fade, 154 later — and because `msg.color` stays `ColorBlack` the next draw re-resolves the dimmed entry, so every later overhead line for that owner type paints at the last faded alpha for the rest of the session. Same class as `DM-1` (r1855).                                             | confirmed |
| **MWD-3** | P2  | `boot.js:4223–4265` (the `DisplayMessage` bag), `:5744` (the only later mutation); dead reads at `core/DisplayMessage.js:436,450`     | `core/DisplayMessage.cpp:378,395` (both gate on `core->HasFeature(GFFlags::ONSCREEN_TEXT)`); `core/GUI/GameControl.cpp:611–621,2876–2885`; `unhardcoded/pst/gemrb.ini:136`    | `displaymsg.services.hasFeature` is never supplied, so both `ONSCREEN_TEXT` limbs are dead. On PST (the only game whose `gemrb.ini` sets `OnScreenText = 1`) `DisplayMsgCentered` never calls `GameControl::SetDisplayText` — "lost an item", "inventory full, item dropped", "got an item" and every "can't save here" reason land in the log — and `DisplayMsgAtLocation` never floats "door locked"/"container locked"/pickpocket results over the object. The port wires the `setDisplayText` seam at `boot.js:4234–4240` _for that line_ and implements the banner (`GameControl.js:892`), so the producer of a wired consumer can never run. | confirmed |

Recorded, not findings: `GemRB.DisplayString`'s optional `PartyID` limb has no port counterpart but no
shipped script passes a third argument; `DisplayConstantStringName(HCStrings, const Color&, …)` has no
port overload, and a sweep of all 43 in-tree call sites finds only GUIColors ordinals (equivalent);
`getAllColors`'s silent `{}` when `colors.2da` is missing is unreachable in production (a rule-12 smell).

## 2. The options window (`GUIOPT-`)

Oracle read: `GUIScripts/GUIOPT.py` (whole file) and `GUIOPTControls.py`; the reply core of
`core/DialogHandler.cpp` with its `GUIScripts/GUIOPT.py` twin. Port read: `GUIScripts/GUIOPT.js`,
`core/DialogHandler.js`, `core/GUI/TextArea.js`'s span selector. 52 assertions, 3 failing — the dialog
core itself (reply scan, digit keys, option rows/numbering/margins/colours, arrow-key scroll,
`HandleGUIBehaviour` flags, GOTO/EXIT/journal/action blocks, Enter on Continue) is clean.

| id           | pri | port location                                                | oracle cite                                                                                                    | finding                                                                                                                                                                                                                                                                          | state     |
| ------------ | --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **GUIOPT-1** | P3  | `GUIScripts/GUIOPT.js:88` (`bindOptionsWindow`)              | `GUIScripts/GUIOPT.py:35` (`Container.CloseContainerWindow()`, the **first** statement of `InitOptionsWindow`) | Opening Options while a (non-modal) loot window is up leaves the chest open, `MSGWIN`/`ACTWIN` hidden and the close sound unplayed; upstream closes the container window before building the options frame.                                                                      | confirmed |
| **GUIOPT-2** | P3  | `GUIScripts/GUIOPT.js:177` (`openQuitMsgWindow`)             | `GUIScripts/GUIOPT.py:483–484` (`if QuitMsgWindow: return`)                                                    | There is no re-entrancy guard: Options → _Quit Game_, then the AskAndExit hotkey, loads a **second** quit dialog over the first (the port keeps no `QuitMsgWindow` global).                                                                                                      | confirmed |
| **GUIOPT-3** | P4  | `GUIScripts/GUIOPT.js:383` (the three `BitsPerPixel` radios) | `GUIScripts/GUIOPT.py:153–155,180–182` + `GUIOPTControls.py:51,64`                                             | Upstream passes `action = DisplayHelpBPP` (which sets `OPTHELP` to 17205) with `focusedText = 17205`, `defaultText = 18038`; the port passes `name: 17205, help: 18038` and **no press action**, so choosing a colour depth shows the generic page help instead of the BPP text. | confirmed |

Unconfirmed, recorded: `GUIOPT.js:483` guards _Environmental Audio_ by control presence where upstream
tests `not IsAnyEE()` — needs EE CHU data from `_blobs_` to settle.

## 3. The game clock (`CLK12-`)

Oracle read: `core/GlobalTimer.cpp` (whole file), `core/Interface.cpp:473–478,1053–1102`,
`core/Game.cpp`'s `AdvanceTime`, `includes/TimeStruct` users, `GUIScripts/GUIOPTExtra.py:142`,
`unhardcoded/{bg2,pst}/gemrb.ini`, `inimeta.2da:4`. Port read: `core/GlobalTimer.js`, `core/Interface.js`
(`applyMaximumFrameRate`, `mainLoopFrame`), `core/Core.js` (`TimeStruct`), `core/Game.js`, `boot.js`'s
tick wiring. 93 assertions, 2 failing.

| id          | pri | port location                                                                                   | oracle cite                                                                                                               | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | state     |
| ----------- | --- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **CLK12-1** | P2  | `boot.js:7181` (`new GlobalTimer({ time: { ticksPerSec: timeStruct.defaultTicksPerSec, … } })`) | `core/GlobalTimer.cpp:111` divides by `core->Time.ticksPerSec`, set by `Interface.cpp:473–478` (`Maximum Frame Rate / 2`) | The timer holds a **snapshot of the constant** 15, while the frame gate in the same boot (`:7534,:7557`) reads the live `timeStruct.ticksPerSec` that `applyMaximumFrameRate` (`Interface.js:4086–4102`, called at `boot.js:4847`) mutates. Any `Maximum Frame Rate` above 30 therefore releases `GameLoop` faster than the clock ticks: `GameTime`/`RealTime` cap at 15/s (60 → 15 instead of 30; 45 → 15 instead of 22), so a 90-tick round takes 6 s of wall clock instead of 3 and an 8-hour rest 40 min instead of 20. The option's own description (`GUIOPTExtra.py:142`) promises exactly the opposite. Invisible at the 30 default, which is why every clock test hard-codes `ticksPerSec: 15`. | confirmed |

Disproven in the sweep, with dispositions in the report: the day/night song seam, `RestParty`'s
`!repeat || first.repeat` arms, `Timer.setInterval` underflow, the signed `lastGameUpdate` comparison,
the "Heal Party on Rest" double-marker, `GUIJRNL`'s editor title, the projectile step count, the
spawn-timer wrap, and the documented `GlobalTimer` remainder deviation.

## 4. Oracle names the briefs guessed wrong

`core/GUI/GUIMW.cpp`, `core/GUI/MessageWindow.{cpp,h}`, `GUIScripts/GUIMW.py`, `Interface::DisplayMsg`,
`Interface::DisplayString`, `Interface::GetMessageWindow`, `Interface::FloatMessage`, `displays/` (no
such directory), `GUI/GUIOPT.cpp`, `displays/Dialog*.cpp`, `SetPlayerResponse`, `GetPlayerResponse`,
`SetLastDialog`, `StartDialog`/`EndDialog` (bindings), `GetGameTick`, `core/Timer.cpp`,
`core/Tickable.cpp`, `class Tickable`, `Interface::Update`, and a "time stat" in `GemRB.GetPlayerStat`
do not exist. `GUIOPT.py` is the **settings menu**, not a reply window: replies are `SpanSelector` rows
on the message text area, the colours are OPTIONS/HOVER/SELECTED (SELECTED overwritten by the speaker's
major colour), and the row count is unbounded — there is no four-to-six row layout and no
hostile/thief/pay/quest/day-time colour variant.
