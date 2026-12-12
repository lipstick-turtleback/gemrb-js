# Opcode implementation guide

[Rules review](../README.md)

Use these lists as questions to check against [GemRB effects](../../../mechanics/magic/effects.md) and the [handler registry](../../../../../packages/engine/src/plugins/FXOpcodes/handlers.js). The original template describes an independent implementation. The review covers representative cases, without certifying each opcode or measuring installation coverage.

## Source draft

BG2:EE effects are executable instructions. The public [IESDP EE catalog](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm) is the primary external reference; it lists opcode IDs and parameter-specific behavior. This directory is an implementation-oriented subset and a coverage workflow, **not** a complete implementation of every opcode. For each opcode used by your installation, produce a dedicated handler specification using the template below. Inspect the resource bytes rather than relying on spell descriptions.

### Contents

- [01: Stat and HP handlers](01-stat-and-hp.md): detailed contracts for 0, 1, 12, 16, 17, 18 and other stat effects.
- [02: Protection and spell handlers](02-protection-and-spells.md): delivery and filtering.
- [03: State, periodic and nested handlers](03-state-and-periodic.md): lifecycle and runtime safety.
- [04: Coverage workflow](04-coverage-workflow.md): asset scanning and prioritized implementation.

### Handler template

```md
# Opcode N — normalized name

- Evidence and game version:
- Input fields: P1, P2, Power, Special, resource(s), dice, flags
- Signedness and valid modes:
- Target/eligibility exceptions:
- Timing/base-stat/derived-stat behavior:
- Admission and execution order:
- Exact arithmetic and rounding:
- Stacking and source identity:
- Removal, death, area change, reload:
- Feedback and events:
- Deterministic fixtures:
- Original-game probes and known differences:
```

A handler must explicitly describe unsupported modes. Preserve opaque fields; do not convert unknown opcodes into no-ops in strict mode. Source code from GemRB is GPL-licensed; review licensing if copying rather than independently implementing algorithms. See [GemRB source](https://github.com/gemrb/gemrb) and [EEex](https://github.com/Bubb13/EEex).
