# Reference sources — the authorities we port against

GemRB.js follows [GemRB](https://gemrb.org) for runtime behavior. Near Infinity,
WeiDU and IESDP help establish file layouts and field meanings. Record disagreements
and the evidence behind the resolution in [the decision log](../../docs/engine/decisions.md).

The archive’s `NEWS` dates GemRB 0.9.6 to 2026-12-27. The next day’s master snapshot
reports `0.9.6-git` in `gemrb/core/InterfaceConfig.h`. Cite later upstream fixes by commit hash.
The [pre-release audit of 2026-12-25](../../docs/engine/archive/audits/audit-upstream-commits-2026-12-25.md) lists what was taken and what was not.

Keep extracted reference trees under `_refs_/`. Only the [pinned GemRB source
archive](../../_refs_/gemrb-master.zip) is tracked there. The other three references
are local extracts, so record the revision or relevant evidence when relying on them.
Keep installed games separately under `_blobs_/`. See [test data and verification](../../CONTRIBUTING.md#test-data-and-verification)
for setup and directory names.

## Resolution order

Trace the active GemRB behavior first. Cross-check IESDP, NearInfinity and WeiDU in that order.
Record agreement, silence and conflicts separately. Compare the effective game data and the port.
When the evidence leaves a gap, use the [proposal register](mechanics/proposals.md).
See the [contract template](specification-plan.md#required-shape-of-a-contract).

## The sources

| Source           | Location                    | Language / license       | Authority                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GemRB**        | `_refs_/gemrb-master`       | C++ / GPL-2.0            | Runtime **behavior**: combat, AI, scripting, movement, timing. Cite `core/…cpp:NNNN` relative to `gemrb/`. Pinned: `_refs_/gemrb-master.zip`, commit `874bf8de63c31a2ef9459548857f9b638f417774` (master, 2026-12-28, `0.9.6-git`) — [README, "Upstream GemRB"](../../README.md#upstream-gemrb--our-oracle-and-our-thanks).                                                                                                                                                                                                                                                                                                                                          |
| **NearInfinity** | `_refs_/NearInfinity-devel` | Java / LGPL-2.1          | **File formats / data layouts**: per-resource structs `src/org/infinity/resource/{are,cre,itm,spl,sto,wmp,pro,gam,sav,bcs,dlg,chu}/`, KEY/BIF `…/resource/key/{Keyfile,BIFFReader}.java`, BAM/MOS/PLT and palettes `…/resource/graphics/{BamResource,BamV2Decoder,MosResource,PltResource,Palette}.java` (there is no `resource/bam/`, `bif/`, `pal/` or `tlk/`), per-opcode classes `…/resource/effects/OpcodeNNN.java` (440; the directory holds 442 files, the other two being `BaseOpcode`/`DefaultOpcode`), correctness checkers `src/org/infinity/check/` (16 — the package sits beside `resource/`, not inside it). Cite `NearInfinity: src/org/infinity/…`. |
| **WeiDU**        | `_refs_/weidu-devel`        | OCaml / GPL-2.0          | **Formats + script grammars**: `src/cre.ml` (CRE), `src/dlg.ml` (DLG); the SPL/ITM _effect tail_ only in `src/load.ml:736` `eff_of_spl_itm` — effect-offset dword at `0x6a`, 48-byte V2 stride, opcode/target/arg1/arg2/resist_dispel, no header layout; BCS/BAF grammars `src/bcsparser.mly`, `src/bafparser.mly`. Cite `WeiDU: src/cre.ml`. The pinned checkout has no `src/itm.ml` and no `src/spl.ml`.                                                                                                                                                                                                                                                          |
| **IESDP**        | `_refs_/iesdp-master`       | HTML / no stated licence | **Field/opcode tables**: the community format encyclopedia, as the Jekyll source of the site — per-format pages `file_formats/ie_formats/` (66 files: 47 versioned `<format>_v<version>.htm` such as `cre_v2.2.htm`, 18 unversioned such as `2da.htm`, one `_`-prefixed Jekyll partial), per-opcode pages `_opcodes/opNNN[-<game>].html` (911, per-game variants included) and `scripting/` for triggers and actions. Good for offsets + opcode lists; verify signedness/quirks against GemRB.                                                                                                                                                                      |

> **The oracle's own tests are not our coverage.** GemRB's suite is opt-in
> (`USE_TESTS`, `OPTION(... OFF)` in the repository-root `CMakeLists.txt:64` — the one file
> cited from one level above `gemrb/`; the tests are added under `IF (USE_TESTS)` at `:122`)
> and narrow: 233 case declarations across 20
> files (measured on the pinned checkout: 164 `TEST`, 31 `TEST_F`, 38 `TEST_P`) covering
> pathfinding and the walk (`Test_PathFinder`, `Test_Movement`, `Test_Map`), strings, the VFS,
> five format parsers (2DA, BMP, IDS, INI, PVRZ), data streams, saves (`Test_SaveGame` loads a
> real save and re-saves it), palette, murmur hash, orientation, a bucket priority queue and an
> audio ring buffer. Nothing is dedicated to actor stats, combat, effects, scripting or the
> GUI: an actor appears only as a body that walks (`Test_Movement.cpp:71,134,467`) or as a
> record a save round-trips (`Test_SaveGame.cpp:82`). A green upstream test says nothing about
> the ported JavaScript; only a pin of our own does. Counts, coverage table and the
> maintenance model upstream used instead:
> [GemRB test-suite audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/gemrb-test-suite-audit.md).

## Which reference for which subsystem

Use the closest authority; cross-check structure against a second source when a
layout is ambiguous.

| Subsystem                       | Best reference                                                                                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| KEY/BIF resource management     | IESDP `key_v1.htm`, `bif_v1.htm` + NearInfinity `resource/key/{Keyfile,BIFFReader}.java`                                                                                                                                             |
| ARE/WED area geometry           | IESDP `are_v1.htm`/`are_v9.1.htm`, `wed_v1.3.htm` + NearInfinity `resource/{are,wed}`                                                                                                                                                |
| BAM animations and palettes     | NearInfinity `resource/graphics/{BamResource,BamV1Decoder,BamV2Decoder,PltResource,Palette}.java`                                                                                                                                    |
| BCS scripting interpreter       | IESDP `scripting/` + WeiDU `src/bcs.ml`, `src/bcsparser.mly`, `src/bafparser.mly`                                                                                                                                                    |
| DLG dialogue state machine      | IESDP `dlg_v1.htm` + WeiDU `src/dlg.ml`                                                                                                                                                                                              |
| ITM/SPL effects and opcodes     | IESDP `itm_v2.0.htm`/`spl_v2.htm` and `_opcodes/` (behavior: GemRB `FXOpcodes.cpp`)                                                                                                                                                  |
| CRE creature statistics         | IESDP `cre_v2.2.htm` + NearInfinity `resource/cre` + GemRB `CREImporter.cpp`                                                                                                                                                         |
| AI scheduling and action queues | GemRB + behavioral testing                                                                                                                                                                                                           |
| Combat rules and timing         | GemRB + original BG2 testing                                                                                                                                                                                                         |
| Pathfinding and movement        | GemRB `PathFinder.cpp` + original BG2 testing                                                                                                                                                                                        |
| Save/load and persistent state  | IESDP `gam_v2.2.htm`, `sav_v1.htm` + NearInfinity `resource/{gam,sav}` + GemRB `SaveGameMgr.h` (interface) and `plugins/GAMImporter/GAMImporter.cpp` (the `LoadGame`/`PutGame` implementation); save slots in `SaveGameIterator.cpp` |

## How to use them

- **Behavior questions** (what does a spell/attack/script do?): read GemRB first;
  the existing [`mechanics/`](mechanics/index.md) pages already trace most combat/script laws — cite the
  spec, not a fresh C++ dig (AGENTS.md rule 10).
- **Structure questions** (field offset, flag bit, record size): cross-check
  NearInfinity's struct class + WeiDU's parser + IESDP's table; pin the answer with
  a unit test in `packages/engine/test/` (synthetic bytes or the GPL demo).
- **Opcode semantics**: IESDP lists the opcode; GemRB `plugins/FXOpcodes/FXOpcodes.cpp`
  defines the behavior; NearInfinity `OpcodeNNN.java` documents the parameters.
- **Disagreements**: record the contest in `decisions.md`. Precedent: the CRE
  saves/resists/luck block is **signed** (GemRB `ieByteSigned`, `CREImporter.cpp:1310`)
  — IESDP's unsigned `0–100` labels lost. The block runs `:1306–1331` (saves, then resists, then luck).

## The oracle is a depleting asset

The references above have very different lifetimes, and knowing which one an answer came from
matters as much as the answer. The full table and reasoning: [GemRB test-suite audit
§6](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/gemrb-test-suite-audit.md).

1. **The original binaries on period hardware/OS, in front of a player who remembers the feel** —
   the ground truth, and it is expiring: 32-bit support, period GPUs and software renderers, and
   the people who can tell "that feels wrong" from "that is a bug" are all going away. A modern
   re-release is not a substitute — BG2:EE changed behaviour on purpose, so where classic and EE
   disagree, EE cannot settle what the original did.
2. **GemRB's C++** (`_refs_/gemrb-master`, pinned) — durable and greppable, but a _derived_
   reading: right where it agrees with tier 1, wrong where it does not, and it cannot say which.
3. **Our specs + headless pins** — durable and machine-checked, and only as good as what was
   captured from the first two.

So **when the original settles a question, record it in the same session** (rule 10): the observed
value as a literal in a pin, the observation as a line in the spec, the bytes as a fixture where
they can be had — and say which tier the answer came from, so the next reader knows what it is
worth. A formula can be re-read from tier 2 forever; "_the original dealt 14 at THAC0 8, AC 2_"
can only be captured while the box still runs.

## License hygiene

NearInfinity (LGPL-2.1, `LICENSE.txt`) and WeiDU (GPL-2.0, `COPYING`) are **reference
only** — we read their structure definitions and re-express the layouts in original JS;
no code is copied. They stay under `_refs_/` (local only), like the GemRB oracle.

IESDP is stricter: the checkout carries **no licence grant** — `site_info/legal.htm` is a
trademark notice and the FAQ only says material will be removed on request
(`site_info/iesdpfaq.htm:63`) — so we use it for field names, offsets and opcode lists and
never copy text or tables into the repo. The spec restates the fact in our own words with a
cite; that is also why an IESDP cite names the page and line rather than quoting it.

Of the oracle, only the committed `_refs_/gemrb-master.zip` and GemRB's own
`unhardcoded/` tables (12 files under `packages/engine/src/data/unhardcoded/`) are in
git; GemRB's redistributable GPL demo is the only game data a fixture may use
(AGENTS.md rule 2).
