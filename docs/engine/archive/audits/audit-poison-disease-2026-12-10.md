# Poison and disease timing review · 2026-12-10

| ID    | Port location                                    | Oracle                                                           | Finding                                                                                                                                                                                                                                                                                                                    |
| ----- | ------------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DOT-1 | `plugins/FXOpcodes/handlers.js` fxSetPoisoned    | `FXOpcodes.cpp:1947–1963,1969–2023`                              | The frequency multiplier must narrow to `ieDword` before haste or slow. The final poison interval instead uses `tick_t` and can wrap at 64 bits. The percent pool lives in an unsigned field and must keep its on-disk representation after spending points.                                                               |
| DOT-2 | `plugins/FXOpcodes/handlers.js` fxSetDiseased    | `FXOpcodes.cpp:3164–3184`                                        | The base disease interval and the seconds-mode interval both use unsigned 32-bit products before haste or slow. The base multiplication did not narrow, and the seconds-mode multiplication could lose low bits before it narrowed.                                                                                        |
| DOT-3 | `mechanics/items/equipment-effects.md` opcode 25 | `FXOpcodes.cpp:1930–1939,1969–2013`, `EffectQueue.cpp:2211–2241` | The poison summary describes the EE round override as dead and says envenom removes itself. The current oracle uses Parameter3 when `HAS_EE_EFFECTS` is set and reapplies a temporary Constitution effect without removing the poison. The old deduplication section cites an archived test as coverage for the live port. |

Verified clean: the dead target veto, Eye of Venom removal, cure of the
base state and icon effects, and dispatch through `Actor::Damage` with
`DAMAGE_POISON`. Existing effect-order and parameter counts follow GemRB's
distinct filters, including tombstones only in `CountEffects`
(`FXOpcodes.cpp:1360–1368,1921–1946,2018–2024`,
`EffectQueue.cpp:2211–2241`).
