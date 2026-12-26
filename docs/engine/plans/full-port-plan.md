# From C++ to JavaScript: how GemRB's code is carried over

[Port status](../port-status.md) · [GemRB file index](../port-files.md) · [How to do a round](../verification/porting-ruleset.md)

The house rules of the port. The map of 2026-11-12 with the state of each subsystem stood here too; it is in the
[older version](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/plans/full-port-plan.md).

## Translation conventions (C++ → JS)

| C++ construct                       | JS translation                                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ieDword`/`ieWord`/`ieByte`         | number with explicit `>>> 0` / `& 0xffff` / `& 0xff` masking at the same points GemRB masks                                                                                                                             |
| signed `ieByte`/`ieWord`            | `DataStream.readByteSigned()` / `readWordSigned()` (sign extension at source width, `(v << 24) >> 24`), exactly where GemRB reads signed                                                                                |
| `Holder<T>` / `AutoTable`           | plain object / parsed 2da table; lifetime is GC                                                                                                                                                                         |
| `core->GetDictionary()` / init vars | `InterfaceConfig.vars` (`StringMap`; `core/InterfaceConfig.js:142`, defaults loaded at `:333`)                                                                                                                          |
| `core->Roll / LuckyRoll`            | `core/RNG.js` / `core/Scriptable/Actor.js` `luckyRoll` (already faithful)                                                                                                                                               |
| `Stream::Read/Seek`                 | `core/Streams/DataStream.js` (`read`/`seek`, scalar `readDword`/`readWord`)                                                                                                                                             |
| `GlobalTimer` ticks                 | `game.gameTime` + `core/GlobalTimer.js` (`ticksPerSec: 15`, `:77`)                                                                                                                                                      |
| `printf/Log`                        | `core/Logging/` `LogLevel` (DEBUG/COMBAT/MESSAGE/WARNING)                                                                                                                                                               |
| GUI / Video / Audio calls           | host seams the services object carries (`displayStringCore`/`displayStringName` — `GSUtils.js:927` uses `boot.js:3411`; `dialogHandler`; `StoreSession`; `audio.playback.play`) — the engine never touches DOM (rule 5) |
| `std::map/vector`                   | `Map` / array, same iteration order where it matters                                                                                                                                                                    |

**Quirk law:** when GemRB has an odd branch (unsigned compare, off-by-one, a
"unused but working" field, a sign flip), keep it and cite `File.cpp:NNNN`. Do not
"fix" it on a guess. Where the game's own data, texts or art show that it is wrong, follow the game instead: mark the
deviation, test it and give it a row in the ledger (AGENTS.md rule 25). Those are listed in [Beyond GemRB](../beyond-gemrb.md).
