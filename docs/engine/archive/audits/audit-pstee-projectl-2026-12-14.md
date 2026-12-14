# PST:EE — commented `projectl.ids` rows (PSTEE-2, PSTEE-3), 2026-12-14

Follow-up to the [first-boot audit](audit-pstee-boot-2026-12-14.md). Rows are in
[`found-issues.md`](../../found-issues.md).

## The data

PST:EE's `PROJECTL.IDS` has 81 rows, and 76 carry a trailing comment:

```text
23  spwi101  // chromatic orb - used by spwi101.spl
60  ghost    // howl of pandemonium ghost - used by spwi603.spl
```

Every IDS file in the other installs on hand has no `//` at all: BG:EE, BG2:EE, IWD:EE (the KEY
and `override/`), and GemRB's vendored `unhardcoded/*/*.ids`. PST:EE's `projectl.ids` is the only
file that uses them.

## What each reader does

| Reader                                                         | `spwi101  // chromatic orb …` becomes                                                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| GemRB `IDSImporter.cpp:26–33` + `ProjectileServer.cpp:215–225` | the whole tail, then `ResRef()` keeps 8 chars (`CString.h:93–106`): `spwi101 ` with a trailing space, so it does not match `SPWI101.PRO` |
| The port before this round                                     | the whole tail, stored untruncated as `resname` (PSTEE-3)                                                                                |
| NearInfinity `src/org/infinity/util/IdsMap.java:187–191`       | `spwi101`: the value is cut at `//` and trimmed                                                                                          |
| WeiDU `src/idslexer.mll:24` (and `idslexer2.mll:25`)           | `spwi101`: `//` starts a comment that runs to the end of the line                                                                        |
| The EE engine (by the shipped data)                            | PST:EE's projectiles work, so the engine reads past the comment                                                                          |

GemRB does not support PST:EE, and its reader does not handle this file. That is the case rule 25
covers: NearInfinity and WeiDU agree, and the shipped data needs it.

## Measured

How many of the 81 rows name a `.PRO` that PST:EE ships (KEY or `override/`):

| Reading                                    | Rows that resolve |
| ------------------------------------------ | ----------------- |
| The port before this round                 | 5                 |
| Upstream (`ResRef` truncation, no strip)   | 8                 |
| Comments stripped, then `ResRef` truncated | 55                |

No row is longer than 8 characters once stripped.

## Verdicts

- **PSTEE-3 (port the truncation).** `AddSymbols` stores `ResRef(GetStringIndex(i))`, at most 8
  characters. The port stored the raw string. Port it as upstream does. It makes no difference on
  classic data, where every name fits.
- **PSTEE-2 (strip `//` comments in the IDS reader).** This is a port deviation under rule 25:
  `parseIds` cuts a row's symbol at `//` and trims, as NearInfinity and WeiDU do. It is in the
  generic reader because that is where both references do it, and because no other known IDS file
  contains `//`, so nothing else changes. WeiDU's `/* … */` block comments are not ported: no shipped
  file uses them.
- **Residue, PSTEE-14 (P2): which projectile set `pstee` should use.** GemRB's pst set ships its
  own `gemprjtl.ids` (291 rows) and 164 `.PRO` files that rebuild classic PST's hardcoded
  projectiles, and `gemprjtl` always overrides the game's `projectl` (`ProjectileServer.cpp:50–55`).
  `pstee` mounts that set, so on a real boot 74 of PST:EE's 81 rows are replaced:
  - 47 rows where PST:EE ships its own `.PRO` get GemRB's classic one instead (23 `spwi101` →
    `chromorb`);
  - 20 rows PST:EE has no `.PRO` for are covered by GemRB's;
  - 4 rows have a `.PRO` in neither;
  - 3 rows point at a GemRB internal name (`<starsprite>`) where PST:EE ships its own.

  Only 7 rows reach the parse fix on a real boot: 257 and 261 (`--`, unused), 270 and 295–298
  (`spwi001`, `spwi007`…`spwi010`, the trap projectiles). Whether `pstee` should keep GemRB's
  classic projectiles or prefer PST:EE's EE-format `.PRO` files is a profile decision like PSTEE-6.
  It needs its own audit: what the 47 PST:EE `.PRO` files contain, and whether GemRB's
  ProjectileImporter reads them.
