# Spell and protection handler contracts

[Rules review](../README.md)

**Review.** Compare the Power of each effect with the delivery-level checks. A successful rejection alone cannot distinguish immunity from charge consumption. See [spell defenses](../magic.md#19-spell-protection-resolution).

## Source draft

[Primary reference: IESDP EE opcode catalog](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm). The entries identify implementation responsibilities and known field meanings, not a complete dispatch ordering.

|       Opcode | Handler responsibility and acceptance probe                                                                     |
| -----------: | --------------------------------------------------------------------------------------------------------------- |
|           58 | Dispel: distinguish removal eligibility and level-based checks; compare same-level and differing-level sources. |
|          101 | Opcode immunity; P2 identifies blocked opcode. Test two effects of one spell, only one matching.                |
|          102 | Power immunity; P1 is the exact blocked effect Power, not all powers below it. Test Power 2 and 3 with P1=2.    |
|          119 | Mirror Image: counter/decoy behavior; verify melee and AoE interaction, bypass flag and hit consumption.        |
|          120 | Weapon immunity: evaluate enchantment/type and attack context. Test ordinary and magical ammo.                  |
|          146 | Cast spell: resolve referenced SPL, target, caster and casting variant; distinguish triggered vs player cast.   |
|          147 | Learn spell: spellbook eligibility and acquisition behavior; test duplicate resource.                           |
|          148 | Cast spell at point: verify location and source attribution.                                                    |
|          177 | Use EFF: external effect targeting/timing overrides, inherited context and recursion.                           |
|          188 | Aura cleansing: allow eligible casts without waiting for normal aura; test expiry mid-round.                    |
|          189 | Casting time modification: add/set/cap modes; inspect exact P2 semantics.                                       |
|          190 | Weapon speed modification: separate timing from APR.                                                            |
| 199–201, 259 | Spell turning/deflection family; consult exact opcode and bypass bits.                                          |
|          206 | Resource immunity: resource match and blocked effect/delivery scope.                                            |
|          218 | Stoneskin: counter management and physical vs additional effect behavior.                                       |
|          232 | Conditional spell casting: condition, frequency, target, consumption.                                           |
|     318, 324 | EE conditional protection/immunity: use native SPLPROT predicates and exact feedback flags.                     |
|          326 | Apply effects from resource using EE target filter; evaluate SPLPROT.                                           |

### Protection state object [D]

```js
// One protection instance, not a generic boolean.
const protection = {
  effectId: "fx-1",
  opcode: 102,
  scope: "effect",
  criteria: { power: 3 },
  charges: null,
  expiresAt: null,
};
```

For charged protection, distinguish number of attacks, number of deliveries and power/level capacity. A single spell may have several effects but consume a single delivery charge; verify per opcode. A rejected packet may still produce feedback, trigger a counter-effect or consume protection. Do not assume rejection means no state change.

### Verification

Create one controlled spell with mixed Power and target modes. Compare defenses alone and in pairs. Record the full effect rejection trace, charges, resource and original caster. Test direct SPL cast, item ability and nested EFF. Verify reflection loops, AoE bypass behavior, dispel/removal and save/load. See chapters 13, 18, 19 and 20.
