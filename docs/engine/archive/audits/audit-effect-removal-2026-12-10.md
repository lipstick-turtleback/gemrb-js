# Dispel and effect removal review · 2026-12-10

| ID    | Port location                                                                   | Oracle                                                         | Finding                                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REM-1 | `core/EffectQueue.js` rollDispelChance, removeLevelEffects                      | `EffectQueue.cpp:1655–1695,1713–1729`                          | The port used JS signed comparisons for the unsigned level and match arguments, and applied the dispel modifier to the wide JS difference instead of the native signed 32-bit difference. A signed unlimited level could remove nothing.                                          |
| REM-2 | `core/EffectQueue.js` removeExpiredEffects                                      | `EffectQueue.cpp:1623–1642`, `Actions.cpp:5574–5594,6766–6775` | The expiry overflow check compared a JS sum that never wraps. Oversized or negative script durations could evaluate to a different deadline. Convert the inputs to unsigned ticks and saturate the sum at the maximum game clock.                                                 |
| REM-3 | `boot.js` effect queue services, `core/EffectQueue.js` removeAllEffectsBySource | `EffectQueue.cpp:1432–1470`, `GameData.cpp:179–209`            | The booted effect queue had a spell acquisition service and a no-op release. Removing a spell's permanent effects retained a cache reference each time. The queue also returned without releasing the spell when it had no headers, an upstream ownership gap the JS port closes. |

Verified clean: opcode 58 handles the temporary magic weapon before the
normal dispel. Chance-based dispel skips the dispeller's own record and
checks the dispellable bit. The roll of 1 always fails and a roll of 100
always succeeds. School and secondary-type removal can stop at one source
spell while still applying all level, type, and dispellability filters
(`FXOpcodes.cpp:2645–2681,6306–6316,6424–6436`,
`EffectQueue.cpp:1655–1729`).
