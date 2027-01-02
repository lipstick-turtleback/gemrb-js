# Logging — one event shape, fixed categories, live filtering

[Executable tests](../../test/runtime/logging.test.js) · [Rule 12 gate laws](../../test/runtime/logging.gates.test.js) · [Platform adapter census](../../test/runtime/logging.platform.test.js) · [Specification](../index.md) · [Configuration](configuration.md) · [Tick loop](tick-loop.md)

Every engine and host diagnostic line is one **LogEvent** in one stream. You can
filter that stream live in the browser dev console. The design keeps GemRB's
logging model and adds only what the browser console needs.

## GemRB's model (the base)

- `Log(LEVEL, "Owner", fmt, args…)` (`core/Logging/Logging.h:29–34`) formats with
  `{}` and dispatches a `Logger::LogMessage {level, owner, message, format}`
  (`core/Logging/Logger.h:49–57`) to every `LogWriter`. Each writer has its own
  level (`Logger.h:59–73`; `Loggers/Stdio.cpp` is the console writer).
- Levels (`Logger.h:31–38`): `INTERNAL(-1) FATAL(0) ERROR(1) WARNING(2) MESSAGE(3)
COMBAT(4) DEBUG(5)`. Higher numbers are chattier, and `INTERNAL` cannot be
  suppressed.
- Verbose traces are gated by **DebugMode** bits (`core/Debug.h:15–24`:
  `CUTSCENE VARIABLES ACTIONS TRIGGERS VIEWS WINDOWS FONTS TEXT PATHFINDER
PROJECTILES`), for example `InDebugMode(DebugMode::ACTIONS)` around the action
  trace (`GameScript/GameScript.cpp:2309–2314`) and `ScriptDebugLog(bit, …)`
  (`GameScript.h:349–355`). GemRB filters only by level and by these bits. It has
  no category axis.

The port keeps all of this. Engine call sites use the upstream form unchanged:
`log(LogLevel.COMBAT, "Attack", "{}", buffer)` from `core/Logging/Logging.js`.
`logData(level, owner, data, fmt, …)` is the same call with a structured payload
(a port addition).

## The LogEvent shape

`packages/formats/src/core/Logging/MainLogger.js` (`createLogger`) produces:

| field       | meaning                                                                         |
| ----------- | ------------------------------------------------------------------------------- |
| `time`      | ms timestamp (injected clock)                                                   |
| `level`     | GemRB LogLevel number                                                           |
| `levelName` | `fatal` `error` `warning` `message` `combat` `debug` `internal`                 |
| `category`  | one of the fixed categories below                                               |
| `owner`     | the GemRB `Log()` owner (`GameScript`, `Actor`, `EffectQueue`, …)               |
| `message`   | formatted message (`{}` applied)                                                |
| `data`      | optional JSON-friendly payload: names, ids, numbers. Never live engine objects. |
| `text`      | rendered console line: `HH:MM:SS.mmm level   [category:Owner] message`          |

The default sink prints `text` with `console.error`, `console.warn` or
`console.log` according to the level. It passes `data` as a second argument, so
the browser console shows an expandable object. The logger also keeps a bounded
`recent()` history and a `subscribe()` hook.

## Categories (fixed)

`boot` · `resource` · `script` · `loop` · `state` · `store` · `steal` · `combat` ·
`dialog` · `spell` · `travel` · `render` · `audio` · `gui` · `other`. The
descriptions live in `LogCategory`.

The category is **derived from the owner** through `OWNER_CATEGORY` (case-insensitive),
so engine sites keep GemRB's owners. The exceptions:

- An explicit `data.category` wins. Only the boot and host projections of the area
  loader use it today, and always as `travel` (`Map` "loading area" in `boot.js`).
- The `Actor` owner logging at `COMBAT` maps to `combat` (`Actor.cpp:4642`). At
  any other level it maps to `state`.
- An unknown owner at `COMBAT` maps to `combat`. Any other unknown owner maps to
  `other`, which signals that the owner is missing from the table.

