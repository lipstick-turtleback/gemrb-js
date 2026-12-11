# Spell disruption and action lookup review · 2026-12-10

| ID    | Port location                                    | Oracle                                                  | Finding                                                                                                                                                                                                                                                                                                                                          |
| ----- | ------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DSR-1 | `core/Scriptable/Actor.js` CheckSpellDisruption  | `Actor.cpp:4144–4177`, `Actor.h:448–449`, `Spell.h:110` | Damage-time disruption keeps the spell-cache reference after reading its level. The native code releases it before rolling. The native level is signed, and EE concentration modes 2 and 4 also read Constitution as signed before truncating its half. The JS path only truncates, which fails for a negative stat stored as an unsigned dword. |
| DSR-2 | `core/Spell.js` ResolveSpellName action overload | `GSUtils.cpp:151–165,2236–2263`, `GameData.cpp:179–209` | Each pass of a scripted cast can acquire a reference just to confirm the spell exists. GemRB does a resource-source existence check. That check should leave loading and reference ownership to the caller that needs the record.                                                                                                                |

The interruption consumer agrees with GemRB on the early damage flag,
party and NPC messages, verbal response, corpse-target exceptions,
and reference release after inspecting header zero
(`GSUtils.cpp:2191–2233`).
