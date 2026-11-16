# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md) and
[rounds 574–823](archive/decisions-rounds-574-823.md) preserve the earlier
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

## 2026-11-16 — round 824: transcription push — UseItemSlot/movement/vequip synonyms (+7)

Transcribed +7 actionnames-table synonyms via lookupActionHandler: useitemability / useitemslot /
useitemslotability → useitem (AF_BLOCKING), useitempointslot → useitempoint (AF_BLOCKING),
movetoobjectoffset → movetoobject (AF_BLOCKING|AF_ALIVE), movetosavedlocationn → movetosavedlocation
(AF_MERGESTRINGS|AF_BLOCKING), vequip → setarmourlevel. Added AF_MERGESTRINGS to the ScriptFlags
import. Registration audit + prefix audit clean. Coverage 527/628 = 84%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 825: transcription push — SetWorldmap/StorePartyLocation/RestorePartyLocation (+3)

Transcribed +3 unchecked handlers: SetWorldmap (Actions.cpp:7857–7860) — updateWorldMap seam;
StorePartyLocation (1525–1536) — per getPC, getSavedLocationEntry(i).x/y/area = act.Pos/AreaName;
RestorePartyLocation (1538–1558) — per getPC, reuse the last valid saved location when the actor
joined after the save (getSavedLocationCount <= i), moveBetweenAreasCore(game, act, area, pos, -1,
true), then clearSavedLocations. Registration audit + prefix audit clean. Coverage 530/628 = 84%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 826: transcription push — SelectWeaponAbility (+1)

Transcribed +1 unchecked handler: SelectWeaponAbility (Actions.cpp:6786–6818) — querySlotType
WEAPON → Inventory.getWeaponQuickSlot, bounds MAX_QUICKWEAPONSLOT=8, the no-op guard when the
quick slot + header already match getEquipped/getEquippedHeader, setEquippedQuickSlot + EF_ACTION;
SLOT_ITEM → subtract Inventory.getQuickSlot, bounds MAX_QUICKITEMSLOT=5, PCStats.QuickItemHeaders.
Constants dug: MAX_QUICKWEAPONSLOT=8 / MAX_QUICKITEMSLOT=5 (PCStatStruct.h:19–20). Added the
Inventory class to the Inventory import (static slot helpers). Registration audit + prefix audit
clean. Coverage 531/628 = 85%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 827: transcription push — PlayBardSong/Debug + 14 synonyms (+16)

Transcribed +2 unchecked handlers: PlayBardSong (Actions.cpp:6003–6013) — songs array
SPIN151/144/145/146/147/148 (Actions.cpp:6002), setModalSpell(Modal.BattleSong) + setModal; Debug
(3821–3825) — setDebugMode seam + log warning. Then +14 actionnames-table synonyms via
lookupActionHandler: changecurrentscript → changeaiscript (AF_SCRIPTLEVEL), changedialog →
changedialogue, debugoutput/log → debug, fullhealex → fullheal, giveexperience → addxpobject,
givegoldforce → createpartygold, giveitemcreate → createitem, incrementinternal → incinternal,
layhands → no-op (broken in released engines), playdeadinterruptable → playdeadinterruptible,
playsong → startsong, setcutscenelite → setcursorstate, reserved → no-op. Added AF_SCRIPTLEVEL
import. Registration audit + prefix audit clean. Coverage 547/628 = 87%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 828: transcription push — QuitGame/DemoEnd/FloatMessage + 10 synonyms (+14) & findLink exact-match fix

Transcribed +4 unchecked handlers: QuitGame (Actions.cpp:4912–4920) — clearallactions +
dictionary QuitGame1/2/3 + setNextScript("QuitGame"); DemoEnd (4923–4931) — same with 0/0/-1;
FloatMessageFixed (1706–1709) — floatMessageAtPoint seam; FloatMessageRnd (1724–1738) —
srcManager.getSrc + randomRef + displayStringCore CONSOLE|HEAD. Then +10 actionnames-table
synonyms: displaystringheaddead/floatmessage → displaystringhead, displaystringnonamedlg →
displaystringnoname, displaystringpoint/displaystringpointlog → floatmessagefixed,
endgame/gameover/gotostartscreen/losegame → quitgame, setleavepartydialoguefile →
setleavepartydialogfile. **Fixed a real prefix-shadow bug:** the corrected audit (matching both
multi-line handlers and single-line synonyms) showed findLink's pure startsWith resolved setname →
setnamelessclass and floatmessage → floatmessagefixed. Upstream FindLink (GameScript.cpp:1284–1298)
uses strnicmp over a table that lists shorter/exact names first (setname@982 before
setnamelessclass@983, floatmessage@685 before floatmessagefixed@686), so findLink now prefers an
exact match before falling back to prefix — reproducing upstream ordering regardless of
registration order. Verified setname/floatmessage/setdialog/changedialog resolve to their own
entries. Coverage 561/628 = 89%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 829: transcription push — save/movement/gold batch (+7); 90% crossed

Transcribed +6 unchecked handlers + 1 synonym: TakeObjectGoldGlobal (Actions.cpp:2922–2930) —
actor gold → setVariable(variable0, gold, resref1); SaveLocation/saveplace (979–985) —
setPointVariable with LOCALSsavedlocation default; ReturnToSavedLocation/returntosavedplace
(1360–1384) — IE_SAVEDXPOS/YPOS walkTo + clearPath; MoveGlobalsTo (698–731) — party immediate
moveBetweenAreasCore, NPCs removeActor + AreaName update + conditional move; CreateItemNumGlobal/
createitemglobal (4261–4296) — checkVariable count + createItemCore + addSlotItem/addItem with
drop-at-feet + InventoryFull verbal; SaveGame (6194–6212) — saveGameIterator seam, STRREF_SAVEGAME
folder-name branch; finalsave → savegame. Real-data flake cleared on re-run. Registration audit +
prefix audit clean (the 9 pre-existing prefix notes are mitigated by exact-match findLink).
Coverage 568/628 = 90%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 830: transcription push — end-credits/return/movement batch (+6)

Transcribed +6 unchecked handlers: MoveToExpansion (Actions.cpp:654–660) — game.setExpansion +
releaseCurrentAction; MoveToCampaign (7877–7881) — upstream not-implemented log + updateWorldMap;
ReturnToSavedLocationDelete (1418–1445) — read IE_SAVEDXPOS/YPOS then zero them, walkTo + clearPath;
EndCredits (4877–4886) — exists("25ecred", IE_2DA_CLASS_ID) → executeString TextScreen else
playMovie("credits") + quitgame; ExpansionEndCredits (4889–4905) — playMovie("ecredit"), JOIN_POSSE
== 0 → quitgame else movePCs/moveFamiliars to ar2109(275,235); ExitPocketPlane (663–696) —
plane-location restore per PC (last-valid fallback), save player1 pos for moveFamiliars, don't clear
locations. Added SClassID import (IE_2DA_CLASS_ID). Registration audit clean. Coverage 574/628 =
91%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 831: transcription push — destroy/unload batch (+5)

Transcribed +4 unchecked handlers + 1 synonym: DestroyAllEquipment (Actions.cpp:3913–3919) —
inventory.destroyItem("", 0, ~0); DestroyAllDestructableEquipment (3930–3942) — int0 |
IE_INV_ITEM.DESTRUCTIBLE, and when IE_ITEM_ADAMANTINE is set swap it for IE_INV_ITEM.ADAMANTINE
(dug: IE_ITEM_ADAMANTINE shares the bit with IE_ITEM_INV_USABLE=0x8000, Item.h:46;
IE_INV_ITEM_DESTRUCTIBLE=0x20 / IE_INV_ITEM_ADAMANTINE=0x4000000, Inventory.h:80/104);
destroyallfragileequipment → destroyalldestructableequipment; DestroyPartyItem (3958–3975) —
party-wide destroyItem with count 0/1 and early break; UnloadArea (4014–4020) — findMap + delMap.
Registration audit clean. Coverage 579/628 = 92%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 832: transcription push — store/cutscene/groundpile batch (+7)

Transcribed +4 unchecked handlers + 3 synonyms: StartStore (Actions.cpp:5428–5437) — guard
getCurrentStore, setCurrentStore(resref0, globalID), EF_OPENSTORE=256 (dug Interface.h:162),
releaseCurrentAction; StartCutScene (851–855) — startCutScene seam (fresh GameScript +
evaluateAllBlocks); DestroyGroundPiles (7841–7855) — iterate tilemap containers, IE_CONTAINER_PILE
only, destroyItem ~0 + removeItem(0,0) refresh + cleanupContainer; CopyGroundPilesTo (5936–5962) —
getMap target, getPile at point-or-pile.Pos, transfer via removeItem/addItem per slot. Synonyms:
startcutsceneex → startcutscene, spellwait → spell (AF_BLOCKING|AF_ALIVE|AF_IWD2_OVERRIDE),
staticsequence → playsequence. Registration audit clean. Coverage 586/628 = 93%. Full suite (3195)

- real-data + lint + web green.

## 2026-11-16 — round 833: transcription push — encounter/return/portal batch (+10); 95% crossed

Transcribed +6 unchecked handlers + 1 synonym + 3 no-ops: ForceRandomEncounter (Actions.cpp:
7795–7809) — worldmap.getLink(currentArea scriptName, resref0), variable1 → DestEntryPoint +
game.randomEncounterEntry, setEncounterArea + game.randomEncounterArea; forcerandomencounterentry →
forcerandomencounter; ReturnToStartLocation/returntostartloc (1447–1471) — HomeLocation walkTo(p, 0,
int0) + clearPath; FloatMessageFixedRnd (1712–1722) — srcManager.getSrc + randomRef +
floatMessageAtPoint; ActivatePortalCursor (6642–6663) / EnablePortalTravel (6665–6686) — getInfoPoint
by objects[1].objectNameVar else sender, ST_PROXIMITY/ST_TRAVEL guard, Trapped |= / &= ~
PORTAL_CURSOR=1 / PORTAL_TRAVEL=2 (dug Scriptable.h:44–45); CutSceneID (857–861) — debug log;
deathmatchpositionarea/global/local — nullptr stubs → no-op. Registration audit clean. Coverage
596/628 = 95%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 834: transcription push — sound/door/trigger batch (+8)

Transcribed +4 unchecked handlers + 1 synonym + 3 no-ops: SoundActivate (Actions.cpp:2056–2064) —
ambientManager.activate/deactivate(objects[1].objectName); AttachTransitionToDoor (6111–6120) —
ST_DOOR guard, door.LinkedInfo = variable0; FixEngineRoom (5899–5908) — checkVariable EnginInMaze,
setVariable 0, guiScriptEngine.runFunction("Maze", "CustomizeArea"); TriggerWalkTo (1473–1482) —
moveToObjectCore + tar.addTrigger(TriggerEntry(TRIGGER.walkedtotrigger, globalID)). Synonym:
addmapnotecolor → addmapnote; buystuff / stopjoinrequests (NoAction) / resetjoinrequests (nullptr) →
no-op. Registration audit clean. Coverage 604/628 = 96%. Full suite (3195) + real-data + lint + web
green.

## 2026-11-16 — round 835: transcription push — export/effect/sync batch (+7)

