# Derived stats after advancement · 2026-12-12

- AU-2318 (P1). LevelUp.py:471–483 and DualClass.py:195–222 use
  SetPlayerStat, which calls SetCreatureStat and CreateDerivedStats
  (GUIScript.cpp:6171–6184,250–256). The JS level and class commits
  write base levels without rebuilding the Actor.cpp:10468–10532 stats.
  Level 1 to 5 on BG2 demo, BG2:EE, BG:EE and IWD:EE kept backstab at
  2, Lay on Hands at 2 and turn undead at 1. Calling createDerivedStats
  gave base values 3, 10 and 5, while the modified values were stale.
- AU-2318b (P1). The engine and Level Up window use the inner effects
  pass without ResetStats. Actor.cpp:2669–2701,2890–2894 resets before
  applying bonuses. On the demo and BG2:EE the 15 point Pick Pockets
  bonus grew to 30. refreshEffectsNow restored 15 and exposed the new
  class stats. Check direct and window commits, refusal, repeat levels,
  and dual-class loss and recovery of the original class.
- AU-2318b also affects every no-argument refresh caller, including
  GUIScript.cpp:9393,9599, Game.cpp:320, Map.cpp:2854 and
  AREImporter.cpp:1180. Dispatch the overload in Actor itself, keeping
  the two-argument pass for previously reset stats and AddEffects.
  Pin a queued +4 strength effect across consecutive no-argument calls.
- The full run exposed a save test that counted only party gold after
  entry. The fixture saved 4242 party gold plus the hero's rolled starting
  gold (150 in the traced run). Game.cpp:304–320 consolidates the loaded
  party and Actor.cpp:1277–1287 donates base gold on first refresh.
  The observed pool was 4392 and personal base gold was zero. Pin the
  sum and the one-time transfer, consistent with the r2209 save matrix.
