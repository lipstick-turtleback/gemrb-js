# Universality and architecture — supporting report, universal-engine review 2026-12-14

## Scope and method

**Scope (owned):** the seams, not the subsystems. Game dispatch mechanism, rule-15
hard-coding, rules 4/14 purity, rule 12 silence, rule 21 bounds, ledger claim
truthfulness, test architecture, the static gates, and the universal-IE gap list.
Individual opcode / renderer / CHU semantics are the other five reviewers' — I did not
re-derive them.

**Method (docs → code → oracle):**

1. Read the claiming docs first: `mechanics/runtime/game-features.md`, `game-profiles.md`,
   `configuration.md`, `logging.md`, `overview.md`, `reference-sources.md`,
   `port-status.md` (generated), `found-issues.md`, `verification/lessons-learned.md`,
   `plans/boot-plan.md`, `remaining-parts-plan.md`, `decisions.md`, `AGENTS.md`.
2. Enumerated every dispatch site mechanically (`grep`/`node` scans over
   `packages/engine/src`): `GFFlags.*` (per-file counts), `GameCheck.*` (per-function counts),
   `GAMVersion|CREVersion|AREVersion`, literal game-type strings, `.2da`/resource literals,
   `<type>: Object.freeze` tables in `boot.js`.
3. Built a per-game-type coverage **matrix** by probing the real exported functions
   (`loadGemRBINI`, `UNHARDCODED_BY_TYPE`, `OVERRIDE_BY_TYPE`, `resolveGuiScriptModule`,
   `GameCheck.isAnyEE`) rather than reading tables by eye — results in §Q1 below.
4. Verified each suspected finding against the actual code and the oracle before writing it;
   three candidate findings were **dropped after checking** (listed in "Unverified / needs
   data" as disproven-by-inspection, with the check).
5. Ran the cheap static gates and cheap `node -e` file probes only. No `npm test`,
   `npm run check`, `npm run build:web`. Repo is read-only; the only file written is this one.

**Gates (all green, run individually, exit 0 each):**

| gate                                  | result                                                               |
| ------------------------------------- | -------------------------------------------------------------------- |
| `node scripts/engine-purity.mjs`      | `0 error(s), 0 host-vocabulary warning(s) in 520 engine files`       |
| `node scripts/check-loop-bounds.mjs`  | `21 unbounded-looking loop(s) in 566 files, 0 without a bound: line` |
| `node scripts/check-refusal-logs.mjs` | `37 return GEM_ERROR site(s) in 498 files, 0 unlogged`               |
| `node scripts/check-oracle-cites.mjs` | `22 806 cite(s) … 0 off their definition … no stale cites`           |
| `node scripts/check-found-issues.mjs` | `0 problem(s) — live 22 rows (13 open, 0 fixed), archive 1 550 rows` |

### Where each numbered question is answered

| Q                                                                      | answer lives in                                                                                                                                 |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. game dispatch sites / mechanism / what breaks for IWD2:EE + PST:EE  | `## Q1` (inventory table + the probed matrix + the six concrete breaks), then **UE-UA-1**                                                       |
| 2. rule-15 BG2-only constants in `core/**` + `plugins/**`              | "Verified clean" bullet _rule 15_, **UE-UA-1**, **UE-UA-6**                                                                                     |
| 3. rule 4/14 purity, path:line for any leak                            | "Verified clean" bullet _rule 4/14_, **UE-UA-10** (gate precision only)                                                                         |
| 4. rule-12 silent failures, worst clusters                             | "Verified clean" bullet _rule 12_ (6 catches, all sound), **UE-UA-5** (10 silent feature defaults), **UE-UA-1** item 5 (`engine_mode` fallback) |
| 5. rule-21 bounds: caches, listeners, recursion                        | "Verified clean" bullets _rule 21 — caches_ and _rule 21 — loops_                                                                               |
| 6. ledger claim truthfulness (15-20 rows)                              | **UE-UA-7**, plus the 16-row "Verified clean" bullet _Spot-checked "verified" rows that hold up_ and the 4 dropped candidates                   |
| 7. test architecture (vacuous / re-implementing / skipped / boot path) | **UE-UA-4**, "Verified clean" bullet _Test hygiene_                                                                                             |
| 8. static gate results                                                 | the gate table above                                                                                                                            |
| 9. universal-engine gap list, prioritized                              | `## Recommended fix order` (and the "what must exist" column of **UE-UA-1**/`## Q1`)                                                            |

---

## Q1 — Game dispatch: every place that branches on game type / version / feature

The mechanism is **GemRB's, not ad-hoc**. There is no "BG2 fork" switch anywhere in
`core/**` or `plugins/**`. Concretely:

| mechanism                   | upstream counterpart                                                                                                                                                       | port location                                                                                                                                                                                                                                 | scale                                                                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Feature flags               | `includes/globals.h:35–131` `GFFlags` enum + `Interface::HasFeature` (`Interface.cpp:1397–1400`) + `unhardcoded/<type>/gemrb.ini` `game_flags` (`Interface.cpp:1402–1584`) | `core/globals.js:25–118`, `core/Interface.js:3008–3029` (`setGameFeatures`/`hasFeature`/`clearFeature`), `boot.js:2444–2468`                                                                                                                  | 91 flags, **234** `GFFlags.*` uses across 38 core/plugin files                                                                                     |
| Game-family predicates      | `GUIScripts/GameCheck.py`                                                                                                                                                  | `GUIScripts/GameCheck.js` (isPST/isPSTEE/isIWD/isIWD1/isIWD2/isHOW/isBG1/isBG1OrEE/isBG2/isBG2OrEE/isBG2EE/isBGEE/isAnyEE/isIWDEE/isBGT/isTOB/hasHOW/hasTOB/…)                                                                                | **~430** call sites in `GUIScripts/**`, `plugins/GUIScript/**`, `boot.js`; `plugins/GUIScript/GUIScript.js` itself uses the predicates **0** times |
| Save/format versions        | `includes/versions.h` (`GAMVersion`/`CREVersion`/`AREVersion`)                                                                                                             | `core/versions.js`; branches at `Actor.js` (12), `GAMImporter.js` (46), `CREImporter.js` (6), `AREImporter.js:796`, `Map.js:354`, `Game.js:235`, `StatTriggerLinks.js:2732–2734`                                                              | matches upstream's own `game->version == GAMVersion::IWD2` idiom                                                                                   |
| Type-indexed engine tables  | `gamedata->AddSource(unhardcoded/<GameType>)` + `GetResourceStream("gemrb")` (`Interface.cpp:418–428, 1499`)                                                               | `core/Resources/game-sources.js:225–288` (`OVERRIDE_BY_TYPE`, `UNHARDCODED_BY_TYPE`), `boot.js:2418–2438` (`GEMRB_INI_BY_TYPE`), `boot.js:2414–2417` (`GUI_ART_SCALE_BY_TYPE`), `boot.js:2391–2392` (`createAnimationRateLookup`, iwdee-only) | 9–12 keys each                                                                                                                                     |
| Per-game GUI script overlay | `GUIScript.cpp:13220–13232` (`sys.path` + how→iwd, bg2ee/bgee→bg2 alias)                                                                                                   | `boot.js:700–705` (`GUI_SCRIPT_GAME_DIR`), `boot.js:713–916` (`GAME_SCRIPT_MODULES`), `boot.js:943–945` (`resolveGuiScriptModule`)                                                                                                            | 2 overlays (iwd2, pst)                                                                                                                             |
| Autodetect                  | `GUIScript.cpp:13256–13283` walks `GUIScripts/*/Autodetect.py`                                                                                                             | `boot.js:910–916` (`AUTODETECT_MODULES`), `GUIScripts/Autodetect.js`, `GUIScripts/iwd2/Autodetect.js`, `GUIScripts/pst/…`                                                                                                                     | 3 of upstream's 7 modules                                                                                                                          |

Only **three** literal game-type comparisons exist in `core/**`+`plugins/**`
(`game-sources.js:181,187,188`; `InterfaceConfig.js:264,269` demo; `GAMImporter.js:492,676`
`extended: "iwd2"` which is a GAM-record tag, not a type test). That is a good result and
should be stated as verified clean.

**The matrix that matters** (probed from the real exports, not read by eye):

| type       | `GEMRB_INI_BY_TYPE`        | `UNHARDCODED_BY_TYPE` | `OVERRIDE_BY_TYPE` | GUI script set              | `isAnyEE` |
| ---------- | -------------------------- | --------------------- | ------------------ | --------------------------- | --------- |
| bg1        | own                        | own                   | own                | bg2 (upstream: `bg1/`)      | –         |
| bg2        | own                        | own                   | own                | bg2                         | –         |
| bg2ee      | own                        | own                   | own                | bg2 (upstream alias)        | Y         |
| bgee       | own                        | own                   | own                | bg2 (upstream alias)        | Y         |
| iwd        | own                        | own                   | own                | **bg2** (upstream: `iwd/`)  | –         |
| how        | own                        | own                   | own                | **bg2** (upstream: `iwd/`)  | –         |
| iwdee      | own                        | own                   | own                | bg2 (port extension, r2275) | Y         |
| iwd2       | own                        | own                   | own                | own                         | –         |
| **iwd2ee** | **bg2 fallback + warning** | **– none –**          | **– none –**       | **bg2**                     | –         |
| pst        | own                        | own                   | own                | own                         | –         |
| **pstee**  | **bg2 fallback + warning** | **– none –**          | **– none –**       | **bg2**                     | **Y**     |
| demo       | bg2 fallback + warning     | –                     | –                  | bg2                         | –         |

Measured: `resolveGuiScriptModule("iwd2ee","Start")` and `("pstee","Start")` return the
**same module object** as `("bg2","Start")` (`onLoad, runStart2, runStartBG1EE`), while
`iwd2`/`pst` get their own (`getQuickLoadSlot,…` / `NewLifePress,…`).

### What breaks for IWD2:EE and PST:EE today, concretely

1. **`core/Resources/game-sources.js:225–288`** — `OVERRIDE_BY_TYPE` and
   `UNHARDCODED_BY_TYPE` have no `iwd2ee`/`pstee` key. Upstream ships no such directories
   either (`_blobs_/gemrb-master/gemrb/unhardcoded/` = bg1 bg2 bg2ee bgee how iwd iwd2 pst
   shared), so the mounts fall back to **`unhardcoded/shared` only** — no `gemrb.ini`, no
   `clssplab.2da`, no `effects.ids`, no `itemtype.2da`, no `lightb.pro`, no
   `k_m_*.2da`, and **none of PST's 304 files** (`RESDATA.INI`, `BEAST.INI`,
   `beasts.2da`, `quests.ini`, `VAR.VAR`, `mpal256.bmp`, …).
