# Attack round review · 2026-12-10

| ID    | Port location                                 | Oracle                                       | Finding                                                                                                                                                                                                                                                                                                             |
| ----- | --------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APR-1 | `core/Scriptable/Actor.js` GetNumberOfAttacks | `Actor.cpp:6689–6714`                        | IWD2's extra attack checked the raw actor service bag. Live actors already resolve dual wielding, but the default is on the expanded service bag, so the off-hand bonus can be skipped. The modified doubled APR is a signed int in the native max comparison, and the number returned by the function is unsigned. |
| APR-2 | `core/Scriptable/Actor.js` PerformAttack      | `Actor.cpp:7455–7486`, `Interface.h:105–107` | Initiative keeps a JS floating-point product until after division. The oracle wraps the multiplication by the unsigned attack-round size before dividing. Later swings use the ordinary round size and unsigned division.                                                                                           |

Verified clean: half attacks still alternate by incrementing the
doubled count before shifting. Attack rounds reset on a strict
elapsed-time comparison. The first initiative delay and the later
swing interval come from separate configured fields
(`Actor.cpp:6814–6849,7367–7392,7455–7486`).
