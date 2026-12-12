# Direct dual-class spell grants · 2026-12-12

- AU-2325 (P1). The public engine dualClass entry called only the numeric
  class switch, omitting DualClass.py:511–534 and 178–182. New mages,
  clerics and druids had no level-one slots after a successful switch.
  No divine spells were learned.
- Compared level 3 human fighters with neutral alignment through the
  window's spell and Done handlers and the direct method. All four
  installations gave one base slot via the handlers and zero directly.
  The handlers granted 11 cleric and 7 druid spells on the BG2 demo,
  BG2:EE and BG:EE, and 13 and 12 on IWD:EE.
- Share the table lookup and divine grants. Preserve the interactive
  wizard picker and grant only capacity on a direct switch. Test refused
  changes, spell identities, slot counts and absence of higher tiers.
- AU-2325b (P1). The window learned divine spells after the class change
  and effect refresh. At Wisdom 18 this left one usable slot instead of
  three until another refresh. DualClass.py:178–185 grants before the
  class write, and Actor.cpp:2721–2738,2873 applies Wisdom to the book.
- AU-2325c (P2). DCMainDonePressIn saved both pending selections even
  when core validation rejected the switch. Move the writes inside the
  validated transition in DualClass.py:156–185 order, before removing
  old abilities for proficiencies and after divine grants for skills.
