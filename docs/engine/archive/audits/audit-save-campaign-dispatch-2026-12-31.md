# Campaign selection on direct entry, 2026-12-31

[Save contract](../../../../packages/engine-docs/mechanics/persistence/save-files.md)
and HOSTGAME-1 identify a split in the direct entry path.

- Both callers, the game page and the picture harness, feed the map to
  `gameConfig`, then repeat it to `markSavedCampaign` after queuing a save.
  The host selects the master script and scenarios set two engine variables.
  A stale expansion map can thus select BG2 content even in BG1:EE and IWD:EE.
- Both prepared-save links and the load link test for one BG2 resource name.
  They can forward the map as an opaque value. A prepared save must replace
  an old value on the address even for the base campaign.
- Start.py:15–31 selects the script, map and oldgame before LoadSingle
  (Start2.py:115–119) derives PlayMode. The shared script's HasTOB already
  excludes BG1:EE and IWD:EE. Reuse these decisions before enumerating saves.
  Classic slot filtering already needs the selected map at enumeration time.
- The [save reader](../../../../packages/engine/src/boot.js) honors a named
  CAMPAIGN.2DA entry after parsing the GAM. This must continue to win for
  Siege of Dragonspear. A BG2 menu choice has no equivalent row. Keep the
  existing map hint for direct entry and the normal menu path unchanged.

Verify both map choices, a stale hint for the other two games, and the real
companion and expansion round trips without an external variable setter.

## Verification follow-up

The ONEENGINE-1 test caught the base map appearing in an ordinary save link.
Keep expansion hints canonical and optional using the start script's map
selection in all three link writers.

The host binds a second set of game flags over the facade for both the HUD
and window services. Its isTOB probe has only gameType, missing both inputs
from GameCheck.py:64–65, so the journal cannot reach chapter zero. The
consumer at GUIJRNL.py:257–267 checks at button press. Remove both sets
of overrides, keep the host hook bag separate to avoid recursive calls,
and test the journal against a changing oldgame value.

The integration test for devEntryRecipe also caught an extra undefined
property for ordinary slots. Preserve their existing shape when no hint is given.
