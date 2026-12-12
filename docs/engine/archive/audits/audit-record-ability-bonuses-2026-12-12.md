# Record sheet ability bonuses · 2026-12-12

- REC-2310 (P2). GUIRECCommon.js:624–642 passes a table column as the score to
  Actor.getAbilityBonus (Actor.js:2812, Actor.cpp:10382). On a level 7 mage with
  STR 18/100 and INT 18, both classic BG2 demo and BG2:EE printed −4 for weight
  allowance and −5% for learning. The engine strength table returned 400.
  GUIRECCommon.py:507–565 calls GemRB.GetAbilityBonus with the score and column,
  including exceptional strength for all four STR rows.
- AB-2310 (P2). GUIScript.js:4358–4377 omits lore, wisdom and reputation.
  GUIScript.cpp:10373–10415 uses the selected actor for the reaction display
  (GSUtils.cpp:69–98), uses the respective tables for lore and wisdom and
  reports an error for an invalid stat.
- WAR-2310 (P3). GUICommon.js isWarrior applies the full warrior list in PST.
  GUICommon.py:644–648 tests only for FIGHTER before selecting the CON column.

Verify raw rows, localized output, PST row selection and the selected actor's
reaction. Keep the actor modifier used by 3E rules unchanged.
