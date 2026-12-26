# Audit: custom explosions of BG2:EE (2026-12-24)

Found while preparing the release check's spell scenes: a Cloudkill poisoned everyone and showed no cloud, a
Fireball lit its victims and showed no fire.

**Method.** Every `PRO` file of the BG2:EE install with an area part was read (42 of 142 have explosion type
254, "custom"), and the projectile numbers of all spells and items were matched to them. The meaning of the fields was
checked in IESDP (`file_formats/ie_formats/pro_v1.htm`, 0x217–0x240) and NearInfinity
(`src/org/infinity/resource/pro/ProAreaType.java`).

**Finding.** In the classic games the pictures of an explosion were in the executable. GemRB keeps them in
`areapro.2da`, by type (`ProjectileServer.cpp:147–190`). The Enhanced Edition moved them into the records, under type 254. GemRB reads those fields for its own purposes ("GemRB specific, not used in the original engine",
`PROImporter.cpp:124–132`), so three things go wrong:

1. The center animation is only played with the flag "use VVC" (`Projectile.cpp:1495`). IESDP: any type but 255 plays it,
   and the flag only adds what is needed for type 255.
2. The ring animation (0x230) is read as `Secondary`, which is only used together with `Spread`. Without a spread
   nothing is drawn: no flames for any fireball.
3. The extended flags (0x240) are read as GemRB's own. "Start scattered" + "repeat scattering" (0x54) then puts the clouds
   on the rim of the circle alone, and half of them, at random, have no picture (`APF_BOTH`).

**Outcome.** Fixed as EXPLCUSTOM-1 ([how](../../../../packages/engine-docs/mechanics/magic/projectiles.md#explosions-with-their-own-pictures)).
Fireball, Burning Hands, Cloudkill, Death Fog, Horrid Wilting, Insect Plague, False Dawn and Writhing Fog were looked
at in the game. The clouds showed a second defect, BLACKTILE-1: they were cut off over black tiles.

**Affected.** All 42:

| Projectile | Used by (first three)       | Center   | Spread   | Ring     | Flags  |
| ---------- | --------------------------- | -------- | -------- | -------- | ------ |
| 1PDEATHF   | SPWI614                     | —        | SPDFOGA  | —        | 0x54   |
| 1PINCIND   | SPWI810, SPIN570            | —        | SPINCINA | —        | 0x6054 |
| ARROWEX    | AROW06, SPWI009             | SPFIREPI | —        | SPFLAMES | 0x2210 |
| AXEEX      | —                           | SPFIREPI | —        | SPFLAMES | 0x2210 |
| BOLT2      | FIRESEED                    | FSEEDX   | FSEEDA   | —        | 0x2004 |
| BOLTEX     | —                           | SPFIREPI | —        | SPFLAMES | 0x2210 |
| BULLETEX   | AMUL01                      | SPFIREPI | —        | SPFLAMES | 0x2210 |
| BURNHAND   | SPIN938, SPIN956, SPWI103   | —        | —        | SPBHANDI | 0x7002 |
| CLOUD      | SPIN940, SPWI004, SPWI213   | —        | SPCLOUDS | —        | 0x54   |
| CLOUDKIL   | WAND13, SPIN673, SPWI016    | —        | SPCLOUDK | —        | 0x54   |
| CLOUDPC    | —                           | —        | SPCLOUDK | —        | 0x54   |
| DAGGEREX   | —                           | SPFIREPI | —        | SPFLAMES | 0x2210 |
| DARTEX     | —                           | SPFIREPI | —        | SPFLAMES | 0x2210 |
| DBFIREBL   | —                           | SPFIREPI | —        | SPFLAMES | 0x3202 |
| DDBREAT    | SPDD03                      | —        | —        | HDFBRER  | 0x7002 |
| DFIREBL    | SPWI712                     | SPFIREPI | —        | SPFLAMES | 0x2210 |
| FIREBALL   | ARROPHEO, POTN13, POTN26    | SPFIREPI | —        | SPFLAMES | 0x2210 |
| FIREBLGR   | —                           | FIREBGRX | —        | FIREBGRR | 0x2210 |
| FIREBLIC   | SPWI953, SPIN562, SPIN564   | FIREBICX | —        | FIREBICR | 0x2210 |
| FIREBLNS   | SPIN877                     | SPFIREPI | —        | SPFLAMES | 0x2210 |
| FIRESTOR   | SPWI399                     | SPFIREPI | —        | SPFLAMES | 0x2210 |
| GOLCLOUD   | SPIN979                     | —        | SPCLOUDK | —        | 0x54   |
| INSEC2     | SPIN689, SPPR517, SPPR717   | SPIPLAUI | —        | SPIPLARI | 0x0    |
| INSEC3     | —                           | SPIPLAUI | —        | SPIPLARI | 0x0    |
| PFIRE2     | WAND05, OHBFBALL, OHBWI304  | SPFIREPI | —        | SPFLAMES | 0x2210 |
| PWILT      | OHBDRAG1, SPWI812, SPWISH32 | SPHORWIL | SPHORWIA | —        | 0x2054 |
| REDHIT     | SPIN693                     | SPRDRAIM | SPRDRAE2 | —        | 0x6254 |
| SAFEFIRE   | MISC3H, SPIN713             | SPFIREPI | —        | SPFLAMES | 0x2210 |
| SPCL239    | SPCL239                     | SPCL239X | SPCL239R | SPCL239R | 0x6000 |
| SPEAREX    | —                           | SPFIREPI | —        | SPFLAMES | 0x2210 |
| BDWOFOG    | OHBWFOG                     | —        | BDWOFOGA | —        | 0x4    |
| FBFLAMES   | —                           | SPFIREPI | —        | SPFLAMES | 0x3202 |
| FBFLAMGR   | —                           | FIREBGRX | —        | FIREBGRR | 0x3202 |
| FBFLAMIC   | —                           | FIREBICX | —        | FIREBICR | 0x3202 |
| FDAWN      | SPPR609                     | FDAWNX   | FDAWNA   | —        | 0x6004 |
| GREEHIT    | SPIN691, DRGRBRHT, OHDMASK  | SPBDIMSP | SPBDRAE2 | —        | 0x7214 |
| SPDRBRTH   | SPWI922                     | —        | —        | SPFLAMES | 0x2210 |
| TRAPBOOM   | SPCL911B                    | SPSETSH  | —        | SPFLAMES | 0x2210 |
| BDETHRET   | SPPR751                     | —        | BDETHREA | —        | 0x7094 |
| BDSPFIRE   | SPPR450                     | BDSFIREH | BDSFIREA | —        | 0x7014 |
| CDDRBLCK   | SPIN893, OHRDARK            | SPSDIMSP | SPSDRAE2 | —        | 0x1214 |
| WRITHING   | SPPR250                     | —        | WRITHING | —        | 0x54   |
