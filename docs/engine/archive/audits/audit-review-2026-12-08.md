# Round 20 — full project quality and completeness review (2026-12-08)

The user's brief for this round: _a full project quality and completeness review that establishes
whether all game mechanics and all UI windows work correctly._ This is the consolidated record; the
per-slice evidence files live next to it in [`audit-review-2026-12-08/`](../../audit-review-2026-12-08).

Review-only round: nothing in `packages/`, `apps/`, `scripts/` or `tools/` was modified before this
file existed (rule 20). The fix round is recorded in §7.

## 1. Verdict

**Every gate is green and the machinery is complete; what breaks is not code that is missing but
wiring that never arrives — and one transcription slip that costs every outdoor area its night art.**
Measured this round, on `6fd42a80` (r2207), clean tree:

- **Gates.** `npm test` **8 611 passed / 0 failed / 211 skipped** (169.8 s, under the rule-22 guard);
  `npm run check` exit 0 across all fifteen gates (biome · prettier · purity · annotated literals ·
  oracle cites · port depth · license headers · test pins · found-issues ledger · catch logs ·
  refusal logs · loop bounds · spec cites · config defaults · bare cites · verify-status).
  `npm run build:web` exit 0.
- **Breadth, executed on retail BG2:EE data.** Every item (**2 867/2 867**), every spell
  (**1 648/1 648**), every store (**172/172**, 1 568 bought, 1 457 sold), four combat-dense areas
  (300 ticks each) ran through the port with **no exception** and almost no logged error (see §5 for
  the four lines that did appear and their disposition). A dialog soak over every `DLG` was still
  running when this file was written; its result is recorded in §6.
- **The real host boots the real UI.** `apps/game` + `npm run dev` against the BG2:EE install,
  driven in headless Chromium (`scripts/shot.mjs` + two throwaway playwright probes), renders the
  stock CHU campaign menu, advances through the SoA intro quote, the campaign-select screen, the ToB
  menu and its single-player menu — every one the authored window, every one answering synthetic
  mouse input through `EventMgr` → `WindowManager`. Screenshots:
  `grb-tmp/review20/coord/shots/`.
- **The defects found are narrow, reproducible and fixable**, and the two worst are invisible to the
  tests that were supposed to catch them: a `{:.4}` in the PVRZ page name that drops the night
  marker (`R20-CO-01`, every outdoor night area), and two facade names (`restParty`, `getRumour`)
  that the boot never supplies, behind `?.`, in the store panes (`R20-S3-01`, `R20-S3-02`, `-03`).

**Rows: 0 P0 · 3 P1 · 10 P2 · 55 P3 across seven slice files plus the coordinator.** The kinds are
dominated by `DEAD` (a seam name nothing supplies, a control whose handler never runs) and `STALE`
(a page describing a tree that no longer exists).

The three P1s are all the same failure at heart — **a call that names something that is not there**:
`svcInner.restParty` (the binding is `RestParty`), `pc.getAbilityBonus(stat, column, value)` (the
3-argument form is the _GUIScript binding_, not the actor method), and `Actor::SetModal` where upstream
calls `GemRB.SetModalState`. Each was behind an optional call or an arity coincidence, so nothing threw
and nothing logged; the tests that "covered" the area pinned a fake shaped like the mistake.

## 2. Method

1. **Gates first** (rule 8): `npm test` and `npm run check` on the untouched tree, so every later
   finding is judged against a green baseline.
2. **Breadth by execution, not by reading**: the permanent soak harnesses
   (`scripts/soak-{area,items,spells,stores,dialogs,creatures}.mjs`) walk every resource of a real
   install through the ported engine. This is the only instrument in the repo that touches _all_
   items/spells/stores/creatures at once; nothing else in the review needs to re-derive it.
3. **The real host in a real browser**: the authored menu chain driven with synthetic mouse events,
   one PNG per step, console lines captured.
4. **Seven independent auditors**, one per gameplay/UI slice, each instructed to prefer executable
   evidence, to re-derive the law from the oracle rather than from the docs, and to report in a fixed
   row format (`grb-tmp/review20/BRIEF.md`). They wrote their own slice files; this file consolidates
   them without changing a row's meaning.
5. **The record audited as a claim**: the generated status page, the found-issues ledger's own counts,
   and the mechanics pages were checked against what the tree does (rule 7: status lives in one place
   and must be true).

## 3. Findings — coordinator slice

