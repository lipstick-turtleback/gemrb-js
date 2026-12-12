# IWD2 cleric domain spell levels

Spellbook.py:738–746,762–773 sends the domain level through the Python
binding. GUIScript.cpp:8523–8525 converts the book to a mask and calls
Actor::LearnSpell with four arguments. The actor reads the kit itself and
forwards it to Spellbook::LearnSpell (Actor.cpp:6423,6443–6447).
Spellbook.cpp:466–481 uses the explicit zero-based level for domain spells.

GUIScripts/Spellbook.js passed the five arguments of the inner book API
to the actor. Its fourth argument was zero, so every domain spell went to
the first page. The old mock repeated the incorrect call shape. Test the
actual actor and book with a domain assignment different from the SPL level,
a second kit, and a repeated learning pass.

## Scroll scribing

Spellbook.py:712–734 selects IWD2 wizard book 6. The port always checked
classic wizard book 1, which is the cleric book in IWD2. This can both
hide an already known wizard spell and reject a spell known only as a
cleric. The port also applied the classic INT spell-count cap to IWD2.
The difficulty-dependent level limit still applies in both games.

Spellbook.py:880–896 explicitly targets the wizard book for an IWD2 actor
with a mage level. The port always let the actor infer a mask. The binding
converts a named book into a bit mask (GUIScript.cpp:8523–8525).

## Verification

The domain test failed before the fix with no spell on the expected page.
The scroll test returned already known for a spell in the cleric book alone.
With the corrections, two kits grant the same spell at different levels,
the domain slot can be filled once, and repeating level-up avoids another
lookup. Scribing removes one item from a three-scroll stack. The wizard
copy blocks another attempt even with a differently cased resource name.
These tests use synthetic IWD2 resources with the engine actor, spellbook
and inventory. No retail IWD2 data was available.
