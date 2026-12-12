# Spell check arithmetic review · 2026-12-11

| ID    | Port location                                   | Oracle                                                                       | Finding                                                                                                                                                                                                                       |
| ----- | ----------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SCA-1 | `core/Scriptable/Scriptable.js` SpellcraftCheck | `Scriptable.cpp:1188–1210`, `Spell.h:110`, `Actor.h:448–449`                 | Native code narrows the adjusted level and rolled skill to signed ints. The JS check can refuse recognition because a level reads as huge, or falsely recognize a spell because a skill penalty reads as huge.                |
| SCA-2 | `core/Scriptable/Actor.js` GetSpellFailure      | `Actor.cpp:2339–2361`, `FXOpcodes.cpp:2690–2722`, `Scriptable.cpp:1143–1165` | Native miscast sums use unsigned 32-bit arithmetic. A negative stored failure modifier combined with deafness or armor can cross zero, which the port can read as a chance above four billion.                                |
| SCA-3 | `core/Scriptable/Actor.js` GetSkill             | `Actor.cpp:72–73,2170–2188,10397–10419`, `Actor.h:448–449`                   | An unmapped stat uses skill index zero upstream. The port dereferences an undefined row. The native calculation also widens the unsigned stat before applying the trained-skill and ability rules, then returns a signed int. |

Verified clean: Spellcraft requires a controllable detective and a
strictly higher result than the DC. The first successful detective
announces the spell (`Scriptable.cpp:1191–1212`). Arcane failure adds
armor and shield penalties after accounting for the Armored Arcana feat
(`Actor.cpp:2351–2361,11452–11474`).
