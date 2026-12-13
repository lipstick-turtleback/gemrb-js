# Party banter audit

## Findings before revision

The old chapter names the retired simulation and reports that the demo lacks INTERACT and INTERDIA. Recheck the indexed archives independently of override lookup. Compare GlobalTimer.cpp:167–190, Game.cpp:2465–2576, Scriptable/Actor.cpp:3514–3612,3661–3741 and GameScript/GSUtils.cpp:1253–1271 with the active Game.js, Actor.js and GSUtils.js. The version of the port inspected includes the sound-set path and multi-character cell selection. The old pending labels no longer apply.

The [current contract](../../mechanics/scripting/banter.md) distinguishes unresolved native timing assumptions from the [port differences](../../found-issues.md). Inspect integer conversion in Game.h:241–243, GameScript/Actions.cpp:7706–7709 and ActionLinks.js:1819. Compare the lifetime and integer division of the timeout in Game.cpp:2467–2472 with Game.js:1687–1691. Native prior-speaker pointers have function-static lifetime.

## Reproduction

Read the four [installations](../../mechanics/runtime/game-profiles.md). Check for loose overrides, then select type 0x03f4 in chitin.key for BANTTIMG, COMMENT, INTERACT, INTERDIA and VCREMAP. Read the corresponding BIFF variable records, remove the encryption marker and decode encrypted text if present. Split nonblank, non-comment lines into fields after the signature, default and headings. Count each interaction field excluding its row name. Treat INTERDIA rows as physical data lines because the demo includes single-token lines. The [BG2:EE test](../../../tests/scripting/banter.bg2ee.test.js) separately boots the port and reads effective tables.

Check the IESDP BGEE BANTTIMG and INTERACT pages and action records 299 and 300, then search NearInfinity and WeiDU for the timing resource and actions. Use [controlled calls](../../../tests/scripting/banter.test.js) to distinguish request order and speaker history. The tests do not play audio or run retail executables.

## Timer probes

For BANT-1 invoke the registered banterblocktime handler with int0Parameter = −1 and inspect the stored field. The port stored −1. Compare the [native conversion checks](../../mechanics/scripting/banter.md#executable-boundary-checks). For BANT-2 supply one selectable actor and dictionary timeout 5. The first request occurred at nextBored 3. Change the dictionary value to 2 after that reset. The next call requested speech at 1. Native code uses the original cached 5 and truncates its half to 2.

For BANT-3 inspect the separate prior-speaker pointers in Game.cpp:2521–2523,2556–2560 against the per-game fields. The difference is relevant only when actor identity survives game replacement or an address is reused. No cross-game symptom was observed.

## Listener voice slots

To check the old demo greeting example, read KEY type 0x03f1 for DUECLA01, IGOLEM01 and IMOEN10 in the demo and BG2:EE. Verify the CRE V1.0 signature and inspect slots 0, 61 and 62. The [dialogue chapter](../../mechanics/scripting/dialog.md#greeting-slots) reports the edition-specific references. Checked the pre-swap source and target paths against GSUtils.cpp:1110–1361 and the flags in DialogLinks.js. This check compares records and code, without inferring which lines played in the original executable.
