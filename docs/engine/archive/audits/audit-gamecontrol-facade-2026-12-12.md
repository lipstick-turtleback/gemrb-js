# Audit — calls the boot GameControl facade cannot answer (2026-12-12, r2333)

Boot hands most engine bags a small facade over the real GameControl
(`boot.js`, `const gameControl = { … }`), instead of `core->GetGameControl()`:
actor services, the game, the map (`mapServices.gameControl`), the script
runtime, DialogHandler and the journal. A live boot of the BG2 demo listed the
facade's members, and every `?.()` call made through those bags was compared
with that list. The pause audit found the first gap (PAU-6, `setDisplayText`,
[`audit-pause-2026-12-12.md`](audit-pause-2026-12-12.md)). This report covers the rest.

Method: list the facade's members with `Object.getOwnPropertyNames` on a booted
engine, then scan every engine file that reads `runtime.gameControl`,
`services.gameControl`, `svc().gameControl` or `this.gameControl` for method
names outside that list. Six names came out. Two were false positives:
`DialogHandler` `control.getValue()` is a TextArea, and `Scriptable` `gc?.services` is a
fallback. MapControl reads the real control through `getGameControl`.

## Findings

| id    | severity | site                               | oracle                  | finding                                                                                                                                                                                                                              |
| ----- | -------- | ---------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GCF-1 | P1       | `Scriptable/Actor.js` `draw`       | `Actor.cpp:8726–8734`   | A targeted actor (attacked, cast at, talked to) takes the `DrawTargetReticle` branch, which calls `gc?.drawTargetReticleForActor?.()` on the facade. The facade has no such member, so the actor got **neither** reticle nor circle. |
| GCF-2 | P1       | `core/Map.js` `drawMap`            | `Map.cpp:980–981`       | `gc?.drawTargetReticles?.()` on the facade. The selected actors' destination reticles (`GameControl.cpp:989–1007`) were never drawn below the actors.                                                                                |
| GCF-3 | P2       | `GameScript/ActionLinks.js` `Bash` | `Actions.cpp:6631–6633` | `gc.setTargetMode?.(Attack)` on the runtime's facade. After a bash the target mode was not set to Attack, so the cursor did not stay ready for another bash.                                                                         |

## Fix

Read `target.Over` in `drawTargetReticleForActor` (GCF-4), and add `drawTargetReticles`, `drawTargetReticleForActor`, `setTargetMode` and
`getTargetMode` to the facade as plain delegations to the real control. These are
the same calls upstream makes on `core->GetGameControl()`. A test boots the engine
and checks that the facade answers every GameControl method the engine calls
through these bags, so the next missing name fails a test instead of
disappearing behind `?.()`.
