# Skill selection and record display · 2026-12-12

- SK-2314 (P1). LUSkillsSelection.js:363–439 mirrors a mismatch in
  LUSkillsSelection.py:167–196,321–347,360–412. Redraw filters by SkillsIndices
  but the range uses the unfiltered table and actions add the offset after
  lookup. On BG:EE, BG2:EE and IWD:EE the Shadowdancer kit permits six of
  seven skills. Scrolling to 3 exposes an empty fourth label. Clicking plus
  reduces 20 points to 19 while its value stays zero. Use the same filtered
  position for the range, redraw, help and both actions. This deliberately
  corrects the upstream indexing defect in the shared script.
- SK-2315 (P2). unhardcoded/bgee/skills.2da:7–10 uses BG2 strrefs. The
  installed BG:EE English TLK has captions 24183–24186 and descriptions
  24332,24334–24336. The BG2 34120–34124 entries do not exist. Keep the
  generated source intact and adapt only the low-priority BG:EE profile.
  GUIRECCommon.py:483–499 and GUIREC.py:475–494 also assume the unsplit
  STEALTH skill on BG:EE and IWD:EE. Use the installed profile's split
  skills and localized captions in the record view for those two games.
- SK-2316 (P3). LevelUp.js:283 omits the classic scroll=false argument
  (LevelUp.py:256–259), requesting control 109 where there is no scrollbar.
  GUIREC.js:663 reads the normal proficiency name in IWD instead of the
  capitalized label in column 3 (GUIREC.py:546–551).

Check actual scroll, labels, descriptions, point spend/refund and save with
the installed EE data. Exercise a non-contiguous skill list separately.
