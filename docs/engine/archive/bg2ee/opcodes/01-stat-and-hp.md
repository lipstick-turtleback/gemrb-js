# Stat and HP opcodes — implementation contracts

[Rules review](../README.md)

**Review.** Keep current HP, maximum HP and damage separate. Check whether a second refresh changes current HP before accepting a permanent or equipped modifier. The APR byte decoder alone cannot validate an opcode mode. See [damage and APR](../combat.md).

## Source draft

The IDs below are decimal. Source: [IESDP EE opcode catalog](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm). These are selected behavior summaries; follow the linked catalog for complete parameters and exceptions. No runtime tests on BG2:EE were performed.

### 0 — Armor class

Keep general AC and separate crushing/missile/piercing/slashing channels. P2 selects type (0 general, 1 crushing, 2 missile, 4 piercing, 8 slashing; 16 sets an improved base AC). P2=16 uses lower-is-better selection, not additive improvement. Permanent modes may affect native base fields. Test two armor-setting effects and a DEX bonus separately.

### 1 — APR

Decode magnitude with chapter 09; signed modifiers use the sign of the encoded amount. Modes 0/1/2 are cumulative/set/percentage, with opcode-specific native encoding. Type 3 sets final APR only in timing 2/5/8; first such effect wins, overrides proficiency/warrior bonuses, and haste/slow still act. For cumulative stacks add decoded rates, not encoded integers. Test +0.5 twice, negative −0.5 and final setter plus haste.

### 12 — Damage

P1 = amount, P2 packs damage type and mode. Mode 0 normal, 1 set HP value, 2 set HP percentage, 3 reduce HP by percentage. Special flags alter behavior. Dispatch through chapter 10; do not simply subtract P1 regardless of mode. Compare damage type resistance, save-for-half, difficulty, interruption and death.

### 16 — Haste

P2 0 normal, 1 improved, 2 weak. Rates and timer effects in chapter 09. Test interaction with Slow, permanent timing and periodic effects. No generic multiply-speed implementation can cover all modes.

### 17 — Current HP

P2 low word 0 adds, 1 sets, 2 scales current HP. Dice can contribute to the change. Upper-word flags can raise dead or clean up limited effects. Negative HP mutation through this opcode does not necessarily invoke the damage death path. Test zero HP then save/reload.

### 18 — Maximum HP

P2 0–2 add/set/scale max and current HP; 3–5 corresponding max-only modes; 6 noncumulative HP bonus (largest eligible bonus). Respect Special's already-updated-current flag: replaying a persistent effect must not heal every time. Test +5 max-only vs +5 both, two type-6 effects of +4/+7, expiry, current HP and level-dependent minimum max HP.

### Other important handler IDs

| IDs                   | Implementation family                                         |
| --------------------- | ------------------------------------------------------------- |
| 6, 10, 15, 19, 44, 49 | Ability score effects; consult each P2 mode and base mutation |
| 23                    | Morale                                                        |
| 25                    | Poison; periodic payload and cadence                          |
| 33–37                 | Category saving throw modifiers                               |
| 42, 62                | Wizard/priest spell slots; level mask and doubling modes      |
| 54                    | THAC0 modifier                                                |
| 73                    | Damage bonus modifier                                         |
| 98                    | Regeneration                                                  |
| 106                   | Morale break                                                  |
| 126                   | Movement rate                                                 |
| 127                   | Monster summoning                                             |

Do not infer parameter modes across neighboring IDs. Validate each against its reference before coding. Relevant chapters: 03, 04, 07, 09, 10, 12, 16, 20–23 and 29.