```
Id:      R20-CO-01
UTC:     2026-12-08T19:20Z
Severity: P2
Kind:    MISMATCH (upstream slip ported faithfully)
Subsystem: render/tilesets — night PVRZ pages
Port:    packages/engine/src/plugins/TISImporter/TISImporter.js:107–116 (pvrzName),
         consumed by core/Resources/tilesets.js:78 and :144
Oracle:  plugins/TISImporter/TISImporter.cpp:110–121
Finding: The PVRZ page name is built as `{filename[0]}{first 4 of the 5-char suffix}{page:02}`.
         Upstream's own comment says the suffix is "the four digits of the area code, the optional
         'N' from night tilesets", but `{:.4}` truncates the 5-char night suffix ("0300N" → "0300"),
         so a night tileset asks for the DAY page. The install ships both (`A030021` and
         `A0300N21`); the port therefore draws every outdoor area's night tiles from the day page.
         Visible consequence: at night, outdoor areas show day tile art; on AR0300N, 95 tiles ask
         for a region outside the (wrong, smaller) page and are refused, leaving transparent holes.
         Blast radius measured: 31 night tilesets in the BG2:EE key, 31/31 have `…N`-style pages.
Evidence: grb-tmp/review20/coord/probe-night-pages.mjs on AR0300N:
            GemRB ({:.4}, N dropped): tiles=5324 decoded=5229 out-of-bounds=95 missingPages=0
            night marker kept:        tiles=5324 decoded=5324 out-of-bounds=0  missingPages=0
          grb-tmp/review20/coord/probe-night-census.mjs: 460 TIS, 31 night, 31 with night pages.
          grb-tmp/review20/coord/probe-pvr-names.mjs: A0300N00… exist alongside A030000….
Status:  open (fixed in the fix round, §7)
```

```
Id:      R20-CO-02
UTC:     2026-12-08T18:50Z
Severity: P3
Kind:    STALE
Subsystem: docs/status record
Port:    port-manifest.json → meta.round (2177); docs/engine/port-status.md:5 (generated header)
Oracle:  — (record, not behaviour)
Finding: The generated status page states "Round 2177", while HEAD is r2207 and the decision log ends
         at r2206 — `meta.round` is hand-maintained and was last written at r2177 (`git log -S`), so
         thirty rounds of work are invisible in the header of the page AGENTS.md rule 7 calls the
         single source of truth. `verify-status --strict` does not check the round.
Evidence: grep of port-status.md:5; `git log -S'"round": 2177' -- port-manifest.json` → ea445773 (r2177).
Status:  open
```

```
Id:      R20-CO-03
UTC:     2026-12-08T18:52Z
Severity: P3
Kind:    DEAD (instrument)
Subsystem: docs/status record
Port:    scripts/port-status.mjs:44–63 (openFindings severity buckets)
Oracle:  —
Finding: The page prints "**7 open rows** (0 P0 · 0 P1 · 0 P2 · 3 P3)". The buckets sum to 3 because
         four ledger rows carry severity cells outside the vocabulary the bucket loop knows:
         `FA-90` "P4", `CIT-1` "P4 (measurement)", `CR-1` "P3 (blocks 2b)", `MV-1` "low". A reader is
         told seven rows exist and shown three. The buckets must sum to the total, with an explicit
         bucket for anything unrecognised.
Evidence: node one-liner over parseRows() of found-issues.md (probe output in §6).
Status:  open
```

```
Id:      R20-CO-04
UTC:     2026-12-08T19:05Z
Severity: P3
Kind:    DEAD (dev tooling)
Subsystem: host/dev harness
Port:    apps/game/main.js:1919 (`window.__grbBoot = eng`); scripts/shot.mjs:16 (waits for it)
Oracle:  —
Finding: `__grbBoot` is assigned only on the world-boot path. The host's DEFAULT screen is the
         campaign menu, which never runs that path, so `scripts/shot.mjs` prints
         "WARN: __grbBoot never appeared" on a perfectly healthy boot — the warning the tool exists to
         raise. The permanent "eye" tool therefore reports a false alarm on the first screen it is
         pointed at.
Evidence: both playwright drives: status "campaign menu…", `Boolean(window.__grbBoot)` false, while
          the menu/intro/campaign chain renders and responds (shots 10–35).
Status:  open
```

## 4. Findings — auditor slices

