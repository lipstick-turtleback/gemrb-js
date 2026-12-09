- **r2241: a stub must replace, never add.** CHU-90's picker read `gs.GetCombatDetails`, which
  the live `gs` lacks; two tests injected it onto `gs` and stayed green. The binding is a
  facade member (`svc.GetCombatDetails`, as GUIREC reads it), and the real-engine test now
  asserts the live `gs` has none before stubbing the facade.
