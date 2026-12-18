# CHU action replay, 2026-12-18

## Initial findings

- CH62-1. GUIREC 23 opens but drawing the editable biography raises a null color exception in SDL20Video.js at line 622. The earlier HUD test opens the editor and types without drawing this frame. Reproduce in a fresh session and compare the text and caret drawing paths with GemRB.
- CH62-2. GUIMG 7 control 44 is the second row in the combined contingency and sequencer scenario. GUIMG.py lines 818–824 dispatch CastSpellOnCondition even for a Sequencer:Store row. The same code in the port leaves the selected sequence armed and can dispel unrelated contingencies. Test both rows, the stored ability and equal parameters before changing behavior. This is inherited from the oracle.
- The previous audit counted bound keys. A key may correspond to a disabled slot, may have been replaced, or may exist only in a particular actor or item state. Replaying a captured closure after a window has been destroyed raises teardown errors. Recheck those paths while attached. Do not equate calling a closure with a player reaching the control.

## Results on BG2:EE

The script service opened 475 distinct pack and window ID pairs, including the 267 former probe-only layouts. The second SPECIAL record repeats ID 0 and contains no controls. Run `npm run chu:live -- --layouts` to repeat the modal, input, draw and reopen checks. The 267 records contain 1,882 authored controls and 1,752 positive-area targets. A walk of the runtime control sets also encountered four additional positive-area controls. Use the authored list for the coverage count. The two draws yielded 312 nonempty text reads. The only automatically bound action type observed in these 267 layouts was ValueChange. Loading them does not create missing gameplay scripts.

All 1,447 previously unobserved pack, window, control and action combinations reached normal dispatch. The count combines 45 observations in regression tests with 1,402 in disposable scenarios. Those scenarios varied the party, populated inventory and spell lists, changed scroll positions, selected rows, and checked control text for invalid values. Custom portrait names and save metadata were fixture values. No direct calls to disabled callbacks or detached-window replays count toward the result. A dispatch alone does not establish a correct gameplay result or a successful pointer hit.

The first full run failed the old casting-window expectation. It now asserts that both hands expire their own sequence and preserve a contingency sharing the same parameter. The HUD test draws GUIREC 23, cancels and reopens it. It also checks the stored ability, icon, button and other effect after disarming a sequence. Other regression checks cover spell pick budgets, ten casting indices, identification flags and totals, and scrolled temple prices and names. The clean rerun passed 11,192 tests with 256 skipped.
