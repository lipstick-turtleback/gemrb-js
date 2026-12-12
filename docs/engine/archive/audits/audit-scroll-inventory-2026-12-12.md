# Scrolls and identification in the inventory

- SCR-2309. Spellbook.py:880–896 uses GemRB.LearnSpell and GemRB.RemoveItem.
  Calling the actor and inventory directly bypasses the action refresh on
  success (GUIScript.cpp:8523–8526) and UnEquipItem before removing one
  scroll (GUIScript.cpp:8667–8675). The item window currently hands down
  the native slot. The binding needs the original GUI slot and must
  translate it once. The engine's guiScript exposes getGame(), while
  RemoveItem only reads game.
- PST-2309. InventoryCommon.py:880–895,928–939,975–992 requests the
  personalized line with flag 2 and uses button string 1403 in PST.
  The port logs a debug message instead and always uses 11973. The
  engine already plays sound-bearing strings (TLKImporter.cpp:401–415).
  Use the flag-aware GUIScript GetString path (GUIScript.cpp:470–477).

Test success, failure after attempting a roll, refusal before a roll,
a remapped slot, one scroll from a stack and personalized playback. The
previous PST test could pass on a generic refusal without learning.

Before the fix a successful learn left only the portrait flag (4) instead
of portrait plus action (12). Both BG2 editions now learn from SCRL67,
reduce the stack from three to two and flag the action bar for refresh.
PST uses synthetic TLK entries with the engine importer and an audio spy.
