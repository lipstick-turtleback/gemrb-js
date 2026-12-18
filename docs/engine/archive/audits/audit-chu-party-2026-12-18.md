# CHU interaction and party audit, 2026-12-18

## Findings before changes

- OPT53-5. The common option helpers in GUIOPTControls.js duplicate the buddy setup, invent row tooltips, and leave the existing optBuddyLabel implementation unused on sliders, checkboxes and radios. GUIOPTControls.py lines 31–99 and 143–164 bind hover on PST and IWD2 and use the OPTHELP alias. Test actual help changes, default restoration and absence of synthetic tooltips through page openers. GUIOPT.py lines 153–155 also give the depth buddy focused string 17205 and default 18038. The JS caller passes the default as focused help.
- PR57-3. Game.consolidateParty repeats the same gap forever after no larger slot remains on duplicate or zero orders. Game.cpp lines 304–333 has the same defect. Preserve gap order and the effect and song pass, bound work by roster size and diagnose malformed input. See the [original measurements](audit-round57-party-roster-2026-12-16.md).

## Scope

Run the BG2:EE authored gallery and input sweep at 2048 × 1537 and inspect scripted live panels independently. Imported actions alone cannot establish scripted behavior.

## Harness findings before changes

CH60-1. The gallery reads control.text from the raw CHU, but label records hold textStrRef (CHUImporter.js lines 218 and 607). Record the imported string. The interaction tool ignores --size and defaults to 1024 × 768. Its first run created 4,449 controls but only dispatched events on 4,237 with positive frames. Report this distinction, exercise the requested size and compare label text with resolved strings.

CH60-2. GUIOPTExtra.py lines 195–209 and 327–333 supply literal descriptions and titles. The JS caller passes prose to a numeric string lookup and Control.setValue, which clamps with Math.min and produces NaN. Hidden checkboxes also bind their label twice and lose right alignment. Preserve the literal strings and bind the label only once.

## Results

The BG2:EE installation contains 35 packs including empty GUIBLANK. All 476 records in 34 populated packs rendered through SDL. The two zero-size SPECIAL records used a 1 × 1 capture. All 4,449 controls were created. The corrected interaction sweep dispatched motion, down, up and wheel on 4,237 positive frames with no exceptions. Four zero-area buttons were excluded (GUICG 18/398, GUISTORE 6/112 and 8/143, SPECIAL 0/0).

All 208 imported actions were ValueChange handlers on hidden scrollbars. A separate guarded probe populated each owning text area with 150 lines, checked the scroll view link and positive width, set the value to 1 and then 0, and observed the content origin move to −1 and back to 0 in all 208 cases.

All 725 labels had fonts and matched their resolved strings. Of 294 empty labels, 280 used zero or the invalid reference. GUIBASE and GUIOPT window 14 both reference six empty entries (1212–1217). GUIREC window 19 references 102478 and 102479, bracketed translation notes in the English TLK. The 431 nonempty labels contained no unresolved uppercase angle tokens, JS object strings, undefined values, NaN, NUL or Unicode replacement characters. The corrected gallery was also rerun on all 16 GUIOPT records.

The gallery logged 272 diagnostics on 102 records, including 155 frame-range and 55 missing BAM warnings. Retain the resource diagnostics. A successful draw does not prove that every button state has artwork.

The scripted inventory, records, journal, mage, priest, map and options sweep clicked 255 controls, observed 45 changes, and verified a nine-arrow ground pickup and drop. A second pass retained unchanged rows and checked all 73 nonempty pre-click text values for the same malformed text patterns. Of the controls without a fingerprint change, 46 had actions and reported visible and enabled. A single centre click cannot verify every action. For example, Load Game hands control to another script and inventory slots support drag actions. This pass does not certify every possible script state or pixel-level readability.

The full guarded suite passed 11,187 tests with 256 skipped. The classic demo was absent. The repository checks and web build passed. The build still warns about ignored BIKPlayer, MVEPlayer and VLCPlayer imports.
