# PST:EE's own `.PRO` fields at 0x54–0x63 (PSTEE-15), 2026-12-14

Follow-up to the [projectiles audit](audit-pstee-projectiles-2026-12-14.md). PSTEE-15 said PST:EE's
`.PRO` words at `0x54–0x63` are not read, "so PST:EE's speed-0 curved projectiles (chromatic orb)
arrive at once".

## The fields

IESDP (`file_formats/ie_formats/pro_v1.htm`, the `[PSTEE]` rows) and NearInfinity
(`ProResource.java:276–284`, read only under the PSTEE profile) agree on eight signed words, and on
nothing beyond their names:

| offset | name                    |
| ------ | ----------------------- |
| 0x54   | angle increase minimum  |
| 0x56   | angle increase maximum  |
| 0x58   | curve minimum           |
| 0x5a   | curve maximum           |
| 0x5c   | THAC0 bonus             |
| 0x5e   | THAC0 bonus (non-actor) |
| 0x60   | radius minimum          |
| 0x62   | radius maximum          |

For the other EE games NearInfinity reads a 4-byte "max bounces" at `0x54` instead. GemRB reads none
of these: its importer stops at the success spell (`0x4c`).

## Measurement

All 54 PST:EE `.PRO` files were read. 13 set at least one word:

| file                             | type | speed | ext flags                                       | angle   | curve | THAC0       | radius |
| -------------------------------- | ---- | ----- | ----------------------------------------------- | ------- | ----- | ----------- | ------ |
| AMISS, IMISS, SPWI116, SPWI121   | 2    | 40    | CURVE (+ITERATION, WANDERING on the SPWI files) | 30, 30  | 4, 7  | 0, 0        | 0, 0   |
| MAGICMIS                         | 2    | 40    | CURVE                                           | 30, 30  | 4, 7  | 0, 0        | 0, 0   |
| GHOST                            | 2    | 15    | CURVE                                           | -60, 60 | 4, 7  | 0, 0        | 1, 400 |
| SPIN103                          | 2    | 10    | CURVE, …                                        | 30, 30  | 4, 7  | 0, 0        | 0, 0   |
| SPWI107                          | 2    | 40    | CURVE, ITERATION, WANDERING                     | 30, 30  | 0, 7  | 0, 0        | 0, 0   |
| SPWI408                          | 2    | 20    | CURVE, …                                        | 10, 10  | 0, 0  | 0, 0        | 0, 0   |
| SPIN107                          | 2    | 40    | **TOUCH**                                       | 0, 0    | 0, 0  | 0, -127     | 0, 0   |
| SPWI101 (chromatic orb), SPWI218 | 2    | **0** | CURVE, **TOUCH**                                | 15, 15  | 2, 2  | **3**, -127 | 0, 0   |

No other source sets these bytes: 0 of BG2:EE's 243, BG:EE's 228 and IWD:EE's 375 `.PRO` files, and
0 of GemRB's 1,380 shipped ones.

## Findings

1. **The THAC0 bonus has an exact GemRB home.** Every file with a THAC0 word sets
   `PEF_TOUCH` (0x1000000, "successful to hit roll needed", `Projectile.h:91`), and only those
   files. That flag makes GemRB roll `Actor::TouchAttack` (`Actor.cpp:11853–11896`) against the
   target. The bonus is that roll's bonus: the port adds it to the caster's to-hit there. This is a
   rule-25 port deviation. GemRB has no such field, the meaning comes from IESDP's and
   NearInfinity's name, and the data confirms it.
2. **The non-actor bonus already behaves as the data asks.** It is -127 in every file that sets
   it, so a non-actor caster never hits. GemRB's `TouchAttack` returns a miss when the caster is not
   an actor (`Actor.cpp:11860–11862`). The value is read and kept, and nothing else changes.
3. **Speed 0 is not shown to be a bug.** IESDP documents speed as `0x01–0xFF` and says nothing
   about 0. GemRB places a speed-0 projectile at its destination at once (`Projectile.cpp:809–812`).
   Ten PST:EE area projectiles use speed 0 that way. The claim that PST:EE flies SPWI101 from the
   new fields was a guess ("presumably" in the earlier audit). No source supports it, so GemRB's
   rule stays.
4. **Angle, curve and radius have no documented meaning.** GemRB's only curve is `bend`
   (`Projectile.cpp:1891–1892`), a fixed arc for iterated magic missiles. Mapping PST:EE's ranges
   onto it would be a guess (rule 11). The words are read and kept on the projectile for a later
   round, and they stay open as PSTEE-18.

## Port change

`parsePro` reads the eight words as `psteeFields` for every file. That is safe because, as measured,
no other game's data sets them. `PROImporter.getProjectile` stores them on the projectile, and
`copyProjectile` (`boot.js`) carries them. `Actor.touchAttack` adds `thac0Bonus` to the caster's
to-hit.
