# Sequencer and contingency windows, and GUI effect counts

The GUI side of stored spells: how the sequencer and contingency editors are
raised and filled, and how GUI scripts count an actor's effects. The cast
itself (countdown, depletion at cast start, disruption) is in
[spellcasting](spellcasting.md), [casting time](casting-time.md) and
[spell disruption](spell-disruption.md). This page's former round 260–261
design notes for the retired `@grb/sim` casting window are
[archived](../../archive/casting-window-option-b.md).

## GUI effect counts

`GemRB.CountEffects` resolves a party id or global actor id, then counts the
actor's queued effects by effect name, parameters, resource and source
(`GUIScript.cpp:11857–11871`). An empty name matches any opcode; `-1`
parameters and empty resrefs are wildcards. The count includes the queue's
non-live effects (`EffectQueue.cpp:326–335,2211–2228`).

## Sequencer and contingency windows

The original spell raises the sequencer GUI event when its effect reaches the
caster (`FXOpcodes.cpp:6722,7176`, `Interface.cpp:763–767`). GUIMG window 6
loads the caster's memorized spells by level and book, filters the exclusions
table and subtracts picked copies from the available count
(`GUIMG.py:442–640`, `Spellbook.py:127–148`). The per-choice record carries a
lowercase `SpellResRef` for the spell icon, description and selection logic.
GemRB adds that field when converting the spell's name into a script dictionary
(`GUIScript.cpp:8365–8382`). The port adds it to the choice record while
aggregating copies and logs missing spell resources before skipping them.

Confirmation stores the selected spells and contingency condition in the
effect queue. Minor Sequencer grants a memorized release ability. Cancel
closes the editor and preserves the available spell copies. The wizard book
opens GUIMG window 7 to show the effects and their spell icons. The stock
test also covers the hand button dispelling a contingency
(`GUIMG.py:657–676,768–839`).
