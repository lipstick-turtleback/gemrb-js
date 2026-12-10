# Spell deflection, reflection and Spell Trap review · 2026-12-10

| ID    | Port location                                           | Oracle                                                        | Finding                                                                                                                                                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DEF-1 | `core/EffectQueue.js` checkType, decreaseParam1OfEffect | `EffectQueue.cpp:833–875,916–920,1823–1848`, `Effect.h:91,93` | The port matched a defensive opcode in the target queue, then resolved it again in the incoming queue before spending charges. Those steps should use the queue that owns the defense. The charge-decrease helper also accepted a signed amount as-is, and Spell Trap's recorded absorbed level did not wrap at its unsigned field boundary. |
| DEF-2 | `core/Scriptable/Actor.js` restoreSpellLevel            | `Actor.cpp:9290–9312`, `Spellbook.cpp:815–837`                | The recharge loop repeatedly searches the same level. GemRB narrows the initial loop counter to signed int, while JS could search billions of times for a level it can never find. A single read-only lookup preserves which spell is recharged and the returned level.                                                                      |
| DEF-3 | `core/EffectQueue.js` checkImmunity, checkType          | `EffectQueue.cpp:801–808,2277–2303`, `ie_types.h:104`         | Reflection wrote a signed result into the unsigned overlay bitfield. The suppression of the secret-door detection trace also used case-sensitive JS comparison even though the source is a resref.                                                                                                                                           |

Verified clean: first-effect selection for whole-block immunity, the
order of source/projectile/school/secondary-type gates, and the original
rule that decrementing resource reflection matches the incoming Resource
field. Ordinary reflection redirects the projectile to its caster, and
the direct interface path rejects reflection to a non-actor caster
(`EffectQueue.cpp:774–949,2277–2303`, `Projectile.cpp:340–380`,
`Interface.cpp:3701–3719`).

## Combined data gate

CDG-5 reproduced in two consecutive combined runs at the same classic boot
phase. The process tree reached 4.00 and 4.04 GiB. Four workers were live in
each sample, with the largest at 1.23 and 1.24 GiB. The progress logs placed
the repeated `boot-items.test.js` boots around 0.9 GiB before its remaining
independent cases. The earlier successful full run peaked at 2.98 GiB, so
the failures depend on which heavy workers overlap. Group the classic item
cases by setup and let each test worker release its boot state on exit.
Keep the four-worker schedule and both memory ceilings.
