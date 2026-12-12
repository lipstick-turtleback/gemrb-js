# Audit — `TileMap.cpp` and `Video.cpp` (plan §4 item 1.14)

Round r1784, 2026-12-06. Oracle: `_blobs_/gemrb-master/gemrb/core/TileMap.cpp` (363 LOC) and
`core/Video/Video.cpp` (347 LOC). Ports: `TileMap.js`, `Video/Video.js`.
Tool: `scripts/port-depth.mjs`.

## Verdict — the plan's prediction holds, both files are flipped

Plan §4 item 1.14 said: _"Census will probably report 'complete engine-side; remaining = host video
seam'. If so, flip the files to `ported` with a recorded reason."_ That is exactly what the numbers
show, so both are **`partial` → `ported`** with the reason in the ledger notes.

| file          | rows | ratio < 1 | flags before → after                     | depth  |
| ------------- | ---- | --------- | ---------------------------------------- | ------ |
| `TileMap.cpp` | 26   | none      | 11 → 4 (all merged-overload `OVERLOAD`s) | 53.7 % |
| `Video.cpp`   | 27   | none      | 3 → 2 (both recorded artifacts)          | 44.5 % |

The percentage is not completeness: `depthPercent` is Σ(min(1, JS branches ÷ upstream branches) ×
upstream LOC) ÷ file LOC, and **every row in both files scores its full credit**. What the ratio
cannot reach is the file's own comments, includes and declarations — `TileMap.cpp` spends them on
the door/container/infopoint doc blocks, `Video.cpp` on the platform interface prose and the
pure-virtual forwarding that the SDL drivers own. There is no law left in either file that is not
attributed to a JS body.

## §1 `TileMap.cpp` — the flags were overload spans

`GetDoor` (three overloads), `GetContainer` (three), `GetInfoPoint` (three) and
`GetDoorByPosition`/`GetContainerByPosition`/`GetMapSize` were either **cite-less** or cited as one
range (`TileMap.cpp:67–104`, `:154–197`, `:270–323`). The census reads a range's first number, so
only the first overload row found its cite. Every span is now spelled out with its file name; the
four remaining `OVERLOAD` rows are the merged-overload pairs, reported by design (one JS body
dispatches on the argument shape: index / name / point).

Checked against upstream while reading: `GetDoorByPosition` matches `toOpen[0]`/`toOpen[1]`
(`:83–94`) and is _not_ a `HitTest` — the port's two-point scan matches; `GetContainer`'s point form
takes the container type and skips empty ground piles (`:175–197`); `GetInfoPoint`'s position form
honours `skipSilent` (`:317–323`).

## §2 `Video.cpp` — two artifacts, both now stated at the body

- `BlitSprite` (`:178–202`) is line-for-line, but upstream carries
  `assert(src.w == fClip.w && src.h == fClip.h)` (`:195`). A release build compiles that out, so the
  port does not carry it; the `&&` is the census's one-branch difference. The doc now says so.
- `ApplyFlagsForColor` (`:270–296`) has GREY and SEPIA branches whose bodies are **empty** (the
  `RGBBlendingPipeline` lines are commented out upstream, `:284–287`). Omitting them is the faithful
  translation; that is the two-branch difference. The doc now says so.
- `SetEventMgr` cited `:165–170` for a body at `:166–170` (off-by-N) → corrected.

## §3 Ledger

- `core/TileMap.cpp`: `partial` → **`ported`**, note records "26/26 rows at full branch credit, the
  residual 53.7 % is comments/declarations, drawing leaves through the video-driver seam".
- `core/Video/Video.cpp`: `partial` → **`ported`**, note records "27/27 rows at full credit, the two
  flags are the release-only assert and the empty GREY/SEPIA stubs, the residual 44.5 % is comments
  plus the pure-virtual forwarding the drivers own".
- The active depth-census set drops from 28 partial `.cpp` files to **26**; the two records keep
  their measured `depthPercent` for reference.

Rows: [`found-issues.md`](../../found-issues.md) r1784.
