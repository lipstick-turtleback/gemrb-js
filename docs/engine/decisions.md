- **r2237: SetVarAssoc ports as bindDictVariable, never as setValue.** A scrollbar or button
  that upstream binds to a dictionary variable shares that variable with every other window
  reading it (TopIndex is read by the action bar, inventory and the save/load lists), so a
  control-local value drops the side effect (CHU-81).