2. **`boot.js:2418–2438` `GEMRB_INI_BY_TYPE`** has no `iwd2ee`/`pstee` key, so both take
   **BG2's gemrb.ini** after a single `WARNING`. Measured with the real loader:
   `pst` → 32 features, `iwd2` → 43, `bg2ee` → 31, **`pstee` → 31 (== bg2ee's set exactly)**,
   **`iwd2ee` → 29 (== bg2's set exactly)**. So PST:EE loses `HAS_KAPUTZ`,
   `PST_STATE_FLAGS`, `NO_BIOGRAPHY`, `DIALOGUE_SCROLLS`, `ONSCREEN_TEXT`, `SAVE_FOR_HALF`,
   `RESDATA_INI`, `HAS_FEASTS_INI`, `AUTOMAP_INI`; IWD2:EE loses `HAS_SPELLLIST`,
   `LEVELSLOT_PER_CLASS`, `RULES_3ED`, `HAS_PARTY_INI`, `SOUNDFOLDERS`, `KNOW_WORLD`,
   `CHARNAMEISGABBER`, `HAS_WEAPON_SETS`.
3. **`boot.js:700–705` `GUI_SCRIPT_GAME_DIR`** has no `iwd2ee: "iwd2"` / `pstee: "pst"`
   alias, so both load **BG2's windows** (probe above): BG2's `Start` (campaign chooser +
   `oldgame`/`PlayMode`), BG2's `GUIREC`, `GUIMG`, `GUIPR`, `GUIJRNL` (chapters/sections
   where PST has quests+beasts), `GUIMA`. Upstream behaves the same way for an unknown
   type (`GUIScript.cpp:13229–13231` `else PathJoin(path, GameType)` → nonexistent dir →
   generic), so this is an inherited gap, not a port regression — but it _is_ the concrete
   blocker for both named targets.
4. **`GUIScripts/GameCheck.js:36–38,57–59,98–107`** — `isPST()` matches `"pst"` only
   (`:36–37`), `isIWD2()` matches `"iwd2"` only (`:57–58`), `isAnyEE()` (`:103–107`) covers
   bg2ee/bgee/pstee but not `iwd2ee`.
   So an IWD2:EE type is `isIWD2() === false` (every IWD2 branch silently drops) while a
   PST:EE type is `isAnyEE() === true` but `isPSTEE() === true` and `isPST() === false` —
   the GUI layer treats it as EE and no rules layer treats it as PST.
5. **`core/Resources/game-sources.js:186–188`** — `readEngineMode` maps `0→bgee`,
   `2→iwdee`, **everything else → `bg2ee`, with no log**. A PST:EE install (whose
   `engine.lua` would carry the next `engine_mode`) is therefore classified BG2:EE:
   wrong mounts, wrong `gemrb.ini`, `HasEEEffects` instead of PST features, and
   `textEncodingLabelFor` still says UTF-8 (fine) but every PST-specific ruleset is off.
6. **`boot.js:2414–2417` `GUI_ART_SCALE_BY_TYPE`** and **`boot.js:2391–2392`** are
   `iwdee`-only port additions sitting in `boot.js` rather than in
   `data/unhardcoded/iwdee*`; they are the template a third EE type would have to copy.

**Also verified:** classic `iwd`/`how` get their own engine rules (49 of 112 `gemrb.ini`
keys differ from bg2's) but **BG2's windows**, because `GUI_SCRIPT_GAME_DIR.how = "iwd"`
(`boot.js:701`) names an overlay key that does not exist in `GAME_SCRIPT_MODULES`
(`boot.js:713–916` holds only `iwd2` and `pst`). The alias is decorative. The plan declares
this deferred (`remaining-parts-plan.md:1927` "The 50 deferred GUIScripts files (bg1 24,
iwd 9, demo 15, test 2)"; §12 "Phase 9 (optional)"), so it is a _known scope_ gap — the
finding is that the mechanism reads as wired when it is not.

---

## Findings

| id       | severity | subsystem · port location                                                                                                                                                                                                                                                                                                 | oracle cite                                                                                                                    | finding                                                                                                                                                                                                                                                                                                                                   | evidence                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-UA-1  | P2       | game dispatch · `packages/engine/src/boot.js:700–705`, `:713–916`, `:2418–2438`; `packages/engine/src/core/Resources/game-sources.js:225–288`, `:186–188`; `packages/engine/src/GUIScripts/GameCheck.js:36–38,57–59,98–107`                                                                                               | `core/Interface.cpp:418–428,1497–1503`; `plugins/GUIScript/GUIScript.cpp:13220–13232`; `GUIScripts/GameCheck.py:15–52`         | `iwd2ee` and `pstee` — two of the three named parity targets — have no entry in any of the four type-indexed tables or in the GUI-script alias table, so both resolve to BG2's engine rules _and_ BG2's windows; `engine_mode` maps any unrecognised EE value to `bg2ee` with no log                                                      | matrix probe (below) + `loadGemRBINI`/`loadGemRBFeatures` probe: `pstee`→31 features (bg2ee's set), `iwd2ee`→29 (bg2's set), `pst`→32, `iwd2`→43; `resolveGuiScriptModule('pstee','Start') === resolveGuiScriptModule('bg2','Start')`                                                                                                                                                                                       |
| UE-UA-2  | P2       | game detection · `packages/engine/src/core/Resources/game-sources.js:162–188`; `packages/engine/src/boot.js:910–916`, `:929–930`, `:2809`; `packages/engine/src/GUIScripts/AutodetectCommon.js:71–88`                                                                                                                     | `plugins/GUIScript/GUIScript.cpp:13205–13218,13256–13283`; `GUIScripts/AutodetectCommon.py:9–34`; bg1/iwd/demo `Autodetect.py` | `GameType=auto` is structurally inert: detection runs _before_ `initializeSearchPath` and the injected facade has no `HasResource`, so `CheckFiles`' BIF fallback can never succeed; 4 of upstream's 7 Autodetect modules are unported, so classic BG1/IWD/HoW fall through to `"bg2"`                                                    | `boot.js:929` `hintFace = { AddGameTypeHint }` only; `AutodetectCommon.js:79` requires `svc.HasResource`; `createGameSources` sets `settings.GameType` before `initializeSearchPath` (`game-sources.js:322` vs `:340`); upstream calls `Autodetect()` after the search path (`Interface.cpp:328–401` then `GUIScript.cpp:13217`)                                                                                            |
| UE-UA-3  | P2       | game setup load · `packages/engine/src/boot.js:2444–2468`, `:2872–2880`                                                                                                                                                                                                                                                   | `core/Interface.cpp:1497–1503` (`gamedata->GetResourceStream("gemrb", IE_INI_CLASS_ID)`)                                       | `loadGemRBINI` reads a static JS map instead of the mounted search path, so a `gemrb.ini` a mod installs in `<GamePath>/override/` (which upstream resolves first: `CachePath` → override dirs → `unhardcoded/<type>`) has no effect, and a type absent from the map silently takes BG2's whole profile                                   | `initializeSearchPath` mounts `addGameOverrides` above `unhardcoded` (`Interface.js:2580–2586`), so the resref is reachable; `loadGemRBINI(gameType)` never touches `rm`; the comment's stated reason ("our search path mounts bg2ee's set first for every game") is the deviation `game-sources.js:16–21` says r1693 **removed**                                                                                           |
| UE-UA-4  | P2       | test architecture · `packages/engine/test/boot.test.js` + 319 other `bootEngine({…})` call sites                                                                                                                                                                                                                          | n/a (rule 8 + rule 15)                                                                                                         | The full-engine boot path is pinned for **BG2:EE only**: of 320 `bootEngine(...)` invocations, 36 pass `gameType:"bg2ee"`, 2 `"bg2"`, 1 `"iwdee"`, 1 `"iwd3"` (the unknown-type control) and **0** pass `iwd2`, `pst`, `pstee`, `iwd2ee`, `bg1`, `iwd`, `how`, `demo` or `bgee`. The single non-BG2 boot test skips without local EE data | `grep -c bootEngine(` = 320; `grep -oE 'gameType: "[a-z0-9]+"'` over `-A3` context = `bg2ee 36 / bg2 2 / iwdee 1 / iwd3 1`; `r2306-iwdee-movement.test.js:41` gates on `GRB_TEST_EE !== "1"`; `wave18-s6-iwd2-book-masks.test.js:42–56` boots **BG2:EE** and then calls `Spellbook.releaseMemory()` + `initializeSpellbook(f => f === HAS_SPELLLIST)` by hand to fake IWD2                                                  |
| UE-UA-5  | P3       | feature-flag plumbing · 10 sites `hasFeature ?? (() => false)`: `core/Interface.js:3505`, `core/TileOverlay.js:32`, `core/Store.js:208,321`, `core/Spellbook.js:190`, `core/WorldMap.js:137`, `core/Scriptable/Scriptable.js:289`, `plugins/AREImporter/AREImporter.js:337,623`, `plugins/CREImporter/CREImporter.js:755` | `Interface.cpp:1397–1400` (`HasFeature` reads a global, it can never be unset)                                                 | Every one of these seams silently degrades the whole game-flags mechanism to "classic base ruleset" when a caller forgets to thread `hasFeature`, and nothing logs it; the canonical store (`Interface.js:3027`) is never used as the default                                                                                             | 10 exact `hasFeature ?? (() => false)` matches + 2 more in `AREImporter` chains; `Interface.hasFeature(flag)` is exported and could be the fallback                                                                                                                                                                                                                                                                         |
| UE-UA-6  | P3       | per-game dispatch surface · `boot.js` (8 849 lines / 411 KB) hosts `AUTODETECT_MODULES:910`, `GUI_SCRIPT_GAME_DIR:700`, `GAME_SCRIPT_MODULES:713`, `GUI_ART_SCALE_BY_TYPE:2414`, `GEMRB_INI_BY_TYPE:2418`, `createAnimationRateLookup:2391`; `game-sources.js:225,262`; `GameCheck.js:36–120`                             | `Interface.cpp:418–428,1499`; `GUIScript.cpp:13220–13283`                                                                      | There is no single registry for "what is a game type": adding one needs coordinated edits in **five** unrelated literals in an 8 849-line file that is not the port of any GemRB module, plus two in `core/`, plus `GameCheck`. No gate asserts the tables agree — `pstee` exists in 1 of 6 and `iwdee` in 4 of 6                         | The matrix in §Q1 was produced by probing the exports because no such assertion exists; `check-manifest-test-refs`/`check-config-defaults` cover the ledger and `CoreSettings`, not these tables                                                                                                                                                                                                                            |
| UE-UA-7  | P4       | ledger · `port-manifest.done.json` `files` (status `verified`)                                                                                                                                                                                                                                                            | rule 7/8 vocabulary in `port-status.md:33` ("`verified` … ported + unit tests pinning the law")                                | 5 rows are `verified` with `tests: []`, and 2 more are `verified` while their own note admits an unfinished limb                                                                                                                                                                                                                          | `core/GUI/Label.h`, `core/GUI/TextSystem/TextContainer.h`, `plugins/ACMReader/ACMReader.cpp`, `plugins/BMPWriter/BMPWriter.h`, `plugins/PNGImporter/PNGImporter.cpp` have no test; `core/Plugin.h` note: "ImporterBase stays in ResourceMgr.js (stream limb deferred)"; `core/Logging/Loggers/Stdio.cpp` note: "ANSI simplified"                                                                                            |
| UE-UA-8  | P4       | stale dispatch docs · `core/Resources/game-sources.js:151–157`; `boot.js:2872–2876`                                                                                                                                                                                                                                       | `GUIScript.cpp:13256–13283`; `Interface.cpp:1497–1503`                                                                         | Two comments on the dispatch surface state the opposite of the code, and one of them is the _recorded reason_ for a real deviation                                                                                                                                                                                                        | `game-sources.js:151–155` says "Upstream ships eight `GUIScripts/Autodetect*.py` modules … the port has no Autodetect module at all" — upstream ships **7** and the port ships 3 (`boot.js:910–916`, `GUIScripts/Autodetect.js`, `GUIScripts/iwd2/Autodetect.js`); `boot.js:2874–2876` blames "our search path mounts bg2ee's set first for every game (game-sources.js)", which `game-sources.js:16–21` says r1693 removed |
| UE-UA-9  | P4       | progress reporting · `docs/engine/port-status.md:9,20–28`; `port-manifest.json` `meta.oracleFiles: 492`                                                                                                                                                                                                                   | —                                                                                                                              | The headline "92.1% structural coverage" and "single source of truth" cover `core/` + `plugins/` + `includes/` only; `GUIScripts/` — 208 upstream `.py` files, **42 479 LOC** (port: 28 822 LOC across ~120 modules), i.e. the layer that holds _every_ per-game branch — is outside the denominator and has **zero** ledger rows         | `node walk` of `_blobs_/gemrb-master/gemrb/GUIScripts`: 208 `.py`, 0 present in `port-manifest*.json`; `find … \| xargs wc -l` = 42 479 vs 28 822                                                                                                                                                                                                                                                                           |
| UE-UA-10 | P4       | purity gate precision · `scripts/engine-purity.mjs:96–118` (`PROSE`)                                                                                                                                                                                                                                                      | rule 14                                                                                                                        | The gate's own header says engine source must not mention host APIs "not even in comments", but `PROSE` has no entry for `performance.`/`process.env`, which do appear in engine comments — so the gate reports "0 host-vocabulary warning(s)" while rule 14's letter is violated in 4 places                                             | `core/MoviePlayer.js:20,128` (`performance.now`), `core/Logging/MainLogger.js:363,608` (`process.env`); `FORBIDDEN` has `performance.`/`process.` but `PROSE` does not, and the scan applies `PROSE` to comments                                                                                                                                                                                                            |

### UE-UA-1 — `iwd2ee` and `pstee` have no game-type identity anywhere in the dispatch tables

**What upstream does.** `Interface::Interface` re-mounts `override/<GameType>`
(`Interface.cpp:419`) and `unhardcoded/<GameType>` (`:422`) after detection, then
`LoadGemRBINI` asks the resource manager for the `gemrb` resref (`:1499`) and applies all 91
`game_flags` from `[resources]` (`:1584–1591`). `GUIScript::Init` inserts
`GUIScripts/<GameType>` on `sys.path` with `how→iwd` and `bg2ee/bgee→bg2` aliases
(`:13222–13231`). GemRB's own man page lists the accepted values as
`auto|bg1|bg2|iwd|iwd2|how|pst` (`gemrb.6.in:99`); it ships **no** `unhardcoded/pstee` or
`unhardcoded/iwd2ee` directory.

**What the port does.** The port has _extended_ upstream's type vocabulary with `bgee`,
`bg2ee`, `iwdee` (documented port extensions, `decisions.md` r2275/r2276) — three new
types, each wired into all four tables. `pstee` and `iwd2ee` were not wired into any of
them: `GEMRB_INI_BY_TYPE` (`boot.js:2418–2438`), `UNHARDCODED_BY_TYPE`
(`game-sources.js:262–288`), `OVERRIDE_BY_TYPE` (`:225–259`) and `GUI_SCRIPT_GAME_DIR`
(`boot.js:700–705`) all lack the keys, and `GameCheck.isIWD2`/`isPST`
(`GameCheck.js:36–37,57–58`) compare against the classic spellings only. The
`engine.lua` heuristic that _is_ the port's detection mechanism maps every unrecognised
`engine_mode` to `bg2ee` with no log (`game-sources.js:186–188`).

**Impact.** A PST:EE install boots as BG2:EE: BG2's override/unhardcoded tables, BG2's 31
feature flags (measured), BG2's windows, and — via `HasEEEffects` — the EE GUI branches,
while every PST ruleset flag is off. `Kaputz`, `PST_STATE_FLAGS` (the PST stat-flag
packing), `NO_BIOGRAPHY`, `DIALOGUE_SCROLLS`, `RESDATA.INI`, `BEAST.INI`/`beasts.2da`,
`quests.ini` and `AUTOMAP.INI` are all unreachable, as is `unhardcoded/pst`'s 304-file set.
An IWD2:EE install boots as BG2:EE _and_ reports `isIWD2() === false`, so the ported IWD2
windows in `GUIScripts/iwd2/**` are dead code for it, and `HAS_SPELLLIST` /
`LEVELSLOT_PER_CLASS` / `RULES_3ED` are off. `pstee` additionally trips
`isAnyEE() === true` (`GameCheck.js:116–120`) so the GUI takes EE branches while the rules
take BG2's — the two layers disagree about which game is running. This is exactly the
failure mode rule 15 exists to prevent, one level below the `core/` code (the code is
generic; the _tables_ are incomplete).

**Suggested fix.** Treat the EE suffix as a _derived_ attribute, not a type, which is what
it is everywhere else in the engine (`textEncodingLabelFor` already does it:
`boot.js:1215` `slice(-2)==="ee"`). Then add the missing wiring in one place:
`GUI_SCRIPT_GAME_DIR` gains `pstee: "pst"`, `iwd2ee: "iwd2"`; `UNHARDCODED_BY_TYPE` /
`OVERRIDE_BY_TYPE` / `GEMRB_INI_BY_TYPE` gain the two keys pointing at the _base_ game's
set plus an EE patch layer (the `iwdee` composition in `data/unhardcoded/iwdee.js` +
`iwdee-patch.js` is the working template); `GameCheck`'s `isPST`/`isIWD2` accept the EE
spelling (or the alias in `GUI_SCRIPT_GAME_DIR` is the single normalisation point); and
`readEngineMode` logs the unrecognised value and names the type it fell back to.

**Pinning test idea.** One test per table, driven by a single exported
`GAME_TYPES` list, asserting the matrix above cell by cell (a missing key reddens), plus a
positive control: `loadGemRBINI("pstee")` must not equal `loadGemRBINI("bg2ee")` once the
profile exists. Today the matrix probe fails on 4 of 5 columns for both types.

---

### UE-UA-2 — `GameType=auto` cannot detect anything on a BIF install, and 4 of 7 Autodetect modules are missing

**What upstream does.** `GUIScript::Init` calls `Autodetect()` when
`config.GameType == "auto"` (`GUIScript.cpp:13216–13218`), which runs at a point where the
ResourceManager search path has already been built (`Interface.cpp:328–401` precedes the
GUI-script init at `:410–415`), and executes every `GUIScripts/<dir>/Autodetect.py`
(`:13264–13270`). Each module probes with `CheckFiles` (`AutodetectCommon.py:28–34`), which
first looks in the loose-file dictionary built from `os.listdir(GamePath)` +
`GamePath/data` (`:12–19`) and then falls back to `GemRB.HasResource` for resources that
live inside a BIF. Upstream ships **7** modules: `bg1`, `bg2`, `demo`, `iwd` (which also
emits `how`), `iwd2`, `pst`, `test`.

**What the port does.** `detectGameType` (`game-sources.js:162–188`) is called from
`createGameSources` at `:322`, i.e. _before_ `initializeSearchPath` at `:340`, and the
runner boot injects is `() => runAutodetect(config.GamePath ?? "")` (`boot.js:2809`), whose
facade is `hintFace = { AddGameTypeHint }` only (`boot.js:929`). `checkFiles`
(`AutodetectCommon.js:71–88`, fallback at `:79`) therefore has a dead `svc?.HasResource?.(…)` branch: the
first miss returns false. `AUTODETECT_MODULES` (`boot.js:910–916`) registers 3 of the 7 —
`bg2`, `iwd2`, `pst`; there is no `bg1`, no `iwd`/`how`, no `demo` port anywhere in
`GUIScripts/`.

**Impact.** On a stock install (all these resources inside BIFs) no module can ever fire, so
`auto` always falls through to the `engine.lua` heuristic and then to `"bg2"`
(`game-sources.js:181`). A classic BG1, IWD or HoW install is therefore typed **bg2**: it
receives `override/bg2` + `unhardcoded/bg2` + BG2's `gemrb.ini` (`StepTime` 566 where IWD
sets 637, `MaxFXOpcode` 317 vs 265, `HasEXPTABLE` 0 vs 1, `INIConfig` `baldur.ini` vs
`icewind.ini` — the exact 49-of-112-keys divergence `decisions.md:60` records for
`IWD-PROF-1`). Today's hosts do not pass `auto` (`contracts.js:74` documents
`"bg2" | "bg2ee"` and "unset = detect"), so this is latent rather than live — but `auto` is
the value GemRB's own man page documents (`gemrb.6.in:99`) and the port's contract exposes
it.

