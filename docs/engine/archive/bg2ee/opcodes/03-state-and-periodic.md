# State, periodic and nested effects

[Rules review](../README.md)

**Review.** Check poison and regeneration at the due tick and again at the same game time. Their cadence and duplicate handling differ. See [equipment effects](../../../mechanics/items/equipment-effects.md).

## Source draft

[Opcode catalog](https://gibberlings3.github.io/iesdp/opcodes/bgee.htm); [EFF V2 layout](https://gibberlings3.github.io/iesdp/file_formats/ie_formats/eff_v2.htm).

| Opcode | Responsibility                                                              |
| -----: | --------------------------------------------------------------------------- |
|      2 | Cure sleep; remove correct source effects and state, not all incapacitation |
|      5 | Charm; target eligibility, allegiance and control lifecycle                 |
|     11 | Cure poison; removes poison sources and state                               |
|     13 | Death; subtype and special exclusions                                       |
|     20 | Invisibility; visibility/targeting and attack/cast break behavior           |
|     24 | Panic; control and AI consequences                                          |
|     25 | Poison; periodic damage, cadence, source tracking                           |
|     38 | Silence; casting gate                                                       |
|     39 | Sleep; unconscious state and wake rules                                     |
|     40 | Slow; attack/movement/round consequences and Haste cancellation             |
|     45 | Stun; action gating and expiry                                              |
|     69 | Nondetection; effect-specific detection behavior                            |
|     74 | Blindness; contextual combat and vision modifiers                           |
|     98 | Regeneration; periodic HP restoration                                       |
|    109 | Hold; movement/action restrictions                                          |
|    272 | Use EFF at frequency; scheduling and target inheritance                     |

### Design requirements

Keep state flags and the effects causing them separately; curing one source may leave another. A generic state bit is not sufficient to recover prior AI, allegiance or animation state. Source-specific cleanup, permanence, immunity and explicit remove effects govern state lifetime. When a state has multiple contributing sources, test the actual native cancellation rules before adopting reference counting.

Periodic handlers must track next due tick, last applied tick, amount/mode and parent source. Do not multiply a periodic amount by number of rendered frames. Haste modifies the frequency of several periodic effects; the documented minimum interval for those cases is one second. Nested EFF execution has exceptions to target, duration, probability and saving fields depending on caller. Preserve the parent context and enforce recursion diagnostics.

### Probes

Two overlapping poison sources then cure; sleep followed by damage; charm then caster death; invisibility plus hostile detection; stun and hold overlapping; Slow then Haste and reverse; periodic effect interrupted by save/load, rest, area unload and Time Stop. Compare state flags, periodic ticks, HP and messages separately.
