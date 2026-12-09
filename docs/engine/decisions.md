- **r2242: one RunFunction law on both sides.** The engine-side GUI script engine
  (`core->GetGUIScriptEngine()`, boot.js) now delegates to `dispatchGuiScriptFunction`, the
  law the GUI side already used, instead of spreading its argument list over the function.
  `LUCommon` joins `Game` as a module that takes the facade _and_ the call's arguments
  (`ApplyFeats(svc, id)`). GameScript actions reach the engine through Interface's
  `getGuiScriptEngine()` as `Actor` does; `runtime.guiScriptEngine` was never set (CHU-92–95).
  Also ported: IWD2's Wilderness skill button (CHU-91).