| category | owners (examples)                                                                      |
| -------- | -------------------------------------------------------------------------------------- |
| resource | ResourceManager, KEYImporter, 2DA, TLK, ARE, BAMImporter, CREImporter…, CharAnimations |
| script   | GameScript, GSUtils, Actions, Triggers, Matching, Cutscene, ActionOverride             |
| loop     | Loop                                                                                   |
| state    | Game, Map, Party, Pause, Door, InfoPoint, Variables, Inventory                         |
| store    | Store, STOImporter                                                                     |
| steal    | PickPockets, Steal                                                                     |
| combat   | Attack, InitRound, ModifyDamage, DamageReduction, Actor at COMBAT                      |
| dialog   | DialogHandler                                                                          |
| spell    | Spell, Spellbook, Scriptable (cast path), EffectQueue, FXOpcodes, Projectile, VVC      |
| travel   | WorldMap, PathFinder, Movable                                                          |
| render   | Render, Video, TileMap                                                                 |
| gui      | Window, Control, Font, DisplayMessage, GameControl                                     |

## Filtering

There is a global threshold (`setLevel`, GemRB's `SetMainLogLevel`). Each
category can override it: `setCategoryLevel(cat, level | "off" | "inherit")`,
`enable(cat)` (shows everything, i.e. debug), `disable(cat)`. A line passes when
`level <= threshold(category)`. `INTERNAL` always passes. `getConfig()` and
`setConfig()` give a JSON form of the filter.

**DebugMode sync.** When a category is shown at `MESSAGE` or chattier, its
DebugMode bits switch on (`CATEGORY_DEBUG_MODES`): script → ACTIONS, TRIGGERS,
CUTSCENE; state → VARIABLES; travel → PATHFINDER; spell → PROJECTILES. Only
explicit filter changes sync those trace bits. Creating a logger never touches
them. GUI layout and window overlays stay under explicit DebugMode control
(`Interface.cpp:288`, `TextContainer.cpp:246–264,329–340`,
`Window.cpp:193–204`). Changing log levels leaves those overlay bits alone.

**Routing.** `routeGemRBLog(logger)` installs one `LogWriter`, so GemRB's global
`Log()` reaches the logger. `bootEngine` routes to its injected logger, and the
module default routes to `mainLogger`. `logTo(logger, level, owner, msg, data)`
degrades gracefully to duck-typed test loggers.

## Host projection (`apps/game/debug/log-console.js`)

`window.__grbLog` is the filter in the dev console. It is saved in
`localStorage["grb.log.v1"]`, and `?grbLog=<level>` overrides the global level
for one page load:

```js
__grbLog.help();
__grbLog.list(); // console.table of categories + levels
__grbLog.level("debug");
__grbLog.enable("combat"); // default: debug
__grbLog.set("script", "warning");
__grbLog.disable("loop");
__grbLog.only("combat", "spell");
__grbLog.all(); // every category inherits the global level
__grbLog.reset(); // defaults: global message, loop warning
__grbLog.recent({ category: "dialog", limit: 20 });
__grbLog.debugMode("TRIGGERS", true); // raw GemRB bits
```

Debug tools › Log › **What is logged** is the same filter as a form, with one
select per category. Above it are the last 300 lines, live, with a level and a
search of their own that change nothing in the logger (`debug/log-view.js`). The host never creates events for engine behavior. It only filters
them, prints them, and adds host-only lines: missing sprite or GUI art, the
render readiness line, and dialog text once the TLK string resolves. If game
startup fails, the status shows the exception message and the `Boot` error's
payload carries the JavaScript stack. This also applies when reopening a saved
folder handle or browser-storage copy.

## What is logged where

- **Resources.** `ResourceManager`/`KEYImporter` keep their `(LEVEL, owner, msg)`
  levels. A resource the engine asked for and did not get is reported once by
  the boot cache: `Couldn't find <kind> '<ref>'.`, as a WARNING for content
  (BAM/VVC/ITM/SPL/CRE/DLG/BCS/PRO/area) and a MESSAGE for tables and IDS, which
  are often optional probes (`GameData::LoadTable(silent)`). Undecodable BAM
  frames, missing sounds (but for a recording that only the table of texts names: a MESSAGE, once), VVCs and host sprite or GUI art are WARNINGs, each
  logged once. ResourceBytes probe misses are DEBUG.
- **Script.** The ACTIONS trace sits at its upstream position, once per action
  start, at MESSAGE (see the deviations below). `ScriptDebugLog` covers the
  ActionOverride and sleep exceptions (`GameScript.cpp:2287–2306`). A failed
  ActionOverride is an ERROR. An action whose target object selects nothing is a
  WARNING (port addition; Player2–6 are exempt, as upstream). Cutscene mode
  on/off is gated by CUTSCENE.
- **State.** Party join/leave, area changes, doors, regions and pause are MESSAGE.
  SetVariable is a DEBUG trace gated by VARIABLES. An invalid variable scope is a
  WARNING, gated by the `VARIABLES` debug bit (`GSUtils.cpp:1826–1827`).
- **Combat.** The upstream `Log(COMBAT, "Actor"/"Attack", …)` lines in
  PerformAttack (`Actor.cpp:7422–7704`) and DisplayCombatFeedback (`:4642`,
  `:4696`, `:4709`) carry roll/damage data. Death is a COMBAT line (port addition).
- **The game's own log.** Damage without an attacker, and poison, is said once for each creature and amount as long as nothing else is said
  (`DisplayMessage.displayNews`, TICKLOG-1). Each blow still has its line.
- **Spells and effects.** The cast start is MESSAGE (port addition). The upstream
  `Scriptable` cast errors are kept. A targetless opcode is MESSAGE
  (`EffectQueue.cpp:1240`). An opcode with no handler in this port is a WARNING,
  once per opcode.
- **Stores and stealing.** Every StoreSession transaction is logged: MESSAGE on
  success, WARNING with the reason on refusal. PickPockets outcomes are logged
  under `PickPockets` (port addition).
- **Dialog.** State and end are MESSAGE, lines and options are DEBUG (engine side,
  with strRefs). The host adds the resolved text as MESSAGE.
- **Loop.** A DEBUG `tick N` per game-loop update, guarded by `isEnabled`. It is
  muted by default (loop at warning).

## Deviations from GemRB

- **Category axis.** Categories are a port addition, derived from owners. GemRB
  filters by level and DebugMode only.
- **ACTIONS trace level and frequency.** Upstream logs at WARNING so the trace
  survives its single global level, and it logs on every ExecuteAction. The port
  logs at MESSAGE so that warnings stay reserved for problems, and only once per
  action start, because blocking actions re-dispatch every tick.
- **Structured `data`.** LogMessage gains an optional payload. Upstream has only
  the formatted text.
- **Extra observation points** are marked "Port addition" at each site: missing
  action targets, unported opcodes, death, cast start, SetVariable trace,
  pickpocket and store outcomes, dialog events and loop ticks. They only observe;
  none of them changes behavior.

Pinned by [the executable test](../../test/runtime/logging.test.js) (the
seven-field shape and the `text` line, the LogLevel numbers, the fifteen
categories, the owner→category vector with the `Actor`/unknown fallbacks, the
threshold plus `off`/`inherit`/config round-trip, the bounded history and
once-key cache, and the DebugMode table — including that creating a logger never
touches those bits), `packages/engine/test/logging.test.js` (the same laws from
the engine side plus the `Log()` bridge), `packages/engine/test/log-sites.test.js`
(engine sites), and `apps/game/debug/log-console.test.js` (`__grbLog` persistence) and
`apps/game/debug/log-view.test.js` (the list).

What stays unpinned here: the **per-site census** in "What is logged where". That list is a
map of call sites, not a law — any port edit can add or move one — so a test that enumerated
them would pin the tree's current line layout and go stale without failing;
`packages/engine/test/log-sites.test.js` samples the sites that carry a rule instead. What
_is_ a law, the fifteen categories and the owner→category map, is pinned above. The browser
console's `__grbLog` form and `localStorage` key are host code, covered only by the host test
named above.

## What rule 12's two gates actually check

Two scripts enforce the mechanical half of "no silent failures", and neither is a general
proof that nothing is swallowed:

- `scripts/check-catch-logs.mjs` walks every `catch` body in `packages/engine/src`,
  `packages/platform-node/src`, `packages/platform-web/src`, `packages/sdl/src` and
  `apps/game`, and requires the body to contain a logging call, a `throw`, or a
  `rule 12:` marker. `logging.platform.test.js` runs that scanner over both platform-adapter
  packages: there is no silent body left in either, and the four lookup paths
  `known-issues.md` lists report. Five bodies carry the marker today, in two shapes: the two reporters
  that cannot log through themselves (`Strings/Format.js:143` would recurse through the
  logger's own formatter; `Logging/Logging.js:57` **is** the logger) and three callers
  whose failure is already named, or is not one (`Strings/StringConversion.js:137` —
  `unmappedEncodings` reports an unknown label once; `apps/game/debug/log-console.js:44`, `:66`
  — a blocked `localStorage` means "no persisted filter"). It checks that the body **says
  something**, not that the message names what failed.
- `scripts/check-refusal-logs.mjs` covers only `return GEM_ERROR` in
  `packages/engine/src`: the innermost block holding the return must log, or the function
  must carry `rule 12: exempt`. `false` and `-1` are deliberately out of scope — a `false`
  is a refusal in one function and an ordinary answer in the next. Two functions carry the
  marker today: `SaveGameIterator.js:505` (`#saveFailed` is the user-facing tail of a
  failure every caller has already logged) and `SaveGameAREExtractor.js:123` (a second
  line would report `extractByEntry`'s refusal twice).

The refusal gate is branch-level only where the branch has braces: for a braceless
`if (x) return GEM_ERROR;` the innermost block is the function body, so a log in any
sibling branch satisfies it (`scripts/check-refusal-logs.mjs:87–96` finds the block,
`:104–127` decides). Read its verdict as "this refusal is not silent", never as "every
branch reports". `logging.gates.test.js` pins the law above: the marker's spelling, the
three ways a catch body reports (a `Log(` call, a `throw`, the marker — a value return, or
the word "log" in a comment, is still silent), the five scanned roots with
`node_modules`/`dist`/`data` skipped, and the refusal shapes, braceless fallback included.

A guard early-return, a bare `false`/`-1` refusal, or a log line without context can
therefore pass both gates; those stay a review law (rule 12 itself), and the extra
observation points listed above are where this port added the lines it needed. Both
scripts print their population on every run — at the time of writing, 152 `catch` bodies
across 566 files (5 carrying the marker) and 37 `return GEM_ERROR` sites across 498 files —
so the numbers move with the code; the closure is the contract, not the count.

## Bounded diagnostics

The logging boundary copies plain diagnostic fields and summarizes live objects before forwarding or retaining an event. It limits traversal depth, field count and text size, marks cycles, and skips accessors. Use explicit actor IDs, names and resource references for searchable diagnostics. The per-logger once-key cache evicts old keys when full. When testing engine graphs, compare identities in a scalar expression so Node's assertion formatter does not inspect the whole graph on failure.

An order to somebody who is not there is told once for each script, and again only at the debug level. It is a note when a creature of that
name was in the area and is gone or dead (`AreaMap.hadActor`), and a warning or error when nobody ever had the name (QUIETLOG-1). The cut scenes follow the same rule (QUIETLOG-6). Areas of
V9.1 (Icewind Dale II) hold a set of creatures for each strength of the party, and their scripts name all of them, so nobody is missed there.