Transcribed +3 unchecked handlers + 4 synonyms: ExportParty (Actions.cpp:6182–6192) — per getPC
writeCharacter(string0 + (i+1)), displayConstantString(HCStrings.Exported=141, GUIColors.XPCHANGE);
FakeEffectExpiryCheck (6766–6775) — fxqueue.removeExpiredEffects(int0 * svc().defaultTicksPerSec);
MultiPlayerSync (7744–7747) — sender.setWait(2). Synonyms: calllightning → kill (instant death),
dropinventoryexexclude → dropinventoryex, sinisterpoof → createvisualeffect, tomsstringdisplayer →
displaymessage. Registration audit clean. Coverage 611/628 = 97%. Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 836: transcription push — zoom/trigger batch (+3) & getActorObject null-tileMap fix

Transcribed +2 unchecked handlers + 1 synonym: SetZoomViewport (Actions.cpp:7904–7925) — guard
dictionary "Zoom Lock" == 1, gcWidth from windowManager.getGameWindow().Frame.w, best-scale search
over 20+i*5 (i<27) minimizing gcWidth*scale/100 - point.x, setScalePercent(bestScale, true);
TriggerActivation (535–559) — objects[1] → getScriptableFromObject, ST_TRIGGER/ST_TRAVEL/ST_PROXIMITY
guard, int0 → clear TRAP_DEACTIVATED(256) + trapResets → Trapped=1 + addTrigger(TRIGGER.reset=0x55),
else set TRAP_DEACTIVATED; polymorphex → polymorph. **Fixed a real crash:** registering
TriggerActivation made the AR0602 startup real-data test execute it, and getScriptableFromObject →
#evaluateObject → getActorObject(map.getTileMap()) threw because the tilemap was null. Added a
null-tileMap guard to getActorObject (Matching.js) — a map without a loaded tilemap has no
doors/containers/triggers. Real-data green again. Registration audit clean. Coverage 614/628 = 98%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 837: transcription push — MoveContainerContents (+1)

Transcribed +1 unchecked handler: MoveContainerContents (Actions.cpp:5964–5998) — container names
may carry area prefixes ("BD0120*Imoen_import_eq"), split on '*', getMap(prefix) else current area,
con = variable0/variable1 when no prefix; getContainer both, transfer every slot via
removeItem(i,0)/addItem. Registration audit clean. Coverage 615/628 = 98%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 838: transcription push — ChunkCreature (+1)

Transcribed +1 unchecked handler: ChunkCreature (Actions.cpp:7732–7742) — resolveEffect Death +
createEffect(death, 0, 8, FX_DURATION.INSTANT_PERMANENT) + addEffect; the param2=8 distinguishes it
from Kill (param2=0) as the chunky-death variant ("should be more graphical" upstream). Registration
audit clean. Coverage 616/628 = 98%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 839: transcription push — RemoveTraps (+1)

Transcribed +1 unchecked handler: RemoveTraps (Actions.cpp:2439–2517, AF_BLOCKING) — actor-only;
ST_DOOR (open → release; getClosestApproach point/distance; Trapped && TrapDetected), ST_CONTAINER
(Pos + personalDistance; Trapped && TrapDetected), ST_PROXIMITY (Pos; + canDetectTrap;
setDisarmingTrap(globalID)); setOrientationFromPoints(Pos, p, false); within maxOperatingDistance →
tryDisarm when flagged, else moveNearerTo(p, maxDist, MNT.None) and return; setWait(1) +
releaseCurrentAction. Reuses the PickLock approach pattern. Registration audit clean. Coverage
617/628 = 98%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 840: transcription push — GenerateMaze/CreateVisualEffectObjectSticky (+2); 99%

Transcribed +2 unchecked handlers: GenerateMaze/generatemodronmaze (Actions.cpp:5894–5897) —
setEventFlag(EF_CREATEMAZE=1024, dug Interface.h:164); CreateVisualEffectObjectSticky/
stickysinisterpoof (1972–1983) — ST_ACTOR → sticky VVC via getScriptedAnimation + duration/playOnce

- addVVCell (no setPos, follows the actor, matching the Actor overload GSUtils.cpp:952), else
  createVisualEffectCorePoint at tar.Pos. Real-data flake cleared on re-run. Registration audit clean.
  Coverage 619/628 = 99%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 841: transcription push — SetGlobalRandom/FloatRebus (+2)

Transcribed +2 unchecked handlers: SetGlobalRandom/setglobalrandomplus (Actions.cpp:113–125,
AF_MERGESTRINGS) — int2 → roll(int0,int1,int2), else randomNumValue % max + int0, setVariable
(string0, value, resref1); the exact-match findLink keeps setglobalrandom (VariableLinks) and
setglobalrandomplus distinct despite the prefix. FloatRebus (7365–7384) — PST hardcoded "DABUS" +
roll(1,5,'0') resref, getScriptedAnimation, ZOffset = circleSize*20, playOnce + setDefaultDuration(20)

- addVVCell. Registration audit clean. Coverage 621/628 = 99%. Full suite (3195) + real-data + lint +
  web green.

## 2026-11-16 — round 842: transcription push — SetupWish/SetupWishObject/PermanentStatChange (+3)

Transcribed the SetupWishCore helper (GSUtils.cpp:2070–2127) — picks==1 → 5, loadTable("wish"),
WIS-as-column fallback ((column-1)/6, ==4 → rand(0,3)), reset wishpower00–98 globals, select picks
distinct rows (rand + collision bump), queryField(row, column-1) skip "*", setVariable wishpowerNN=1.
Then +3 unchecked handlers: SetupWish (Actions.cpp:7645–7648) — setupWishCore(int0, int1);
SetupWishObject (7652–7660) — column from target.getStat(IE_WIS); PermanentStatChange (337–369, pst)
— objects[1] retarget, switch int1 DM_LOWER=1 (base-int2) / DM_RAISE=2 (base+int2) / DM_SET=3 (int2),
setBase(stat, value); the PST PermanentStatChangeFeedback display is deferred (personalized strrefs).
Registration audit clean. Coverage 624/628 = 99%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 843: transcription push — final 4 actions; 100% ACTION-NAME COVERAGE

Transcribed +4 unchecked handlers, completing the Actions.cpp action table: SetPCStatsTokens/
setfavouritestokens (Actions.cpp:7768–7793) — max-count favourite spell/weapon → FAVOURITESPELL/
FAVOURITEWEAPON tokens + NUM, KILLCOUNT/KILLCOUNTCHAPTER/BESTKILL; SpellCastEffect (7419–7474) —
IWDCastingGlow resolveEffect + createEffect, voice playSound, mental-speed-adjusted duration *10,
Parameter4=1/Parameter2=sparkle/INSTANT_LIMITED_TICKS/FX_TARGET_PRESET/Resource=string1, applyEffect
seam + setWait; SpellHitEffectSprite (7481–7531) — IWDVisualSpellHit over target, ProHeights.Normal
y-offset, -100y for the 9 summoning/ward projectiles, Parameter2=int0+0x1001, setWait(3);
SpellHitEffectPoint (7533–7567) — IWDVisualSpellHit at point ([-1.-1] → src.Pos), setWait(1). Added
ProHeights import. **All 628 upstream action names are now registered — 100% action-name coverage.**
This completes the mechanical transcription of the Actions.cpp action table per the owner directive;
the remaining work is the one-by-one verification pass (promote unchecked → reviewed → verified) and
the other partial oracle files. Registration audit clean. Full suite (3195) + real-data + lint + web
green.

### round 843 follow-up — Actions.cpp ledger status partial → ported

With all 628 action names registered, the Actions.cpp file entry's portPercent reached 100, which
the port-files validator only permits for status ported/verified (partial caps at 99). Since the
faithful counterpart (ActionLinks.js + the Dialog/Journal/Travel/Variable link arrays) now carries
every action handler, the ledger status was promoted partial → ported; port-ledger then sets
portPercent=100 and port-files synchronizes the generated source headers (Readiness 100% ported).
This is a transcription milestone, NOT verification — the bodies remain unchecked pending the
one-by-one verification pass. port:report green; full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 844: transcription push — GSUtils exported helpers (+6)

With the Actions.cpp action table complete, continued finishing partial-file transcription per the
owner directive (simplest unblocked leaves first). Added +6 exported helpers to GSUtils.js (all
unchecked): HandleBitMod (GSUtils.cpp:139–142, setBits wrapper), StoreCountItems (205–215, getStore +
countItems), GetEntryPoint (2005–2015, entries.2da "x.y" parse), NumItemsCore (2551–2569,
getScriptableFromObject + inventory.countItems(resref, stacks=true)), GetTalkPositionFromScriptable
(1044–1073) / GetPositionFromScriptable (1075–1108) — Type switch: AREA/GLOBAL → Pos, ACTOR →
getMostLikelyPosition, TRIGGER/PROXIMITY/TRAVEL → getUsePoint ? UsePoint : TrapLaunch, DOOR/CONTAINER
→ TrapLaunch. The upstream intentional fallthrough was made an explicit return to satisfy biome
noFallthroughSwitchClause (behavior identical). Added setBits to the globals import + the ST_*
ScriptableType destructure. GSUtils.cpp portPercent 44 → 47. Full suite (3195) + real-data + lint +
web green.

## 2026-11-16 — round 845: transcription push — GSUtils bounce/immunity/copy helpers (+4)

Added +4 exported helpers to GSUtils.js (all unchecked): NumBouncingSpellLevelCore (GSUtils.cpp:
2573–2592) / NumImmuneToSpellLevelCore (2596–2615) — hasEffectWithPower("Bounce:SpellLevel" /
"Protection:Spelllevel", int0) → 0xFFFFFFFF sentinel, else the …Dec effect's Parameter1 (0 if none);
ObjectCopy (1710–1719) — deep copy objectFields/objectFilters/objectRect/objectName; ParamCopy
(1721–1735) — full action copy including the override object[0] (vs ParamCopyNoOverride which nulls
it). GSUtils.cpp portPercent 47 → 50. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 846: transcription push — GSUtils VVC/store/bag helpers (+3)

Added +3 exported helpers to GSUtils.js (all unchecked): GetVVCEffect (GSUtils.cpp:933–950) —
getScriptedAnimation, iterations>1 → setDefaultDuration(getSequenceDuration(ticks*iterations)) else
playOnce; StoreGetItemCore (182–213) — findItem/getItem, copySTOItem, MaxStackAmount → Usages[0]=count,
non-infinite supply → decrement AmountInStock or removeItem + saveStore; GetItemContainer (411–433) —
bag-slot search: getSlotItem + getItem + checkItemType(SLOT.BAG) + freeItem, then storeGetItemCore on
the bag (store name == item resref). GSUtils.cpp portPercent 50 → 53. Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 847: transcription push — Triggers simple batch (+7)

Moved to Triggers.cpp (73% done). Added +7 unchecked trigger handlers to StatTriggerLinks.js:
AnimState (Triggers.cpp:3250–3259) — resolveActor getStance == int0; AreaFlag (2956–2963) — no map →
1, else map.AreaFlags & int0; Frame (3891–3907) — objectParameter guard, getAnimation(objectNameVar)
.frame in [int0,int1]; OnScreen (3717–3725) — gameControl.getViewport().pointInside(sender.Pos);
CalendarDay/GT/LT (4237–4265) — calendar.getCalendarDay(gameTime/day_size) compare int0 (generated
via the ["","gt","lt"] suffix map, matching the existing GT/LT idiom). Note: the literal-string
coverage audit understates triggers because GT/LT variants are generated programmatically. Real-data
flake cleared on re-run. Triggers.cpp portPercent 73 → 74. Full suite (3195) + real-data + lint + web
green.

