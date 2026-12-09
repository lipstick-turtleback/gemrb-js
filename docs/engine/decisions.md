- **r2244: `core->`/`gamedata` reads go to the Interface stores, not invented service names.**
  Game.addNPC and GSUtils' travel guard read `services.saveAsOriginal`; Actor read
  `services.getDictionary`, `getStringReference` and `gamePath`; Scriptable read
  `services.setCircleSize`; Map passed `services.getPalette` to its area animations. None were
  ever set. They now use `getConfig()`, `getDictionary()`, `getDisplayMessage()`,
  `this.setCircleSize()` and the map's `gameData.getPalette`, as upstream reads
  `core->config`, `core->GetDictionary()`, `DisplayMessage`, the actor itself and `gamedata`
  (CHU-97/98). The sound-only `getStringBlock`/`getResDataINI` seams stay open (deferred sound).
