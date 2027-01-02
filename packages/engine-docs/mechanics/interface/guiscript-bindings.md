# GUIScript bindings — the `GemRB` module surface

[Executable tests](../../test/interface/guiscript-bindings.test.js) · [The runtime law](../../test/interface/guiscript-bindings.runtime.test.js) · [Script-call arity gate](../../test/README.md#the-script-call-arity-gate) · [Specification](../index.md) · [Interaction](interaction.md) · [Arity-gate coverage](#the-arity-gates-coverage-276-of-279)

**Contract.** A GUIScript reaches the engine only through names the C++ registers in a
`PyMethodDef` table, and the port must expose **exactly** that name set — no more (a name the
engine does not have is a port invention a script would trust) and no less (a missing name makes
a ported script fail at its call site). The two sets are compared as _distinct names_: the
oracle's tables contain a duplicated row, and the oracle keeps two tables where the port keeps
one, so row counts and table counts are traps rather than the law.

A name is registered by exactly one `METHOD(Name, flags)` row in one of those tables, and that
row is the only way a script-visible name can exist: there is no second registry, no alias file
and no name that resolves by convention.

`CanSave()` takes no script arguments. It returns true when the save iterator
returns zero and false for each refusal code (`GUIScript.cpp:4310–4313,13004`).

## Two tables upstream, one object here

| Table                  | Oracle                      | Rows | Distinct names | Module   |
| ---------------------- | --------------------------- | ---: | -------------: | -------- |
| `GemRBMethods`         | `GUIScript.cpp:12830–13053` |  220 |            219 | `GemRB`  |
| `GemRBInternalMethods` | `GUIScript.cpp:13055–13118` |   60 |             60 | `_GemRB` |

The second table exists only to implement `GUIClass.py` ("Internal module for GemRB
metaclasses", `GUIScript.cpp:13146–13149`). No name appears in both, so the union is 279
distinct names, and that — not 280 — is the number the port must match. The flags column is
`METH_VARARGS` on 253 rows and `METH_NOARGS` on 27. A `METH_NOARGS` row receives no argument from
the script, and none of the port's 27 asks for one: 11 are inline arrows that declare no script
argument (10 as `(gs) => …`, 1 as `() => …` — `gs` is the facade, not a script argument), 3 are
bare references and 13 are facade aliases. The
split is pinned against the oracle's flag column in
[the runtime law](../../test/interface/guiscript-bindings.runtime.test.js).

## `GemRB.GetItem` publishes a dict, never the Item

`GemRB_GetItem` (`GUIScript.cpp:9134–9220`) builds a `PyDict` of **23** names — the strref pair for
name and description (both `(signed)` casts), the resrefs (`ItemIcon`, `DescIcon`, `BrokenItem`),
`MaxStackAmount`, `Dialog`, `DialogName`, `Price`, `Type`, `AnimationType`, `Exclusion`, `LoreToID`,
`Enchantment`, `MaxCharge` (the _last_ header's `Charges`, because the per-header loop overwrites the
key), `UsabilityBitmask`, `KitUsability`, the `Tooltips`/`Locations` tuples, `Function`, and `Spell`
only for a copyable scroll. It then frees the reference (`:9219`), so a script cannot hold the item
at all. The port's seam returned the cached `Item` until r2132, which is why window closures kept
engine objects alive (`INV-36`); `getItemDict` now builds the same dict and `svc.getItem` answers it,
while the engine-side seams (`actorServices.getItem`, the store session's pricing `getItem`) keep the
live object — they stand in for C++ callers, not for scripts. The `Function`/`Spell` law
(`:9183–9221`) has one home beside the dict builder and is re-exported from `InventoryCommon.js` for
its two script-side callers. Since r2168 the script call sites read the dict as well, and
`PY_BINDINGS.CanUseItemType` frees the item it loads, as `:8967` does.

## One row is duplicated

`GetSprite` is registered twice in a row (`GUIScript.cpp:12954–12955`), both times
`METH_VARARGS`. That is a duplication in the table, not a second function: `PyMethodDef` lookup
takes the first match, and the port has one key. It is the reason `GemRBMethods` has 220 rows
and 219 names.

## What the port's table holds

`PY_BINDINGS` (`packages/engine/src/plugins/GUIScript/GUIScript.js:3164–5027`) is one frozen
object with 279 keys, and `installPythonBindings` (`:5022–5030`) copies every key onto the
facade `boot.js` builds (`guiScriptSvc()`; the host never builds one — see below). The values come in three shapes, and the shape decides how the call is made:

| Value                               | Entries | At call time                                                      |
| ----------------------------------- | ------: | ----------------------------------------------------------------- |
| inline arrow `(gs, …) => …`         |     175 | `impl(svc, ...args)` — the facade is the first argument           |
| bare reference `Name: someFunction` |      39 | same, through the referenced exported function of the same module |
| string `Name: "seamName"`           |      65 | `callAlias` resolves `svc["seamName"]` per call (`:5021–5034`)    |

The string form exists because the facade is assembled elsewhere, not by this module: `boot.js`
builds it (`guiScriptSvc()`, wrapped by `installPythonBindings` at `boot/gui-script-module.js:87`) and the host
may add hook keys only inside `guiHooks.windowServices`. The seam is
looked up when the script calls, and a facade without it logs
`ERROR … the facade has no '…' seam; the call does nothing` rather than becoming a silent no-op
(`:5021–5034`, mirroring upstream's `Missing function: {} from {}` at
`GUIScript.cpp:13441–13445`).

**The surface is also pinned from the data side** (`guiscript-bindings-census.test.js`, r2122): a
host-less boot's facade resolves **all 65 aliases** to real functions, and the **223 distinct
`svc.<Name>` members** the 150 ported GUI scripts read all exist on it (measured 2026-12-19, 0
missing in either direction). That is the FA-39/FA-40 class — an alias whose seam does not exist, or
a script reading a member the facade never built — caught statically instead of when the window opens.
A doc comment that names a binding is not a call, so the scan strips comments first.

Both halves of that law are pinned by
[the runtime law](../../test/interface/guiscript-bindings.runtime.test.js), which is the
half the name-set test cannot see: the install is one pass that returns the same facade, a
function entry is called with the facade first (so `GetSelectedSize()` reads
`gs.game.selected`), an alias resolves its seam on every call (a seam installed _after_
`installPythonBindings` still answers, and a replaced one answers differently), each call
forwards its arguments unchanged with `this` bound to the facade, and the missing-seam case
emits exactly one `ERROR` naming both the binding and the seam before returning `undefined`.

## Check it

```sh
npm run mem:guard -- --label docs-interface --limit 2G -- node --max-old-space-size=1024 --test --import ./packages/test-kit/src/env.js --import ./packages/test-kit/src/memory-probe.js --import ./packages/test-kit/src/assert-bounds.js packages/engine-docs/test/interface/guiscript-bindings.test.js packages/engine-docs/test/interface/guiscript-bindings.runtime.test.js
```

The test parses both oracle tables from the closing `};`, so a moved table still parses; it
asserts the row and distinct-name counts, the duplicate pair, and the name equality in **both**
directions with the two failures reported separately (`missing` — registered upstream, absent
here; `extra` — a key upstream never registers). It also pins the arity table's view below.

## The arity question

A binding's argument count is a separate law with its own gate: a `svc.<Name>(…)` call site may
not pass more arguments than the binding declares, and the gate that enforces it — together with
its blind spots — is [the script-call arity gate](../../test/README.md#the-script-call-arity-gate).
This page does not restate it; it records only how much of _this_ table that gate can see.

## The arity gate's coverage: 276 of 279

`bindingArities` (`scripts/check-script-call-arity.mjs`) reads all three shapes above: the 175
inline arrows directly, the 39 bare references by following the identifier to its
`export function`, and the 65 aliases through the facade member they name — so **276 of the 279**
names carry an arity. The facade lookup also yields 117 camelCase seams, which is what lets the
gate judge the call sites written in the port's own spelling (`svc.getString(…)`) as well as the
upstream one (`svc.GetString(…)`): both land on the same function, `callAlias` forwarding the
arguments unchanged.

Three bindings still have no arity, and the gate says so by name on every run: `DeleteSaveGame`,
`LoadMusicPL`, `SaveGame` alias seams written
`guiHooks.windowServices?.<seam> ?? <fallback>`. The host may install its own function with its
own signature, so the fallback's parameter list is not the answer — reading it would be a guess.
`SaveConfig` left the set in r2152 (RV58-2): the engine owns the binding (`guiSaveConfig`, which
refreshes the actor config first) and the host only hands in its writer, so the facade member is
an ordinary zero-argument arrow.
A further 28 facade members cannot be read either (a `host` chain, a `property` read such as
`cache.peekBamFactory`, an `opaque` factory value, an imported value that is not a function, or a
non-function target); each is listed with its reason in the gate's `UNDECIDED_SEAMS` and printed,
and the run **fails** if that set changes in either direction, so the allowlist cannot rot.

What the gate fails on, then, is not a count but a promise: a call site whose name is neither a
binding nor a facade seam (resolution floor **100%**, measured — 1265 sites, 0 unknown), a call
passing more arguments than its binding declares, a binding or seam silently losing its arity, or
a known gap changing shape. Seven call sites are counted but not judged (`DeleteSaveGame`,
`loadMusicPL`, `saveGame` — the host-overridable names). No call site is over its arity today:
`KNOWN_OVERFLOWS` is empty, and the run fails if the measurement and that table ever disagree, so
neither a new overflow nor a silent fix can pass. It is empty because the two seams it used to
name now honour their second argument — `loadTable: (name, silent = true)` and
`getSpell: (ref, silent = true)` in `boot/gui-script-services.js:886` — and because the third "overflow" was
never one: the `svc.loadTable(name, silent)` at `GUIScripts/CommonTables.js:5` sits inside a
comment, and the scanner now blanks comments before it looks for calls.
The test pins the split (175 / 39 / 65, 276 with an arity, the three host-overridable names) so a
number cannot drift silently. `SoftEndPL` moved from an inline no-op arrow to the `softEndPL`
seam in r2091 (found-issues M2), which is one arrow fewer and one alias more.

A module may also lift a binding out of the facade (`const { getString } = svc;`,
`GUIScripts/GUISTORE.js:565`, `:787`) and call it unqualified, where a scanner reading only
`svc.<Name>(…)` sees nothing. Those sites are **judged now**, under a deliberately narrow rule: a
name counts only when this file destructures it from `svc`, the facade or the binding table answers
its member, and the file declares no `function`/`const`/`let`/`var` of that spelling — a local
declaration shadows the lift, and the gate prints such a name as `(shadowed)` instead of guessing.
Today that is 59 sites in 4 files (`GUISTORE.js` 50, `LUProfsSelection.js` 5, `DualClass.js` 3,
`ActionsWindow.js` 1), all 59 judged, none unjudged; a name that is destructured but never called
(`gs`, `game`) is not a site and is not printed as a gap. A call inside `//` or `/* */` is not a
call either: `stripComments` blanks comments and keeps the line numbers, which is how an
overflow at `CommonTables.js:5` turned out to be prose.

The rule's edges are worth knowing, because each one errs toward _unjudged_, never toward a false
overflow: an alias of a lifted name (`const f = getString; f(a, b)`) is not followed; only the
literal `svc` is a source, so `const { x } = someOtherSvc;` is out of scope; and shadowing is
decided per file, so one declaration of a name leaves every call of it in that file unjudged and
printed as `(shadowed)`. No file in the tree shadows a name it lifts today — the shadow test is
defensive, and only the gate's own unit test exercises it.

## `ApplySpell`: the binding and the service have different argument orders

`GemRB.ApplySpell (globalID, spell[, casterID])` (`GUIScript.cpp:11320–11342`) resolves both ids and
then calls `core->ApplySpell (spell, target, caster, level)` (`Interface.cpp:3646–3658`), which returns
nothing. The port's service `gs.applySpell` is the second function and takes the second order.

Until round 105 boot supplied it in the first order. Each call then looked for a spell named after the
actor object, so no script's `ApplySpell` did anything in the game: temple cures, class abilities
gained on level-up, high-level abilities, the Slayer change and IWD2 feats (APPLY-7). The binding's
tests used a mock with the right order. `packages/host/test/hud-entergame.test.js` now buys Raise Dead through
the booted engine. In the same round every other `gs.*` call of the table, and every alias a script
calls, was compared with its definition in `boot.js`; the orders agree.
