# Audit — `core/GameScript/GameScript.cpp` (plan §4 item 1.3)

Round r1773. The census reports `GameScript.js` at **19.1 %** depth with **14 unresolved**
functions (`npm run port:depth -- --all`, report `grb-tmp/port-depth/core__GameScript__GameScript.md`).
The ledger note says "only the debug dumps and `CleanupIEScript` remain" — this read tests that
claim against the oracle, row by row.

Oracle: `_blobs_/gemrb-master/gemrb/core/GameScript/GameScript.cpp` (2405 LOC, 36 functions).
Port: `packages/engine/src/core/GameScript/GameScript.js` plus the module's 18 siblings
(`ScriptTables.js` owns the symbol-table setup).

## 1. Row-by-row disposition of the 14 unresolved functions

The setup family is **not missing**: it lives in `ScriptTables.js`, merged into four generic
factories the port introduced in place of upstream's three near-identical per-kind loops. That is a
recorded consolidation (the loops differ only in table, handler type and log word), and each
factory carries the upstream span in its doc comment.

| upstream function             | span                 | where the behaviour lives in the port                                              | disposition                                                                                            |
| ----------------------------- | -------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `SetupTriggers`               | 1383–1446            | `ScriptTables.js:107` `createOpcodeTable`, called with `"trigger"` (`:293`)        | folded — same two-pass missing/retry loop, `printFunction` messages inlined                            |
| `SetupActions`                | 1448–1501            | `ScriptTables.js:107`, `"action"` (`:306`)                                         | folded                                                                                                 |
| `SetupObjects`                | 1503–1553            | `ScriptTables.js:107`, `"object"` (`:323`), reversed table order (`:117`)          | folded                                                                                                 |
| `SetupOverrideTriggers`       | 1590–1635            | `ScriptTables.js:160` `applyOverrides`                                             | folded — includes `NextTriggerObjectID` discovery (`:172–177`) and the add-symbol-if-new rule (`:183`) |
| `SetupOverrideActions`        | 1555–1588            | `ScriptTables.js:160` `applyOverrides`                                             | folded — flag comparison narrowed to `AF_FILE_MASK` (`:187`), as upstream                              |
| `LoadActionFlags`             | 1341–1370            | `ScriptTables.js:330` `loadActionFlags` closure inside `initializeIEScript`        | folded — a factory-local helper; the census cannot see it (see §2)                                     |
| `SetupSavedTriggers`          | 1637–1664            | `ScriptTables.js:199` `applyFlags` + `:345` (`svtriobj`)                           | folded                                                                                                 |
| `InitializeObjectIDS`         | 1666–1696            | `ScriptTables.js:215` `readObjectLayouts`                                          | folded — includes the `OBJECT_IDS_COUNT`/`MAX_OBJECT_NESTING` bounds and `FindIdentifier`'s warning    |
| `InitializeDialogObjectIDS`   | 1701–1734            | `ScriptTables.js:232–243`                                                          | folded — `DIALOG_IDS_COUNT`/`DIALOG_IDS_ORDER`                                                         |
| `FindIdentifier`              | 1300–1311            | `ScriptTables.js:245–250` (`idTargets` map with the same warning)                  | folded                                                                                                 |
| `CheckSynonym`                | 1373–1381            | `ScriptTables.js:148–151` (function-identity lookup → "is a synonym of")           | folded                                                                                                 |
| `CheckDeadException`          | 2223–2232            | `GameScript.js:544–553`, inline in `executeAction` with the cite                   | folded — same three clauses (`ST_ACTOR`, `STATE_DEAD`, `!AF_INSTANT`)                                  |
| `printFunction` (2 overloads) | 1323–1331, 1333–1339 | `ScriptTables.js` message strings (`:125`, `:134`, `:151`, `:153`, `:189`, `:334`) | **partially faithful** — see §3                                                                        |
| `CleanupIEScript`             | 1314–1321            | none                                                                               | **no JS equivalent by construction** — see §4                                                          |

## 2. Why the census cannot see the fold (tool finding D-2)

`initializeIEScript` builds everything inside one exported factory; `loadActionFlags`,
`loadActionFlags`'s caller and `nextTriggerObjectID` are closures. The census's JS index is
module-scope `const` + class methods (`scanJsFunctions`), and its relocation layer (`fallbackScans`)
searches _other files that define the name_ — `ScriptTables.js` does not define `SetupTriggers`, so
nothing matches. A nested-declaration pass was prototyped and measured: **0 rows changed across all
56 censused files**, because relocation still needs the name to appear. Reverted rather than kept as
dead machinery.

The mechanism that already expresses this shape is `FOLDED` (`scripts/port-resolve.mjs:52`), whose
entries name where the behaviour lives and why. Its doc requires a reason, so the setup family is
recorded there in this round — that is the honest disposition, and it makes the rows auditable
instead of "unresolved".

## 3. `printFunction` — one real fidelity gap

Upstream formats the symbol with `fmt::format("{} {:*^{}}", value, str, len)` where `len` is the
index of `(`: the `:*^len` spec **truncates** the name at its parameter list. The port prints the
full IDS symbol including `(I:*)`-style suffixes in every diagnostic. That is console-output
fidelity only (rule 10's "same log line"), so it is fixed in this round:

- the five setup diagnostics that use `printFunction` truncate the symbol at `(`;
- the too-high errors keep the full name (upstream prints `name` there, not `printFunction`).

A second, independent gap in the same family: upstream's `SetupOverrideTriggers` builds
"Couldn't assign function to override trigger: …" and **never logs it** (a bare `continue` at
:1612–1615). The port swallows the same case silently. Rule 12 forbids a silent refusal, so the port
logs it as a marked port addition (`ScriptTables.js`, `applyOverrides`), keeping upstream's message
text.

## 4. `CleanupIEScript` — disposition

Upstream registers it with `PluginMgr::RegisterCleanup` (`:1738`) to drop five **process-global**
`PluginHolder` tables at plugin unload. The port has no process-global tables: `initializeIEScript`
returns the tables to its caller and the garbage collector owns their lifetime. There is nothing to
free and no unload hook to register, so a `cleanupIEScript()` that only logged would be noise. The
fold is recorded in `FOLDED` with this reason; if the port ever gains module-level caches, the entry
must be replaced by a real teardown.

## 5. What actually remains for item 1.3

After this round: nothing in the file's own body. The remaining depth gap is structural — the setup
family is counted as folded (not measured), and the file's real 19.1 % is mostly upstream's 36
table-registration bodies against a port that builds them generically. The plan's item 1.3 can be
closed once the diagnostics are pinned (this round's tests).

Pins: `packages/engine/test/script-tables.test.js` (9 tests — `printFunction` truncation, the three setup diagnostic texts, and the override-with-no-link log).