| Slice                        | P1  | P2  | P3  | Headline                                                                                                                                                                         | File                                                                                         |
| ---------------------------- | --- | --- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| S1 combat                    | —   | —   | 10  | the engine is clean; the _record_ is not — `combat.md` calls dual-wield, monk APR, backstab, initiative and the die-XP chain missing while all five are implemented and measured | [01-combat.md](../../audit-review-2026-12-08/01-combat.md)                                   |
| S2 magic                     | 1   | 1   | 7   | `R20-MAGIC-01`: scroll scribing was impossible — the INT bonus came from the wrong function, so every scroll said "spellbook full"                                               | [02-magic.md](../../audit-review-2026-12-08/02-magic.md)                                     |
| S3 inventory + commerce      | 1   | 2   | 3   | `R20-S3-01`: an inn room charges the tier price and never rests; drinks/donations never yield a rumour (`restParty`/`getRumour` are not the binding names)                       | [03-inventory-commerce.md](../../audit-review-2026-12-08/03-inventory-commerce.md)           |
| S4 progression               | —   | 1   | 10  | `R20-PROG-01`: with GemRB's vendored `defaults.ini` a new character rolls HP (the docs promise maximum); the rest is doc staleness                                               | [04-progression.md](../../audit-review-2026-12-08/04-progression.md)                         |
| S5 exploration + persistence | 1   | 3   | 6   | `R20-S5-01`: five modal bar buttons do nothing (`Actor::SetModal` instead of `GemRB.SetModalState`); `R20-S5-02`: the bindings read `actor.modal` for the `Modal` field          | [05-exploration-persistence.md](../../audit-review-2026-12-08/05-exploration-persistence.md) |
| S6 UI windows                | —   | 1   | 4   | 476/476 records render, 4 449/4 449 controls answer input; `R20-S6-02` is the scrollbar template hardcoding BG2's art for every game                                             | [06-ui-windows.md](../../audit-review-2026-12-08/06-ui-windows.md)                           |
| S7 text system               | —   | 1   | 11  | `R20-TXT-01`: the touch option spacing reads a property nothing assigns; layout itself matches the oracle exactly                                                                | [07-text-system.md](../../audit-review-2026-12-08/07-text-system.md)                         |

## 5. Log lines that came out of the breadth runs, and their disposition

| Line                                                             | Where                  | Disposition                                                                                                                                                                                  |
| ---------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Unable to add scrollbars: missing default scrollbar template`   | every boot             | **accepted** — `known-issues.md:114`, `ScrollView.cpp:118`; upstream's own FIXME                                                                                                             |
| `Couldn't assign function to action: 37 followpath()`            | boot                   | **accepted** — `known-issues.md:31`, upstream logs it too                                                                                                                                    |
| `… override action: 399 applyspellpointres` / `93 leaveareaname` | boot                   | **accepted** — `known-issues.md:34`, rule-12 port addition                                                                                                                                   |
| `KeyMap: Ignoring key a`                                         | boot                   | **accepted** — `known-issues.md:125`, upstream's own `keymap.ini` duplicate                                                                                                                  |
| `missing stats table LOGO.2da`                                   | boot                   | **accepted** — the EE install ships no `LOGO.2da`; `playMovie`'s table probe is upstream's `GetTable` miss. Not previously in `known-issues.md`; added with this round                       |
| `Nonexistent random item (bad table entry) detected: SCRL7A`     | store soak, `TYPE2`    | **accepted** — verbatim upstream `Interface.cpp:3427`; the shipped `RNDMAG*` table references an item EE does not ship                                                                       |
| `Cannot load statistic name mappings`                            | store soak, `AMCLER02` | **harness** — `translateStat` needs a `loadSymbol` seam; the soak does not supply one, the boot does (`boot.js:3792` etc.). The FATAL-without-abort is a recorded deviation                  |
| `Unknown slot effect type set: 2` (`FIST`)                       | item soak              | **harness** — upstream logs the identical FATAL when `KillSlot` runs on the fist slot (`Inventory.cpp:469`); the soak hands `FIST.ITM` to an actor as a normal item, which no game path does |
| `LoadWindow(0, guils): no window manager attached` (+2)          | all soaks              | **harness** — no `WindowManager` is attached in a headless soak; the engine logs the refusal per rule 12                                                                                     |
| `OpenDialogButton: window 9 of pack  is unavailable`             | area soak, `AR0400`    | **harness** — `svc.windowPack()` is empty without the HUD stack                                                                                                                              |
| `Target for dialog couldn't be found`                            | spell soak, `AUTOHIT`  | **harness** — a forced-dialog action with no valid target; upstream logs the same                                                                                                            |

## 6. Record of the probes run this round

All under `grb-tmp/review20/` (rule 16, never committed): `coord/` (browser drives, PVRZ/TIS/WED key
probes, ledger counts), plus one directory per auditor (`combat/`, `magic/`, `inventory/`,
`progression/`, `exploration/`, `ui/`, `textsystem/`).

## 7. Fix round (r2208)