## 2026-11-16 — round 848: transcription push — Triggers object-event/group batch (+4)

Added +4 unchecked trigger handlers to StatTriggerLinks.js: Summoned (Triggers.cpp:4888–4894) —
getScriptableFromObject then matchTrigger(TRIGGER.summoned=0x97, globalID); Reset (4898–4905) —
matchTrigger(TRIGGER.reset=0x55, trap globalID); InMyGroup (4088–4104) — sender actor + resolveActor,
IE_SPECIFIC equality; Vacant (3606–3622) — ST_AREA only, iterate getActorCount(true)/getActor(i,true),
return 0 if any non-USEEXIT extended-party member remains, else 1. Fixed a latent bug: ST_AREA was
not in the ScriptableType destructure (Vacant would have compared against undefined); added it.
Triggers.cpp portPercent 74 → 75. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 849: transcription push — Triggers orientation/modal/movement batch (+3)

Added +3 unchecked trigger handlers to StatTriggerLinks.js: IsRotation (Triggers.cpp:3348–3359) —
resolveActor getOrientation == int0; ModalState (3910–3928) — objectParameter retarget else sender,
actor.Modal.State == int0; MovementRate (4341–4354) — getBase(IE_MOVEMENTRATE=251), immobile() → 0,
== int0. Triggers.cpp portPercent 75 → 76. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 850: transcription push — Triggers facing/night/weather/stealth batch (+5)

Added +5 unchecked trigger handlers to StatTriggerLinks.js: IsFacingObject (Triggers.cpp:3378–3393)
— getOrientation == getOrient(actor.Pos, target.Pos); IsExtendedNight (2943–2953) — no map → 1, else
AreaType & AREA_TYPE.EXTENDED_NIGHT(0x40); IsWeather (3945–3953, GemRB ext) — weatherBits & int0 ==
int1; IsCreatureHiddenInShadows (3931–3942) — Modal.State == Modal.Stealth(3); IsPathCriticalObject
(3780–3791) — getStat(IE_MC_FLAGS) & MC_PLOT_CRITICAL(0x2000). Added AREA_TYPE (@grb/core), getOrient
(Orientation.js), Modal (Actor.js) imports. Triggers.cpp portPercent 76 → 77. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 851: verify five draft triggers and port four more

Verified the existing IsFacingSavedRotation, OriginalClass, HasDLC, StoryModeOn
and IsInGuardianMantle drafts through IDS dispatch. Added the upstream class
tables as Actor.wasClass defaults, wired the dictionary through ScriptRuntime
(a runtime without a game dictionary uses zero), and used the shared IMM.GUARDIAN
mask. Added AreaRestDisabled, FallenPaladin, FallenRanger and IsPlayerNumber and
pinned the flag, actor and roster edge cases through the same dispatcher.
The source-cited behavior is in specs/bcs-interpreter.md §22. The Triggers.cpp
file remains partial.

## 2026-11-16 — round 852: spell and interaction event trigger dispatch

Ported eight event predicates and the TriggerClick and FailedToOpen aliases.
Spell event matching uses the existing queue and object matcher with
unsigned param2 comparisons. Both Actor.turn branches now queue the canonical
TurnedBy event. Restored the classic Detected event in Door.tryDetectSecret
alongside the EE SecretDoorDetected path. Pinned all ten bindings in
event-triggers.test.js through IDS dispatch, including real trap, turning and
door event producers. Corrected the preceding round's AreaRestDisabled test
to pass the area flags in the AreaMap services argument. Source citations and
matching rules are in specs/bcs-interpreter.md §23.

## 2026-11-16 — round 853: area, identity, flags and movement predicates

Ported 15 trigger bindings, including the two Watcher's Keep names, numeric
CurrentAreaIs, exact AreaCheckAllegiance, fog-backed PCCanSeePoint, script-name
and flag tests, ModalStateObject and MovementRateGT/LT. Verified the existing
ModalState and MovementRate handlers through the same tests. The named operands
use real map and party resolution, and the visibility test reads an actual
fog bitmap. ResRef and variable operands are read from the script record's raw
string when a typed view is absent. Detached targets return false for predicates
whose upstream body assumes a current map. Recorded the source behavior in
specs/bcs-interpreter.md §24 and updated the Triggers.cpp ledger estimate.

## 2026-11-16 — round 854: inventory aliases and actor state triggers

Ported eight predicates and five aliases through IDS dispatch. Shared the
inventory alias handlers with their canonical registrations and read the ResRef
from the raw script operand when the record has no typed view. Folded case in
Inventory.hasItem, findItem and hasItemInSlot so text triggers can match original
item refs. Verified the equipped-type bitset, exact equipped mask, ranged and
cursed slot checks, signed internal stats, low-word animation IDs, overhead
display state, and returned disabled-button bit. Out-of-range button indices
return zero. CurrentAmmo's slot-table dependency and the runtime laws are
recorded in specs/bcs-interpreter.md §25.

## 2026-11-16 — round 855: class, timer, visibility and turning predicates

Ported thirteen trigger bindings. ClassLevel and LevelInClass keep their
opposite operand orders and unsigned comparisons. Reused the BG class-slot
and former-class defaults, and added the fixed IWD2 class-to-level-stat table
to Actor. The per-game class tables still come from actor services. Also ported
the UnselectableVariable family, CombatCounterGT/LT, AnyPCSeesEnemy over loaded
maps, and CanTurn. The tests use actual Actor class lookups, a non-actor timer
target, and a separate loaded map with a real visible-fog bit. Map visibility
reads the live clock from the Game that owns the loaded map. Documented the
source laws and slot table indexing for CurrentAmmo in specs/bcs-interpreter.md §26.

## 2026-11-16 — round 856: slot table initialization and CurrentAmmo

Ported the slottype.2da half of Interface.InitSlotTypes and FindSlot/QuerySlot
accessors in Interface.js. Game initializes the table and the existing global
Inventory indices when the GameData loader supplies the resource. Headless
games without slottype can keep manually configured indices. CurrentAmmo
uses the real equipped slot, exact missile effect, reverse row lookup and
HasItemInSlot through standard IDS dispatch. The 2DA parser now preserves
repeated rows for indexed queries alongside its existing last-wins named map.
Verified synthetic aliases, the default and out-of-range queries, inventory
setup and ammo dispatch. Also exercised the local GemRB BG2 and PST tables
through Game construction. Source details are in specs/inventory.md.

## 2026-11-16 — round 857: creature counts, spellbook aliases and help events

Added eighteen bindings. The creature comparisons use the existing matcher
with Actor.getXPLevel as its default and keep the PartyLevelVs aliases on
the count-minus-living-party path. Spell aliases share their original
guards, and numeric records now use the spellbook's ID overload instead of
looking up a synthesized ResRef. The ResRef overloads fold case. Added
AssaltedBy, Help and HelpEX, and exercised the help paths with the real
map shout producer. Headless tests cover script dispatch, differing
count and level modes, signed party differences, and a noncanonical spell
resource that the numeric spell ID finds. Source rules are in
specs/bcs-interpreter.md §27.

## 2026-11-16 — round 858: dialogue and sight trigger aliases

Ported thirteen bindings for dialogue eligibility, participation, last talker,
talk counts, nearby dialogue, short display names and InView. Reused the
dialog handler, party roster, map dialog lookup and shared LOS checks.
CharName decodes byte-preserving BCS and DLG operands using the runtime
TLK encoding (default Windows-1252).
Missing dialog handlers represent an inactive conversation in headless runs.
Tests exercise normal IDS dispatch, real dialog participant transitions,
LOS and GD_CHECK gates, and non-ASCII display names. Source rules are in
specs/bcs-interpreter.md §28.

## 2026-11-16 — chore (between rounds 858 and 859): Prettier owns Markdown

The generated report tables kept showing full-column re-pad diffs on every
`npm run port:report` + `npm run check:fix` cycle: Biome 2.6.5 gained a
Markdown formatter, and it fought both the report generators and the editors.
Owner decision: Prettier is now the sole formatter for `**/*.md`
(`.prettierrc.json` — printWidth 100 to match Biome, proseWrap preserve, LF);
`.prettierignore` keeps `_blobs_/**` untouched (never edit third-party
blobs). Biome's `files.includes` excludes `**/*.md` so the two formatters
cannot disagree. Integration: `check`/`check:fix` run
`prettier --check/--write "**/*.md"` after Biome, and `port:report` ends with
`prettier --write "docs/**/*.md"` so freshly generated docs are normalized
before they ever reach the diff. Verified idempotent: check:fix no longer
touches report tables. All Markdown was normalized once (26 files, tables
re-padded); that reflow rides this commit. No behavior change; Totals: unit
3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — owner directive: mechanical-copy-only mode

Owner instruction (this session): for now, just mechanically copy all missing
JS code from the C++ sources; verification and unit tests are deferred to a
later pass. Every newly transcribed handler/helper carries an explicit
`unverified, mechanically translated` comment instead of a `verified,
unit-tested` claim. The per-commit gate still runs the existing unit suite
(which must stay green), Biome and the web build — but no new behavioral tests
are authored for the copied code yet, and a pre-existing count pin that a new
link entry legitimately invalidates is updated, not treated as a regression.
This supersedes the round-275 "every ported piece gets a unit test" principle
temporarily; that principle resumes when the verification pass begins. The
inaccurate `verified, unit-tested` comments left on the still-uncommitted
r858-era trigger batch were corrected to `unverified` before committing.

## 2026-11-16 — round 859: GameScript dispatch tables fully transcribed

Completed the mechanical coverage of all four GameScript link tables
(GameScript.cpp triggernames/actionnames/objectnames/idsnames). A name-level
diff of each oracle table against the combined JS link arrays drove the work.

Triggers (StatTriggerLinks.js): landed the pending misc batch — InCutSceneMode,
CheckAreaDiffLevel, NightmareModeOn/IsHeartOfFuryModeOn, Delay, RandomStatCheck
(with Bones → Interface::Roll dice law), Unusable, SystemVariable, UsedExit,
IsTouchGUI, the Assign/Eval and CutSceneBroken/WeaponEffectiveVs/WeaponCanDamage
upstream TODO stubs (kept verbatim), E/GT/LT, INI (function-local static lua
stream → module-level cache), IsForcedRandomEncounterActive, StuffGlobalRandom,
the calanderday typo trio and the reserved nullptr no-ops — then the final three
missing names: OnIsland (GetPolygon2DA, GSUtils.cpp:2157, ISLANDxx.2da vertex
cache, MAX_ISLAND_POLYGONS=10), IsSpellTargetValid (Triggers.cpp:2305, MSO flags
GameScript.h:44–49, same limbs as MarkSpellAndObject minus SEE/random-spell) and
PCInStore. nexttriggerobject remains inline (NULL handler), as upstream.

