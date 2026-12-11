# Casting concentration and spell learning review · 2026-12-11

| ID    | Port location                                 | Oracle                                                      | Finding                                                                                                                                                                                                                          |
| ----- | --------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSC-1 | `core/Scriptable/Actor.js` ConcentrationCheck | `Actor.cpp:11588–11605`                                     | Every cast near an enemy borrows a spell to read its level. The port skips the release before deciding whether the cast succeeds, retaining the cache reference on both outcomes.                                                |
| CSC-2 | `core/Scriptable/Actor.js` ConcentrationCheck | `Actor.cpp:11600–11608`, `Spell.h:110`                      | The native check narrows the stored spell level to signed int before computing the DC. The port uses the unsigned value directly.                                                                                                |
| CSC-3 | `core/Scriptable/Actor.js` LearnSpell         | `Actor.cpp:103,1595–1607,1623,6425–6440`, `Actor.h:101–109` | Learning reads the actor's cached game difficulty and rolls only above Normal. The port reads the game object's raw slider value and compares it with a hardcoded threshold, so the two can disagree, including on initial boot. |

Verified clean: Driven casters and casters without nearby enemies pass
without rolling, Combat Casting adds four to the check, and a tie
passes (`Actor.cpp:11584–11618`). The oracle's failed learning roll
returns before releasing the borrowed spell. The port should return its
cache reference on that path as well, preserving the roll and result
(`Actor.cpp:6413–6416,6438–6440,6463–6465`).
