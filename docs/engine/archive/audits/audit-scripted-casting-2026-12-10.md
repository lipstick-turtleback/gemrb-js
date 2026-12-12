# Scripted casting lifecycle review · 2026-12-10

| ID    | Port location                                                                                                    | Oracle                                                         | Finding                                                                                                                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CST-1 | `core/Scriptable/Scriptable.js` cast preparation, projectile construction, both finish paths and SpellcraftCheck | `Scriptable.cpp:797–878,941–948,1021–1028,1182–1214,1346–1413` | Each path borrowed a spell without returning the reference. Repeated casts could increase the cache count on both valid and early-return paths.                                                                           |
| CST-2 | `core/Scriptable/Scriptable.js` CanCast, DirectlyCastSpell, DirectlyCastSpellPoint, CastSpell and CheckWildSurge | `Scriptable.cpp:1099–1178,1219–1258,1301–1339,1442–1492`       | Direct shortcuts and surge substitution acquired spells to answer existence queries. Actor-target casting repeated the lookup before preparation. The initial surge and casting-sanity lookups also lacked release paths. |
| CST-3 | `core/Scriptable/Scriptable.js` CreateProjectile and `boot.js` map services                                      | `Scriptable.cpp:821–859`, `Spell.cpp:291–304`                  | Non-actor scriptables resolve the spell from GameData but had no route to the core projectile server at launch. A trap can finish cast preparation and silently lose its projectile.                                      |

Verified clean: the non-actor selects header zero at cast start. A
trigger, proximity point or door that reaches projectile launch uses
TrapLaunch. Actor-target finishes preserve the unlimited casting
distance test for a fixed projectile target
(`Scriptable.cpp:837–859,1068–1069,1346–1357`).

A casting-time follow-up remains open. Modified stats are stored as
unsigned 32-bit values. The cast-time calculation currently subtracts
mental speed without reading it as signed, so a Slow penalty can shorten
a cast to zero. The same code compares a cap stored in an effect's
unsigned Parameter1 before narrowing it to the native signed cap.
GemRB narrows both operands and computes tick duration with an unsigned
32-bit product before division (`Actor.cpp:2505–2543`,
`Scriptable.cpp:1360–1381`, `Interface.h:105`).
