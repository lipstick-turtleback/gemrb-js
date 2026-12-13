# Object selection audit

## Findings before revision

The old chapter treated all farthest enemy ranks as one reversed sort. Trace the entry points in Objects.cpp:805–853 and the default argument in Matching.h. The JS registration in ScriptLinks.js:220 passes the same direction for all ten ranks. Exercise identical positions, tied nonzero distances and a distinct-distance control. The older helper test in matching.test.js:573–591 covers the negated-key helper itself. The registration determines which mode runs.

The chapter also refers to injected services pending actor support. Compare Matching.js with StatTriggerLinks.js:112–165 and ScriptLinks.js:525–545. Use the actual field functions, test absent and empty lists separately and keep the distinction between name fallback and global-ID fallback.

## Reproduction

Read the four KEYs in [profiles](../../mechanics/runtime/game-profiles.md). For each indexed BCS (type 0x03ef), split on line endings and select physical lines ending in a closing quote immediately followed by OB. Split the prefix before the first quote on whitespace and require twelve decimal integers. Count nonzero entries among the last five and record the ordered nonzero tuple. Count a nonempty name and a nonzero first-seven field vector independently. This scan includes empty padding operands and excludes DLG text and loose overrides. The independent Python pass scanned archive records. The [BG2:EE fixture](../../../tests/scripting/object-selectors.bg2ee.test.js) uses the project resource readers. Check OBJECT.IDS (0x03f0) before override merging.

GemRB GameScript/ParseBCS.cpp, Matching.cpp, Targets.cpp and Objects.cpp supply runtime order. Compare IESDP bcs.htm and the profile OBJECT tables, NearInfinity BcsObject.java and WeiDU src/bcs.ml. The field readers establish layout and identifier names. The IESDP entry for selector 105 describes the distant enemy but does not choose among ties. See the [matching specification](../../mechanics/scripting/object-selectors.md) for the applicable implementation contract.