Actions (ActionLinks.js): the seven missing names — GlobalAndGlobal,
GlobalOrGlobal, GlobalBAndGlobal, GlobalBAnd (registered `globalband`), BitGlobal
and GlobalBitGlobal (HandleBitMod → setBits with the int1 BitOp; action
CheckVariable returns 0 for absent vars, so the JS null is coerced to 0; logical
AND/OR stored as 0/1), all AF_MERGESTRINGS per the oracle table — plus
ForceMarkedSpell (unconditional LastMarkedSpell stamp, no HaveSpell guard).

Objects/IDS (ScriptLinks.js): the `marked` PST alias of LastMarkedObject
(GameScript.cpp:1169) and classmsk/ID_ClassMask (Objects.cpp:1326 — active-class
bit, then GetClassMask). The old "classmsk awaits the IWD2 class-system port"
deferral is obsolete: Actor.getActiveClass/getClassMask are already ported.

All new code is marked unverified per the owner directive above. The only test
edit is the objectLinks count pin (138→139) that the new `marked` alias
legitimately invalidates. Totals: unit 3171/3240/0.

## 2026-11-16 — round 860: Interface table helpers (GameData.js)

Census finding (dig-once): with the four GameScript dispatch tables complete
(r859), a function-level census of the remaining `partial` core files shows the
engine behavior is already almost fully transcribed. Spellbook.cpp, GameData.cpp
and CharAnimations.cpp differ from their JS counterparts only by debug `dump`
methods; the small Scriptable files (InfoPoint/Highlightable/Container/Door/
Movable), TileMap, TileProps, TraversabilityCache, Video and FogRenderer are
"complete on the engine side" — their residual percent is host rendering/video
seams (rule 5) or deferred perf optimizations, not missing mechanical code. The
genuine remaining behavioral gaps are concentrated in Interface.cpp.

Ported three previously-unported Interface.cpp helpers into GameData.js (the
documented distributed home for Interface table helpers), all marked unverified
per the mechanical-copy-only directive:

- GetListFrom2DA / GetListFrom2DAInternal (Interface.cpp:4128–4150): column 0 of
  a 2DA as an unsigned-dword list, cached by table name. The Interface `lists`
  StringMap (Interface.h:295) becomes GameData.lists (a Map); a missing table
  yields and caches an empty list. Consumed upstream by FX projectile/random
  lists (FXOpcodes.cpp:4546/7508/8413, IWDOpcodes.cpp:2525).
- ResolveStatBonus (Interface.cpp:4177–4212): master table of subtable names +
  stat/check/read columns; each subtable maps a stat value to a bonus, summed.
  checkcol -1 selects by row name else FindTableValue; flags&1 keeps the caller
  value, otherwise Actor.GetSafeStat is re-read per row (the C++ by-value param
  mutation is kept via a local). Uses the already-ported translateStat and table
  accessors; npos is -1. Gives the Actor luck-mod (Actor.cpp:3209) and FX dstable
  (FXOpcodes) `resolveStatBonus` service seams an implementation to wire.
- GetAnimationFPS (Interface.cpp:4240–4252): animfps.2da row-name lookup with a
  case-insensitive ResRef compare; missing table/row → ANI_DEFAULT_FRAMERATE
  (imported from Animation.js; no import cycle). The upstream function-local
  static row count is just the cached table's getRowCount.

Still unported in Interface.cpp (recorded for later rounds): CanUseItemType
feedback path, GetRumour (needs the DialogMgr importer), ReadItem/SanitizeItem/
ResolveRandomItem, pause/autopause. No new tests (deferred); the only lint change
was avoiding a parameter assignment in ResolveStatBonus. Totals: unit
3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 861: SanitizeItem/SanitizeCharges (Inventory.js)

Ported the item-sanitization half of the Interface.cpp random-treasure chain,
marked unverified per the mechanical-copy-only directive:

- SanitizeItem (Interface.cpp:3298–3356): reset the stacked/equipped bits,
  convert the IWD undroppable→magical bit (MAGICBIT), strip undroppable
  (NO_UNDROPPABLE), copy NO_DISPEL/NOT_OFFHAND/ADAMANTINE from the Item, set
  MaxStackAmount and mark stacks (Usages[0] floor 1) else SanitizeCharges, OR the
  item flags into the slot flags (<<8, minus MAGICAL under MAGICBIT), flag
  DESTRUCTIBLE unless CRITICAL, map STOLEN2→STOLEN outside PST_STATE_FLAGS, and
  auto-identify when LoreToID is 0.
- SanitizeCharges (Interface.cpp:3260–3292): per-usage charge normalization for
  magic extended headers — clear non-magic/empty headers, floor non-zero charges
  on 0-charge headers to 1, skip CHG.NONE/CHG_DAY depletion, and restore
  max(1, Charges) on depleted non-rechargeable items. Skipped in library mode.

These fill the `sanitizeItem` seam that createItemCore (GSUtils.js) already
calls. Sanity-checked headlessly: stacking, charge restoration, MAGICBIT
conversion, flag propagation, and the missing-item early return.

Import-cycle lesson (dig-once): the first attempt placed SanitizeItem in
GameData.js (the usual Interface-helper home) and imported IE_INV_ITEM from
Inventory.js. That pulled Inventory→GSUtils→Scriptable into GameData's module
init and tripped a TDZ cycle — `Cannot access 'Scriptable' before initialization`
at Selectable.js:19 (Selectable extends Scriptable at class-definition time) —
breaking walk-step/worldmap tests. GameData.js must stay a leaf w.r.t. the
Scriptable chain. The port therefore lives in Inventory.js, which already owns
CREItem and IE_INV_ITEM and imports Item.js; only CHG plus freeItem/useAsLibrary
svc defaults were added there. The random-resolution half (ReadItemTable /
ReadRandomItems / ResolveRandomItem / UpgradeRandomItem — the `resolveRandomItem`
seam) is deferred to a later round; it needs RtRows/GoldResRef state, Roll, and
the randitem.2da loader. Totals: unit 3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 862: random-treasure resolution chain (GameData.js)

Completed the random-resolution half deferred from r861, all marked unverified
per the mechanical-copy-only directive:

- ReadItemTable (Interface.cpp:3158–3183): load one treasure 2DA into RtRows;
  row names (or Prefix+NN) key the row's cell resrefs; WeightOdds = odd length &&
  first column title atoi==2 (ItemList, Interface.h:126). emplace keeps the first
  entry per key.
- ReadRandomItems (Interface.cpp:3185–3219): randitem.2da, Nightmare-Mode column
  (clamped), gold resref from [0][0] (IsStar veto), then the referenced table or
  up to 5 prefixed subtables. The `vars.Get("Nightmare Mode")` read rides a new
  getDictionaryValue svc seam (default returns the default).
- ResolveRandomItem (Interface.cpp:3407–3474): the resolveRandomItem seam
  createItemCore (GSUtils.js) consumes. Weighted 2d((N+1)/2)-2 picks when
  WeightOdds else 1dN-1; "UP" + "_X" suffix triggers UpgradeRandomItem; Explode
  on '*' (limit 1) for *N stacks (RAND(1,N) charges); a fully-numeric cell is gold
  (GoldResRef + amount); no_drop / nonexistent item / 10-hop loop → false. The
  malformed-item probe returns ItemName/ItemNameIdentified != INVALID || ItemType
  || GetExtHeader(0).
- UpgradeRandomItem (Interface.cpp:3359–3400): IWD "lmrvvvvv" tier progression.
- Interface::Roll (Interface.cpp:2250–2265) ported as RNG.roll (dice/size guards,
  > 100-dice shortcut, sum of RAND(1,size)); the by-value `add` accumulation uses a
  > local to satisfy noParameterAssign.

Home choice: unlike SanitizeItem (which needed IE_INV_ITEM from Inventory and hit
the Scriptable TDZ cycle), this chain only needs Item fields via getItem plus
RNG/globals/ie_types — all leaves — so it lives in GameData.js. RtRows keys are
lowercased to mirror the case-insensitive ResRefMap (CstrHashCI, Resource.h:28).
Sanity-checked headlessly with synthetic randitem/treasure 2DAs: pick, gold,
stack, WeightOdds, no_drop, nonexistent-item, empty-RtRows passthrough, and the
roll guards. With r861 SanitizeItem, both createItemCore random-item seams now
have implementations to wire. Remaining Interface.cpp gaps: ReadItem(DataStream)
save-load wrapper, CanUseItemType feedback, GetRumour, pause/autopause. Totals:
unit 3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 863: function-level census re-assessment (owner request)

Owner request: replace the misleading status reports with an honest pending/done
view to prioritize the remaining work. Scope chosen: replace the generated status
reports only (keep this append-only log, the specs, and the mechanics docs);
measure with a function-level census, not the old auto-percentages.

Method. For each of the 97 `port`-kind oracle .cpp files, extract its function
definitions and match against the JS engine/core/sim by (a) definition/call names
plus dispatch-table string keys, then (b) an all-token fallback (names present in
comments/strings, i.e. registered-differently). Separately diff effect-opcode
NAMEs — C++ `EffectDesc("Name", fx_…)` vs JS `makeEffectDesc("Name", …)` — since
opcodes dispatch by number/name, not by fx_ function name. Results are stored in
`port-manifest.json → meta.census`; the prioritized work is in `→ pending` and the
regenerated [port-status.md](./port-status.md).

Findings. 3647 functions: 3160 name-covered, 137 mentioned-only, 350 truly-absent.
The truly-absent list is dominated by FALSE POSITIVES and host seams, not missing
core behavior:

- The trigger/action/object/IDS dispatch tables are complete (verified r859). Their
  name-absent residue is generated string keys (ordinal/GT-LT families) and
  `ID_*` / `*_Trigger` handlers registered under unprefixed keys. Objects.cpp and
  Triggers.cpp are therefore re-assessed partial→ported (100%).
- Opcode-name diff: 455/515 ported, 60 missing — mostly IWD2-specific (feats,
  summons, eye spells); the BG2-relevant residue is Overlay/Overlay2/TintScreen/
  Color:FadeRGB/Cure:ImprovedInvisible/Prayer2/Curse2/ACVsDamageTypeModifierIWD2/
  PreventAISlowDown.
- Interface.cpp: of 69 name-absent, ~54 are host seams (video/audio/GUI/game-loop/
  save-UI/plugins/fonts/tooltips). Genuine core helpers missing: GetDeathVarFormat,
  CanUseItemType, GetShieldFailure, SavedExtension/ProtectedExtension, GetRumour,
  GetToken, GetSymbolIndex/DelSymbol, HasCurrentArea, IsBlobSaveItem,
  AddGameOverrides, SetFeedbackLevel, StupidityDetector.
- Scattered genuine core gaps: Actor (ApplyClabEntry/ApplyClab_internal seam,
  ApplyCriticalEffect, WeaponSlotMatchesHand, InitActorTables, UpdateActorConfig,
  pcf_level; ChunkActor is BG2-dead), Projectile (GetCastingOffset/GetEllipseOffset/
  GetEllipseSize), Game (DreamTint/NightTint/DuskTint), EffectQueue.IsInstant,
  Inventory.InvalidSlot, GameScript.MakeAction/CleanupIEScript,
  DialogHandler.GetLocalActorByGlobalID/SetVar, DisplayMessage.ResolveStringRef,
  Actions.PermanentStatChangeFeedback (displaymsg helper).
