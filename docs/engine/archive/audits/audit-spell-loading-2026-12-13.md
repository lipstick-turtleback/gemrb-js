# Spell loading and effect routing audit

## Before revision

The spell walkthrough skips the casting feature block. The worked example assumes a fixed 60-tick round despite Scriptable.js:1297–1301 reading the game clock. The effects introduction describes one 88-byte record, numbers the first targets from zero and treats the preset override as a block-wide operation. Compare EFFImporter.cpp:66–183, CREImporter.cpp:1222–1229, Spell.cpp:189–288 and EffectQueue.cpp:458–649,2332–2339. Verify both disk layouts and both phases independently.

## Reproduction

Apply the [spell archive selection](audit-saving-throws-2026-12-13.md). Count every ability occurrence and every reference to an effect, retaining repeated physical indices. Compare each required level with the previous one, record the first separately and inspect the two words at ability +18 and +20. Record target count before the importer normalizes it. Compare targets before per-opcode overrides. Cross-check IESDP spl_v1 and eff_v2 data tables, NearInfinity Ability.java and Effect2.java and WeiDU g_macros.tpa and cre.ml. See [SPL observations](../../mechanics/resources/spl-format.md#archive-observations).

For SPL-1 create a 114-byte zero buffer starting with the six ASCII bytes SPL V1, a tab and a space. Pass it to parseSpl. It returns version 1. GemRB's comparison at SPLImporter.cpp:72–85 rejects the tab. Separate zero-filled V2 buffers of 114 and 116 bytes both returned version 20 in the port. The shorter one logged an invalid seek. The full V2 layout consumes 130 bytes. Native short-read behavior has not been executed.
