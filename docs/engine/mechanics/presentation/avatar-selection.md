# Avatar tables → body animation files (the avatars.2da law)

[Executable tests](../../../tests/presentation/avatar-selection.test.js) · [Animation stances](animation-stances.md) · [Draw order](draw-order.md) · [Gap: real BAM art](#gap-real-bam-art)

> **2026-11-20:** the engine port of `CharAnimations::GetAnimation` /
> `SetupColors` and `Actor::Draw` (draw-move milestone 3) replaced the retired
> host's resolution (`sprites.js`); its host-integration notes are
> [archived](../../archive/avatar-web-host-integration.md).

How a creature's CRE `AnimID` selects a body animation file and cycle: the
`avatars.2da` row, the stance→suffix laws (`AddVHR2Suffix` / `AddLRSuffix` /
`AddLR3Suffix` / `AddMHRSuffix`), and where the table data comes from. Dug
from `_blobs_/gemrb-master` on 2026-11-08 while fixing "lesser clay golems
render rainbow / Cambion & Shadow Thieves render as dots" (cite paths
relative to its `gemrb/` dir). Port, under `packages/engine/src/`:
`core/Avatars.js` (table loading and row lookup), `core/CharAnimations.js`
(`getAnimResRef`, the stance suffix laws) and `core/Paperdoll.js`; tests
`avatars.test.js`, `paperdoll.test.js` and `gui-paperdoll.test.js`. The first
port lived in the retired `packages/core` and `apps/web`.
This **supersedes** the structural `bodyLayout` inference called for in
[animation-stances.md](animation-stances.md) §"Animation type" — the
`GetAnimType`-equivalent lookup has now landed and every TYPE in upstream's
`GetAnimResRef` switch is ported (see § "Suffix-law coverage"). The retired
host's `bodyLayout` inference is gone and no engine path needs one.

## Why the table matters (rainbow-golem root cause)

Without the real table we used a hand-written demo body-prefix map that
picked `MOHG_G1`-family art for golems; that family decodes to a corrupt
embedded palette (rainbow) for these actors, while the correct avatar row
(0x7f07 → `MGLC`, VHR2) renders brown clay golems through the _same_
embedded-palette decode path. No palette post-processing was involved — the
only bug was resource selection. The table also fixed actors whose animIDs
were 0 or unknown to the map (they stayed dots): the demo CREs use real
BG2 animIDs (Shadow Thief 0x6300, Cambion 0x2300, Ulvaryl 0x7f22 …) that
the table resolves.

## Where the data lives

GemRB loads `avatars.2da` via `LoadTable("avatars")` — **required**
(`CharAnimations.cpp:55–58`). The Infinity Engine install does not ship it;
it is part of the engine's own data dir (`gemrb/unhardcoded/<gameType>` then
`gemrb/unhardcoded/shared`, consulted at the _lowest_ precedence,
`Interface.cpp:393–401`). grb-js vendors those tables
(`packages/engine/src/data/unhardcoded/`, vendored by
`scripts/vendor-unhardcoded.mjs`) and `core/Resources/game-sources.js` mounts
them below the game's own sources (`Interface.cpp:388–399`), so a mod/game
override legitimately wins. The BG2 demo KEY
has no avatars.2da — the vendored copy answers.

`avatarTablesFromUnhardcoded(overrides)` (`core/Avatars.js`) replaces each
table _individually_ (`overrides.avatarsText ?? vendored("avatars.2da")`, same
for the other tables). The engine boot (`boot.js`) reads `AVATARS`, `STANCES`,
`BLOODCLR`, `WALKSND`, `SHADOWS` and `WINGBUFF` synchronously through the
resource scheduler and passes the text as overrides, with `resdata.ini` or
`sounds.ini` when the game has one (`CharAnimations.cpp:84–95`).

## Table layout + load law (`CharAnimations.cpp:55–217`)

Columns (`AV_*`, `CharAnimations.h:20–27`): `AT_1..AT_4` = 0–3 (prefixes;
`Prefixes[0]` = body, others = equipment parts), `ANIMTYPE` = 4,
`CIRCLESIZE` = 5, `USE_PALETTE` = 6, `SIZE` = 7, table ends at `MAX_ANIMS`
= 19. Row name = AnimID, hex (`0x20`) or decimal — `strtoul` base 0
(`num()` in the port). `SIZE` is the first char of col 7; `*` → 0. Rows are
sorted by AnimID ascending before any lookup (`:97–99`).

