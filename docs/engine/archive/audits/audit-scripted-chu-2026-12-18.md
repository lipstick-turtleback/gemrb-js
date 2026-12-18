# Scripted CHU follow-up, 2026-12-18

## Reproductions before changes

- CH61-1. The real GUIMG window 7 with unused rows throws at Label.drawSelf when it reads the length of null. GUIMG.py lines 815–830 clear these labels with SetText(None). GUIScript.cpp lines 1345–1348 pass an empty string. Button already handles this conversion, Label and TextEdit throw and TextArea writes the word null. Test the actual label draw and each control's next text read.
- CH61-2. The direct GUIPR window 5 remove callback forwards a Button to updatePriestWindow and throws on getControl. The old unit test fabricated a window-shaped button. GUIPR.py lines 310–320 share the bug on this unused path. Preserve the selected index and refresh the owning priest book as the adjacent unmemorize handler does. The normal priest info page has no erase action.
- CH61-3. A direct GUIMG window 6 probe without P0 passes a number to getClassRowName. FXOpcodes.cpp lines 6734–6742 and 7184–7190 supply a party slot. Repeat with a valid target and handle a target lost before dispatch without opening an editor for a different actor.
- The initial 32-panel pass also identified a harness limitation. The report discarded unchanged rows, did not count effects outside the window fingerprint and accepted partial sweeps. Record actual bindings and callbacks separately from clicks.

## Resource verification

All 272 gallery diagnostics were checked against raw BG2:EE files and the local GemRB sources. The 155 state warnings match out-of-cycle frame indices read independently from the CHU records and their BAM cycles. CHUImporter.cpp lines 84–112 and AnimationFactory.cpp lines 44–55 leave missing states empty. Of 55 failed button lookups, 30 name no resource and 25 name unavailable BAMs. The 55 missing MOS references are absent from the KEY and loose files too. The six TLK references 1212–1217 have zero flags and length. The remaining message is the initial manager opening before the scrollbar template is registered (ScrollView.cpp lines 114–118). Preserve all diagnostics.

## Dialog lifecycle

CH61-4. Closing GUIOPT 5 directly in the extended sweep leaves quitMsgWindow set and blocks subsequent quit requests. GUIOPT.py lines 483–484 guards a live scripting handle. Release the JS reference on Closed too, including the AskAndExit state.

## Repeatable checks

- Run `npm run chu:interact -- --scripted --size 2048x1537` on BG2:EE. The 476 records redraw and close once each. The 4,449 authored controls include 2,914 button probes, 1,181 text probes, 208 linked scrollbars, 120 standalone bars and 26 sliders. Of these controls, 4,237 have a positive area for pointer input. The probe installs disposable test handlers. The imported label comparison covers 725 references.
- Run `npm run chu:live -- --extended` for the 54 panel scenarios. Check the report for the expected window, complete click count and before/after text. The first combined run reached 1,082 positions. The hidden option for Strref On showed why the harness needs a fresh dictionary snapshot for each scenario. Save deletion uses one in-memory slot and destructive host effects are intercepted.
- In the separate callback trace, match pack, record index, window ID, dimensions and control IDs against the installed gallery. Intersect registrations with dispatches on the same instance. Combined with the game tests and nine forced HUD packs, 180 records dispatched at least one registered action. This includes the classic START 7 branch. The other 296 records received the generic probe only. No conclusion about gameplay follows from a generic button press.
- All 78 distinct matching constant pack/ID pairs in LoadWindow and CreateTopWinLoader calls in the common and bg2 Python scripts occurred in the trace. Dynamic choices include the HUD, stores, character colors and chapters. The trace measures handler entry. The spellbook, options and inventory tests check the resulting state.

## Font binding follow-up

CH61-5. The combined live sweep logs 176 failures resolving NUMBER on sequencer buttons. The full script facade has getFont, but the nested guiScript services passed to Control_SetFont lack it. The prior sequencer test supplies a fake resolver. Exercise GUIScript.cpp lines 2552–2572 with a real button and the nested service from a BG2:EE boot.

## Short line following a separate span

CH61-6. Four layout warnings occurred while the hidden settings page opened and reopened. A trace of its initial layout found the filename gem-baldur.ini against a 56-pixel remainder, with forceBreak false. TextContainer.cpp lines 165–181 take the noFit branch, filling the remainder and retrying on the next line. The port stops before this branch, losing the rest of the span. Retain the bound on consecutive empty lines and the guard for failures on a full line.
