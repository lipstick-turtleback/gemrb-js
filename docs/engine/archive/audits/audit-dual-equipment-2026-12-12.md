# Equipment during dual-class changes · 2026-12-12

DualClass.py:126–146,236–238 checks equipment after the switch, tries
inventory slot -3, then sends a failed drop to -2. GUIScript.cpp:9351–9415,
9443–9615 keeps the lifted item on the cursor until transfer succeeds.

The port first calls Inventory.enforceUsability in core/DualClass.js. The
separate Inventory.cpp:2187–2214 routine removes an item before trying to drop
it by the emptied slot number. This routine is absent from the reference
dual-class flow. By the time the window checks equipment, the items are gone.

On BG2 demo, BG2:EE, BG:EE and IWD:EE a level-three fighter switching to mage
kept PLAT01 and HELM01 in a roomy backpack. With a filled backpack both left
the equipment slots and neither reached the recording ground pile. Bypassing
the earlier inventory pass and running DumpUnusableItems delivered both in
order. Use the same single transfer for the window and engine entry points.
