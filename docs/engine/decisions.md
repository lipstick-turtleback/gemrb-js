- **r2239: never default a missing constant with `??`.** `IE.IE_IWD2_SPELL_BARD ?? 0` hid that
  the name does not exist on `IE`, and `getStat(IE.CLASS)` passed `undefined` silently; both
  left IWD2/PST paths dead with no log (CHU-83, CHU-84). Import a constant from the module
  that defines it, so a wrong name fails at load. A repo-wide scan
  (grb-tmp probe: every `IE.X`/`GA.X` against ie_stats.js) found no other hit.
