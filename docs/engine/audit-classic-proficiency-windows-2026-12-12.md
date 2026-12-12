# Classic proficiency windows · 2026-12-12

- PF-2313 (P1). LUProfsSelection.js:50–86,279–352 always uses BG2 controls.
  LUProfsSelection.py:96–161,284–312,315–373 sets BG1's eight rows and
  IWD's fifteen, including different column-two control ranges for level-up
  and dual-class, and no description buttons for IWD. Compare label, button
  and star control IDs on either side of the split.
- PT-2313 (P1). LUProfsSelection.js:100–123,327–335 reads clasweap's class
  ordinal as a weapprof column. LUProfsSelection.py:228–282,323–334,399–426
  uses the weapon name to find the clasweap column for availability and
  budget. The press uses profsmax FIRST_LEVEL or OTHER_LEVELS. Verify
  reordered columns, eligibility, caps, refunds and redraws.
- PS-2313 (P1). LUProfsSelection.js:107–113,377–394 uses BG1's relative
  stat IDs directly, risking unrelated stat writes on save.
  LUProfsSelection.py:249–258,429–449 adds IE_PROFICIENCYBASTARDSWORD
  to both read and write. bg1/GUICG9.py:25–33 passes row zero without
  scrolling while GUICG9.js:44–55 always skips the first eight rows.

No classic BG1 or IWD disc available. Exercise the upstream control maps with
synthetic 2DA tables and control callbacks, and rerun the BG2 data suite.
