# Defense and touch attack modifier review · 2026-12-11

| ID    | Port location                              | Oracle                                             | Finding                                                                                                                                                                                                |
| ----- | ------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DTM-1 | `core/Scriptable/Actor.js` GetDefense      | `Actor.cpp:7219–7242,7265–7280`, `Actor.h:448–449` | Native defense adds the damage-type modifier into a signed integer. A negative stored modifier can instead make the port's defense about four billion points larger.                                   |
| DTM-2 | `core/EffectQueue.js` BonusAgainstCreature | `EffectQueue.cpp:1890–1930`                        | Creature-targeted effect bonuses accumulate in an unsigned dword and return as signed int. The port skips the conversion and can apply a negative modifier to defense or saves as a huge positive one. |
| DTM-3 | `core/Scriptable/Actor.js` TouchAttack     | `Actor.cpp:11864–11874`                            | Touch attacks explicitly read the critical-hit modifier as signed. A negative stored modifier in the port can turn an ordinary or missed touch attack into an automatic hit.                           |

Verified clean: touch attacks retain the natural-one failure, critical
protection, armor bypass, and both THAC0 and BAB comparisons. The
creature-targeted accumulator keeps the fallback bonus of two for a zero
effect amount (`Actor.cpp:11864–11896`, `EffectQueue.cpp:1924–1928`).
