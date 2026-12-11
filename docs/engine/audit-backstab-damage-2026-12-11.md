# Backstab and sneak-attack damage review · 2026-12-11

| ID    | Port location                                   | Oracle                                      | Finding                                                                                                                                                                                                                                        |
| ----- | ----------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BSD-1 | `core/Scriptable/Actor.js` ModifyWeaponDamage   | `Actor.cpp:9617–9659`, `Actor.h:448–449`    | Native damage reads the backstab multiplier and XP level as signed ints. A stored negative multiplier can currently qualify for backstab or sneak damage. The prefer-sneak fallback also needs signed integer division for the narrowed level. |
| BSD-2 | `core/Scriptable/Actor.js` GetSneakAttackDamage | `Actor.cpp:9736–9765`, `ie_types.h:192–196` | A leading star skips the payload block. The port also skips an empty resref, so after a payload resets the field an otherwise eligible sneak attack can miss the feat's separate Crippling Strike spell.                                       |

Verified clean: weapon enchantment is adjusted before checking
immunity. Damage that bypasses the critical multiplier is added
after the helmet, protection, and critical-damage checks
(`Actor.cpp:9552–9623,9669–9703`).