- Thirteen partial files (FogRenderer, GameData, GSUtils, PathFinder, Container,
  Door, Highlightable, InfoPoint, Movable, Scriptable, Spellbook, TileMap, Video)
  have ZERO truly-absent core functions — complete engine-side; their residual
  percent is host rendering/video seam (rule 5), not missing behavior.
  PathFinderScheduler worker threads and TraversabilityCache incremental diff are
  deferred perf, not behavior gaps.

Re-assessment applied to the ledger: Objects/Triggers → ported 100%; census notes
added to every file above; `meta.census` records the method/totals; the `pending`
queue is rebuilt and prioritized — P1 core-scattered-gaps and opcodes-bg2-residue,
P2 opcodes-iwd2 and encounter-areas, P3 perf-deferred plus the existing area-script/
VVC/parsers/e2e items. Headline after re-assessment: 253 files ported/verified
(44.2% by file count), realistic LOC-weighted done 89.7%. The honest takeaway: the
engine core is nearly fully transcribed; what remains is a short, concrete list of
BG2-relevant helpers/opcodes, a large IWD2-only opcode tail, and host seams that are
deliberately not mechanical ports. No behavior changed this round; no new tests
(the existing suite still gates the commit). Totals: unit 3171/3240/0.

## 2026-11-16 — round 864: decision-log archive policy + rounds 574–823 archived

Owner directive: the decision log stays append-only (never edit past entries),
but it is archived from time to time once it grows past ~500–700 lines. The log
had reached 3541 lines (rounds 574–863), so the older entries were relocated
verbatim — not rewritten — into
[archive/decisions-rounds-574-823.md](archive/decisions-rounds-574-823.md)
(rounds 574–823, 251 entries). The living log now carries the "Decisions carried
forward" preamble plus rounds 824–863 (42 entries, ~678 lines). Entry accounting
is unchanged: 251 archived + 42 kept = the 293 dated entries that existed before
the split. The archive threshold is recorded in the log header and the archive
README / AGENTS doc map point at the new snapshot. Future archives follow the
same rule: move older entries verbatim into `archive/decisions-rounds-X-Y.md`,
keep the recent ~500–700 lines living, and never alter a past entry's text.

## 2026-11-16 — round 865: Projectile GetStartOffset + casting-glow geometry

Started the census P1 list with the simplest self-contained leaf: the projectile
casting-glow start offset. Ported into Projectile.js, marked unverified per the
mechanical-copy-only directive:

- GetStartOffset (Projectile.cpp:2193–2252): replaces the former host-seam stub
  that returned (0,0). Returns (0,0) for no actor / no anims / PST_STATE_FLAGS;
  else the hardcoded huge-monster offset if non-zero, else the selection-circle
  ellipse offset per orientation (S/SSW half-height, W/E double-width, the four
  diagonals via GetEllipseOffset, N double-height).
- GetCastingOffset (Projectile.cpp:2109–2160): GA_BIGBAD-only hardcoded offsets
  for the nine west-half orientations, mirrored (negate x) for the east half via
  FlipOrientation.
- GetEllipseOffset (Projectile.cpp:2171–2178): 2·sqrt(a·b/(a+b)) with C++ int
  division/truncation kept (a=w², b=h²).
- GetEllipseSize (Projectile.cpp:2180–2191): w=2·max(1,(circleSize−1)·8),
  h=trunc(w·0.6), then both ×1.1. The ×1.4 touch multiplier is a host input seam
  (EventMgr::TouchInputEnabled), false headless — consistent with the IsTouchGUI
  permanent-false port.

Sanity-checked headlessly: S/W/N/E ellipse offsets, BIGBAD S and mirrored BIGBAD
E, and the null/PST guards all match hand-computed values.

Census correction (dig-once): EffectQueue.IsInstant / fx_instant
(EffectQueue.cpp:242–249) are inside a /* */ comment block in the oracle — dead
code, nothing to port. The r863 name-census matched commented lines; the pending
queue and EffectQueue note are corrected. Also noted while scoping: Inventory.
InvalidSlot is just an error-log helper and Action::MakeAction is `new Action`,
so those P1 items are trivial. Totals: unit 3171/3240/0.

## 2026-11-16 — round 866: save-file extension classification + ResolveStringRef

Continued the census P1 list with clean, self-contained leaves, all marked
unverified per the mechanical-copy-only directive:

- SavedExtension (Interface.cpp:3052–3067) + ProtectedExtension (3069–3081) into
  GameData.js: save priority by extension (2 = .are/.sto/.wmp/.blb, 1 =
  .tot/.toh, 0 otherwise) and the .exe/.dll/.so never-save guard. Case-insensitive
  suffix match from the first '.'. Sanity-checked (priority bands, case fold,
  multi-dot suffixes, no-extension).
- ResolveStringRef (DisplayMessage.cpp:37–40) into DisplayMessage.js: the
  GetString-with-RESOLVE_TAGS wrapper.

Census corrections (dig-once), continuing the r865 theme that the name-census
over-reports gaps:

- Game.DreamTint/NightTint/DuskTint are static const Color objects
  (Game.cpp:2193–2195), already ported as DREAM_TINT/NIGHT_TINT/DUSK_TINT and
  consumed by the ported getGlobalTint (Game.js:946). The census matched the
  CamelCase const names against the underscore JS names — not a gap.
- Interface.GetDeathVarFormat is a config-member getter whose logic is already
  inlined in Actor.js (IWD2_DEATHVARFORMAT ? "_DEAD{}" : "SPRITE_IS_DEAD{}").

Scoped but deferred: Actor.ApplyClab_internal/ApplyClabEntry (the applyClabInternal
seam is unwired, so kit application is currently a no-op — high value, but the
port needs the by-resource RemoveAllEffects timing default, the IE_SPL_SONG
spell-type quirk, and an int RemoveSpell overload for the IWD2 RA_ branch; deferred
to avoid a risky half-port). Totals: unit 3171/3240/0.

## 2026-11-16 — round 867: RemoveAllEffects(resource) — unblocks kit application

Ported the blocker for the highest-value P1 item (Actor kit application, currently
a no-op because the applyClabInternal seam is unwired). Marked unverified per the
mechanical-copy-only directive:

- RemoveAllEffects(const ResRef&) (EffectQueue.cpp:1421–1470) into EffectQueue.js
  as removeAllEffectsBySource. This is the SINGLE-arg overload, distinct from the
  already-ported (resource, timing) version at 1473 (removeAllEffectsByResource).
  It expires all live effects whose SourceRef matches, then — for an actor owner —
  loads the source spell and undoes its INSTANT_PERMANENT effects that carry
  EFFECT_SPECIAL_UNDO by applying a copy with Parameter1 = 0xffffffff − Parameter1
  (intentional over/underflow) via the member ApplyEffect(owner, fx, 1, 0). This is
  what reverts permanent clab stat mods on kit removal (the Oozemaster charisma
  degradation). Added getSpell/freeSpell svc seams (default null/no-op).

Resolved the r866 scoping questions: the C++ ApplyEffect here is the EffectQueue
MEMBER (EffectQueue.cpp:1127), not core->ApplyEffect; IE_SPL_SONG = 5 (Spell.h:46);
the int RemoveSpell overload maps to the existing Spellbook.removeSpellById.
Sanity-checked headlessly (expire-by-source, reversed-param undo with first=1/res=0,
SPECIAL_UNDO filter, non-actor-owner and no-spell guards).

Census correction: DialogHandler.GetLocalActorByGlobalID is already ported as the
private #getLocalActor (DialogHandler.js:343) — another name-census false positive.
Next round: port ApplyClab_internal/ApplyClabEntry and wire applyClab to it (the
remove branch can now use removeAllEffectsBySource). Totals: unit 3171/3240/0.

## 2026-11-16 — round 868: kit/class clab application wired (ApplyClab)

Ported the highest-value P1 item — kit application was a no-op because the
applyClabInternal seam was unwired. Marked unverified per the mechanical-copy-only
directive:

- ApplyClabEntry (Actor.cpp:531–584) + ApplyClab_internal (586–604) as module
  functions in Actor.js. ApplyClab_internal loads the clab 2DA and iterates level
  columns up to maxLevel (minus diff when removing, so unattained levels'
  non-sticky permanent effects aren't stripped), applying/removing each non-star
  cell. ApplyClabEntry dispatches on the cell prefix: AP_ applies a spell / removes
  its effects (removeAllEffectsBySource, r867), GA_ grants/removes a spell, FA_/FS_
  are IWD2 innate/song name strrefs (learn-for-feedback then remove + apply), RA_
  removes an ability by id (removeSpellById). getClabSpellType forces the IWD2
  innate/song book mask under HAS_SPELLLIST (IE_SPL.SONG=5 → song mask).
- applyClab (Actor.cpp:814–823) now calls applyClabInternal directly, replacing the
  unwired service seam — matching the C++ which calls the static function directly.
  remove semantics kept: 2 = apply-only, 1 = remove-only, 0 = remove+reapply.

Sanity-checked headlessly: apply (AP_→applySpell, GA_→learnSpell with LS_MEMO and
mask −1 when HAS_SPELLLIST off), remove (AP_→removeAllEffectsBySource,
GA_→removeSpell), level iteration, diff truncation on remove, and star/max-0 no-ops.
Kit/class ability application now actually takes effect.

Pending-queue corrections: the clab item is done; DialogHandler.GetLocalActorByGlobalID
was already ported as #getLocalActor (r867 finding) and is dropped from the list.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 869: IsBlobSaveItem + census re-prioritization

Ported IsBlobSaveItem (Interface.cpp:3888–3893) into GameData.js — true when the
path's first ".blb" occurrence is its final 4 characters (area-blob save), joining
the r866 save-file classification helpers. Sanity-checked (ends-with .blb, trailing
extra chars, double .blb, no-extension, case-sensitivity). Unverified per the
directive.

The larger value this round is census correction — the r863 P1 list had several
false leads, now resolved:

- Cure:ImprovedInvisible is COMMENTED OUT (FXOpcodes.cpp:496) — dead, nothing to port.
- The "BG2-relevant opcodes" P1 item was misclassified: Color:FadeRGB / Overlay2 /
  Prayer2 / Curse2 are IWD opcodes (IWDOpcodes e8/f2/f4/f5), Overlay / TintScreen are
  PST (PSTOpcodes c9/c3). Prayer2/Curse2 just alias the already-ported fx_prayer/
  fx_curse at IWD opcode slots. Reclassified to P2 (IWD/PST coverage, not BG2 parity).
- DialogHandler.SetVar is already inlined in setSpeaker/setTarget. pcf_level and the
  pcf_level_* family are IWD2-specific (classesiwd2), low BG2 priority.
- Actor.ApplyCriticalEffect / WeaponSlotMatchesHand are combat helpers whose callers
  live in the resolveAttack host seam — the sim combat.js fires onCombatEvent rather
  than calling them, so porting them needs sim wiring (deferred, not a pure engine port).
- Interface.GetToken needs a token dictionary with no JS mechanism (GUI feature);
  CanUseItemType/GetShieldFailure need the slotmatrix + itemtypedata failure column.

Net: the genuinely-missing, clean, BG2-relevant engine-core surface is now quite
small; what remains is mostly sim-wired combat helpers, IWD2/PST coverage, config
init, and host seams. Totals: unit 3171/3240/0.

## 2026-11-16 — round 870: ApplyCriticalEffect (crit-spell mechanic, engine port)

Ported ApplyCriticalEffect (Actor.cpp:7336–7352) as a static Actor method beside
the already-ported isCriticalEffectEligible. On a critical hit/miss it looks up the
wielder's CastSpellOnCriticalHit / CastSpellOnCriticalMiss effect (fxqueue.hasEffect
by EffectRef), checks weapon eligibility, and casts fx.Resource at the target via
the applySpell seam at getXPLevel(false). Sanity-checked (crit-hit cast, crit-miss
with no effect, category-mismatch ineligible, no-effect no-op). Unverified per the
directive.

