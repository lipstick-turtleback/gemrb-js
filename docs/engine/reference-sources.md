# Reference sources — the authorities we port against

grb-js ports **behavior and structure, not code lines**. Four read-only references
live under `_blobs_/` (never edited, never shipped; game bytes stay out of git —
AGENTS.md rule 2). Each is the authority for a different layer; when they disagree,
**GemRB wins for runtime behavior**, the structure references inform file layouts,
and the contest + winner is recorded in [`decisions.md`](decisions.md).

## Resolution order

Trace the active GemRB behavior first. Cross-check IESDP, NearInfinity and WeiDU in that order.
Record agreement, silence and conflicts separately. Compare the effective game data and the port.
When the evidence leaves a gap, use the [proposal register](mechanics/proposals.md).
See the [contract template](plans/specification-plan.md#required-shape-of-a-contract).

## The sources

| Source           | Location                     | Language / license | Authority                                                                                                                                                                                                                                            |
| ---------------- | ---------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GemRB**        | `_blobs_/gemrb-master`       | C++ / GPL-2.0      | Runtime **behavior**: combat, AI, scripting, movement, timing. Cite `core/…cpp:NNNN` relative to `gemrb/`.                                                                                                                                           |
| **NearInfinity** | `_blobs_/NearInfinity-devel` | Java / LGPL-2.1    | **File formats / data layouts**: per-resource structs `src/org/infinity/resource/{are,cre,itm,spl,sto,wmp,pro,…}`, per-opcode classes `…/resource/effects/OpcodeNNN.java`, correctness checkers `…/check/`. Cite `NearInfinity: src/org/infinity/…`. |
| **WeiDU**        | `_blobs_/weidu-devel`        | OCaml / GPL-2.0    | **Formats + script grammars**: `src/cre.ml` (CRE), `src/load.ml` (`eff_of_spl_itm`, `:736` — SPL/ITM effect records); BCS/BAF grammars `src/bcsparser.mly`, `src/bafparser.mly`. Cite `WeiDU: src/cre.ml`. The pinned checkout has no `src/itm.ml`.  |
| **IESDP**        | `_blobs_/iesdp-master`       | docs mirror        | **Field/opcode tables**: the community format encyclopedia. Good for offsets + opcode lists; verify signedness/quirks against GemRB.                                                                                                                 |

> **The oracle's own tests are not our coverage.** GemRB's suite is opt-in
> (`USE_TESTS`, default off) and narrow: 233 case declarations across 20 files — pathfinding,
> strings, the VFS, the format parsers and an audio ring buffer — with nothing for `Actor`,
> combat, effects, scripting or the GUI. A green upstream test says nothing about the ported
> JavaScript; only a pin of our own does. Counts, coverage table and the maintenance model
> upstream used instead: [GemRB test-suite audit](archive/audits/gemrb-test-suite-audit.md).

## Which reference for which subsystem

Use the closest authority; cross-check structure against a second source when a
layout is ambiguous.

| Subsystem                       | Best reference                          |
| ------------------------------- | --------------------------------------- |
| KEY/BIF resource management     | IESDP + NearInfinity                    |
| ARE/WED area geometry           | IESDP + NearInfinity                    |
| BAM animations and palettes     | NearInfinity                            |
| BCS scripting interpreter       | IESDP + WeiDU                           |
| DLG dialogue state machine      | IESDP + WeiDU                           |
| ITM/SPL effects and opcodes     | IESDP (behavior: GemRB `FXOpcodes.cpp`) |
| CRE creature statistics         | IESDP + NearInfinity                    |
| AI scheduling and action queues | GemRB + behavioral testing              |
| Combat rules and timing         | GemRB + original BG2 testing            |
| Pathfinding and movement        | GemRB + original BG2 testing            |
| Save/load and persistent state  | IESDP + NearInfinity                    |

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
  saves/resists/luck block is **signed** (GemRB `ieByteSigned`, `CREImporter.cpp:1306`)
  — IESDP's unsigned `0–100` labels lost.

## The oracle is a depleting asset

The references above have very different lifetimes, and knowing which one an answer came from
matters as much as the answer. The full table and reasoning: [GemRB test-suite audit
§6](archive/audits/gemrb-test-suite-audit.md).

1. **The original binaries on period hardware/OS, in front of a player who remembers the feel** —
   the ground truth, and it is expiring: 32-bit support, period GPUs and software renderers, and
   the people who can tell "that feels wrong" from "that is a bug" are all going away. A modern
   re-release is not a substitute — BG2:EE changed behaviour on purpose, so where classic and EE
   disagree, EE cannot settle what the original did.
2. **GemRB's C++** (`_blobs_/gemrb-master`, pinned) — durable and greppable, but a _derived_
   reading: right where it agrees with tier 1, wrong where it does not, and it cannot say which.
3. **Our specs + headless pins** — durable and machine-checked, and only as good as what was
   captured from the first two.

So **when the original settles a question, record it in the same session** (rule 10): the observed
value as a literal in a pin, the observation as a line in the spec, the bytes as a fixture where
they can be had — and say which tier the answer came from, so the next reader knows what it is
worth. A formula can be re-read from tier 2 forever; "_the original dealt 14 at THAC0 8, AC 2_"
can only be captured while the box still runs.

## License hygiene

NearInfinity (LGPL-2.1) and WeiDU (GPL-2.0) are **reference only** — we read their
structure definitions and re-express the layouts in original JS; no code is copied.
They stay under `_blobs_/` (local only), like the GemRB oracle. Only GemRB's
redistributable GPL demo bytes and `unhardcoded/` tables are vendored (AGENTS.md
rule 2).
