# Sequencer and contingency windows, and GUI effect counts

[Specification](../index.md) · [Executable tests](../../../tests/magic/casting-window.test.js) · [GUI-side tests](../../../tests/magic/casting-window.guimg.test.js) · [Spellcasting](spellcasting.md) · [Casting time](casting-time.md)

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
caster (`FXOpcodes.cpp:6722,7176`, `Interface.cpp:762–766`, which runs
`GUIMG.OpenSequencerWindow` for `EF_SEQUENCER`). GUIMG window 6
loads the caster's memorized spells by level and book, filters the exclusions
table and subtracts picked copies from the available count
(`GUIMG.py:442–640`, `Spellbook.py:127–148`). The per-choice record is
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
skipping (rule 12); upstream has none (`Spellbook.py:139–145` indexes the dict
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
port's own GUIScript counterparts of `LoadExclusions` (`GUIMG.py:735–753`),
`BuildSpellList` (`:598–640`), the exclusion test (`:637`) and window 7's hand
buttons (`:823–824`): the `contingx` columns are spell levels indexed 0-based, `*`
ends a column so an entry listed after it never excludes anything, and the
sequencer row's hand button dispels `CastSpellOnCondition` with that row's own
`Parameter2`. It also pins the picked-copy subtraction (`:610–630`) — a mage book
debits one copy per match, a sorcerer book debits _every_ entry by the number of
picks — and the case deviation described above.

Two spans on this page stay line-claims: `InitMageWindow`'s contingencies button
(`GUIMG.py:61–78`, control 55 classic / 59 on the EE, hidden when
`CountEffects(CastSpellOnCondition) + CountEffects(Sequencer:Store)` is 0) and the
Cancel arm's `SetPlayerStat(pc, IE_IDENTIFYMODE, 0)` (`:671–676`). Both need a full
mage-book scene (sprites, animations and the level-button grid) that no test builds; the
press target itself is a one-line wiring claim, so it is left to the code read.
