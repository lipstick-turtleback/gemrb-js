# CHU window census over the four EE installs, 2026-12-14

`tools/chu-gallery.mjs` rendered every authored CHU window of BG2:EE, BG:EE, IWD:EE and PST:EE
through the port's own draw path. `tools/chu-interact.mjs` then sent mouse and scroll events to every
control. No window or control threw, and every control was created:

| Game   | windows | controls | rendered | errored | exceptions |
| ------ | ------- | -------- | -------- | ------- | ---------- |
| BG2:EE | 476     | 4,449    | 476      | 0       | 0          |
| BG:EE  | 473     | 4,414    | 473      | 0       | 0          |
| IWD:EE | 476     | 4,566    | 476      | 0       | 0          |
| PST:EE | 112     | 1,563    | 112      | 0       | 0          |

The findings come from the engine's own log lines.

## 1. PST:EE had no default scrollbar — **port bug (EE-CHU-1)**

PST:EE logged "CreateScrollbarTemplate: no BAM scrlbar1 for pstee". GemRB picks the default
scrollbar's BAM from `DefaultScrollbars` by game type (`GUIScripts/GUIClasses.py:14–39`), and
`pstee` is the port's own game type, so it fell through to the demo's `scrlbar1`. PST:EE has no
such BAM, so `Main.py` built no `SBGLOB` (`:44–50`), and no ScrollView in PST:EE got scrollbars.
PST:EE ships pst's own `CGSCRL1`: a 6-frame V2 BAM, read in pst's default frame order. The fix
adds a `pstee: "CGSCRL1"` row, as `iwdee` got its own row (r2275).

## 2. A MOS V2 block outside its PVRZ page lost the whole image — **port bug (EE-CHU-2)**

IWD:EE's `GOPSNDSB.MOS` failed with "pvrz: out-of-bounds access". Four of its eight blocks read
from page `MOS0028` up to x = 995, but that page is 512×512. The KEY lists it once, from
`data/GUIMISC.bif`, and there is no override copy, so the defect is in the shipped data. Upstream's
`PVRZImporter::GetSprite2D` logs "Out-of-bounds access" and returns no sprite
(`PVRZImporter.cpp:107–110`). `MOSImporter::Blit` and BAM V2's blit then skip only that block
(`MOSImporter.cpp:57–60`, `BAMImporter.cpp:213–216`), so the image keeps its other blocks. The
port threw from the shared `PvrzBlockReader` and lost the whole MOS. The fix skips the block and
logs it.

## 3. Verified clean (do not re-audit)

- **"missing BAM … retaining button"** (BG2:EE 56, BG:EE 41, IWD:EE 119, PST:EE 319 lines). Every
  named BAM is absent from its install's KEY and `override/`: classic art that EE CHUs still name,
  such as PST:EE's GUIREC `GUIPFC`/`GUIOSW` and IWD:EE's `GUILSOP`. Upstream logs and keeps the
  image-less button (`CHUImporter.cpp:44`, `:88–93`), and so does the port.
- **"Couldn't find MOS …"** (`GUWBTPN`, `GUIDRMN`, PST:EE's `GUIRECBG`/`GUISTATS`, …) — absent
  from the installs.
- **"missing text strref N"** — every one is an empty TLK entry, length 0, in that game:
  BG2:EE's 1212–1217, and PST:EE's 11961–11972 and 17110–17127. The log is the port's own
  addition (rule 12).
- **PST:EE `CAROT`** (the TextEdit cursor BAM) is absent from the install.

## 4. Harness defects found on the way (`tools/`)

- `--no-sheets` (gallery) and `--no-clicks` (`chu-live`) never took effect. `parseArgs`
  camel-cases flag names, but the tools read `args["no-sheets"]` and `args["no-clicks"]`.
- The gallery built one `WindowManager` per window. Each manager's `gameWin` runs
  `SetVScroll(nullptr)` before any `SBGLOB` exists, and logs "missing default scrollbar template".
  Upstream does that once per boot, and its own FIXME calls it noise (`ScrollView.cpp:114–118`),
  but the gallery repeated it for all 476 windows. The harness now keeps one manager per engine
  and closes each window after use. A probe confirmed that discarded managers are collected, with
  the heap flat at 62 MB over 200 managers. The earlier 3 GB peak RSS came from the sheet tiles
  the broken flag kept, plus garbage not yet collected. It was not an engine leak.
