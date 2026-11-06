# Original BG2 demo data — obtaining, extracting, and layout

We develop against two datasets, **neither ever committed to git**:

| Path (local only)           | What it is                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `_blobs_/gemrb-master/demo` | GemRB's redistributable demo game (GPL). Safe fixtures are copied into `packages/core/test/fixtures/gemrb-demo/` and committed.         |
| `_blobs_/bg2-demo/game`     | Canonical data root extracted from the original BG2 demo CD — real Infinity Engine data for validating loaders against shipped formats. |

## Where data should live

The `chitin.key` resource index addresses archives as `data/foo.bif` relative
to a **game root**, with `override/` and `dialog.tlk` beside it — the same
layout GemRB calls `GamePath`. So the extraction produces exactly one thing
loaders need to know about:

```
_blobs_/bg2-demo/game/          ← pass this path to apps/cli & hosts
  chitin.key                    ← resource index
  dialog.tlk                    ← strings
  data/*.bif                    ← BIFF archives
  override/                     ← loose unpacked resources (highest priority)
  movies/ scripts/ sounds/ music/ characters/ save/ portal/
```

Everything above `game/` (ISO, installer staging) is build input, not game
data — never point loaders at staging dirs or wire up symlink farms; the
extractor flattens staging (`hd0_*`, `_Engine_*`, …) into the canonical root
instead.

## Obtaining the ISO

The CD image is the **Computer Gaming World cover disc: "Baldur's Gate II —
Shadows of Amn, Disc 1 (BG2 DEMO, November 2000)"**, freely available on
archive.org. We keep it locally as:

```
_blobs_/Computer_Gaming_World_CD_Baldurs_Gate_II_Shadows_of_Amn_Disc_1_BG2_DEMO_November_2000.iso
```

## Extracting

```sh
brew install sevenzip unshield
scripts/extract-bg2-demo.sh \
  _blobs_/Computer_Gaming_World_CD_Baldurs_Gate_II_Shadows_of_Amn_Disc_1_BG2_DEMO_November_2000.iso
# → _blobs_/bg2-demo/game   (validated: KEY/TLK/BIFF signatures, KEY stats)
```

The script builds in a temp dir, replaces `game/` atomically, and prints a
warning that the KEY indexes more BIFs than the demo ships (expected — the
demo disc carries ~35 of the 111 retail archives).

## Verifying against the loaders

```sh
bun apps/cli/index.js inspect _blobs_/bg2-demo/game
```

Expected: `chitin.key: 111 BIF(s), 31024 resources`, `Archives found: 35/111`.

## Caveats

- **Demo ≠ retail.** The demo KEY omits whole resource classes — notably
  every area tileset (`.tis`): the ARE/WED geometry of areas like `AR0601`
  parses fine, but no floor tiles exist on the disc, so area _rendering_
  stays covered by the GemRB demo fixture, while KEY/BIF/ARE/WED/TLK/2DA
  parsing is validated on real BG2 data.
- The ISO itself is not redistributable via the repo either; keep it under
  `_blobs_/` (gitignored along with everything extracted).
