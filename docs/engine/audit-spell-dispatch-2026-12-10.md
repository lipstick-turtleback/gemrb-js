# Spell dispatch review · 2026-12-10

| ID    | Port location                                                   | Oracle                                                                    | Finding                                                                                                                                                                                                                                                         |
| ----- | --------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DSP-1 | `boot.js` direct and point spell callbacks, `core/Interface.js` | `Interface.cpp:3648–3674`, `GameData.cpp:179–209`                         | Both callbacks retained each spell-cache reference after cloning. A miss could also repeat the resource lookup. The interface should own both casts and release each lookup after copying, a port addition to keep repeated casts from accumulating references. |
| DSP-2 | `boot.js` ApplySpellPoint callback                              | `Interface.cpp:3662–3674`, `Spell.cpp:291–304`                            | A point cast took its projectile services from the caster. A non-actor scriptable can lack those services, so the spell never launched even when its resource and destination were valid.                                                                       |
| DSP-3 | `core/Spell.js` GetEffectBlock, `boot.js` spell services        | `Interface.cpp:896–906`, `Spell.cpp:220–258`, `EffectQueue.cpp:1784–1791` | Simplified duration read a fixed six seconds in live paths instead of the game clock table. The legacy spell-type-3 duration branch only worked when a caller supplied a test lookup, leaving the actor's live SpellDurationModifier effects unread.            |

Verified clean: direct application selects the level header and uses
the target's coordinates for the whole-block defense and application.
Point application sends the projectile from the caster's coordinates
to the requested point and stamps the caster ID and level
(`Interface.cpp:3648–3674`).
