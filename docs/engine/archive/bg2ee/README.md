# Archived BG2:EE rules review

Historical research. Use the [current specification](../../mechanics/index.md) for implementation.

[Gameplay mechanics](../../mechanics/index.md) · [GemRB references](../../reference-sources.md)

The supplied **BG2EE-rules-specification** v0.1.0 is a research draft for unmodded BG2:EE 2.6. Its 37 Markdown documents also appear in `BG2EE-rules-complete.md`. This edition groups the 30 chapters by subject and retains the folder’s examples, opcode notes and verification files.

**How to read this review (2026-12-12).** Each chapter opens with a GemRB.js assessment, followed by the supplied draft. Use the assessment when choosing expected results for this project. The review compares the central claims with our cited GemRB mechanics, implementation and tests. The exact retail build, external links, individual table cells and every opcode variant have not been independently verified. No retail executable was run.

- **Aligned** means the central example agrees under the stated conditions.
- **Partial** means the example needs additional conditions or the draft leaves an outcome open.
- **Conflict** means at least one claim or formula would produce a different result in GemRB.
- **Policy** identifies a proposed workflow or design choice.

Start with [attack ties](combat.md#07-thac0-and-armor-class), [resistance rounding](combat.md#10-damage-calculation) and [save masks](combat.md#12-saving-throws). These change outcomes even for simple inputs. The [verification notes](verification/README.md) explain why all 49 candidate examples can pass despite these differences.

## Chapter assessments

### Dice, time and character development

- [01. Dice and probability](foundations.md#01-dice-and-probability) — Partial
- [02. Game time and rounds](foundations.md#02-game-time-and-rounds) — Aligned
- [03. Ability scores](foundations.md#03-ability-scores) — Conflict
- [04. Derived character statistics](foundations.md#04-derived-character-statistics) — Aligned
- [05. Classes, races and kits](foundations.md#05-classes-races-and-kits) — Partial
- [06. Experience and leveling](foundations.md#06-experience-and-leveling) — Partial

### Attacks, damage and defenses

- [07. THAC0 and armor class](combat.md#07-thac0-and-armor-class) — Conflict
- [08. Attack resolution](combat.md#08-attack-resolution) — Partial
- [09. Attacks per round](combat.md#09-attacks-per-round) — Partial
- [10. Damage calculation](combat.md#10-damage-calculation) — Conflict
- [11. Critical hits and misses](combat.md#11-critical-hits-and-misses) — Partial
- [12. Saving throws](combat.md#12-saving-throws) — Conflict
- [13. Resistances and immunities](combat.md#13-resistances-and-immunities) — Aligned

### Proficiencies, fighting styles and thief skills

- [14. Weapon proficiencies](weapons.md#14-weapon-proficiencies) — Conflict
- [15. Dual wielding](weapons.md#15-dual-wielding) — Conflict
- [16. Luck mechanics](weapons.md#16-luck-mechanics) — Partial
- [17. Thief skills and backstab](weapons.md#17-thief-skills-and-backstab) — Partial

### Casting, protections and effects

- [18. Spellcasting](magic.md#18-spellcasting) — Aligned
- [19. Spell protection resolution](magic.md#19-spell-protection-resolution) — Partial
- [20. Effect processing](magic.md#20-effect-processing) — Partial
- [21. Effect stacking](magic.md#21-effect-stacking) — Partial
- [22. Effect timing](magic.md#22-effect-timing) — Partial

### Party, world and compatibility

- [23. Morale and fatigue](campaign.md#23-morale-and-fatigue) — Partial
- [24. Resting and recovery](campaign.md#24-resting-and-recovery) — Aligned
- [25. Reputation and reactions](campaign.md#25-reputation-and-reactions) — Conflict
- [26. Economy and trading](campaign.md#26-economy-and-trading) — Partial
- [27. Difficulty modifiers](campaign.md#27-difficulty-modifiers) — Conflict
- [28. Projectile mechanics](campaign.md#28-projectile-mechanics) — Partial
- [29. Death and resurrection](campaign.md#29-death-and-resurrection) — Partial
- [30. Engine quirks and compatibility policy](campaign.md#30-engine-quirks-and-compatibility-policy) — Policy

## Supplements

- [Opcode guide](opcodes/README.md)
- [Verification protocol](verification/README.md)
- [JSON test vectors](verification/vectors.json)
- [Node.js test runner](verification/check-vectors.mjs)

## Source draft and conventions

**Version:** 0.1.0, research-based implementation draft (2026-12-12). Target: unmodded BG2:EE 2.6-family; exact build not supplied. Intended for an independent JavaScript implementation shared by Node.js and browser engines, not a tabletop simulator.

## Evidence conventions

- **[D] Design:** proposed architecture or invariant for the new engine.
- **[P] Probe:** unresolved original-game behavior; do not assume the candidate algorithm is exact.
- **Documented:** explicit behavior or field semantics reported by linked technical references. This is not equivalent to a test on your game build.
- **Baseline / candidate:** standard gameplay mathematics or community-derived behavior, subject to resource and opcode exceptions.

This is a full 30-topic outline populated with implementation contracts, formulas, data inputs, pseudocode and fixtures. It is not a complete exact engine specification: the proprietary executable was not inspected or executed, original assets were not supplied, and the opcode guide covers selected families only. The Fandom pages were available through search excerpts but direct access was blocked; community formulas are not treated as independently confirmed. References are linked per chapter; some link destinations are inspection targets rather than individually opened pages. No copyrighted game assets, original source or extracted complete rules tables are included.

## Resource loader contract [D]

Resolve effective resources by type and case-insensitive RESREF using original KEY/BIF and override precedence. Record provenance. A 2DA reader should retain row and column names, parse its default cell value, distinguish missing row from missing cell, and apply per-table semantics. Use strict integer parsing (including signed and hex fields) when required, not indiscriminate `parseInt`. Do not replace missing data with invented defaults. For original CRE/ITM/SPL/EFF values preserve unsigned bitfields, signed bonuses and raw values. See [2DA layout](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/2da.htm), [BG(2)EE table index](https://gibberlings3.github.io/iesdp/files/2da/2da_bgee/index.htm), [file format index](https://gibberlings3.github.io/iesdp/file_formats/index.htm) and [EE opcodes](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm).

## Recommended module dependency order

1. Resource loader, data tables, RNG, clock, base/derived stats.
2. Character progression, weapon context, attack resolution, damage, death.
3. Effect instances, timing, handlers, spellbook, casting, projectile delivery and protection resolution.
4. Area interactions, thief skills, rest, reputation, trade and difficulty policy.
5. Regression fixtures and original-game comparison for every critical rule.

Treat rules as a pure-JS engine core, with renderers and UI consuming immutable snapshots/events. The Node runner uses no third-party packages. Pseudocode in chapters is illustrative, not a complete ready-to-run implementation. Do not assume compatibility of GemRB or legacy BG2 algorithms with EE without testing.