Post-load merges, in GemRB's order:

- **bloodclr.2da** (`:101–125`): rows `[value, rmin, rmax, flags]`; applied
  over every avatar row with `rmin ≤ AnimID ≤ rmax`; skip if `rmin > rmax`
  or `rmax > 0xffff`. Ported (`mergeBloodColors`).
- **walksnd.2da**: walk sound resref only — not animation geometry, **not
  ported** (sounds deferred).
- **stances.2da** (`:157–181`): row name = animID (exact match only), col0
  = from-stance, col1 = to-stance; stored per-row in `stanceOverride[19]`
  (identity default). Applied by `avatarStance(row, stance)` **before** the
  suffix law (`GetStance`-side equivalent, `:275`). Ported.
- **shadows.2da** and **wingbuff.2da** (`:183–216`): merged by `core/Avatars.js` since r1601; a missing `shadows.2da` is tolerated as upstream does.
- walkscale/runscale/bestiary columns from GemRB's `resdata.ini` are desktop
  config; **not modeled** (deviation).

## Row lookup law (`CharAnimations.cpp:615–641`)

Scan from the largest row down; first row with `AnimID ≤ animId` wins — a
**floor** lookup over the sorted table (`while (AvatarsRowNum--)`). Miss →
GemRB logs "Invalid or nonexistent avatar entry" and draws nothing
(`CharAnimations.cpp:641`); our `findAvatarRow` returns `null` and the host keeps its
fallback. The `ONE_BYTE_ANIMID` quirk (`CharAnimations.cpp:628–633`: `id &= 0xff` when the
high nibble is `0x6`/`0xE`) is a **PST-only** feature (`globals.h:48`); it
is ported behind the opt-in `{ oneByteAnimId }` and never set for BG2.

## Suffix laws — stance + facing → `(resRef, cycle)`

`CharAnimations.getAnimResRef` (`core/CharAnimations.js`) returns the body
file + cycle index; the caller resolves `stances.2da` first. (The retired host
carried a second copy, `stanceAnimRef`, that the wave-9 audit deleted.) Laws per
`avatars.2da` TYPE (`IE_ANI_*` type codes, `CharAnimations.h:53–76`):

### VHR2 (type 4 = `IE_ANI_CODE_MIRROR_2`, golems/mephits e.g. MGLC, MIMP)

`AddVHR2Suffix` (`CharAnimations.cpp:1490–1566`). Nine orientations per file:
`cycle = SIXTEEN_TO_NINE[orient] + cycleBase` (`SixteenToNine` at
`core/Orientation.h:55`). Suffix → base-cycle (from the ported table):
WALK `G11`:0 · READY `G1`:9 · AWAKE/HEAD_TURN `G12`:18 · DAMAGE `G13`:27 ·
DIE/EMERGE/GET_UP/PST_START `G14`:36 · SLEEP/TWITCH `G15`:45 ·
ATTACK/ATTACK_BACKSLASH `G21`:9 · ATTACK_SLASH `G2`:0 · ATTACK_JAB `G22`:18 ·
HIDE `G22`:0 · SHOOT `G24`:27 · CAST `G25`:45 · CONJURE `G26`:54.

### LR (type 2 = `IE_ANI_FOUR_FILES`, "MDKN…E" e.g. MDKN, MSIR)

`AddLRSuffix` (`CharAnimations.cpp:2369–2436`). `cycle = (orient >> 1) + cycleBase`; when
`orient > 9` append `E` (mirrored half-circle files, `:2431–2434`).
WALK/HIDE `G1`:0 · AWAKE `G1`:8 · READY/HEAD_TURN `G1`:16 · DAMAGE `G1`:24 ·
DIE/EMERGE/GET_UP/PST_START `G1`:32 · SLEEP/TWITCH `G1`:40 ·
ATTACK/ATTACK_BACKSLASH `G2`:0 · ATTACK_SLASH/CAST/CONJURE `G2`:8 ·
ATTACK_JAB/SHOOT `G2`:16.