Scope note: this is the engine-side port of a real BG2 mechanic. Its callers
(Actor.cpp:7618/7660) live in the attack-roll resolution, which the JS performAttack
currently delegates to the sim combat seam (resolveAttack). The sim uses a
simplified weapon model (its own comment flags AdjustEnchantment/ApplyCriticalEffect
as unported), so wiring the crit-spell cast into the sim is a separate follow-up —
not done here to avoid changing the behavioral-reference combat with a partial
WeaponInfo. The engine function is ready for the faithful combat swap.

Also scoping this round: UpdateActorConfig/InitActorTables are large config loaders
already largely covered by the service-injection pattern; PermanentStatChangeFeedback
is PST-specific (personalized TNO/companion strrefs). Totals: unit 3171/3240/0.

## 2026-11-16 — round 871: AdjustEnchantment + WeaponSlotMatchesHand wired

Ported the enchantment-adjustment combat pair and activated it in the engine damage
path, marked unverified per the mechanical-copy-only directive:

- WeaponSlotMatchesHand (Actor.cpp:9537–9550): effect weapon-slot filter vs the
  hitting hand (0 = current weapon by SourceRef, 1 = main, 2 = off, 3 = all).
- AdjustEnchantment (Actor.cpp:9552–9615): EnchantmentVsCreatureType overrides the
  weapon's enchantment for matching creatures (match_ids + item-type + hand filter);
  EnchantmentBonus then adds for matching weapon flags — the 12-case magical/silver/
  two-handed/cursed/cold-iron (+negations) switch, same list as fx_immune_to_weapon.
- modifyWeaponDamage (Actor.cpp:9617) now calls adjustEnchantment directly, replacing
  the unwired adjustEnchantment service seam (same pattern as the r868 clab wiring).
  The engine damage path now applies enchantment-vs-creature adjustments.

Import-cycle note (dig-once): this added Actor.js → EffectQueue.js (matchIds), while
EffectQueue.js already imports DamageFlags from Actor.js. The cycle is safe:
DamageFlags is referenced only inside EffectQueue methods (runtime), and matchIds is
a hoisted function declaration — no module-init TDZ access. Verified by loading Actor
and the full suite. Sanity-checked via modifyWeaponDamage with a weaponImmunity
sentinel: base enchantment, +2 magical bonus, creature-type override, off-hand-only
filter both hands, and non-magical filter on a magical weapon. Totals: unit
3171/3240/0.

## 2026-11-16 — round 872: SetupRGBModification (palette color-mod computation)

Ported SetupRGBModification (CharAnimations.cpp:2855–2908) beside the already-ported
setupGlobalRGBModification, marked unverified per the directive. It applies the
per-part ColorMods (8 RGBModifiers per PaletteType, offset 8×type) across the
palette's gradient ranges via the ported applyMod — seven 12-color ranges, seven
8-color ranges, a 24-color range, then 8- and 72-color tail ranges — copying the
transparency/shadow (0–3) and 0xA8–0xAF blocks unchanged. Sanity-checked: tint range
halving, NONE ranges passthrough, copied blocks intact, and the type offset.

Scope: its caller SetupColors is still a host-palette stub ("later stage"), so this
is a piece of the palette-modification subsystem, ready for when SetupColors is
ported. Census corrections this round: CombatInfo.SetBonus is already ported as the
private #set method; Actor.OfType is a helper of the sim-delegated SendDiedTrigger
(low standalone value). The clean, self-contained, genuinely-missing engine-core
surface continues to shrink — most remaining name-absent functions are either
already ported under other names, sim-delegated, IWD2/PST-specific, or host seams.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 873: SetupPaperdollColours (paperdoll palette build)

Continued the palette subsystem: ported SetupPaperdollColours
(CharAnimations.cpp:2930–2984), marked unverified per the directive. It builds the
paperdoll palette from the actor's Colors array — seven 12-color gradients
(metal/minor/major/skin/leather/armor/hair) selected by a type-dependent byte shift
(Clamp(8·type,0,31)) via the injected getPalette16 gradient lookup, then the 8-color
minor/major/metal/leather/skin blocks copied into their palette slots, and the shadow
color (index 1). The upstream 0x04-base-offset FIXME is kept. Sanity-checked: gradient
placement, copied blocks, shadow, and the type byte-shift.

This fills the Projectile.js setupPaperdollColours service seam and is a SetupColors
dependency. SetupColors itself remains blocked on the palettes16/32 gradient-loading
infrastructure (Interface LoadPalette<16/32>, a host/resource seam), GetPalette32, and
the PST anim-type constants — so the palette piece is being assembled bottom-up
(applyMod → SetupGlobalRGBModification/SetupRGBModification → SetupPaperdollColours →
SetupColors). Totals: unit 3171/3240/0.

## 2026-11-16 — owner directive: split the port ledger by attention level

The single port-manifest.json had grown to ~395KB / 6849 lines, mixing finished
files with active work. Owner request: split it so finished files don't clutter the
active list. Chosen design (3 files, host-seams separated; entries ride their status
bucket):

- port-manifest.json — ACTIVE mechanical work: partial / not-started port+parser
  files (54) + the index (meta, reference, pending queue, splitTargets) + in-progress
  entries (11).
- port-manifest.unverified.json — mechanically ported port/parser files (66) awaiting
  verification + ported entries (120).
- port-manifest.done.json — verified files (187) + host seam/replaced files (185, no
  mechanical attention) — 372 files, no entries.

A new scripts/manifest-io.mjs provides loadManifest() (merges the three into the
single object shape the scripts expect, files sorted by path) and saveManifest()
(splits back by bucket: seam/replaced→done, verified→done, ported→unverified, else
active; entries by their own status). All five ledger scripts (port-ledger,
port-status, port-files, port-methods, port-stubs) now use it; port-ledger writes the
split, the readers merge. The split is transparent to npm run port:report —
port-status.md remains the one generated report. Verified the merge round-trips
byte-identically to the pre-split manifest (files, entries, meta, pending, reference,
splitTargets) and the regenerated report is unchanged except a deterministic
entry-tally order and the updated ledger references. AGENTS.md rule 7 + doc map note
the split. No behavior change; this is ledger tooling only.

## 2026-11-16 — round 874: DataStream WriteFilling + NeedEndianSwap

Resumed porting from the lean active list. Ported the last two name-absent
DataStream.cpp methods, marked unverified per the directive:

- WriteFilling (DataStream.cpp:62–74): write len zero bytes in 256-byte chunks
  (save-file padding); the by-value len decrement kept via a local.
- NeedEndianSwap (DataStream.cpp:13–16): isBigEndian() !== IsDataBigEndian, reusing
  the already-ported swab.isBigEndian host probe.

Sanity-checked with a minimal writable stream (300/0/256-byte zero fills; LE/BE
endian comparison). DataStream.cpp is now fully covered. The remaining clean
engine-core gaps are increasingly trivial (Inventory.InvalidSlot is just an error
log) or lifecycle/sim-delegated; the substantive work left is the larger subsystems
(config init, combat attack-resolution swap, SetupColors palette infra, IWD2/PST
opcode tail). Totals: unit 3171/3240/0.

## 2026-11-16 — round 875: IWD2 modal feats + opcode-census corrections

Ported the IWD2 modal-feat opcodes, marked unverified per the directive:
UndepleteSourceInnate (spellbook.chargeSpell refund) + fx_power_attack / fx_expertise
/ fx_rapid_shot (IWDOpcodes.cpp:453/454/457), registered PowerAttack/Expertise/
RapidShot (0x453/0x454/0x457). They gate on hasFeat + PCStats.ExtraSettings[ModalFeat],
set the SS_POWERATTACK/SS_EXPERTISE/SS_RAPIDSHOT spell state, disable the mutually
exclusive feat on first apply, and apply the AC dodge bonus (Expertise) / −2 to-hit
(RapidShot). Added a displayConstantStringNameString ctx seam. Sanity-checked
apply/stop/no-feat/mutual-exclusion/AC-bonus/to-hit-malus/already-set paths.

Census corrections (dig-once) — the raw name-diffs over-state the remaining work:

- ParseText.IsMySymbol is already inlined as the regex `[^\][().,]` in #idsValue;
  CombatInfo.SetBonus as the private #set; DialogHandler.GetLocalActorByGlobalID/
  SetVar as #getLocalActor/setSpeaker/setTarget; Game.DreamTint/NightTint/DuskTint as
  DREAM_TINT/etc. via getGlobalTint. All false positives.
- The opcode-name diff over-counts: many "missing" names are variants of ported
  handlers (C++ "Color:FadeRGB" = JS "FadeRGB"), and the handler-name diff is
  unreliable (C++ snake_case vs JS camelCase). JS registers 59 IWD opcodes incl. most
  eye-spells/skill-modifiers; the genuine IWD2 tail is summons/control/shells/combat
  feats needing IWD2 infra.

Net: the clean, self-contained, BG2-relevant engine-core surface is essentially
complete; what remains is the IWD2 infra-dependent tail and the larger subsystems
(config init, combat attack-resolution swap, SetupColors palette infra). Totals:
unit 3171/3240/0.

## 2026-11-16 — round 876: IWD2 ArterialStrike/HamString modal feats

Ported fx_arterial_strike / fx_hamstring (IWDOpcodes.cpp:455/456), registered
ArterialStrike/HamString (0x455/0x456), marked unverified. Like the r875 modal feats
they gate on hasFeat + ExtraSettings[ModalFeat], set SS_ARTERIAL/SS_HAMSTRING, and
disable the mutually exclusive feat; additionally they default fx.Resource to
ARTSTR/HAMSTR when empty and set target.BackstabResRef to it when that is a star
(the backstab-delivery spell). Sanity-checked apply/stop/no-feat/resource-default/
backstab-set/keep-existing/mutual-exclusion. All five IWD2 modal feats are now ported
(PowerAttack/Expertise/ArterialStrike/HamString/RapidShot). Totals: unit 3171/3240/0.

## 2026-11-16 — round 877: IWD2 damage reduction + HeroicInspiration

Ported three more IWD2 opcodes, marked unverified: fx_damage_reduction /
fx_missile_damage_reduction (IWDOpcodes.cpp:436/443 — generic effects consumed by
Actor::GetDamageReduction; default Parameter1 to 5×Parameter2, the 5/+N formula) and
fx_heroic_inspiration (438 — while below half HP, +1 to hit/damage/all saves and the
heroic portrait icon). Registered DamageReduction/HeroicInspiration/
MissileDamageReduction (0x436/0x438/0x443). Sanity-checked the reduction default/
keep-existing and the below-half vs at/above-half HP branches. Totals: unit
3171/3240/0.

