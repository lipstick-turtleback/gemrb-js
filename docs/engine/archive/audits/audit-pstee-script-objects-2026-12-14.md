# PST:EE — compiled script object and trigger layout (PSTEE-4), 2026-12-14

Follow-up to the [first-boot audit](audit-pstee-boot-2026-12-14.md), which logged 178 "Got confused
parsing object line" warnings. Rows are in [`found-issues.md`](../../found-issues.md).

## How upstream reads a compiled script

`script.2da`, which GemRB ships per game in `unhardcoded/<type>/`, sets the layout
(`core/GameScript/GameScript.cpp:1666–1696`):

| Key                      | pst                                                                 | bg2ee                                                   |
| ------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------- |
| `OBJECT_IDS_COUNT`       | 9: ea, faction, team, general, race, class, specific, gender, align | 7: ea, general, race, class, specific, gender, alignmen |
| `MAX_OBJECT_NESTING`     | 5                                                                   | 5                                                       |
| `ADDITIONAL_RECT`        | 1                                                                   | 0                                                       |
| `EXTRA_PARAMETERS_COUNT` | 0                                                                   | 0                                                       |
| `TRIGGER_POINT`          | 1                                                                   | 0                                                       |

`DecodeObject` reads `ObjectFieldsCount` integers, then `MaxObjectNesting` filters, then an optional
`[rect]`, then the name, and warns unless it ends on `OB` (`ParseBCS.cpp:48–100`). `ReadTrigger`,
under `TRIGGER_POINT`, scans `%d %d %d %d %d [%d,%d] "%s" "%s"`. Without it, the point is left out
(`ParseBCS.cpp:114–124`).

## PST:EE's compiled scripts

Measured over every BCS in PST:EE's KEY:

- **Objects:** all **133 236** object lines have one shape: 12 integers, no rectangle, then the
  name (`0 0 0 0 0 0 0 0 0 0 0 0 ""`). That is 7 IDS fields plus 5 filters, the BG2/EE layout.
- **Which 7 fields:** matching each position's values against PST:EE's own IDS files gives
  0 → EA only (2, 255), 1 → GENERAL (3, 8, 9, 13–16), 2 → RACE (only RACE.IDS covers 11, 59, 67, …),
  4 → SPECIFIC (only SPECIFIC.IDS covers 107, 196, …), and 3, 5, 6 unused. That is BG2's order
  (ea general race class specific gender alignment). Classic PST's order would put SPECIFIC at
  position 6, which nothing uses.
- **Triggers:** every trigger line is `id int0 flags int1 int2 "str0" "str1"`, with no `[x,y]`
  point (for example `16399 0 0 0 0 "LOCALSbd_tax_purposes" "" OB`).
- **Dialogs:** the only bracketed values in PST:EE's DLG text are 2-part points (`[483.543]`, 780
  uses), never dotted object specs, so the dialog object count does not come into play.

## What the pst table does to them

- **Objects:** 9 fields are read where 7 are present, so `general` lands in `faction`, `race` in
  `team`, and so on, and the 5 filters lose their first two values. The parse then runs off the
  line, which is where the warnings come from. Every object selector that names more than EA
  matches the wrong IDS table.
- **Triggers:** the scan stops at the missing `[`, so neither string parameter is read. Every
  `Global`, `Local`, `Dead` or `Exists` test in PST:EE's scripts loses its variable or object name.
  This is worse than the warnings suggest, because it is silent.

## Verdict

`pstee` uses bg2ee's `script.2da`: 7 fields in BG2 order, no rectangle, no trigger point. PST:EE
ships `ALIGNMEN.IDS` (and `ALIGN.IDS`), so bg2ee's `alignmen` resolves. Faction and team stay
available to triggers and actions that test them directly; they are just not object fields in
PST:EE's compiled format.

## Result

With bg2ee's table, a real PST:EE boot logs no "Got confused parsing object line" warning (the
first-boot probe logged them). `pstee-profile.test.js` decodes PST:EE-shaped object and trigger
lines under both tables: bg2ee's reads every field and the trigger's string, and pst's swallows two
filters, loses the string and warns.
