# Reference sources — the authorities we port against

grb-js ports **behavior and structure, not code lines**. Four read-only references
live under `_blobs_/` (never edited, never shipped; game bytes stay out of git —
AGENTS.md rule 2). Each is the authority for a different layer; when they disagree,
**GemRB wins for runtime behavior**, the structure references inform file layouts,
and the contest + winner is recorded in [`decisions.md`](./decisions.md).

## The sources

| Source           | Location                           | Language / license | Authority                                                                                                                                                                                                                                            |
| ---------------- | ---------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GemRB**        | `_blobs_/gemrb-master`             | C++ / GPL-2.0      | Runtime **behavior**: combat, AI, scripting, movement, timing. Cite `core/…cpp:NNNN` relative to `gemrb/`.                                                                                                                                           |
| **NearInfinity** | `_blobs_/NearInfinity-devel`       | Java / LGPL-2.1    | **File formats / data layouts**: per-resource structs `src/org/infinity/resource/{are,cre,itm,spl,sto,wmp,pro,…}`, per-opcode classes `…/resource/effects/OpcodeNNN.java`, correctness checkers `…/check/`. Cite `NearInfinity: src/org/infinity/…`. |
| **WeiDU**        | `_blobs_/weidu-devel`              | OCaml / GPL-2.0    | **Formats + script grammars**: parsers `src/cre.ml`, `src/itm.ml`, …; BCS/BAF grammars `src/bcsparser.mly`, `src/bafparser.mly`. Cite `WeiDU: src/cre.ml`.                                                                                           |
| **IESDP**        | [`docs/refs/iesdp`](../refs/iesdp) | docs mirror        | **Field/opcode tables**: the community format encyclopedia. Good for offsets + opcode lists; verify signedness/quirks against GemRB.                                                                                                                 |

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
  the existing [`specs/`](./specs/) already trace most combat/script laws — cite the
  spec, not a fresh C++ dig (AGENTS.md rule 10).
- **Structure questions** (field offset, flag bit, record size): cross-check
  NearInfinity's struct class + WeiDU's parser + IESDP's table; pin the answer with
  a unit test in `packages/core/test/` (synthetic bytes or the GPL demo).
- **Opcode semantics**: IESDP lists the opcode; GemRB `plugins/FXOpcodes/FXOpcodes.cpp`
  defines the behavior; NearInfinity `OpcodeNNN.java` documents the parameters.
- **Disagreements**: record the contest in `decisions.md`. Precedent: the CRE
  saves/resists/luck block is **signed** (GemRB `ieByteSigned`, `CREImporter.cpp:1306`)
  — IESDP's unsigned `0–100` labels lost.

## License hygiene

NearInfinity (LGPL-2.1) and WeiDU (GPL-2.0) are **reference only** — we read their
structure definitions and re-express the layouts in original JS; no code is copied.
They stay under `_blobs_/` (local only), like the GemRB oracle. Only GemRB's
redistributable GPL demo bytes and `unhardcoded/` tables are vendored (AGENTS.md
rule 2).
