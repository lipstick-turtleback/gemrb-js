# Cutscene control and dispatch audit

## Findings before revision

The old BCS notes claim that absent scripts and unresolved runners restore player control. That was a simulation safeguard. GemRB simply returns on a missing script or skips an unresolved block. The current port's boot.js:5725–5730 logs a missing resource and disposes the script without ending the mode. Remove the retired browser description. Also separate the normal response selector from default cutscene execution. Only the conditional variant uses weighted selection.

GemRB and the port both implement SetCutSceneBreakable and CutSceneBroken as diagnostics. This agrees with the upstream code and leaves a documented EE feature unimplemented. Compare IESDP `_data/actions/387-bgee.yml` and `scripting/triggers/bgeetriggers.htm:1540–1543`. Reaching a fallback script in the data does not prove that the engine can interrupt a running cutscene.

## Reproduction

Read the four base installations from the [profile list](../../mechanics/runtime/game-profiles.md). For each indexed BCS (type 0x03ef), normalize CRLF to LF and count line starts containing decimal action ID immediately followed by OB and LF. For 120, skip the five subsequent object lines and read the first signed integer of the parameters line. Count trigger 235 after a TR line separately. Compare the indexed ACTION, INSTANT and TRIGGER IDS before overrides. This census excludes other whitespace layouts, loose files and DLG text. Two demo entries lacked the SC prefix. Results appear in [cutscenes](../../mechanics/scripting/cutscenes.md).

A separate BG2:EE boot with the real resource manager and script parser loaded AR0602, NEWGAME and CUTSKIP2. Compare decoded blocks, action counts, object filters and the arguments of start calls. The executable fixtures in [docs/tests](../../../tests/README.md) keep this check separate from controlled runner and control-state tests. No retail executable was run. No game payloads are distributed.

## Area activation and release

The old area summary conflated the screen mode with dialogue freeze. Compare Map.cpp:459–475 with Scriptable.cpp:278–288. The first checks dialogue flags after the area pass. The second filters individual script owners. DialogHandler.cpp:114–126 sets the freeze bit when the low three resource flag bits are clear. Objects.cpp:408–421 shows why a general claim that town greetings can never fire is too strong. A populated LastFollowed can resolve.

The [area fixtures](../../../tests/world/area-activation.test.js) exercise both screen states with and without a freeze raised in the area pass. The two-map unload probe initially failed because default allegiance zero satisfies Actor::IsInExtendedParty (Actor.cpp:11353–11357). Set neutral allegiance on both actors to isolate the independent runner comparison in Map.cpp:2607–2637. This correction changes only test setup.

## Dialogue freeze cross-check

DLGImporter.cpp:16–46 selects the header by state offset. DialogHandler.cpp:114–126,172 adds or resets the shared bit. Compare the port's DLGImporter.js:117,244 and DialogHandler.js:155–156,200. Both agree on the short-header default and flag lifetime. The previous manual inverted the all-zero case, called the bit reference counted and put transition IMMEDIATE in the header. See Dialog.h:17–30 and DialogHandler.cpp:35–47,284 for the separate transition word.

Repeat the KEY scan above for resource type 0x03f3, reading the BIFF payload as DLG V1.0. Group by little-endian u32 at byte 12 and read u32 at 48 only for offset 52. All 7,075 records used offsets 48 or 52. The [dialogue table](../../mechanics/scripting/dialog.md#header-selection-and-pause) records counts by installation. Cross-check IESDP dlg_v1.htm:132–142, NearInfinity DlgResource.java:107,304–305 and WeiDU dlg.ml:119. The sample supports both normal layouts, with no evidence to decide how retail readers handle nonstandard offsets.