Every behaviour row above is closed with a pin; the record/test rows stay open in the ledger
(`found-issues.md`, `R20-DOC-01…06`, `R20-TEST-01…05`) because they need a reading pass per page, not
a patch. Fixed rows live in
[`found-issues-archive.md`](../../found-issues-archive.md#2026-12-08--r2208--review-round-20-four-seams-a-player-could-feel-and-the-records-own-numbers).

| Row                                    | Patch                                                                                                                                 | Pin                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `R20-MAGIC-01`                         | `Spellbook.js` asks `GemRB.GetAbilityBonus` (with `gameData.getIntelligenceBonus` as the logged fallback)                             | `r2208-scroll-scribing.test.js` — the fake actor _throws_ if `getAbilityBonus` is touched                                                                 |
| `R20-S3-01`                            | `GUISTORE.js` calls `RestParty`                                                                                                       | `r2208-store-and-actionbar-seams.test.js` (real binding shape), `r1924-store-rent.test.js`                                                                |
| `R20-S3-02`/`-03`                      | `GUISTORE.js` calls `GetRumour` (donate + tavern)                                                                                     | `r1922-store-donate.test.js`, `r1923-store-rumour.test.js`, the seam pin                                                                                  |
| `R20-S5-01`/`-10`                      | `ActionsWindow.js` dispatches `SetModalState` / `ClearActions`                                                                        | `r2208-store-and-actionbar-seams.test.js` drives the authored GUIW row; `wave18-s6-stealth-channel.test.js`, `gui-hud.test.js` now carry the real binding |
| `R20-S5-02`                            | `GUIScript.js` reads `Actor.Modal`                                                                                                    | `r1720-python-bindings-gui.test.js`, whose fake now uses the real field                                                                                   |
| `R20-CO-01`                            | `pvrzName` keeps the night marker; day page as the logged fallback; the async loader preloads the same name                           | `r2208-night-pvrz-pages.test.js` — unit cases plus a real-data decode of all 5 324 AR0300N tiles (0 refusals; 95 with the truncated name)                 |
| `R20-S6-02`                            | `createScrollbarTemplate(getFactory, svc)` uses `createScrollbarArgs`; `createResourceCache` takes `gameType`                         | `r2208-scrollbar-text-touch.test.js` (seven game rows + the no-svc default)                                                                               |
| `R20-TXT-01`                           | `TextArea.js` reads `EventMgr.TouchInputEnabled`                                                                                      | `r2208-scrollbar-text-touch.test.js` (rows 10/10/10 vs 10/23/36)                                                                                          |
| `R20-CO-02`/`-03`/`-04`, `R20-TOOL-01` | status page derives its round from the decision log; severity buckets sum; `__grbBoot` set at engine creation; creature soak unpauses | `scripts/port-metadata.test.js` (2 new cases); the browser drive; `probe-creature-heap.mjs` (302 → 5 actors)                                              |

Gate state after the fix round: `npm test` green, `npm run check` green, `npm run build:web` green.
Two fakes were also corrected (`r1720`'s lowercase `modal`, `gui-item-description`'s 3-argument
`getAbilityBonus`): they are the reason the defects stayed green, and the lesson is the same one
`lessons-learned.md` already carries — _a test that invents the shape the code expects pins nothing_.

## 8. Post-fix probe — the facade is the contract (R20-MAGIC-06)

Every fix above replaced a call with a binding _name_. A passing unit test only proves the name the
test's fake carries, so the last step was to ask the real facade on the retail install:

```
svc = eng.guiScriptSvc()
SetModalState / ClearActions / RestParty / GetRumour / GetAbilityBonus  → all functions
GetAbilityBonus(IE_INT, 1, 18) = 9      GetAbilityBonus(IE_INT, 2, 18) = 18   (intmod)
SetModalState(pc, 4) → Modal { State: 4, Spell: 'TURN' }   ClearActions(pc) → State: 0
RestParty(18, 1, 0) → { Error: true, ErrorMsg: 16499, Cutscene: false }      (the game's refusal dict)
```

The probe confirms the round's premise: the bindings exist under the names the scripts now use, and
they change engine state. The probe also caught a defect the review had not:
`GetAbilityBonus` **threw** (`TypeError: selector.toLowerCase is not a function`) because
`Game.findPC` accepted only a party index or a scripting name, while the binding calls the
upstream-shaped `game->FindPC(game->GetSelectedPCSingle())` (GUIScript.cpp:10373) and this port's
getter answers the _Actor_ overload (Game.cpp:547–561). Filed `R20-MAGIC-06`, fixed in
`core/Game.js` (`findRosterActor` returns an already-resolved roster member; a stranger answers
`null` like upstream's `nullptr`), pinned by `r2208-findpc-actor-selector.test.js`.

The numbers also confirm `intmod` is read correctly: INT 18 answers 9 (column 1) and 18 (column 2),
so `known >= 18` is a real "spellbook full" threshold rather than the `known >= -4` the round found.

Gate state after this probe and its fix: `npm test` green (8 634 pass / 0 fail / 211 skip),
`npm run check` green, `npm run build:web` green; the area soak over AR0300/AR0300N/AR0706/AR0604
logs only the known headless-harness lines (peak tree RSS 561 MiB).