## 2026-11-16 — round 878: IWD2 Blink/Disguise

Ported fx_blink (IWDOpcodes.cpp:433 — pulsating translucence like invisibility, +20
mage spell failure, +50 etherealness, +20<<8 etherealness when not the empty-body
variant, blink/emptybody icon) and fx_disguise (437 — set the animation id, or restore
the 0x5xxx/0x6xxx avatar base), registered Blink/Disguise (0x433/0x437). Sanity-checked
the translucence pulse, stat deltas, icons, and the disguise set/restore branches.
Unverified.

Census correction: fx_slippery_mind / SlipperyMind was ALREADY ported — a duplicate
declaration was caught at load and removed. The IWD2 opcode name-diff tail keeps
over-counting already-ported handlers; each candidate must be checked against the
existing registrations before porting. Totals: unit 3171/3240/0.

## 2026-11-16 — round 879: IWD2 Prayer2/Curse2

Ported fx_prayer / fx_curse (IWDOpcodes.cpp:614–646), registered Prayer2/Curse2
(0xf4/0xf5), marked unverified. Same pattern as the already-ported fx_recitation:
gate on setSpellState(SS_GOODPRAYER/SS_BADPRAYER), set the good/bad-prayer extended
state (extstateSet), then ±1 to hit (ToHit.HandleFxBonus, signed int) and ±1 to all
saves (handleSaveBoni). Prayer2 picks the sign from Parameter2; Curse2 is always the
bad −1 variant. Sanity-checked good/bad/already-set for both. Totals: unit
3171/3240/0.

## 2026-11-16 — round 880: IWD2 Tenser's Transformation / Globe of Invulnerability

Ported fx_tenser_transformation (temporary HP via caster-level d6, +4 AC,
caster-level/2 to hit, +5 fortitude, +max-HP/str/con; enhanced-effects icon/gradient)
and fx_globe_invulnerability (minor/major globe spell-state + IE_MINORGLOBE bit-or
14/30 + overlay/icon), registered TensersTransformation/GlobeInvulnerability
(0x444/0x450). Added the STAT_BIT_OR macro (setStat(stat, getStat(stat)|mod, 0)).
Sanity-checked the tenser rolls/bonuses and the globe minor/major/already-set branches.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 881: IWD2 Storm Shell / Tortoise Shell / Aegis

Ported three IWD2 defensive-shell opcodes, marked unverified: fx_storm_shell (+15
fire/cold/electricity resistance), fx_tortoise_shell (held + helpless immobility, with
the Parameter2 gemrb opt-out and the Parameter1 gate), and fx_aegis (physical 10 /
elemental 15 / magic 3 resistance, +2 saves, stoneskins floor of 8 that keeps a higher
existing value). Registered StormShell/Aegis/TortoiseShell (0x422/0x426/0x432).
Sanity-checked the resist deltas, the tortoise immobile/opt-out/gate branches, and the
aegis stoneskins floor/keep-higher. Totals: unit 3171/3240/0.

## 2026-11-16 — round 882: IWD2 Resilient Sphere / Protection From Elements / Energy Drain

Ported three more IWD2 opcodes, marked unverified: fx_resilient_sphere (held + helpless;
the upstream combined `SS_HELD | SS_RESILIENT` spell-state value is kept verbatim as a
quirk), fx_protection_from_elements (+15 fire/cold/acid/electricity and the 2nd-ed
magic-fire/magic-cold resistances), and fx_energy_drain (−5 current HP per level on
first apply, +level drain, −param1 to all saves, −5 max HP per level). Registered
ResilientSphere/ProtectionFromElements/EnergyDrain (0x414/0x423/0x431). Sanity-checked
the helpless state, resist deltas, and the energy-drain first-apply/not-first-apply/
zero-param branches. Totals: unit 3171/3240/0.

## 2026-11-16 — round 883: IWD2 Executioner's Eyes

Ported fx_executioner_eyes (+4 critical-hit bonus and +4 to hit, enhanced icon/gradient),
registered ExecutionerEyes (0x427), marked unverified. Sanity-checked the bonuses and
the already-set branch. Census correction: fx_suppress_hp / SuppressHP was ALREADY
ported — a duplicate declaration was caught at load and removed (reinforces the r878
lesson: check existing registrations before porting each IWD2 candidate). Totals:
unit 3171/3240/0.

## 2026-11-16 — round 884: IWD2 Alicorn Lance / Entropy Shield

Ported fx_alicorn_lance (−2 AC + color glow, no portrait icon) and fx_entropy_shield
(projectile-immunity list read from a 2DA via the r860 GetListFrom2DA, defaulting the
resource to ENTROPY), registered AlicornLance/EntropyShield (0x448/0x421). Added a
ctx.getListFrom2DA seam (default empty). Sanity-checked the AC bonus, the immunity list
propagation, and the already-set branches for both. Unverified. Totals: unit
3171/3240/0.

## 2026-11-16 — round 885: IWD2 Beholder Dispel / Jackalwere Gaze

Ported the gaze attacks fx_beholder_dispel_magic (default SPIN164, returns
NOT_APPLIED) and fx_jackalwere_gaze (default SPIN179, returns APPLIED), registered
BeholderDispelMagic/JackalWereGaze (0x125/0x127). Both reuse the already-ported
umberhulk-gaze area-iteration pattern: cease on dead/petrified/frozen, then cast the
spell on every other actor within personal distance 300. Added a ctx.applySpell seam.
Sanity-checked resource defaulting/keep-explicit, the near-only targeting, and the
dead-target no-cast branch. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 886: IWD2 Summon Ally / Summon Enemy

Ported fx_summon_ally / fx_summon_enemy (summon the resource creature as an ally /
enemy via createUnsummonEffect + summonCreature), registered SummonAlly/SummonEnemy
(0x42d/0x42e); added the EAM_ALLY(3)/EAM_ENEMY(2) constants. Sanity-checked the summon
mode, resource/areahit pass-through, count 0, and the unsummon-effect wiring. Unverified.

Census correction: ACVsDamageTypeModifierIWD2 was ALREADY ported as ACvsDamageType
(opcode 0) — a name-variant duplicate was caught at load and removed. The IWD2
name-diff tail keeps surfacing already-ported handlers under different names; the
genuine remaining gaps are the complex summons/control/shroud/turn-undead/cleave/
restoration effects. Totals: unit 3171/3240/0.

## 2026-11-16 — round 887: IWD1 Overlay2

Ported fx_overlay_iwd (the IWD1 Overlay2 opcode), registered Overlay2 (0xf2), marked
unverified. A 14-mode overlay switch (globe/shroud/antimagic/resilient/normalmiss/
cloakfear/entropy/fireaura/frostaura/insect/stormshell/lath/glath/seveneyes); mode 0
also bit-ors the minor-globe stat, and the lath/glath/seveneyes modes set both overlay
layers. Sanity-checked mode 0's stat+overlay, the single/double-overlay modes, and the
unknown-mode no-op.

Gate note: one GRB_TEST_DATA run showed a transient assertion failure that did not
reproduce across five subsequent runs. Investigated and ruled unrelated to this port:
buildIwdOpcodes is not yet wired into the sim (strangler pattern — the sim uses its own
effect handling), and the only test importing it (batch58-iwdopcodes) does deterministic
name-based lookups with mocked RNG, so adding an opcode cannot perturb it. Noted as
pre-existing real-data flakiness to watch. Totals: unit 3171/3240/0.

## 2026-11-16 — round 888: IWD2 VisualEffect / PersistentUseEffectList

Ported fx_visual_effect_iwd2 (set the overlay by type, bit-oring the matching
entangle/shieldglobe/grease/web/minor-globe stat; the seveneyes/lath/glath/shield modes
set the second overlay layer; the bounce modes return NOT_APPLIED; type ≥ 32 is
NOT_APPLIED) and fx_persistent_use_effect_list (cast the resource spell on the target
every Parameter1 ticks via a Parameter3 countdown), registered VisualEffectIWD2/
PersistentUseEffectList (0x413/0x434). Sanity-checked the stat bit-or + overlay, the
bounce/out-of-range no-ops, the double-overlay modes, and the interval fire/countdown.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 889: IWD2 SummonCreature2

