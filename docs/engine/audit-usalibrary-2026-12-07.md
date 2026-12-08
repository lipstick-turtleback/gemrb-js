# r2060 slice report — `UseAsLibrary`: one flag, two shapes, five homes

**Trigger.** `port-depth --all --seams` still lists four rows whose upstream feature dispatch has no
counterpart in the ported body. Reading the head of that list (`core/Interface.cpp :: SanitizeItem`,
`dropped: MAGICBIT, NO_UNDROPPABLE, PST_STATE_FLAGS`) took the read into `core->SanitizeItem`'s seam,
and the seam turned out to carry a **shape** bug that reaches real gameplay. This report is written
before the fix (rule 20).

## 0. What the census row actually was

`Interface::SanitizeItem` is ported faithfully — `core/Inventory.js:143–187` carries all three feature
branches (`GFFlags.MAGICBIT` at `:149`, `GFFlags.NO_UNDROPPABLE` at `:153`, `GFFlags.PST_STATE_FLAGS` at
`:177`, oracle `Interface.cpp:3298–3356`). The census measured the wrong body: `core/Interface.js:2762`
holds a two-line forwarder (`inventorySanitizeItem(item, svc);`) and `port-depth`'s `followForwarder`
only follows a **`return name(...)`** body, not a bare-call statement, so the row stays on the wrapper
(`loc: 1`) and every flag reads as dropped. Recorded as finding **UAL-1** (`open`, tool-side): the row is
an instrument artefact, not a missing port. Fixing it changes the census baseline and needs its own
round; nothing in this round touches `port-depth`.

## 1. The real finding: `core->config.UseAsLibrary` is a `bool` upstream, a callable in the port

Upstream reads the flag as a value everywhere — `Interface.cpp:404, 456, 547, 561, 634, 1532, 3118,
3246, 3262, 3409`, `IWDOpcodes.cpp:1074`, `FXOpcodes.cpp:5319–5341, 5901–5911`. A `bool` member, one
shape.

The port gives that one flag **two shapes and five delivery points**:

| Home                                     | Shape                                                                   | Consumers                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `boot.js:3189` `fxServices.useAsLibrary` | `() => Boolean(config.UseAsLibrary)` — a **function**                   | `IWDOpcodes.js:567` calls it; `FXOpcodes/handlers.js:3682, 5707–5708` read it as a **value**                                                    |
| `boot.js:3430` `actorServices`           | key **absent**                                                          | `Inventory.svc()` → `sanitizeCharges` (`Interface.cpp:3262`), `Actor.js:11309`, `Interface.readItemServices` (`Boolean(services.useAsLibrary)`) |
| `boot.js:4894` `mapServices`             | key **absent**                                                          | `Map.js:1898, 2973`, `TileMap.js:237` (which papers over it with `?? services.config?.UseAsLibrary`), `AREImporter.js:271, 568, 614`            |
| `createGameDataServices`                 | `opts.useAsLibrary ?? false` — boot passes **nothing** (`boot.js:3644`) | `GameData.resolveRandomItem` (`Interface.cpp:3409`)                                                                                             |
| `InterfaceConfig.js:105,172`             | `false` / `configInt("UseAsLibrary")` — the canonical `bool`            | —                                                                                                                                               |

### 1.1 What that costs in a real BG2:EE boot (`UseAsLibrary` unset, i.e. every host today)

Because `fxServices.useAsLibrary` is a **function object**, it is truthy:

- **`fx_resist_spell2` never aborts.** `FXOpcodes/handlers.js:3682` reads
  `if (!resRefEquals(fx.Resource, fx.SourceRef) || ctx.useAsLibrary) return FX_RESULT.APPLIED;` — the
  second operand is always truthy, so opcode `0xce` ("Protection:Spell2", registered at
  `handlers.js:6192`) can never return `FX_ABORT`. Upstream (`FXOpcodes.cpp:5901–5911`) aborts when the
  effect's `Resource` equals its `SourceRef`, which is what stops the protection from re-applying the
  same spell forever; the port instead extends its lifetime on every hit.
- **`State:HoldNoIcon` applies without holding.** `handlers.js:5707–5708` test
  `!matchIDS && !ctx.useAsLibrary` / `!matchIDS && ctx.useAsLibrary`; with a truthy object both arms
  collapse to "return `FX_APPLIED`" without `SetSpellState(SS_HELD)`. Upstream
  (`FXOpcodes.cpp:5319–5341`) returns `FX_NOT_APPLIED` when the IDS does not match and only treats it as
  a no-op stick in library mode — so a Hold3/Hold4/HoldNoIcon against a non-matching target is reported
  as applied while doing nothing.

### 1.2 What that costs in library mode (`UseAsLibrary = 1`, GemRB's resave tool)

- `Inventory.sanitizeCharges` (`Interface.cpp:3260–3292`) must return early; the port's `actorServices`
  never carries the key, so the injected default `false` wins and a resave **mutates** charge counters
  (a 0-charge non-rechargeable item gets `max(1, Charges)`), which is exactly what the flag exists to
  prevent.
- `Map.js:1898` (AreaAnimation z-order skip), `Map.js:2973` (`initActors` skip), `TileMap.js:237`,
  `AREImporter.js:271` (the `FORCE_AREA_SCRIPT` fallback), `AREImporter.js:568/614` (effect and
  projectile state), `GameData.resolveRandomItem` (`Interface.cpp:3409`), `readItem`'s IWD gold roll
  (`Interface.cpp:3246`) and `Scriptable.js:434` (`"None"` script slot) all read a key their service bag
  does not have, so library mode is silently the default everywhere except the FX handlers — which get
  it wrong the other way round.

## 2. The fix (one law, one shape, every home)

1. `leaf`: the seam carries the `bool` itself — `useAsLibrary: Boolean(config.UseAsLibrary)`.
2. Every service bag a consumer reads it from carries that value: `fxServices` (shape change),
   `actorServices`, `mapServices`, and the `createGameDataServices` call.
3. `IWDOpcodes.js:567` stops calling the seam (`IWDOpcodes.cpp:1074` reads the value). The
   `buildIwdOpcodes` default at `:2582` and the FX ctx default at `handlers.js:5842` are already
   booleans and stay.
4. `TileMap.js:237`'s `?? services.config?.UseAsLibrary` fallback is deleted: with the key delivered,
   the fallback is a second home that hides the next drift.

## 3. Pins

- `r2060-use-as-library.test.js`:
  - boot delivers a **boolean** on `actorServices`, `mapServices`, game-data services and `fxServices`,
    matching `config.UseAsLibrary` for both settings;
  - `Protection:Spell2` with `Resource == SourceRef` returns `FX_ABORT` normally and `FX_APPLIED` in
    library mode (`FXOpcodes.cpp:5901–5911`);
  - `State:HoldNoIcon` with a non-matching IDS returns `FX_NOT_APPLIED` normally and leaves the target
    unheld, but returns `FX_APPLIED` in library mode (`FXOpcodes.cpp:5319–5341`);
  - `AvatarRemoval` returns `NOT_APPLIED` normally, `APPLIED` in library mode (`IWDOpcodes.cpp:1074`);
  - a scan: no `useAsLibrary(` call form anywhere under `packages/engine/src`.
