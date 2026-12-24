# Sequencer and contingency windows, and GUI effect counts

[Specification](../index.md) · [Executable tests](../../../tests/magic/casting-window.test.js) · [GUI-side tests](../../../tests/magic/casting-window.guimg.test.js) · [Mage window](../../../tests/magic/casting-window.magewindow.test.js) · [Spellcasting](spellcasting.md) · [Casting time](casting-time.md)

The GUI side of stored spells: how the sequencer and contingency editors are
raised and filled, and how GUI scripts count an actor's effects. The cast
itself (countdown, depletion at cast start, disruption) is in
[spellcasting](spellcasting.md), [casting time](casting-time.md) and
[spell disruption](spell-disruption.md). This page's former round 260–261
design notes for the retired `@grb/sim` casting window are
[archived](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/casting-window-option-b.md).

## GUI effect counts

`GemRB.CountEffects` resolves a party id or global actor id, then counts the
actor's queued effects by effect name, parameters, resource and source
(`GUIScript.cpp:11857–11872`). The id resolution is the shared
`GET_ACTOR_GLOBAL` macro: **above 1000 is a global id**, anything else is a party
index (`GUIScript.cpp:123–132`). An empty name matches any opcode; `-1`
parameters and empty resrefs are wildcards, and the count includes the queue's
non-live effects — the loop filters only on expression conversion, `TimingMode`
is never tested (`EffectQueue.cpp:326–335,2211–2227`).

[`casting-window.test.js`](../../../tests/magic/casting-window.test.js) pins the
four wildcard arms (empty name, `-1` on either parameter, empty resource, empty
source), the non-live arm, and the 1000-id split through the engine's own
`countEffects` binding — with a party id and a global id resolving to the same
actor.

## Sequencer and contingency windows

The original spell raises the sequencer GUI event when its effect reaches the
caster (`FXOpcodes.cpp:6722,7176`, `Interface.cpp:762–765`, which runs
`GUIMG.OpenSequencerWindow` for `EF_SEQUENCER`). GUIMG window 6
loads the caster's memorized spells by level and book, filters the exclusions
table and subtracts picked copies from the available count
(`GUIMG.py:442–640`, `Spellbook.py:127–147`). The per-choice record is
`GemRB.GetSpell`'s dictionary, which carries `SpellResRef` = the spell's name
(`GUIScript.cpp:8365–8382`, the field itself on `:8380`) alongside the icon,
description and level the editor reads.

One case-sensitivity detail matters, and the port deviates from it: the exclusions
table is **lowercased** when it is loaded (`Exclusions[i].append(spell.lower())`,
`GUIMG.py:735–748`) while the record's `SpellResRef` keeps whatever case the
resource was opened with, and the filter is a plain Python `in` — a case-_sensitive_
comparison (`GUIMG.py:637`), so upstream's exclusion only fires when the record's
own case happens to be lowercase. The port's `getMemorizedSpells`
(`GUIScripts/Spellbook.js`) lowercases the resref it stores on the record, so its
filter matches for either case. That is a deliberate deviation, said so in the
code; it is recorded here so a later reader does not "restore" the case-sensitive
test. The port also has an explicit missing-resource branch that logs before
skipping (rule 12); upstream has none (`Spellbook.py:140–145` indexes the dict
directly).

Confirmation stores the selected spells and contingency condition in the
effect queue. Minor Sequencer grants a memorized release ability. Cancel
closes the editor and preserves the available spell copies. The wizard book
opens GUIMG window 7 to show the effects and their spell icons; the hand button
dispels an entry (`GUIMG.py:657–676,768–839` — note that the sequencer branch at
`:824` dispels through `CastSpellOnCondition` too, upstream's own copy of the
"can take out too many" warning). The pick/delete/OK flow, the window wiring and
window 7's list are pinned by `packages/engine/test/r1627-guimg-sequencer.test.js`
with synthetic `contcond`/`conttarg`/`contingx` tables.

[`casting-window.guimg.test.js`](../../../tests/magic/casting-window.guimg.test.js)
pins the parts of the Python above that are _laws_ rather than layout, through the
port's own GUIScript counterparts of `LoadExclusions` (`GUIMG.py:735–750`),
`BuildSpellList` (`:598–640`), the exclusion test (`:637`) and window 7's hand
buttons (`:823–824`): the `contingx` columns are spell levels indexed 0-based, `*`
ends a column so an entry listed after it never excludes anything, and the
sequencer hand button expires only the effect selected in that row. This corrects
the upstream behavior at line 824 and preserves contingencies with the same parameter. It also pins the picked-copy subtraction (`:610–630`) — a mage book
debits one copy per match, a sorcerer book debits _every_ entry by the number of
picks — and the case deviation described above.

`InitMageWindow`'s contingencies button (`GUIMG.py:61–78`) is control **55** on a
classic engine and **59** on the EEs, and the `CountEffects` sum decides its state:
zero _hides_ it on the EEs and _disables and blanks_ it on a classic engine
(`SetState(IE_GUI_BUTTON_DISABLED)`, `SetText(None)`), while a non-zero sum enables it
with string 34586 and shows it again. Note that the two ids are not interchangeable
across packs: on a classic window 59 is `56 + 3`, the level radio for spell level 3, so
a classic window that also carries a 59 is not a real BG2 window.
[`casting-window.magewindow.test.js`](../../../tests/magic/casting-window.magewindow.test.js)
drives that arm through the real `initMageWindow` on a real `Window` with real `Button`s
at 55 and 59 and a real `EffectQueue` supplying the count: the EE zero arm hides 59 and
leaves 55 alone, the EE non-zero arm shows 59 with 34586, and the classic arms disable
and blank 55 (`ButtonState.DISABLED` = 3) or enable it.

The Cancel arm — `GemRB.SetPlayerStat(pc, IE_IDENTIFYMODE, 0)` then `OtherWindow.Close()`
(`GUIMG.py:671–676`, `IE_IDENTIFYMODE` = 61) — is pinned in the same window-6 scene as
the pick tests: [the GUI-side tests](../../../tests/magic/casting-window.guimg.test.js)
open the editor, cancel, and check that the stat write lands on the window's own pc
(`findPC(P0)`), that the window closes, and that nothing is dispelled, stored or learned —
cancel preserves the available copies.

What no test pins is the **layout** of the book: the nine level radios at 56 (BG2) or
61 (EE), the twelve slot buttons 3–14 and the `27+` known-spell grid, the BG2:EE
re-layout (`:106–124`), and `updateMageWindow`'s caption and pages. The engine harness
`packages/engine/test/r1627-guimg-sequencer.test.js` stubs window 6 and 7 rather than
building them, so it checks window 6's spell-list buttons 11–21 and that the NUMBER font
resolves (`:220–223`), not where the book's slots sit. Making the layout checkable means feeding a
synthetic MG1/MG2 CHU through `createWindowFromChu`
(`packages/engine/src/plugins/CHUImporter/CHUImporter.js:540`) with a real font service —
the route `packages/engine/test/chu-createwindow.test.js` already takes for other
windows — and then asserting `control.frame` and `isVisible()` per authored id. The docs
pins above build the two buttons only and let the rest of the window be empty, which is
exactly why they can assert a button state but not a position.
