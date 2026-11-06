# Obtaining and extracting the original BG2 demo data

We develop against two datasets, neither of which is committed to git:

| Path (local only) | What it is |
| --- | --- |
| `_blobs_/gemrb-master/demo` | GemRB's redistributable demo game (GPL). Safe fixtures get copied into `packages/core/test/fixtures/gemrb-demo/`. |
| `_blobs_/bg2-demo` | Extracted contents of the original BG2 demo CD — real Infinity Engine data (`Chitin.key`, `data/*.bif`, `override/`) for validating loaders against shipped formats. |

The CD image itself is the **Computer Gaming World cover CD: "Baldur's Gate II —
Shadows of Amn, Disc 1 (BG2 DEMO, November 2000)"**, kept locally as

```
_blobs_/Computer_Gaming_World_CD_Baldurs_Gate_II_Shadows_of_Amn_Disc_1_BG2_DEMO_November_2000.iso
```

It is freely available on archive.org. Do not commit it or its contents.

## Extract the ISO

```sh
brew install p7zip
mkdir -p _blobs_/bg2-demo
7zz x _blobs_/Computer_Gaming_World_CD_*.iso -o'_blobs_/bg2-demo'
```

## Extract the InstallShield cabinets

The Windows installer payload is `data1.hdr` + `data1.cab` + `data2.cab`
(InstallShield, not plain Microsoft CABs — use `unshield`, which follows the
volume set through the `.hdr`):

```sh
brew install unshield
cd _blobs_/bg2-demo
unshield l data1.cab              # list the file set
mkdir -p extracted
unshield -d extracted x data1.cab # writes the _Engine_*/hd0_* staging dirs
```

Already-present on this machine, this step yielded the game layout under
`extracted/`:

```
hd0_cab/Chitin.key   resource index (paths inside are relative to the root,
hd0_data/*.bif         e.g. "data/*.bif" — see the symlink view below)
hd0_override/          loose override resources
_Engine_* / _Support_* / hd0_cache, hd0_music, hd0_sounds, hd0_scripts, ...
```

The CD root also holds loose engine data that can be used directly:

```
CD2/data/*.bif         real ARE/area archives (AREA060A.bif, AREA070C.bif)
CD2/movies/Movies.bif
Extra/override/        individual override resources
```

## Verify the game data loads

```sh
xxd -l 16 _blobs_/bg2-demo/extracted/hd0_cab/Chitin.key   # "KEY V1  "
find _blobs_/bg2-demo/extracted -type f \
  | grep -Ei '\.(key|tlk|bif|are|wed|cre|itm|spl|2da|bcs)$'
```

To use the extracted tree with `apps/cli`, the KEY expects `data/*.bif`
relative to the game root, so expose it with the layout the KEY wants
(symlinks, never copies — keeps the tree single-sourced):

```sh
mkdir -p _blobs_/bg2-demo/game
ln -sf ../extracted/hd0_cab/Chitin.key _blobs_/bg2-demo/game/chitin.key
ln -sf ../extracted/hd0_data           _blobs_/bg2-demo/game/data
ln -sf ../extracted/hd0_override       _blobs_/bg2-demo/game/override

bun apps/cli/index.js inspect _blobs_/bg2-demo/game
```

## Caveat

This is the **demo disc**, not the retail BG2 release: the resource coverage
and installation layout differ from the full game. It is still the closest
dataset we have to production BG2 data for format validation.