### LR3 (type 5 = `IE_ANI_SIX_FILES_2`, e.g. MOGR)

`AddLR3Suffix` (`CharAnimations.cpp:2447–2503`). Same fold/`E` rule. WALK `G1`:16 · READY `G1`:8
· HEAD_TURN/AWAKE/HIDE `G1`:0 ("could be wrong" — upstream comment) ·
ATTACK/ATTACK_BACKSLASH `G2`:0 · ATTACK_SLASH/ATTACK_JAB `G2`:8 (no third
attack anim) · CAST/CONJURE/SHOOT `G3`:0 · DAMAGE `G3`:8 ·
DIE/GET_UP/EMERGE/PST_START/SLEEP `G3`:16 · TWITCH `G3`:24.

### TWENTYTWO (type 6 = `IE_ANI_TWENTYTWO` "5+3", MDGU1, MSKL1)

`AddMHRSuffix` (`CharAnimations.cpp:2015–2128`). Orient is halved (`:2018`); `E` files apply
when the halved value ≥ 5 (`:2119–2122`) ⇔ raw `orient > 9` — same test as
LR/LR3. All G1-based: WALK `G1`:0 · READY `G1`:8 (two-weapon style would use 24;
weapon parsing deferred) · AWAKE `G1`:16 · HEAD_TURN `G1`:32 · DAMAGE `G1`:40 ·
DIE/GET_UP/PST_START/EMERGE `G1`:48 ("Die reversed" comment) · TWITCH `G1`:56 ·
SLEEP `G1`:64. HIDE has no sprite (transparency only, `CharAnimations.cpp:2082–2084`) → null.
Weapon/ranged stances (ATTACK*, CAST/CONJURE/SHOOT variants) pick weapon-
prefix files via `SlashPrefix[WeaponType]` / `RangedPrefix[RangedType]`, driven
by the actor's equipment: `Actor::SetUsedWeapon`/`SetUsedShield`
(`Actor.cpp:10039–10082`, ported) call `setWeaponType`/`setRangedType`, and
`getEquipmentResRef` supplies the weapon/off-hand/helmet part refs.

### CODE_MIRROR (type 0 = `IE_ANI_CODE_MIRROR`, humanoid paperdoll)

`AddVHRSuffix` (`CharAnimations.cpp:1779–1885`) — the humanoid law (duergars `CDMB1`/`CDMW1`,
Shadow Thieves `CHMB1`, …). Half-circle folded **inside one suffixed file**:
`cycle = SIXTEEN_TO_NINE[orient] + cycleBase` (`CharAnimations.cpp:1782`); no `E` files. Suffix
→ base-cycle: WALK `G11`:0 · READY `G1`:9 · DAMAGE `G14`:36 · DIE `G15`:45 ·
SLEEP/TWITCH `G16`:54 · AWAKE `G17`:63 · GET_UP/EMERGE/PST_START `G19`:81 ·
CAST `CA`:0 · CONJURE `CA`:9 · HEAD_TURN `G12`:18. Deviations (deviation
notes in `avatars.js` `VHR_SUFFIXES`): ATTACK*/SHOOT need
`Slash/Back/Jab/RangedPrefix[WeaponType]` from CRE equipment → null; READY's
two-handed branch (`g13`:27, `CharAnimations.cpp:1853–1862`) always takes one-handed `g1`:9;
HEAD_TURN's `RandomFlip()` g12/g18 coin (`CharAnimations.cpp:1838–1847`) deterministically
picks `g12`:18; HIDE keeps the previous suffix upstream (`CharAnimations.cpp:1850–1851`) — a
stateless lookup picks `G1`:0 (the engine fades the sprite during hiding
anyway).

### Horizontal reflection

For CODE_MIRROR and VHR2 the west and east facings share the same
cycle. GemRB flips the east half (`Orient > 8`) horizontally after
selection (`CharAnimations.cpp:1050–1070`). It also changes the frame
hotspot to `width - hotspotX` (`Animation.cpp:153–175`). The browser
reflects around the actor's feet, which gives the same adjusted
anchor and lets both facings share a decoded bitmap. North and south
remain unflipped. LR, LR3 and TWENTYTWO use separate east files.
Other mirror families in the same upstream switch still lack their
file and cycle rules. The Chromium movement check requires the real
player BAM to be drawn with the reflected transform while walking east.