Ported fx_summon_creature2 (summon Parameter1 copies of the resource creature; the
alignment mode comes from eamods[Parameter2] for Parameter2 < 3, else EAM_DEFAULT;
mode 3 summons at the owner's position, FX_TARGET_PRESET at fx.Pos, otherwise at the
target's position), registered SummonCreature2 (0x103). Added the EAM_SOURCEENEMY(1)/
EAM_DEFAULT(5) constants, the eamods table, and the FX_TARGET import. Sanity-checked
the count loop, the eamod modes, at-source/preset/target positioning, and the
no-target/no-area branches. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 890: IWD2 Restoration

Ported fx_restoration (strip the diseased states — removeAllEffectsWithParam on the
State:Diseased opcode for Parameter2 in {4,5,6,7,8,9,13,14,15} — and the detrimental
strength/intelligence/wisdom/constitution/dexterity/charisma modifiers via
removeAllDetrimentalEffects at each base score), registered Restoration (0x447).
Sanity-checked the disease param set/opcode and the six detrimental refs with their
base-score thresholds. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 891: IWD2 Barbarian Rage

Ported fx_barbarian_rage (tireless rage — no fatigue — at barbarian level ≥ 20;
otherwise apply the FATIGUE malus spell to the target just as the effect is about to
expire, GameTime+1 == Duration, with the caster resolved via GetCasterObject),
registered BarbarianRage (0x440). The barbarian level is read through the existing
Actor service seam (services.getBarbarianLevel). Sanity-checked the expiry cast, the
tireless branch, and the not-expiry no-cast. Unverified.

Dig-once (for the remaining shroud/vitriolic/soul-eater opcodes): GetCasterObject() is
a macro (EffectQueue.h:83) = core->GetGame()->GetActorByGlobalID(fx->CasterID);
ApplyDamageNearby (IWDOpcodes.cpp:319) iterates the area's actors and applies a damage
effect (fx_damage_opcode_ref, Parameter1, damagetype<<16, FX_TARGET_PRESET, copying
Power/dice/Resource/SourceRef) to every other actor within personal distance 20.
FatigueRef = "FATIGUE" (IWDOpcodes.cpp:2903). Totals: unit 3171/3240/0.

## 2026-11-16 — round 892: IWD2 Vitriolic Sphere + ApplyDamageNearby helper

Ported the ApplyDamageNearby helper (IWDOpcodes.cpp:319 — apply a Damage effect,
Parameter1 / damagetype<<16 / FX_TARGET_PRESET / INSTANT_PERMANENT, copying
Power/dice/Resource/SourceRef, to every other actor within personal distance 20) and
fx_vitriolic_sphere (on each 6-tick boundary deal acid damage to the target, decrement
DiceThrown by 2, end when it drops below 1, otherwise splash nearby via the helper),
registered VitriolicSphere (0x119). Sanity-checked the tick damage/charge decrement/
nearby-only targeting, the off-tick no-op, and the last-charge expiry. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 893: IWD2/HOW Shroud of Flame

Ported fx_shroud_of_flame (cease on dead/petrified/frozen; on first apply set Duration
= time + Parameter1 rounds and INSTANT_LIMITED timing; set the shroud extended state
and a red/blue color mod by Parameter2; on each round boundary deal fire damage to the
target — rolling 2d6 if Parameter1 is unset — then re-roll Parameter1 as 1d4 for the
nearby splash via ApplyDamageNearby and reset it to 0), registered ShroudOfFlame
(0x116). Sanity-checked the first-apply duration/timing/extstate/color, the tick damage

- nearby splash + Parameter1 reset, and the dead/off-tick/same-tick no-damage branches.
  Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 894: IWD2 Shroud of Flame (spell-state variant)

Ported fx_shroud_of_flame2 (cease on dead/petrified/frozen; gate on SS_FLAMESHROUD; set
the shroud extended state + a red color mod; on each round boundary cast the fire-damage
spell — Resource or the default effsof1 — and Resource2 or the default effsof2 on the
target), registered ShroudOfFlame2 (0x116). Both ShroudOfFlame and ShroudOfFlame2 carry
the 0x116 annotation in the source; the registry stores descriptors by name and
effects.ids determines the opcode→handler binding, so both coexist. Dug resref_sof1 =
"effsof1" / resref_sof2 = "effsof2" (IWDOpcodes.cpp:1463–1464). Sanity-checked the
first-apply casts, custom resources, dead/already-set/off-tick branches. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 895: IWD2 Rod of Smithing

Ported fx_rod_of_smithing (roll 1d100 < 5 as the five-percent gate; vs golems
(CheckIWDTargeting type 27) that means instant death — a Death effect Parameter2 8 —
else 1d8+3 blunt damage; vs outsiders (type 92) the five-percent branch deals 8d3;
otherwise nothing), registered RodOfSmithing (0x123). Dug fx_death_ref = "Death"
(opcode 0xd). Sanity-checked the golem death/damage, outsider damage, and the
no-five-percent / neither-target no-effect branches. Unverified. Totals: unit
3171/3240/0.

## 2026-11-16 — round 896: IWD2 Mace of Disruption

Ported fx_mace_of_disruption (the race/level chance table: tanari (race 164) 5%;
ghoul/skeleton/undead (108/115/167) by level — 100% at 1–4, 95/80/65/50/35% stepping
down to 20% above level 10; on a successful 1d100 roll apply an IWDVisualSpellHit and a
Death effect, both Parameter2 8 / FX_TARGET_PRESET / the effect's Power), registered
MaceOfDisruption (0x11c). Dug fx_iwd_visual_spell_hit_ref = "IWDVisualSpellHit"
(opcode 0xe9). Sanity-checked the undead level chances, tanari, other-race miss, and
the default high-level chance. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 897: IWD2 Harpy Wail

Ported fx_harpy_wail (default the spell to SPIN166 and the sound to EFF_P111; cease on
dead/petrified/frozen; play the wail sound at the target's position — the
AudioPreset::Spatial / SFXChannel::Monster playback is behind a new ctx.playSound seam —
then cast the spell on every other actor within personal distance 300, the gaze
pattern), registered HarpyWail (0x126). Sanity-checked the resource/sound defaults,
custom resources, near-only targeting, and the dead no-sound/no-cast branch. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 898: IWD2 Summon Pomab

Ported fx_summon_pomab (load the "pomab" 2DA — or Resource as a gemrb extension; row
count minus one must be ≥ 2; pick a random row via RAND(0, cnt−1), rendered as
roll(1, cnt, −1); read the two creature resrefs from row 0 and summon, at each listed
(x, y) position, resrefs[real != i] with EAM_DEFAULT), registered SummonPomab (0x106).
Added a ctx.loadTable seam; the engine Table already supports the numeric-index
queryField/queryFieldSigned/getRowCount API. Sanity-checked the real-index creature
swap, positions, eamod, and the no-target/no-area/no-table/short-table branches.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 899: IWD2/HOW Call Lightning

Ported fx_call_lightning (cease on dead targets; ret = NOT_APPLIED when Parameter1 ≤ 1;
set DELAY_PERMANENT timing and Duration = time + 10 rounds, decrement Parameter1; strike
a random seen enemy via Map.getRandomEnemySeen — the resource spell in IWD2 style, or
electricity dice damage in HOW style; show LightningDissipate when no victim is seen),
registered CallLightning (0x449). Added a ctx.displayConstantStringName seam.
Sanity-checked the resource/dice branches, timing/charge decrement, no-victim dissipate,
last-charge ret, dead, and no-map. Unverified.

Gate note: one GRB_TEST_DATA run again showed the transient assertion failure first seen
in r887; it did not reproduce across four re-runs. Still unrelated to these ports
(buildIwdOpcodes is not wired into the sim; batch58 is deterministic) — pre-existing
real-data flakiness, name not yet captured. Totals: unit 3171/3240/0.

## 2026-11-16 — round 900: IWD2 Day Blindness

Ported fx_day_blindness (no effect without an area, in an extended-night area
(AreaType & (AT_OUTDOOR|AT_DAYNIGHT|AT_EXTENDED_NIGHT)) == AT_EXTENDED_NIGHT, or at
night; gate on SS_DAYBLINDNESS; the race hack via CheckIWDTargeting — dark elf (82)
penalty 1, duergar (84) penalty 2, other races keep the spell state but take nothing;
then the dayblindness icon, −penalty to all saves and to hit, and −penalty to every
skill stat via getSkillStat), registered DayBlindness (0x435). Added the
AT_OUTDOOR(1)/AT_DAYNIGHT(2)/AT_EXTENDED_NIGHT(0x40) MapEnv constants (Map.h:69–75).
Sanity-checked the elf/duergar penalties, other-race no-op, and the
extended-night/night/already-set/no-map gates. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 901: IWD2 Soul Eater

Ported fx_soul_eater (if the target bears the eye-of-spirit extended state, dispel it —
removeAllEffects("EyeOfTheSpirit"), removeSpell(SevenEyes[4]), clear the base bit — and
ABORT; otherwise deal Parameter1 soul damage, rolling 3d8 when it is 0; when the target
really died (IF.REALLYDIED) summon the "souleatr" 2DA creature at the effect position
and grant the caster — when the owner is an Actor — +1 strength/dexterity/constitution
for one turn), registered SoulEater (0x115, EFFECT_FLAGS.NO_LEVEL_CHECK). Imported
Actor/IF/EFFECT_FLAGS and added a ctx.turnSec seam (default 60). Dug EYE_SPIRIT = 4 and
fx_eye_spirit_ref = "EyeOfTheSpirit". Sanity-checked the eye dispel/abort, the kill
summon + three bonuses, the no-kill dice branch, and the non-Actor-owner no-bonus case.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 902: IWD2/HOW Cloak of Fear

Ported fx_cloak_of_fear (cease on dead/petrified/frozen or a zero charge count; dispel
the eye-of-mind extended state and ABORT if present; set DELAY_PERMANENT timing with
Duration = time + 3 defaultTicksPerSec and decrement the charge; IWD2 style casts the
resource spell on the target, HOW style applies an UmberHulkGaze effect for every other
actor within personal distance 20 — upstream applies that effect to the target itself,
not the victim, kept verbatim as a quirk), registered CloakOfFear (0x109). Sanity-checked
the resource/gaze branches, timing/charge, dead/zero-count/eye-mind/no-area gates.
Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 903: IWD2 EffectsOnStruck

Ported fx_effects_on_struck (a simpler CastSpellOnCondition: resolve the last hitter via
map.getActorByGlobalID(objects.LastHitter); when a hitby trigger matches
(getMatchingTrigger(TRIGGER.hitby, TEF_PROCESSED_EFFECTS)) and the spell's casting
distance is non-zero and the hitter is within it, cast the resource spell back at the
hitter), registered EffectsOnStruck (0x429). Imported TRIGGER/TEF_PROCESSED_EFFECTS and
added a ctx.getSpellDistance seam. Sanity-checked the in-range cast and the
out-of-range/zero-distance/no-trigger/no-actor/no-map no-cast branches. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 904: IWD2 Animal Rage

Ported fx_animal_rage (Parameter2 set → only the SS_ANIMALRAGE spell state + animal-rage
extended state; otherwise the dead/petrified/frozen gate, skip if already berserking
(IE_BERSERKSTAGE1), set IE_CHECKFORBERSERK = 1, and on the 6-tick boundary with no
current target build an EA_ENEMY/EA_ALLY object trigger by the target's EA alignment and
SeeCore the nearest enemy, then FaceTarget the LastSeen actor), registered AnimalRage
(0x117). Added a ctx.seeCore seam (the GSUtils.seeCore perception core needs the
GameScript runtime). Sanity-checked the spell-state mode, the rage see/face + berserk
flag, and the dead/berserking/off-tick/last-target/no-see branches. Unverified. Totals:
unit 3171/3240/0.

## 2026-11-16 — round 905: IWD2 Cleave

Ported fx_cleave (dormant after first apply; SeeCore the closest living enemy via the
EA_ENEMY/EA_ALLY object trigger; when it is within the weapon's personal range, reset
attackcount to Parameter1 and the attack timers, FaceTarget it, copy LastSeen into
LastTarget/LastTargetPersistent, PerformAttack, and emit the ROLL20 feedback with the
max to-hit bonus under a temporary EnableRollFeedback dictionary toggle), registered
Cleave (0x442). Imported withinPersonalRange/ieStrRef and added
getDictionaryValue/setDictionaryValue/displayRollStringName seams. Sanity-checked the
cleave retarget/attack/feedback and the dormant/no-map/no-see/out-of-range branches
(the range check needs real Point positions — angleFromPoints dispatches on `instanceof
Point`). Dug Control2 = fx_control (0x412) and ControlUndead2 = fx_control_undead (0x425)
aliases. Unverified. Totals: unit 3171/3240/0.

## 2026-11-16 — round 906: IWD2 Control Undead

Ported fx_control_undead (blood-rage and protection-from-evil spell states grant charm
immunity; the Parameter1 general-type gate; eye-of-mind dispel/abort; resolve the
caster's EA alignment to decide enemy/ally; on first apply the five Parameter2 modes —
charmed neutral/hostile, cleric-controlled, hostile-controlled, turn-undead — with the
Charmed/Controlled feedback, EA base changes, SS_DOMINATION and morale reset; then set
STATE_CHARMED and the EA via STAT_SET_PCF = setStat(stat, value, 1)), registered
ControlUndead (0x107) and the ControlUndead2 alias (0x425). Sanity-checked all five
modes, the enemy/ally EA outcome, and the immunity/general/eye-mind gates. Unverified.
Totals: unit 3171/3240/0.

## 2026-11-16 — round 907: IWD2 Control (charm)

Ported fx_control (protection-from-evil deflects via fxqueue.hasEffect; the slippery-mind
feat arms a one-round delayed saving throw on first apply, resolved on a later tick;
resolve the caster's EA alignment for enemy/ally; first-apply feedback Charmed /
DireCharmed / Controlled by Parameter2; set STATE_CHARMED and the EA via STAT_SET),
registered Control2 (0x412). Sanity-checked the three feedback modes, the prot-from-evil
deflection, and the slippery-mind timer/save-success/save-fail paths. Unverified. Totals:
unit 3171/3240/0.
