- **r2243: `core->` services are read where the engine fills them.** GameScript bodies read
  `runtime.playMovie`, `runtime.ambientManager` and `runtime.windowManager`, which nothing set.
  `playMovie` is now a boot runtime option (the `playGameMovie` seam Game uses); the ambient and
  window managers come from Interface's getters, as `core->GetAmbientManager()` /
  `GetWindowManager()` do upstream. `fillCoreSeams` no longer offers `ambientManager` from game
  services, a source nothing filled (CHU-96).
