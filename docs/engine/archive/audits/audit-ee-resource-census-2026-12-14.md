# Resource-parser census over the four EE installs, 2026-12-14

`scripts/ee-census.mjs` walked each install's `chitin.key`, pulled every resource of 17 types from
its BIF and ran the engine's parser on it. Totals:

| Game   | resources parsed                                   | failures             |
| ------ | -------------------------------------------------- | -------------------- |
| BG2:EE | 32,518 (2DA, ARE, BAM, CHU, CRE, DLG, EFF, …, WMP) | 2 CRE                |
| BG:EE  | 24,158                                             | 31 CRE, 1 EFF, 1 SPL |
| IWD:EE | 27,646                                             | 1 SPL                |
| PST:EE | 6,709                                              | 4 CRE                |

PVRZ-backed TIS files (399 / 343 / 173 / 123) are counted apart by the census and not decoded there.
A single resource can fail only one way, so each failure is listed below.

## 1. CRE "round-trip mismatch" (BG2:EE 2, BG:EE 31): census over-strictness, not a parse bug

The census rewrote each creature with `serializeCre` and demanded the original bytes back. All 33
failures have identical section offsets and counts. Every differing byte lies inside a resref
field, either after its NUL terminator or as a trailing space:

- `\0one` (a "None" overwritten by a NUL), as in 29 BG:EE `BP*` creatures and `BPARTY03` at
  0x258/0x260 (class, race and general scripts);
- `None␣␣` (GNOLLSU, BG2:EE) and `MAGE3\0R3` (BPARTY04, BG:EE);
- junk after the NUL in a memorised-spell resref (`A`, BG:EE) and in the dialog resref (SIFGHT).

GemRB reads every resref with `ReadRTrimString` (`DataStream.h:36`, `:142–147`). It stops at the
NUL and trims the spaces, so upstream drops the same bytes and writes zeros back. The port matches
it. The census now asks what matters: does the rewrite parse to the same record, and is a second
rewrite byte-identical?

## 2. `SPANDEAD.EFF` (BG:EE): the port refused a file upstream decodes — **port bug**

The file is 271 bytes, one short of the 272-byte V2 record. It is BG:EE's Animate Dead summon
(opcode 67). Upstream's `EFFImporter` never checks the size. `GetEffectV20` reads every field up to
`SecondaryType` (file offset 212) and then seeks over 60 bytes of padding, so the missing byte is
padding and GemRB returns a complete effect. The port threw "truncated body", so in the port this
summon could never be applied.

Fix: a V2 file holding every field upstream reads is decoded, its short padding is zero-filled,
and a warning names the file and the missing bytes (rule 12). A file too short for the fields
themselves is still refused, and logged.

## 3. Bad SPL signatures (BG:EE `CDDETECT`, IWD:EE `#BONECIR`) — verified clean

`CDDETECT.SPL` holds an `ITM V1  ` record. `#BONECIR.SPL` reads `SPL\x03V1  `. Upstream refuses
both (`SPLImporter.cpp:78–84`, "This file is not a valid SPL file"), and so does the port, with
its own logged error. Neither file is referenced by any ITM, SPL, BCS, DLG, CRE or EFF in its game.

## 4. PST:EE's four `CRE V1.1` creatures — **gap, follow-up slice**

`3PLANEA`, `ARMOIRE`, `SPLINT` and `THORNCO` are signed `CRE V1.1`. Three are placed in areas
(AR0605, AR0601, AR0603) and named by scripts and dialogs, so in the port they never appear.
Upstream refuses `V1.1` too (`CREImporter.cpp:452–474`). NearInfinity reads it as PST's `V1.2`
layout (`CreResource.java:568`, `:759`, `:1643`). The port decodes only `V1.0` so far, so the fix
needs GemRB's `V1.2` reader ported first, then `V1.1` read through it as a rule-25 deviation.
That is tracked as EE-RES-1.

## 5. PVRZ references, all four games (added the same day)

A probe (`grb-tmp/pvrz-census.mjs`) used the engine's own resource lookup to check every PVRZ
reference against its page's size: TIS tiles through `Tis.pvrRef`/`pvrzName`, and MOS V2 and
BAM V2 data blocks.

| Game   | TIS tile refs | MOS blocks | BAM blocks | pages | out of bounds |
| ------ | ------------- | ---------- | ---------- | ----- | ------------- |
| BG2:EE | 479,826       | 1,218      | 10,806     | 3,336 | 0             |
| BG:EE  | 489,051       | 1,285      | 7,827      | 2,951 | 0             |
| IWD:EE | 144,054       | 1,398      | 2,499      | 961   | 77 (MOS)      |
| PST:EE | 185,749       | 6,414      | 7,187      | 1,768 | 0             |

- IWD:EE's 77 out-of-bounds blocks all sit in legacy GUI backgrounds (`GOPSNDSB`, `GU10BK*`,
  `GUICUSTX`, …) whose pages (`MOS0028`, `MOS0053`, …) are 512×512 but which read up to x ≈ 995.
  Each page has one KEY entry and no override copy. Upstream skips those blocks; the port now does
  too (EE-CHU-2, [CHU audit](audit-ee-chu-census-2026-12-14.md)).
- Every "missing page" is page `0xFFFFFFFF`, IESDP's blank tile. Upstream's lookup of that name
  fails silently and the tile stays blank (`TISImporter.cpp:118–122`), and the port skips the page
  the same way (`resolveTilesetPages`). Verified clean.
- No TIS tile leaves its page in any game. The port's TIS path still threw on such a tile, where
  upstream leaves it transparent (`PVRZImporter.cpp:107–110`, `TISImporter.cpp:125–128`). That
  latent divergence is fixed as EE-RES-3: the tile is drawn transparent and logged once.
