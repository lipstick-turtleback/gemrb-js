# Dialogue selection and journal audit

## Findings before revision

The old selection outline omits the second Continue evaluation and equates zero text choices with zero accepted transitions. Compare DialogHandler.cpp:195–228,432–447 and DialogHandler.js:329–384. Check the original-target redirect separately from the returned state number (DialogHandler.cpp:95–109,304–366). The journal byte at +11 has conflicting meanings in GAMImporter.cpp:553–565 and IESDP GAM V2.0. Preserve the disagreement in the [journal contract](../../mechanics/scripting/journal.md). See the [dialogue contract](../../mechanics/scripting/dialog.md) for the selection rules.

## Reproduction

Read the four base installations listed in [profiles](../../mechanics/runtime/game-profiles.md). Select KEY type 0x03f3 and use the BIFF variable resource table before loose overrides. Read each state once and each transition table record once, independently of reachability. Compare mixed ranges by slicing the transition table for each state. Count candidates using the masks stated in the chapter. The independent Python pass used little-endian records of 4 unsigned words and 5 unsigned words followed by an 8-byte resource name and one unsigned word. The [BG2:EE check](../../../tests/scripting/dialog.bg2ee.test.js) repeats the pass with the project decoder. No game content is copied into the fixtures.

Compare NearInfinity State.java:83–86 and JournalEntry.java, IESDP dlg_v1.htm:12–28,215–244 and gam_v2.0.htm:781–837, WeiDU src/dlg.ml:153–165,187–193,260–277. The tools expose fields and authoring conventions. None of these readers reproduces the complete interaction loop. The controlled cases use the port and synthetic participants. The installed files establish the structure and frequency of cases, without executing the original games.
