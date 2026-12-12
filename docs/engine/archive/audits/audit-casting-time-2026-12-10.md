# Casting-time arithmetic review · 2026-12-10

CSM-1 covers the three boundaries in `Scriptable::SpellCast`.
The cast time comes from an unsigned dword in the SPL header and
GemRB converts it to a signed int before any comparison. The cap's
Parameter1 and the actor's unsigned mental-speed stat also become
signed ints. Slow subtracts two from mental speed, so an unmodified
actor stores the penalty as 0xfffffffe. Cast time five then becomes
seven, giving 63 ticks on a 90-tick round. The existing JS calculation
treated that penalty as a large positive value and clamped the cast
to zero (`Spell.h:69`, `Actor.h:448–449`, `Actor.cpp:2505–2543`,
`FXOpcodes.cpp:2247–2271`, `Scriptable.cpp:1359–1375`).

The final multiplication uses the unsigned round size and narrows
before dividing by ten. Actors clamp to 0–10 before this calculation.
Non-actors use the header's cast time directly. Instant casts still
return zero after preparation (`Interface.h:105`,
`Scriptable.cpp:1375–1382`).
