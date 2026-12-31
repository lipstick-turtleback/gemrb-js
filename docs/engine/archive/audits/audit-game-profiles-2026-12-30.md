# Separating BG data from the engine, 2026-12-30

Reviewed shared GUI edition checks against the game profiles and all 30
`hasBG2Pages` calls. Inspected window 0 in the installed GUIW packs of
BG:EE, BG2:EE, IWD:EE and IWD2 and compared the three Enhanced Edition English
string tables. The current IWD:EE alias makes every BG2:EE check succeed.
A matching window layout is insufficient evidence for content or art.

- IWD:EE GUIW10, GUIW12 and GUIW13 place control 9 at (0,691), size 74 × 74.
  CGEAR has 59 complete 74 × 74 frames. CDIAL has 24 rectangular 73 × 55
  frames. Inspecting their pixels separately shows the gold corners belong to
  the latter. Keep the sphere, tooltip and pause. IWD2 uses control 10 and a
  different 64 × 64 clock. It does not take this correction.
- Keep shared spell and ability control numbers, portrait geometry and font sizes
  where the files agree. Keep the BG2 campaign titles and action count font
  specific to BG2. The optional button in IWD:EE already has its own art.
- Separate a companion's parting dialogue from page layout. IWD:EE has the
  seven slots, but shares neither BG game's parting dialogue policy.
- Keep BG1's result labels, biography, resistance labels and day parts in its
  profile. IWD:EE has the day and night strings at 4388–4392 but needs 34688
  and 15581 for spell tiers and magic resistance. Its table lacks 61269 and 62146.
- Inspect the animation fallback independently of the scheduler. Missing tables
  should resolve through the mounted game's vendored set and shared resources.
  Keep upstream dispatch for classic games and the public resource registry.
- Preserve the two spellbook sort checks, which already exclude both IWD titles.
  Keep upstream game branches in the dedicated campaign scripts. Do not remove
  working shared CHU bindings merely because a window originated in BG2.
- IWD:EE's KEY contains WORLDM25.WMP, BALDUR25.BCS, ABSTART.2DA,
  STARTBP.2DA and TBPPARTY.2DA. The old start test supplied no expansion
  map, masking a false positive. Keep both ToB checks and the Black Pits
  probes off for the Icewind Dale family. Restrict Bhaal powers and
  opening cutscene hiding to the game whose intro uses them.
