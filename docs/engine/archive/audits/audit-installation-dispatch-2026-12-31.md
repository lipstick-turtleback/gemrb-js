# Installation dispatch review, 2026-12-31

Compared the selection sites in `game-sources.js` and `boot.js` with
[game profiles](../../../../packages/engine-docs/mechanics/runtime/game-profiles.md).
The same ten types have both pack keys (Interface.cpp:347–399).
Four have engine modes, five have script aliases (GUIScript.cpp:13241–13250),
and two supply GUI art scales. The three target games all use bg2 scripts.
BGEE and IWDEE take the same override composition but distinct low-priority
tables. Only IWDEE of the three scales art. No content discrepancy found.

Consolidate these choices in engine data. Keep explicit configuration, the
classic vote, the two guessed defaults and the suppression of guessed mounts.
Keep authored script implementations in their own modules and runtime
corrections in game-profiles. Preserve the existing standalone avatar default.

An explicit unknown type such as `constructor` previously resolved to an
inherited property in all four plain-object indexes. It must select no named
pack, alias or scale. Check the indexes and the INI fallback through loadGemRBINI.

The separate [direct save review](audit-save-campaign-dispatch-2026-12-31.md)
covers the campaign choice made after installation detection.
