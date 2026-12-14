# Interface configuration law — `CoreSettings`, the CFG parse, and the clamps

[Executable tests](../../../tests/runtime/configuration.test.js) · [Game-path probe test](../../../tests/runtime/configuration.probe.test.js) · [Game features and profile defaults](game-features.md)

Status: **law, verified r2162** against `_blobs_/gemrb-master/gemrb` (GemRB master). Pinned by
`check-config-defaults.mjs` (the struct's 54 defaults against the port's constructor) plus the
`InterfaceConfig` tests and the chapter test; the parse and clamp laws below are pinned case by case
in [configuration.test.js](../../../tests/runtime/configuration.test.js).

Scope: this is the _engine's_ configuration — the values every later subsystem reads (`config.Width`,
`config.GameType`, `config.PathfinderThreadsCount`, …). The host's own storage of the same numbers is
not part of it.

After detection, [game features and profile defaults](game-features.md) apply the selected gemrb.ini. Its INI grammar and resolution floors are a separate step.

## 1. The settings struct (`core/InterfaceConfig.h:37–117`)

`struct CoreSettings` is a plain aggregate: paths (`path_t`, nine of them with a relative default such
as `GameDataPath = "data"`), strings (`GameType = "auto"`, `Encoding = "default"`,
`VideoDriverName = "sdl"`, `AudioDriverName = "openal"`, `ScaleQuality = "best"`), integers
(`Width = 640`, `Height = 480`, `Bpp = 32`, `MaxPartySize = 6`, `GUIEnhancements = 23`,
`DoubleClickDelay = 250`, `ActionRepeatDelay = 250`, the five gamepad fields, `SaveAsOriginal = 1`
— an `int` with a flag's meaning, `:99`) and booleans
(`CheatFlag = true`, `Logging = true`, `KeepCache = false`, `MultipleQuickSaves = false`,
`UseAsLibrary = false`, `CaseSensitive` **true on non-WIN32 and false on WIN32**
— `:60–62`). Two path lists carry six CD slots (`MAX_CD = 6`, `:24`) and `ModPath`; `vars` is the
leftover dictionary of every key the loader did not consume (`InterfaceConfig.h:116`, filled at
`InterfaceConfig.cpp:354–357`). The nine relative defaults and `SaveAsOriginal`'s integer type are
read back by [the executable tests](../../../tests/runtime/configuration.test.js).

**Law:** the struct's defaults are what holds when the user's `gemrb.cfg` is silent, so they are
behaviour, not decoration — `MaxPartySize = 6` and `CheatFlag = true` are rules the player sees. The
port mirrors all 54 fields; the only intended difference is `GemRBPath`, whose upstream default is
`GemDataPath()` (a path derived from the executable's own location) and which a port has to take from
its host. `scripts/check-config-defaults.mjs` enforces the rest, field by field, in `npm run check`.

## 2. Reading a CFG file (`core/InterfaceConfig.cpp:42–73`)

`LoadFromStream` reads line by line and:

- skips a line whose first non-whitespace character is missing or `#` (`:51–56`);
- splits on the **first** `=` only (`Explode(line, '=', 1)`, `:58`);
- a line without `=` is a `WARNING` naming the line number and the line, then skipped (`:59–62`);
- **trims both sides** (`TrimString`), so `Width = 640 ` and `Width=640` are the same key (`:64–68`).

`LoadDefaultCFG` (`:75–152`) then searches for `gemrb.cfg` in an order that depends on the platform:
the data dir, then `$XDG_CONFIG_HOME/gemrb` (else `~/.config/gemrb`), then the deprecated `~/.gemrb`,
then `SYSCONF_DIR`, then, when the binary name differed, two more with the package name (`:128–143`), and
finally `./GemRB.cfg` (`:144–151`) — no config at all is not an error (`:151`).
The port's host supplies the file; the search order is a host concern.

## 3. Applying a dictionary (`core/InterfaceConfig.cpp:154–360`)

Three consuming lambdas, in this order, and every key they take is **erased** so it cannot also land
in `vars`:

| Lambda                       | Law                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONFIG_INT` (`:158–165`)    | `atoi` of the value cast to the field's own type — so `bool` fields become `v != 0`, garbage becomes `0`, and a leading number survives (`640px` → 640) |
| `CONFIG_STRING` (`:201–206`) | straight assignment                                                                                                                                     |
| `CONFIG_PATH` (`:208–216`)   | `CONFIG_STRING`, then an empty result takes the fallback, then `ResolveFilePath`                                                                        |

Then the **clamps**, which are laws rather than conveniences:

- `MaxPartySize` is clamped to `[1, 10]` at `:179` — a config asking for 20 gets 10.
- `PathfinderThreadsCount` (`:306–318`): a **negative** value means "detect", and detection is
  `Clamp(hardwareThreads - 1, 2, 8)` (`:28–32`) logged at MESSAGE; a value above 65 535 is clamped
  down with a WARNING.
- `PathfinderMainThreadMode` (`:320–327`): only `immediate` and `queued` survive; anything else is a
  WARNING and becomes `immediate`.
- `ModPath` and each `CD1…CD6` are exploded on the platform's `PathListSeparator` and resolved
  (`:329–352`); an absent `CDn` is **constructed** as two candidates, `GamePath/CDn` then
  `GamePath/GameDataPath/CDn`.
- Everything left in the dictionary becomes an integer in `vars` (`:354–357`).

## 4. The game-path probe and the version check

See [game profiles](game-profiles.md) for the later choice of type, GUI directory and expansion predicates.

- `LoadFromDictionary` (`InterfaceConfig.cpp`) probes `GamePath/chitin.key`; if that is missing it tries `../chitin.key` and
  `../../chitin.key`, adopting the parent that works, else falls back to the `demo` layouts — `../demo/chitin.key` first,
  then `<GemRBPath>/demo/chitin.key` — and sets `GameType = "demo"` (`:252–284`). The demo branch is reached only when
  all three probes miss (`gameFound = false`, `:265`), so a parent hit always wins over a demo tree beside it. That is
  why a config with no `GamePath` can still boot. The chain is pinned in
  [configuration.probe.test.js](../../../tests/runtime/configuration.probe.test.js), which drives `fileExists` and
  records the probe order: one probe for a valid path, `../chitin.key` before `../../chitin.key`, and `../demo` before
  `<GemRBPath>/demo`.
- `SanityCheck` (`:35–40`) compares the caller's version string with `VERSION_GEMRB`
  (`InterfaceConfig.h:17–18`) and logs an `error` on a mismatch — the plugin/core version handshake.

## 5. The code, the injected services, and where the law is pinned

`packages/engine/src/core/InterfaceConfig.js` carries the struct, the CFG reader, the three lambdas,
the clamps and the `chitin.key` probe; the filesystem helpers (`fileExists`, `pathJoin`,
`resolveFilePath`, `detectPathfinderThreadsCount`, the path-list separator) are injected services, and
`GemRBPath` comes from the host. `scripts/check-config-defaults.mjs` pins the defaults; the parse and
clamp laws are pinned in [configuration.test.js](../../../tests/runtime/configuration.test.js) — the
first-`=` split, the trim, `atoi`-then-cast, the `[1, 10]` and `[2, 8]` clamps, the erase law and the
constructed `CDn` candidates; the `chitin.key` probe and its demo fallback have their own sibling,
[configuration.probe.test.js](../../../tests/runtime/configuration.probe.test.js).