### Suffix-law coverage (re-verified round 1463)

**Every** `avatars.2da` TYPE in `GetAnimResRef` (`CharAnimations.cpp:1244–1367`,
the switch is `:1248–1366`)
now has its suffix law in `getAnimResRef`/`add*Suffix`: `ONE_FILE` (1),
`FOUR_FILES_3` (18, `addHLSuffix`, `:2662–2721`), `TWO_FILES`/`_2`/`_3`/`_3B`/
`_3C`, `TWO_FILES_4`/`_5`, `FOUR_FILES`/`_2`/`_3`, `SIX_FILES`/`_2`,
`TWENTYTWO`, `TWO_PIECE`, `CODE_MIRROR`/`_2`/`_3`, `BIRD`, `FRAGMENT`,
`FOUR_FRAMES`/`_2`, `NINE_FRAMES`, and the PST types. The merge switch in
`GetAnimations` (`:1081–1145`) is ported too, including its quirks:
`FOUR_FILES_3` halves the orientations for **WALK only**, `TWO_FILES_4` writes
one part into every stance×orient cell, and the PST family pairs everything
except WALK/RUN/PST_START. An unknown type throws (`default:` `error()`,
`:1364–1365`), matching upstream.

There is therefore no "structural fallback for an unported type" left in the
engine (the interim host's `stanceAnimRef` copy was deleted in wave 9). All
three extra avatar tables GemRB merges are ported: `walksnd.2da`
(`mergeWalkSounds`, r1399) and the `shadows.2da` / `wingbuff.2da` merges
(`CharAnimations.cpp:181–216`, r1601, `r1601-avatars-shadows-wingbuff.test.js`).
None of the three ships in the retail EE install or the demo disc
(`grb find "<game>" "^(shadows|walksnd|wingbuff)\.2da$"` → 0 matches), so on
those targets the merges find nothing to read. Walk sounds reach the no-op
audio seam.

## Full dispatch census — `GetAnimResRef` switch (`CharAnimations.cpp:1248–1366`)

Digged once (round 31). Every `avatars.2da` TYPE (`CharAnimations.h:54–76`)
and what GemRB does with it; implemented-in-grb-js marked ✅ (suffix law in
`stanceAnimRef`), others fall to the structural scan. `orient` = 16-point
compass (`Orientation.h:31–47`: S=0, W=4, N=8, E=12).

| TYPE     | name                   | GemRB law (`CharAnimations.cpp:1245–1350`)                                                                                                        | ported                  |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| 0        | `IE_ANI_CODE_MIRROR`   | `AddVHRSuffix` — 16 orient/file (`:1262`)                                                                                                         | ✅                      |
| 1        | `IE_ANI_ONE_FILE`      | `Cycle = one_file[stance] * 16 + Orient` (`:1281`)                                                                                                | ✅                      |
| 2        | `IE_ANI_FOUR_FILES`    | `AddLRSuffix` (`:1322`)                                                                                                                           | ✅ (LR)                 |
| 3        | `IE_ANI_TWO_FILES`     | `AddTwoFileSuffix` (`:1318`)                                                                                                                      | ✅                      |
| 4        | `IE_ANI_CODE_MIRROR_2` | `AddVHR2Suffix` — 9 orient/file (`:1342`)                                                                                                         | ✅ (VHR2)               |
| 5        | `IE_ANI_SIX_FILES_2`   | MOGR variant of FOUR_FILES → `AddLR3Suffix` (`:1334`)                                                                                             | ✅ (LR3)                |
| 6        | `IE_ANI_TWENTYTWO`     | `AddMHRSuffix` — 5+3 files (`:1289`)                                                                                                              | ✅ (MHR)                |
| 7        | `IE_ANI_BIRD`          | The avatar prefix is the full BAM name. `Cycle = 9 + SixteenToNine[Orient]` (`:1265–1268`), reflected east of north (`:1055–1067`).               | ✅ (single-file family) |
| 8        | `IE_ANI_SIX_FILES`     | `AddSixSuffix` (MCAR/MWYV) (`:1285`)                                                                                                              | ✅                      |
| 9        | `IE_ANI_TWO_FILES_3`   | IWD anims → `AddMMRSuffix(false)` (`:1297`)                                                                                                       | ✅                      |
| 10       | `IE_ANI_TWO_FILES_2`   | low-res BG1 anims → `AddLR2Suffix` 4+4 (`:1293`)                                                                                                  | ✅                      |
| 11       | `IE_ANI_FOUR_FRAMES`   | `AddFFSuffix` (wyvern) (`:1250`)                                                                                                                  | ✅                      |
| 12       | `IE_ANI_NINE_FRAMES`   | `AddNFSuffix` (dragon) (`:1258`); assembly special `:985`                                                                                         | ✅                      |
| 13       | `IE_ANI_FRAGMENT`      | `(animID & 0xf200) == 0x0200` → `Cycle = (animID - 0x200) / 0x10`; `animID == 0x0100` → `RAND(0, 8)`; else `SixteenToFive[Orient]` (`:1270–1276`) | ✅                      |
| 14       | `IE_ANI_FOUR_FILES_2`  | `AddLRSuffix2` (METT) (`:1326`)                                                                                                                   | ✅                      |
| 15       | `IE_ANI_CODE_MIRROR_3` | like `CODE_MIRROR_2`, fewer cycles in G26 (`:1345–1346`)                                                                                          | ✅                      |
| 16       | `IE_ANI_TWO_FILES_3B`  | IWD → `AddMMR2Suffix` (MBBM) (`:1301`)                                                                                                            | ✅                      |
| 17       | `IE_ANI_TWO_PIECE`     | `AddTwoPieceSuffix` (MAKH); stanceID==HIDE special (`:887`)                                                                                       | ✅                      |
| 18       | `IE_ANI_FOUR_FILES_3`  | `AddHLSuffix` — "mostly civilians" (`:1330`)                                                                                                      | ✅                      |
| 19       | `IE_ANI_TWO_FILES_4`   | **inline: `NewResRef.Append("g1"); Cycle = 0`** — one file, one cycle, all stances (`:1309–1311`)                                                 | ✅                      |
| 20       | `IE_ANI_FOUR_FRAMES_2` | `AddFF2Suffix` (MDEM) (`:1254`)                                                                                                                   | ✅                      |
| 21       | `IE_ANI_TWO_FILES_5`   | `AddTwoFiles5Suffix` (MMEL) (`:1314`)                                                                                                             | ✅                      |
| 22       | `IE_ANI_TWO_FILES_3C`  | IWD → `AddMMRSuffix(true)` (MWDR) (`:1305`)                                                                                                       | ✅                      |
| 56/57/58 | PST types              | PST-only, unused in BG2                                                                                                                           | n/a                     |

The merge switch in `GetAnimations` (`:1081–1145`) governs how loaded parts
are merged into `Anims[stance][orient]`: all multi-file types call
`ReduceToHalf(Orient)` (16 → 8 orientations, the second half swapped in),
`FOUR_FILES_3` halves **WALK only**, and `TWO_FILES_4` writes the one part
into every stance×orient cell — the single-cycle law again.

The table is not prose: [the executable test](../../../tests/presentation/avatar-selection.test.js)
walks every TYPE through `getAnimResRef` with a recording `this` and asserts the
helper each one calls (and the four inline cases: 1, 7, 13, 19), so a wrong case
label or a dropped type fails there. It also pins the LR / VHR2 / LR3 /
TWENTYTWO / VHR cycle tables as literal vectors, including the `orient > 9` `e`
file and the HIDE-with-no-sprite case.

Key consequence for the AR0603–AR0605 "placeholder disc" report: only
type 19 literally appends lowercase `"g1"`; everything else that draws a
disc in the demo install draws it because its body family lives in
`CREAnim.bif`, which the demo disc never shipped (see "Data gap" below).
It is **not** a suffix bug in the port. Demo census (round 31, probes):
AR0604 KCHILD1/2 → NSIM/NSIW **t18** (civilians), KSLAVE01 → MSIR t2,
KFTOWN01 → MSPI t14; AR0605 KSHADOW → MSHD t4, KDEMON01 → MDKN t2,
KWEREWL → MWER t14, KEARTH → MOGN t14; AR0603 DSTHIEF/ISHTHF/ISHCLO →
CHMB1 t0, DUEMAG02 → CDMW1, DUEARC01 → CDMB1, IRETHF05 → CHFW1, MEP* →
MIMP t4. The CHMB1/CDMW1/CDMB1/CHFW1 families DO ship in the demo — their
types (t0 CODE_MIRROR variants / t2) await their suffix laws (job: port
`AddVHRSuffix`/`AddLRSuffix` coverage so they leave the structural scan with
correct cycles, not discs).

## Data gap: `data/CREAnim.bif` is absent from the BG2 demo ISO (measured)

The demo-trimmed placeholder families `NSIM/NSIW` (AR0604 children),
`MSHD` (shadows), `MWER` (werewolves), `MOGN` (elementals), `MIMP` (imps),
`MSIR` (slaves), `MSPI`, `MDKN`, `NFAM` resolve correctly through the
avatars law (`${prefix}G1` …) — but their BAMs live only in
`data/CREAnim.bif`. Measured: `7zz l <demo ISO> | grep -ic creanim` → **0**
entries; the ISO (Computer Gaming World CD, Nov 2000, non-EE) never carried
the archive, so no engine (GemRB included) can show these actors in this
install. `chitin.key` lists 33 archives; disk has 31 — the 2 other
mismatches (`CD2/data/AREA060A.bif`, `AREA070C.bif`) are also demo trims;
KEY sizes there are harmless (BIF entry lookup uses the internal locator,
not the KEY size). The full-retail install resolves all of these. The host
logs each affected actor (`sprite-nobody` / `sprite-nobam` WARNINGs carry
area + position, per actor) instead of failing silently.

### animID with no avatar row (`CharAnimations.cpp:615–641`)

Floor lookup walks the (ascending) table backwards for
`AvatarTable[i].AnimID <= AnimID`. No row at or below the animID → GemRB
logs `ERROR "Invalid or nonexistent avatar entry: {:#x}"` and the actor has
no animation (`CharAnimations.cpp:641`). Measured example: AR0603 CRE "Frennedan"
ships `AnimationID = 0` (real demo data — the ARE record's own animation
field is ignored: AREImporter.cpp:1067 `str->Seek(4, GEM_CURRENT_POS);
//actor animation, unused`); upstream draws nothing, we draw a dot + WARNING.
Classic and EE `avatars.2da` rows are identical for all BG2 animIDs probed,
so one vendored table serves both (our floor matches at `findAvatarRow`).

The demo's AR0603 actor records observed during the level-load audit use
external CREs; the earlier description of this example as embedded was
incorrect. A real-disc area-import test now checks each loaded actor against
its actual CRE source and verifies its initialized area backlink.

## Body palette law (`USE_PALETTE` column, `SetupColors`)

The avatar row's col 6 (`USE_PALETTE`) decides how the body BAM's palette is
chosen (`SetupColors(type)`, `CharAnimations.cpp:496–553`):

- **`"1"`** → keep the embedded BAM palette (`:533–535`). Correct for the
  monster families (`MGLC`/`MIMP`/`MDKN` …) — their art ships with its own
  colors.
- **any other non-`"0"`** → GemRB loads a special gradient palette file
  `"{Base4}_{pal2}"` (`:535–548`). **Not ported** — the BG2 demo census
  contains only `0` and `1` for visible creatures, so this branch is
  unreachable there (deviation).
- **`"0"`** (humanoid paperdolls: `CHMB1`, `CDMB1`, `MDGU1` …) → the embedded
  palette is **replaced**: `*pal = SetupPaperdollColours(Colors, UnderType
(type))` (`:551`). Ignoring this is exactly why Shadow Thieves and duergars
  rendered as rainbow garbage: their embedded palette is dummy gradient bytes
  meant to be overwritten.

`SetupPaperdollColours` (`:2930–2986`) rebuilds a 256-entry palette from the
CRE per-slot color indices (`Colors`, see below):

- shift `s = Clamp(8 * type, 0, 31)`; every entry is `palette >> s` — a
  per-actor brightness/dark-skin multiplier (BG2 uses `type` 0; the demo has
  no nonzero paperdoll types).
- buffer starts 256× transparent black. Seven groups — `METAL 0`, `MINOR 1`,
  `MAJOR 2`, `SKIN 3`, `LEATHER 4`, `ARMOR 5`, `HAIR 6` — take
  `pal16 = GetPalette16(Colors[idx] >> s)` and copy its first **12** colors
  to `0x04 + idx*12`. `GetPalette16` (`Interface.h:400`) = gradient-table row
  index, out-of-range clamps to row 0.
- then fixed 8-entry patch blocks: `0x58←0x11`, `0x60←0x1d`, `0x68←0x11`,
  `0x70←0x05`, `0x78←0x35`, `0x80←0x35`, `0x88←0x11`; the **first** leather
  loop `for (i = 0x90; i < 0xa8; i += 8) ← 0x35` (note the gap at `0xa8..0xaf`
  that stays default); `0xb0←0x29`; the **second** loop
  `for (i = 0xb8; i < 0xff; i += 8) ← 0x35`.
- finally `buffer[1] = (0,0,0,255)` — the shadow slot, opaque black; entry 0
  stays the transparent color key.

The gradient table is `mpalette.bmp` (`[resources] Palette16 = MPALETTE`,
vendored `unhardcoded/bg2ee/gemrb.ini:56`, in `packages/engine/src/data/unhardcoded/bg2ee.js`), loaded by
`LoadPalette<16>`-style code (`Interface.h:643–662`): one palette per **BMP
row**, clipped to `size` entries — the file is 12×120 @24bpp → 120 gradients
× 12 colors. Row order is a direct top-down mapping, **no flip** (empirically
confirmed: row 0 = dark reds, which is what makes the Shadow Thief render
correctly). `decodeBmp` already yields top-left-origin RGBA.

CRE colors: four palettes (body/weapon/shield/helmet) × seven slots; BG2 CREs
store the **body** palette as 7 bytes at `0x2C8` (`CREImporter.cpp:849–858`;
`plugins/CREImporter/CREImporter.js` reads exactly that). `SetupColor`'s `randcolr.2da`
randomization (`:761–798`) is a **pass-through** — the table is absent from
the demo install, so colors arrive verbatim (documented deviation; same in
GemRB with this install).

Port: `packages/engine/src/core/Paperdoll.js` (`palettesFromImageRows`,
`setupPaperdollPalette`, from `CharAnimations.cpp:2930–2986` and
`Interface.h:643–662`). `MaybeUpdateMainPalette`'s reseed (`CharAnimations.cpp:281–295`)
is `CharAnimations.maybeUpdateMainPalette` (`core/CharAnimations.js`). Tests: `paperdoll.test.js`
(golden buffer incl. the `0xa8` gap) and `gui-paperdoll.test.js`. The first
port (the retired `packages/core` and `apps/web` hosts) was visually verified
on AR0602: Shadow Thief `CHMB1` and the duergars render paperdoll colors
instead of rainbow.

## Verified probes (BG2 demo, 2026-11-08)

The opening creates `M05PCSPY` with animation `0xD300`. `ABIRG1`
has 18 cycles. Its flight cycles 9–17 contain four frames each,
including opaque 4×10 and 4×11 frames in cycles 9 and 17. The
browser uses the real flight frames and excludes birds from its
small-frame placeholder filter.

animID → row/prefix → law. AR0601: 9 mephits 0x7f03 → `MIMP` (VHR2).
AR0602 (28 non-PC actors, all resolve; e2e asserts the count): 0x7f07 →
`MGLC` ×4 (golems), 0x7f05 → `MDJI` ×2, 0x7f08 → `MOTY`, 0x7f03 → `MIMP` ×3,
0x2300 → `MDKN` (LR; READY@o10 → `MDKNG1E`:21, WALK@o10 → `MDKNG1E`:5),
0x2000 → `MSIR` ×3 (LR), 0x6405 → `MDGU1` (MHR; the duergar mage Rielev
faces > 9 → READY from `MDGU1G1E` — this is the actor that exposed the
in-flight-load race above; note the whole `MDGU1*` family ships as 2×2
placeholder frames in the demo install — `MDGU1G1` is 180/180 2×2,
`MDGU1G11`/`G11E` missing — so even upstream GemRB draws a 2×2 blank there;
Rielev's dot is a demo-data limitation, not a port defect, while the law
itself resolves and is exercised), 0x6403 → `MSKL1` (MHR), 0x6102 →
`CDMB1` ×5 + 0x5202 → `CDMW1` (duergars, CODE_MIRROR), 0x6300 → `CHMB1` ×6
(shadow thieves, CODE_MIRROR). AR0603: 0x6300 → `CHMB1` (Shadow Thief/Assassin),
0x7f22 → `MVAF` (LR3; READY@o0 → `MVAFG1`:8, WALK@o0 → `MVAFG1`:16 —
Ulvaryl), 0x6102/0x5102 → `CDMB1`, 0x6210 → `CHFW1`, 0xc800 → type 18
(fallback path). Law vectors encoded as tests in
`packages/engine/test/avatars.test.js`.

## Palette build law — SetupRGBModification / SetupPaperdollColours / LockPalette (round 1221, verified)

**SetupRGBModification (CharAnimations.cpp:2855–2908)** — static per-part recolor
of a loaded palette; `tmods = mods + 8*UnderType(type)` selects the actor's
ColorMod group (`Actor.cpp` ColorModStorage = 8 entries per PaletteType):

- entries 0–3 copied unchanged (transparency/shadow block, :2864);
- twelve-color gradient bands at 0x04/0x10/0x1c/0x28/0x34/0x40/0x4c driven by
  tmods[0..6] (:2867–2880) — seven contiguous 12-entry bands, no overlap
  (0x04–0x0f is tmods[0], 0x1c–0x27 is tmods[2]);
- eight-color blocks: 0x58→tmods[1], 0x60→tmods[2], 0x68→tmods[1],
  0x70→tmods[0], 0x78/0x80→tmods[4], 0x88→tmods[1], 0x90–0xa7→tmods[4]
  (:2881–2896);
- 0xA8–0xAF copied unchanged (:2898); 0xB0–0xB7→tmods[3]; 0xB8–0xFF→tmods[4]
  (:2901–2903). ApplyMod semantics (ADD/HARD/BRIGHTEN/TINT clamps) are the
  existing law; `dest.a = src.a` always (:2745ff).

**SetupPaperdollColours (CharAnimations.cpp:2930–2983)** — the paperdoll
palette from `Actor::Colors`:

- `s = Clamp(8*type, 0, 31)`; gradient index value = `colors[idx] >> s`
  **unsigned** (:2932, :2949) — type 0 takes the low byte, type 4 shifts by 31.
- Seven 12-color gradients (METAL/MINOR/MAJOR/SKIN/LEATHER/ARMOR/HAIR) land at
  `0x04 + idx*12` — the FIXME offset only skips the transparency colors
  (:2950–2952, upstream comment kept).
- memcpy chains (:2956–2981): 0x58←0x11 minor, 0x60←0x1d major, 0x68←0x11,
  0x70←0x05 metal, 0x78/0x80←0x35 leather, 0x88←0x11, band 0x90–0xa7←0x35,
  0xB0←0x29 skin, tail 0xB8–0xF8←0x35.
- `buffer[1] = Color(0,0,0,255)` — shadow, half-trans'ed downstream (:2983).

**LockPalette (CharAnimations.cpp:439–452)** — locks the color palette once
usable: already-locked → no-op (:441); `GetAnimType() >= IE_ANI_PST_ANIMATION_1`
(=56, CharAnimations.h:79) → PST animations never lock (:443–446); else
**force init**: `SetColors(gradients)` + `GetAnimation(stanceID, S)` (:448–450),
and lock only if `PartPalettes[MAIN]` materialized (:451–452).

Pinned in `packages/engine/test/charanimations-palette-verify.test.js` (4 tests).

## Gap: real BAM art

The test pins the _names and cycles_ a TYPE produces; it cannot prove that the
produced BAM exists or that its cycle has art. The demo/EE measurements in this
page (which family ships where, `CREAnim.bif` absent from the demo disc, the
`MDGU1*` 2×2 placeholders, the 208-BAM orientation census) are data
observations over stock files — they need the installs, so they stay unpinned
here and are checked by the real-data suite (`GRB_TEST_EE=1`) instead.