**Suggested fix.** Two changes, both cheap. (a) Move detection after
`initializeSearchPath`, or give the facade a `HasResource` backed by the freshly built
`ResourceManager` — the port already has that function (`existsSync` over `rm`), it is just
threaded too late. (b) Port `bg1/Autodetect.py` and `iwd/Autodetect.py` (both are ~20 lines
of `CheckFiles` + `AddGameTypeHint`, and `iwd`'s `files_how` branch gives `how` for free),
and add `demo/Autodetect.py`'s two-TTF probe; `bg2/Autodetect.js` is the template.

**Pinning test idea.** In `r2004-gametype-autodetect.test.js`, add a case with a filesystem
whose listing is empty but whose `HasResource` answers true for
`START.CHU`/`STARTPOS.2DA`/`STARTARE.2DA`/`EXPTABLE.2DA`/`MUSIC.2DA` and assert
`detectGameType(fs, {gameType:"auto"}, () => runAutodetect(path)) === "iwd"`; and a second
asserting `iwd` + `CHMB1A1.BAM` + `TRACKING.2DA` → `"how"`. Both redden today (the facade
has no `HasResource`, and the module does not exist).

---

### UE-UA-3 — `loadGemRBINI` bypasses the resource manager, so an override `gemrb.ini` is ignored

**What upstream does.** `Interface::LoadGemRBINI` (`Interface.cpp:1497–1503`) calls
`gamedata->GetResourceStream("gemrb", IE_INI_CLASS_ID)` and throws when there is no stream.
Because it goes through the search path, the resolution order is the full one:
`CachePath` → mod paths → `override/<GameType>` (`:419`) → `override/shared` →
`AddGameOverrides` (the install's own `override/`, `:353–354`) → `data/` → `chitin.key` →
`unhardcoded/<GameType>` (`:422`) → `unhardcoded/shared`. A player or mod who drops a
`gemrb.ini` into `<GamePath>/override/` therefore changes the engine's game flags, cursor
resources, `StepTime`, `MaxFXOpcode`, fonts — the whole `[resources]` block.

**What the port does.** `loadGemRBINI(gameType)` (`boot.js:2444–2468`) indexes the static
`GEMRB_INI_BY_TYPE` map and parses the vendored string; the `ResourceManager` is never
consulted. The call site (`boot.js:2872–2880`) even documents the reason as "our search
path mounts bg2ee's set first for every game (game-sources.js), which would hand the
classic demo EE's `HasEEEffects=1`" — a condition `game-sources.js:16–21` says r1693
removed ("removed the old deviation that mounted bg2ee, bg2 AND shared unhardcoded sets for
every install").

**Impact.** Three things. (1) The mod/override mechanism for `gemrb.ini` is dead: no file a
user places can change the game flags. (2) A type with no vendored set silently takes
BG2's entire profile after one WARNING — measured: `demo`, `pstee`, `iwd2ee` all get bg2's
29 flags. (3) The recorded rationale for the deviation no longer holds, so a future reader
cannot tell whether the deviation is still needed. The deviation _is_ in `decisions.md`
(the map itself is deliberate) but the override-shadowing consequence is not recorded
anywhere.

**Suggested fix.** Try the `ResourceManager` first (`scheduler.getBytesSync("gemrb", IE_INI)`
or the `rm` handle `createGameSources` already returns) and use the vendored map only as
the fallback; log which source answered, at `message` level like upstream's
`Loading game type-specific GemRB setup '{}'`. Then delete the stale clause from the
comment and record "gemrb.ini resolves through the search path; the vendored map is the
last resort" in `decisions.md`.

**Pinning test idea.** A boot over a `MemoryFilesystem` carrying `override/gemrb.ini` with
`StepTime = 999`, asserting `loadGemRBINIScalars` reports 999; second case with no
override, asserting the vendored `566`. Also assert the source name is logged.

---

### UE-UA-4 — the suite never boots a full engine for any game type but BG2:EE

**What upstream does.** Not applicable — this is a rule-8/rule-15 instrument question.

**What the port does.** 320 `bootEngine(...)` call sites across
`packages/engine/test`, `docs/tests`, `apps`. Counting the `gameType` passed in the same or
the next three lines: `bg2ee` 36, `bg2` 2, `iwdee` 1, `iwd3` 1 (the unknown-type control),
and none for the other nine types. The unit-level coverage of non-BG2 profiles is real
(`iwd-profile.test.js`, `r2029-pst-loadscreen-autodetect.test.js`, `r1993-iwd2-spells`,
`game-features.dispatch.test.js`), but those call the loaders directly, not `bootEngine`.
The one non-BG2 full boot (`r2306-iwdee-movement.test.js:41`) is
`skip: process.env.GRB_TEST_EE !== "1" || !existsSync(path + "chitin.key")`, i.e. it does
not run on a machine without the IWD:EE install. And the test named for IWD2
(`wave18-s6-iwd2-book-masks.test.js:42–56`) boots **BG2:EE** and then hand-calls
`Spellbook.releaseMemory()` + `initializeSpellbook(f => f === HAS_SPELLLIST)` — it pins the
spellbook code, not that an IWD2 install boots.

**Impact.** A regression that only affects a non-BG2 type — the exact class UE-UA-1/UE-UA-2
describe, and the class rule 15 exists to prevent — passes the whole suite. The
`game-features.dispatch.test.js` vector is a good guard for the _tables_, but nothing
asserts that a booted IWD2/PST engine ends up with those tables wired into the subsystems
that read them (the `hasFeature ?? (() => false)` seams of UE-UA-5 are precisely where that
could silently break).

**Suggested fix.** Add one cheap synthetic-fixture boot per type, modelled on the existing
`bootEngine supports loose data without chitin.key` test (a handful of `override/*.2da`
files, no BIFs): `bootEngine({config:{gameType:"iwd2"}})` / `"pst"` / `"iwd"` / `"bg1"`,
then assert three or four load-bearing facts each — `gameType`, `StepTime`, one feature
that changes the rules (`HAS_SPELLLIST` → 11 spellbooks; `PST_STATE_FLAGS`; `HasEXPTABLE`),
and one GUI-script resolution (`resolveGuiScriptModule(type,"Start")` is its own).
Four small tests close the hole; they need no game data.

**Pinning test idea.** As above — the assertions are the pin. A mutation check (swap
`GEMRB_INI_BY_TYPE.iwd2 → UNHARDCODED_BG2`) must redden the IWD2 boot test, which is the
property `decisions.md:290` claims for the dispatch test but only at the loader level.

---

### UE-UA-5 — ten `hasFeature` seams default to a silent `() => false`

**What upstream does.** `core->HasFeature(GFFlags)` (`Interface.cpp:1397–1400`) reads
`GameFeatures`, a member of the global `Interface`, populated once by `LoadGemRBINI`. There
is no "unset" state: any code path can ask and always gets the loaded game's answer.

**What the port does.** `core/Interface.js:3027` provides the same canonical store, but ten
call sites default the threaded seam to a stub:
`services.hasFeature ?? (() => false)` at `Interface.js:3505` (the store/steal path),
`TileOverlay.js:32`, `Store.js:208,321`, `Spellbook.js:190`, `WorldMap.js:137`,
`Scriptable/Scriptable.js:289`, `AREImporter.js:337,623`,
`CREImporter/CREImporter.js:755`. Not one of them logs the substitution.

**Impact.** If any caller forgets the seam, the game silently reverts to "classic base
ruleset" for that subsystem: `REVERSE_TOHIT`, `SELECTIVE_MAGIC_RES`, `NO_DROP_CAN_MOVE`,
`ORDERED_KNOWN_SPELLS`, `HAS_SPELLLIST`, `IWD2_DEATHVARFORMAT` etc. answer false, with no
diagnostic. It is the JS form of the failure rule 12 names ("a guard early-return that
does not log"), and it is invisible in test runs because a stub default is _plausible_
output. `Spellbook.js:190` is the sharpest instance: `initializeSpellbook` is a
process-wide static latch (`SBInitialized`, cleared by `releaseMemory` at `:218`), so the
_first_ constructor decides the book model for every later game in that realm.

**Suggested fix.** Default to the canonical store instead of false:
`services.hasFeature ?? hasFeature` (the exported `Interface.js:3027` function), and where a
service bag legitimately has none, log once through `logOnce` naming the subsystem and the
fallback. That keeps the DI seams, removes the silent mode, and matches upstream's
"there is always a value" property.

**Pinning test idea.** Construct each of the six classes with no `hasFeature`, set the
canonical store to `{SELECTIVE_MAGIC_RES}`, and assert the feature-conditional branch is
taken; plus a `captureLogs` assertion that no `fallback` line appears on the booted path.

---

### UE-UA-6 — the per-game dispatch surface has no single registry, and lives in `boot.js`

**What upstream does.** A game type is a directory name plus a `gemrb.ini`: the mounts are
`override/<GameType>` / `unhardcoded/<GameType>` (`Interface.cpp:419,422`), the scripts are
`GUIScripts/<GameType>` with two aliases (`GUIScript.cpp:13222–13231`), and the detection
modules are the directories themselves (`:13264–13270`). Upstream therefore has _one_
concept — the directory — and no table to keep in sync.

**What the port does.** Because the tables are vendored JS (rule 2 forbids shipping the
directories), the single concept has become six literals in three files:
`AUTODETECT_MODULES` (`boot.js:910`), `GUI_SCRIPT_GAME_DIR` (`:700`),
`GAME_SCRIPT_MODULES` (`:713`), `GUI_ART_SCALE_BY_TYPE` (`:2414`),
`GEMRB_INI_BY_TYPE` (`:2418`), plus `OVERRIDE_BY_TYPE`/`UNHARDCODED_BY_TYPE`
(`game-sources.js:225,262`) and the `GameCheck` predicates (`GameCheck.js:36–120`).
`boot.js` is 8 849 lines / 411 KB and is not the port of any GemRB module, so the engine's
per-game surface partly lives outside `core/` and entirely outside the ledger.

**Impact.** Adding a type is a five-place edit with no compiler or gate to catch a miss —
which is exactly how `pstee` ended up in 1 of 6 tables and `iwdee` in 4 of 6 (matrix
above). It also means `docs/engine/port-status.md` cannot report completeness for the
dispatch surface at all.

**Suggested fix.** Introduce `packages/engine/src/core/GameType.js` (or a
`data/gametypes.js` table) exporting one frozen record per type —
`{ gemrbIni, unhardcoded, override, scriptDir, aliases, ee, autodetect }` — and have
`boot.js`, `game-sources.js` and `GameCheck` read from it. Then a gate in the style of
`check-config-defaults.mjs` asserts every registered type has every field and that
`pst`/`pstee` and `iwd2`/`iwd2ee` agree on the shared columns. That is the "data table"
rule 15 asks for, and it makes the matrix a test instead of an audit artifact.

**Pinning test idea.** The gate itself: `for (const t of GAME_TYPES) for (const k of FIELDS)
assert.ok(registry[t][k], `${t}.${k}`)` — today that fails on `iwd2ee`/`pstee` in four
columns.

---

### UE-UA-7 — five `verified` ledger rows carry no test, and two `verified` notes admit an unfinished limb

**What the ledger claims.** `port-status.md:33`: "`verified` (273) — ported + unit tests
pinning the law"; `port-manifest.json` `$comment`: "`verified` (ported + unit tests)".

**What the data shows.** `core/GUI/Label.h`, `core/GUI/TextSystem/TextContainer.h`,
`plugins/ACMReader/ACMReader.cpp`, `plugins/BMPWriter/BMPWriter.h`,
`plugins/PNGImporter/PNGImporter.cpp` are `status: "verified"` with `tests: []` (their
`.cpp` or sibling rows do carry tests, so three of the five are header duplicates — but the
row's own claim is still false). Two more are `verified` with a note that contradicts it:
`core/Plugin.h` — "Plugin empty base; ImporterBase stays in ResourceMgr.js (**stream limb
deferred**)"; `core/Logging/Loggers/Stdio.cpp` — "**(ANSI simplified)**".

**Impact.** Low individually; the aggregate matters because the 273/92.1% figure is the
project's stated progress signal and one of its stated invariants ("`check-test-pins` is a
floor, not a proof") depends on the row vocabulary being exact.

**Suggested fix.** Demote the five no-test rows to `ported`, or point them at the test that
covers the sibling `.cpp`; move the two deferred limbs into `port-manifest.json`
`entries` with `status: "in-progress"` (the mechanism already exists for 9 such rows).

**Pinning test idea.** Extend `check-manifest-test-refs.mjs`: `status === "verified"` ⇒
`tests.length > 0`. It is a one-line predicate over data the script already loads.

---

### UE-UA-8 — two comments on the dispatch surface state the opposite of the code, and one is a deviation's recorded reason

**`game-sources.js:151–157`** — "Upstream ships **eight** `GUIScripts/Autodetect*.py` modules
… **the port has no Autodetect module at all** …". Upstream ships 7
(`bg1, bg2, demo, iwd, iwd2, pst, test`); the port ships 3 and registers them
(`boot.js:910–916`). The comment also still describes the function as if the `autodetect`
parameter did not exist, while the parameter is the function's third argument and is wired
at `boot.js:2809`.

**`boot.js:2872–2876`** — "Deviation: read straight from the vendored
`unhardcoded/<GameType>` set, **because our search path mounts bg2ee's set first for every
game** (`game-sources.js`), which would hand the classic demo EE's `HasEEEffects=1`."
`game-sources.js:16–21` documents in the same repo that r1693 **removed** precisely that
behaviour, and `createGameSources` (`:340–380`) mounts only the detected type's sets.

**Impact.** Rule 10/rule 7 hygiene: a later reader cannot tell whether the deviation is
still required, and the two files disagree about a load-bearing fact (the mount order). The
second one is worse than stale prose — it is the justification for a real deviation (UE-UA-3),
so it must be re-derived before anyone decides whether to keep it.

**Suggested fix.** Rewrite `game-sources.js:151–157` to describe the three ported modules
and the `autodetect` seam; rewrite the `boot.js` clause to the _current_ reason (nothing —
see UE-UA-3's fix, which makes the deviation disappear).

**Pinning test idea.** No test can pin prose; the `check-doc-test-names`/`check-doc-links`
family is the right home if the project wants one — e.g. a lint that a comment naming a
module set must name an exported symbol that exists.

---

### UE-UA-9 — the progress report's denominator excludes the whole `GUIScripts` layer

**What is claimed.** `port-status.md:9`: "Every GemRB `core/plugin` source file is accounted
for in the split `port-manifest*.json` ledger. This page is the generated progress report";
`:20–28` "**Realistic structural coverage: 92.1%** (131 171 / 142 384 must-port LOC)";
`AGENTS.md` rule 7 calls it "the single source of truth for progress".

**What the data shows.** `meta.oracleFiles: 492` = `core` + `plugins` + `includes`
(`.cpp/.h`). `GUIScripts/` is **208 upstream `.py` files / 42 479 LOC** (port: 28 822 LOC),
and **zero** of those 208 files have a lane in `port-manifest*.json`. The layer contains
`GameCheck.py` (every per-game predicate), every window script, and every per-game script
directory — i.e. the highest-density game-type dispatch in the codebase.

**Impact.** A reader of "92.1%" and "single source of truth" reasonably concludes the port
is 92% done. It is 92% done _of the C++ engine_, and the deferred GUI-script pack is
declared elsewhere (`remaining-parts-plan.md:1927`, §12 "Phase 9 (optional)"). The
information is present but in two places that a reader is told not to need.

**Suggested fix.** One line in `port-status.md`'s "Completeness" table for the GUIScripts
lane (`208 files / 42 479 LOC / not ledgered — see plan §12`), generated from a count so it
cannot drift.

**Pinning test idea.** `scripts/port-status.mjs` already walks the manifest; have it also
count `_blobs_/gemrb-master/gemrb/GUIScripts/**/*.py` and emit the row.

---

### UE-UA-10 — the purity gate's prose list does not cover `performance.` / `process.env`

**What the gate claims.** `scripts/engine-purity.mjs:1–10`: engine source "must not
reference DOM/browser globals or idioms — not in code, and not even in comments".

**What it does.** `FORBIDDEN` (`:22–60`) does contain `performance.` and `process.`, but the
prose pass (`:96–118` `PROSE`) does not — and prose is where those two strings actually
appear: `core/MoviePlayer.js:20` and `:128` (`performance.now`), and
`core/Logging/MainLogger.js:363` and `:608` (`process.env`). All four are comments that
describe the _absence_ of the leak, which is the correct intent — but the gate cannot
distinguish "we removed `performance.now()`" from "we read `performance.now()` here", so the
"0 host-vocabulary warning(s)" line is weaker than the header implies.

**Impact.** P4 — no live leak (I confirmed code purity independently; see "Verified clean").
The risk is the next comment that documents a host API _and_ the next code line that uses
one, indistinguishable to the gate.

**Suggested fix.** Either add `performance.`/`process.env` to `PROSE` (4 warnings today,
each converted to "the host clock"/"the host environment"), or add a `PROSE_ALLOW` pattern
for the wording the port actually uses ("read `performance.now()`", "the class of leak")
and cite it in the header.

**Pinning test idea.** A tiny fixture test for `engine-purity.mjs` itself (it has none
visible): a string containing `// we read performance.now()` in a comment → expect one
warning once the rule lands.

---

## Verified clean

Checked and found **correct**, with the check named so the next round need not repeat it.

- **Rule 4/14 purity — no leak.** Independent grep of `packages/engine/src/**` for
  `from "node:`, `require(`, `document`, `navigator`, `localStorage`, `addEventListener`,
  `innerHTML`, `querySelector`, `requestAnimationFrame`, `performance.now`, `process.env`,
  `setAttribute`, `aria-`, `elementFromPoint`, `createObjectURL`, `fetch(`: **0 imports, 0
  call sites**; the only 4 hits are comments describing the _absence_ of the leak (UE-UA-10).
  The platform boundary is genuinely closed: `@grb/platform-node|platform-web` are the only
  `node:*` users, injected through `core/System/VFS.js` + `plugins/ZLibManager` +
  `core/Video/Video.js` contracts.
- **Rule 15 in `core/**` + `plugins/**` — no BG2-only constants on the shared path.**
  Resource literals are `itemtype/wingbuff/walksnd/stances/shadows/gametime/bloodclr/avatars
.2da` (8 names, all upstream's own, cited); BG2-shaped constants found are upstream's
  (`KIT_BASECLASS 0x4000` / `BG2_KITMASK` in `Actor.js:1056`, `CharGen.js:865`,
  `DualClass.js:35`; `Actions.cpp:4889–4905`'s hard-coded `ar2109` ported verbatim at
  `ActionLinks.js:7387`; `AREImporter.cpp:1157–1160`'s `troll_11`/`ar6104` hack at
  `AREImporter.js:465–471`). **No hard-coded XP/level/class/kit tables** anywhere in
  `core/**` — everything goes through `classes.2da`/`clastext.2da`/`xpcap.2da`/`kitlist.2da`
  (`CharGen.js:471–477`, `GameData.js:453,1524`).
- **Rule 21 — no unbounded engine cache on a booted path.** Machine scan of every
  `this.<x> = new Map()/Set()` in `packages/engine/src` that is mutated and never deleted:
  36 fields; every one is (a) a `WeakMap` keyed by the owning object, (b) content-bounded
  (`GameData.tables/EffectCache/PaletteCache/stores/colors` mirror upstream's `GameData`
  members), (c) a dedupe set keyed by a literal message (`Audio/SpatialMonitor.js:25`,
  `MusicLoop.js:26`, `AmbientMgr.js:36` — `AmbientMgr.js:73` keys by ambient name, bounded
  by content), or (d) reset per boot. `destroyInterface` (`Interface.js:4901–4990`, called by `resetInterface`) clears
  `pluginFlags`, `varsStore`, `tokensStore`, `listsStore`, `loadedFonts`, `gameFeatures`,
  `symbols`, `musiclist`, `cursors`, `timers`; `Spellbook.releaseMemory` clears the
  `SBInitialized` latch (`Spellbook.js:218`); `bootEngine` removes the previous log writer
  (`boot.js:2849`) and disposes the previous resource cache (`:2866`).
- **Rule 21 — loops.** `check:loops` green; independently scanned for
  `for (const x of coll)` bodies that `push`/`set` into `coll`: 12 hits, **all** false
  positives on reading (`TileMap.js:164` is a `find`; `Game.js:1279` pushes to `this.pcs`;
  etc.). The engine's `while(true)`/`for(;;)` sites all carry a `bound:` line and the r2157
  review's verdict holds.
- **Rule 12 — catch blocks.** Machine scan for `catch` bodies that are empty or
  `return`-only: 6 sites. All 6 are correct: 3 carry the `rule 12: exempt` marker the gate
  reads (`Strings/Format.js:142`, `Strings/StringConversion.js:136`,
  `Logging/Logging.js:56` — the last is the logger itself, and logging from it would
  recurse), 2 delegate to `fail(svc, …)` which logs (`DevStart.js:60,78`), 1 converts the
  error into a `done(failed(e))` callback (`Interface.js:4273`). `check:refusals` green
  (37/37 `GEM_ERROR` logged).
- **Test hygiene.** 0 `assert(true)`/`assert.ok(true)`; 0 `test.skip(`/`it.skip(`/
  `test.todo(`; 4 conditional skips only, each carrying a stated reason
  (`wave18-fix-cites-grouped-ranges:106`, `cre-runtime:152`,
  `wave19-s1-cite-spans:183`, `wave18-fix-cites-animation-pointer:115`).
- **Ledger shape.** All **308** upstream `core/**/*.{cpp,h}` files have a ledger lane (0
  missing). 78 `entries` target `_archive_/…` and all 78 are `status: "archived"` — the
  retired tree is not presented as live work. The 232 `entries` without an `id` are not a
  defect: `$comment` does not require one and 3 of the 334 is not the count (I mis-derived
  3 before counting properly — the earlier figure was wrong, not the ledger).
- **Spot-checked "verified" rows that hold up** (16 rows, spread): `core/Cache.h` ←
  `color-palette.test.js:182` genuinely pins `RCCache` refcount semantics despite the file
  name; the `*Mgr.h` group (`ActorMgr/AnimationMgr/EffectMgr/ItemMgr/SpellMgr/StoreMgr/
WorldMapMgr`) ← `ResourceMgr.js` + `table.test.js:84–109` genuinely pins the loader
  contracts and the abstract-method throws (and the note says where the decode really
  lives); `core/PluginMgr.cpp` ← `batch13-pluginmgr.test.js` (96 lines, 9 tests, pins
  duplicate rejection, the `std::map` lexicographic driver fallback and the hook order);
  `core/GameScript/Targets.cpp` ← `targets-valid.test.js` (184 JS lines vs 140 upstream,
  complete class); `core/Logging/Loggers/Stdio.cpp` ← `r1740-gemrblog.test.js` exists
  (the "ANSI simplified" is a marked in-code deviation); `core/InterfaceConfig.cpp` ←
  16 tests; `core/Projectile.cpp`, `core/Spell.cpp`, `core/TileMap.cpp` are `ported`/
  `partial` in the active manifest, i.e. the honest statuses are used where the work is
  incomplete.
- **`GameCheck` is faithful and centralised.** `GUIScripts/GameCheck.js` matches
  `GameCheck.py` predicate by predicate, `plugins/GUIScript/GUIScript.js` uses the
  predicates 0 times, and `boot.js` derives its 17 GUI family flags from the one predicate
  set (`boot.js:5999–6034`) so a script's `svc.isIWD2` and `GameCheck.IsIWD2()` cannot
  disagree — the best-designed part of the dispatch surface.

---

## Unverified / needs data

- **PST:EE's real `engine_mode`.** I could not verify whether a PST:EE `engine.lua` carries
  `engine_mode = 3` or no such line; either way `game-sources.js:186–188` classifies it
  `bg2ee` (3 is not 0 or 2). _Settled by:_ one `engine.lua` from a PST:EE install (or a
  `head` of it). Only used to state _which_ branch the install takes, not whether the branch
  is wrong.
- **Whether the engine should accept `pstee`/`iwd2ee` as type spellings at all.** GemRB's
  man page lists only `auto|bg1|bg2|iwd|iwd2|how|pst` (`gemrb.6.in:99`) — no EE types. The
  port already invented `bgee`/`bg2ee`/`iwdee`. _Settled by:_ a `decisions.md` entry naming
  the sanctioned EE type vocabulary; if the answer is "EE installs use the base type + an
  `ee` attribute", UE-UA-1's fix shrinks to `GUI_SCRIPT_GAME_DIR` aliases plus the `engine.lua`
  log.
- **Classic IWD's 9 window scripts vs the port's flat bg2 files.** No classic IWD install is
  present (`_blobs_/` holds IWD:EE only), so I could not measure whether the divergence is
  behavioural or cosmetic. _Settled by:_ a live classic-IWD run, or a diff of
  `GUIScripts/iwd/{CharGen,GUIINV,GUIJRNL,Game,LoadScreen,PartyFormation,QuitGame,Start}.py`
  against the flat bg2 modules they currently resolve to.
- **`StaticDirectoryImporter.bytes` retention cost.** `DirectoryImporter.js:137–162` decodes
  and permanently keeps every vendored `unhardcoded` byte array it is asked for. Bounded by
  the vendored payload (a few hundred KB to a few MB), so not a finding — but the actual RSS
  figure needs a `mem:guard` run, which I did not do (rule 19 forbids unguarded heavy runs
  and I was limited to cheap commands).
- **The 92.1% figure's partial-file `portPercent` judgements.** `port-status.md` separates
  "structural coverage" from "works", and I did not re-derive any `portPercent`; the 16
  `partial` rows in `port-manifest.done.json` and 48 in the active manifest are the other
  reviewers' territory. UE-UA-9 concerns the _denominator_, not the percentages inside it.

**Candidate findings I checked and dropped** (recorded so they are not re-raised):

- _"`GameType=auto` misclassifies BG2:EE as `bg2` because the bg2 Autodetect hint wins."_
  Wrong: for a stock BIF install the hint cannot fire at all (`checkFiles` needs a loose
  file). The real defect is the one written up as UE-UA-2.
- _"`RCCache`/`ResourceMgr`/`table.test.js` is a vacuous ledger mapping."_ Wrong:
  `table.test.js:84–109` and `color-palette.test.js:182–…` do pin the laws.
- _"`entries` with no `id` / `_archive_` targets are stale ledger rows."_ Wrong: `id` is
  optional in the schema and all 78 `_archive_` entries are `status: "archived"`.
- _"`Spellbook`'s static `SBInitialized` latch leaks across boots."_ Wrong:
  `resetInterface` → `Spellbook.releaseMemory()` → `SBInitialized = false`
  (`Spellbook.js:218`), matching upstream `Spellbook::ReleaseMemory`.

---

## Recommended fix order

1. **UE-UA-2** (cheapest, highest leverage). Thread a real `HasResource` into the autodetect
   facade or move detection after `initializeSearchPath`, and port `bg1/Autodetect.py` +
   `iwd/Autodetect.py` + `demo/Autodetect.py`. ~1 round; makes `GameType=auto` behave like
   upstream and removes the classic-install→`bg2` degradation.
2. **UE-UA-4** (instrument first). Four synthetic-fixture boot tests, one per non-BG2 type.
   They need no data, they redden on UE-UA-1's and UE-UA-5's regressions, and they make every
   later fix in this list verifiable.
3. **UE-UA-1** (the named targets). Add the four missing table keys + the two aliases, driven
   from one `GAME_TYPE` registry (UE-UA-6), with `pstee`/`iwd2ee` falling back to their base
   game's set plus an EE patch layer — the `iwdee` composition is the template. Then fix
   `readEngineMode`'s silent fallback.
4. **UE-UA-3**. Resolve `gemrb` through the `ResourceManager` first, log the source, delete the
   stale rationale. Small, and it restores the mod mechanism _and_ gives unknown types a
   real chance of a correct profile.
5. **UE-UA-5**. Default the ten seams to the canonical `hasFeature`, log once on substitution.
   Mechanical, low risk, removes a whole silent-failure family.
6. **UE-UA-6**. Consolidate the six tables into one registry + a `check-gametypes` gate. Do it
   _after_ 1/3 so the registry has correct content to hold.
7. **UE-UA-7 / UE-UA-8 / UE-UA-9 / UE-UA-10**. Ledger demotions, two comment rewrites, one generated
   row in `port-status.md`, and the purity prose list. Batch them into one hygiene commit.
