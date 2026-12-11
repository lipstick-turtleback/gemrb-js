# Physical damage reduction review · 2026-12-11

| ID    | Port location                                 | Oracle                                        | Finding                                                                                                                                                                                                                     |
| ----- | --------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDR-1 | `core/Scriptable/Actor.js` GetDamageReduction | `Actor.cpp:7694–7719`, `Actor.h:448–449`      | Native flat physical resistance is signed. The port reads the raw stat as unsigned when checking attacks from actors, so a vulnerability can become full immunity. The same getter supplies the IWD2 character record.      |
| PDR-2 | `core/EffectQueue.js` SumDamageReduction      | `EffectQueue.cpp:2043–2065`, `Effect.h:90–92` | The native remaining and total accumulators narrow to signed integers. The port can return a large unsigned value for a negative effect amount or a sum that wraps, changing damage and obscuring the native `-1` sentinel. |
| PDR-3 | `core/Scriptable/Actor.js` ModifyDamage       | `Actor.cpp:7753–7756,7790,7800–7802`          | The port uses the attacker's boolean hand directly as a JavaScript array key. Both hands fall back to enchantment zero during normal swings, so enchanted weapons fail to bypass reduction and Iron Skins.                  |

Verified clean: enchantment equal to the threshold bypasses a reduction
effect, a zero threshold applies at every enchantment, and the missile
stat selects the missile opcode (`EffectQueue.cpp:2050–2059`,
`Actor.cpp:7703–7707`).
