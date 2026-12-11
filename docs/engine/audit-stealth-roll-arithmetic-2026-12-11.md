# Stealth roll arithmetic review · 2026-12-11

| ID    | Port location                            | Oracle                                                 | Finding                                                                                                                                                                                                                                      |
| ----- | ---------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| STH-1 | `core/Scriptable/Actor.js` TryToHide     | `Actor.cpp:11112–11133,11143–11147`, `Actor.h:448–449` | The initial stealth check stores the roll as an unsigned value, and the two skill stats add as unsigned before division by two. The port skips that wrap before averaging, which can inflate the chance under some light levels.             |
| STH-2 | `core/Scriptable/Actor.js` TryToHide     | `Actor.cpp:11143–11166`, `Actor.h:448–449`             | IWD2's light penalty multiplies into an unsigned value before dividing, since lightness and skill are unsigned. The result and the adjusted d20 are also unsigned. The port does unbounded signed arithmetic in this branch.                 |
| STH-3 | `core/Scriptable/Actor.js` TryToHideIWD2 | `Actor.cpp:11181–11231`                                | The observer DC is a signed int, but the roll, skill and resulting opposing total are unsigned. The port can treat a wrapped opposing total as negative or a wrapped skill as a negative skill, changing whether the actor is seen or heard. |

Verified clean: a classic roll of one fails immediately, the
Shadowdancer kit bypasses the observed-hide penalty, and the IWD2
hearing pass runs only for a moving actor. A non-Shadowdancer seen on
the initial attempt still receives the cooldown before the chance roll
is evaluated (`Actor.cpp:11112–11121,11126–11139,11208–11231`).

The old r1369 pin expected a negative light product to reach the
division as signed. Its replacement checks truncation with a valid d20
roll. The negative-modifier regression checks the unsigned wrap separately.
