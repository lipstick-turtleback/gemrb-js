# Critical rolls and concealment review · 2026-12-10

| ID    | Port location                                                           | Oracle                                           | Finding                                                                                                                                                                                                         |
| ----- | ----------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRI-1 | `core/Scriptable/Actor.js` PerformAttack critical roll and threat range | `Actor.cpp:7530–7542`, `FXOpcodes.cpp:7840–7846` | Both critical rules read the critical-hit bonus as signed. An authored negative bonus stored in the unsigned stat can currently make ordinary hits critical or lower IWD2's threat range instead of raising it. |
| CRI-2 | `core/Scriptable/Actor.js` PerformAttack critical-miss threshold        | `Actor.cpp:7604–7610`, `Effect.h:91`             | The threshold is a signed int. A negative modifier intended to prevent fumbles can become a large positive threshold and turn every attack into a critical miss.                                                |
| CRI-3 | `core/Scriptable/Actor.js` PerformAttack concealment                    | `Actor.cpp:7512–7522`, `Actor.h:448–449`         | The attacker's packed unsigned etherealness stat uses a logical right shift. The JS arithmetic shift turns a value with bit 31 set into a negative miss chance.                                                 |

The initial comparison agreed on the target's 0x64 concealment
mask, the Blind Fight reroll, the IWD2 critical immunity gate, and
the Eye of the Sword charge order
(`Actor.cpp:7512–7522,7530–7542,7577–7583`).
