# PST:EE — which projectile set `pstee` uses (PSTEE-14), 2026-12-14

Follow-up to the [projectl audit](audit-pstee-projectl-2026-12-14.md). Rows are in
[`found-issues.md`](../../found-issues.md).

## Two sets, one index space

- **GemRB's pst set** (`unhardcoded/pst/`): `gemprjtl.ids` (291 rows, 1–294) plus 164 `.PRO` files
  and the implicit spells they name (`orb.spl`, …). Classic PST hardcoded its projectiles, so GemRB
  rebuilt them. `gemprjtl` is added after the game's `projectl` and always wins
  (`core/ProjectileServer.cpp:50–55`).
- **PST:EE's own data**: `projectl.ids` (81 rows, 23–298) and 54 `.PRO` files, all `PRO V1.0` at
  512 or 768 bytes, the same layout as GemRB's.

For comparison, GemRB's bg2ee `gemprjtl.ids` has 77 rows, and only 8 overlap BG2:EE's own 253
(5 with the same name): there it fills holes. For pst it is the whole table, a stand-in for data
classic PST did not have, like `music.2da` (PSTEE-11).

## Overlap on `pstee`

`gemprjtl` replaces 74 of PST:EE's 81 rows. In **50** of them PST:EE ships its own `.PRO`:

```text
23 60 61 189 205–214 220 221 222 226 227 230 234 236 238 239 255 256 266 268 271–278 280–286 288–294
```

The two files mostly agree: same travel BAM, same sounds, same speed in most rows. They disagree
where it matters:

- **GemRB's files fire implicit spells written for classic PST's spells.** 14 of the 50 GemRB files
  name a success or failure spell, and 3 more (`<starsprite>`, `<stoned>`, `chost2`) have no file
  at all. PST:EE moved those effects into its own SPL files, so on `pstee` they apply twice:
  - **Row 23, Chromatic Orb.** PST:EE's `SPWI101` carries every effect for each of its nine level
    headers. GemRB's `chromorb` also applies `ORB` on impact (`Projectile.cpp:473–474` →
    `Interface.cpp:3648–3660`). At level 5 the stun (opcode 45) is applied twice. At level 10,
    `ORB` adds paralysis (109) where PST:EE's spell petrifies (134).
  - **Row 220, Ice Knife.** GemRB's `iknife` applies `SPWI207` on impact, and PST:EE's `SPWI207` is
    the spell that launched the projectile. Its damage (opcode 12) lands twice.
  - The rest: `pacify`→`PACIFY`, `strength`→`STR`, `istr`→`IMPSTR`, `holdund`→`HOLDUND`,
    `ignusorb`→`ORB`, `poone`→`POO`, the tints and `FIZZLE`s on 288–290, and `RUNE`, `LSTORM2`,
    `BSTORM2` on 291, 292 and 294.
- **Types differ.** For example, row 23 is a type-3 area projectile in GemRB's set and a type-2
  single target in PST:EE's; row 189 travels at 20 against PST:EE's 10, with another trigger radius.

## How PST:EE's files read here

All 54 PST:EE `.PRO` files and all 164 of GemRB's parse with the port's `parsePro`. GemRB reads the
EE header through `0x53`: extension flags, IDS targeting, failure and success spells
(`plugins/PROImporter/PROImporter.cpp`). It skips the rest. PST:EE defines its own fields at
`0x54–0x63` (spell angle min/max, curve min/max, two THAC0 bonuses, radius min/max; NearInfinity
`ProResource.java:276–284`), and 12 of its 54 files set them. They are not read. `PEF_CURVE` (0x20)
is read and implemented. A file with speed 0, such as PST:EE's `spwi101`, arrives at once
(`Projectile.cpp:809–812`), where PST:EE presumably flies it from the unread fields.

## Verdict

`pstee` drops those 50 rows from its `gemprjtl.ids`, so PST:EE's own `projectl` row and `.PRO`
stand. The grounds:

1. GemRB's pst projectiles stand in for data classic PST lacked. Where PST:EE ships the data, it
   wins, as for `SONGLIST.2DA` (PSTEE-11). bg2ee's `gemprjtl` likewise only fills holes.
2. PST:EE's spells are authored against PST:EE's projectiles. GemRB's implicit spells double or
   replace their effects.
3. Everything else stays: the 24 overlapping rows PST:EE has no `.PRO` for, the 217 rows only
   `gemprjtl` names, and the 164 GemRB files themselves. Game data is mounted first
   (`Interface.cpp:418–422`), so a same-named PST:EE file already wins.

The list is fixed in `pstee.js` from this measurement of the PST:EE install on hand. A mod adding a `.PRO`
for one of the other rows still gets GemRB's.

## Residue

**PSTEE-15 (P3).** PST:EE's own `.PRO` fields at `0x54–0x63` are not read, so its curved
projectiles with speed 0 (chromatic orb) arrive at once, and its angle, curve, THAC0 and radius
values are lost. The 24 rows PST:EE names without a `.PRO` still use GemRB's reconstructions,
including any implicit spells they carry. How the EE engine builds those rows is unknown.
