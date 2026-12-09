# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) and
[2026-11-20 action and level parity](archive/decisions-2026-11-20-action-and-level-parity.md) and
[2026-11-21 early parity](archive/decisions-2026-11-21-early-parity.md) and
[2026-11-21 party, actors and GUI](archive/decisions-2026-11-21-party-and-gui.md) and
[2026-11-21 inventory and actor rules](archive/decisions-2026-11-21-inventory-and-actor-rules.md) and
[2026-11-21 action and effect rules](archive/decisions-2026-11-21-action-and-effect-rules.md) and
[2026-11-21 save, GUI and boot](archive/decisions-2026-11-21-save-gui-and-boot.md) and
[rounds 1101–1124 (export window, dialogue law, hotkeys, spellbook, options)](archive/decisions-rounds-1101-1124.md) and
[2026-11-22 authored GUIW panel, options windows and proficiency flow](archive/decisions-2026-11-22-authored-guiw-and-windows.md) and
[2026-11-25 to 2026-11-27](archive/decisions-2026-11-25-to-27.md) and
[2026-11-28 to 2026-11-29](archive/decisions-2026-11-28-to-29.md) and
[2026-11-30 to 2026-12-03](archive/decisions-2026-11-30-to-12-03.md) preserve the earlier
entries, dates and headings.
[2026-12-03 to 2026-12-06 (r1748)](archive/decisions-2026-12-03-to-2026-12-06.md) holds the sweep and wave-13/early wave-14 entries, and
[2026-12-06 wave 14 and wave 15 (r1749–r1763)](archive/decisions-2026-12-06-wave-14-to-15.md) the batch entries of those waves, and
[2026-12-06 rounds 1766–1809](archive/decisions-2026-12-06-rounds-1766-1809.md) the depth census, the Phase-1 slices and the Phase-2 pin batches through r1809. Append new decisions at the end of this file.
Record the reason and authority for each decision. Put behavioral detail in
[engine specs](specs/) and use [port status](port-status.md) for progress.
When this log grows past ~500–700 lines, archive the older entries verbatim
into `archive/` (owner directive, round 864) — never edit past entries.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the direct core portable.** Use plain JavaScript ES modules and
  injected platform services. The direct `@grb/engine` port proceeds in
  dependency waves. The playable sim stays available during the transition
  to the direct engine. [Port roadmap](full-port-roadmap.md) ·
  [Platform interface](platform-interface.md)
- **Keep world raster and UI separate.** Canvas draws original bitmap art
  and world pixels. DOM windows and text, including world-space overhead
  text, project engine state. Existing web DOM IDs are an integration
  contract. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Run unit tests with and without the
  BG2 demo data, Biome and the web build before committing. The owner
  deferred Playwright until full code parity so the settled host can be
  tested against the direct runtime. [Repository rules](../../AGENTS.md)

## 2026-12-06 · r1810 — Phase 2 pin batch 22: the last seventeen rows; **Phase 2 closed**

`AlwaysBackstab` (303), `CanUseAnyItem` (302), `ChangeName` (103), `ChantBadNonCumulative` (137),
`DropWeapon` (264), `ExistanceDelayModifier` (294), `FistHitModifier` (288), `Identify` (149),
`LevelModifier` (96), `LuckNonCumulative` (133), `MeleeDamageModifier` (285), `MeleeHitModifier` (284),
`MissileDamageModifier` (286), `Reveal:Tracks` (307), `Sparkle` (41), `StoneSkin2Modifier` (314),
`Unlock` (125). All faithful.

**Phase 2's exit criterion is met: 274/274 BG2:EE-used opcode rows name a test** (matrix §4
`used-unpinned 0`). The 21 remaining name gaps are ids the BG2:EE data never resolves — other games'
names, kept in the matrix for the IWD2/PST phases. Found-issues **FX-9 closes** here.

Row notes worth keeping:

- `Unlock` stops at the **first** hit: a door under the effect point ends the handler even when its
  `LockDifficulty >= 100` (nothing opens, and the container branch is never reached) — pinned, because
  the "return at once" reads like an early-exit bug but is upstream's shape (`:4060–4085`).
- `DropWeapon`'s `Resource` short-circuits the mode switch entirely (`:7269–7286`); mode 1 is the
  _equipped_ slot, not slot 1.
- `Reveal:Tracks` memoises `Parameter2 = 1` before trying `DisplayTrackString`, and the string taking
  precedence over the tracker is the part that decides which of the two seams runs (`:7899–7925`).
- `StoneSkin2Modifier` is the golem row: `Parameter1 == 0` plays `EFF_E02` and expires; a live target
  gets `IE_STONESKINSGOLEM` plus `setGradient(fullstone)`, whose seven colour slots use the
  **sequential** `g |= g << 16; g |= g << 8;` fold — pinned against that formula rather than a
  one-expression approximation (the first pin attempt got exactly that wrong).

Matrix: **274/274 used rows pinned**; Phase 2 `CLOSED` in [`remaining-parts-plan.md`](remaining-parts-plan.md) §5.

## 2026-12-06 · r1811 — Phase 1 item 1.1 opens: the Actor.cpp audit and its first verdict

Phase 2 is closed (r1810), so the plan's next item is Phase 1 #1.1 — `core/Scriptable/Actor.cpp` →
`Actor.js`, the largest remaining hub and the file the boot → play loop touches every frame. The audit
is [`audit-actor-2026-12-06.md`](audit-actor-2026-12-06.md), opened before any fix (rule 20).

Census (`scripts/port-depth.mjs core/Scriptable/Actor.cpp`): 11,905 upstream LOC, 376 functions,
**60.7 % depth**, 40 flagged (2 `FEATURE-DROP`, 6 `SHALLOW`, 32 `UNCITED`, 3 `OVERLOAD`) and **one
unresolved** row.

That unresolved row is settled by reading, not by code: `GetClabIWD2` (`:687–712`) **is** folded into
`applyKit` (`Actor.js:5231–5236`) and behaves identically — `GetIWD2KitIndex` already selects by bit
membership and returns the entry's row, and because `indices`/`ids`/`clabs` are pushed together from
one `kitlist` pass, reversing the row through `indices.indexOf` lands on the same kidx; the `!kit`
"pure class" case falls through `indexOf(-1) === -1` to `entry.clab`, which is upstream's
`class2kits[baseclass].clab`. Recorded as `FOLDED` so the next census run clears it.

The flagged rows are ranked in the audit: **A1 `InitActorTables`** (522 upstream LOC vs 105 JS LOC and
eight feature flags absent from the body) first, then `ChunkActor` (28/2, no cite), `OverrideVVC`,
`UpdateDrawingState`, `GetSoundFolder`, `pcf_reputation`, `CheckConfusionOverride`, the `Actor`
constructor's `GameType` drop, and `GetArmorSkillPenalty`'s overload. The 32 `UNCITED` rows are cite
hygiene, the same shape as the FXOpcodes wave r1787.

No code change in r1811 — the next round starts A1.

## 2026-12-07 — r1812: Phase-1 item 1.1 opens — `InitActorTables` section map, and AC-1 (the iwd2 class-name swap)

Round A's census flags `core/Scriptable/Actor.cpp` at 60.7 % depth: `InitActorTables` is 522 upstream lines against 105
JS lines, the second-largest gap in the file. Reading the whole span (`Actor.cpp:1654–2305`) settles the question the
census raises: the gap is a **structural split, not missing behaviour**. The port distributes the single upstream
function across the module that owns each table — `boot.js` for the `hf(GFFlags.…)`-gated tables (`UpdateActorConfig`
flags, ability maxima, `damage`, `csound`, `mdfeats`/`featreq`, the iwd2 TOHIT tables), `Actor.js` for the instance
tables (`stateInvisible`, `checkAbilities`, `IWDSound`, `overlay`, `qslots`/`qslot2`) and `CharGen.js` for the class
system (`classes`/`clastext`/`xpcap`/`numwslot`, `clskills`/`kitlist` → `class2kits`, the 13 `isclass` bits). Full
section-by-section map: [`audit-actor-2026-12-06.md`](audit-actor-2026-12-06.md) §4.

One real defect fell out of that verification (**AC-1**): `InitActorTables` rewrites two entries of the global
`isclassnames` for iwd2 — `ISTHIEF` → `"ROGUE"`, `ISMAGE` → `"WIZARD"` (`:1664–1668`) — and `IsClassFromName`
(`:1561–1568`) resolves names through that mutated table. The port kept `ISCLASS_NAMES` frozen at the BG2 values, so an
iwd2 `classes.2da` row named `ROGUE`/`WIZARD` resolved to `-1`: `levelStats` stayed empty for that class, `classesiwd2`
got no entry, and the IWD2 TOIT/BAB lookup silently missed. Fixed the faithful way — the swap is part of
`InitActorTables`, so it stays there: `CharGen.js` gained `classNamesFor(iwd2class)` (a copy of the frozen list with the
two iwd2 names applied) and `isClassFromNameIn(names, name)`, and `initActorTables` builds one resolver for its own
passes. Nothing global is mutated, which keeps BG2 behaviour bit-identical. Pinned both ways in
`r1812-actor-iwd2-classnames.test.js`: with `LEVELSLOT_PER_CLASS` the ROGUE/WIZARD rows fill their class slots, without
it they stay 0 — so the test fails if the swap is either lost or applied unconditionally.

Found-issues row: AC-1 (fixed r1812). Next rows in the Actor audit: A2 `ChunkActor` (28 upstream lines, 2 JS lines, no
cite), then A3–A9 in the order listed in the audit doc.

## 2026-12-07 — r1813/r1814: the census's cite accounting, and AC-2 (the ability-score PCF second halves)

Two rounds that belong together, because the first is what made the second visible.

**r1813 — a census flag is a question, and the question was wrong.** `ChunkActor` was reported `UNCITED` while
its doc block cites `Actor.cpp:4240–4280` for a span of `:4241–4280`: `scripts/port-depth.mjs` extracted only
the _first_ number of a range, so a block cite that starts one line above the signature (on the `// NOTE:`
comment) counted as outside the span. The tool now keeps `endLine` and `citeCoversSpan` is an overlap test
(the plan's own rule — a flag is cleared by reading, never by loosening a threshold — applies to the flag's
_accuracy_ first). On `Actor.cpp` this dropped 40 flags to 20, and every cleared row was a false `UNCITED`.
The changed cite counts also re-ranked the name resolver for one row, which exposed that r1812 had renamed
`isClassFromName` to `isClassFromNameIn`; the upstream name is back (`isClassFromName(name, names =
ISCLASS_NAMES)`, the second argument standing in for the global table upstream mutates). Closest-to-upstream
naming is not cosmetic: it is what keeps the census pairing honest.

**r1814 — AC-2.** With the noise gone, `pcf_stat_wis`/`dex`/`con` stood out on real evidence: 1 JS line against
5–11 upstream lines each. Their missing halves are game rules, not bookkeeping — on 3ed games a stat change
moves the save it governs (`IE_SAVEWILL`/`IE_SAVEREFLEX`/`IE_SAVEFORTITUDE` by the modifier delta), on the 2ed
games wisdom moves `IE_LUCK` through `luckbon.2da` (+1 at 15, 18 and 25), and a constitution change re-derives
hp through `pcf_hitpoint` unless the delayed-HP timer is running. Ported verbatim (`Actor.cpp:1216–1251`),
reading `actor.third` — the port's stand-in for the file-static `third` set by `InitActorTables`
(`Scriptable.js:285`) — and keeping upstream's own `Timers.checkHP` gate, including the subtlety that a fresh
actor sits at `checkHP = 2` where `pcf_hitpoint` returns at `:1147`, so a con change only moves hp once that
timer has settled. Pinned in `r1813-actor-pcf-stat-bonus.test.js` (five halves, the 2ed `luckbon` delta, a
missing table as a no-op, the hp re-derivation and its suppression).

Census after both: 8 flags, 0 `UNCITED`, depth 60.9 %. The remaining rows are the audit doc's A5–A9 plus two
`OVERLOAD` pairings; nothing is unresolved except the documented `GetClabIWD2` fold.

Found-issues rows: AC-2, AC-3.

## 2026-12-07 — r1815: the Actor audit closes — A5–A9 are folds, overloads and two fidelity edits

Reading the last rows of the `Actor.cpp` census produced no new defect, which is the expected end state of an
audit: the flags that remained after r1813/r1814 were either structural folds or the census pairing the wrong
twin of an overload.

- **A5 `GetSoundFolder`** was already faithful (its four branches are pinned in `batch62-actor.test.js`); the
  one edit is fidelity to the port's own path model — the join now uses `PathDelimiterW` (`System/VFS.js:22`,
  modelling `VFS.h:54`) instead of a hardcoded `"/"`.
- **A6 `pcf_reputation`** matches `:905–931`, including the `fallen.2da` kit exception and both hood removals.
  Upstream's function-static cut-off is recomputed per call here; that cannot differ after load.
- **A7 `CheckConfusionOverride`** matches the action table; the DEBUG line at `:3991` was missing and is now
  there (rule 12's spirit: upstream's own trace should not be lost in the port).
- **A8** the ctor's `GameType` block is a **structural fold**: upstream lazily calls `InitActorTables()` when the
  game type changes; the port initialises at boot and injects the tables (A1's map), so no actor body reads a
  game type. Everything else in the ctor is ported.
- **A9 `GetArmorSkillPenalty`** is an **OVERLOAD artifact**: the flag pairs the 1-arg wrapper with the ref
  overload; the body (`getArmorSkillPenaltyParts`) matches the C++ line for line. Same story for
  `GetVerbalConstant` and `InvalidSpellTarget` — one merged JS function each, verified against both upstream
  bodies. The verbal bound now reads `Verbal.count` instead of a literal `100`.

Census at close: 8 flags, 0 `UNCITED`, depth 60.9 %, one documented fold unresolved (`GetClabIWD2`). Phase-1
item 1.1 is done; the audit doc's §8 is the record.

## 2026-12-07 — r1816: Phase-1 item 1.2 opens — Interface.cpp is the boot sequence, and its bare cites were half-claims

The `Interface.cpp` census (4,292 LOC, 166 functions, depth 46 %) reads alarming at the top: `Interface::Interface`
is 296 lines against 58 in `Interface.js`. Reading it settles the question the same way `InitActorTables` did — the
ctor **is the boot sequence** (plugins, video, the fifteen `AddSource` mounts, `LoadGemRBINI`, the item-type and
game-time tables, audio, fonts, sprites, the GUI script engine, the pathfinder scheduler). The port runs that order
in `boot.js` and keeps the state plus the `init*` helpers in `Interface.js`; every section was checked by name
against its home (audit doc §2). `LoadGemRBINI` is the same story one level down: it is split by _what it sets_
into `loadGemRBFeatures` + `loadGemRBINIScalars`, both cited and both already pinned. `SanitizeItem` and `Roll` fold
into the modules that own their data (`Inventory.js`, `RNG.js`) and `Interface.js` re-exports them, which is the
canonical-home rule, not a deviation.

The real finding is AC-4, and it is about evidence rather than behaviour. `Interface.js` writes **402** cites as
bare `:NNN` — the D-4b family — so the census cannot attribute them and ten bodies scored `UNCITED` on nothing but
formatting. Triage split them in two: 251 pointed at the right lines and only lacked the file name, while a third
of the rest had **drifted** (`AskAndExit` cited `:1093` for a body at `:1988–2007`; the whole `QuerySlot*` family
was 1–2 lines stale) and eleven bodies had no cite at all.

The safe half is now mechanical: `scripts/port-depth.mjs` gained `bareCiteEdits` and a
`--fix-bare-cites [--dry-run]` mode that names a bare cite **only when the cited line falls inside the span of the
upstream function the JS definition is paired with** — the census's own proof of attribution, never a guess. It
refused 151 cites (merged bodies citing neighbouring functions), which stay bare on purpose. The unsafe half was
read against the oracle and corrected one by one. Two fold-registry entries (`Interface::LoadGame`,
`Interface::AbilityTables`) plus the Actor audit's `GetClabIWD2` close both files' unresolved rows.

Census after: Interface **12 flags / 0 unresolved / 6 folded / depth 46.1 %** (from 27 / 3 / 4 / 46 %);
Actor 8 flags / 0 unresolved / 14 folded. Item 1.2's remaining inch is `InitAudio`'s `SOUNDS_INI`/`RESDATA_INI`/
`HAS_SONGLIST` branches, which belong to Phase 3's SDL/audio work, not to this file.

Found-issues row: AC-4.

## 2026-12-07 — r1817: Phase-1 item 1.4 — Map's debug rasters become engine code (and the cite list learns to continue)

Item 1.4's remaining work was two rows the r1774 slice had labelled "debug rasters, low priority". Reading them
showed the label was wrong in kind: they were not missing rasters but **host seams** — `drawDebugOverlay` and
`drawWallPolygons` called `services.*` and logged once when the host supplied none. Rule 13's order is port the
mechanism, make it the visible path, delete the stand-in, so both are ported now: the overlay builds upstream's
three palettes once and tiles the viewport exactly as `Map.cpp:1464–1584` does (including the `SIDEWALL`-index
write, the 16-entry material palette and the ramp that stops at 254), and the wall raster draws
`WallsIntersectingRegion(viewport, true)` with the disabled/live/cover-anims colours and the `WF_BASELINE` line.
The r1332 pins followed: the gate test now asserts the overlay's own `drawRect`s land between the weather and the
fog pass, and only `loadIniSpawn` is left as a seam on this draw path.

A tooling finding rode along (M-3). `UpdateSpawns` carries `(Map.cpp:2210–2219,2915–2932)` — a list that names
its file once — and `extractCites` kept only the first range, so a correctly cited body scored `UNCITED`. Cite
lists now continue across comma ranges, with the continuation required to end at a paren or clause boundary
(`Map.cpp:5, 6 levels of x` stays one cite) and the scan resuming after the named cite so a second named cite on
the same line still matches.

Census: Map **27 flags / 0 unresolved / depth 56.3 %** → **10 flags / 0 unresolved / 4 folded / depth 59.2 %**.
The ten survivors are measurement artifacts (four overloading JS bodies sharing one definition each, five compact
but faithful bodies), so item 1.4 closes. Eleven other `UNCITED` rows were plain cite hygiene, and `Spawns::Get`
joined the fold registry with its reason (each Map owns its spawns; there is no singleton).

Found-issues rows: M-1, M-2, M-3.

## 2026-12-07 — r1818: Phase-1 item 1.5 first slice — Game.cpp's roster accessors, and a finding withdrawn

`Game.cpp` re-censused at **52.4 % · 21 flags · 0 unresolved**, and every flag is a roster accessor. Reading them
one by one against the oracle ends in the same place the Actor and Interface files did: the C++ spends 11–13
lines on bounds checks and loops that the port writes in 1–4 lines with the same law, and a handful of bodies were
`UNCITED` only because their `// Game.cpp:NNN` sat at the end of the line (outside the scanned body) or was
missing. Ten doc cites added, six bare cites named by `port-depth --fix-bare-cites`; census **10 flags / 0
unresolved / depth 52.4 %**.

The round's real content is a **withdrawal**, and it belongs in the log because the process is the point.
`getPC(slot, onlyAlive)` reads like a bug: the port returns null when the _indexed_ PC is dead, while upstream
appears to walk to the next living member. It does not — `--slot` sits **outside** the `IsAlive` test
(`Game.cpp:233`), so the slot is the array position and a dead occupant ends the walk (unsigned underflow
upstream, a negative counter here). A fix was written, the focused test immediately disagreed, and the existing
`r1694-truthfulness-highs.test.js` pin ("DISPROVEN: getPC(onlyAlive) indexes the array, the dead consume a slot")
was the oracle agreeing with the port. The change was reverted, the doc comment now records the reading, and the
ledger carries **GM-1 disproven** rather than a silent deletion.

That is the value of a pin per law: the round cost one test run instead of a shipped regression.

Found-issues rows: GM-1 (disproven).

## 2026-12-07 — r1819: Phase-1 item 1.5 closes — AdvanceTime pinned, and the two readings that look like bugs

`AdvanceTime` (`Game.cpp:1429–1513`) is the one time path every rest, wish and scripted wait goes through, and
r1818's section-by-section read found the port faithful. This round turns that read into the pin file the plan
asked for (`r1819-game-advancetime.test.js`, six tests: hour-bucket gating, the heal-only suppression,
regeneration vs the constitution rate, the fatigue timers, the tileset movie — real change only, never for a
scripted one — and the familiar move gated on `AT_DAYNIGHT`).

Two readings are recorded because both look wrong at first glance and are not. First, `healOnly` is upstream's
_dictionary_ value 99: `RestParty` writes it around its repeat loop (`:1942`, `:1947`) and `AdvanceTime` reads it
(`:1436`). The port's `getDictionary` seam is a getter with no writer, so `RestParty` keeps a private
`#restHealOnly` flag instead and `advanceTime` consults both; nothing else reads that key, so the forms are
equivalent, and the deviation is now stated at the flag rather than left to be re-derived. Second, the transition
movie table is named for the state being _left_: entering night plays `daymovies` (`:1507–1511`). The first
version of the test asserted the intuitive way round and failed — the oracle won, as it should.

Banter needed no new work: `game-banter.test.js` (round 936) already pins `CheckBored`, `CheckAreaComment` and
`CheckPartyBanter` across their block flags, timers and target filters, and the rest/dream chain has
`r1594-game-rest-cluster.test.js`. The PST maze stays deferred to §11 by the plan's own text.

**Item 1.5 closes**: census 10 flags / 0 unresolved / depth 52.4 %, all compact-body or overload artifacts.

## 2026-12-06 — r1820: Phase-1 item 1.6 closes — the census learns where relocated laws live

(The r1819 heading above reads 2026-12-07; that commit is `2f8a6a18`, 2026-12-06 18:12 EET. This log is
append-only, so the correction is recorded here instead of edited in.)

`core/EffectQueue.cpp` is the first audited file whose _ledger target_ holds only half of it: the opcode
registry (`Init`, `FindEffect`, `ResolveEffectRefImp`, `RegisterOpcodes`) lives in `OpcodeRegistry.js`, while
every queue law lives in `EffectQueue.js`, which the census reaches by **relocation**. r1776 had already seen
the symptom (`AddEffect 458–650` paired with the 12-LOC insert helper, D-4c) and attributed it to the bare-cite
defect D-4b. It was two defects: D-4b hid the spans, and pass 2 — the "pair a renamed overload by the port's
own cite" rescue — searched only the target modules, so no amount of correct citing in `EffectQueue.js` could
ever pair `removeAllEffectsBySource` with `RemoveAllEffects(const ResRef&)`.

The fix keeps the resolver's design and widens its search: `planResolutions` remembers the modules
`fallbackScans` discovered and hands them to `bestCiteMatch` (`citeScans`, defaulting to `scans` so existing
callers and tests are unchanged). Nothing is fetched beyond what pass 1 already read, so the rule-21 retention
is the same scans the census already held. `RemoveAllEffects` now splits onto its two twins and `AddEffect`'s
dispatch lands on `addEffectToTarget`; EffectQueue depth rose 52.8 → 58.3 % on that change alone.

The second change is a flag refinement. OVERLOAD means "the name match landed on the wrong overload", and it
existed because a name-only pairing cannot tell a stub from a mis-pair. When the port merges two overloads on
purpose (`weaponImmunity(a, b, c)` serves both `WeaponImmunity` forms) and its doc block names both spans, the
row's own cite is that same proof — so `flagsFor` now requires `citesInside === 0` for OVERLOAD, exactly as it
already required `!byCite`. A cite inside the span is a claim by the port about what it mirrors; the census
should hear it.

Two truths came out of the read that the numbers had hidden. First, **the depth percentage has a ceiling per
file**: `depthPercent` divides by the file's LOC, but only function _bodies_ can score, and `EffectQueue.cpp`
spends 999 of its 2521 lines on comments, includes, the `fx_*` tables and the `MATCH_*` macros. The best
possible score is 60.4 %, so 58.3 % is 96.6 % of the reachable depth. Later audits must report that ceiling next
to the percentage, or "58 %" reads as "42 % missing" when it is 3 % missing. Second, `CountEffects`' opcode
form ends at `:2227`, not `:2234` — the old cite silently spanned `GetEffectOrder`. Corrected, with the twin
spans filled in for the other nine bodies whose only cite sat in a doc block the span check could not read in
the form written (`:1963–1977 / :1979–1986` is not a list `extractCites` reads; `:1963–1977,1979–1986` is).

No engine behaviour changed this round: the flags that remained were presentation, every residual size gap was
read branch by branch (the audit §6.4 names each), and the laws the new doc cites describe — an unresolvable
EffectRef yields the neutral value — are now pinned by
`packages/engine/test/r1820-effectqueue-ref-overloads.test.js`, mutation-checked against four deleted guards.
The `FOLDED` entry for `DecreaseEffect` was re-pointed (`EffectQueue.js:1948` → `:1964`) because the doc cites
moved it; a stale line in a registry is a trap for the next reader.

**Item 1.6 closes**: 102 functions, 0 flags, 0 unresolved, 1 folded, depth 58.3 % (ceiling 60.4 %), 96.6 % of
reachable depth.

Re-baseline note (same round, from the tool fix): `npm run port:ledger` moved two other records, and both moves are
cite-backed rather than accidental. `core/Interface.cpp` went **46.1 → 49.8 %** — six rows that pass 2 could not place
because their bodies live in relocated modules now pair by their own cites (`ItemDragOp`, `GetWorldMap` ×2,
`QuerySlottip`, `ApplyEffectQueue`, `Interface` itself → `boot.js`), all at ratio 1.00. `plugins/SDLVideo/SDLVideo.cpp`
went **58.7 → 58.5 %**, a _decrease_, and it is the honest number: `SDLVideo::BlitSprite` (`:368–374`, the three-line
"subtract the frame origin, then `BlitSpriteClipped`") used to pair by name with the 15-line `Video::BlitSprite`
convenience (`Video.cpp:178–202`), inflating the file; it now measures `blitSpriteRegion` (`Video.js:415`), the body
whose doc names that span. This is the D-4b warning made concrete — cite pairing moves files in both directions — and
the direction that lowers a number can be the correction.

## 2026-12-06 — r1821: Phase-1 item 1.7 closes — the census learns to ask where a cite points

The r1820 lesson was that the census could not see relocated laws. This round's lesson is one level up:
a cite can point at a _different function_ and still pass every check we had. `check-oracle-cites`
proves the cited line exists; the depth census reads whether a cite overlaps the row it is measuring.
Neither notices that `DrawFormation` (`GameControl.cpp:241–247`) was documented as `:155–170` — a span
inside `GetFormationPoint`. Four rows in `GameControl.cpp` were like that (the draw path: formation,
reticle, reticles, tracking arrows), plus a span two lines past a closing brace, plus three functions
carrying **two** consecutive `/** */` blocks where an annotation pass had prepended its note instead of
merging it — and the prepended span was the wrong one every time. That is a documentation defect with a
real cost: the file's seven `UNCITED` flags were read for two rounds as "conversion artifacts" when they
were the instrument trying to say the citations were lying.

So the instrument grew a report-only mode instead of a habit: `port-depth --cite-outside` lists, for each
resolved row, the doc cites that overlap **none** of the spans the JS body is paired with. A merged
overload accepts either half (the `weaponImmunity` precedent), and a cite that is a sub-rule inside a
larger upstream body still shows — it is a question, not a verdict, and the mode never edits and never
fails a gate. On GameControl it went 11 → 4 (the four explained in audit §5.2), and repo-wide it reports
369 cites in 26 files, now ledger row CIT-1 so each file audit triages its own rather than a bulk sweep
doing damage the D-4b note already warned about.

The file also held one real gap, of the kind rule 13 exists for. `OnMouseOver`'s `PulsateBorder` lambda
(`:1308–1319`) toggles the hovered party member's portrait-button pulse and border; the port called a
`services.pulsateBorder` hook that boot wired to a `guiHooks.pulsateBorder` which was `null` — an unwired
stand-in, the twin of w9-EFFECTS-2's `displayDispelFeedback`, so twelve branches of engine law never ran.
The engine owns windows, controls and `Button.enablePulsating` (`Button.cpp:151–158`), so it is now engine
code: `pulsatePortraitBorder` (the lambda body, with upstream's `dynamic_cast<Button>` as a structural
test — `instanceof` would close the GameControl → Button → Control → Interface cycle)
plus `GameControl.pulsateBorder` doing the `GetWindow(0,"PORTWIN")` + `GetControl(InParty - 1)` lookup,
and the seam is deleted. Four tests pin it, mutation-checked against both guards.

**Item 1.7 closes**: 96 rows, 0 flags, 0 unresolved, 1 folded, depth 65.8 % against the file's own 66.5 %
ceiling — 98.9 % of reachable (`OnMouseOver` reads 12/15 because its lambda body now lives in
`pulsatePortraitBorder`: the census measures one function's shape, and the split is what made the law
pin-able). Two Phase-1 files are now measurably at their ceiling (EffectQueue 96.6 %,
GameControl 98.9 %), which is what "the file has no room left" looks like in this instrument; the
remaining flags elsewhere are documentation questions first, engine gaps second.

## 2026-12-06 — Phase 1 closes with r1821 (items 1.1–1.14)

Fourteen files, each closed the same way: a whole-file census, every residual row read branch by
branch, every cite checked against the oracle, and a pin for whatever moved. What the phase learned is
now in the tools, not in a habit: the census can reach a law the ledger places in another module
(r1820) and it can ask where a cite points (r1821). It also learned to distrust its own percentage —
each audit now reports the file's _body-LOC ceiling_ next to the depth, because a 58 % file with a
60.4 % ceiling is 96.6 % done, and saying "42 % missing" about it wastes a round.

Phase 1's last two files are the cleanest evidence: `EffectQueue.cpp` 58.3 % of 60.4 % (96.6 %) with 0
flags, 0 unresolved, 1 folded; `GameControl.cpp` 65.8 % of 66.5 % (98.9 %) the same. The remaining
phases start from §6 (the four must-port partials), then §7 (verification debt) and §8 (the engine owns
the GUI) — both of which the new instrument feeds directly.

## 2026-12-06 — the census reads one preprocessor arm, and Phase 3 opens with VFS (r1822)

`core/System/VFS.cpp` had read 18.4 % for two rounds on the strength of a 350-LOC `ResolveCase` row.
It was not a port gap. The function's public entry (`VFS.cpp:349–375`) tests `CaseSensitive` inside
both arms of `#ifdef WIN32` / `#else` (`:352–356`), and **both arms open a brace**, so a brace match
saw two opens and one close and swallowed the next ~350 lines — which also produced the four
unresolved `DirectoryIterator` rows. This port never builds Win32 (rule 14), so the honest
measurement is one arm.

`scripts/port-depth.mjs` therefore gained `selectBranches(source)`: a same-length text (offsets and
line numbers preserved) in which a `WIN32`/`_WIN32` conditional's own arm is blanked and its `#else`
kept, an `#ifndef WIN32` arm is kept and its `#else` blanked, every other conditional keeps its
**first** branch (what an `__APPLE__` block assumes on the dev host), and nested conditionals obey
their parent. `scanCppFunctions` masks that text. The whole `--all` blast radius is **4 of 26 files**
and each move is explainable, so the re-baseline is recorded rather than avoided: `VFS.cpp`
25.4 → 30.8 %, `Interface.cpp` 49.8 → 49.7, `SDL20Video.cpp` 44.1 → 41.6 (its Win32/SDL1
`BlitSpriteNativeClipped` body, 41 → 15 upstream LOC, stops counting — depth credits at most `up.loc`
per row, so a file cannot earn more credit than the built arm is worth) and `SDLVideo.cpp`
58.5 → 58.2. The two driver drops are the metric telling the truth about code we do not build; they
are not compensated.

Two pairing gaps fell out of the same read. A C++ constructor is `up.name === (up.qualifier ||
className)` — `DirectoryIterator::DirectoryIterator` belongs to the class, not to the file `VFS` — and
`FOLDED` keys accept `File.cpp:Name#index` so the move ctor (no JS counterpart) folds while the path
ctor keeps its body.

The file itself needed one real fix: `makeDirectories` matched a literal `/[^/]+/`, while
`MakeDirectories` (`VFS.cpp:463–478`) explodes on `PathDelimiter`, skips empty parts, creates each
prefix from the start of the string and stops at the first refusal (`:471–473`). Output is identical
on a POSIX host — which is exactly why it survived — but a hard-coded delimiter in shared engine code
is the kind of host assumption rule 15 forbids, so it now walks `PathDelimiter`. Seven `UNCITED`
flags were prose cites (`":318–347 static walk, 349–375 public entry"`) that `extractCites` cannot
read; the numbers are now in list form. `BundlePath` stays `SHALLOW` on purpose (CFBundle is a macOS
platform API behind the host seam), and the mmap pair stays the r1288 deviation.

**§6 row 1 closes**: 30 functions, 30.8 %, 0 unresolved, 1 folded, 1 flagged-by-design.
Pin: `r1822-vfs-round.test.js` (6, mutation-checked) + the four new `port-depth` tests.

## 2026-12-06 — TlkOverride: compaction is the deviation, and §6 row 2 closes (r1823)

Plan §6 row 2 asked a question: port the TOT segment free list (`ClaimFreeSegment`/`ReleaseSegment`,
`TlkOverride.cpp:163–189,191–203`) or record the port's compaction as the deviation. **Recorded.** The
reason is that compaction is not a shortcut around the law, it is another representation of it. Every
reader (`GetLength`/`GetString`, `:56–109`) follows a live entry's next-pointers and never visits a
free segment — `ReleaseSegment` unlinks a chain before pushing it onto the list — so a TOT without
holes reads identically, and the compact writer keeps the one datum other code knows about: the
free-list head in the TOT's first dword (`:186–187`), `INVALID_OFFSET` when there is nothing free.
What genuinely differs is storage: a GemRB cache TOT keeps holes and is flushed to `CachePath` as it
is edited, while an override here lives in memory until the save archive is written. That is stated at
the class, with the reason, per rule 1/13 — not left as a `TODO(unverified)`.

`GetAuxHdr`/`GetAuxTlk` (`:287–337`) are the same seam one level up: boot reads the save archive's
`default.toh`/`default.tot` through the platform filesystem and hands the bytes to `Init`, and `Init`
ports the size validation itself (W10-PLG-15). Both are folded in `port-resolve.mjs` with that reason,
so the census stops calling them unresolved.

The three remaining `SHALLOW` rows are answered rather than inflated: `LocateString`'s linear TOH scan
is a `Map` (first entry wins for a duplicated ref, enforced at load), `ResolveAuxString` returns the
empty string that upstream malloc's (`:269–284`), and `GetNewStrRef` defers its TOH row to the save
(`serializeAux` materialises every row). Depth therefore reads **47.2 %**, lower than the 49.9 % the
census showed while the folded rows were credited to the class doc — the number is smaller because it
is no longer counting another body's lines.

**§6 row 2 closes**: 13 functions, 0 unresolved, 4 folded, 3 `SHALLOW` with named reasons. Pins were
already in place (`tlk-override.test.js` 12 tests, `r1690-wave10-plugins.test.js` TOT validation,
`r1705-p2-bounds.test.js`, `r1405-tlk-rule12-logs.test.js`); this round changed no behaviour.

## 2026-12-06 — TTF: the face seam's contract, and a 0 % that was a stale fold (r1824)

The plan's row 3 asked for "FreeType hinting parity and missing-glyph coverage over the platform face
raster service". Hinting is FreeType's; what this side owns is telling a host **which** FreeType
behaviour to emulate. That contract was unwritten, so it is now at `TTFFont.getGlyph`:
`FT_LOAD_DEFAULT | FT_LOAD_TARGET_MONO` (`TTFFont.cpp:82`) then `FT_RENDER_MODE_NORMAL` (`:118`) —
the normal-render coverage of a mono-target load — with `FT_Get_Char_Index == 0` and an empty bitmap
both meaning "alias to the space" (`AliasBlank`, `:23–26`). The iconv step (`:31–47`) is deliberately
absent: JS strings are already decoded at the TLK boundary, so the code point reaching the glyph is
the post-iconv value and a second conversion would be wrong. `Paletted8Bit(palette, true, 0)`
(`:155`) is `applyPalette(..., 0)`.

One real defect: `GetKerningOffset` passed the seam's value through, while upstream returns
`(int) (-kerning.x / 64)` (`:174`) — truncated toward zero. The web adapter happens to round, so
nothing looked broken; a host returning fractional pixels would have fed a fraction into `Font`'s
`advance - kerning`. Now `Math.trunc`ed, with the unit (pixels, not 26.6) and the sign (positive =
tighter pair) written down.

The manager read **0 %** for a reason worth recording: `Import`, `Close` and `GetFont` were folded to
the free `loadTtfFont` helper — true when that helper _was_ the port, stale since the class landed in
r1743. The class methods are the port and pair by name, so the folds are deleted and the file reads
32.8 % with no code change: a fold outliving its scaffold hides a finished file. Two deviations are
now stated at the class instead: the face opens in `getFont` (the seam is one `loadFace(bytes,
pxSize)` call, so a bad font fails there rather than at `Import`), and each `getFont` opens its own
face — upstream keeps one `FT_Face` and `FT_Set_Pixel_Sizes` retargets it (`:114`, `:130–147`), so a
second size silently changes glyphs the first font has not rasterized yet. A font here keeps the size
it was asked for. `loadFT`/`destroyFT` fold to the host loader: there is no process-global library.

**§6 row 3 closes**: `TTFFont.cpp` 22.4 % of a 37.2 % body-LOC ceiling, `TTFFontManager.cpp` 32.8 % of
49.4 %, both 0 unresolved, 0 UNCITED; the remainder is FreeType and iconv. New pins:
`r1824-ttf-font-round.test.js` (4, mutation-checked).

## 2026-12-06 — the SDL drivers' first slice: wrong cites, and a law nobody exercised (r1825)

`--cite-outside` paid for itself on the SDL driver files: **16** cites pointed at bodies they do not
overlap, in two constant-shift families (`SDLVideo.cpp` +13/+14 lines, `SDL20Video.cpp` −5 for the
buffer accessors and +17 for the whole input/state family) plus one cite to the wrong function. They
were invisible to `check-oracle-cites`, because every cited line exists — it just belongs to a
neighbour. This is the CIT-1 ledger row's first plugin tranche, and the pattern to expect: a block of
numbers copied once and never re-anchored.

Two rows were genuinely absent. `CalculateCustomFullscreen` (`SDL20Video.cpp:259–277`) computes the
KMSDRM soft-fullscreen size and `SetFullscreenMode` (`:1078–1104`) uses it; the port carried a comment
saying "no custom fullscreen size" because the probe that calls it is unreachable — the SDL proxy's
`SDL_GetWindowWMInfo` never reports KMSDRM. Unreachable from _today's_ hosts is not a reason to drop
the law: the arithmetic and the branch are now ported and pinned over the software SDL, and a host
that does report KMSDRM (a Node/SDL build, say) gets upstream's behaviour without a new round. Rule 23
still holds — nothing here bends the driver to a host; the probe is what would change in `@grb/sdl` if
it ever mattered.

`SetSurfacePalette` needed no code: it is exported from `SDLSurfaceSprite2D.js` beside its only
caller. `SetWindowIcon` cannot be built: `BAKE_ICON` is on for upstream's default Linux build
(`cmake/Helpers.cmake:601`), but its bytes are generated at configure time from `gemrb.png`, an asset
this port does not carry. Both are folded with those reasons.

**Row 4 is not closed**: five `SHALLOW` rows remain (`CreateSDLDisplay`, `RenderCopyShaded`,
`SwapBuffers`, `DrawRawGeometry`, `CreateSprite`). They are the proxy-shaped ones, where the branch
count lives in `packages/sdl`; that is the next slice, and the audit lists each with its numbers.

## 2026-12-06 — Phase 3 closes: the last two census faults, and the proxy grows WM info (r1826)

The SDL driver row was five `SHALLOW` flags at the end of r1825 and none at the end of r1826, on
almost the same code. Two measurement faults were carrying the whole story:

- **A directive is not a branch.** `bodyMetrics` counts `if`/`case`/ternary/`&&`/`||` over the masked
  text, and `maskSource` blanks comments and literals but not `#if` lines — so every `#if` inside a
  body was counted as an `if`. `CreateSDLDisplay` has nine directives in its body, which is exactly
  the 19-branch-vs-11 gap that tripped the 60 % SHALLOW rule. `selectBranches` already chose an arm;
  it now blanks every directive line, so the count is of code.
- **A build option is not a platform fact.** "Keep the first branch" kept every `#if
USE_OPENGL_BACKEND` arm, inflating `CreateSDLDisplay` to 98 upstream LOC and `RenderCopyShaded` to
  92 against a port that builds neither — GemRB's default is `OPENGL_BACKEND "None"`
  (CMakeLists.txt:53). `BUILD_DEFINES` now states the build under measurement: `USE_OPENGL_BACKEND`,
  `USE_OPENGL_API`, `USE_GLES_API`, `USE_TRACY` false, `BAKE_ICON` true (upstream's default Linux
  build defines it, cmake/Helpers.cmake:601), beside the two Win32 entries.

The re-baseline is 5 files (`VFS.cpp` 30.8 → 26.7 and one more function recognised — `readonly_mmap`
becomes its own row; `Inventory.cpp` 64.8 → 65.5; `Interface.cpp` 49.7 → 49.4; `SDLVideo.cpp` 58.2 →
59.4; `SDL20Video.cpp` 44.3 → 47.9 mid-round, 43.5 → 47.9 across it). VFS's drop is the same honesty
in the other direction: directive lines were never body LOC, and its JS is larger than upstream's rows,
so the per-row cap had been flattering it.

With the measure honest, the last open law could be ported instead of excused. r1825 skipped the
KMSDRM probe because the proxy's `SDL_GetWindowWMInfo` always answered `SDL_FALSE`; rule 23 says the
proxy is what changes, so it now reports `info.subsystem` from a host `getWindowWMInfo()` hook and
answers `SDL_FALSE` when the host has none — the canvas path. `SDL_SYSWM_KMSDRM` is **13**, not the
fifth value: `SDL_syswm.h` keeps MIR for ABI compatibility, so the enum is not alphabetical (checked
against the SDL2 header on this machine). The probe block is ported verbatim: measure the display
through a temporary fullscreen attempt, `CalculateCustomFullscreen`, log, leave fullscreen. One
ordering deviation is now stated where it happens: upstream calls `SDL_RenderSetLogicalSize` and
`SDL_GetRendererInfo` before its null-renderer check and would dereference null on failure; the port
checks first.

**Phase 3 closes** with all four rows done: VFS 30.8 % (1 flagged by design), TlkOverride 0 unresolved
with compaction recorded, TTF 0 unresolved with the seam contract written down, SDL drivers 0 flags at
59.4 % and 47.9 % of their ceilings. Next: §7 (verification debt — the 491 markers, starting with the
21 that name a missing test) and §8 (the engine owns the GUI).

## 2026-12-06 — §7 opens: the marker grammar was wrong, and the ratchet exists now (r1827)

The verification report's first number of the phase was 491 unsupported `verified` markers. The plan
predicted the 21 that name a missing test were "false records, not missing work"; both halves of that
were true. 15 of them named a test **plus** something else — a second file
(`game-banter.test.js, r1569-game-banter-branches.test.js`) or a trailing note
(`r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored per rule 12`) — and the checker took
the whole parentheses as one path, so a correct record read as a missing file. `namedTests` now
extracts every `*.test.js` from the marker and the record counts only when **all** named files exist
(the report names the missing half otherwise). Three markers genuinely named prose — `(multiclass clab
application)`, `(host blit)`, `(host polygon)` — and all three laws really are pinned
(`actor-verify.test.js`, `batch65-container.test.js`, `batch63-highlightable.test.js`), so those are
re-pointed rather than downgraded. One named a renamed suite (`gamecontrol-selection.test.js`).

The number moves 220 → **241** verified and 491 → **470** unsupported with no code change, which is
exactly why the second half of the round matters: a "verified" tier nobody compares is a tier that
drifts. `verify-status --strict` now ends `npm run check`, comparing `{verified, unsupported}` against
[`verification-baseline.json`](verification-baseline.json). Losing a pin or gaining a false marker
exits 1 and names the number that moved; improving prints `--update-baseline` so a round lowers the bar
deliberately, in the same commit as the work. Proven both ways (a baseline of 300 fails, the real
baseline passes).

What remains is the honest debt: 470 markers whose methods have bodies and no test. §7.1 step 2 is the
work — pin, downgrade to `reviewed against upstream`, or reopen with a found-issues row — biggest
groups first (`CharAnimations.js`, `CharGen.js`, `FogRenderer.js`, `Game.js`, `EffectQueue.js`,
`GUIScripts/*`).

## 2026-12-06 — §7.1 step 2 begins: 49 markers pinned by evidence, not by inference (r1828)

The 470 unsupported markers are not one problem. Splitting them by file ([`found-issues.md`](found-issues.md)
MK-1…MK-5) shows three kinds: markers whose suite exists under another name (VFS's nine, all in
`batch49-vfs.test.js`; TlkOverride's seven in `tlk-override.test.js`; GameScript's ten in
`game-script.test.js` + `script-tick.test.js`), markers whose _neighbouring_ law is pinned but whose own
branch is not (the EffectQueue evasion feedback), and markers for pure helpers nobody ever tested
(`ScaleDeltas`/`NormalizeDeltas`, the child-blocked status pair, `AdjustPositionX/Y`, `QueryMaterial`,
`RebindPropPtr`).

The rule this round ran on: **a marker is cleared only when a test names the symbol and asserts its
branch.** A name appearing in a comment or in an import list is not evidence — `NormalizeDeltas` was
mentioned in `upstream-pathfinder-pins.test.js` only as the historical cause of an old bug, which is
precisely how a false "verified" record is born. Where no such test existed the pin was written
(`r1828-effectqueue-evasion-feedback.test.js` 4, `r1828-pathfinder-helpers.test.js` 7,
`r1828-tileprops-helpers.test.js` 2), and each new test asserts both the law and its control: up-row
before down-row in `AdjustPositionX`, `size <= 2` taking the radius fixup while `size 5` scans the
circle, `SourceType != 2` keeping the `Evaded2` message, and `copyFrom` owning an independent buffer.

That last pair is the reason this phase earns its rounds: writing the pins re-read behaviour against the
oracle, and all of it matched (`PathFinder.h:245–256`'s `GEM_LIKELY(size <= 2)` split is ported exactly;
the evasion block returns `FX_NOT_APPLIED` on every branch). Nothing was "fixed" to make a test pass —
the value is that the tier now says so with a file name, and `verify-status --strict` keeps it saying so.

The count moves 241 → **290** verified, 470 → **421** unsupported, with no engine behaviour change: this
is record repair, deliberately separated from the code rounds so a future reader can tell which
`verified` markers were earned in which round. The next batch takes the concentrated groups
(`CharAnimations.js`, `FogRenderer.js`, `ScriptLinks.js`, `Inventory.js`, `Container.js`, `Movable.js`)
and expects more of the third kind — helpers with real laws and no test.

## 2026-12-06 — §7.1 step 2, second batch: a pin can be faked by a name, not just by a comment (r1829)

Thirty-eight more markers cleared, and this batch produced the sharpest lesson of the phase so far:
**the same name in two tables reads as a pin.** `ScriptLinks.js` registers both an _action_ `bitglobal`
and a _trigger_ `bitglobal`; `action-links-bit-verify.test.js` builds its handler map from `actionLinks`
and asserts the action's SetBits law. A grep for the symbol finds it, a reader nods, and the trigger row
stays `verified, unit-tested` with nothing behind it. All eight trigger markers in that file were in
that state (three of them "covered" by action tests). The fix was a new pin file that looks handlers up
in `triggerLinks` — the table the marker documents — and asserts each trigger's own law, including the
unsigned `0x80000000` case in `globalbandglobalexact` and `setmarkedspell`'s refusal to overwrite an
existing mark.

The rest of the batch was ordinary record repair at scale: Inventory's eight markers live across seven
suites (sanitize/killSlot in `inventory-verify.test.js`, `InvalidSlot`'s FATAL level in
`r1500-error-sites.test.js`, store adds in `r1538-…`, steal search in `inventory.test.js`, shield and
dump in `inventory-shield.test.js`), and Container/Movable's fourteen are covered by
`batch65-container.test.js`, `r1610-container-groundicons.test.js`, `batch63-highlightable.test.js`,
`movable.test.js` and `movable-verify.test.js`.

One law genuinely had no test: `FogRenderer::DrawVPBorders` (FogRenderer.cpp:343–387). Writing its pin
also settled a question that would otherwise have become a false found-issue later — its loops bound on
`r.w`/`r.h` while drawing an 8-pixel strip, which looks like a port bug; upstream does exactly the same
(`:351,361,369,383`) because the strip is the clip region, not the loop range. `r1829-fog-borders.test.js`
pins that shape on all four sides plus the missing-video skip.

Count: 290 → **328** verified, 421 → **383** unsupported. Next is `StatTriggerLinks.js` (124 markers):
its markers sit on individual trigger bodies that were translated in bulk, so it gets a dedicated
slice — read the bodies against Triggers.cpp, pin by family, and downgrade or reopen what does not
hold — rather than a re-point pass.

## 2026-12-06 — the StatTriggerLinks slice: a file of 108 markers is a family list, not a batch (r1830)

`StatTriggerLinks.js` is where the verification debt concentrates (108 bare markers, more than the next
three files together), and it does not fit the re-point shape that closed 87 markers in r1828/r1829. Its
markers sit on the registration rows of individual triggers — `["numcreaturelt", numCreaturesLT, 0]` —
and most rows are thin wrappers over shared closures. So the file is being read as a family list, one
family per round, with the body checked against Triggers.cpp before any marker is touched.

The count family came first because it has the only real arithmetic in the file: the `*MyLevel` trio
reads `GetXPLevel(true)` and switches between `GetObjectCount` and `GetObjectLevelCount` on
`int0Parameter` (Triggers.cpp:2416–2479), and `NumCreatureVsParty` subtracts the party size _before_
comparing (:2481–2500). The port matches all of it, including `NumCreatureLT/GT` deliberately ignoring
LastTrigger — upstream's own NOTE says no caller relies on it. Eleven markers now name
`r1830-count-triggers.test.js`, which asserts both count sources and the non-actor gate rather than only
the happy path.

The slice also produced a second fake-pin class, sharper than r1829's table collision: **a producer-side
test is not a handler pin.** `event-triggers.test.js` emits `TRIGGER.triggerclick` and
`batch69-scriptable-casting.test.js` emits `TRIGGER.spellcast`; both looked like coverage of the
`triggerclick`/`spellcast` rows, but the emission tests prove the _event_ arrives, while the handler law
is what it does with `trigger.objectParameter`. Ten markers in this file read as mentioned for that
reason; none of them is pinned. Only `areacheck` was a genuine handler test — and it turned out to have
no marker of its own.

Count: 328 → **339** verified, 383 → **372** unsupported. Next: the item family
(`objitemcount*`/`partyitemcount*`/`hasitem*`/`checkitemslot`/`hasitemequiped*`), which needs real
inventories and item headers, then events and the state/time block.

## 2026-12-06 — alias rows are laws too: identity is the claim (r1831)

Twenty more StatTriggerLinks markers, in two kinds. Eleven are spellings that point at the same handler
(`objitemcounteq` → `numItemsEqual`, `checkitemslot` → `hasItemSlotTrigger`, `hasitemequiped` →
`hasItemEquippedTrigger`, …): their law is _identity_, so `r1831-alias-triggers.test.js` asserts
`handlers[alias] === handlers[canonical]` and names the canonical's own suite beside it in the marker.
Six are area/sight/modal/name aliases, same treatment. Three were canonical laws with nothing behind
them at all — `modalstate`, `calledbyname`, `inwatcherskeep` — and now have behaviour pins: the ieWord
mask on ModalState's int0 and its sender-vs-target choice, CalledByName's case fold with
`variable0Parameter` taking priority over `string0Parameter`, and AreaStartsWith.

That last one is the round's worthwhile reading. The function is _named_ `AreaStartsWith`, its comment in
upstream calls the prefix "lame", and the port's body compares whole refs for equality with an `ar30`
default — which looks like a port that mistranslated a prefix test. It is not: upstream compares
equality too (`arearesref == tar->GetCurrentArea()->GetScriptRef()`, Triggers.cpp:2877). The pin asserts
the non-match of "AR3000" against "ar30", so a later reader who "fixes" the name's promise fails a test
instead of silently changing behaviour.

Count: 339 → **359** verified, 372 → **352** unsupported. StatTriggerLinks is down to ~88 bare markers;
next are the item families that need real inventories, then events, dialogs and the state/time block.

## 2026-12-06 — the probe must ask the right question: "calls the handler", not "mentions the name" (r1832)

Two things came out of the stat-comparison family. The pins first: `Internal`/GT/LT bound `int0` at 15
before reading `IE_INTERNAL_0 + idx` and compare a _signed_ stat against `int1Parameter`
(Triggers.cpp:3145–3188); `ClassLevel` and `LevelInClass` deliberately take opposite operand orders
(:2698–2787) so one shared comparator would invert both if the flag were dropped; `MovementRate`
collapses to 0 when the actor is immobile (:4341–4384); `UnselectableVariable` accepts non-actors
(:2789–2814); `CombatCounter` compares unsigned. `r1832-statcompare-triggers.test.js` asserts each of
those, including the refusal cases, and 17 markers now name it.

The second thing is a method correction. r1830's survey asked whether a trigger's _name_ appeared in any
test file; that found 16 markers with "evidence" and 61 without. Asking instead whether a test **calls
`handlers.<key>(`** — the only thing that can pin a handler — found 14 of the 61 already pinned by
`stat-trigger-links-verify.test.js` (with `istouchgui` in `touch-static-parity.test.js`). The name
search had missed them because that suite names several triggers only inside test titles and local
helpers. So the earlier count of "unmentioned" over-reported the debt by ~14: a substring search proves
nothing either way, while a call-site search is close to proof and a read of the assertion is proof.

Count: 359 → **390** verified, 352 → **321** unsupported. StatTriggerLinks keeps ~46 markers with no
handler call anywhere — the real remainder, mostly event/casting/item-in-inventory laws that need
richer stubs.

## 2026-12-06 — the state-flag family, and three places where the obvious reading is wrong (r1833)

Thirteen more StatTriggerLinks markers. Ten needed a pin: `IsFacingSavedRotation`, `OriginalClass`,
`StoryModeOn`, `IsInGuardianMantle`, `AreaRestDisabled`, `FallenPaladin`/`FallenRanger`,
`IsPlayerNumber`, `PCCanSeePoint` and `IsCreatureAreaFlag`. All ten are one-line laws, but three of them
punish a guess and are worth naming: the fallen pair reads the **sender**'s `IE_MC_FLAGS` (upstream's
`Scriptable::As<Actor>(Sender)`, not the resolved object), `AreaRestDisabled` returns **1** when the
sender has no map (upstream's guard, easy to "fix" into 0), and `IsPlayerNumber` resolves
`GetPC(int0-1, false)` — a 1-based slot whose result is then compared by `InParty`, not by pointer.
`r1833-actorstate-triggers.test.js` asserts each of those, with the fallen pair also asserting the
sender-vs-target control.

The other three were alias rows over `haveSpell`/`knowSpell` (`havespellres`, `haveknownspell`,
`haveknownspellres`); `stat-trigger-links.test.js` already exercises those handlers on the resref, the
int0 id and the id-0 "any spell" arms, so the markers now name it.

Count: 390 → **403** verified, 321 → **308** unsupported. StatTriggerLinks is down to ~33 markers — the
hard remainder: events (`triggerclick`, `failedtoopen`, `traptriggered`, `turnedby`, `secretdoordetected`),
casting (`spellcast*`) and inventory-backed item laws. Those need stubs that model the event/queue state,
not just an actor's stats, and are the next family.

## 2026-12-06 — §7 finally pays for itself: SecretDoorDetected was dead in both states (r1834)

The event-trigger family looked like pure record repair: ten markers, each row a thin dispatch over
`MatchTrigger`/`MatchTriggerWithObject`. Writing the pin found a **P1**: `SecretDoorDetected` compared
`door.isOpen() === trigger.int0Parameter`. `isOpen()` returns a boolean; upstream compares
`door->IsOpen() == parameters->int0Parameter` (Triggers.cpp:4847), where C++ promotes the `bool` to
`int`. Under `===`, `true === 1` and `false === 0` are both false, so the trigger could not match in
either state — every secret door in the game was unreachable from script. The fix normalises both sides
(`Number(door.isOpen()) === (trigger.int0Parameter >>> 0)`) and the new pin asserts the open/closed ×
int0 matrix, so the regression cannot come back silently.

This is the first behavioural defect the verification phase has caught, and it is worth being precise
about why the tier missed it: the marker said `verified, unit-tested`, no test called the handler, and
the type of the comparison looked fine to every reader. A pin written from the oracle catches it in one
assertion. The remaining nine rows (`targetunreachable`, `triggerclick`, `failedtoopen`, `traptriggered`,
`turnedby`, the four `spellcast*` spellings) are dispatch laws: which id is asked, and whether
`objectParameter`/`int0` is forwarded. `r1834-event-triggers.test.js` records the queries so those
assertions are exact rather than inferred from an emission-side test (MK-10's class).

Count: 403 → **413** verified, 308 → **298** unsupported. A sweep of every `isOpen()` comparison in
`core/` found no other unnormalised site.

## 2026-12-06 — area/counter laws, and a signed format where C++ sees an unsigned field (r1835)

Twelve more StatTriggerLinks markers. The batch pinned `AreaCheckObject`, `CurrentAreaIs`,
`AreaCheckAllegiance`, the `NumKilledByParty` trio (which reads `GetPC(0, false)->PCStats`, not the
sender), the `NumTimesInteractedObject` trio (a `LOCALS` variable named by the _target's_ script name,
actor senders only), `OwnsFloaterMessage`, `CheckDoorFlags`, and the two EE weapon TODOs that must log
and fail once both sides are actors.

`CurrentAreaIs` produced a finding I have to record against myself. The port formats `int0` sign-aware
(`-1` → `ar-001`); reading `ResRef::Format("AR{:04d}", parameters->int0Parameter)` I concluded the field
was an ieDword and "fixed" it to an unsigned format (`-1` → `ar429496`). It is not: `Trigger::int0Parameter`
is a plain **`int`** (GameScript.h:148), so upstream formats `AR-001`, exactly what the port did, and
`area-xp-triggers.test.js` already pinned it with a real `AreaMap("AR-001")`. The full suite failed on
that test within the round, which is the whole argument for running the gate before committing: the
change was reverted, the header cite written into the comment, and **ST-2 is marked `disproven`** in
found-issues rather than deleted.

The batch also caught a _tooling_ subtlety worth the lessons-learned entry: my first re-point attached
the suite to a second comment line, and `countMarkers` reads the parenthesised file only directly after
`unit-tested` (allowing whitespace and `*`, not a fresh `//`). The marker stayed unpinned and the count
came out one short — a reminder that the record has a grammar, and a re-point batch must verify its own
number instead of trusting the edit.

Count: 413 → **425** verified, 298 → **286** unsupported. StatTriggerLinks is down to 11 markers
(`help`/`helpex`, `assaltedby`, `hasitemcategory`, `canturn`, `isanimationid`, `buttondisabled`,
`canequipranged`, `currentammo`, `anypcseesenemy`, `ini`).

## 2026-12-06 — the help pair, where the compared actors are not the obvious two (r1836)

Six more StatTriggerLinks markers, and one of them corrected a misreading I had while writing the test.
`HelpEX` (Triggers.cpp:3440–3497) looks like "compare the sender against the target": it is not.
`actor` is the **object the trigger resolved**, `help` is the actor stored in _that object's_
`objects.LastHelp` and looked up in the **sender's** area, and the compared pair is `actor` vs `help`.
helptype 4 (`IE_CLASS`) then uses `GetActiveClass()` on both, not the stat table. My first draft put the
stat on the sender and the test failed exactly where the oracle says it should — the pin now records the
correct pair, plus the two reminders that bite: helptypes outside 1–7 answer 0, and a `LastHelp` that no
longer resolves answers 0 rather than falling back to the marker.

`Help` is the simpler sibling (`MatchTriggerWithObject(help, objectParameter)` then mark), `AssaltedBy` is
`AttackedBy`'s PST spelling with the same handler and the "never mark yourself" rule, `AnyPCSeesEnemy`
walks the loaded maps from the last index down, `IsAnimationID` masks both sides to 16 bits, and
`ButtonDisabled` remaps button 10 to `ACT_BARDSONG` (20) while treating 14 as a hole and anything outside
0–31 as 0.

One deviation stays on the record without a fix: `anypcseesenemy` writes `game?.getLoadedMapCount()`, so
a partial game stub throws a TypeError where the guard's `?? 0` implies it would answer 0. A real game
always has the method; redefining the deviation to silently swallow a missing method would be the
convenience rule 13 rejects. The test passes a game-shaped stub, and found-issues notes the gap.

Count: 425 → **431** verified, 286 → **280** unsupported. Five markers left in the file —
`hasitemcategory`, `canturn`, `canequipranged`, `currentammo` (all needing Inventory/slot-table stubs) and
`ini` (a module-level stream cache) — then §7.1 moves to `Video.js` (37) and `Interface.js` (31).

## 2026-12-06 — StatTriggerLinks closes: 108 markers, seven rounds, one P1 (r1837)

The largest verification-debt file is done. `StatTriggerLinks.js` entered §7.1 step 2 with **108** bare
`verified, unit-tested` markers — more than the next three files together — and now has none. The work
went family by family, each round reading the bodies against Triggers.cpp before touching a marker:
counts (r1830), aliases (r1831), stat comparisons (r1832), actor/area state (r1833), events (r1834),
areas and counters (r1835), help (r1836), and the item/turn remainder (r1837). Eight new pin files hold
the laws; 88 markers were re-pointed at suites that already exercised them, and 44 needed a pin written.

Three things this slice taught, all now in the docs: a name collision can fake a pin (`actionLinks` and
`triggerLinks` both register `bitglobal`, r1829); a producer-side test is not a handler pin (emitting
`TRIGGER.spellcast` says nothing about what the handler reads, r1830); and the probe must ask
"does a test **call** `handlers.<key>(`", not "is the name mentioned", which found 14 already-pinned
markers the name search had missed (r1832).

It also found the phase's first real defect. `SecretDoorDetected` compared `door.isOpen()` — a boolean —
with `trigger.int0Parameter` under `===`; C++ promotes the `bool` and compares numerically
(Triggers.cpp:4847), so the trigger could never fire and every secret door was unreachable from script
(`ST-1`, **P1**, fixed in r1834). The last round's `CurrentAreaIs` finding went the other way: reading the
format as unsigned was wrong (`Trigger::int0Parameter` is a plain `int`, GameScript.h:148), the full
suite caught it, and `ST-2` is recorded `disproven` rather than deleted.

Count: 425 → **436** verified, 280 → **275** unsupported. Next: `Video.js` (37), `Interface.js` (31),
`Scriptable/Actor.js` (24) and `Projectile.js` (22) — starting with Video.js, whose markers are mostly
thin forwarding methods over the platform seam.

## 2026-12-06 — Video.js closes in one pass, and the probe's unit is the call site (r1838)

`Video.js` carried 37 bare markers and closed without writing a single test: `batch52-video.test.js` (24
tests) already exercises the forwarding laws — the drawing-wrappers test calls all seven `draw*` methods
and asserts the colour flags and geometry, the input/refresh test calls `setWindowTitle`, `toggleGrabInput`,
`captureMouse`, the three text-input forwards, `configurePointer`, `setGamma` and both refresh getters
against a recording host, and buffer/clip/fullscreen each have their own case. Three methods are pinned
outside it (`setFullscreenMode` in r1825's fullscreen pin, `blitGameSpriteWithPalette` in `video-blit`,
`drawRect` in `video-raster`), which is exactly why a marker should name the suite rather than a file.

The reusable lesson is the probe. r1830 asked whether a trigger's _name_ appeared in test text; for a class
the right question is whether a test **calls `.method(`** — the documented name is `DrawRect`, the call is
`drawRect`, and a name search over C++ spellings finds neither. With the call-site probe, the 37 markers
were verified one by one and re-pointed, and the file closed with no behaviour to change.

Count: 436 → **473** verified, 275 → **238** unsupported. The remaining concentrated groups are
`Interface.js` (31), `Scriptable/Actor.js` (24), `Projectile.js` (22) and `GameScript/GSUtils.js` (21) —
boot-sequence and combat code where the same call-site rule applies but the stubs will be heavier.

## 2026-12-06 — Interface.js closes by naming the suites that already exist (r1839)

Thirty markers, zero code changes. `Interface.js` is the boot-sequence module, and its verification debt
was purely record-keeping: `interface-itemtype.test.js` already walks the item-type matrix and its eight
accessors (`getArmorFailure`, the two penalties, the critical multiplier/range, `checkItemType`,
`canUseItemType`), `interface-small-laws.test.js` covers the save-config / maximum-ability / tooltip-delay
/ movie / console / message-label / load-progress / game-control-disable group, `interface-music-sound`
covers the mouse-scroll and music/sound tables, and `compressSave` is exercised through
`save-pipeline.test.js` (three call sites, including the running-save override).

Two markers needed the grammar fix from r1835 rather than new evidence: the `InitItemTypes` constructor
marker had lost its parenthesised suite entirely, and `GetMessageTextArea`'s prose wrapped `verified,
unit-tested.` onto its own line — a marker whose suite is not directly after `unit-tested` counts as
unpinned, which is exactly the trap the lessons-learned entry records. Both now read on one line.

Count: 473 → **503** verified, 238 → **208** unsupported. Three files have closed this phase by
re-pointing alone (VFS/TlkOverride in r1828, Video in r1838, Interface here), which is the pattern to
expect from boot-sequence and platform-forwarding modules: the tests exist, the markers never named them.

## 2026-12-06 — Actor.js closes, and the probe needs the doc-block head (r1840)

Twenty-four markers, zero code changes. Actor's verification debt was the same record gap as Interface's:
`actor-verify.test.js` already pins the bulk, including the `applyClab` test at `:428` that threads real
clab tables through `applyClabEntry`/`applyClabInternal` (AP_/GA_/RA_ dispatch, the remove-pass diff
clamp and the star-cell skip) — so the two functions that looked hardest to pin were the easiest, because
the orchestrator's test reaches them.

One probe correction: three functions are `export function Name(...)` and their doc-block prose opens with
the capitalised name, so a scan that starts at the marker line and looks _forward_ for a definition finds
nothing. Reading the **doc-block head** (the first prose word after `/**`) is the reliable rule, and it
also explains the earlier misses: `WeaponSlotMatchesHand` versus `weaponSlotMatchesHand` is a case
difference that a case-sensitive map lookup drops silently. Both now go through a lower-cased head match.

Count: 503 → **527** verified, 208 → **184** unsupported. Four files have now closed by re-pointing alone
(VFS/TlkOverride r1828, Video r1838, Interface r1839, Actor here): the phase's largest cost is reading,
not writing tests — and the tests that exist are better than the records said.

## 2026-12-06 — Projectile and GSUtils close, and a marker must not name a constant (r1841–r1842)

Two more §7.1 files closed by re-pointing alone (Projectile.js 22 markers, GSUtils.js 21), verified
527 → **570**, unsupported 184 → **141**. Nothing in either file changed: the receipts already existed,
the records did not name them.

The GSUtils pass added one marker rule on top of the r1835 grammar. Its constants `MIC` and `MNT` are
exported frozen enums whose _values_ are the law (`MIC.Full = -1`, `MNT.FinalDistance`), and the suites
that pin them do so from the outside — `batch82-cast-end.test.js` asserts `deepEqual(MIC, {…})`,
`move-nearer.test.js` passes `MNT.FinalDistance` into the walk. So a constant marker must name a test that
**asserts the value**, not a test that merely imports it; and the enum's own consumer (here `MoveItemCore`,
`move-item.test.js`) is a different receipt from the constant, because a test can drive the codes without
ever checking that `MIC` still equals them. Both markers now name their own suite.

`getPolygon2DA` was the round's only real question: an ISLANDxx.2da reader with a function-local `static`
cache upstream (GSUtils.cpp:2157–2188, `MAX_ISLAND_POLYGONS=10`). The port hangs a 10-slot array off the
owning GameData in a WeakMap so a second boot cannot read the first game's polygons (rule 21). It was
already pinned at `r1674-wave10-lowbatch2.test.js:250` — including the bound (`getPolygon2DA(10, gd)` →
`null`) that a reader could otherwise grow past. No test written; the ledger simply had not been told.

## 2026-12-06 — Map.js closes, and a stub in a test is a witness for nothing (r1843)

Eighteen markers, no code change. Map's accessors were already pinned in the suites that name the
subsystem (`map-verify`, `map-accessors`, `map-reverb`, `map-music`, `fx-play-vvc`), and Map.js now has
0 bare markers: verified 570 → **588**, unsupported 141 → **123**.

One probe rule earned its keep here. `updateTraversabilityCache` looked pinned to
`r1668-wave10-world34-scheduler.test.js`, which calls `map.updateTraversabilityCache()` — but it first
assigns `map.updateTraversabilityCache = () => {…}`, so the call exercises the test's own stub, not the
Map body (Map.cpp:691–694, a one-line forward to `traversabilityCache.update()`). The receipt is
`batch68-traversability.test.js:275`, which calls `AreaMap.prototype.updateTraversabilityCache.call(map)`
and asserts the forward's return. A test that overrides the method under test is evidence of the
_caller_, never of the method.

## 2026-12-06 — TraversabilityCache closes, and "covered by update()" is not a pin (r1844)

Sixteen markers, verified 588 → **604**, unsupported 123 → **107**; TraversabilityCache.js has 0 bare
markers. Seven went to `batch68-traversability.test.js`, which already asserts the grid laws. The other
nine are `CachedActorsState`'s parallel-vector helpers (`addCachedActorState`, `clearOldPosition`,
`markNewPosition`, `updateNewState`, `clear`, `erase`, `emplaceBack`, `getCellStateFromFlags`, the flag
setters), and every one of them is reached by `update()` — which is exactly why the ledger had recorded
them as tested. They were not: nothing named the branch, so a regression inside a helper would surface
only as a wrong token somewhere in a grid the suite does not exhaustively compare.

New `r1844-traversability-state.test.js` (9 tests) pins them directly: the two flag bits stay
independent, `addCachedActorState` asks both `validTarget` questions with the game in hand and snapshots
a **copy** of `Pos` (a later actor move must not rewrite the cache), the null actor answers -1 with the
upstream ERROR line (rule 12), mark-then-clear returns the grid to zero while the +1 dumpster cell
survives untouched, `markNewPosition(updateSelf)` refreshes in place and `updateNewState` does the same
without touching the grid, and `erase`/`clear`/`emplaceBack` move all four vectors together.

One law fell out of writing it. `getCellStateFromFlags` indexes `CELL_STATES[alive * (bumpable + 1)]`
(TraversabilityCache.cpp:302–320, h:54–56), so a **dead actor is token 0 even when it is bumpable**;
15 is only "alive and solid", 1 only "alive and bumpable". The test now states that matrix, because the
intuitive "dead+bumpable = 15" reading is wrong and a future refactor would happily "fix" it.

## 2026-12-06 — the r1837 close was premature: table comments are markers too (r1845)

Sixteen `StatTriggerLinks.js` markers were still unpinned after the file was declared closed at r1837,
and the reason is a probe bug, not a code fact: that round's sweep read JSDoc **doc blocks**, while this
file annotates its handler _table_ with line comments (`// AnimState (Triggers.cpp:3250–3259) — verified,
unit-tested:`). Everything the probe walked was clean; sixteen table entries were invisible to it.

Fifteen of the sixteen were already asserted by `stat-trigger-links-verify.test.js` — the r1837 rounds
did write those pins — so the damage was confined to the records. `HasDLC` was the exception: no test
touched it, and its law is a constant (`return 1`, Triggers.cpp:4319–4322), which is precisely the kind
of "too trivial to test" handler that a rewrite quietly breaks. It now has a two-line pin, with and
without a runtime.

The lesson is now in the round's probe: **walk the raw file text, not doc blocks.** Marker grammar is
about the phrase on the line, and a `//` comment carries the same weight as a `/** */` block. Verified
604 → **620**, unsupported 107 → **91**.

## 2026-12-06 — Door.js closes; a base-class pin does not witness the subclass (r1846)

Fifteen markers, no code change, verified 620 → **635**, unsupported 91 → **76**. Fourteen name
`door-verify.test.js`. The fifteenth is the one worth recording: `Door.tryBashLock` overrides
`Highlightable.tryBashLock` and adds two writes past the inherited roll — it unlocks permanently _and_
sets `DOOR_BROKEN` (Door.cpp:317–324). `batch63-highlightable.test.js` asserts the inherited contract on a
plain Highlightable (roll vs difficulty, the fail strref), which would keep passing if Door's override
lost its flag write entirely. `batch67-door.test.js:118` is the receipt: it bashes a locked door at
difficulty 5 and asserts both `DOOR_BROKEN` and the cleared `DOOR_LOCKED`.

A marker on an overridden method must therefore name a test that exercises **that class's** override, not
any test of the base method — the same rule as r1843's stub: the pin has to reach the body the marker
sits on.

## 2026-12-06 — DialogLinks closes, and BCS-name dispatch counts as naming the symbol (r1847)

Twelve markers, verified 635 → **647**, unsupported 76 → **64**. Eleven needed nothing:
`dialog-links.test.js` drives the dialog triggers the way a script does, through
`runtime.evaluateString(npc, 'NullDialog("pc")')` and friends, so the BCS name in the test text _is_ the
symbol under test — a suite that resolves `NumberOfTimesTalkedTo` through the compiled link table
witnesses the table entry, the flags and the handler in one line, which a direct function call would not.

`CharName` was different: the only occurrences of it anywhere in the tests were the IDS table dump the
suite parses to learn the opcodes. No test called it, which is easy to miss because the grep is not
empty. Its law is worth pinning precisely because it is a byte round-trip: the BCS `string0Parameter`
retains the original code units, the handler rebuilds bytes from them and decodes **through the runtime's
`tlkEncoding`**, then compares the result case-sensitively and without trimming against `getShortName()`
(Triggers.cpp:3225–3234). The new test covers an exact match, a case flip, a trailing space, the empty
name and a non-actor target.

Corollary for the sweep: "the symbol appears in a test file" is the weakest possible evidence. The
appearance has to be an invocation whose result is asserted, and an IDS/2DA fixture listing a name is
neither.

## 2026-12-06 — GameData closes; a stubbed seam is not a tested method (r1848)

Ten markers, verified 647 → **657**, unsupported 64 → **54**. Eight were ordinary re-points. The two
interesting ones share a failure mode the sweep keeps meeting in a new costume.

`GetCreature` (GameData.cpp:49–58) appeared in eight test files, and every appearance was a _stub_:
`gameData: { getCreature: () => null }` supplied to some other object. Nothing called the real method, so
its actual contract — forward `(ref, partySlot)` to the loader, answer null on a missing resref with a
WARNING, answer null on a load failure with a second WARNING naming the slot — had no receipt. This is
the r1843 stub rule one level up: there the test overrode the method it meant to test on its own object;
here the suites override the method on a _collaborator_, which is correct test design and still leaves
the real body unexecuted.

`UpgradeRandomItem` (Interface.cpp:3359–3400) had no appearance at all. It is IWD-only logic inside a
BG2:EE-first port: no BG2 random-treasure table ever produces an "UP" cell, so no fixture could reach it
and the marker was aspirational. It is now exported as a test seam (the same treatment `explodeStar`
already carries) and pinned directly: the `lmrvvvvv` progression walk, the `1/2/3 → +1/+2/+3` arithmetic,
the bare-`UP` special case against a longer `…p` cell, the lowercasing of the work resref, and every
invalid input returning unchanged.

The generic rule: **coverage by collaborator stub does not count, and a game-gated branch needs a seam.**

## 2026-12-06 — three small files close; the private-helper seam (r1849)

Highlightable (6), TileMap (6) and SaveGameIterator (6) all close in one round, verified 657 → **675**,
unsupported 54 → **36**. Highlightable's were plain re-points to `batch63-highlightable.test.js` and
TileMap's to `batch288-tilemap-finish.test.js`.

SaveGameIterator split three ways. `#rescanSaveGames`, `getSaveGames` and `#buildSaveGame` are witnessed
by `save-writing.test.js`'s create/renumber suites — the tests read back `getSaveID`/`getName`, which only
exist if the scan built the slot from the directory. The other three — `formatSaveDate`,
`isSaveGameSlot`, `isQuickSaveSlot` — are module-private _helpers_ with no public path that reaches their
edge cases, and a clean save directory never fires `isSaveGameSlot`'s four rejections. They are now
exported as test seams (the `explodeStar`/`upgradeRandomItem` treatment) with the reason in place, and
`r1849-savegame-slot-date.test.js` pins the date format, each rejection branch _with its log level_
(ERROR invalid name, WARNING missing preview, DEBUG no world map, WARNING missing second world map) and
the case-insensitive quick-save match.

The rule this round settles: a private helper may be exported for its pin. The alternative — asserting the
rejection branches through the public API — would need a filesystem fixture per branch and would still
only prove the scan's end state, not which gate refused. Exports that exist for a test say so in their
doc comment.

## 2026-12-06 — ActionLinks, ScriptFlags and CharGen close in one pass (r1850)

Fourteen markers, all re-points, verified 675 → **689**, unsupported 36 → **22**. Nothing needed a new
test, and the three files are a useful cross-section of what the phase keeps finding:

- **ActionLinks** (5): the variable-bit actions (`globalband`, `bitglobal`, `globalbitglobal`,
  `forcemarkedspell`, `setmarkedspell`) had a dedicated suite since r1218 and the markers never named it.
- **ScriptFlags** (5): the constants are pinned _by value_ in `game-script.test.js:90–94`, which is the
  only kind of receipt a constant can have (the r1842 rule, now applied twice).
- **CharGen** (4): `boot-chargen.test.js` already drives the rolling, limits, the ±1 budget move and the
  ABILITY.2DA assignment end to end.

Twenty-two markers remain across thirteen files — the last small groups and a set of single-marker tails.

## 2026-12-06 — §7.1 closes: 470 unsupported markers become 0 (r1851)

The last twenty-two markers land across thirteen files, and with them the whole unsupported-marker
ledger: **verified 241 → 711, unsupported 470 → 0** over r1828–r1851 (24 rounds). That is the honest
reading of the phase: 470 markers carried no test name, but only a handful carried no test. Round after
round the same three causes repeated:

1. the suite existed and the marker never named it (the majority — VFS, Video, Interface, Actor,
   Projectile, GSUtils, Map, Door, DialogLinks, ActionLinks, ScriptFlags, CharGen, Highlightable, TileMap,
   and most of this round's tails);
2. the marker named the wrong _kind_ of evidence — a comment, an import, an IDS/2DA fixture, a stub of
   the method (r1843), a stub of a collaborator (r1848), or a base-class pin for an override (r1846);
3. the law was genuinely unexercised (9 TraversabilityCache helpers, `HasDLC`, `CharName`, `GetCreature`,
   `UpgradeRandomItem`, `SetGlobalRandom`, the SaveGameIterator slot filters) — about 8 % of the total,
   and the reason the sweep was worth doing rather than bulk-renaming markers.

The marker grammar settled along the way and now lives in `lessons-learned.md`: the suite name sits on
the `unit-tested` line; a class marker needs a `.method(` call, not the C++ name in a comment; a function
marker matches on its doc-block head lower-cased; a constant needs a test that asserts its _value_; a
private helper may be exported as a test seam; and a `//` table comment is a marker exactly like a
`/** */` block. `verify-status --strict` now ratchets against `verified: 711, unsupported: 0`, so the next
false record fails `npm run check` instead of accumulating silently.

## 2026-12-06 — §7.2 item 1: Matching.js read in full, one silent guard (r1852)

The first "never read in full" module closes with 15 rows, one divergence and no open items
([audit](audit-matching-2026-12-06.md)). The read was worth its cost for a reason the row count hides:
Matching has two families with **opposite** strict cutoffs read from nearly identical code —
`ClosestEnemySummoned` keeps a summon when `EA > EA_GOODCUTOFF` (PC group) or `< EA_EVILCUTOFF` (enemy
group), while `XthNearestEnemyOfType` drops when `EA <= EA_EVILCUTOFF` or `>= EA_GOODCUTOFF`. Both use the
same accessor and the same group check, and the port has both exactly; a single `<=` slip would have been
invisible in play until a specific summon trigger fired.

The one defect is a rule-12 one. `#evaluateObject`'s global-ID hack looks the target up on the script-ref
map (`core->GetGame()->GetMap(...)`), and when that map is not loaded the port answered null through an
optional chain — correct, silent, and exactly the kind of guard the rule forbids. Upstream would have
dereferenced null, so the guard is a port addition; it now logs the id and the scriptRef and has a test.

Also confirmed, because they are dependencies a Matching audit can silently assume: `Targets.AddTarget`
rejects null / GLOBAL / ANY (so the port's unconditional `AddTarget(maybeNull, …)` equals upstream's
`if (target)`), `FilterObjectRect` keeps the `w/h <= 0` no-op, and the `SetMCFlag(MC_SEENPARTY, NAND)` in
`XthNearestEnemyOf` acts on `Actor::BaseStats` (Actor.cpp:4093–4098) — which the port writes directly
through `setBase`.

## 2026-12-06 — GSUtils tail: the counter counts phrases, not claims (r1853)

§7.2 item 2's first sweep found eight exports of `GSUtils.js` that no suite names. They were found by a
symbol scan, not by `verify-status`, and the reason matters for how the last 24 rounds should be read: the
counter parses **`verified, unit-tested (<file>)`**, while these doc blocks said `— verified:` or
`— verified (2026-11-20 sweep)`. To `countMarkers` those are prose. So "unsupported 0" means "zero markers
in that grammar are unpinned", which is a real and useful statement, but it is not "every verification
claim has a test behind it". The eight are the proof: they were invisible at 0.

Two findings. **GS-1** is the substantive one: `interruptSpellcasting` abandoned a spell cache reference on
every aborted cast — upstream calls `FreeSpell` at GSUtils.cpp:2226 before the `invalidTarget` return, and
the port skipped it, so the `SpellCache` refcount never dropped and eviction was blocked. That is the
rule-21 failure mode the repository keeps meeting: not a leak of objects, but a refcount a faithful path
was supposed to decrement. **GS-2** is a record defect of the §7.1 class — "Pinned by
attack-approach.test.js" on `moveNearerToPoint`, which that suite does not name (it pins the object-target
overload). Both are fixed, and the four functions now carry the canonical marker naming
`r1853-gsutils-tail.test.js`.

The four deferred exports (`findOffScreenPoint`, `scriptTravelPending`, `moveActorWithTravelEffect`,
`beginDialog`) are the next round; `findOffScreenPoint`'s claim is downgraded to `unverified` in the
meantime rather than left standing.

## 2026-12-06 — GSUtils' eight exports all have a receipt (r1854)

The four deferred exports close the first sweep: `findOffScreenPoint`, `scriptTravelPending`,
`moveActorWithTravelEffect`, `beginDialog`. Verified 715 → **719**, unsupported 0 again — these were never
in the counter's view, which is the point r1853 recorded.

What the reads settled, in order of how likely each was to be wrong:

- `findOffScreenPoint` centres a **640×480 box inside the viewport** (`x + trunc((w−640)/2)`), not a
  640×480 viewport at the origin — and its random offset is `RAND(0, max(w,h))`, i.e. the restart offset
  can equal the width, which is why the walk is a `do…while` over four sides rather than a one-shot pick.
  The `CC.OBJECT` flag switches the walkable goal from the box centre to the sender. Both fallbacks are
  now pinned (`{0,0}`, and the centre only when `phase` is set).
- `scriptTravelPending` demands all four conditions: a different area, a `prepareScriptTravel` seam, no
  loaded map, and the literal answer `"pending"`. Anything else falls through to the synchronous
  `MoveBetweenAreasCore`, so a host that cannot prepare still moves when the map is there.
- `beginDialog`'s order of refusals is load-bearing: source → visibility → target-is-actor → dead speaker
  → distance → `GameControl` → already-in-dialog. Each has its own message (or, for the invisible source,
  deliberately none), and the pin asserts the release call on every one — upstream leaks the action
  otherwise.

## 2026-12-06 — GetSpeakerColor's palette copy (r1855)

§7.2 item 8's first row. `GetSpeakerColor` reads the speaker's major colour from palette 16 and, when the
result is too dark, brightens it to `75,75,75` — a workaround for dark horizons' `cmleat4`. In C++ the
workaround is harmless because `auto pal16 = core->GetPalette16(...)` copies the `ColorPal<16>`
(`GetPalette16` returns a `const` reference, Interface.h:400). The port took the cached `Color` object and
wrote through three of its fields.

The failure is a shared-state one: `getSpeakerColor` is called for every name-coloured message, so a single
dark-major-colour speaker turned that palette entry permanently bright for the rest of the session —
affecting other speakers sharing the major colour and any other consumer of the same palette, and making
the colour depend on which message was shown first. It is the kind of defect a 1:1 read catches and play
does not: the UI still looks plausible, just consistently wrong for one character.

Fixed by copying (`new Color(...)`) before the clamp, with a test that asserts the palette entry is
unchanged and that each call answers a fresh `Color`. Verified 719 → **720**.

## 2026-12-06 — Actor.js's nine unmentioned methods (r1856)

The first slice of §7.2 item 3 is a symbol scan, not a read order: of Actor's 340 methods, 331 are named
by some suite and nine are named by none. Those nine turned out to be a fair sample of the file — four
cast/level laws (`changeSorcererType`, `createDerivedStatsIWD2`, `setFeat`, `initStatsOnLoad`), two
accessors with a storage contract (`getDisarmingTrap` returns `ieDword`, so `-1` must read as
`0xffffffff`; `resetAttackProjectile`), one class-index lookup (`ISSHAMAN = 11`), one AI helper
(`forceOverrideAction`) and one `#if 0` debug dump.

One divergence: `forceOverrideAction`'s guard for an unparseable action string returned silently. Upstream
asserts there (Actor.cpp:3932), so in a release build the C++ dereferences null; the port's guard is right
to exist and wrong to be quiet. It now logs the string it could not parse.

Worth recording from the pass: the 3E spell-book mask uses `IE_SPELL_TYPE_WIZARD = 1` and
`IE_SPELL_TYPE_PRIEST = 0`, so the shifts are `1 << 1` and `1 << 0` — reading the code you would guess 2
and 1 as the _book_ ids and be off by a bit in the first case. `IE_IWD2_SPELL_SHAPE` is 10. The pins state
the constants explicitly for that reason.

## 2026-12-06 — GameControl's unmentioned six are all clean (r1857)

The symbol scan applied to `GameControl.js` leaves six of 105 methods with no suite naming them, and this
time the read found nothing wrong. Worth recording anyway, because the six include the two places where a
plausible mistake would have been invisible in play:

- `commandSelectedMovement` builds the party **by roster index first**, then appends non-party selections
  — so a summoned creature always moves last and a modded roster order is respected. It also stops actors
  only when the click is not an `append`, and writes `IF_PST_WMAPPING` on every actor when the first one
  triggers the world map, with the `NIDSpecial2()` tail gated on the travel cursor. All pinned.
- `getTargetActionCursor`'s ids are the cursor-table indices (18/12/20/16/40), not the `TargetMode`
  numbers (1–5) — an easy swap that would still render _a_ cursor.

No code changed. Verified 729 → **735**.

## 2026-12-06 — the tracker gains a fourth bucket: prose verification claims (r1858)

`verify-status` counted three marker spellings and reported the port as _unchecked 0, verified 737_ of 738. A fourth spelling had been in use since round 1332 — `/** AddLRSuffix (…:2369–2436) — verified
r1332. */` — and matched none of the three, so **130 method doc-blocks carried a verification claim that
neither the report nor a reader could see**. The count was honest; the population was not, which is the
failure mode r1693 built the "name an existing test" rule for, one level up.

Choice made: the spelling gets its **own bucket**, not a tier. Folding it into `verified` would let a
round tag stand in for a test file (the exact false record r1693 removed); folding it into `reviewed`
would understate a claim its author meant as stronger. Reported as its own row, its own paragraph and a
new field on the console line, it is a visible backlog instead of an invisible one — 128 items now, to
be re-pinned file by file (CharAnimations first: 29 in one read of a single test file).

The general lesson, and why this is a decisions entry rather than a bug fix: **when a project has a
generated status report, the marker grammar is part of the law.** A new spelling invented by hand in a
doc-block silently leaves the population, so any future marker style must be added to
`verify-status-core.mjs` (and its test) in the same round it is introduced.

## 2026-12-06 — prose claims are converted a file at a time, with the assertion read first (r1859)

The 130 invisible prose claims from r1858 are being turned into counted markers **one file per round, and
only after reading the assertion that covers each symbol**. The temptation is to convert on a name scan;
`CharAnimations.js` shows why that is wrong — its suffix family is called through arrow helpers defined
_outside_ the `test()` blocks, so a name match says nothing about coverage, and three of its methods
(`SetHelmetRef`, `SetWeaponRef`, `SetOffhandRef`) had no test naming them at all while their doc-blocks
said "verified".

Result of the first slice: `CharAnimations.js` has 0 prose claims left (29 re-pinned), verified 737 → 768,
and only one code-quality gap surfaced, `AddLR2Suffix`'s single-arm pin, which r1859 widened to all five
cycle blocks plus the `g1e` gate that reads the _halved_ orient (`orient >= 8`).

## 2026-12-06 — a call-site scan, not a name scan, decides a prose conversion (r1860)

GameControl taught the sharper version of r1859's lesson: a **name** in a test file means nothing, and
even a name in a test _title_ can be a header comment (`CreateMovement` was "named" only in a file's
first line) or a different class's method (`TooltipText` was the only `tooltipText` any suite touched, and
it was `Button`'s). The rule that now decides a conversion:

1. find a **call site** — `.name(`, `prototype.name.call(`, `name(` — inside a `test()` block;
2. read the assertion that follows it, and the enclosing `test()` title, to confirm it covers _this_ law;
3. otherwise the claim is audit work: read against the oracle, pin it, then convert.

That found five methods with no pin at all behind a "verified" doc-block, all reachable only through
`onMouseUp`/`updateCursor` — precisely the shape that hides. Cheap to fix here, but the general point is
that indirect reachability is where a false verification claim can survive longest: every caller test
passes, and the method itself is never named.

## 2026-12-06 — a stub witnesses the caller, so a child loop needs its own pin (r1861)

`DrawChildren` is four lines and is only ever reached through `DrawExplosion`. The new explosion pin stubs
`drawChildren` to record the call order — which proves the _caller_ (children before the sparkle), not the
child loop. That is the r1843 rule again, and it is worth restating because the stub felt natural: an
"indirect" method is exactly where a false verification claim survives, since every test of its callers
passes without ever running it.

The five Projectile pins therefore follow one shape: read the oracle body, then assert the method's own
decisions — for `DrawPopping` that is the three-arm pop cycle (timestop returns early, the forward pass
flips `playReversed`/rewinds/`PEF_UNPOP`, the reversing pass draws the shadow and clears the flag), and for
`AddTrail` the two palette paths plus the `GetSequenceDuration(defaultTicksPerSec)` return.

## 2026-12-06 — the conversion scan needs a receiver filter, not just a name (r1862)

`Actor.js` broke the r1860 scan's assumption that a called name belongs to the class under audit:
`map.addAnimation(mk(5))` in `small-leaf-batch.test.js` is `Map`'s method, and `projectile.setGradient`
is Projectile's. A title check alone would have converted `Actor.addAnimation` on the strength of a
`Map` test — a false record of exactly the kind r1693 exists to prevent.

The scan now requires three things together: the test file imports `Actor`, the call's **receiver** is
actor-shaped (`Actor.prototype`, `actor`, `a`, `pc`, `npc`, `cre` …), and the enclosing `test()` title
names the method. 41 of 55 passed; the 14 that did not keep their prose marker as a visible backlog item
instead of being rounded up.

## 2026-12-06 — a seeded draw is how a random branch gets pinned (r1863)

`GetArmorSound` ends with `RAND(0, maxChar)` followed by `idx < maxChar ? suffixes[idx] : ""`, and the
upstream comment says the last value "emulates an empty string". Without injecting the RNG (the method
imports `RAND` directly, so a seam would be a code change), the only honest ways to pin that arm are to
assert the shape and never the empty case, or to **seed the instance and search for a seed that draws it**.
The second is what the pin does — `seedInstance(seed)` for seeds 1…2000, asserting `ARM_02` when the draw
lands on `maxChar` and `ARM_02[a-f]` otherwise, plus a closing assertion that both arms were reached. The
loop is bounded, deterministic, and asserts the law rather than a distribution.

That pattern is reusable for any ported branch whose randomness comes from a module-level `RAND`: seed,
search a bounded range, assert the branch, and assert the search found it.

## 2026-12-06 — the prose sweep paid for itself: it found a leaked resource handle (r1864)

Turning a doc-block's `verified r1332` into a real pin means reading the body against the oracle, and
that is how A-2 surfaced: `Actor::GetItemSlotInfo` releases the cached `Item` on **both** exits
(`Actor.cpp:5981`, `:5987`), and the port released it on neither. The behavior a player sees is identical
— which is why the claim survived 500 rounds — but every quick-slot read left an entry in the resource
cache that upstream would have freed, on the single hottest path in the action bar.

The lesson is about _where_ verification effort pays: a method that is "obviously fine" because callers
pass is exactly the one where a released-handle line goes missing. Every future prose conversion keeps
the rule that made this visible — read the oracle body line by line, including its frees, and assert the
side effects rather than only the returned value.

## 2026-12-06 — a module-private helper is observed through what it prints (r1865)

`TryToHideIWD2` fails through `hideFailed`, a module-private function that is not a seam and cannot be
stubbed. Rather than widen the API for a test, the pin sets `third` on the context and asserts the
3rd-edition message `hideFailed` prints — `ROLL8` ("you were seen") for reason 1, `ROLL7` ("you were
heard") for reason 2 — including the `skill, targetDC, roll` argument order, which is the part a port can
get wrong. The successful check keeps its own line (`ROLL2`/`ROLL0` in `LIGHTGREY`), so the two paths are
distinguished by the string reference alone.

Rule of thumb this reinforces: when the oracle's side effect lives in a private helper, pin the
_observable_ consequence (the message, the cursor, the log line) instead of adding a seam that GemRB does
not have.

## 2026-12-06 — the prose sweep is closed: 130 claims converted, 18 first pins, one real bug

Nine rounds (r1858–r1866) turned the invisible claims into counted markers, file by file and only after
reading the oracle body. The ratio is the argument for having done it: of 130 claims, **112 were honest
but unpinned-to-a-name** (cheap conversions), **18 methods had no test at all** behind a "verified" doc
block, and **one was a real divergence** — `Actor::GetItemSlotInfo` releases its cached `Item` on both
exits and the port released it on neither (A-2).

Two rules earned their keep and stay in force for any future prose conversion:

1. **A name in a test file is not evidence.** The scan must find a call site with the right _receiver_
   (so `map.addAnimation(` cannot stand in for `Actor.addAnimation`) and a `test()` title naming the law;
   a title alone can still be a header comment or a sibling class's method.
2. **Read the oracle line by line, including its frees.** The one real finding was a released-handle line
   with no visible behaviour — invisible to every caller test, and exactly what a "verified" prose marker
   invites you to skip.

The tracker's own grammar is now the safeguard: `verify-status-core.mjs` counts the prose spelling as its
own bucket, so a reintroduced `— verified r1234.` shows up as backlog instead of vanishing. Current state:
866 mechanical ports, 0 unchecked, 1 reviewed, 865 verified, 0 unsupported, **0 prose claims**.

## 2026-12-06 — two ways a real pin can fail to count (r1867)

Both were found by writing a pin rather than by reading code, and both matter because the report is the
single source of truth:

1. **A wrapped marker.** `/** … — verified, unit-tested` + `* (x.test.js). */` reported as _unsupported_:
   the grammar allowed a wrap between the marker's words but not between `unit-tested` and the paren.
   Fixed in `verify-status-core.mjs` and pinned. Until r1867 every marker happened to be one line, so the
   gap was invisible.
2. **A file with no marker.** `ScriptedAnimation.js` contributes nothing to the 868 marked ports, so a
   report of "unchecked 0, verified 867" can be read as "everything is verified" when in fact an
   unmarked file is simply outside the population. The report's denominator is _marked doc-blocks_, not
   methods — stated plainly in `audit-scriptedanimation-2026-12-06.md` and in the plan's item 5.

Standing rule from this: a marker is written on one line wherever the grammar allows, and every file
that gets a first read ends with an explicit statement of what the report does _not_ measure about it.

## 2026-12-06 — two fixture traps that would have produced false findings (r1868)

Pinning `ScriptedAnimation`'s bodies hit two ways a _test_ can mislead, both now recorded in the audit:

1. **A shared stub object across phases.** The same `Animation` serves onset, hold and release in the
   fixture, so a plain `endReached: true` makes the retry loop expire through all three phases — the test
   then reports a "cascade" that the engine does not have. The fix is a getter keyed on the current phase.
2. **Reading a frame counter as milliseconds.** `Delay -= inc` where `inc` is a **frame** count means
   `Delay` is in frames (`ScriptedAnimation.cpp:456`), not milliseconds — the first draft asserted
   `500 → 200` when the real answer is `500 → 497`. The port is faithful; the finding would have been mine.

Both belong to the same family as the earlier `(features & f)` hasFeature mistake: a stub that is
_plausible_ rather than _modelled_ turns a green suite into a false witness. The rule that catches them:
when a fixture stands in for a shared collaborator, make it answer per-invocation state (getter, counter),
and when a number is compared with another, check the unit on both sides before writing the expectation.

## 2026-12-06 — upstream's statement order is part of the law (r1869)

`LoadAnimationFactory`'s post-pass looks like book-keeping and is not:

```cpp
if (!anims[p_hold]) { anims[p_hold] = anims[p_onset]; anims[p_onset] = nullptr; }  // :141–144
if (anims[p_onset]) anims[p_onset]->flags |= S_ANI_PLAYONCE;
if (anims[p_release]) anims[p_release]->flags |= S_ANI_PLAYONCE;
```

Because the move happens **before** the `Once` flags, the entry that was just promoted into HOLD never
receives `S_ANI_PLAYONCE` — which is exactly how a one-cycle VEF ends up looping in the hold phase. My
first pin asserted the opposite ("an onset-moved hold plays once") and failed, so the port is faithful and
the test was wrong.

Rule for future reads: when a block _moves_ data and then _marks_ it, assert the moved element's flags
too. Statement order inside one function is observable behaviour, not style — treat a reordering as a
behaviour change and cite the lines.

## 2026-12-06 — a bool in C++ is a type, not a truthiness test (r1870)

`UpdateSound` computes `bool loop = SoundPhase == P_HOLD && (SequenceFlags & IE_VVC_LOOP);` and stores it in
`config.loop`. The port kept the raw expression, so a looping VEF handed the audio seam the **number** `1`
where `PlaybackConfig::loop` is a `bool`. Nothing breaks today — the seam reads it truthily — but a value
that reached a serialized config, a strict comparison or a native audio driver would not be a bool
anymore. Fixed with `!== 0` (finding SA-3).

Rule for future reads: whenever upstream declares `bool x = <mask expression>` or passes a mask into a
`bool` field, coerce in the port (`!== 0`) and pin the field's _type_, not just its truthiness. The same
applies to `ieByte`/`ieDword` fields fed from JS numbers — a value that is right today can be wrong the
moment the value is observed through a stricter channel.

Two smaller ones from the same slice: the port's "no audio seam" and "frame has no palette" guards were
both silent (rule 12), and a `null` sprite palette would have **crashed** upstream (`*spr->GetPalette()`,
`:716`) where the port quietly skipped. Both now log once per animation and say they are port additions.

## 2026-12-06 — an upstream `assert` is a behaviour note, not a licence to divide by zero (r1871)

`DoStep` opens its timing block with `assert(Speed)` and then divides by `Speed`
(`Projectile.cpp:748–750`). In a GemRB **debug** build that is a crash; in the release build everybody
plays, the assert compiles out, and the divide is undefined. The port inherited the released shape exactly:
`Math.trunc(ticks2Ms / 0)` → `Infinity` → `timePerStep = Infinity` → `count = 0` → the projectile freezes
mid-path with no explanation (finding PR-1).

Rule for future reads: when upstream guards a divisor with `assert` instead of a branch, the port must
decide **which build it is mirroring** and say so. Chosen here: mirror the release build's _observable_
intent (a zero-speed path cannot advance), hold the state, and log once — never let an `Infinity` or a
`NaN` propagate through the timing arithmetic, because JS turns it into a silently frozen actor rather than
the C++ crash that would have exposed the bug immediately.

The same slice re-taught an ordering lesson: `DoStep` repositions the travel sound **before** interpolating
the sprite, so `soundPos` intentionally lags `Pos` by one sub-step. Two `assert.deepEqual` failures in my
first draft were the test disagreeing with upstream, not the port — read the statement order again before
"fixing" a value.

## 2026-12-06 — `memset`/`memcpy` are byte writes; `Array.fill` is not (r1872)

`SetGradient` is `memset(Gradients, gradient, 7)` with the upstream comment "gradients are unsigned chars,
so this works" — i.e. upstream _relies_ on the truncation. The port did `Gradients.fill(gradient)`, which
stores whatever number it is given (finding PR-2). The fix is `& 0xff`.

Rule for future reads: any upstream `memset`, `memcpy`, `static_cast<ieByte/ieDword>` or assignment into an
`ieByte` array is a **truncating** write, and JS keeps the wider value. Grep for `fill(` / `Array.from` over
byte arrays in the port and ask what the C++ type was. This is the third instance of the same family this
session (SA-3 `bool`, PR-2 `ieByte`, and the `0→255` tint wrap that was already correct), so treat
"the JS value equals the C++ value for today's callers" as _not verified_.

## 2026-12-06 — a GUIScript "constant" may be configuration, not a constant (r1874)

`GetPortraitButtons` grows the portrait pane past six slots, and the port dropped that whole path with a
comment that it was unreachable "with MAX_PARTY_SIZE = 6". The premise was wrong:
`GUIScripts/GameCheck.py:13` reads `MAX_PARTY_SIZE = GemRB.GetVar("MaxPartySize")`, so the value is whatever
`MaxPartySize` the game configuration sets. The `PartySize > MAX_PARTY_SIZE` guard therefore does not make
the loop dead code, and a configured party of seven got six portraits with no log line (finding PW-1).

Rule for item 7 (the 78 GUIScript bodies): before declaring a path unreachable, open **GameCheck.py** and
read where the name comes from. `MAX_PARTY_SIZE`, the `Is*()` predicates and the `GS_*` screen flags are all
runtime state there; only Python literals in the module itself are compile-time. A "this is dead code"
claim is a behaviour claim and needs the same evidence as any other — and when a path really is
unreachable, say _which_ configuration makes it so, so a later config change cannot quietly re-open it.

Two smaller things from the same slice. Upstream's out-of-room branch is `raise SystemExit`, which tears
down the GUI script; the port logs the same numbers and keeps its buttons, because throwing across the host
seam would kill the frame, not the script. And the reclaim pass iterates `partySize - 1` entries, so it
moves a freshly _generated_ slot as well — my first pin asserted otherwise and the port was right.

## 2026-12-06 — a Python loop's _first_ iteration is part of the layout (r1875)

The portrait label is built like this:

```python
idx = numEffects % numCols
states = bytearray(effects[0:idx])
for x in range(idx, numEffects):
    if (x - idx) % numCols == 0:
        states.append('\n')      # :355 — runs at x == idx, always
    states.append(effects[x])
```

Reading it as "rows joined by newlines" is right for the _partial_ first row and wrong for the rest: the
newline before the first full row is emitted unconditionally, so a count that divides evenly starts with a
blank line. The port reproduced the grouping and silently lost that row — a one-line layout divergence
(findings PW-2) that no behavioural test would catch, only a reference capture.

Rule for future reads: when a Python loop appends a separator under a modulus condition, check the **first**
iteration explicitly. `(x - idx) % cols == 0` at `x == idx` means "before the first full row", not
"between rows", and the difference is exactly one empty row/column of layout.

And a testing rule from the same slice: my first "unsnap before any snap" pin asserted `x == 600` on a
window whose _buggy_ restore path also produced 600 (`screenW - width`), so it passed while proving nothing.
Choose fixture geometry where the wrong answer is visibly different, and make a module-global-dependent
test run before anything that mutates that global.

## 2026-12-06 — a missing flag can hide behind a constructor default (r1876)

`OpenPortraitWindow` sets `WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS` on the pane (`PortraitWindow.py:263`),
and the port set neither. The borderless half was masked by `Window`'s own constructor rule — a window
created while a current area exists is borderless by default (`Window.cpp:24–27`) — so the missing OR looked
harmless in the booted game; the `IgnoreEvents` half was simply absent, and the pane could take focus and
events it should have let fall through (finding PW-3).

Rule: when upstream sets flags _after_ loading a view, diff them against what the port's constructor
already ORs. A default that happens to cover today's call order is not the same as the flag being ported,
and the difference shows up the day the construction order changes (a window built before the area loads,
a re-created pane, a headless harness).

Two fixture traps from the pins, both caught by failing assertions rather than by reading: `BitOp` in this
port is `SET 0, AND 1, OR 2, XOR 3, NAND 4` (globals.js:175–181), so a stub that assumes `OR == 1` tests the
wrong branch; and `GS_PARTYAI` is **1** (MenuWindow.js:20) while `GS_PORTRAITPANE` is 64 — the same 64/1
confusion appears in the screen-flag table, so read the constant before asserting it.

## 2026-12-06 — if the oracle never turns it on, it is ours, not upstream's (r1877)

The portrait refresh lit the yellow target frame (`FRAME_PC_TARGET`, border 1) for whoever the party is
currently attacking. It reads like vanilla BG2 behaviour, which is exactly why it survived: nobody questions
a HUD detail that matches their memory of the game. But the port's whole premise is GemRB parity, and GemRB
never enables border 1 anywhere — the Python only `SetBorder`s it (disabled) and the C++ enables border **0**
for the hover pulse (`GameControl.cpp:1317`). That makes the yellow frame a port invention, the same class of
thing AGENTS.md rule 13 forbids: a host-side improvement standing where the engine's mechanism should be
(finding PW-4, removed in r1877).

Two rules from the removal:

- An "improvement" that matches the player's memory of the original engine is the _hardest_ kind to spot,
  because it looks correct. Audit against the oracle's calls, not against recollection — `EnableBorder`
  appears in exactly one place in the C++ and twice per game in the Python, and reading them settles it.
- When a pin asserts _what_ a law does, also assert what it must never do. The r1877 test asserts that no
  indexed border other than 0 is ever enabled; that single assertion encodes PW-4 and would have caught it.

If a target indicator is wanted later, it goes in as a deliberate, recorded deviation with its own seam and
decision entry — not by flipping a border the oracle leaves dark.

## 2026-12-06 — a crash report from a trigger: seams must default to the real global, not to null (r1878)

A live session threw `Cannot read properties of null (reading 'getExtHeader')` in `Scriptable.js`
`spellCast`, from an InfoPoint's `ForceSpellPoint`. Two defects lined up, and both are the same mistake
seen from different sides.

`Scriptable.svc()`'s `getSpell` default was `() => null`, on the assumption that whoever builds a
scriptable passes the seam in. Actors do (boot's `actorServices`); the object every InfoPoint, door and
container receives is the Map's service bundle, which carries `gameData` and **no** `getSpell`. Upstream
has no such per-object wiring at all: `Scriptable.cpp:1348` calls the global
`gamedata->GetSpell(SpellResRef)` for _every_ scriptable type. So the stub did not merely lose a
capability — it changed the law for one whole family of objects. `CanCast` refused every interruptible
non-actor cast (a dead feature nobody had reported, because a trigger that never casts looks exactly like a
trigger without spells), and `ForceSpellPoint` — which sets `NOINTERRUPT` and therefore never consults
`CanCast` — fell straight into `SpellCast` with the null.

Standing rules from this round:

- **A `svc()` default is a behavior, not a placeholder.** If upstream reaches a global there, the default
  must be derived from the injected global (`this.services.gameData?.getSpell(...)`, exactly like the
  sibling `getSpecialSpell` two lines below), leaving the injection seam to override it. A null-returning
  default silently forks the law for every object built without that one seam, and it fails in the shape
  least likely to be noticed: as missing behavior, not as an error. Rule 12 applies to the default itself:
  if it cannot do the thing, it must say so.
- **Read the whole family when wiring a seam.** `getSpell` was wired for actors — the family that runs the
  visible, tested cast pipeline — and not for the scriptables whose casts are invisible until they break.
  `grep '\w: () => null'` over a `svc()` block is the cheap audit; each one owes a citation or a log.
- **Upstream's null-pointer confidence is not our confidence.** `Spell spl(*splBase)` and
  `GetExtHeader(SpellHeader)` are unconditional in C++ (`:1348–1356`), which is fine only because
  `ResolveSpellName`'s `Exists` gate (`GSUtils.cpp:151–165`) precedes them — and `ForceSpellPoint` skips
  the other gate. Both limbs now log and return `-1`, the "illegal spell" answer every caller already
  handles by releasing the action. `CastSpell` had grown that guard earlier; `CastSpellPoint` had not,
  which is why only ground-targeted trigger casts crashed.

Verification stayed on the real install rather than on stubs: an AR0602 InfoPoint casting `SPWI304` and
`SPPR103` returns real durations (27/45 ticks) and reaches `CastSpellPointEnd` (completion sound
`CAS_M06`), a bogus ref returns `-1` with `Spell ZZNOPE01 not found, aborting cast!`, and the four pins in
`r1767-nonactor-cast-getspell.test.js` hold the fallback, the seam precedence and both failure limbs.

## 2026-12-06 — a Window is a ScrollView: children live in its content view (r1879)

`GUICommonWindows.js`'s top-window lifecycle (`closeTopWindow`, `topWindowClosed`, `createTopWinLoader`,
`setTopWindow`, `defaultWinPos`, `snapPortraitWindow`) was read against `GUICommonWindows.py:130–286` and
came out faithful — no divergence. The round's value is the pin set and two mechanics that will bite the
next window family, both established from the oracle rather than guessed:

- **`HasFocus` is a per-`GetView` snapshot, not a live method.** `GUIScript::AssignViewAttributes`
  (`GUIScript.cpp:13529`) writes `obj.HasFocus = win->HasFocus()` into the Python wrapper every time a
  view object is constructed, so `GemRB.GetView("WIN_TOP").HasFocus` answers the focus state _at that
  call_. The port's `getView(...).hasFocus()` is the live equivalent because `hasFocus()` reads the
  manager's focus window (`Window.js:391–393`), so the two agree at every point upstream reads it. Worth
  knowing because `CloseTopWindow` (`:133`) and `CreateTopWinLoader`'s guard (`:179`) both read it, and a
  future "why does this guard behave differently" question starts here.
- **A `Window` is a `ScrollView`: its children belong to the `ContentView`, not to its own `subViews`.**
  Upstream forwards both directions (`ScrollView.cpp:273–280`, port `ScrollView.js:279–285`), so
  `addSubview`/`removeSubview`/`subviewAt` on a window address the content view. A membership check must
  go through `containsView`, not `window.subViews` — a fixture that asserted `subViews.includes(child)`
  was the only "failure" this round produced, and the port was right. `TopWindowClosed`'s IWD2
  `RemoveSubview(InvFeedback)` (`:160`) travels exactly this path.

The pins are `r1879-topwindow-lifecycle.test.js` (11 tests): `SetTopWindow` as its own law (same-window
no-op, previous window closed _before_ the alias, `SetSelectionChangeHandler`'s first-selected
single-select, the preserved selection last, `null` closing the open top window and installing no handler),
the `setFlags → initer → selectionHandler → SetTopWindow` order with `WF_ALPHA_CHANNEL` already cleared for
the initer and the `OnFocus` re-arm, the pause bookkeeping of a _replacing_ pausing top window (the
outgoing window restores the pause before the incoming one queries it, so the new window captures the
pre-restore state), the IWD2 `MsgSys` swap, the `IsGameGUIHidden` gate on both halves, the unfocused
`CloseTopWindow`, and `SnapPortraitWindow`'s prerequisites (PST/IWD2 never, `GE_SNAP_PORTWIN` gating
snapping only, `<= 800` px pointless).

## 2026-12-06 — two dictionaries, one name: GetVar is not GetGameVar (r1880)

`GUICommonWindows.UpdateAnimation` (`:40`) reads the PST disguise with
`GemRB.GetGameVar ("APPEARANCE")`, and the port read `svc.getVar("APPEARANCE")`. GemRB has **two**
independent stores behind near-identical names: `GemRB.GetVar` is the GUI dictionary
(`core->GetDictionary()`, GUIScript.cpp:4053–4065) and `GemRB.GetGameVar` is the game-global table
(`game->GetGlobal`, GUIScript.cpp:4175–4182). Both return an int, both accept a bare name, and neither
fails when the key is absent — `GetVar` answers `None`, `GetGameVar` answers 0. `APPEARANCE` is written
by `SetGlobal` (InventoryCommon.py:111, 148, 153) and so lives only in the second one, which means the
one wrong reader was invisible: no error, no log, just a disguise branch that could never be taken.

Standing rules from this round:

- **Match the store, not the shape of the call.** When porting a `GemRB.*` accessor, read which store it
  touches in `GUIScript.cpp` before wiring a seam — `GetVar`/`SetVar` are the GUI dictionary,
  `GetGameVar`/`SetGlobal` are the game globals, and the port has separate seams for them
  (`getVar`/`setVar` vs `getGameVar`/`setGlobal`, boot.js:6036). A seam that "looks the same" is the
  easiest way to fork a law, because nothing raises.
- **Read the writers before trusting the reader.** The three `GetGameVar` names the GUIScripts use
  (`CHAPTER`, `completed`, `APPEARANCE`) are a closed list; grepping `SetGlobal` for each one is a
  one-minute check that the two halves agree. Three of the four call sites were already right, which is
  also why the odd one out was findable.
- **`assert`-silent early returns get a log.** Upstream returns silently when BIOS has no row for
  `Specific` or ANIMS answers a negative cell (`:56–63`); both limbs now log at DEBUG as marked port
  additions (rule 12), so a broken table shows up in the dev console instead of as an animation that
  simply never changes.

Pinned by `r1880-updateanim.test.js` (7 tests): the ANIMS gate, the `DR`/`ZO` disguise rows, the
quick-slot `AnimationType` row and the `"*"` fallback, the negative-cell refusal, the no-selection guard,
and — the point of the round — that a GUI-dictionary `APPEARANCE` is _not_ a disguise while a global one
is.

## 2026-12-06 — GUICommonWindows is closed: the tail bodies were law, the helper has a cite gap (r1881)

The five `GUICommonWindows.py` bodies the sweep had left unread — `GetActorPortrait` (:23–29),
`OpenInventoryWindowClick` (:288–291), `OpenWaitForDiscWindow` (:365–379), `ToggleAlwaysRun` (:388–389),
`OpenPSTDeathWindow` (:392–407) — plus the shared `ReturnToStart` helper are faithful. Between this round
and r1879–r1880 the file now carries a marker on every exported body it can pin, and the item-7 queue moves
to the inventory family.

Two notes for later rounds:

- **`OpenPSTDeathWindow` reads control `0xfffffff` and the port tries three spellings.** Upstream's
  `Window.GetControl (0xfffffff)` is the CHU's "-1" id; the port's `getControl(0xffffffff) ??
getControl(-1) ?? getControl(0x0fffffff)` covers the id spelled at 32, 8 or 28 bits. Keep the fallback
  chain when a CHU dump disagrees — it costs one lookup and pins what upstream assumed.
- **The two refusals in `GetActorPortrait` were silent.** Upstream raises (`AttributeError` on a missing
  Pdolls table) rather than answering `""`, so the port's empty-resref answer is a robustness choice, and
  it now names the row and the column it could not find (rule 12). Same shape as `UpdateAnimation`'s two
  table refusals in r1880: port additions are logged, never quiet.

`r1881-guicommonwindows-tail.test.js` (8 tests) pins the `0x%02X` Pdolls key with the low-byte mask
(`0x10A` reads the `0x0A` row), the three-field insert-disc label and its close-on-second-call, the
select-then-open order, the PST-only death window with the `48155`/`1403` strings and the `EndCredits()`
press, and the two `ReturnToStart` paths (host seam, then `QuitGame` + `SetNextScript ("Start")`), plus the
logged refusal when neither exists.

## 2026-12-06 — a missing parameter is a missing capability, not a shorter call (r1882)

The inventory icon law is one branch in Python and was one call in the port, which hid two things at once.
`UpdateInventorySlot`'s tail (`InventoryCommon.py:1145–1152`) sets `IE_GUI_BUTTON_HORIZONTAL` and stacks a
shimmer over a **magical** item's icon on IWD2, and clears that flag everywhere else. The port kept only
the else-branch expression (`SetItemIcon(resref, 1 if IsAnyEE() and scroll else 0)`), so:
the flag was never set _or_ cleared, `magical` was never computed, and the shimmer never drew.

The more interesting half is why it could not have drawn even if the caller had been ported:
`GemRB.Button.SetItemIcon` takes **seven** arguments (`GUIScript.cpp:6513`), the seventh being a `bam3ResRef`
that is stacked over the picture _after_ the tooltip (`:6585–6588`). The port's binding carried six, so a
faithful caller would have had nowhere to pass "STORTIN3". Porting the caller first would have produced a
call with a trailing ignored argument — a silent no-op that looks correct in review.

Standing rules from this round:

- **A binding's arity is part of its law.** When a GUIScript function is ported, diff its parameter list
  against the C++ signature (`PARSE_ARGS`'s format string) rather than against the call sites that happen
  to exist. A dropped trailing argument is invisible until someone needs it, and then it is a capability
  gap blamed on the caller. `setItemIcon`'s `bam3ResRef`, `item2ResRef` and `tooltip` were all in this
  class; only the last two had a caller.
- **Port the whole branch, not the winning expression.** Both `updateInventorySlot` divergences (`:1092–1097`
  demo hints, `:1145–1152` IWD2 icons) are game-family branches whose BG2 arm was right, so the BG2:EE
  target never showed them. The generic-engine rule (AGENTS.md 15) says to keep the family dispatch even
  when the current target always takes one arm — and here two arms had been deleted instead of kept.
- **Demo-only strings are still strings.** The GemRB demo (`GameCheck.IsGemRBDemo`) is a real installation
  the harness can boot; its 82/83 hints were dropped because the stock pair "looked" universal. When a
  strref pair sits next to a `GameCheck` call, port the call.

Pinned by `r1882-inventory-icons.test.js` (7 tests) — including the converse arms: the container type has no
hint in either family, BG2 never stacks the shimmer at any enchantment, and a non-magical IWD2 icon clears a
stale `OP_SET` horizontal flag.

## 2026-12-06 — a dropped `elif` is silent; the state law is the visible half (r1883)

`UpdateSlot` (`InventoryCommon.py:753–865`) is one function with three jobs — resolve the slot, paint it,
decide its state. The port had the resolution and the states right and had lost the **painting** half for
occupied slots: an `if GameCheck.IsPST(): SetSprites("IVSLOT", …) elif GameCheck.IsIWD2() and ControlID in
[15, 16, 17]: SetSprites("STONSLOT", …)` pair (`:821–826`) had no port equivalent. On BG2:EE there is no
symptom at all — the branch is skipped upstream too — which is exactly why a `GameCheck`-guarded `elif` chain
must be ported in full rather than only where the current target goes.

Two rules from this round:

- **An `elif` on a game family is a law, not an optimisation.** Same family as r1882's two inventory
  findings: the BG2 arm was right, so nothing failed. The cheap audit for a suspected case is
  `grep -n 'GameCheck\.' InventoryCommon.py` against the port's `isPST/isIWD2/isBG2` calls in the same
  function — every oracle line should have a counterpart, and a missing one is either ported or recorded as a
  documented deviation (the PST `SlotMap` remap here is recorded in the doc block, not dropped silently).
- **Empty-slot interactions are law too.** `Button.OnDoublePress (OpenItemAmountWindow)` sits at the end of
  the _empty_ arm (`:849–851`), after the three handlers are cleared — a "there is nothing there" branch that
  still binds something. The port's shared `bindItemSlotActions` binds double presses only for ground slots,
  so the inventory arm lost it. When a shared binder is factored out of two branches, diff it against both
  branches' full action sets, not just the one that looked interesting.

The PST `SlotMap` remap (`:760–791`, including the `using_fists` default-weapon display in slot 10) stays
unported and is now named as such in the function's doc block — PST is not the current target, and a silent
absence is worse than a recorded one.

Pinned by `r1883-inventory-slots.test.js` (9 tests): the IVSLOT/STONSLOT sheets and their cycles, the empty
slot's `LOCKED` + double press + cleared handlers, the authored background and tip, and the four states.

## 2026-12-06 — a host-era helper is not a port; and a refusal belongs to its family (r1884)

`OnDragItem` (`InventoryCommon.py:80–159`) is the busiest GUI handler in the inventory, and the reading
found three things in one body.

- **A "looks equivalent" helper that predates the port.** The container branch is a **store session**
  upstream (`DropDraggedItem` → `EnterStore` → `IsValidStoreItem` → `ChangeStoreItem` → `LeaveStore`,
  `:124–139`). The port calls a private `putItemInBag` written in the pre-port _"Authored BG2 inventory"_
  commit (1c79ab80) that replays the outcome by hand: a `bag.getBagDepositRefusal(...)` probe, the drop, a
  manual `removeItem`, the RESELLABLE/Expired vanish rule, `bag.addItem`, `saveStore`. It happens to match
  today's observed behaviour, and that is exactly the danger — nothing in it is derived from
  `IsValidStoreItem`/`ChangeStoreItem`, so every edge case they own (owner restrictions, theft, store-full
  ordering, the `SHOP_SELL` flag result) can drift independently. Recorded as **INV-5 (open)** and queued:
  the engine already has `Interface.setCurrentStore`/`closeCurrentStore` and
  `StoreSession.isValidStoreItem`/`changeStoreItem`, so the fix is wiring, not new machinery. **Prevention:**
  `git log -S <symbol>` on any suspicious helper — a helper that arrived with a commit titled "Authored …"
  is host-era code and must be re-derived from the oracle, not trusted because tests pass.
- **A refusal that is not universal.** "No armor switching during combat" reads as a game rule; upstream
  implements it as three family-specific strings with `if errorRef != -1:` guarding _both_ the message and
  the early return (`:91–104`). A family outside that list (IWD1, IWD2) is **allowed** to swap. The port had
  taken the BG2 arm as the law and returned unconditionally. This is the third instance this session of the
  same shape (r1882 demo hints, r1883 PST/IWD2 sprites, now IWD armour) — **the BG2 arm of a `GameCheck`
  chain is one arm, not the law**.
- **A two-arm branch whose `if` was dropped.** The PST disguise block (`:140–148`) is
  `if DUSTROBE in slot 2: set 2 + repaint; elif slot < 21 and AnimationType: clear`. The port had only the
  `elif`, so the dustman robe never applied — and with r1880's reader on the wrong dictionary, neither half
  of the PST disguise worked. The `if` arm was invisible because its only visible effect is on PST.

`applyDisguiseAfterDrop` was extracted so the arm is pinnable without a real drop (the `dropDraggedItem`
call before it needs a live inventory), the way `portraitStateText` was in r1875. Pinned by
`r1884-dragitem-laws.test.js` (7 tests), including the converse cases: the robe outside slot 2 is not a
disguise, slot 21+ never clears, and IWD1/IWD2 really install a drag op where BG2 refuses.

## 2026-12-06 — the host-era bag deposit is now a store session (INV-5 closed, r1885)

INV-5 turned out to be a wiring job rather than a rewrite: `Interface::SetCurrentStore`/
`CloseCurrentStore`, `StoreSession.isValidStoreItem`/`changeStoreItem` and the `PY_BINDINGS`
`EnterStore`/`IsValidStoreItem`/`ChangeStoreItem`/`LeaveStore` all existed. The only thing missing was
someone calling them in upstream's order, so `putItemInBag` now does exactly that
(`InventoryCommon.py:124–139`) and nothing else: drop → enter the bag store → ask the store law → sell into it
or show the refusal → leave. The hand-rolled fallback (which had its own copy of the capacity check, the
removal and the RESELLABLE/Expired vanish rule) is gone, so those rules now live in one place,
`StoreSession.changeStoreItem`.

Two findings to carry forward:

- **A bag is a store with a _shorter_ answer.** `isValidStoreItem`'s bag arm is
  `getBagDepositRefusal(...) ? None : Sell` (`StoreSession.js:224–231`), so `SHOP_FULL` — which upstream's
  message switch tests for the IWD 24893 / ToB 54692 strings — is unreachable for a container: a full bag
  always shows 9375. Keeping the switch as written and pinning the unreachability is the honest port; removing
  the dead arm would hide that upstream wrote it for stores, not bags.
- **Upstream's bag deposit throws at the end, and that is the law.** After the deposit the cursor is empty,
  so `GemRB.GetSlotItem (0,0)` answers `None` and the next line (`item['ItemResRef']`) raises
  (GUIScript.cpp:8861–8863). Everything after it — the trailing `DropDraggedItem`, the PST disguise block,
  the berserk drop — never runs for a bag deposit. The port reproduces the abort (no disguise write, no
  trailing drop) and logs it at DEBUG, which is what rule 12 asks for where upstream dies silently in the
  handler. **Do not "fix" this into a graceful path**: the observable behaviour of a real game is that a bag
  deposit ends the handler there.

Pinning notes for the next inventory slice: `putItemInBag` is exported so its five-step sequence can be
driven against a real `Store` (the test asserts the current store is cleared again, the item leaves the pc
slot, the bag receives the very CREItem and `SaveStore` sees the bag); the abort case installs a real drag op
and lets `addSlotItem` succeed so the cursor really empties. `onDragItem` stays unmarked — its monk/offhand
and berserk arms are still unread.

## 2026-12-07 — InventoryCommon's tail handlers: the law goes back into the engine (INV-8, INV-9, r1886)

Item 7's inventory slice closed the last handlers before `openItemInfoWindow`, and one of them was a
rule-13 case rather than a missing branch. `InventoryCommon.OnDropItemToPC` (`InventoryCommon.py:161–171`)
is four lines: the party gate (`:164–165`), the MsgSys clear (`:167`), `DropDraggedItem(pc, -3)` (`:170`).
The ported engine function had the last three, and the gate lived **only** in the host hook
`boot.js:5288–5308`, which re-implemented the whole handler. A headless caller of the engine function could
therefore hand an item to a non-member, and the law had two homes. The fix is the ordering rule 13 asks for:
the engine function owns the gate, and the hook is now a svc seam that calls it (the alias
`guiDropDraggedItem` disappeared with the copy).

One mapping detail worth keeping: Python compares the **PartyID** it was handed (`pc > GetPartySize()`); the
port is handed the _actor_, so the same test reads `pc.InParty`. That is the only form of the comparison
available at the port's seam, and it keeps the refusal identical for the ids `GUICommonWindows.py:310`
passes.

`OnDragItemGround` (`:45–62`) was missing an arm entirely: `:57–58` plays
`GemRB.GetItem(slot_item["ItemResRef"])["DescIcon"]` when `GameCheck.IsPST()`. Sounds are the documented
no-op seam, so the arm lands as a DEBUG line naming the resolved `DescIcon` — the value the seam would
consume — rather than as a fabricated host sound. The same handler's empty-slot guard and `MouseLeaveSlot`'s
null-selection guard were silent (`rule 12`); both now log what they refused.

Two facts read out of the oracle that look like bugs and are not, recorded so a later round does not "fix"
them:

- **`GemRB_GetContainerItem` does not null-check the slot item.** `GUIScript.cpp:6815–6848` guards only
  `index >= container->inventory.GetSlotCount()` and then dereferences `ci->ItemResRef` unguarded. The port
  does the same (`GUIScript.js:1196`), which means a real container slot is never "present but empty" — an
  empty pile is an out-of-range index. The r1886 fixture had to learn this the hard way; it is upstream's
  shape, not a port hole.
- **`GemRB.DragItem`'s third argument is a sound.** `PARSE_ARGS(args, "iiO|ii", &globalID, &Slot, &resref, …)`
  (`GUIScript.cpp:9351–9355`) takes the Python's `item["ItemIcon"]` into a `ResRef Sound`, so
  `dragItem(gs, actor, slot, count, type)` omitting it is the same sound seam, not a dropped parameter.

The hover quad (`:214–245`) closed in the same round: `mouseEnterSlot` re-runs `UpdateSlot` and answers
SELECTED / ENABLED, and it is now pinned on the real BG2:EE pack in `r1653-wave10-guis2.test.js` — both the
fitting branch and a refusing one, the refusal injected through the `svc`'s `gs` so the real binding is
untouched. The pin needed GUIINV's binding convention (`GUIINV.js:121`, `button.value = slot + 1`, and
`MouseLeaveSlot`/`UpdateSlot` reading `Button.Value - 1` back as the slot-table row) to find the right
control. `mouseEnterGround`/`mouseLeaveGround` were already pinned there. Six markers added; verified
**919 → 925**. Four handlers remain in item 7: `openItemInfoWindow`, `onDragItem`'s monk/offhand and berserk
arms, and `readItemWindow`/`openAbilitiesWindow`/`setEncumbranceLabels`; `onDragItem` still stays unmarked
until those arms are read.

## 2026-12-07 — the item-info window's family texts, and two arguments the port had dropped (INV-10…INV-19, r1887)

The window's _structure_ was already faithful — the control ids, the modal shadow, the default/escape
pair, the `SetEventProxy`, the icon flag sets, and the `itemtype & 1` / `& 2` mapping onto
`!ground` / `!identified`. Everything the audit found was on the family axis, which is why it survived
this long: **the BG2:EE path renders correctly either way**. That is the same shape as the r1702 H8
amount-window finding one window over, and it says something general about `UpdateItemDisplay`: upstream
opens the function with a seven-element `strrefs` list chosen by family (`InventoryCommon.py:386–395`),
and every later `SetText` is an index into it. A port that reads the numbers off the BG2 branch without
noticing the list gets a window that looks right on the target family and is wrong on the other five.

`itemInfoStrRefs` now carries the three rows (PST, GemRB demo, everything else), which also fixed the
"not identified" banner and the Identify/Abilities captions for free.

Two argument-drops surfaced only because the arms were re-read against the oracle rather than spot-checked:

- **`ConsumeItem` is `UseItem(pc, slot, 0, 5)`** (`:872–878`). The port passed the slot alone, so the
  header index and — more importantly — `force = 5` were lost. The comment upstream is explicit that the
  force is what makes PST's clot charms work ("pst also requires forcing the target (eg. clot charms),
  which doesn't hurt elsewhere"), i.e. the missing argument is a PST-only behaviour on a BG2-shaped call.
- **`ItemPress` closes the window _after_ the action** (`:363–368`). The port closed first, which happens to
  work for the presses that only open _another_ window but is wrong for `UseItem`: the targeting/consumption
  path expects the source window to still exist. The container arm had the mirror-image bug — it never
  closed at all, so "Open container" left the details page underneath the store.

`drink` is worth a note because it looks like a local variable and is not: it is computed once for the whole
chain, and PST's `IE_INV_ITEM_CONVERSABLE` sets it to `True` _before_ the chain (`:487–490`) with a comment
that the bit means "usable", not "conversable" (clot charm). A port that computes the same predicate inside
the dialog arm — which is where the name suggests it belongs — silently loses (a) the PST non-potion case and
(b) the `and not dialog` guard on the consumable arm.

PST's description cycling (`:544–569`) came with the slice. `CycleDisplayItem`'s `while not slot_item` has no
counter upstream; the port walks the slot table once (rule 21) and logs the exhausted case (rule 12) instead
of trusting the loop to terminate.

Three rows stay open and are the next slice: `GetItemDescription`'s IWD2 usability listing (**INV-16**, the
biggest — three 2DA walks plus the 31530 header), its PST "NOTE:" recolouring (**INV-17**), and the IWD2
identify-feedback rolls (**INV-15**). `openItemInfoWindow` therefore stays **unmarked**: the window is right
for BG2:EE but its description text still comes straight from `item.getItemDesc`.

A test-harness fact worth keeping: `logMsg` shows a message when `msg.level >= LL`, and `LL` defaults to `0`
— so a WARNING (2) is _hidden_ under the DEBUG level (5) that `withDebug` sets. Assert DEBUG lines inside
`withDebug`, assert WARNING/ERROR lines outside it. The Logger itself does not exist until `toggleLogging(true)`
runs, so a test that wants any line at all must call it (r1886 only saw lines because a boot path had already
created one).

## 2026-12-07 — GetItemDescription: three 2DA walks and a regex that is not a paragraph match (INV-16, INV-17, r1888)

`GetItemDescription` (`InventoryCommon.py:243–274`) is the last piece of the item-info window and lives
apart from it, which is why the r1887 slice could not close it: the description control received
`item.getItemDesc(identified)` directly, so the two decorations never ran. Both are now in
`getItemDescription` (`InventoryCommon.js`), and the window calls it.

**The IWD2 listing is three independent mask windows**, not one test: alignment/stance `0x3F000`, race
`0x3F800000`, classes `0xFFF` (`:261–265`). Each has its own table walk, and the class one has the
kit-exception inner loop that names individual kits when the item excludes only some of a class's kits.
Two details are worth carrying forward:

- **`UsabilityBitmask` is an unsigned dword.** The gate is `usabilityMask > 0`, so reading the field
  through `| 0` makes an item that restricts only the top race bit (`0x80000000`) read as negative and
  silently skip the whole listing. The port uses `>>> 0`. The same trap exists at the _row_ level, where
  upstream compensates explicitly: a racedata `USABILITY` of `0x7FFFFFFF` is turned back into
  `0x80000000` before testing (`:304–306`).
- **`Table.GetValue` has three shapes** (`GUIScript.cpp:628–675`): no type answers a _number_ for a
  numeric cell and the string otherwise, `GTV_REF` expands the strref through `core->GetString` (so the
  racetext name arrives as text, not as a ref), and `GTV_STR` returns the raw cell. `tableGetValue` mirrors
  all three because the walks depend on which shape each column has.

**The PST block is a line match wearing a paragraph's clothes.** The regex
(`:269`) is `^([A-Z][A-Z][A-Z][A-Z]+[: ]..[a-z"].*?($|\r?\n(\r?\n)?))` with `MULTILINE | DOTALL`, and the
`$` alternative matches at the first line end, so the coloured span ends with the prefixed _line_ — the
blank line below it stays outside the tags. The port keeps the upstream regex verbatim (four capitals, not
the literal "NOTE", because translations such as the Czech `POZN` are covered by the same law) and uses a
global replace, because Python's `re.sub` replaces every match. Both are pinned by
`r1888-item-description.test.js`, whose fixtures are synthetic 2DA text so each mask row is deliberate.

`getItemDescription` is exported (the window and the tests share it) and carries a verified marker;
verified **925 → 926**. INV-15 — the IWD2 identify-feedback rolls, which need GemRB's patched
`str.format` on TLK strings — is the only row still open in this file.

## 2026-12-07 — the split dialog is module state, and OnDragItem must respect it (INV-20, INV-21, r1889)

`OpenItemAmountWindow` looks like a self-contained dialog and is not: it writes three Python **globals**
(`ItemAmountWindow`, `UsedSlot`, `StackAmount`), and a _different_ handler reads one of them to decide
whether to run at all. `OnDragItem` opens with `if ItemAmountWindow != None: return` (`:83–85`) — the split
dialog's own controls share the slot buttons, so a drag underneath it would otherwise lift and drop items
while the user is choosing an amount. The port kept the dialog's body as a local and had no global, so that
guard could not exist; it now does, together with the close hook that clears it (`ItemAmountWindowClosed`,
`:664–670`).

The rest of the slice was the same class of "looks local, is not": the split's Done is its own Python
function (`DragItemAmount`, `:195–214`) that repeats the emergency drop and the single-slot redraw before
dragging the typed amount and closing. The port had folded it into an inline `done` closure that skipped
both. `dragItemAmount` is now the function, and both redraws call the ported `updateSlot` rather than
repainting the whole page — which matters on a 40-slot inventory page and is what upstream asks for.

One test-harness fact the round produced, worth keeping because it will bite again: **these globals are
module state shared by every test in the file.** A dialog left open in one test silently disables
`onDragItem` in the next, and the failure looks like a missing monk arm rather than a stale global. Each
test that opens the split dialog closes it.

`openItemAmountWindow` carries a verified marker; verified **926 → 927**. `onDragItem` stays unmarked: its
monk refusal is pinned here, the bag deposit in r1885 and the disguise block in r1884, but the
cursed-berserk trailing drop (`:155–158`) still needs a headless equip chain to prove.

## 2026-12-07 — the inventory tail: PST's scroll refs and a radio group the port never bound (INV-22…INV-27, r1890)

Three handlers were "ported" in the sense that they existed, and all three had the same shape of gap: the
BG2:EE arm was right and the rest was not.

`ReadItemWindow` was a good example of a _guard_ being mistaken for a _family_. Its three 72xxx/48806
strings are gated on `GameCheck.HasTOB()` — a resource probe (`worldm25`) — and the port had substituted
`isBG2OrEE`, which is true for a classic BG2 install that has no Throne of Bhaal. The distinction matters
because the port's own `hasTOB` already existed and was already used elsewhere in the same file; the
helper was simply not called. The PST half was missing entirely, including `GetPSTPersonalizedRef`, whose
one subtlety is that Python resolves a _negative_ index happily (`SPECIFIC` 0 → offset 2) and raises only
past the table's far end. The port mirrors the negative case and holds the base ref with a WARNING for the
rest, which is the rule-12 version of an `IndexError`.

`AbilitiesItemWindow` was the round's real find. Its three buttons are a **radio group bound to the GUI
dictionary** (`SetVarAssoc("Ability", i)`, with the opening `SetVar("Ability", slot_item["Header"])`), and
the port had replaced the whole mechanism with a local `selected` variable. The visible behaviour on BG2:EE
is identical — the radio look comes from the flag, and clicking a button repaints — but nothing was
written to the dictionary, so any other script reading `Ability` saw a stale value, and the port's Done
path had grown its own copy of the selection. `controlSetVarAssoc` (GUIScript.js, the ported
`Control_SetVarAssoc`) had existed all along; the same "helper exists, caller doesn't use it" pattern as
the TOB guard above. The `GUIBTBUT` frame is BG2-family only, and an empty header also clears its icon.

`SetEncumbranceLabels` needed one line: upstream divides by the maximum with no guard. In C++/Python that
raises; in JS it produces `NaN`, and `NaN` compares false against both thresholds, so the label silently
takes the lowest branch. The port now holds `ratio = 0` and logs — the hold-state rule applied to a
divisor that upstream never checks.

Verified **927 → 931** (`readItemWindow`, `scrollFailureRef`, `openAbilitiesWindow`,
`setEncumbranceLabels`). Item 7 now has one missing arm left, **INV-15** (the IWD2 identify-feedback rolls).

## 2026-12-07 — TryAutoIdentification's three IWD2 rolls (INV-15 closed, r1891)

The last open inventory row was the one every slice kept deferring: IWD2 does not use the single lore
comparison the other games use. `TryAutoIdentification` (`InventoryCommon.py:594–651`) runs **three** rolls
in a fixed order — knowledge arcana (`lore >= item["LoreToID"]`), then alchemy for potions (item type 9),
then bardic lore (`bardLevel + intBon >= LoreToID`) — and each one prints a _pair_ of messages, selected by
`39263 + success` / `39262 - success` / `39259 + success`, when `EnableRollFeedback` is on. The port had a
logged "pending" stub in its place, and the caller (`openItemInfoWindow`) was passing no feedback flag at
all, where upstream passes `True, True`.

Two details worth keeping:

- **The return value is the LAST roll's outcome, not "any success".** Each successful roll returns `True`
  immediately; the function's tail returns `success`, which by then holds the bardic-lore result or the
  failed arcana/alchemy result. A port that accumulates `||=` answers `true` for a character whose alchemy
  saved the item but whose bard roll would have been reported last.
- **`GetAbilityBonus` is a formula, not an actor method** (`GUICommon.py:95–97`: `GetPlayerStat//2 - 5`).
  The ability bonus is _already_ part of `GetPlayerStat(pc, IE_LORE)` — upstream says so in a comment — but
  it is printed separately in the message, which is why the same number appears twice in the arcana line.

**A placeholder contest, recorded per rule 11.** The feedback strings are fetched with `GemRB.GetString()`
and formatted with `str.format(...)`, but the TLK text carries old-style `%d` specifiers — upstream's own
comment (`:610–612`) says its tokenizer rewrites them to fmt-compatible `{}`. The C++ binding does no such
rewriting (`GUIScript.cpp:470–478` returns the text verbatim), so which form a given install's TLK holds is
a data question the port cannot answer at build time. `formatRollFeedback` therefore substitutes **both**
forms in argument order: `{}` when the string has any, `%d`/`%s` otherwise. That keeps the shipped text and
the Python call agreeing without inventing numbers or dropping the message.

`tryAutoIdentification` is exported and carries a verified marker; verified **931 → 932**. Item 7's last
open behaviour is now the cursed-berserk drop pin (a headless equip chain), after which the remaining
inventory work is `GUIINV`.

## 2026-12-07 — the cursed-berserk drop, pinned through the real binding (r1892)

`InventoryCommon.py:155–158` ends the drag handler with

```python
if GemRB.GetPlayerStat (pc, IE_STATE_ID) & (STATE_BERSERK) and GemRB.IsDraggingItem ():
    GemRB.DropDraggedItem (pc, -3)
```

— "drop item if it caused us to disable the inventory view (example: cursed berserking
sword)". The port had the law in the right place but carried no pin, and the previous
attempt to write one failed for an instructive reason worth recording: the chain it drove
never reached `AddSlotItem`, so `IsDraggingItem()` was true for the wrong reason and the
test would have passed whether or not the law existed.

Two traps, both now documented in the test:

- **`GetSlotType` hides a quick-weapon slot's resref** when the actor has `PCStats` and the
  slot is unassigned (`GUIScript.cpp:5680–5690`). `SLOT_MELEE` is `-1` until
  `Inventory.initSlotTable` runs, so _every_ low slot looks like a weapon slot and gets an
  empty `ResRef` — which sends `OnDragItem` down its "Slot takes no items" refusal. The
  fixture therefore omits `PCStats` rather than pretending the actor has none of that
  state, and the reason is in the test's header.
- **The law only fires on a _swap_.** `DropDraggedItem` releases the cursor when the item
  goes in (`GUIScript.cpp:9503–9510`), so a plain deposit leaves nothing dragged and the
  check is a no-op. The realistic path is: slot taken → deposit fails → `WhyCantEquip`
  answers `HCStrings.count` → `TryToUnequip` lifts the old item onto the cursor → the retry
  succeeds → `res = ASI.SWAPPED`, cursor = the displaced item. That is the berserking
  sword's exact story: it goes in, the state turns on, and the weapon it replaced is
  stranded on a cursor for a page that is now disabled.

The pin asserts the reading order too: the test's `getStat` records how many deposits had
happened when `IE_STATE_ID` was read, and a state that answers BERSERK before the deposit
does **not** fire the law. `onDragItem` now carries the marker naming its four tests
(r1884 armour-in-combat + disguise, r1885 bag deposit, r1889 amount-window guard + monk
refusal, r1892 berserk); verified **932 → 933**.

## 2026-12-07 — `StanceAnim`, the demo paperdoll and GUIINV's verified set (r1893)

`PaperDoll.py:17` declares `StanceAnim = ""  # set before use`, and every game pack assigns
it when its GUIINV module is imported (`bg2/GUIINV.py:22` → `"G11"`, `demo/GUIINV.py:22` →
`"WK"`). The port had no `StanceAnim` whatsoever, which hid a second gap: `GetActorPaperDoll`
(`:76–84`) is a three-way dispatch — IWD2's table walk, then **the demo's** armour-level
resref plus the suffix, then `GetActorPaperDoll0` for everyone else — and the demo arm was
missing entirely, so the demo pack could only ever fall through to a `pdolls` lookup it has
no table for.

Both are now in place: `setStanceAnim`/`getStanceAnim` in `PaperDoll.js` and the demo arm
ahead of `getActorPaperDoll0`, with `GUIINV.js` installing `"G11"` at module scope exactly
as the pack does on import. Nothing changes for BG2, and that is the point worth recording:

> **`GetActorPaperDoll0` never appends `StanceAnim`.** Only the demo (`:82`) and IWD2
> (`:113`) arms do. The `"G11"` the BG2 pack installs is therefore inert for the BG2 path,
> and appending it "for consistency" would break every BG2 paperdoll. The fact is commented
> at the return site and pinned by a test that sets the suffix and asserts the bare resref.

`GUIINV.js` itself needed only one line-level fix: `RefreshInventoryWindow` re-sets the two
hp tooltips (`:170`, `:176`) — the port had them in `InitInventoryWindow` only (`:77`,
`:81`). Everything else in the file was read line by line and matched, so the round's real
product is its pins. `r1893-guiinv-refresh.test.js` (10 tests) covers both paperdoll arms,
the refresh's label set (name, class strref, hp pair and their tooltips, gold, encumbrance,
armour class), the BASE-stat colour swatches (`:182–188` — `GetPlayerStat(…, 1)`, not the
modified stat), the dead and unselectable shadings (`:191–193`, `:224`), the ground pile's
three states plus its press handlers (`:196–221`), the scrollbar clamp `max(0, ItemCount-4)`
with a dead character's empty range (`:107–116`), and `InitInventoryWindow`'s alias/feedback
/`ItemButton`/`TopIndex` bindings (`:27–100`), including the rule-12 warning for a pack
without a feedback control. Two fixture facts came out of it and are recorded in the test:
`GetContainerItem` does not null-check the CREItem it reads, so a container hole must be
modelled as out-of-range; and `GetSlotType` hides an unassigned quick-weapon slot's resref,
so a drop fixture must not carry `PCStats` (the same trap that defeated r1892's first try).

`initInventoryWindow`/`updateInventoryWindow`/`refreshInventoryWindow` and
`getActorPaperDoll` now carry `verified` markers; verified **933 → 937**. Item 7 of the
remaining-parts plan (InventoryCommon + GUIINV) is closed; the next Phase-5 work is §8
item 2, the GUI header-declaration gaps.

## 2026-12-07 — the level-up news, and four §8/§7.2 notes that were already done (r1894)

`LevelUp.js` (383 lines) carried **no `verified` marker at all**, so the whole file sat
outside every tier of the report — the same shape as `ScriptedAnimation.js` before r1867.
The first slice is `GetLevelUpNews` (`LevelUp.py:319–440`), the text the level-up screen
shows, read arm by arm against `getLevelUpNews` and pinned by
`r1894-levelup-news.test.js` (10 tests). It is faithful, and the arms worth knowing:

- **The saving-throw refs are not contiguous.** The five stats are
  `IE_SAVEVSDEATH…IE_SAVEVSSPELL` (9–13) but the strings are 5277/5278/5279, then
  **5282** for breath and **5292** for spell (:359–362). A `5277 + i` loop is right by
  accident on three and wrong on two.
- **Only improvements count** for saves (`CurrentSave < OldSaves[i]`), one blank line
  follows the block if anything improved, and THAC0 also needs a _drop_. The hp arm is the
  odd one: `OldHPMax != new` prints the difference **even when it is negative**, which the
  test pins as `-1`.
- **The spell blocks** print a 61269 line only for levels that actually gained a slot, with
  `SetToken("LEVEL", i+1)` immediately before each — so the token is per line, not per block.
- **Backstab** needs a thief (`Classes[i] == 4`) _and_ a current multiplier above 1; **lay
  on hands** needs the CLAB innate `SPCL211` before the class row's `LAYHANDS` table is even
  opened. Both are gated upstream and both gates are pinned.
- One structure note recorded in the code: upstream compares the class **id**, while the port
  round-trips through `clastext.CLASSID` because it carries row names — equivalent while
  CLASSID is unique per row, and a future entry shape can just carry the id.

**Four notes from the plan turned out to be already done**, and were read rather than
assumed:

| note                                                                                                                | verdict                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| §8 item 2 — `TextArea.h` `SetFont`/`ClearText`/`MarkDialogStart`/`TextHeight`/`InsertText`, the `SelectOption` pair | all five exist (`TextArea.js:388,340,378,517,645`) and `InsertText` is **commented out upstream** (`TextArea.h:144`) — nothing to port |
| §8 item 2 — `Control.h` `QueryText` default                                                                         | present (`Control.js:293`, "the base is empty")                                                                                        |
| §8 item 2 — `GUIFactory` `DestroyWindow` path                                                                       | the oracle has **no** `DestroyWindow` anywhere in `core/`; `GUIFactory` is `CreateWindow` only and is complete                         |
| §8 item 2 — `GUIScriptInterface` `GetScriptGroupFromObject`                                                         | does not exist in the oracle either; `ScriptingClass()` remains a recorded deviation (there is no Python proxy class to name)          |
| §7.2 item 8 — `Map.js` debug rasters                                                                                | already ported (`drawDebugOverlay`, `Map.js:2095`, with the three palettes built once at `:165–205`)                                   |

That is the value of a "confirm the note" pass: the remaining §8 surface is `TextArea`'s
layout family, `View`/`Window`/`EventMgr`'s flagged bodies and `TextContainer` — not the
header declarations the note listed. `getLevelUpNews` gained the file's first marker;
verified **937 → 938**. Item 8's remainder: the rest of `LevelUp.js`/`DualClass.js`, the
`CREImporter` write path.

## 2026-12-07 — the reactivation's priest half (r1895)

`ReactivateBaseClass` (`LevelUp.py:515–602`) already had r1689's pins for the hi-bit
proficiencies, the better-of THAC0/saves and the mage slot arm, so the read this round went
straight at the part nothing named: the **priest** branch (`:580–601`). Three details turned
into laws:

- **The priest table is indexed by names, both axes.** Wizard slots use
  `GetValue(Level[1]-1, i)` (two indices); the priest branch uses
  `GetValue(str(Level[1]), str(i+1), GTV_INT)`, i.e. a row named by the level and a column
  named by the spell level. The port's `queryFieldSigned(String(level), String(i + 1))` is
  the same call because `Table.queryField` resolves string names — worth a pin precisely
  because a numeric rewrite would silently read the wrong row.
- **CLERICSPELL beats DRUIDSPELL**, and the winner feeds _both_ the slot table and the class
  flag; a druid-only class goes through `GetPriestSpellTable` first (`:584`).
- **The class flag is requested once per spell level that has slots**, inside the loop —
  not once per class. A refactor that hoisted it would still work, but the pin records the
  upstream call shape, so a future "optimisation" shows up as a test failure and gets
  decided deliberately.

`IE_SPELL_TYPE_WIZARD` is **1** and `IE_SPELL_TYPE_PRIEST` is **2**? No — the test had to
stop guessing: the wizard arm's `setMemorizableSpellsCount` receives the exported constant
verbatim (`IE_SPELL_TYPE_WIZARD` from `core/Spellbook.js`), and the test now asserts against
the import rather than a literal. That is the general lesson from this file: three of the
five tests failed first on a literal someone had "remembered".

A missing `LearnPriestSpells`/`GetClassFlag` pair keeps the slots and logs the gap
(rule 12), which is the behaviour r1689's comment promised but no test held.
`reactivateBaseClass` now carries the marker naming both suites; verified **938 → 939**.

## 2026-12-07 — the level-up spell scan (r1896)

`GetNewSpells` (`LevelUp.py:603–665`) is short and decides four numbers the player sees and
keeps, so it was worth reading arm by arm. It is faithful; the laws now pinned:

- **The branch order is the law.** `if MageTable != "*"` → **elif ClericTable != "_"`→`elif DruidTable != "_": if HaveCleric == 0`. A mage/cleric multi therefore takes the mage
arm and never touches the cleric table, while a ranger/cleric multi keeps the cleric
profile only if the cleric was seen first — the port's combined
`else if (cleric !== "_" || (druid !== "_" && !haveCleric))` reproduces that, and the test
  asserts the _loads_ (which table was opened) rather than just the totals, because the
  totals can match while the wrong table was read.
- **The specialist +1 is conditional** (`if NewWSpells[j] > 0: NewWSpells[j] += Specialist`,
  `:641–645`): a specialist must never gain a spell level it cannot cast. The test pins a
  level whose table value is 0 and asserts it stays 0 while its neighbour gains one.
- **A divine class contributes its class flag even when the mage arm decided the slots**
  (`:689–701` loops the classes again in `SaveNewSpells`), so `casterFlags` is collected
  before the branch, not inside the priest arm.
- `if Classes[i] == 0: break` (`:620`) is a sentinel, not a skip: the scan ends there.

Two test-authoring notes, both now generic: `KitList.GetValue(Kit, 7)` is looked up by the
**numeric** kit index (`getKitIndex` returns `IE_KIT & 0xfff` for a 0x4xxx kit), so a fixture
keyed by row name silently answers 0; and `GetColumnCount()` is the table's width — a helper
that counts the cells a row happens to spell out under-reads a sparse 2DA and hides exactly
the arm under test.

`getNewSpells` is exported (upstream's module-level function, and now reachable from a test)
and carries the marker; verified **939 → 940**. `SaveNewSpells` is the next slice: it commits
the slots and re-learns priest spells, so it needs the same fixtures plus a spellbook.

## 2026-12-07 — the Done press's spell commit (r1897)

`SaveNewSpells` (`LevelUp.py:667–701`) is what makes the level-up screen's promises real, and
its shape is two independent halves:

- **The wizard half runs on `DeltaWSpells > 0` alone**, writing every level whose new count
  is positive. It does not check the book's current state — upstream trusts the delta.
- **The priest half** writes each positive level and then asks the _book_
  (`GetMemorizableSpellsCount(pc, PRIEST, i, 0)`, extra=0 i.e. without bonus spells) whether
  the level is castable at all, and only then re-learns. That gate is the one that matters:
  a character can have a bonus slot at a level the class cannot yet cast, and
  `LearnPriestSpells` would otherwise hand out spells the class has no business knowing. The
  test pins both sides — level 1 (gain → pass) and level 2 (no gain → skipped) — and counts
  `learnSpell` calls, so a gate that stopped working shows up as an extra call.

**Port shape, recorded rather than hidden.** Upstream re-walks `Classes` inside this function
to recompute each divine class's flag (`IsCleric`/`IsDruid` → `GetClassFlag`). The port reuses
the `casterFlags` list `getNewSpells` already collected for exactly those classes, in the same
order — the flags are a _derived_ fact of the scan, and recomputing them twice is how the two
halves would eventually disagree. Two tests hold the seam: two flags ⇒ two passes per level,
and the slot is still written once (not once per class).

Nothing diverged. `saveNewSpells` is exported and carries the marker; verified **940 → 941**.
`LevelUp.js` is now down to `HideSkills`/`RedrawSkills` and `OpenLevelUpWindow`'s body, which
needs the CHU window rather than tables — the next round's shape.

## 2026-12-07 — the level-up window's two redraw laws, and one kept deviation (r1898)

`HideSkills` and `RedrawSkills` (`LevelUp.py:279–316`) were the last two pieces of
`LevelUp.js` that no test could touch, because they lived as closures inside
`openLevelUpWindow` — the window object and the three budget variables were captured, so
"export it" was not available without restructuring. They are now module functions
(`hideSkills(window, i)`, `redrawSkillsWindow(window, budgets)`) called from the closure, which
is the shape upstream has: two module-level functions that read their window through a module
global. Two differences are deliberate and recorded:

- **The budgets are arguments, not GUI variables.** Upstream's `RedrawSkills` reads
  `GetVar("HLACount")`, `GetVar("ProfsPointsLeft")` and `GetVar("SkillPointsLeft")` back out of
  the dictionary, because `LUProfsSelection`/`LUSkillsSelection` write their remaining points
  there and that is the only channel back. The port's pickers _return_ their remaining points,
  so passing them is the same law with one hidden channel fewer — and it is precisely the
  hidden channel that made the old closures untestable.
- **`LV-1`, the kept deviation (rule 13).** Upstream's HLA arm is
  `if (IsBG2() or IsAnyEE()) and HLACount == 0: HLAButton.SetState(DISABLED)` — there is no
  `else`. `LevelUpHLAPress` sets `HLACount` to 0, calls `RedrawSkills`, restores the count and
  opens the HLA window; when the player **cancels** that window, nothing ever re-enables
  control 126, so the HLA button stays dead for the rest of the level-up. The port asks
  "disabled when 0, unpressed when > 0", which is what the surrounding flow implies. This is a
  UI-correctness deviation rather than a host convenience, so it is kept and recorded here
  instead of being silently inherited — if a later parity pass decides upstream's stuck button
  is the law, the fix is one line and this test already pins the current behaviour.

Nothing else diverged: the row indexing (`0x10000000+32+i`, `i*2+17`, `i*2+18`,
`0x10000000+43+i`), the `DISABLED` + `NO_IMAGE` pair on both buttons, and the
"all three budgets spent" Done gate all match. The port's extra tolerance for a pack that
lacks one of a row's controls is a rule-12 guard, recorded in the test.

Both functions carry markers; verified **941 → 943**. `LevelUp.js` now has one unmarked
piece left: `openLevelUpWindow`'s own body.

## 2026-12-07 — `DumpUnusableItems` lands, its drop pins do not (r1899)

The dual-class Done press had a hole nobody had named: `DualClass.py:126–147` dumps every
equipped item the **new** class cannot use, and `:238` calls it right after the new THAC0 and
saves. The port had no `DumpUnusableItems` at all — not in `DualClass.js`, not in
`core/DualClass.js` — so a fighter→mage switch kept the plate armour equipped and kept its
bonuses. That is now ported (`dumpUnusableItems`, called from `dcMainDonePress`), faithful to
the twelve equipment slot types, the resref form of `CanUseItemType`, the drag-then-drop
`-3`/`-2` pair and the "inventory was probably too full" fallback.

**What did not land is the pin for the drops, and this entry exists to say so plainly.** The
function carries `reviewed against upstream`, not `verified`: three arms have tests (a usable
item stays equipped, the carried inventory is never visited, a slot type matching none of the
twelve masks is skipped), while the `-3` deposit and the `-2` fallback are `todo` in
`r1899-dualclass-dump.test.js`. Two fixtures failed to reach `addSlotItem`: the drop refused
before the deposit, which is the same failure shape that made r1892's first berserk pin prove
nothing. Rather than mark the function verified over unpinned code, the tier was lowered and
the gap recorded as **DI-1** — the honest trade, and the reason the marker tiers exist.

Recorded facts from the attempt, worth keeping:

- `SLOT.WEAPON` is **256**, not 2 — the slot masks are bit flags (`HELM` 1, `ARMOUR` 2, …
  `QUIVER`), and `GetSlots` tests `(type & mask) === mask`, so a fixture that sets a slot's
  type to a small number matches only the small masks. Two of the three failing assertions in
  the first run were this, not the port.
- `DropDraggedItem(-2)` needs `actor.getCurrentArea().getPile(actor.Pos)`, and `DragItem`
  routes gold through `CanMoveItem(goldResRef/hasFeature)` before it ever installs a drag — a
  fixture that omits `hasFeature` silently takes the gold path and never drags.

Next: the fixture starts from a real `Inventory` instance (r1892's eventual shape), then the
two `todo` tests become real ones and this marker can rise to `verified`.

## 2026-12-07 — DI-1's fixture: one slot-type law, two questions (r1900)

r1899 left `DumpUnusableItems` `reviewed` rather than `verified` because two of its arms — the
`-3` deposit and the `-2` ground fallback — would not fire in the fixture. The cause was not
the port. `dumpUnusableItems` asks the slot-type law **twice**, for two different questions:

1. `CanUseItemType(slottype, resref, pc)` — _may the new class use this equipment?_ Answer 0
   means "no", and that is precisely the case the dump exists for.
2. `DropDraggedItem(-3)` internally — _may the item go into the inventory?_ Here the law is
   asked about the **inventory** type, and 0 would mean the drop itself is refused.

The fixture expressed "the new class cannot use it" by making the fake answer 0 to everything,
which also refused the drop at step 2 — so `addSlotItem` was never reached and the two asserts
failed against a **correct** implementation. This is the same class of error as r1875/r1879's
"the fixture encoded the misunderstanding" lesson, in a new disguise: a _stub_ that serves two
callers with one answer cannot express a two-question law.

The fake now answers: 0 for the equipment slot under test, `SLOT.INVENTORY` for `-1`/inventory
slot types (and for everything when the item _is_ usable). With that, all six arms pass — the
deposit at `-3`, the full-inventory fallback to the pile at `-2` with its rule-12 message, the
usable item left alone, the carried inventory never visited, each of the twelve equipment masks
visited in turn (quiver included), and an unmatched slot type skipped without touching the
actor.

`dumpUnusableItems`'s marker rises from `reviewed against upstream` to
`verified, unit-tested (r1899-dualclass-dump.test.js)`; verified **943 → 944**. DI-1 is closed
with its pins in place, which is what r1899 deliberately deferred rather than faked.

## 2026-12-07 — `CanDualInto`, and a splice that ate a function (r1901)

`CanDualInto` (`DualClass.py:402–434`) decides which classes the dual-class screen offers, and
it was another closure over the module's `flow` globals — the pattern this file repeats. It is
now `canDualIntoClass(index, { classes, kitName, pc, gameData })` with `canDualInto(index, pc,
svc)` kept as the thin flow wrapper, so the law is reachable from a test without a CHU window.
The three gates, in upstream order, are all pinned: the `dualclas` matrix, the `alignmnt` matrix
reached through `aligns` (column 3 is the extended alignment the CRE stores, column 4 names the
alignmnt column, and a `"-1"` there means "no such alignment"), and the six `abdcdsrq` ability
minimums. Two details that would be easy to "improve" wrongly: the comparison is `<`, so exactly
at the minimum is allowed, and a missing `abdcdsrq` row skips the check rather than refusing.

**A self-inflicted regression, and how it was caught.** Extracting the function was done by
splicing the file between `function canDualInto(...)` and the next doc comment — and
`dumpUnusableItems`, which sat between them, was deleted with it. `npm run check` passed,
`build:web` passed, and the marker count only looked slightly odd; what would have caught it is
the test suite, and indeed `r1899-dualclass-dump.test.js` fails immediately once the export is
gone. The lesson is the same family as the r1895 truncation: **a text splice between two anchors
takes everything between them with it.** Read the diff of a structural edit before running the
gate, not after; `git diff --stat` would have shown `2 more deletions than insertions` in a file
where I only meant to add.

Restored from `HEAD` and re-verified: 14 tests across both files, `dumpUnusableItems` back with
its `verified` marker, and `canDualIntoClass` new with its own. Verified **944 → 945**.

## 2026-12-07 — the dual-class Done gates disagree on purpose (r1902)

`DCProfsRedraw` (`DualClass.py:491–503`) and `DCSkillsRedraw` (`:598–608`) look like twins — both
read one budget out of the GUI dictionary and enable or disable their sub-window's Done button —
and they differ in exactly one character that is easy to "unify" away:

```python
if ProfsPointsLeft == 0:   DCProfsDoneButton.SetState (ENABLED)   # exactly zero
if DCSkillsLeft <= 0:      DCSkillsDoneButton.SetState (ENABLED)   # zero or below
```

`== 0` versus `<= 0` is upstream's, and it is not a typo: an over-spent **skill** budget still
lets the player leave the skill window (you cannot un-spend a thief skill once placed), while an
over-spent **proficiency** budget leaves Done locked. A future refactor that "fixes the
inconsistency" would either trap the player in the skill window or let them confirm a
proficiency allocation the game will reject. The pin therefore asserts **both sides of both
boundaries**: 0 unlocks both, `+n` locks both, and `-n` unlocks skills while keeping
proficiencies locked. That third case is the whole point of the round.

Both were closures over `flow`, so they became `dcProfsRedrawWindow(window, pointsLeft)` /
`dcSkillsRedrawWindow(window, pointsLeft)` with `dcProfsRedraw()`/`dcSkillsRedraw()` kept as the
flow wrappers — the same seam shape as r1898's `redrawSkillsWindow`. The two Done controls stay
distinct (76 proficiency, 25 skill) and each redraw is pinned to touch only its own, which is the
bug a copy-paste between the twins would produce.

No divergence. Verified **945 → 947**.

## 2026-12-07 — the priest limb's `break` is the "casts later" law (r1903)

`DCProfsDonePress` (`DualClass.py:511–534`) answers two independent questions in one block,
and the tempting refactor is to answer the priest one with a loop that _keeps going_:

```python
for tableName in (ClericTable, DruidTable):
    if tableName == "*":
        continue
    flag = Spellbook.GetClassFlag (tableName)
    if tableName == DruidTable:
        tableName = Spellbook.GetPriestSpellTable (tableName)
    table = GemRB.LoadTable (tableName)
    # make sure we can cast spells at this level (paladins, rangers)
    if table.GetRowName (0) == "1":
        NewPriestMask = flag
    break
```

The `break` sits **outside** the `if`, so the first non-`"*"` table is decisive even when it
says the class cannot cast at level 1 yet: a paladin's `MXSPLPAL` has a row 0 of `"2"`, the
mask stays 0, and the ranger/druid table beside it is never even loaded. Drop the `break` (or
turn the loop into "first table with row 0 == 1") and a dual-classed paladin silently gains
divine spells it has not earned — a bug no assertion about `NewPriestMask` alone would catch,
which is why the pin asserts the **load list**, not just the returned picks.

The mage half has its own order to preserve: `OpenSpellsWindow` runs _before_ the row-0
memorisable count is written (`:515–519`), because the picker reads the slots it is given.
Both halves are now `dualClassSpellPicks(...)`, returning the two writes the flow wrapper
applies — the same seam shape as r1902 — while the flow keeps `OpenSkillsWindow` → main Done
→ profs close in upstream's order.

No divergence. Verified **947 → 948**.

## 2026-12-07 — Back from the skill window leaves Done enabled (r1904, reversing an old guard)

The port carried one line upstream does not have: in `DCMainBackPress`'s step-3 branch,

```js
flow.window?.getControl(2)?.setState(ButtonState.DISABLED); // "also clear Done"
```

with a comment explaining that the discarded picks had been enabled by `DCProfsDonePress`.
`DualClass.py:274–287` does no such thing. Its step-3 branch re-enables the **skills** button,
un-learns the wizard pages, nullifies the thief picks, zeroes both memories and drops the step
to 2; Done is only ever touched at `:537–538` (`DCMainDoneButton.SetState (ENABLED)`), when the
proficiency window confirms. So after Back the player may still press Done and finish with the
skills unspent.

The guard had been logged in the found-issues archive (row 78) as the _fix_ to a P2, which made
it look authoritative; grading it against the oracle shows it was a home-grown protection, i.e.
exactly the class of deviation rules 11 and 13 forbid. The player-facing consequence of removing
it is deliberate and upstream's: `DCMainDonePress` (:144–245) has **no** `DCMainStep` guard, so
finishing from step 2 skips skill allocation, and a dual-classed mage who backs out loses the
`NewMageSpells` pick (`:284`) — the memorisable wizard slots are then zeroed by `:169–171`. That
is what GemRB does; a wrapper that "protects" the player here forks the law the engine owns.

The pin is written to catch a re-introduction: every case seeds Done `ENABLED` and asserts it is
untouched by both transitions, and a `getControl` that throws on an unexpected id proves the
step-3 branch touches only control 4. The EE-path chain test (`gui-dualclass.test.js`) had the
old line pinned as `"Back clears Done with the discarded picks"`; it now reads `false` with the
oracle cite.

Verified **948 → 949**. Found-issues row: `DCMainBackPress` disabled the main Done button,
`fixed r1904`.

## 2026-12-07 — Done is refused before the window is touched (r1905)

`DCClassDonePress` (`DualClass.py:385–399`) has no "is a class selected?" guard: it closes the
class window, hands the modal back, turns the class button off and the skills button on, then
reads `DCClasses[DCClass]`. With the impossible `DCClass == -1` that is Python's negative
index — the _last_ class — so upstream's only answer to the empty pick is an accident of the
language, not a rule anyone can cite. The UI cannot reach it either: Done starts `DISABLED`
(`:425`) and the toggle branch of `DCClassSelect` (`:359–365`) turns it off again.

The port therefore keeps a guard, and the round's real work was its **position**. It used to
run _after_ the close/modal/button writes, so the refusal path left the main window with the
class button off, the skills button on and `DCMainStep` still 1 — a state no button sequence
recovers from cleanly, and one that only exists because we guard at all. It now runs first:
nothing is mutated, and the press is logged (rule 12) naming the reason. That is a documented
deviation, recorded as such in `found-issues.md`, and the pin asserts it precisely: the main
window records every `setState` it receives, and the refusal case asserts the record is empty,
plus the class window unclosed, the class name unset and the step unmoved.

Everything else in the pair is upstream's, pinned branch by branch: a new pick un-selects the
previous button, selects the clicked one, enables Done and writes its `DESCSTR`; re-clicking the
selected class puts the button back to `ENABLED`, disables Done, sets the index to -1 and
deliberately leaves the text area alone (`:366–367`).

Verified **949 → 951**.

## 2026-12-07 — the six class buttons are the gate, and the pick lives in a closure (r1906)

`DCMainClassPress` (`DualClass.py:292–349`) is the only place the `CanDualInto` verdict becomes
visible to a player: controls 1–6 are built from the `dualclas` column order, each labelled with
its class's `LOWER` string, and each enabled or disabled by that one call per index. The pin
therefore asserts the _questions asked_ (`[0, 1, 2, 3, 4, 5]`, in order) and the mixed verdict
per button, not merely "some buttons are off" — a build that forgot the gate would leave six
enabled buttons and still pass a looser assertion.

Two plumbing differences are recorded rather than ported literally. Upstream puts the pick in a
GUI variable (`DCClassButton.SetVarAssoc ("DCClass", i)`) and `DCClassSelect` reads it back with
`GemRB.GetVar`; the port binds each button's click to its index, so there is no script-variable
round trip and no window-manager support needed for `SetVarAssoc`. And upstream's `DCMainClassPress`
resets `DCClass = -1` _and_ writes the same value through `SetVar`; the port resets the index on
the flow, which is the only reader. Both are shape, not law: clicking button _i_ selects class
_i_, Done starts disabled until a pick exists, and reopening the window forgets the old pick.

`DCClassBackPress` (`:439–444`) is deliberately the smallest handler in the chain — close the
window, hand the modal back, change nothing else. That "nothing else" is the pin: the pick and
the step survive Back, because only the next `DCMainClassPress` resets the pick and only
`DCClassDonePress` advances the step. A refactor that tidies the two resets together would make
Back silently discard a class the player had already chosen.

No divergence. Verified **951 → 953**.

## 2026-12-07 — the skills press and the profs window are two functions again (r1907)

The port had merged `DCMainSkillsPress` (`DualClass.py:446–456`) and `DCOpenProfsWindow`
(`:458–493`) into one handler, which quietly merged their order too: the merged body disabled the
skills button, set `DCMainStep = 3` and _then_ loaded the window, so a window that fails to load
leaves the chain on step 3 with no profs window — the same outcome upstream reaches, but by
accident rather than because the two steps are separate. They are separate again
(`dcMainSkillsPressIn` → `dcOpenProfsWindowIn`), and the pin asserts the split explicitly: with
`loadWindow` returning null the step is still 3, the main skills button is still off, and
`SetupProfsWindow` is never called.

While splitting, one line was aligned to the oracle: `NewClassId` is re-read from `clastext` by
`ClassName` at `:461` instead of trusting the value `DCClassDonePress` stored. Both produce the
same number today, but the re-read is what upstream does, and it is what makes
`dcOpenProfsWindowIn` correct when called with a flow whose class id is stale — which the pin
checks by seeding a deliberately wrong 99 and asserting the grid is built for 22.

Reading `SetupProfsWindow` for this round turned up a **separate** gap worth its own round: the
JS signature stops at `svc`, so upstream's `scroll=True` and `profTableOffset=8` parameters do
not exist, and `buildRows` hardcodes the BG2 offset. That matters only for the non-EE callers
(`DualClass.py:469–471`, `LevelUp.py:250`, `GUICG9`), which pass `False, 0`; on classic BG2 the
port would read weapprof from row 8 and wire a scrollbar upstream leaves unwired. It is recorded
as an **open** found-issues row rather than fixed here (rule 20: report first, then fix), because
threading two parameters through the shared function and branching three callers is a round of
its own.

Verified **953 → 955**.

## 2026-12-07 — `SetupProfsWindow` gets its two parameters back (r1908)

r1907 recorded the gap; this round closes it. `setupProfsWindow` now takes `scroll` and
`profTableOffset` immediately after `classid` — upstream's order — stores the offset once
(`LUProfsSelection.py:73`), threads it into the row builder, and looks the scrollbar up only when
`scroll` is true. Nothing else in the function changed: the same offset feeds `nullifyProfs`'s
row range, so a non-EE game now zeroes the same rows it displays.

The parameters exist for one reason: the callers disagree. `DualClass.py:462–471` and
`LevelUp.py:247–250` each have an `if GameCheck...` pair and the else branch passes
`classid, False, 0`; bg2's `GUICG9.py:27–28` keeps the defaults. Porting only the BG2/EE call —
which is what the tree had — silently made the other games read the wrong weapprof rows and get a
scrollbar they never had.

A trap found while pinning it: `IsBG2OrEE` is **not** "BG2 or any EE". `GameCheck.py:39–40` reads
`GemRB.GameType in ["bg2", "bg2ee"]`, so classic BG2 takes the _default_ branch; the `False, 0`
branch belongs to BG1/IWD/PST. My first draft of the pin asserted the opposite and failed —
which is exactly why the pin now covers three families (`bg2ee`, `bg2`, `bg1`) instead of two, so
the misleading name cannot drift the branch later.

The unit fixture builds real `Table` objects over synthetic 2DA (weapprof with 12 rows where row
11 is `2WEAPON`, plus profs/Classes/ClassText/KitList) rather than method stubs: the earlier stub
attempt kept failing on table APIs one at a time (`queryDefault`, `findTableValue`, …), and a
stub that answers the wrong question is worse than no test. With real tables the row math is the
engine's own: offset 8 yields 4 rows starting at profID 38, offset 0 yields all 12 from 30.

Verified **955 → 956**. Found-issues row moved to the archive as `fixed r1908`.

## 2026-12-07 — the skills budget lives in the dictionary, and callers stopped guessing (r1909)

`LUSkillsSelection.py:48` says it outright: the setup call does not show a window, and "to see the
return, call `GemRB.GetVar ("SkillPointsLeft")`". Upstream honours that everywhere — the module
writes the var at the reset (`:66`), after capping the budget (`:296`) and on both press handlers
(`:389`, `:409–411`), and all three readers (`DualClass.py:569`, `:604`, `bg2/GUICG6.py:19`) read
it back.

The port had inverted the contract: `setupSkillsWindow` returned `pointsLeft` on the handle and
never wrote the var. `GUICG6` worked around it with three manual `setVar` calls of its own (before
setup, inside `RedrawSkills`, after setup), and `DualClass` read the handle at both sites. That is
the classic stand-in shape rule 13 asks us to delete: the caller compensating for a mechanism the
engine module should own.

Both halves had to move in one round. Switching `DualClass`'s `:569` gate to
`!svc.getVar("SkillPointsLeft")` _without_ publishing would close the skill window on every dual
class, because `undefined` is falsy — and `:604` would unlock Done with `0 <= 0`. So the round adds
the three writes first and swaps the readers in the same commit.

The pin is written to fail if the writer disappears again: it calls `setupSkillsWindow` with a
callback that writes nothing and asserts the recorded `setVar` sequence is exactly
`[["SkillPointsLeft", 0], ["SkillPointsLeft", 2]]`, then presses + and − and asserts the var
follows (1, then 2). A caller-side compensation cannot satisfy that, because the callback is inert.

One behaviour does change on purpose: `DCSkillsRedraw` (`:604`) now treats a _missing_ var as 0 and
therefore unlocks Done, exactly as `GemRB.GetVar` does — the old port-side `flow.skillsSel && …`
short-circuit disabled it. Since the module always writes 0 first, the only observable difference
is the "nothing was ever set up" case, which upstream answers as enabled.

Verified **956 → 957**. Found-issues row: `SkillPointsLeft` was never published, `fixed r1909`.

## 2026-12-07 — the cancel loop gets an explicit bound because `back` is injectable (r1910)

`DCMainCancelPress` (`DualClass.py:247–255`) is the one place in the dual-class chain that loops:

```python
while DCMainStep > 1:
	DCMainBackPress ()
```

Its progress argument is the step arithmetic, not a counter: `DCMainStep` only ever holds 1, 2 or
3, and `DCMainBackPress` strictly lowers it (`3 → 2`, `2 → 1`), so the loop runs at most twice.
That is sound for Python, where a wrong `back` would raise rather than hang.

The port made `back` injectable in this round, which removes that safety net: a test or a future
refactor passing a back that does not advance the step would spin forever with no visible cause.
Rule 21 asks for a provable progress argument, so the bound is now explicit — `remaining = 2`,
the exact legal depth — and when it is the bound that stops the loop the port logs the stuck step
(rule 12) instead of hanging or returning silently.

This is a JS-only guard on an unreachable path: with the real `dcMainBackPressIn` the loop always
terminates on its own after the same two iterations, so no player-visible behaviour changes. The
pin proves both halves — the faithful walk (two backs, from 3 and from 2, then close) and the
adversarial one (a stuck back stops at two attempts, closes anyway, and logs "did not advance").

Verified **957 → 958**.

## 2026-12-07 — the sub-window handlers are pinned on order and omission (r1911)

Three handlers of the dual-class chain do almost nothing, which is exactly why they are easy to
"tidy" into something wrong:

```python
def DCProfsCancelPress ():      # :545–554
	DCProfsWindow.Close (); DCMainWindow.ShowModal (MODAL_SHADOW_GRAY); DCMainBackPress ()

def DCSkillsBackPress ():       # :610–618
	DCSkillsWindow.Close (); DCMainWindow.ShowModal (MODAL_SHADOW_GRAY)
	LUSkillsSelection.SkillsNullify (); DCMainBackPress ()

def DCSkillsDonePress ():       # :620–625
	DCSkillsWindow.Close ()
```

The pin asserts the _sequence_, not just the effects: cancel must not nullify (nothing has been
assigned at that step — `:540` is the Done path's "don't assign yet!" reminder), Back must nullify
**before** the back press, and Done must touch nothing but its own window. A helper extracted to
share the "close + re-modal" pair across all three would be the natural refactor and would
silently give Done a modal hand-back the main window never expects — the pin's exact-sequence
`deepEqual` is what stops that.

The round also corrected the three drifted doc cites (they pointed two statements early for the
first two handlers). `check-oracle-cites` only proves a cited file exists, so a range that is off
by a few lines stays green; correcting them belongs with the verification that reads those lines.

No divergence. Verified **958 → 961**.

## 2026-12-07 — only the Back _label_ is BG2/EE-conditional (r1912)

`DualClassWindow` (`DualClass.py:85–91`) reads like a conditional button setup, and that shape is
what the port copied:

```python
DCMainBackButton = DCMainWindow.GetControl (5)
if GameCheck.IsBG2OrEE ():
	DCMainBackButton.SetText (15416)
DCMainBackButton.OnPress (DCMainBackPress)
DCMainBackButton.SetState (IE_GUI_BUTTON_ENABLED)
```

Only the text is conditional. The port's `if (isBG2OrEE(svc)) button(5, 15416, …, true)` moved the
`OnPress` and `SetState` inside the guard too, so BG1/IWD/PST opened the dual-class window with a
dead Back button: control 5 kept whatever the CHU authored and no handler at all. The fix is one
expression — `button(5, isBG2OrEE(svc) ? 15416 : null, …)` — because the local `button()` helper
already treats a falsy label as "don't call SetText".

The pin covers all three families rather than just EE: `bg2ee` and `bg2` assert text, state and a
bound click action; `bg1` asserts the text is untouched while state and action are still set. A
future "simplification" that folds the three assignments back under one `if` now fails on the third
case instead of shipping silently.

The rest of the entry window was marked verified in the same round — the five buttons' texts and
states, the portrait (`LOCKED`, `NO_IMAGE|PICTURE` via `OP_SET`, `NOPORTMD` fallback), text 7 and
the two labels, the class list taken from `dualclas`'s column order, `DCMainStep = 1`, and the gray
modal — with a fake window whose `displayModal` rejects any other shadow.

Verified **961 → 962**. Found-issues row: `DualClassWindow` skipped the Back button outside BG2,
`fixed r1912`.

## 2026-12-07 — the done tail ends with the record sheet, and only success resets the flow (r1913)

`DCMainDonePress` is mostly delegation now: the numeric switch (MC flags, combo row, dual levels,
XP, THAC0, saves, class abilities via `applyKit`, the old casting strip) lives in
`core/DualClass.js::dualClass`, and the window tail keeps upstream's order around it —
`ProfsSave` (`:148`), `SkillsSave` (`:184–185`), the switch, the priest grant (`:179–182`), the
item dump (`:238`) and then, at `:240`:

```python
GUIREC.UpdateActorDescription (GemRB.GetView ("WIN_TOP"))
```

That last line was missing. Nothing failed loudly: the dual class itself worked, the window
closed, and only the character sheet was wrong — still describing the old class until some other
screen happened to redraw it. It is exactly the kind of omission a "the core owns the switch"
comment invites, so the round's fix adds the call and the pin asserts the whole sequence, with
`updateActorDescription` injected: profs save → skills save → switch → priest grant → dump →
refresh → close.

The refusal path needed its own decision. The old wrapper reset the module flow in a `finally`,
which was harmless when the tail could not fail early — but a refused switch (no combo row, bad
choice) returns while the window is still open, and clearing `flow` would have left a live window
with no state behind it: no retry, no cancel. `dcMainDonePressIn` now returns `true` only after it
closed the window, and the wrapper resets the flow only then; the pin asserts both the success
(`true`) and the refusal (`false`, window untouched).

Verified **962 → 963**. Found-issues row: the record sheet was never refreshed after a class
switch, `fixed r1913`.

## 2026-12-07 — the dual-class chain is fully test-reachable (r1914)

The last two closures, `DCProfsDonePress` (`DualClass.py:507–541`) and `OpenSkillsWindow`
(`:556–596`), are now `dcProfsDonePressIn` / `openSkillsWindowIn`. Nothing in the chain reads
module state any more: every handler takes the flow, and the window builds take their setup
functions and effects as injectable deps. The dual class is the first GUI script where that is
true end to end — entry window, class picker, proficiency window, skill window, every Back/Cancel/
Done path and the final switch.

Two laws are worth keeping in view. `OpenSkillsWindow` closes its own window and **returns** when
the dictionary says there are no points to assign (`:574–577`) — before wiring a single control, so
a class without skills never flashes a modal. That is the gate r1909's write made real: before the
port published `SkillPointsLeft`, the check was against the selection object and the branch could
not be reached the way upstream reaches it.

And `DCProfsDonePress` closes the profs window **without assigning** — `ProfsSave` runs much later,
inside `DCMainDonePress` (`:148`). The pin asserts the order explicitly (limb → open skills → main
Done `ENABLED` → close), because moving `save` up into this handler would write the proficiency
bits against a class the player can still back out of (`DCMainBackPress` reverts the step, not the
actor).

The skill window's setup call is also pinned as the two-shape call it is: `classid` in both
branches, `scroll` only for `IsBG2OrEE` (`:566–572`) — the same parameter that r1908 restored on
the proficiencies side.

No divergence. Verified **963 → 965**.

## 2026-12-07 — the HLA button is retired, not toggled (r1915)

`RedrawSkills` (`LevelUp.py:302–307`) contains one of those asymmetries that looks like an
oversight:

```python
if (GameCheck.IsBG2 () or GameCheck.IsAnyEE ()) and HLACount == 0:
	HLAButton.SetState (IE_GUI_BUTTON_DISABLED)
```

Only a disable — no `else`. The port had "fixed" that with a three-state expression
(`hlaCount > 0 ? ENABLED : DISABLED`) and a comment claiming a cancelled HLA window left the button
stuck, so re-enabling was a kindness.

The asymmetry is the mechanism. `LevelUpHLAPress` (`:501–513`) does exactly this, with a comment
that says why:

```python
TmpCount = GemRB.GetVar ("HLACount") or 0
GemRB.SetVar ("HLACount", 0)
RedrawSkills ()            # ← the disable happens HERE
GemRB.SetVar ("HLACount", TmpCount)
LUHLASelection.OpenHLAWindow (pc, NumClasses, Classes, Level)
```

The count is zeroed _so that_ the redraw retires the button, then restored so the rest of the
window still knows how many picks were pending. There is no cancel on the HLA window ("it's
guaranteed to come back as 0"), so one press must mean one selection — with the port's re-enable a
player could press HLA, pick, and press again for another pick. The finding is recorded in
`found-issues.md` as a P1 and fixed by restoring the one-way disable.

The pin inverted with the code: it used to assert `UNPRESSED` when the count came back; it now
asserts the button stays `DISABLED`, with the press-handler sequence quoted in the comment so the
next reader does not "repair" it again. The build-time `else` branch keeps its shape difference —
upstream ORs the DISABLED flag, the port lets the `RedrawSkills ()` call at `:269` set the state —
because for a button that can never be re-enabled the two are indistinguishable.

## 2026-12-07 — one chrome selector for the level-up window (r1916)

`OpenLevelUpWindow` (`LevelUp.py:52–277`) branches on the game family four separate times: the
info button and the "Character Generation" delete at `:65–70`, the AC/HP labels at `:185–199`
(BG1/IWD1), the HLA button at `:235–241`, and the news area at `:262–267` — where BG2/EE writes the
level-up news into control 110 and everyone else writes the _stat overview_ into control 42.

The port had drifted in all three of the wrong ways at once: the info button and the title delete
were unconditional, the news always went to 110, and the BG1/IWD1 labels did not exist. None of
them breaks BG2:EE, which is exactly why they survived — a control that is absent in the EE pack
turns every one of those writes into a silent no-op.

The fix is a single `levelUpChrome(svc)` returning `{ ee, info, hideCharGenTitle, textArea,
statLabels }`, and `openLevelUpWindow` reads it instead of re-deriving the condition. That is not
decoration: this sweep has now found three separate cases of a condition wrapping more or less than
upstream's — r1912's Back button, r1915's HLA button, and these — so the family decision lives in
one function with its own pin over seven game types.

The `ee` flag is deliberately `IsBG2 () or IsAnyEE ()`, not `IsAnyEE`: classic BG2 takes the EE
side here, the same name-trap r1908 recorded for `IsBG2OrEE`. The pin asserts the composition
rather than an enum-shaped copy of it, so a future "simplification" to `gameType.endsWith("ee")`
fails on the `bg2` case.

Verified **965 → 966**. Found-issues row: `OpenLevelUpWindow`'s game-family branches, `fixed r1916`.

## 2026-12-07 — the proficiency-restore block finally has a harness (r1917)

`ReactivateBaseClass`'s proficiency restore (`LevelUp.py:529–550`) is six lines and three family
branches: `ProfsTableOffset = 8` on `IsBG2OrEE` else 0; a BG1-only `+ IE_PROFICIENCYBASTARDSWORD`
on the stat id; and an `ApplyEffect ("Proficiency", …)` on BG2/EE versus a plain `SetPlayerStat`
elsewhere. The core port had all three, and none of them was reachable from a test: r1895's
harness gave the actor an **empty** `weapprof`, so the loop never ran and the branches were
verified by reading only.

The new pin gives it a ten-row table and an actor carrying a former rank of 3 with a current rank
of 0, which makes every visited row want restoring. The tests assert _which_ stat ids are visited
(108/109 on BG2/EE versus 100..109 elsewhere, 197/198 with the BG1 shift), the exact restored value
(`(former << 3) | former`), the effect-vs-base-write split, and that a row whose ranks already
match does nothing.

One harness trap worth recording: IE_CLASS is **232** and the five saves are 9–13, and the same
actor object answers all of them — so the first draft's `stat >= 100` filter swept the class id
into the proficiency list and failed a correct implementation. The pin now filters by the exact id
set the fixture's `weapprof` can produce (both shifted and unshifted), not by a numeric threshold.

No divergence. Verified **966**.

## 2026-12-07 — the store family opens with the temple pane (r1918)

`GUIScripts/GUISTORE.js` is 1,860 lines and carried no verification marker, so the whole store
family sat outside every tier of the report. r1918 read the temple cure pane (the smallest,
most self-contained one) and the shared `ItemButtonCount` law first.

Four divergences were found and fixed. The interesting one is the cure **description**: upstream's
list text is `Cure['Description']` (`GUISTORE.py:783–785`) and that dictionary field is
`GetSpellDesc`, i.e. `speldesc.2da`'s `DESCRIPTION` column (`GUIScript.cpp:7800–7807`,
`:7839–7840`) — not the SPL's own description, which is what the port printed. The cure modal
does use the SPL desc (`:1849–1850`), so the original deliberately shows two different strings
for one cure; the port now reproduces that split. `ItemButtonCount` was the second: the Python
condition is `IsIWD2 () or IsAnyEE ()` (`:44–48`), and five panes tested `isEE` only, which
short-changed IWD2 by two rows everywhere. `storespl` is likewise not loaded on IWD2 (`:206–209`),
so the purchase sound falls through to the spell's completion there and to `speldesc`'s
`SOUND_EFFECT` on PST.

Two deviations are **kept on purpose** and are now on the record:

- **Heal follows the row's own availability test.** Upstream shades a cure the selected PC cannot
  receive but then sets `HEALBTN` enabled for whatever row `Index` lands on (`:787–793`), and
  `BuyHeal` never re-checks (`:1872–1904`) — scrolling can therefore charge the party for a spell
  that cannot apply. The port gates the button on the same test the shading uses. Revert this if
  the project ever decides that upstream's bug is the law; the pin asserts the port's behaviour
  explicitly so the reversal is a one-line change plus one assertion.
- **The scrollbar range is `CuresCount - ItemButtonCount`.** Upstream hardcodes `- 4`
  (`:740–743`) while the 6-row windows show six rows, so its last pages can only show blanks. The
  port's count cannot expose a page whose rows are all empty.

Harness notes for the next store slice: `Button.setDisabled` sets the **view** flag, not
`button.state` (assert `isDisabled()`); a shaded radio row cannot be clicked, so any test that
needs a raise-dead row must make the PC dead (`IE_STATE_ID & STATE_DEAD`); and the row tokens
`ITEMNAME`/`ITEMCOST` are set per row, so the _last_ drawn row owns them.

Open: `ST-5` — the IWD2 `WF_ALPHA_CHANNEL` half of `PositionStoreWinRelativeTo` (`:152`) is still
missing; it needs the module-level `storeWindow`, so it waits for the placement round.

## 2026-12-07 — the store's label tiers, and why the mode flags wait (r1919)

The second store slice fixed two things and deliberately left three. Fixed: `SetupItems`' label
text, which upstream builds in three tiers — `(Inventory or steal) and not IsPST` → IWD1/IWD2 24890
→ BG2/EE 28337 → the item name for a steal row → empty; a plain shop row falls through to
`itemnamecost`, 10162 (`GUISTORE.py:1711–1727`). The port had 28337 and 10162 only, so IWD never
saw its caption and a BG1/IWD steal row never saw the name. And the close-container button's redraw,
which upstream wraps in `GameCheck.IsBG2OrEE ()` (`:1264–1276`) while its Init half (`:400–403`) is
unconditional — the port did both unconditionally.

Left open, and the reason is a measurement rather than caution: the pane's `Inventory` flag
(`:174`) drives four laws at once — the two sums (`:1215–1228`), the price labels (`:1231–1257`),
`SetupItems`' own price (`:1669–1671`) and the action captions (`:374–405`). The port reads
`svc.inventoryMode ?? bag`, so bag mode impersonates an open inventory window; that single line
flipped produces the correct `WIN_INV` semantics but also flips the sums to upstream's flat "1 per
selected row", which disabled bag deposits (`gui-inventory.test.js:527`, `3 !== 0`). The
`not Inventory` sell re-quote, applied alone, moved a real label from 10500 to 150 (`:983`). Both
are real BG2:EE flows, so the four laws must change in one round — including the question of
whether a container deposit should pay the party, which upstream's `SellPressed` does (`:1130–1133`
credits `SellSum`, and `SellSum` in a bag is `GetRealPrice ("buy") * Purchased`, not zero).

One harness consequence worth recording: `r1666-wave10-guis2-1-bag.test.js` carried `isEE: true`
without a `gameType`, so the faithful BG2/EE gate stopped touching control 50 there. The harness now
names `gameType: "bg2ee"` — a `svc` that only carries the frozen flags is not enough for a law that
reads a GameCheck function.

## 2026-12-07 — the store's mode flags, and one exploit left unported (r1920)

r1919 had to leave three rows open because they share one flag. This round closed them together,
and the flag turned out to be the key to a fourth law nobody had noticed.

`Inventory` is `GemRB.GetView ("WIN_INV") is not None` (`GUISTORE.py:174`) — a _window existence_
test, not a mode switch. The port read `svc.inventoryMode ?? bag`, so a container store
impersonated an open inventory window. With the view form, the four dependent laws now follow
upstream: `SetupItems` re-quotes the left column to the **sell** price when the window is absent
(`:1669–1671`); the two action captions are 51882/51883 on BG2/EE, 26287/26288 on IWD1/IWD2 and
empty elsewhere when the window exists, and always the plain Buy/Sell pair when it does not
(`:374–405`); and the two sums count **one per selected row** in inventory mode while otherwise
using `GetRealPrice("sell") * Purchased` (floored to `Purchased`) on the left and
`GetRealPrice("buy")` — `× Purchased` only in bag mode, SHOP_ID worth exactly 1 — on the right
(`:1215–1234`). The right-hand numbers matter even though the label blanks in inventory mode: they
decide when BUY/SELL enable and what `BuyPressed`'s gold gate compares against. Fixing the sums also
exposed that the plain sell path never carried `needsIdentification`, so a SHOP_ID row only floored
to 1 when a righthand store was open.

The fourth law was `StoreSession.purchasePrice`/`salePrice` returning **0 for a container store**.
No `GetRealPrice` has a bag arm (`:1747–1801`), and the zero was what had made the container flows
work: every container row priced 1 and the deposit button could never enable, so the r1919 pins had
been written around it. Dropping both arms gives the pane upstream's prices and the deposit button
its enable state — `gui-inventory.test.js:527` passes again for the right reason.

What is **not** ported is the payout. Upstream's `SellPressed` credits `SellSum` for every store,
containers included (`:1130–1133`), so with the prices above, filling a bag would mint each item's
buy price in gold — and taking it back out charges `Purchased` (1 gp) off the same zero-markup floor.
The rows price and label exactly like upstream; the money stays 0 in both directions (`saleQuote`
keeps its `isBag() ? 0` arm with the reason in the code). This is deviation ST-14, recorded in
[`audit-store-mode-flags-2026-12-07.md`](audit-store-mode-flags-2026-12-07.md): it stops a
free-gold loop, which is the one class of upstream behaviour this project will not reproduce.

Two harness lessons from the pins: give each backpack slot its **own item object** (four slots
sharing one object made a single click select four rows, quadrupling SellSum), and note that an
empty `getBackpack()` means **zero free slots** — `GetSlots(pc, SLOT_INVENTORY)` yields no indices,
so the free-slot gate reads 0 and BUY stays disabled.

## 2026-12-07 — the store's caption ids are per pane, not per family alone (r1921)

The identify pane looked like a small slice and turned into the round where the store's _control
ids_ became a first-class fact. Three of them are per family, and two panes disagree about one:

- the title (`UpdateStoreCommon`, `GUISTORE.py:969–988`) is the store name in upper case, except on
  IWD2, which hands the raw StrRef to `SetText` because Targos' name "wouldn't fit as uppercase
  either" (`:973–977`). The port upper-cased everywhere, and the shopping and steal panes did not
  upper-case at all. All seven title writes now go through `storeTitleText()`;
- the identify rows' captions are 0x1000000c, 0x1000000d on IWD2 (`grrr`) and 0x10000009 on PST
  (`:1405–1412`);
- the cure rows' captions are 0x1000000c, 0x1000000d on IWD2 and **0x10000008** on PST
  (`:753–755`).

The last two matter because they were the same expression in the port: fixing the identify pane
silently pointed the cure pane at the identify pane's PST id, and the r1918 fixtures — written with
only the BG2 ids — exposed it as a null control. Each binder now owns its base with its own cite, and
r1918's fixtures take the game family so they can assert it.

Two more, both in `updateStoreIdentifyLabels`: a container's identify pane must show the **bag's**
name (`:978–985`; the port always passed `null`), and the name label read `pc.Name`, a field the
actor record does not carry — it rendered an empty label for the plain inventory pane. The accessor
is `pc.getName()` (`GetPlayerName (pc, 0)`), as every other pane already used.

Recorded and deferred: the IWD1/IWD2 identify rows' `SetSprites ("GUISTMSC", 0,1,2,0,3)`
(`:499–500`) needs a `Button::SetSprites` port that does not exist yet, and it belongs with the IWD
CHU packs; and upstream's `IdentifyPressed` charges `IDPrice × len(toID)` _before_ the transfers
(`:1458–1483`), so a refused identify is still paid for — the port charges per success, and the
pre-filter makes the difference unreachable short of a failing transfer.

## 2026-12-07 — the donate pane is faithful, except its number entry (r1922)

The temple donate pane turned out to be one of the store's better-ported slices: the clamp against
the party's gold (`GUISTORE.py:688–698`), the reputation purchase (repmod.2da row 8 as the floor,
row 4 as the gain — `GUIScript.cpp:4852–4858`), the `donarumr` chance `min (factor × donation, 100)`
with its original cap (`:1815–1818`), the 10468/10469 feedback pair with `DS_DONATE1`/`DS_DONATE2`,
and the temple rumour table (`Store['TempleRumour']` ↔ `store.RumoursTemple`) all match the oracle.

The one defect was the number entry. Upstream's +/− handlers call `Field.QueryInteger()`
(`GUIScript.cpp:10536–10542`), which reads an empty or non-numeric field as 0. The port used
`Number(field.queryText())`, so an empty field made "+" compute `NaN + 1` → `NaN`, and `setAmount`
wrote the literal text `NaN` into the donation field — after which every parse in the pane read 0
again while the player saw `NaN` sitting in the box. One tolerant parse (`Number.parseInt` with a
finite check, i.e. `QueryInteger`) now feeds the +/− buttons, the clamp, the enable state and
`DonateGold` alike, so the three readers cannot drift apart again.

Recorded while reading: `UpdateStoreDonateWindow` fetches the entry through raw control 5 instead of
the `STOTEDIT` alias (`:690`), which on PST reads the wrong control. The port uses its own
alias-bound handle, so the quirk is not reproducible here; it is noted rather than imitated.

## 2026-12-07 — the rumour pane, and the scrollbar that is not where upstream says (r1923)

The tavern rumour pane (`GUISTORE.py:806–886`, `:1906–1930`) had no pins and, read
against the oracle, five flattened family branches. Four were plain port defects —
the tavern-quality BAM loaded on every game instead of BG1/BG2-EE (`:826–831`), the
five classic price labels hidden instead of deleted (`:820–823`, and BG1 thereby lost
the price column it fills), PST's title/gold remap and `DeleteControl(16)` missing
(`:806–817`), and the IWD2 row offset 40 / extra row / price labels plus BG1's own
name-and-price pair (`:851–885`). All are fixed and pinned by
`r1923-store-rumour.test.js` (11 tests).

The fifth is the reason this entry exists. Upstream arms the drink list's scrollbar
through `Window.GetControl(5)` with a `StoreDrinkCount - 5` range (`:833–844`), and the
port had followed a different control without recording why. Rather than argue, the
shipped BG2:EE `GUISTORE.CHU` window 8 was dumped through the port's own importer:
controls 0–6 are the seven drink rows, control 5 is a _drink row_, control 7 is the
authored `GUISCRCW` scrollbar and control 14 is the text area's. So upstream's id is a
classic-CHU leftover that the EE CHU grew out of; binding it would put a variable range
on a button and leave the real scrollbar dead. **Deviation RS-3**: the port takes
control `ItemButtonCount + 1` and a range of `DrinksCount - rows` — the authored
control, and the number that matches what is actually visible. The classic games author
their rows in the same order (5 rows, scrollbar at 5), so the rule is generic, not a
BG2:EE special case.

Also recorded: Python's `SetFlags` defaults to `BitOp::SET` (`GUIScript.cpp:2290–2310`),
so `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)` _replaces_ a TextArea's flag word. All three
GUISTORE sites (identify `:490`, donate `:1806`, rumour `:1910`) or-ed it in; they now
SET (RS-4). The same law is still or-ed in `Console.js` and `MessageWindow.js` — open
as RS-6, both init-time on a CHU-authored text area, so it needs its own probe.

## 2026-12-07 — the rent pane's default room, and the store join's missing halves (r1924)

The inn pane's room selection looked arbitrary in the port and turned out to be a chain
of three upstream facts. `GemRB.GetStore` spells an unavailable tier as `None`
(`GUIScript.cpp:7129–7141`); the seed test is `Store['StoreRoomPrices'][i] or 0` so
`None → 0 → 0 >= 0` and the seed always picks tier 0 (`GUISTORE.py:906–913`); and then
every available tier's `SetVarAssoc("RentIndex", i)` mirrors its index into the
dictionary (buttons are `BitOp::SET`, `Button.cpp:564–572` + `Control.cpp:179–200`), so
the loop leaves `RentIndex` on the **last** tier with a truthy price. The port seeded
the first available tier after the loop and therefore opened the pane on the cheapest
room. It now reproduces the chain (RT-1), and `if not ok` disables a zero-priced room
too, not just an unavailable one (RT-2).

The same slice closed **ST-5** (`PositionStoreWinRelativeTo`, `GUISTORE.py:146–162`):
IWD2 raises `WF_ALPHA_CHANNEL` and overlaps the two windows instead of stacking them,
and every joined pane gets upstream's zero-size Escape button
(`CreateButton(99, 0, 0, 0, 0)` + `MakeEscape`). The function now reads
`GetView("WIN_STORE")` like upstream and takes the svc, which is what makes the law
pinnable at all — the old note that a `CreateButton` port did not exist had gone stale.

Three deviations are kept and cited in place: `RentRoom`'s unavailable-tier guard
(upstream reads `StoreRoomPrices[RentIndex] or 0` and would rest the party for free on a
scripted bad index), the confirm button's disable-before-pay guard (upstream's
`RestParty` is synchronous, ours returns a promise), and the redraw before a `RestParty`
error (upstream leaves the gold label stale). PST's rent ids and its own room
name/description tuples, plus BG1's `GUISTROC` room sprites, are ported rather than
inherited from the BG2 branch. Pinned by `r1924-store-rent.test.js` (10 tests) and
`r1924-store-placement.test.js` (4 tests).

## 2026-12-07 — the SDL driver's axis law gets its pin, and its quirk documented (r1926)

Phase 6 §9.1 asked for an audit of `plugins/SDLVideo`. Read name by name it is already
complete: `ProcessControllerEvent` (`SDL20Video.cpp:780–860`), `GetTouchFingers`
(`:758–776`), the touch/gesture branches (`:862–930`), gamepad init (`:100–107`) and the
KMSDRM soft-fullscreen probe (`:150–166`) are all ported, and the two files still marked
`replaced` are out of the build this port mirrors — `CMakeLists.txt:9–53` compiles
`SDL20Video.cpp` for SDL2 and `SDL12Video.cpp` only for the SDL1.2 backend, and
`GLSLProgram.cpp` joins it only when `OPENGL_BACKEND != None`. Five headers have no `.cpp`.

The one real gap was a missing test: `ProcessAxisMotion` (`SDLVideo.cpp:273–341`) had no
pin at all. Writing it surfaced an upstream quirk worth recording, because it is the kind
of thing a later "cleanup" would happily delete: `HandleAxisEvent` stores 0 for a stick
inside its dead zone (`GamepadControl.cpp:36–43`), and the sign is computed as
`(v > dz) - (v < dz)`, so a _resting_ stick yields `0 - 1 = -1` — the motion branch runs with
a `|0|^accel = 0` delta and dispatches a zero-delta motion event at the current pointer
position on **every** tick. The port reproduces that; `r1926-sdl-axis-motion.test.js` pins
it explicitly, along with the `|v|^accel · sign · dt · speed` cursor law, the screen clamp
and the four scroll-key press/release transitions (with the no-repeat rule while a stick is
held). §9.1 is closed; §9.2's P3 queue is untouched.

## 2026-12-07 — the plan's §8–§9 lists were stale; the ledger percentages are the next baseline (r1927)

Phase 6 §9.2's remaining items turned out to be done as well: `Actor::CheckOnDeath` /
`DestroySelf` (`Actor.cpp:5783–5920`) are ported (`Actor.js:5474`, `:6005`) and pinned by
`r1553-actor-checkondeath.test.js`, `Map::UpdateScripts` (`Map.cpp:424–646`) is
`Map.js:815` and drives `checkOnDeath` at `:918`, and the "VVC rotated/sequenced subset"
has no upstream counterpart by that name — the VEF/VVC phase machine (`P_ONSET`/`P_HOLD`/
`P_RELEASE`, `SetPhase` `ScriptedAnimation.cpp:314–326`, `UpdatePhase` `:435–516`) is
ported in `ScriptedAnimation.js`. With §9.1 closed at r1926, **Phases 0–6 of the plan are
now either done or verified**: what the plan still lists (§10 IWD2:EE, §11 PST:EE, §12 the
optional classic packs) is forward milestones, not missing parts of the BG2:EE port.

That makes the _ledger_ the place to look next, and it does not agree with itself. The
method census (`scripts/port-methods.mjs`, run guarded this round) reports
**1259/1259 upstream methods present, 0 missing across the 20 class-based partial files** —
100 % on every one of them — while the hand `portPercent` recorded beside them runs 68–99 %.
`core/Inventory.cpp` is the clearest case: its own notes record slot statics, the weight
law, queries, add/remove/merge/destroy, store purchases, deplete/recharge, expiry,
`CopyFrom`, the equip/weapon slice (verified r1588/r1589) and `TryEquipAll` (r1607) — every
upstream function — against a recorded 68 %.

The census proves _name presence_, not body fidelity, so the percentages are not simply
wrong: they are stale assessments whose fix needs a per-file read of the notes and named
tests. Recorded as **LB-1** rather than bumped wholesale in this round, because a percentage
raised without that reading would be a status claim the round cannot support. The re-baseline
is the next ledger unit of work; its evidence table is
[`audit-ledger-baseline-2026-12-07.md`](audit-ledger-baseline-2026-12-07.md).

## 2026-12-07 — the report publishes the method census beside the hand percentages (r1928)

LB-1 (r1927) was that the ledger's hand `portPercent` lags its own notes: 68 % for
`core/Inventory.cpp` whose every slice is recorded as ported or verified. Raising those
numbers by judgement would be a status claim without a reading, and leaving them alone
leaves the "12,291 LOC remaining" headline unexplained.

So the report now carries both measures instead. `scripts/port-methods.mjs` is no longer
CLI-only: its census is `censusMethods({ only })`, exported and pinned by
`scripts/port-methods.test.js` (3 tests, including a deliberate `1259` total so a dropped
name fails loudly), and `scripts/port-status.mjs` renders a **Method presence (measured)**
table — per file `present/total`, the hand `portPercent` beside it, and the missing count,
lowest-coverage first by LOC. The section says plainly that it counts names, not bodies:
it answers "is anything absent?" (no), while the hand percentage and the verification
section answer "is the body faithful?".

That is the honest split. The remaining LB-1 work is the per-file re-assessment from the
notes and named tests, which stays open and is now trivial to do against a report that
prints both numbers side by side.

## 2026-12-07 — the depth census asks "is anything missing?" and the gate answers (r1929)

Before starting the LB-1 percentage re-baseline (r1927) the Phase 0 instrument was re-run,
because a percentage read off a stale census is the same error one layer up. Four rows came
back "unresolved" and all four were the tool's mistake, not the port's (**LB-2**):

- `GameScript.cpp:2175–2178` `PrintAction` is a `static void` that formats
  `"Action: {id} {ids value}\n"` into a caller's `std::string`. A class-method census cannot
  see a free function, and a JS port has no buffer to append to: the trace passes the same
  format to `logData` (`GameScript.js:605–614`, upstream calls at `GameScript.cpp:2278,2287`)
  and the unknown-action warning renders the same text inline (`GameScript.js:637`). It is a
  documented fold now, so the row stops reading as work.
- The three opcode plugins keep one **placeholder** table row for the opcode numbers the
  plugin itself leaves unhandled — `EffectDesc(nullptr, nullptr, 0, 0)`
  (`PSTOpcodes.cpp:79`, `IWDOpcodes.cpp:280`; FXOpcodes spells the same row `NULL`,
  `FXOpcodes.cpp:780`). Having no JS handler there is the correct port, so a null handler is
  now classified as an upstream placeholder and reported apart from both "bound" and
  "folded"; it never counts as a gap.

`isUnresolved(row)` is now the single definition of a real gap (no body, no fold, no
placeholder), used by the per-file report, the stdout summary and `summary.json`. And the
gate closes: `npm run port:depth -- --check`, which already runs inside `npm run check`,
used to print drift and gaps and exit 0. Drift stays report-only (it is refreshed by
`npm run port:ledger`), but an unresolved row now **fails** the check, naming the port
location, the upstream cite and the two legitimate answers — port it, or document the fold
in `scripts/port-resolve.mjs` `FOLDED`. That is the ledger's own risk-table promise (§14,
"Stale ledger again": _"Once that report is clean, make it a hard failure"_), and the report
is clean: 0 unresolved across the 26 must-port partials, 0 drifted, 0 unmeasured.

Deliberately not done here: touching any `portPercent`. The re-baseline needs a per-file
note-trail reading (LB-1), and this round only made the instrument that reading depends on
trustworthy. Three `core/Inventory.cpp` SHALLOW rows were read while checking the
instrument — `hasItemInSlot`, `getEquipExclusion`, `Init` — and are LOC-formatting
artifacts (branches match; `Init` is the module-level slot statics; the missing `FreeItem`
is RCCache bookkeeping the port documents at `Inventory.js:1179`).

## 2026-12-07 — the GUI seam set joins the gate (r1930)

Plan §8 item 1 left an `unresolved` column in its seam table: 1–2 rows on `Window`,
`WindowManager`, `View`, `TextArea` and `TextContainer`. Those are the only rows in the GUI
set that could be a _missing_ upstream function rather than a thin body, so they were the
one thing worth chasing before §8's residual work is "per-file §2.1 reads".

All seven are folds, each already carrying its upstream span at the JS site:
`ScreenPosFromEvent` is the controller-mask branch of `nextEventWindows`
(`WindowManager.js:267–277`); `DispatchMouseMotion`/`DispatchMouseDown` are the MouseMove and
MouseDown arms of `Window.dispatchEvent` (`Window.js:677–701`, `:651–667`);
`View::DragOp::DragOp` is the `DragOp` class with the `~DragOp` law moved to `dispose()`
(`View.js:70–81`); `SpanSelector::KeyEvent` is the monitor `setup` registers
(`TextArea.js:126–137`); the two `EraseContent` overloads are `eraseContentAt` /
`eraseContentRange` (`TextContainer.js:491–508`). They are registered in `FOLDED`, so the
seam set is **0 unresolved across all 45 measured files**.

One real defect surfaced: `TextContainer.js:490,501` cited `TextContainer.cpp:401–412` and
`:414–421` for the erase pair, but those lines are `RemoveContent`; `EraseContent` is at
`:421–432` and `:434–441`. Corrected (found-issues **GUI-2**). A cite that lands on the
neighbouring function is the kind of drift that makes a depth table lie, so it is worth the
two lines.

Consequence for the gate, and the reason this is a decision rather than a fix: `port-depth
--check` now measures seam records too. Depth for seams stays informational (`§8`: a thin
body may be a delegation, and seam depth is never written to the ledger), but an
_unresolved_ row in windowing/layout/font/cursor code is a missing port, which rules 13/14
call engine work — so it fails the check. Drift and "unmeasured" remain must-port-only.

## 2026-12-07 — the per-file GUI reads begin, and the census's flags pay off (r1931)

§8 item 4's per-file §2.1 reads start at the file the census ranks highest: `core/GUI/View.cpp`
(79 functions, 35 flagged). The honest unit is the flagged set first — the rows that could be a
thin body — then the unflagged remainder later, because a flag ranks reading and never closes a
file.

Two of the six flagged rows were real, and neither would have surfaced from a line count:

- **`IsDisabledCursor`** answered `false` unconditionally. Its comment said "the port has no
  DebugMode switch (host debug flags live in the host)" — which was true when it was written and
  stopped being true when `core/Debug.js` landed the `DebugModes` word. Upstream
  (`View.cpp:145–151`) answers `IsDisabled()` under `DebugMode::VIEWS` and `false` otherwise, and
  the cursor lookup consumes it (`WindowManager.js:516`). The stale comment had made a missing
  arm look like a platform decision, which is exactly the failure mode rule 13 warns about: a
  host-shaped assumption standing in for an engine mechanism.
- **`RemoveSubview`** scanned `subViews` before checking `superView`. Upstream refuses a view
  whose `superView` is not the caller _first_ (`View.cpp:437–439`), so a stale pointer cannot
  unlink another parent's child; the port now refuses and logs (rule 12 — upstream returns NULL
  silently), and logs at ERROR the upstream-`assert`-only case where `superView` points here but
  the list does not hold the view.

The other four are artefacts and are now pinned rather than changed: `SetFrameSize` is a
delegation to `setFrame`, which carries the whole law (clamp, the `oldSize == s` early return,
`ResizeSubviews` then `SizeChanged`); `Draw` carries the steps plus the r1680 VIEWS overlay;
`ContainsView` is recursive both ways; `DrawBackground`'s missing `rgn` overload is the port's
documented clip deviation.

Ledger untouched on purpose: `core/GUI/View.cpp` stays `partial` / `portPercent: null`, because
clearing six flagged rows is not a whole-file §2.1 read. The six pins live in
`packages/engine/test/r1931-view-gui-rows.test.js`.

## 2026-12-07 — the GUI cites were written against an older upstream (r1932)

r1930 found two GUI cites 20 lines off. Chasing them showed a class, not a slip: the GUI ports
were written against an **older revision of their `.cpp`**, so a doc-block span drifts further
the deeper into the file it points — `TextContainer.cpp` gained the `ContentContainer` block
above the `TextContainer` half, and the port's cites there are +12 (container methods) to +52
(cursor/edit family) while its first 200 lines still match. 182 cite/comment pairs disagree
with the pinned oracle across the 18 GUI files that cite.

Only the provable part was rewritten, by an explicit rule: a cite is drift when the named
method has **exactly one** candidate body whose **length equals the cited length** and whose
start is within 80 lines — that proves the same body with shifted line numbers. Anything else
stays: a sub-line pointer (`View.cpp:626–627`, the `std::max` clamp) is correct as written, an
overload pair confuses a name heuristic, and a length that no longer matches means the body
itself changed, so the cite has to be re-read rather than re-pointed. 41 spans across 11 files
met the bar (`TextContainer.js` 21, `TextArea.js` 5, `Console.js` 3, `View.js` 3, `Window.js` 2,
`Control.js` 2, and one each in five more).

The remainder (141) stays open as **GUI-5** and is settled per body during the §2.1 re-reads.
Deliberately not mass-shifted: a mechanically re-pointed cite that nobody read is a new false
record, and rule 1 asks the cite to name the upstream source, not merely to exist. The tracker
is the project's own detector — `check-oracle-cites --strict-names` went 1018 → 994 "named
cite(s) off their function"; it stays report-only because the population is noisy, but the
number now moves when the finding does.

Why the gate could not catch it: `check-oracle-cites` proves the file exists and
`1 ≤ start ≤ end ≤ lines`, and a cite pointing at the neighbouring function passes both. That
is the same lesson as r1929/r1930 one level up: an instrument checks what it was told to check.

Report: [`audit-gui-cites-2026-12-07.md`](audit-gui-cites-2026-12-07.md).

## 2026-12-07 — a joint doc block is one citation for several bodies (r1933)

`core/GUI/Control.cpp`'s ten UNCITED rows were eight false alarms. The port writes one comment
per related pair — `OnMouseEnter / OnMouseLeave (Control.cpp:296–304)` — and a doc block is
attributed to the definition it precedes, so `onMouseLeave` (one line below) read as "no cite at
all" while its citation was the comment above its sibling.

`sharedDocsFor(scan)` now maps each definition to the preceding definition's doc block, and
`jsFunctionMetrics` counts cites from that block **only when the block names this upstream
method** (`sharedDoc.includes(upstream.name)`). That guard is what keeps the rule honest: the
comment demonstrably names the method, so the citation is the port's own, not one borrowed from a
neighbour it happened to sit under. The alternative — adding a duplicate one-line cite inside
every second body — would have cleared the flag by padding the source instead of fixing the
instrument, which §14's first risk row forbids.

Effect: the GUI seam set's UNCITED rows go 128 → 82 without touching a body that was already
faithful. Six `Control.js` cites were still real work: `setActionInterval` cited `Control.cpp:52–55`,
which is `RemoveAction`'s tail (`SetActionInterval` is `:57–63` — the r1932 drift class), and
`supportsAction`, `performAction`, `isDictBound` and `handleTouchActionTimer` had no individual
cite at all. All ten bodies were read against the oracle while doing it: they are faithful, and
`Control.cpp` is now the first GUI file with zero flagged rows.

Pinned by `scripts/port-depth.test.js` "a joint doc block cites the later methods it names
(r1933)": the map's line keys (a doc block spanning several lines, keyed by the _following_
definition's start line), the no-doc and own-doc cases, the covered row, and the refusal when the
block names a different method.

## 2026-12-07 — the event object is the C++ union flattened (r1934)

`EventMgr.cpp`'s eleven UNCITED rows read clean, and the read turned up a convention that every
helper relies on and nothing wrote down: C++'s `Event` is a tagged union, each helper zeroes it
(`Event e = {}`) and fills one member, so `e.mouse.deltaX` and `e.touch.numFingers` are the same
bytes. JavaScript has no union, so the port puts the payload fields at the top level
(`event.deltaX`, `event.button`, `event.numFingers`, `event.dTheta`), and "zeroed" means "absent,
reads as its default" — including `isScreen: false` for the non-screen events (`KeyDown`,
`TextInput`, `RedrawRequest`).

That is now a header note in `EventMgr.js`, because a reader comparing a consumer to upstream has to
know the translation rule to check it: `event.mouse.<field>` upstream is `event.<field>` here. Two
drifted inline cites in the same file were fixed while there (`:413` → `:398–399` for the motion
delta, `:437–444` → `:429–431` for the printable window) — the r1932 drift class again, and each
was re-read rather than shifted.

No behavior changed. GUI seam UNCITED rows 82 → 71.

## 2026-12-07 — ResizeSubviews owns its own repaint request (r1935)

`View::ResizeSubviews` ends with `MarkDirty()` (`View.cpp:601`), and the port's did not — it leaned
on `setFrame`'s mark further up the call stack. One caller takes the direct route on purpose:
`ContentContainer::SizeChanged` assigns `frame.w/h` itself, because calling `SetFrame` would recurse
straight back through `SizeChanged`, and then calls `ResizeSubviews` (`TextContainer.cpp:580–585`).
On that path upstream's own mark is the only repaint request, so a re-laid-out text container's
option/span children could keep stale pixels until an unrelated dirty. The call is now there, cited,
and the whole autoresize law is pinned.

Pinning it was worth doing for a second reason: the flag names mislead. Upstream's law is
`if (ResizeRight) { if (ResizeLeft) w += delta; else x += delta; } else if (ResizeLeft) x += delta;`
— a **single** side always _moves_ the child, and only the pair _stretches_ it. The same holds
vertically. My first draft of the test asserted the intuitive-but-wrong "left alone anchors the
left edge" and failed against the code; the code was right, so the test now states the quirk and the
cite, which is exactly what `docs/engine/lessons-learned.md` asks for (a pin that encodes upstream,
not intuition).

Also while there: the joint doc comments in `View.js` abbreviated the second method of a pair
("ConvertRegionToWindow / FromWindow"), which the r1933 joint-cite rule cannot credit — it matches
the upstream name in the block text. Spelling both names out is what makes a pair citation count for
both bodies, so that is now the convention in that file.

## 2026-12-07 — A class comment is not a cite: per-body citations in TextContainer.js (r1936)

The census attributes a doc block to the definition it directly precedes, so a class-level comment
carrying a constructor span never reaches the constructor body — and four bodies in
`TextContainer.js` therefore read UNCITED for a whole round while their class comment named the
right lines. The fix is the r1933 joint-doc rule applied at the smallest unit: every body gets the
cite that names _it_, one line above it, spelling `TextContainer.cpp:NNNN–NNNN` in full.

Two shape traps, both from the same instrument:

- A **relative** second cite in a joint block (`… :19–22`) does not count. `extractCites` needs the
  file name on every span, so `(TextContainer.h:45, cpp:19–22)` scored zero for the base-class body
  even though a human reads it as a citation. The convention is now the full `File.cpp:` form on
  each span.
- A doc block must name the **upstream name** to be credited to a later body (`jsFunctionMetrics`
  matches `upstream.name` in the shared text), so "ctors at …" alone cannot serve a `TextSpan` row;
  the method name has to appear.

Fifteen bodies were re-read while doing this and all fifteen are faithful — the edit model
(`InsertText`/`FindContentForChar`/`DeleteText` and the two `SizeChanged` overrides that keep an
editable field on one line) matches upstream line for line, and `DeleteContentsInRect` (`:618–641`,
already read at r1932) explains why `ContentContainer::SizeChanged` is safe on the direct-frame path
that needed r1935's `MarkDirty`. No behavior changed; the round is citations plus this record.

`core/GUI/TextSystem/TextContainer.cpp`: UNCITED 15 → 0. GUI seam UNCITED 47 → 32.

## 2026-12-07 — The content view takes the hull, not the far edge (r1937)

`ScrollView::ContentView::ResizeToSubviews` (`ScrollView.cpp:39–68`) reads like "the content grows
to enclose its subviews", and it half is: `bounds` starts as the **first subview's frame** and
`ExpandToRegion` grows it by corner points, so the hull is right — but the next line is
`newSize.w = std::max(newSize.w, bounds.w)`, which takes the hull's _width_, not its far edge. A
lone child at `(150,150,50,30)` therefore leaves a 100×100 content view untouched, because its hull
is 50×30. That is upstream's law, so it is ours; the port (which folds the child frames through
`Region.regionEnclosingRegions` and then takes `bounds.w`) already matches, and
`r1937-scrollview-content.test.js` now states the quirk with its cite instead of the intuition.

Same round, two smaller things worth keeping:

- **`ContentView::SizeChanged` is overridden as `setFrame` in the port.** Upstream overrides the
  virtual `SizeChanged`, which `View::SetFrameSize` calls after `ResizeSubviews`
  (`View.cpp:621–632`). The JS `setFrame` is where both steps happen, and a `sizeChanged` override
  would fire _after_ the subviews had been autoresized — a different order — so the port derives
  `dx`/`dy` itself and keeps upstream's order. The guard `if (dx || dy)` is exactly upstream's
  trigger condition, because `SetFrameSize` returns early unless the size changed.
- **A dead doc block still counts as drift.** `canScroll` had two doc comments; the later one wins
  in the census (`docBlockStart` scans upward from the definition), so the correct `:294–299` block
  was invisible. Merging them fixed the row and removed a trap for the next reader. The same drift
  lived in `r1616-scrollview-laws.test.js`'s header and test titles (`126–131`, `126–217`), which
  are not machine-checked and so survived last round's sweep — test titles carry cites too.

`core/GUI/ScrollView.cpp`: UNCITED 5 → 0, OVERLOAD 2 → 0, 0 flagged rows of any kind. GUI seam
UNCITED 32 → 26.

## 2026-12-07 — Option 0 is the last subview, and that is the whole index law (r1938)

`SpanSelector` numbers its options through `TextAtIndex` (`TextArea.cpp:160–169`), which walks
`subViews.rbegin()`. That reads backwards until you pair it with the ctor: every option is inserted
with `AddSubviewInFrontOfView` (`:50`), and without a `back` argument that puts it at the front of
the list — meaning new options end up _behind_ the earlier ones in `subViews`. `rbegin` therefore
walks them in the order the dialog handler supplied, and "option 0" is the last subView. The port
keeps an explicit `spans` array in option order and indexes it forwards; that is the same mapping,
but it is only the same because of the insertion direction, so the assertion
`spans[0] === subViews.at(-1)` now sits in `gui-spanselector.test.js` to keep the two lists from
drifting apart.

`onMouseUp` is flagged SHALLOW for the same reason `appendText` was in the TextContainer read: the
upstream body walks `rbegin` counting steps to the clicked span (`:193–197`) where the port calls
`spans.indexOf(span)`. Same index, no loop — and the upstream loop has no bound at all, which is why
the port is the safer form of the same law (rule 21).

Six citation rows were rewritten to per-body blocks (`onMouseOver` was drifted to `165–178`; the
two "group" doc comments only ever counted for the first body of their group, the r1933 trap in
another shape).

`core/GUI/TextArea.cpp`: UNCITED 5 → 0 (one documented SHALLOW). GUI seam UNCITED 26 → 21.

## 2026-12-07 — `windows[0]` is the topmost window, and the newest one is at the back (r1939)

The window list reads backwards from the obvious reading, and the port's own comment ("the window
stack (front = topmost)") does not say _which end_ is the front. Upstream settles it: `MakeWindow`
does `windows.push_back(win)` (`WindowManager.cpp:249`), while `OrderFront` calls
`OrderRelativeTo(win, windows.front(), true)` (`:187`), which inserts **before** the front
(`:214`). So a freshly made window is at the back of the stack, and `windows.front()` — `windows[0]`
here — is the topmost window. `ModalWindow` reads exactly that (`:132–136`) and is therefore right;
my first draft of the test had the newest window as the front and failed. The direction is now
stated in the test next to the assertion, because the next reader will make the same assumption.

Two smaller notes from the same read:

- `ModalWindow`'s `fwin &&` guard is a **port addition**, now marked as one in the source: upstream
  dereferences `windows.front()` unconditionally, which is undefined for an empty list, and no
  window can be modal then anyway.
- `SetCursorFeedback` is `std::swap` (`:154–158`) — it returns the mode it displaced. The port's
  version returns the previous value and keeps the new one, which is the same contract, and it is
  what the tooltip/cursor gates (`:467`, `:496`) read back.

`core/GUI/WindowManager.cpp`: UNCITED 5 → 0. GUI seam UNCITED 21 → 16.

## 2026-12-07 — A cite wider than its body passes every check (r1940)

`check-oracle-cites` validates that a cite points at an existing range; the census asks whether a
cite _contains_ the upstream span. Neither asks whether the cite is tight, so
`PointAnimation::GenerateNext` could cite `GUIAnimation.cpp:34–53` — an eight-line window around a
fifteen-line function — and stay green forever while every other cite in the file drifted by 4–8
lines from an older upstream revision. The four rows the census did flag were the ones whose drifted
spans no longer contained the body; the ones that merely over-covered were invisible.

Practical rule for future cite sweeps: when re-reading a file, rewrite the span to the body's own
first and last line rather than nudging it, and treat a citation that is conspicuously wider than the
function as a red flag — it usually means nobody re-read it after an upstream rewrite. The generic
version of this goes into `docs/engine/lessons-learned.md` at the next refresh (rule 17) alongside
the "a class comment is not a cite" and "a dead doc block is still drift" entries from r1936/r1937.

`core/GUI/GUIAnimation.cpp`: UNCITED 4 → 0 (fourteen spans corrected). GUI seam UNCITED 16 → 12.

## 2026-12-07 — A same-named method in another file is not a resolution (r1941)

The census relocated `Window::PerformAction` and `Window::SupportsAction` onto `Control.js`'s
`performAction`/`supportsAction` — same names, different class, different key domain — and then
flagged them UNCITED because Control's bodies cite `Control.cpp`. That is the same failure the
`D-1` finding recorded for the two `LayoutForPointInRegion` bodies, and the cure is the same: say
where the behavior actually lives. `Window::PerformAction` runs through
`Window.#runEventHandler` (`Window.js:360–369`), and `Window::SupportsAction` is that method's
`if (!handler) return;` guard, so both are now `FOLDED` entries with their line, and the rows are
clean.

The same reading settled the naming question the file had been carrying: the port does **not**
duplicate upstream's `SetAction`/`PerformAction`/`SupportsAction` trio on `Window`. `Window` is a
`View`, not a `Control`; giving it a `supportsAction` that answers for `WindowAction` keys would make
`win.supportsAction(ControlAction.X)` mean something it never means upstream (the two enums are
unrelated integers). One `setEventHandler` + one private runner is the whole mechanism, the script
binding (`GUIScript.js` `Window_SetAction`) already calls it, and the doc comment now names the C++
API it stands for, its `(handler, key)` → `(key, handler)` argument order, and the fold.

`DispatchMouseUp` went into `FOLDED` for the mirror-image reason: it _is_ ported, inline in the
`MouseUp` arm of `dispatchEvent` (`Window.js:707–753`), and a separate JS method would only split
one law across two places. `TrySetFocus` and `RegisterHotKeyCallback` keep their SHALLOW flags with
the explanation in the doc — an inline form and a `Map.set`-for-`find`+`erase`+insert are exactly
what SHALLOW is meant to surface, and both are faithful.

`core/GUI/Window.cpp`: UNCITED 4 → 0, SHALLOW 3 → 2 (documented). GUI seam UNCITED 12 → 8.

## 2026-12-07 — The GUI citation pass is closed: 128 → 0 UNCITED (r1942)

The last eight UNCITED rows in `core/GUI/**` are gone, so every ported GUI body now cites the
upstream lines it implements. Six of the eight were constructors — the r1936 trap once more: a
class-level comment carrying the constructor span is attributed to the class declaration, not to the
`constructor` body, so each ctor needs its own one-line cite. The other two were a drifted span
(`Console::HistoryBack` cited `97–103`, upstream `107–114`) and one real defect.

The defect is worth naming because it is the shape this sweep keeps finding: a port-side helper
standing in for upstream's explicit condition. `Slider::OnMouseUp` repaints only when the state
actually changes (`Slider.cpp:134–141`); the port called `onMouseCancel()`, a port addition that
always marks dirty. Nothing looked wrong — a repaint is not a visible bug in a single frame — but it
is upstream behavior that the port did not have, and it would have cost a repaint per stray
mouse-up for every slider in the HUD. The conditional is now in the body, the doc says why, and
`gui-controls.test.js` asserts both directions (repaint when leaving another state, no repaint when
already released).

What the set still carries, and why it is not a gap: SHALLOW rows are inline forms (`TrySetFocus`,
`DispatchMouseUp`) or one-expression bodies (`ScrollBar::ScrollDown`), OVERLOAD rows are
overload pairs collapsed into a default argument, and the folded methods are listed in
`scripts/port-resolve.mjs` with the line their behavior lives on. `port-depth --check` validates
every fold entry, so a stale one fails the gate rather than rotting.

GUI seam UNCITED 128 → 0. Next in §8: the remaining SHALLOW/OVERLOAD tail and the `.h` half.

## 2026-12-07 — An axis is a Point, and `State` is not `flags` (r1943)

`ScrollBar::AxisPosFromValue` (`ScrollBar.cpp:71–84`) returns a `Point`, not an offset: it writes
`xy` into `p.x` when `State & SLIDER_HORIZONTAL` and into `p.y` otherwise. The port had flattened it
to a number and applied it to `.y` at every call site, which is invisible for vertical bars — the
only kind BG2's CHU data creates — and wrong for horizontal ones.

The second half was worse than the first: `ScrollDelta`'s early-out (`if (xy == 0) return;`) read
`this.flags & SLIDER_HORIZONTAL` where upstream reads `State & SLIDER_HORIZONTAL`. `flags` is the
_Control_ flag word, a different namespace with a different meaning; nothing ever sets `State`'s
horizontal bit in the CHU importer, so upstream's branch is effectively dead, while a scrollbar whose
flags happened to have `0x1000` set would take the x branch, see a zero x delta and return early
without scrolling. The port now reads `state` like upstream and keeps the Point contract, with the
two `.y`-only readers (`:144`, `:162`) explicitly marked as upstream's FIXME rather than "fixed" into
something upstream does not do.

Lesson for the sweep: when a returned value is used at one call site in a way that hides its shape
(`.y` of a Point, `[0]` of a pair), check the oracle's return type, not the call site — the port's
`axisPosFromValue` doc had even been written as "Y component of …", which made the flattening look
intentional. And a numeric↔struct contract change is not risk-free: it can turn a test's arithmetic
into `NaN`, and a `NaN` coordinate into a runaway loop (see GUI-14's second paragraph).

## 2026-12-07 — Re-baselining a file ends at 99, because the schema says so (r1944)

LB-1's fix is a per-file re-read: enumerate the file's upstream functions, read each ported body
against the oracle, and raise the hand `portPercent` only on that evidence. `core/Scriptable/
Container.cpp` is the first: thirteen bodies, all faithful, so 82 → 99.

Why 99 and not 100: `scripts/port-files.mjs:96` **throws** on `portPercent: 100` with
`status: partial`, and moving the record to `ported` removes it from both populations that measure
the port — `port-methods.mjs` selects `partial` files only (the census would report 19 files /
1246 methods instead of 20 / 1259) and `verify-status.mjs` loses the file's markers (967 → 965).
A file that finishes therefore cannot be recorded as finished without shrinking the evidence that
the rest of the report rests on. That is LB-4, and it is a tooling round of its own: the censuses
need a "this census considers it done" criterion rather than a status filter, because naively
widening the filter to `ported` drags in thirty records whose methods were never complete
(161 missing names).

Two smaller decisions from the same round:

- **Merging a duplicated doc block costs a marker.** The r1821 class (two `/** */` blocks stacked
  above one body) had two `verified, unit-tested` phrases on `RefreshGroundIcons`; putting one law
  in one block leaves one marker, so `verification-baseline.json` was lowered 966 → 965 on purpose,
  as `verify-status --strict`'s own message allows. The marker on `TryUnlock`, which the same edit
  had dropped by accident, was restored — a marker removed by cleanup is fine, one removed by
  sloppiness is not.
- **`targetMode === 5` became `TargetMode.Pick`.** The port has the enum in
  `GameControlDefs.js`; a magic number next to a comment naming it is a citation that cannot be
  checked, and the map from `TargetMode` to cursor precedence is exactly what `GetCursor`
  (`Container.cpp:64–81`) encodes.

## 2026-12-07 — A census population must be curated, not derived from status (r1945)

`port-methods.mjs` picked its files with `rec.status === "partial"`. That reads like "the files
still being worked on", but in practice it made **finishing a file destroy evidence**:
`core/Scriptable/Container.cpp` reaching `ported` would drop the census from 20 files / 1259 methods
to 19 / 1246 and — because `port-status.mjs` only renders the table when the census is non-empty —
take the report's whole "Method presence (measured)" section with it.

The fix is an explicit, curated population: `methodsCensus: true` on the twenty class-based files,
and `censusMethods()` filters on that flag alone. Two details were load-bearing:

- **The flag has to be durable.** `port-ledger.mjs` rebuilds each record and copies only the fields
  in its `durable` set; the first attempt lost all twenty flags on the next ledger run, and the
  symptom was an empty census rather than an error. `methodsCensus` is now in that set, with a
  comment saying why a status flip must not shrink the population.
- **Widening the filter instead was wrong.** Selecting `ported` too pulls in thirty records that
  were never method-complete (161 missing names) and would have turned a "nothing is absent" claim
  into a false one. A census needs a membership rule, not a status query.

`scripts/port-methods.test.js` now pins the membership: the measured set equals the flagged set,
each flagged record is a `port` with a target, and the ported `Container.cpp` still measures
13/13. That is the shape any future census should copy — the same lesson the `FOLDED` table taught
in r1930: when a measurement's population matters, write the population down.

## 2026-12-07 — A `?.` on an injected capability is a silent seek (r1946)

`Highlightable::SetTrapDetected` ends with `core->Autopause(AUTOPAUSE::TRAP, this)`
(`Highlightable.cpp:266–267`). The port expressed that as `this.services.autopauseTrap?.(this)` — and
the seam is wired at boot, so the game pauses correctly. The defect is what happens on a host that
does not wire it: nothing, silently. That is the rule-12 class this project keeps finding, and this
time the fix is one `else` with a DEBUG line rather than a new seam.

The pattern to apply when reading similar bodies: `?.` on an _engine_ service is fine only when the
caller logs or has a documented reason to be quiet. Here the capability is player-visible (the game
is supposed to pause), so silence hides a behavioural hole.

The other half of this file's read was the trap pipeline, and it is worth recording what was
_checked_ rather than changed: `TryUnlock`'s bag sweep keys off `RemoveItem`'s −1 result, which the
port's `removeItemByRef` reproduces as `{slot: -1}`; `TriggerTrap` adds `entered` then
`traptriggered` _last_ so `LastTrigger` is the triggerer (the iwd2 walkway case); `TryDisarm`'s
`TrapRemovalDiff / 7 + 10` and `trapDC = 100` for an untrained 3e skill are both ported, and the
integer divisions use `Math.trunc` where a negative stat is possible.

`core/Scriptable/Highlightable.cpp`: 87 → 99, twelve spans enumerated, new pin file
`r1946-highlightable-traps.test.js` (5 tests).

## 2026-12-07 — A per-instance use-point latch, and why the port keeps upstream's `goto` shape (r1947)

`core/Scriptable/InfoPoint.cpp` was the third LB-1 file. Twelve bodies, all behaviourally faithful,
so nothing player-visible changed; the round produced two shape corrections and one deviation worth
writing down.

**The deviation that stays.** Upstream's constructor guards its use-point feature probe behind a
`static bool inited` latch (`InfoPoint.cpp:24–40`), because `HasFeature(GFFlags::USEPOINT_400)`
cannot change at runtime and the probe is not free. The port keeps the flag **per instance**
(`this.usePointFlag`). That is deliberate and it is not an improvement: a module-level latch in JS
would survive between tests and between two `Game` instances in one process (the boot harness and the
suite both build more than one), so the cached value would leak across games. The cost is one
`hasFeature` call per region; the benefit is that a region's cursor can never be resolved from another
game's feature table. Recorded here because a later reader will see the missing `static` and be
tempted to "restore" it.

**`MAX_OPERATING_DISTANCE` is double-checked, not remembered.** `Entered` uses it twice (`:174–183`
for travel regions, `:189` for use-point regions). The port had `40` and `120` as literals with a
comment; the round re-read the definition site to keep the cites honest — `GameScript.cpp:53` is
`#define MAX_OPERATING_DISTANCE 40`, and `:1744` multiplies it by 3 when the game sets
`AREA_OVERRIDE`. Both numbers now cite both lines, so neither reads as an invented magic value.

**What a `goto` is for.** `Entered` jumps to `check` from two early exits to reach the common
"passed the geometry gate" tail. The port expresses the same thing as one predicate chain — the two
jumps only ever mean "skip the geometry gate", which an `||` of the three distance tests states
directly. This is the port's standing rule for control flow: keep the _ordering and the conditions_
1:1, collapse only the syntax that has no behavioural meaning in JS (a label, a jump). The census
counts branches, not labels, so the depth figure for the file is unaffected by that choice.

**Census result, and how to read a depth percentage.** `core/Scriptable/InfoPoint.cpp`: 0 flagged,
depth 52.9 % (51.2 % before). That number is _not_ "half the file is missing": `depthPercent` weights
each function by `min(1, JS branches / upstream branches) × upstream body LOC` and divides by the
file's raw LOC, which includes comments and blank lines. This file has 141 body LOC in 261 lines, so
a perfect 1:1 port would read 54.0 %, and the port is at **98 % of that ceiling**. The residual is the
constructor's 2-of-3 branch ratio (the port collapses three `HasFeature` probes into a ternary chain).
Always report a depth next to its ceiling — a bare percentage invites someone to "fix" it by padding
branches, which is the one thing the census must never incentive.

## 2026-12-07 — IWD2's engine tables join the vendored set, and one script stays out (r1961)

Phase 7 item 1 is "vendor GemRB's `unhardcoded/iwd2` under `packages/engine/src/data/` with the licence
and provenance note, then set `UNHARDCODED_BY_TYPE` for IWD2". Done: `scripts/vendor-unhardcoded.mjs`
now carries a `["iwd2", "UNHARDCODED_IWD2"]` row and the regenerated `iwd2.js` holds **474 files,
546 KB of source** (against bg2's 102 files / 147 KB and bg2ee's 89 / 126 KB). `UNHARDCODED_BY_TYPE`
gained the `iwd2` key, so a mount with `GameType: "iwd2"` receives its own set plus `shared`
(`Interface.cpp:393–402`). The licence position is unchanged from the two existing rows and needs
re-stating only because the volume is larger: these are **GemRB's own engine-distribution files**
(GPL-2.0-or-later, vendored verbatim from the pinned checkout), never game bytes — the sanctioned
rule-2 exception, not a new one.

**The judgement call, recorded so it is visible.** `override/iwd2/` is four files, and one of them,
`41parena.bcs`, is **781 KB of compiled bytecode** — three quarters of the entire vendored payload and
the least reviewable content in the repo. Nothing in the engine names it (it is the IWD2 arena's
script, loaded by resref from data). So the IWD2 override row vendors the three tables
(`drmtxt2.2da`, `efftext.2da`, `skillrac.2da` — the 3rd-edition effect-text and skill/race tables the
game itself lacks) and allowlists the arena script out. This is deliberately _not_ a silent omission:
the script row carries the reason and the exact one-line change to include it, `unhardcoded.test.js`
asserts both the presence of the three tables and the absence of the script, and if an IWD2 arena test
ever needs the bytecode, the payload decision gets revisited with that test as its justification.

Why the asymmetry is acceptable here and would not be for engine code: this is _data the engine reads
lazily by resref_, not a law. Rule 13 governs mechanisms; rule 2 governs bytes in git. Nothing about
the IWD2 port's behaviour depends on a vendored copy of a script that is also present in any real IWD2
install at the same resref (and, unlike the `unhardcoded` tables, is a _game-facing_ script that the
game's own data provides).

**Two generator bugs the regeneration exposed, fixed at the source.** `scripts/vendor-unhardcoded.mjs`
emitted a body header that had lost the `// Upstream: unhardcoded/<dir>/ …` first line the committed
files carried, and its generated `index.js` never had one at all — so a plain regeneration broke
`scripts/port-metadata.test.js`'s provenance rule (L-8) on five files. Both templates now emit the line
themselves; regenerating bg2/bg2ee/shared is byte-identical to HEAD again (verified: only `iwd2.js` is
new and `index.js` gains one export). This is the same failure family as MS-2/FD-1 — the committed
artifact was right and its generator had drifted — so the pin is the generator, not the file. Also
noted: `port:report` writes unaligned markdown tables and `npm run check` runs `prettier --check`, so
the report must be formatted after every regeneration; r1961 normalizes the one that had drifted.

## 2026-12-07 — Phase 7 item 2, the ARE half: three IWD2 branches and the pin that caught a crash (r1962)

Phase 7 item 2 asks for the ARE/CRE feature branches on synthetic fixtures. This round takes the ARE
half and leaves the CRE version (V2.2) for the next one; the split is recorded in
[`remaining-parts-plan.md`](remaining-parts-plan.md) §10 item 2 so the order is visible.

**Ported this round.** `IWD2_SCRIPTNAME` changes the InfoPoint record, not just the actor: right after
`UsePoint` an iwd area stores `AlternatePoint` as **two scalars** (dwords, not a word pair — it is a
`Point`, and `ReadScalar` reads `sizeof(field)`), and the reserved tail is then 26 bytes instead of 36
(`AREImporter.cpp:592–600`). The writer mirrors it (`:2150–2153`). Worth stating because the two halves
of upstream do **not** agree: the writer emits 28 fill bytes where the reader skips 26, so an
INFOPOINT_DIALOGS tail in an iwd area would sit two bytes early. No iwd game sets that feature, and the
port reproduces both halves rather than quietly reconciling them (rule 11: the port is not the place to
fix upstream). `FORCE_AREA_SCRIPT` is the newly ported _behaviour_: an area whose `Script` resref is
empty gets its own resource name as the script name, except in library mode (`:1499–1505`), and that
script still runs from the last slot (`:1507–1512`). The `RULES_3ED` actor block and the
`IWD2_SCRIPTNAME` name override were already ported in r1702 — the W16-S2-01 note calling them
"unported" was stale, and the comment now says so instead of hiding a finished body behind a TODO.

**What the pin found.** Writing the `RULES_3ED` fixture crashed: `importCreature` stored
`parsed.scriptName` verbatim, so a CRE with an all-NUL scripting-name block — i.e. most monsters — got
`undefined` where upstream has an `ieVariable` char buffer. Every later `.toLowerCase()` on it threw.
Fixed at the source (`?? ""`), recorded as `SC-1` in [`found-issues.md`](found-issues.md), and pinned.
That is the value of a synthetic fixture: there is no IWD2 data in `_blobs_`, but the _branch_ runs the
same code BG2:EE does, so a bug in it is a BG2:EE bug too.

**The `"NONE"` guard on the area script** stays, and is now documented where it sits: GemRB builds a
`GameScript` for the literal resref `NONE`, which fails to open (a rule-12 log line per area) and never
runs; the port keeps the empty-script outcome instead. Rule 13's order applies — the faithful mechanism
is `Scriptable::setScript`, which already carries upstream's own `useAsLibrary || name != "none"` rule
(`Scriptable.cpp:120–138`), and the importer's guard only avoids the failed open.

**Not done, next.** The IWD2 CRE version `V2_2` (22): `exportCreature` still throws the logged
`UnsupportedFormatError` (`CREImporter.js:483–484`) that r1960 measured as unreachable for BG2:EE.
Reading and writing it means the 3ED creature fields (feats, skills, the V2.2 stat block), which is a
round of its own — `Actor.cpp`'s `third` branches and `RULES_3ED`'s effect format are already in place
to build on.

## 2026-12-07 — Phase 7 item 2 splits: the V2.2 layout is documented, the reader waits for one byte (r1963)

Item 2's CRE half looked like a mechanical port of `GetActorIWD2` (220 lines of `ReadScalar`) until the
layout was written down. Writing it found a genuine source contest: GemRB's read order and
NearInfinity's offset table disagree by **two bytes** about where the EA/class/scriptname tail of an
IWD2 creature starts (894 vs 892), and IESDP's page for the format stops before that region. Recorded as
`CR-1` in [`found-issues.md`](found-issues.md).

**The decision is to not guess.** Two readings are possible and both are self-consistent: GemRB reads an
extra `u16` in the middle of the block. If GemRB is right, NI's table is off; if NI is right, GemRB
misreads EA, class, alignment and the scripting name of every IWD2 creature — which an engine that ships
IWD2 cannot plausibly do, so most likely one of my own assumptions about a preceding field size is
wrong. Either way, a 300-line reader written against the wrong layout would be pinned by a fixture I
built from the same wrong reading — circular, and the exact failure mode rule 11 warns about ("do not
design substitutes"). One real IWD2 `.CRE` answers it in a minute, and a synthetic fixture then becomes
a _test_ of the reader instead of a mirror of it.

So item 2 becomes 2a/2b/2c ([`remaining-parts-plan.md`](remaining-parts-plan.md) §10):
[`specs/cre-v22.md`](specs/cre-v22.md) is **2a, done this round** — dispatch table, the fixed part byte
by byte (60 → 944) with both sources side by side, the 63-dword spell-page table, the section sizes, and
the list of BG-only branches V2.2 must bypass (the ×2/`>10→−11` APR fold, `STREXTRA`, the kit word swap,
the `"NONE"` portrait fill). 2b is the reader, 2c the writer. **The owner is asked for an IWD2:EE
install**: it unblocks 2b, item 3's live checks and item 6's exit criteria at once, and until then the
port keeps refusing `CRE V2.2` with a logged, named error instead of half-decoding it.

**The code this round:** `Actor.creVersion` now comes from the stored signature
(`creVersionFromSignature`, `CREImporter.js`) instead of from the TotSCEFF flag alone. Today the two are
equivalent — only V1.0 is decoded — but the writer switches its whole layout on that value, so a V2.2 or
V9.0 body that reached `importCreature` would previously have been written back as BG2 bytes. The helper
throws a logged `UnsupportedFormatError` for any signature without a decoded layout, and
`r1963-cre-version-signature.test.js` pins the mapping, the promotion and both refusals.

## 2026-12-07 — IWD opcode coverage measured properly (and a rule-21 clamp on SummonCreature2) (r1963b)

Item 3 of Phase 7 is "IWDOpcodes depth (1,687 LOC left)", and before reading bodies this round asked the
cheaper question: is anything _missing_? The first answer was wrong and is recorded as such in
[`found-issues.md`](found-issues.md) (`IWD-1`, **disproven**): a single-line regex over upstream's
`effectnames[]` claimed four absent rows, but three of them are written across several lines in the port
(`IWDMonsterSummoning`, `SummonShadowMonster`, `SummonCreature2` — the regex could not see them) and the
fourth, `PreventAISlowDown`, is commented out upstream ("same as bg2").

**The true state, measured line-aware:** the registry carries 113 descriptors, upstream's table has 113
active rows (114 entries minus the commented one), the name sets are identical in both directions, there
are no duplicates, and **all 370 names in IWD2's `effects.ids` resolve to a handler** across the three
tables the boot installs (FX + IWD + PST, `boot.js:4651–4660`). So there is no coverage work left in item
3 at all: what remains is **body depth**, which is what the 1,687 LOC figure describes. Two consequences
for the next rounds: order them by the `port-depth` census (shallow-but-declared handlers), not by absent
names; and note that the `OV_BOUNCE`/`OV_BOUNCE2` "TODO arms" the plan lists are _upstream's own_
comments, already mirrored faithfully, so they are not work either.

**What the round actually changed.** `fx_summon_creature2` reproduced upstream's
`while (fx->Parameter1--)` verbatim, and upstream trusts the field: a corrupt `Parameter1` of four
billion would spawn actors until the process died (rule 21). The port now clamps at
`MAX_SUMMON_CREATURE2` (64), logs the clamp (rule 12), and still leaves 0xFFFFFFFF in the field
afterwards — that leftover is what the `while (…)`'s terminating post-decrement produces, and the field
is persisted with the effect. Two pins came with it: the registry's exact size plus a duplicate check
(a duplicate is a dead row that `FindEffect` can never reach, and the round nearly introduced two), and
the ids-coverage count (370 names, none orphaned) so a rename in any of the three plugins fails loudly.

## 2026-12-07 — the per-game GUIScript seam, and Phase 7 items 3–4 measured shut (r1965)

Two plan items had gone stale, and measuring beat guessing again. **Item 4 (the 3ED rules) is
done**: its list — `gs.feats`, the `CheckFeatCondition` callbacks, `SetLevelBAB`, the skills,
`Actor.cpp`'s IWD2 branches, `GetIWD2BoonBonus` — is all ported already (`Actor.js:380,727,738,3582`,
`GUIScript.js:3759`). The check, recorded in the plan so it can be repeated: `Actor.cpp` has a `third`
branch in 53 functions; a name-mapped scan of `Actor.js` found 51 with a `third` test in the body, and
the two that did not — the `pcf_level_*` 3ED callbacks and the `IE_SUBRACE` clause of the creator
comparison — are ported and were confirmed by reading them. With item 3's coverage result (r1964), the
only Phase 7 work left that is not blocked is **item 5, the 42 authored `iwd2` GUIScripts**, none of
which was ported.

**That work needs a seam first, and the seam is upstream's, not ours.** GemRB's `GUIScript::Init`
puts the generic `GUIScripts/` directory on `sys.path` and then inserts the game's own directory
_before_ it, aliasing `how` → `iwd` and `bg2ee`/`bgee` → `bg2` (`GUIScript.cpp:13232–13245`). The port
had a single flat name→module table, which works only while every window is the bg2 one. It now mirrors
upstream: `GUI_SCRIPT_GAME_DIR` holds the aliases, `GAME_SCRIPT_MODULES` holds the per-game overlays,
`resolveGuiScriptModule(gameType, name)` tries the game's table and falls through to the generic one,
and the engine's own dispatch (`runGUIScript`, the keymap probe, `guiScriptEngine.loadScript` and
`runFunction`) passes the mount's `gameType`. The two-argument `resolveGUIScriptFunction` keeps its old
meaning for callers that have no mount (tests, the `Feats` table).

**The first window on it** is `iwd2/QuitGame.py`: twelve lines that hand over to the shared
`GUIWORLD.DeathWindowEnd`, where bg2's same-named script quits and then chooses `DemoEnd` or `Start` by
the `QuitGame3` var. Two scripts, one name, two laws — exactly the case a flat table cannot express,
and the reason the seam had to exist before the other 41 files. Pinned by
`r1965-gui-script-game-dispatch.test.js`: the alias table, overlay-before-generic ordering, the
fall-through for a window a game does not override, and both `QuitGame` bodies.

Rule 15 check: nothing game-specific entered shared code. The overlay is data keyed by `GameType`, the
generic table stays the bg2 scripts the port was built against, and a game with no overlay behaves
exactly as before.

## 2026-12-07 — iwd2's Game window, and the shared SetSaveDir it needs (r1966)

The second file on the per-game GUIScript seam is `iwd2/Game.py`, and it is the case the seam was
built for: same filename as bg2's `Game.py`, three different laws. IWD2 asks for **protagonist mode 2**
where bg2 asks for 1 (`Game.py:15`); it calls `GUICommon.SetSaveDir()` before loading the message pane
(`:17`); and its `GameExpansion` upgrades saves **straight to 3** (`:22–25`) instead of walking BG2's
ToB chain (4/5). The port's bg2 `enterGame` is gated on `isBG2OrEE`, so an IWD2 mount previously ran a
no-op — correct before the port, wrong now, and no longer the case.

`SetSaveDir` is not an IWD2 file: it lives in the **shared** `GUICommon.py:723–729` and is ported
there, with its own law intact (both IWD games save to `mpsave`; BG1 only in multiplayer play mode;
everything else `save`). Rule 15 check: the shared module gained the shared function, the game-specific
lives in the overlay, and nothing dispatches on a game name inside shared code.

**Deliberately not ported yet:** `iwd2/Game.py` also has no extra exports beyond these two, but the
_unported_ `Main.py`/`Start2.py` are what call `Game.EnterGame`, so on a live IWD2 mount these functions
are still unreachable — the seam is ready and the next windows (Main/Start/Menu) are what light it up.
Recorded so a later round does not mistake "ported" for "reachable"; the pins exercise the functions
directly and the resolution separately.

**Ported count for item 5: 2 of 42.** Both files chosen because they are the ones the boot path
touches first and because they need no new engine seams.

## 2026-12-07 — iwd2's Songs window, the one script that loads the MUSIC table (r1967)

`iwd2/Songs.py` (40 lines) fills a `GUIMOVIE` text area with the **MUSIC** table's row names and wires
three buttons: `Play` reads the row under `MovieIndex` and calls `LoadMusicPL(cell(0))` (`:32–36`),
`Credits` plays the `CREDITS` movie (`:38–39`), `Done` is `MakeEscape`. Two details are law here:
the table is read **once per OnLoad** into a module variable that later `PlayPress` calls reuse
(`:9, 12, :19–20`), and an empty cell in the chosen row's column 0 is a **warning and no play**, not a
silent no-op (`:33–35`) — pinned per rule 12.

It is the only script in the whole GUIScript tree that calls `LoadTable("MUSIC")` (bg2 gets its themes
through `GUIMOVIE`'s own filtered option list instead), so there is no shared counterpart to extend and
the file belongs in the per-game overlay — the same seam decision as r1965/r1966, and rule 15 keeps it
there: no game-name branch enters shared code for this.

**Ported count for item 5: 3 of 42.** Still no window reachable from a live IWD2 mount: the callers
(`Start.py`, `Main.py`) remain the next block.

## 2026-12-07 — SpriteFromPy's string branch, the law the bindings were missing (r1968)

Every Python GUI argument that takes a picture went through `SpriteFromPy`
(`PythonConversions.cpp:94–107`), which treats a **string** as a resource reference and returns the
`ImageMgr`'s sprite. The port kept only the object half, so `SetBackground("STARTOLD")` and the ten
`SetPicture("…")` call sites in the tree stored a string where a sprite belongs: nothing draws a
string, so the background stayed empty and the picture never blitted — silently, which is the rule-12
failure this round fixes (found-issues **SFB-1**). `bg2/Start2.py:14` and `bg2/StartOpt.py:15` had been
papered over by resolving the MOS in the script (`svc.getMosaic("STARTOLD")`), a stand-in for the
binding's own law; both now pass the resref and the stand-ins are gone.

The lookup is the engine's own ImageMgr chain, not a new mechanism: `MOSImporter : ImageMgr`, so the
facade's new `getImage` tries the MOS first and the static image formats after, the same order the
engine already uses when an area's background is read (`mapImage`, boot). A resource that does not
resolve is an ERROR naming the resref — upstream returned `RuntimeError("Failed to acquire the
picture!")`, which its own scripts ignore, so a logged refusal is the faithful JS equivalent.

`Button_SetPicture`'s default-picture fallback keeps its order (`:3385` first argument, `:3389` the
default, then a cleared picture plus the refusal at `:3391–3395`) — the NOPORTSM law the portrait
windows rely on. The old r1720 pin asserted the pre-fix behaviour (a raw string reaching `setPicture`),
so it was corrected with the fix, not worked around. Pinned by `r1968-sprite-from-py.test.js` (6).

## 2026-12-07 — iwd2's main menu: the window that has no bg2 counterpart at all (r1969)

`iwd2/Start.py` is not bg2's `Start.py` with different strings. bg2's file is a _campaign chooser_
(SoA/ToB, then `Start2`); IWD2's is the main menu itself — it plays the four intro movies, sets the
IWD2 action bar before any game exists (`SetDefaultActions(1, ACT_DEFEND, ACT_WEAPON1, ACT_OFFHAND)`,
`:26–28`, "this has to be set before a game is started"), paints the night castle after 18:00, scans
the save list for the row whose `SaveID` is 1, and sends New Game to **`SPParty`** (`:193–195`), the
party-creation path, where bg2 would open a campaign. On a live IWD2 mount this file is the entire
entry path, which makes it item 5's most load-bearing window; the three already ported (`QuitGame`,
`Game`, `Songs`) are reachable from it.

**One port addition, declared:** `:33` calls Python's `datetime.now()` and branches on the hour. The
engine owns no calendar — Python's stdlib call has no C++ counterpart — and time is one of the closed
platform boundaries, so the hour arrives through the facade as `getLocalHour` (`boot.js`, `Date.now`
precedent at `Interface.js:4403`). A host that supplies none gets a logged WARNING and the day artwork,
never a crash (rule 12); the boundary is inclusive on both ends upstream (`>= 18 or <= 6`), and that
inclusivity is pinned.

The `STARTN` background is a **resref**, exactly as upstream writes it — this round could only make
that faithful because r1968 taught the binding `SpriteFromPy`'s string branch. `AddAlias("STARTWIN")`,
the runtime `CreateButton(0xfff0001)`/`CreateLabel(0x0fff0000)` views and the `OnFocus(RefreshProtocol)`
window action all go through the ported mechanisms (`viewAddAlias`, `createButton`, `createWindowLabel`,
`WindowAction.GainedFocus`), not stand-ins.

**Ported count for item 5: 4 of 42.** Pinned by `r1969-iwd2-start.test.js` (10).

## 2026-12-07 — the party select behind IWD2's New Game (r1970)

`iwd2/SPParty.py` (124 lines) is the first window whose whole content is a data table the engine
already parses: `GetINIPartyCount`/`GetINIPartyKey` over `party.ini`. The six rows are radio buttons
bound to `PartyIdx` through `Control_SetVarAssoc` (`:40–44`), the scrollbar to `TopIndex` (`:37–38`),
and `ScrollBarPress` (`:54–71`) is the state law — `SELECTED` for the selected row, `ENABLED` for the
other live ones, `DISABLED` and blank beyond the count. `PartyIdx` is reset to 0 before the first
paint (`:46`), because the var outlives the window and would otherwise preselect last visit's row;
the pin exercises exactly that.

Two upstream shapes were kept rather than "improved": `ModifyPress` only implements row 0 and its own
comment leaves the rest for later, so the port logs that the click had no effect instead of inventing
a modifier (rule 12 — the old behaviour was an unmarked silent no-op); and `LoadPartyCharacters`
(`:116–124`) is exported but _not_ called from this file — upstream never calls it here either, and
the `min(6, MAX_PARTY_SIZE)` cap is kept verbatim rather than replaced by the resolved party size.

`DonePress`/`ModifyPress` leave through the same three calls upstream makes: close, `LoadGame(None, 22)`
— no save plus a GAM version override (`Interface::SetupLoadGame`'s second argument), which the facade
already takes — then `SetNextScript` to `SPParty2` or `SPPartyFormation`.

**Ported count for item 5: 5 of 42.** Pinned by `r1970-iwd2-spparty.test.js` (8).

## 2026-12-07 — IWD2's options page, and two GUIOPT openers it forced (r1971)

`iwd2/Options.py` (61 lines) is the page `Start.py:173` sends the menu to. It is GUIOPT 13 with five
page buttons — graphics, sound, gameplay, movies and **keyboard mappings** — plus Return, which
re-enables the `STARTWIN` alias `Start.py:32` assigns and then closes; the same alias is disabled at
`:59` so the menu behind the page cannot be clicked. That disable/restore pair is the part with no bg2
counterpart (bg2's `StartOpt` does not touch the alias), and it is what the pins exercise.

Two GUIOPT entries had to exist for the page to be honest:

- `openMovieWindow` (`GUIOPT.py:422–449`). Upstream **duplicates the whole GUIMOVIE body** inside
  GUIOPT; the port keeps one canonical home (`GUIMOVIE.onLoad`) and the opener is only the name the
  options windows call (rule: no duplicated implementations).
- `openHotkeyOptionsWindow` (`GUIOPT.py:528–531`), where upstream's entire body is
  `print("TODO: implement OpenHotkeyOptionsWindow!")`. The port logs the same TODO rather than
  inventing a keyboard-mapping window (rule 11) — this is upstream's gap, not ours.

`GetView("STARTWIN")` is indexed without a guard upstream, so a missing alias would raise there; the
port names the miss at both call sites (rule 12) and carries on, which is also what let the missing-alias
case be pinned at all. One test-ordering note is recorded in the pin: the alias lives in the
process-wide `ScriptEngine`, so the "no alias" case has to run before any case registers one.

**Ported count for item 5: 6 of 42.** Pinned by `r1971-iwd2-options.test.js` (7).

## 2026-12-07 — the first slice of IWD2's level-up core, and the party it builds (r1972)

`iwd2/SPParty2.py` is 28 lines, but its one call is `IDLUCommon.LearnFeatInnates(j, j, True)` — so the
window was the doorway into `IDLUCommon.py` (276 lines), the IWD2 level-up core. This round ported the
feat-innate half only, in its own canonical home (`GUIScripts/iwd2/IDLUCommon.js`): `SetSpell`,
`MakeSpellCount`, `LearnExtraFeats`, `SetSpellFocus`, `LearnFeatInnates`. The rest of the file — saving
throws, resistances, spell levels, the level-up entry points — belongs to the level-up flow and will
land in the same module.

Three things were worth being careful about, and all three are pinned:

- `MakeSpellCount` only ever **tops up** (`:172`), so calling the innates twice is harmless — that is
  the idempotence the whole file leans on.
- `LearnFeatInnates` has three modes, not two: `setup` truthy runs the fixed SPIN list and stops
  (`:212–213`), `setup == 2` runs the payload scan but skips a payload that is already applied
  (`:232`), and the `FeatSPLs` cache (`:216–220`) fills once per session. Getting the `True`/`2`
  distinction wrong would double-apply non-permanent feat spells on every level-up.
- `LearnExtraFeats` **removes** each class innate when the class is absent (`:250–251`, `:259`, `:269`,
  `:276`), so a rebuilt character cannot keep a rage it no longer qualifies for.

Two port-level choices: the shipped `includes/ie_feats.js` (the `ie_feats.h` transcription, keyed
`Feat.PowerAttack`) already carries this exact numbering, so `IDLUCommon` uses it rather than shipping
the Python file's `FEAT_*` aliases a second time; and `Spellbook.LearnSpell` takes an actor object in
this port, so the id is resolved through the binding's own `GetActor` helper (`actorOf`, now exported)
instead of inventing a second lookup. `GUICommon.GetAbilityBonus` (`:95–97`, `Ability // 2 - 5`) moved
to its shared home with them.

**Ported count for item 5: 7 of 42.** Pinned by `r1972-idlu-feat-innates.test.js` (9) and
`r1972-iwd2-spparty2.test.js` (5).

## 2026-12-07 — IWD2's load screen is its own file, not the shared one (r1973)

The port already had `GUIScripts/LoadScreen.js`, and it is `bg2/LoadScreen.py` (its header says so).
IWD2 ships a **separate** `iwd2/LoadScreen.py`, 57 lines, and the three differences are behavioural, not
cosmetic: `SetLoadScreen` actually sets a picture there (`areaload` by area name, `*` meaning "leave it
alone") where bg2's is an empty function; the lit skull is `GTRBPSK2` where bg2 picks `GTRSK00N`; and
the hint is appended into the `MsgSys` text area with a colour tag before the window pauses the game on
close. So the file lands in the per-game overlay (rule 15) and both modules now exist, answering for
their own game — bg2 keeps the shared one, IWD2 gets this one, and the pin asserts they are two
implementations rather than one clever one.

The upstream `EndLoadScreen` is a closure defined _inside_ `StartLoadScreen` (`:40–50`); it is hoisted
to a module export here so the law can be pinned directly, which is the only structural change.

`SetLoadScreen` runs after `StartLoadScreen` (`Game.cpp:869–872` opens the window first), so its
`LOADWIN` lookup uses the scripting alias rather than a handle, and every miss is logged (rule 12).

**Ported count for item 5: 8 of 42.** Pinned by `r1973-iwd2-loadscreen.test.js` (7).

## 2026-12-07 — the name page, and the measured shape of what is left (r1974)

`iwd2/Name.py` (60 lines) is the character-generation name step, and it turned out to be the only
window in that family that stands alone: Back → `CharGen8`, Done → `CharGen9`, and the name lives in the
`CHARNAME` token (`:49`, with upstream's own "seems like a good idea to store it here for the time
being"). Done is gated on `len(Name) == 0` rather than on a trimmed name (`:56`), so a field of spaces
still enables it — pinned, because "trim it" is exactly the kind of tidying that would diverge.

The round also produced the measurement the last two rounds were guessing at: an import scan over every
remaining `iwd2/*.py` shows **`CharOverview.py` (315 lines) is imported by fifteen of the windows still
to port** — the whole chargen family plus Enemy, CSound and ImportFile — and `GUIREC.py` (1495 lines)
blocks `SPPartyFormation` and the record panes. Those two files are therefore the entire remaining item-5
block, and picking windows by "which one looks small" was going to keep colliding with them. The plan's
ordering now says so explicitly.

**Ported count for item 5: 9 of 42.** Pinned by `r1974-iwd2-name.test.js` (6).

## 2026-12-07 — the chargen frame that fifteen windows import (r1975)

`iwd2/CharOverview.py` (315 lines) is the character-generation frame: `UpdateOverview` builds GUICG
window 0, lights exactly the step just completed, sets up the five persistent buttons with their
per-step exceptions and then writes the running description that every later page appends to. Fifteen
of the remaining windows import it — the whole chargen family plus Enemy, CSound and ImportFile — so it
was ported before any of them, which is the ordering the r1974 scan produced.

The laws worth naming, all pinned: only step `CurrentStep - 1` is live and default (`:68–71`), the
description pane doubles as the window's event proxy (`:127`), `Start` becomes `Cancel` with text 13727
on the first step (`:114`), `Back` is off on the first step and Escape-keyed afterwards (`:102–104`),
`Next` only appears on step 9 (`:108`), `NextPress` walks the step list and step 2 goes back to `CharGen`
rather than `CharGen1` (`:312`), and `CancelPress` deletes the half-built character by re-creating the
slot with the high bit set (`:266`).

Two structural notes. The description half of `UpdateOverview` is a named local
(`appendOverviewDetails`) so the button law and the text law can be pinned separately — same function,
same order, upstream keeps it inline. And the Bio button's handler is `CharGen9.BioPress` (`:92`), which
cannot be imported because that window is not ported: the port logs the gap (rule 12, marked port
addition) instead of leaving a button that silently does nothing. `CharGen9` is the next window on the
chargen path.

**Ported count for item 5: 10 of 42** (the frame is not a window; the count covers the windows). Pinned
by `r1975-iwd2-charoverview.test.js` (11).

## 2026-12-07 — the save and resistance half of IWD2's level-up core (r1976)

`CharGen9.NextPress` finalises a character and calls four things that were not ported yet:
`IDLUCommon.Levels` (the eleven class-level stats, `:22–24`), `AddResistances` (`:26–38`,
`clssrsmd`/`racersmd`), `GetRace` (`:41–46`) and `SetupSavingThrows` (`:48–93`). They land here so the
window can follow, and they are the last of that file's chargen half — only `LearnAnySpells` (level-up
only) remains.

Two laws are worth stating because both are easy to "fix" into a bug. `AddResistances` adds a table
row to the **base** stat (`GetPlayerStat(..., 1)`), so calling it twice adds twice — that is upstream's
behaviour and the port keeps it. `SetupSavingThrows` writes the class table's _absolute_ values as a
**difference against the previous row** (`:82–93`), precisely so permanent effects layered on the base
save are not obliterated; the racial `SAVERACE` row is a straight write and only during chargen
(`:56–63`). Both are pinned.

`GetRace` packs a subrace into the race id with `Race << 16 | Subrace` (`:45`) — the same packing the
race/racetext lookup then unpacks — and the pin covers that arithmetic rather than just the simple case.

**Item 5 ordering:** `iwd2/CharGen9` is now the next unblocked window. Pinned by
`r1976-idlu-saves-resists.test.js` (5).

## 2026-12-07 — IWD2's last chargen page, and the global-id law for the bindings (r1977)

`iwd2/CharGen9.py` is the page that actually finishes a character: resistances, the race flags/AC/innates,
the saving throws, toughness hit points, the starting staff, reputation, gold, portraits, the class level,
starting xp and the biography, then `SPPartyFormation`. Porting it meant walking the whole finalisation
chain, and that walk found two silent-null families in what r1975/r1976 had just added (found-issues
FA-1/FA-2) — both fixed here, because a chargen page on top of them would have produced a character with
no race, no resistances and zero stats, silently.

**The global-id law.** Upstream's `GemRB.*` bindings take a _global id_ and resolve it themselves
(`GET_ACTOR_GLOBAL`, GUIScript.cpp:1180–1200); the port's camelCase seams take an actor. Where a binding
was a plain alias (`GetPlayerStat`, `SetPlayerStat`, `CreateItem`, `FillPlayerInfo`,
`SetEquippedQuickSlot`, `ChargeSpells`, `RemoveSpell`), a script calling it with `GemRB.GetVar("Slot")` —
which is what every iwd2 chargen script does — got a phantom 0 or a `TypeError`. The bindings now resolve
through `actorOf`, so both spellings work, and **that is the law for the binding table: resolve the id at
the binding, never in the script.**

`actorOf` itself now passes a live actor through unchanged. That is a port addition (upstream only ever
sees ints), but the port's own modules hold actors and call the same seams (`CharGenCommon.setPlayerStat`),
and `undefined > 1000` quietly sent them to `game.findPC` as if they were slot numbers.

**Two order-dependent details in `NextPress`** are worth stating because tidying them changes the result:
the hit points are _set_ to `HasFeat(Toughness) * 3` **before** `SetupHP` layers the class hit dice on top
(`:169–173`), and the class level is written twice — base 0 then derived 1 (`:219–221`) — so the class
`pcf` effects re-apply; that double write is why `GUICommon.ResolveClassAbilities` needs no port at all.

**`CharOverview` ↔ `CharGen9`** are mutually recursive upstream (`import CharGen9` inside the function at
`:92`/`:259`). The port uses static imports, which is the same cycle resolved at module link time; both
sides only touch the binding inside a function body.

**Item 5 ordering:** `iwd2/GUIREC` (1495 lines, blocks `SPPartyFormation` and the record panes) is the
next block; `CharOverview`'s PCStats pane and the remaining overlays follow. Pinned by
`r1977-iwd2-chargen9.test.js` (11).

## 2026-12-07 — IWD2's eight chargen step pages (r1978)

With `CharOverview` (r1975) and `CharGen9` (r1977) in place, the pages between them are thin, so they
land as one round: `CharGen.py` … `CharGen8.py`, 10–38 lines each, each its own file because each is its
own GemRB module. Walking them in `STEPS` order is now a complete flow — gender, race, class/kit,
alignment, the rolled abilities, the hated race, appearance, name, then the finalisation.

Three details worth keeping: `CharGen.py` builds `charbase` with `slot | 0x8000` (CreatePlayer's
used-by-chargen bit, the same one CancelPress uses to delete a slot); `CharGen3.py` keeps the base race in
`IE_RACE` and only the _low byte_ of the subrace in `IE_SUBRACE`, which is exactly the half `GetRace`
packs back (`IDLUCommon.py:41–46`); and `CharGen4.py` writes the kit's `CLASSID` (not the row number),
then zeroes every class level and sets this class's to 1 — upstream's comment says that only works for a
first-level character, and the port keeps the restriction instead of inventing a general path.

The `Ability <i>` variables are written onto the actor here rather than at roll time because "the feat
code will work" only once the stats exist (`CharGen6.py:11`); an unset ability is take as 0, matching
Python's `SetPlayerStat(…, None)`.

Pinned by `r1978-iwd2-chargen-steps.test.js` (7).

## 2026-12-07 — the record sheet starts with its window-free core (r1979, GUIREC slice 1)

`iwd2/GUIREC.py` is 1495 lines and gates `SPPartyFormation` and every record pane, so it lands in slices.
Slice 1 is the part the painters are built on and the part that can be pinned without a window: `Exportable`,
`GetECL`, `GetNextLevelExp`, `GetBonusSpells`, `HasClassFeatures`, `GetFavoredClass`,
`DisplayFavouredEnemy`, `DisplaySavingThrows`, and the text builders (`DelimitedText`,
`DelimitedStrRefs`, `PlusMinusStat`, `AddIndent`, `GNZS`, `ColorDiff`/`ColorDiff2`). The `[p]…[/p]` markup
those build is the record's whole text area, so getting the helpers exact matters more than any pane.

Two traps, both now in the code as comments. `GetBonusSpells` reads `clskills.2da`'s `CASTING` cell with
**no type argument**: it holds a stat _id_ (`core/CharGen.js` reads the same cell with
`queryFieldSigned`), not a stat name — reading it as `GTV.STR` yields a string that every stat read answers
0 for, and the entire bonus-spell page silently empties. And `GetNextLevelExp`'s bound is
`NextLevel.GetColumnCount(4)`, which is _row 4's_ width (`2DAImporter.cpp:93–98`), not the table's row
count: `xplevel.2da` is classes × levels, with row 4 the one whose width equals the level count.

`getRaceRowName` gained an `svc` parameter for its IWD2 branch (r1977) and `GetECL` is the first caller
that needs it, since IWD2's `RaceData` **is** `racetext` (`CommonTables.py:50–51`) — the ECL column lives in
the race text table, not in a separate `racedata.2da`.

Pinned by `r1979-iwd2-guirec-core.test.js` (13). Next slice: `InitRecordsWindow` + the general page.

## 2026-12-07 — the record window's furniture and the miscellaneous page (r1980, GUIREC slice 2)

`InitRecordsWindow` plus `DisplayMisc`. The first is pure wiring — the locked portrait icon, information /
biography / export / customize, the four page radio buttons and level up — and it is written against the
**upstream-named** control bindings (`Control_SetText`, `Control_SetVarAssoc`, `Button_SetState`,
`View_SetFlags`, `View_SetTooltip`), all of which already existed: a strref goes straight into
`Control_SetText`, and `View_SetTooltip` keeps upstream's law that a number is a strref while a string is
literal text. `SetVarAssoc` needed nothing new either — `Control::BindDictVariable` was ported with the
control, so `SelectWindow` = 1–4 falls out of the engine, not out of the script.

`DisplayMisc` is the page that reads `PCStats`: the favourites, the most powerful vanquished, the party
share of the kill totals, and the "time spent" line, which goes through `setCurrentDateTokens` — the third
caller of that helper, and the one that proved its `(stats, game, time, getString)` shape is right for the
iwd2 side too (`svc.time ?? game.time`).

The three parts that are still slices — `OpenHelpWindow`, `OpenLevelUpWindow` and `UpdateRecordsWindow` —
are **named, logged gaps** so the buttons are wired and pressing one says which slice owns it (rule 12);
the test asserts those exact lines.

Pinned by `r1980-iwd2-guirec-window.test.js` (6). Next slice: `UpdateRecordsWindow` and the general page,
which is where the labels, the portrait and the AC/HP rows come from.

## 2026-12-07 — the record frame repaints itself (r1981, GUIREC slice 3)

`UpdateRecordsWindow` and `DisplayCommon`. This is the frame every page hangs on: the name, the portrait,
AC and the hit-point pair (each with its tooltip strref), the level-up button's availability, the six ability
scores with their difference against the **base** stat, the six bonuses from `GetAbilityBonus`, then the
shared text area — emptied, coloured `ColorWhitish` at `TA_COLOR_INITIALS` and installed as the window's
event proxy — and finally the page the `SelectWindow` radio chose (`:1027–1036`).

Two details that decide correctness. The level-up button compares `GetNextLevelExp(levelsum, GetECL(pc))`
against `IE_XP` (`:930–934`), i.e. it reuses the two helpers from slice 1 — which is why those landed first.
And the score labels take `ColorDiff2` (yellow only when the score differs from its base) while the bonus
labels take `ColorDiff` (green up, red down, white level): the two colour helpers are not interchangeable,
and swapping them would paint every score yellow for everyone.

`DisplayCommon` is the pair of rows no page can omit: the race title via `GetActorRaceTitle` and the export
button's enabled state via `Exportable`.

`DisplayGeneral`, `DisplayWeapons` and `DisplaySkills` stay named gaps for now, so `SelectWindow` 1–3 says
which painter is missing instead of blanking the page (rule 12); page 4 (`DisplayMisc`, r1980) already
paints.

Pinned by `r1981-iwd2-guirec-frame.test.js` (6). Next slice: `DisplayGeneral` (267–480) — levels, xp,
states, modal feats, race/alignment, saves, class features, favoured enemies, bonus spells, resistances and
damage reduction.

## 2026-12-08 — the general record page (r1982, GUIREC slice 4)

`DisplayGeneral` (GUIREC.py:267–480) is the biggest painter in GUIREC and the one a player sees first:
the level block, the effective character level, the favoured class, xp and the next level, the
multiclassing penalty, the active states, the modal feat, race, alignment, saves, class features, the
ranger's favoured enemies, the bonus-spell matrix, the weight/hit-point bonuses, the fourteen resistances
and the damage reduction.

Three things needed a decision rather than a transcription:

- **The modal-feat stats are EXTRASETTINGS ids.** `IE_EXPERTISE … IE_RAPID_SHOT` are
  `EXTRASETTINGS + 3…7` (`ie_stats.py:367–371`) — they live in `PCStats.ExtraSettings`, not in the
  ordinary stat space, which is also where `Actor` reads them for the modal penalties. Writing them as
  plain stat constants would have read zero for everyone.
- **The state run is characters, not ints.** `PCStats.getStateString()` returns raw characters whose code
  is `state + 66` (PCStatStruct.cpp), which Python 2 iterated as ints; the port maps `charCodeAt(0) - 66`
  and then reads `statdesc`'s `DESCRIPTION` cell as a strref. The same trap was already documented for
  bg2's `GetEffectIcons`.
- **Damage reduction prints "what bypasses it".** The loop walks enchantments 5→0 and prints
  `enchantment + 1` (`:477–482`), so the +10 entry is only a baseline to subtract (`mod`) — printing the
  raw index would shift every row by one and show a `+11`.

`getFavoredClass` is the other subtlety: the race row's `FAVORED_CLASS` cell packs the male nibble low and
everyone else's in the second byte, and `-1` means "the highest class".

Pinned by `r1982-iwd2-guirec-general.test.js` (7). Remaining GUIREC slices: `DisplayWeapons`, `DisplaySkills`,
the help window and the level-up windows.

## 2026-12-07 — the weapons page (r1983, GUIREC slice 5)

`DisplayWeapons` (GUIREC.py:669–808) is the record's combat page: the attack chain for each hand, the
number of attacks, the armour class with every component, the four class AC modifiers, arcane spell
failure and the weapon statistics. It drags three helpers with it — `CascadeToHit` (:490–507),
`ToHitOfHand` (:508–555) and `WeaponOfHand` (:556–668).

The decisions worth recording:

- **`flags & 15 == 2` is `(flags & 15) === 2`.** The Python mixes the C-style style mask with Python's
  comparison precedence; both readings agree here, but the port states the mask explicitly and keeps
  upstream's literal `15`/`2` with the comment the Python already carries (`:576`,
  `wi.wflags & WEAPON_STYLEMASK == WEAPON_RANGED`) rather than inventing named constants the script
  never had.
- **The APR is halved twice for a reason.** `GetCombatDetails` reports `GetNumberOfAttacks()`, which
  counts both hands; the main hand displays `APR//2 - 1` when dual wielding and the off hand always
  exactly one attack (`:514–521`). Rapid shot then rotates the extra attack onto the _max_ base by
  duplicating the first entry and popping the last (`:501–504`) — not by appending.
- **`str.title()` is a law, not a nicety.** The damage-type rows print `dos["TypeName"].title()`
  (`:629`); the port spells Python's title-casing out in `pythonTitleCase` instead of relying on a
  locale-dependent case helper.
- **The dict key is `NumDice`, not the C++ field.** Found here (FA-3): the port built the
  `DamageOpcodes` tuple inside `Item.getDamageOpcodesDetails`, whose struct field is `DiceThrown`
  (`Item.cpp:284`), and handed it to the report without the dict translation `GetCombatDetails`
  performs (`GUIScript.cpp:12176`). No consumer existed yet, so nothing failed loudly — the first
  reader would have printed `undefined+1d6` and `NaN-NaN`. Fixed in `getCombatDetailsReport`
  (the port of `GetCombatDetails`), leaving the Item method on the struct's own field names.
- **Python's `if combatdet:` is an emptiness test.** The report is `{}` when the hand has no hitting
  header (`CombatDetails.js`, `GUIScript.cpp:12112–12115`), and a JS object is always truthy, so the
  page tests `Object.keys(report).length`. The AC total row prints either way, exactly as upstream
  leaves it outside the guard (`:700–704`).

Pinned by `r1983-iwd2-weapons.test.js` (20). Remaining GUIREC slices: `DisplaySkills`, the help window
and the level-up windows.

## 2026-12-07 — `AddAction` is an overload set, and JS has one name (the travel-click crash)

A reported in-browser crash — `TypeError: Cannot read properties of undefined (reading '0')` at
`GameScript.js:551`, repeating every tick — came from the action queue holding **a command string** instead of
an action record. `GameScript.js:551` reads `action.objects[0]`, and a string has no `objects`.

The cause is a lost C++ overload. `Scriptable.h:356–357` declares `AddAction(std::string)` and
`AddAction(Holder<Action>)`; the string limb (`Scriptable.cpp:371–375`) is `GenerateAction(actStr)` followed by
the record limb. The port modelled only the record limb, and four GUI call sites keep upstream's literal text
(`GameControl.cpp:990` `LeaveParty()`, `:1033` `JoinParty()`, `:2093` `Dialogue([PC])`, `:2450` `NIDSpecial2()`),
so `party[0].addAction?.("NIDSpecial2()")` — the travel-region / world-map-edge click — pushed the string. The
next `ProcessActions` popped it, `ExecuteAction` threw, and because the entry had already been consumed the loop
kept running with the same poison, i.e. a crash per tick.

Two changes, both at the seam upstream resolves statically:

- **`Scriptable.addAction` resolves the overload**: a string argument routes to `addActionString`
  (`Scriptable.cpp:371–375` — `GenerateAction`, then the record limb; a missing `GenerateAction` seam logs per
  rule 12 instead of throwing). This is the one place a JS single-name method must stand in for two C++
  signatures, and it reproduces upstream's dispatch rather than inventing behaviour (rules 1, 13).
- **The four GUI limbs call `addActionString` explicitly**, which is how upstream's overload reads at the call
  site; the duck-typed `?.` guards stay, so a non-actor target still degrades to a no-op as before.

Not changed: `addActionInFront` keeps the record limb only — upstream declares no string overload for it.

Pinned by two tests in `scriptable.test.js` (the string is compiled, and a queued string no longer reaches
`ExecuteAction` as a record) and one in `gamecontrol-movement.test.js` (a travel-region click takes the string
limb). Verified on the BG2:EE disc: `addAction("NIDSpecial2()")` on a booted AR0601 party member queues action 71
with three objects and `processActions` runs clean. Row AAS-1 in
[`found-issues-archive.md`](found-issues-archive.md).

## 2026-12-07 — the skills and feats page (r1984, GUIREC slice 6)

`DisplaySkills` (GUIREC.py:809–852) closes the record: one printer runs twice, over `skillsta`/`skills`
and over `featreq`/`feats`. The tables are split because the _stat_ and the _name_ live in different
files — `skillsta.2da` column 0 holds the stat name (`ALCHEMY`, resolved through `TranslateStat` by
`GTV_STAT`), `skills.2da` column 1 the name strref and column 3 the `UNTRAINED` flag.

The three row shapes are the whole page, and they are not interchangeable (`:833–837`):

- trained (or `UNTRAINED` 0) with a positive base → `value (base)`;
- untrained, modified value still equal to the base and positive → the bare `value` (a skill nobody has
  spent points on must not read as `0 (0)`);
- anything whose value is zero and whose base is zero → no row at all.

Feats have no base: a taken feat prints its stat as the level when its `featreq` row carries one (the
modal feats do, through `EXTRASETTINGS`), and its bare name otherwise. Rows are sorted by name, matching
Python's tuple sort — the second element is a number for feats and a string for skills, which Python
itself could only have compared when the names tie, and they do not.

A missing table is reported by name and the half is skipped (rule 12); upstream would raise out of
`GemRB.LoadTable`'s `None` on the first `getRowCount` and lose the whole page.

Pinned by `r1984-iwd2-skills.test.js` (5): the three skill shapes, the hidden zero rows, the feat
stat/level and bare-name forms, the name sort, and the missing-table report. This completes the four
record pages; the remaining GUIREC limbs are the help window and the level-up windows.

## 2026-12-07 — the in-game help pane (r1985, GUIREC slice 7)

`CloseHelpWindow`/`OpenHelpWindow`/`UpdateHelpWindow`/`RefreshHelpWindow` (GUIREC.py:1035–1151) are the
record's Information button: window 57 of the GUIREC pack, eleven topic buttons whose titles come from
`topics.2da`, a scrollbar over the chosen topic's description table, and a text area for the description.

Four things the Python does that a transcription would get wrong:

- **The topic list hides by locking, not by hiding.** An empty `TITLE` cell keeps the control in the
  window but sets `IE_GUI_BUTTON_DISABLED` and clears its label (`:1069–1070`) — the pane's geometry is
  authored, so the rows cannot simply be skipped.
- **`START_ROW` is a signed hint, not an index.** A negative value is a count from the end
  (`-startrow - 10`, `:1110`); a non-negative one positions the scrollbar that many rows from the
  table's bottom (`rows - 10 - startrow`, `:1113`), clamped at zero. Reading it as a plain first-row
  index lands the pane in the wrong place for every topic but the first.
- **Upstream can leave `i` unbound** when a topic has no description table _and_ a non-negative
  `START_ROW`: the Python's `i` is only assigned inside `if DescTable`, and the following
  `if i < 0` then raises `NameError`. The port logs the topic and starts at the top (rule 12) — the one
  deliberate difference in the pane, and it is a path upstream crashes on.
- **The scrollbar is the window's event proxy** (`Window.SetEventProxy(ScrollBar)`, `:1119`), not a
  press column, so the port binds `TopIndex` with `bindDictVariable` and hangs the redraw on
  `ControlAction.ValueChange` — the same idiom `LUSkillsSelection` uses for its authored scrollbar.

A missing window or `topics` table is reported by name and the half-built window is closed again
(rule 12); upstream would raise out of `LoadWindow`'s `None` at the first `GetControl`.

Pinned by `r1985-iwd2-help.test.js` (9): the modal open and the topic states, both `START_ROW` laws and
the clamp, the no-description-table report, the yellow/white recolour and the selection reset, the
visible slice with its `*` cells, and the description area. The r1980 window test now asserts the help
button reaches the real pane. Remaining GUIREC limbs: the level-up windows.

## 2026-12-07 — the level-up frame (r1986, GUIREC slice 8)

`CloseLUWindow` and `OpenLevelUpWindow` with `LUClassPress` (GUIREC.py:1166–1264) are window 54 of the
GUIREC pack: Next, the eleven class buttons with their current levels, the class help text and Cancel.
The kit step behind Next is still a named gap (r1987).

The one law worth spelling out is the **level difference** (`:1181–1190`):

```text
LevelDiff = GetNextLevelFromExp(xp, 5) - GetPlayerStat(pc, IE_CLASSLEVELSUM) - GetECL(pc)
```

The `5` is not the actor's class — it is the **fighter row** of `xplevel.2da`, and upstream says why
(`:1182–1186`): the original game ignored every other row, and `IE_CLASS` is not a bitfield (iwd2 never
updates it for multiclass actors), so the class id cannot drive the lookup. It reaches the table as
`CLASSID 5` → row name via `clastext`, which on IWD2 _is_ `classes.2da` (`CommonTables.py:50–51`), and
then `GetNextLevelFromExp` walks the row's thresholds. Reading the actor's own class here would give a
multiclass character a different diff than the game ever showed.

Two smaller ones:

- **The class titles are `LOWER` cell strrefs**, resolved through `GTV_REF` (`:1209–1211`) — the same
  cell the chargen class list uses, so the level-up frame and chargen cannot drift apart.
- **The order restrictions disable, they do not hide** (`:1216–1221`): `SPECF_MONKOFF` on button 7 and
  `SPECF_PALADINOFF` on button 8, the authored radio column staying in place. `LUClassPress` then
  writes only the chosen class's label (`oldLevel + LevelDiff`) and leaves the others at their current
  level, blanking the classes the actor has no levels in — `SetText(None)` clears upstream, so the port
  passes `null` through the same binding.

Pinned by `r1986-iwd2-levelup-frame.test.js` (9): the LevelDiff arithmetic (two xp positions), the class
buttons and their radio flag, both order lock-outs, the description proxy and Cancel, the missing
window/PC reports, `LUClassPress`'s label law, the double close, and the kit step's named gap. The r1980
window test now asserts no record limb claims to be unported.

## 2026-12-07 — the kit step (r1987, GUIREC slice 9)

`HandleSpecFlagExclusion`, `OpenLUKitWindow`, `LUKitPress` and the head of `LUNextPress`
(GUIREC.py:1266–1428) are window 6: the eleven class buttons' kit rows, the order-restriction law
behind them, and the hand-off into the ability/enemy chain.

Three readings that a straight transcription gets wrong:

- **`FindValue` answers `None`, not row 0** (`GUIScript.cpp:675–692`). The Python tests
  `if hasKits is None`, and the port's `findTableValue` answers `-1`, so the miss test is `hasKits < 0`.
  A truthiness test would be a real bug here: row 0 _is_ the first kit of the first class, so
  "no kits" and "kits start at the top of the table" must stay distinguishable.
- **`0x8000` in `orderFavs` is a kit id, never a class index.** The map is consulted twice —
  `orderFavs[k] == lucls` (a class id) and `orderFavs[k] == lukit` (a kit id) — so `0x8000` can only
  ever match the second. Reading it as "any class is fine" (the comment's spirit) is wrong: a paladin
  with the `0x8000` kit who picks a new class still gets `SPECF_PALADINOFF`, and only _picking_ kit
  `0x8000` returns early. Pinned both ways.
- **The "same class" probe indexes `Levels[lucls - 1]`** (`:1284`) — `lucls` is a class id and `Levels`
  is the class-level stat list, so the probe reads the stat of the class _before_ the one being
  levelled. It is upstream's own off-by-one, and it is what decides which of the two early exits
  applies; the port keeps it and says so.

Upstream `raise`s a `RuntimeError` on "picked a second kit of the same class" (`:1293–1294`). The port
logs the line first (rule 12) and then throws the same message, so the failure cannot be silent in a
harness that swallows exceptions.

`LUNextPress` does its own work — close the frame, publish `LevelDiff`, OR a just-picked kit into
`IE_KIT`, clear `LUKitJustSet`, re-run the order check, and compute `rankDiff = (levelSum+diff)//4 -
levelSum//4` — and then names the gap for the window it would open (`Abilities` or `Enemy`, both later
slices), so the chain never no-ops silently.

Pinned by `r1987-iwd2-kit.test.js` (11): the no-levels early exit, both spec flags, both same-class
early exits, the loud second-kit failure, the favourite-class paths (including the `0x8000` reading),
the no-kits short circuit, the kit window's own-rows-only law, the kit press storing the value twice,
and `LUNextPress`'s kit application with both rank-diff branches.

## 2026-12-07 — FinishLevelUp, and the end of GUIREC (r1988, slice 10)

`FinishLevelUp` (GUIREC.py:1430–1491) closes the level-up chain: saving throws, hit points, the racial
spell resistance, a new class's resistances, base attack and the class level, then the record repaint.
It is the function the ability/enemy windows call, so it is exported and pinned even though nothing in
the port calls it yet.

Three notes:

- **`SetupHP` expects the target level, not the difference.** `Levels[LUClass] += LevelDiff` happens
  _before_ the call (`:1446–1447`) and `LevelDiffs` carries the delta separately; passing the current
  level would give a character their hit points one level late.
- **The id/index conflation is deliberate.** `LUClass` is a classes.2da _row index_, `LUClassID` its
  `CLASSID` cell; upstream hands the **id** to `IDLUCommon.SetupSavingThrows`, which indexes
  `IDLUCommon.Levels` as `Class - 1`, and the **index** to `Levels[LUClass]` a few lines later. Both
  quirks are upstream's and both are kept, with the same one-line comment the Python carries.
- **The BAB write is a delta, not an assignment** (`:1470–1474`): the class's table names the row per
  level, and the actor keeps whatever bonus effects sit on top — `currentBAB + newBAB - oldBAB`.

Found here and fixed (FA-4): `IDLUCommon.AddResistances` added a 2DA cell read as _text_ to a stat
number, so every IWD2 class/race resistance was stored as `"05"` — and the racial save bonus in
`SetupSavingThrows` wrote the cell text straight into the save. Both now read the cell the way
`Table_GetValue` does without a type: as a number (`queryFieldSigned`, with a `Number(queryField)`
fallback for a stub without it).

Pinned by `r1988-iwd2-finish-levelup.test.js` (7): the racial resistance arithmetic, the BAB delta and
the class-level write, both clssrsmd branches, the flag reset plus the repaint report, the missing-PC and
missing-raceflag reports, and the missing-BAB-table report that leaves the class level alone. Record
`row` FA-4 in [found-issues.md](found-issues.md).

## 2026-12-07 — the ability-point window (r1989, iwd2/Abilities.py)

`iwd2/Abilities.py` is one window with two modes, and the differences are all in the numbers around it:

- **Chargen (GUICG:4)** spends a pool of points (`DefaultCharGenPointsPool`, 16 in IWD2's ini) inside a
  range the tables narrow: `ABCLASRQ` per kit row, `ABRACERQ` per race (a min and a max column per
  score), then `ABRACEAD`'s per-race adjustment shifts _both_ ends (`:57–63`). A level-up (GUIREC:7)
  instead floors each score at the actor's **base** and caps it at 25 (`:32–35`).
- **`Add` is a module global that only the chargen path writes** (`:28–60`). The level-up path returns
  before touching it, so `RollPress`'s `10 + Add` is chargen-only arithmetic and the level-up branch
  overwrites `v` with the base score (`:83–85`). Treating `Add` as local to `CalcLimits` would leave the
  rolled scores at 10 for every chargen.
- **The score's bonus is `value // 2 - 5`**, printed `"%+d"` and coloured by `GetModColor` — red down,
  green up, white flat (`:66–72`, `:87`, `:92–94`). The colouring is not decoration: the same helper
  paints the bonus labels after every press.
- **`btn.Value` becomes a closure.** Upstream stores the ability index on the control and reads it back
  in the handler; the port wires `() => leftPress(svc, i)` per button and still sets `Control_SetValue`
  so a host that reads the value sees the same number.
- **The kit lookup needs an actor, the Python had a global id.** `GUICommon.GetKitRowName(Slot, True,
Kit)` is a port helper that takes the actor, so `Slot` is resolved through `svc.getPlayer` and a miss
  is logged (rule 12). (The same trap as FA-2, one layer down.)

`NextPress` writes all six scores onto the actor — including the ones the player never touched — and then
hands over to `iwd2/Enemy.py`, which is the chain's next slice; until it lands that step names the gap.

`LUNextPress` in GUIREC now opens this window when `rankDiff > 0`, so the level-up chain runs from the
record sheet through the kit step into the ability pane.

Pinned by `r1989-iwd2-abilities.test.js` (12): the colour law, the level-up window's furniture (no Back,
Done disabled, the description proxy, the modal shadow), the six rolled scores and their bonus colours,
`LeftPress`/`RightPress` with their caps, floors, sum-label colours and Done gating, the row help text and
its MINIMUM/MAXIMUM tokens, `NextPress` in both modes, `BackPress`, and the missing-window report.

## 2026-12-07 — the racial-enemy picker (r1990, iwd2/Enemy.py)

`iwd2/Enemy.py` is the last window of the IWD2 level-up chain before `Skills`, and it is shaped by two
preconditions that run _before_ anything is drawn:

- **The class must know the concept.** `CommonTables.ClassSkills.GetValue (ClassRow, "HATERACE")` names
  the 2DA the rows come from, and a `"*"` (fighters, wizards…) is a real skip, not an empty window: the
  window already loaded is closed and `NextPress (0)` continues the chain (`:74–79`). The second gate is
  IWD2-specific and numeric: a ranger gains a racial enemy at level 5 and every fifth level after, so a
  level-up computes `rankDiff = (rangerLevel + LevelDiff)//5 - rangerLevel//5` and skips when it is 0
  (`:70–72, :82–85`). Both skips pass `save = 0`, which is what keeps a skipped class from writing a
  stat — `NextPress`'s optional argument is the whole reason it has one.
- **`GenerateHateLists` reads nine slots but fills eight.** Slot 0 is `IE_HATEDRACE` raw; the loop is
  `range (1, len - 1)`, so slots 1..7 read `IE_HATEDRACE2 + i - 1` modulo 255 (the upper byte is junk)
  and slot 8 stays the initial 255 (`:125–133`). That asymmetry is load-bearing: `NextPress` writes to
  `RacialStats [RacialEnemies.index (0)]`, i.e. the _first empty_ slot, and because slot 8 is never
  read it can never be picked as the target — the ninth `IE_HATEDRACE*` stat is unreachable by design.
  The port keeps both facts and logs upstream's `ValueError` instead of throwing (rule 12).
- **Rows are three-way, not two-way.** A strref of 0 blanks and disables the row; a race id already in
  `RacialEnemies` shows its text but stays disabled (no duplicate picks); everything else enables,
  wires the press and binds `HatedRace` to the row's race id (`:33–46`). The "already picked" test is
  against the list, so it also locks the races the actor was born with.
- **`RacePress` needs a row index, and the port's table answers -1.** `FindValue` returns `None`
  upstream; a truthiness test on the port's `-1`/row-0 pair would be a bug (the FA family), so the miss
  is `row < 0` and logged, leaving Done shut (`:135–141`).
- **Chargen and level-up differ in furniture only**: GUICG:15 gets a Back button (`CharGen6`) and a
  focus, GUIREC:16 deletes control 10 and shows modally with the grey shadow (`:97–122`).

`Abilities.NextPress` now calls `Enemy.OpenEnemyWindow (0)` instead of naming the gap, so the chain runs
record sheet → kit → abilities → racial enemies. `NextPress`'s own tail (`Skills.OpenSkillsWindow (0)`)
is the remaining seam: `iwd2/Skills.py` is not ported, and the step logs that (rule 12) rather than
pretending the window opened.

Pinned by `r1990-iwd2-enemy.test.js` (15): the eleven-row paint in all three states, `RaceCount` and
its clamp, the radio-button flags, both windows' furniture (Back deleted / present, Done disabled, the
help text, the `TopIndex` scroll binding, the modal shadow versus the focus), both skip paths, the
missing-table report, `GenerateHateLists`' modulo and untouched ninth slot, `RacePress` with a hit and a
miss, `BackPress`, and `NextPress` in chargen, with a free slot, and with a full list.

**Gate fix.** `scripts/verify-status.mjs` rewrites `docs/engine/port-status.md` on every invocation, and
`npm run check` calls it (`--strict`), while `npm run port:report` ends with a prettier pass. The two
cannot both win: the report's committed form is the generator's compact one, so `prettier --check` failed
on it in every round after the check chain's own rewrite. The report is generated and never hand-edited
(rule 7), so it now sits in `.prettierignore` with the other generated trees — the gate stops formatting a
file whose shape belongs to its generator, and `npm run check` is green on a fresh `npm run port:report`.

## 2026-12-07 — the skill-point window (r1991, iwd2/Skills.py)

The last of the IWD2 level-up windows, and the one where the arithmetic _order_ is the whole law:

- **The pool is built in five steps and cannot be rearranged** (`:121–141`): `skillpts[0][ClassColumn]`,
  then `INT//2 - 5` per level, then the **floor of one point** (`:126–127`), then the chargen ×4
  (`:130`) and the per-level multiply (`:132`), then the race's `BONUS × LevelDiff` plus
  `LEVEL1_BONUS` when `Level < 2` (`:135–139`), and finally `IE_UNUSED_SKILLPTS` (`:141`). The floor
  sits **before** both multiplies, so a level-up with a negative INT bonus still hands out one point
  and chargen then makes it four. Hoisting the floor to the end, or merging the two multiplies, would
  change every IWD2 character's skills.
- **`ClassColumn` is 1-based in chargen and 0-based in a level-up** — `GetVar ("BaseClass") - 1` versus
  `GetVar ("LUClass") or 0` (`:113`, `:119`). The two variables come from different pages, so the
  asymmetry is not a typo to normalise.
- **`maxSkill = Level + 3` is compared against `ActPoint * Cost`** (`:37–38`, `:68`, `:249`). That
  product is how cross-class skills are capped without a second table: a cost-2 skill stops at half the
  rows a cost-1 one reaches. The same product gates the row's colour and the raise button.
- **The pair is raise-then-lower, and the ids are 14/15**: 14 runs `LeftPress` and is shut at the cap or
  with an empty pool (`:68`), 15 runs `RightPress` and is shut at the row's floor (`:70`). Reading them
  as "−/+" gets the gating backwards.
- **`StatLowerLimit` is a fixed sixteen-entry list** (`:23`) and the scrollbar's clamp is
  `newTopIndex + ButtonCount <= len(StatLowerLimit)` (`:90`) — the _array_, not the table, is the bound.
  A `skills` table longer than sixteen rows would index past it upstream; the port caps the loop, names
  the mismatch, and leaves the array at sixteen (rule 21).
- **The row index travels in the dictionary.** Every row button binds `Skill` to its index and the
  handler reads `GetVar ("Skill") + TopIndex`; the publish-on-press is `Button::DoToggle`
  (`Button.cpp:592–595`), which the port's `Button.onMouseUp` already calls, so the port keeps
  upstream's shape instead of threading the index through a closure (the Abilities window's choice, and
  here unnecessary). Pinned against a real `Button` and the GUI dictionary.
- **Chargen adds the race's bonus column**, one past `SKILL_COLUMN` because `skills.2da` has one fewer
  intro column than `feats.2da` (`:272–277`); a level-up adds nothing and stores the unspent pool in
  `IE_UNUSED_SKILLPTS` before opening the feats window (`:297–299`).

`Enemy.NextPress` now calls `OpenSkillsWindow (0)` and `boot.js` registers `Skills` in the IWD2 script
map, so the `SetNextScript ("Skills")` paths (Enemy's chargen skip and Feats' back button) resolve.
`Skills.NextPress`'s level-up tail (`Feats.OpenFeatsWindow`) is the remaining seam and logs that (rule 12).

Pinned by `r1991-iwd2-skills.test.js` (19): the press-to-dictionary law against a real button, both
windows' furniture, the two pools hand-computed (8 in a level-up, 22 in chargen) plus the floor-before-×4
case, the stat zeroing and floor read, the redraw's names/costs/values/colours and the raise/lower gating,
the `ActPoint × Cost` cap, the scrollbar clamp and its refusal, `RightPress`'s refund and floor,
`LeftPress`'s pool and cap, `JustPress`, `BackPress`, `NextPress` in both modes (including the racial
bonus column), the missing-table reports and the seventeen-row `skills` table bound.

## 2026-12-07 — the feat window and its callbacks (r1992, iwd2/Feats.py)

`iwd2/Feats.py` is the largest of the IWD2 level-up windows and the first user of
`GemRB.CheckFeatCondition`'s callback limb, so it settled two seams as well as the window:

- **A feat requirement is four stat pairs plus four operators, and `A_STAT` can be a callback name.**
  A negative `A_VALUE` turns `A_STAT` from a stat id into the name of one of the module's `Check_*`
  functions (`:37–43`). The engine then passes `pl` and `p[3..12]` (`GUIScript.cpp:10216–10224`), i.e.
  the three _B/C/D_ pairs — so `Check_AnyOfThree(pl, ass, a, bs, b, cs, c)` really receives B/C/D under
  names that say a/b/c. That is upstream's own naming, and `Check_MaximizedAttacks(pl, a, ass)` reads its
  two parameters in the opposite order from every other callback: the _value_ first, the _stat_ second.
  Both are kept; "fixing" either would silently change which feats an IWD2 character can take.
- **The level-up feigns the level it is granting.** When one of the four stats is the class-advancement
  stat (`IDLUCommon.Levels[ClassIndex]`), its required value drops by `LevelDiff` and is floored at zero
  (`:63–75`), which is how a feat that needs level 5 passes while the actor is still 4. The port writes
  the four values back into the scalars exactly as the Python does (the list aliasing upstream complains
  about at `:69` is not needed in JS either, but the shape is the same).
- **`GetBaseValue` grants what the class, race or kit already gives, and the bonuses do not stack** — the
  maximum wins (`:84–100`). `feats.2da` is transposed: its three intro columns put the class columns at
  `ClassIndex + 3` (base class) or `ClassColumn + 3` (kit), the race column is `racetext.SKILL_COLUMN`
  (skills.2da's is one _past_ it), and the kit column is looked up by the class/kit row name with
  `CLERIC_` shortened to `C_`. Upstream assigns that lookup to a **local** `KitColumn` (`:91`, no
  `global`), so the module global stays 0 and `OpenFeatsWindow`'s cleric-only column adjustment
  (`:260–265`) is dead code; the port keeps both halves and records it here rather than reviving it.
- **The five stars are drawn back-to-front.** The controls follow each other right-to-left while the
  `GUIPFC` frames fill left-to-right, so the loop counts `j` down from 4 and decides "this star exists"
  with `5 - j - 1 < MAX_LEVEL` (`:155–179`). A star for an existing level gets `LOCKED` and a `GUIPFC`
  frame (0 = taken, 1 = empty); a star past `MAX_LEVEL` is `DISABLED` and loses `PICTURE` while gaining
  `NO_IMAGE`. Note that nothing ever clears `NO_IMAGE` — the open blanks all five (`:305–307`) and the
  redraw only adds `PICTURE`, which is upstream's own sequence.
- **The pool is `featlvl["Level"]` + `featclas[Level - 1][ClassColumn]` per level, plus the race's
  `FEATBONUS` in chargen only** (`:272–275`). A pool of zero skips the window with `NextPress (0)` — no
  window, no save — before anything is built (`:277–280`).
- **Toughness is paid out before the spells window** (`:401–406`): `Feat 69` minus its base is the extra
  levels, three hit points each, written onto `IE_MAXHITPOINTS` and `IE_HITPOINTS` as base values. Feat
  69 is hardcoded upstream ("hp is tricky"), so it stays hardcoded here — this is game-script code, not
  shared engine code (rule 15).

**Seam fix (FA-8).** The first call to `CheckFeatCondition` with a callback name exposed that the
`feats` proxy resolved the module through the two-argument `resolveGUIScriptFunction`, which only reads
the flat (bg2) table. IWD2's `Feats` lives in its own directory, so every `Check_*` would have answered
"Callback failed" and silently disabled those feats. The lookup is now game-aware, and the resolved
function is called with the facade first, which is the shape every ported GUI-script module has.

`Skills.NextPress` now opens this window, and `boot.js` registers `Feats` in the IWD2 script map.
`Feats.NextPress`'s level-up tail (`Spells.SetupSpellsWindow`) is the remaining seam and logs that.

Pinned by `r1992-iwd2-feats.test.js` (30): `MAX_LEVEL`, the argument composition of `IsFeatUsable`
(including the callback limb and both feint cases), `GetBaseValue` in both modes and the kit column,
both windows' furniture, the two pools, the monk's evasion at the level-9 boundary, the zero-pool skip,
the three row states with their colours and buttons, the star frames and flags, the empty-pool sweep,
the scrollbar, the three presses, `BackPress`, `NextPress` in both modes (Toughness included), the four
missing-table reports, all seven callbacks, and the game-aware resolution that FA-8 was about.

## 2026-12-07 — the IWD2 spell step: one overloaded argument, three learn forms

`iwd2/Spells.py` (the level-up spell page) is a dispatcher, not a window: it wipes what chargen left
behind, hands the class its books through `IDLUCommon.LearnAnySpells`, and then either opens the picker
or moves on. Porting it (r1993) exposed three upstream shapes the port had not needed before.

- **`LearnPriestSpells`' third parameter is overloaded, and that is the law** (`Spellbook.py:749–768`).
  A classic game passes the cleric/druid **class flag** and the book is `IE_SPELL_TYPE_PRIEST`; IWD2
  passes the **book type** (`booktype = mask`) and zeroes the class mask, because IWD2's books are per
  book type. The port had treated it as a class flag on both games, which meant an IWD2 character's
  priest spells were looked up and learned into a book nothing reads (FA-9, `found-issues.md`). It is
  recorded rather than "cleaned up": collapsing the two meanings into a second parameter would have been
  a home-grown signature, and every future caller would have to remember the deviation.
- **`LearnPriestSpell` has three forms** (`:738–748`), not one: the classic plain `LearnSpell(pc, spell)`,
  IWD2 with the book type, and IWD2 domain spells with the book type _and_ the level (IWD2 cleric schools
  grant some spells at another level than `listspll` says). It is its own exported function now, so the
  forms are visible where they are chosen instead of hidden behind one call with a `-1`.
- **`listdomn` is indexed by the kit's absolute `classes.2da` row offset by the first cleric kit**
  (`GetLearnableDomainSpells`, `:562–588`). `GUICommonWindows.GetKitIndex` already answers the absolute
  row, so the offset is a subtraction, and a kit that cannot be resolved is upstream's "bailing out"
  print — logged here (rule 12) rather than reading column 0 and granting a stranger's domain.
- **`LearnAnySpells` sets the slots up for _both_ columns before the mage-skip** (`IDLUCommon.py:106–115`):
  `SetupSpellLevels` runs at `:112` and only then does `table == MageTable` continue. A class whose two
  columns name the same table therefore gets its slot table written twice and learns no priest spells —
  upstream's shape, kept, and pinned so a later "tidy-up" cannot quietly change the order.
- **The IWD2 picker stops at a logged gap.** `LUSpellSelection.OpenSpellsWindow` switches to a
  thirty-button `GUIREC:60` layout on IWD2 (`:77–80`), which is not ported yet. Rather than draw the
  classic `GUICG:7` window over an IWD2 spellbook — a wrong layout that would look like a bug in the
  game — the port logs the gap and returns. `GetMageSpells` says the same for its IWD2 hand-off. Both
  disappear when the layout lands.

Pinned by `r1993-iwd2-spells.test.js` (14): `UnsetupSpellLevels` (including the `MXSPLDRU` → `MXSPLPRS`
fallback), the domain walk's kit offset and its no-kit bail-out, `GetIWD2Spells` for a cleric and for a
wizard (excluded school, specialist school, usability), all three `LearnPriestSpell` forms, the IWD2
`LearnPriestSpells` branch (book type, already-known skip, level cap), `LearnAnySpells` (cleric book +
domain + the `sppr103` hack, the twin-column skip, the druid shapes plus `FEAT_EXTRA_SHAPESHIFTING`), and
`SetupSpellsWindow`'s three paths (chargen's domain wipe and `CharGen7`, the non-sorcerer `FinishLevelUp`,
the sorcerer picker). `boot.js` registers `iwd2/Spells`, and `Feats.NextPress` now opens it.

## 2026-12-07 — the arcane walk on IWD2 is the divine one, and a wrong window number

`Spellbook.GetMageSpells` (`:515–552`) has no IWD2 limb of its own: `:522–523` returns
`GetIWD2Spells(Kit, Usability, Level, baseClass)` outright, because IWD2 has no `spells.2da` list to walk.
The port had logged "the IWD2 spell picker is not ported yet; using the classic walk" and carried on with
`spells.2da` — a `WARNING` that named the gap but left the wrong data flowing. The hand-off is now real, and
it normalizes `GetIWD2Spells`' `[resref, type]` pairs into the same `{ref, spell, type}` records the classic
limb returns, so the picker reads one shape whichever game it runs on. `baseClass` is the fourth argument
upstream already had; the picker passes the class row (`IE_CLASS` in chargen, `LUClassID` on a level-up,
`:158–165`).

Also corrected: the deferral note in `OpenSpellsWindow` called the IWD2 level-up window `GUIREC:60`. It is
**`GUIREC:8`** (`:130`) with `ButtonCount` raised to 30 (`:77–80`) and its own control ids (`:131–134`). The
earlier number came from a misread of the button count as a window id; the note is fixed, and the committed
decision entry above keeps the old text rather than being rewritten (this log is append-only).

Pinned by `gui-spellbook.test.js` (a wizard and a cleric walk through `getMageSpells` on IWD2, and the
returned record still carries the whole spell).

## 2026-12-07 — the IWD2 picker is the same function with different numbers

`LUSpellSelection.py` never had a second picker: `OpenSpellsWindow` branches per game family, and r1995
removed the port's logged gap so it does the same. The IWD2 limb is four differences, and each one is
upstream's own line:

- **`ButtonCount = 30`** on a level-up (`:77–80`), a six-wide grid, and `RowIndex` steps six per page
  (`:665–681`). `EnhanceGUI` stays 0 on IWD2 (`:63–65`), so no scrollbar is created and no 25th button is
  added — the port's classic limb did both unconditionally until now.
- **The record sheet's ids**: done 33, description 30, points-left `0x10000022` (`:131–134`), against the
  classic 28/26/`0x10000018` and BG2:EE's 42/41.
- **`Class` is the level-up's own row** (`:158–165`): `LUClass` indexes `classes.2da` and its `CLASSID` is
  what `GetIWD2Spells` turns into a `listspll` column. The learn walk and the memorisation walk must use
  the same value — the second one did not (FA-11).
- **The book type is named on the learn call** (`:264`): `GemRB.LearnSpell` takes a _type_ and the binding
  shifts it into the actor's _mask_, so the port has to shift too (FA-10). It previously passed the type
  straight through, landing every IWD2 pick in book 0.

`CloseAndContinue` (`:307–325`) also differs: BG1 closes the picker and calls its own
`CharGenCommon.next()`, which the port has not ported, so that limb now logs the gap instead of pretending
`GUICG6` is the next page (the old stand-in was pinned by r1670 and its assertion was corrected). The
`UpdateScrollBar` arithmetic (`:225–244`) was re-derived from upstream's `ButtonCount`, not from the drawn
buttons: the EE/GUI 25th slot is not part of the count, which is why the level-up limb divides
`extra - 1` by five.

Pinned by `r1995-iwd2-picker.test.js` (6): the window and its ids, thirty buttons with no added furniture,
the class row indexing the walk, the shifted learn mask plus `FinishLevelUp`, IWD2's `CharGen7` on the
empty path, and a wizard chargen that learns, memorises and continues.

## 2026-12-07 — the party formation screen, and two port helpers it needed

`iwd2/SPPartyFormation.py` (r1996) is where IWD2's chargen ends: `CharGen9` hands over to it, and it is
the only place the six slots of a new party exist before `EnterGame`. Its laws are all UI wiring, plus two
details the port had never needed:

- **`SetFlags(IE_GUI_BUTTON_NORMAL, OP_SET)` is `setFlags(0, BitOp.SET)`.** `ButtonFlags` has no `NORMAL`
  member because NORMAL is the empty flag set, and `OP_SET` is `BitOp.SET` (0) — not `BitOp.OR` (2). The
  first draft of the port used `OR` and would have set "no flags" by OR-ing zeros, which happens to work
  for this one call and silently breaks the moment the mask is non-zero, so the constant is spelled out.
  Nothing else in the tree uses `NORMAL`, so nothing else had to change.
- **`GView.SetSize` landed as a helper** (`GUIClasses.py:112–116` → `GUIClasses.setSize`). The formation
  screen collapses its six authored labels with `Label.SetSize(0, 0)`, which is the `GetFrame`/`SetFrame`
  pair upstream exposes to Python, not a control method the port had. It sits next to `setPos` — the same
  helper, with the same shape.
- **`Done` is gated on portraits, not on characters** (`:62–67`, portrait read `:39`): a slot counts only when
  `GetPlayerPortrait` answers one, and `PartyIdx` 0 in `EnterGamePress` means "made here", so the equipping
  waits one tick (`SetTimedEvent(EquipBestWeapon, 1)`) for the characters to exist. `EquipWeapon()` goes
  through `ExecuteString` per member, which is upstream's script call, not a host convenience.
- **The review sheet is the record sheet**, not a copy: `ReviewPress` opens GUISP:8 and calls
  `GUIREC.DisplayGeneral` and `DisplaySkills` into its two panes. Reviewing and the record page therefore
  cannot drift apart.

Pinned by `r1996-iwd2-party-formation.test.js` (8): the empty and filled slot shapes with their `Slot`
bindings, the Done gate, the exit confirmation's three buttons, both exit tails, `CharGen`, the timed
equip plus the `PartyIdx` 1 contrast, and the review panes.

## 2026-12-07 — the first three chargen pages, and the two table laws they pin

`iwd2/Gender.py`, `iwd2/Race.py` and `iwd2/Alignment.py` (r1997) are the first three steps of IWD2's
`CharOverview` chain — GUICG 1/2/3, each a page of radio buttons that writes one stat. They are small,
but between them they carry the two table laws the rest of the chain will lean on:

- **`RACETEXT.ID` is the value, not the row.** `Race.SetVarAssoc("BaseRace", Races.GetValue(RaceName,
"ID", GTV_INT))` (`:36`) binds the button to the _game's_ race id, so the same press both writes the
  dictionary and (through `GetRaceRowName`) resolves back to the row; binding the loop index instead
  would look right on a table whose ids happen to start at 0 and break on every other one. The page also
  reads `DESCSTR` off the resolved row (`:63`) — one lookup, two uses.
- **`ALIGNMNT` is a class × alignment matrix.** `Alignment.OnLoad` disables all nine buttons and then
  re-enables exactly those whose column (named by `ALIGNS` column 4) is non-zero for the row named by
  `Classes.GetRowName(GetVar("Class") - 1)` (`:26–35`). Two things here are easy to get wrong: `Class`
  is a **row index** at that point in the chain (hence the `- 1`), and the dictionary value is **1-based**
  (`i + 1`), so `NextPress` subtracts one again before reading `ALIGNS` column 3 for the `IE_ALIGNMENT`
  value (`:76–77`). The page therefore has an off-by-one on both sides, by design.
- **Gender's two radio pairs share one variable.** GUICG:7/8 are the icon buttons and GUICG:2/3 the
  labelled ones; upstream binds all four to `Gender` 1/2 and gives both pairs the _same_ two press
  handlers (`:32–53`), so clicking either half moves the other. Reproducing only one pair would still
  look right in a screenshot — the law is the shared binding, and that is what the test asserts.

One port-side convention worth naming: the pages draw already-resolved text, so `Race`'s `SetText` of a
`NAME` cell becomes "resolve it if it is a number (a strref), otherwise use it as the label"
(`Race.setCellText`). Upstream hands the cell to `SetText`, which takes a strref integer, and the engine
resolves at draw time; the two agree on what is painted, which is the contract that matters.

Pinned by `r1997-iwd2-chargen-pages.test.js` (11): both radio pairs and the shared `Gender` binding, the
enable/Done gate, `IE_SEX`, both `Race` branches with `BaseRace`/`Race` and the `DESCSTR` lookup, the
`ALIGNMNT` matrix read for a paladin against a fighter, the 1-based `Alignment` binding and its
`IE_ALIGNMENT` round trip, and every back/next hand-off.

## 2026-12-07 — the subrace page, where `PURE_RACE` turned out to be a row name

`iwd2/SubRaces.py` (GUICG54, r1998) is the page `Race.py:68` hands over to, and reading it changed what
the previous round's race page is doing: in `SUBRACES.2DA`, `PURE_RACE` is **0 on a race without
subraces and the pure row's own name on one with them** — not a boolean, and not (as I had assumed while
porting `Race.py`) "the base race id". The page then builds each subrace's racetext row by string
concatenation, `{PURE}_{SUBRACE<n>}` (`:51`), so the elf's wild-elf button reads `RACETEXT.ELF_WILD`
for its `UPPERCASE` label, its `ID` (the value bound to `Race`) and its `DESCSTR`. `Race.py`'s
`!= 0` test works on both shapes, so nothing in `Race.js` had to change — but the r1997 test fixture did:
it had `ELF 1`, which no real table contains. It now carries the honest shape, and the branch is pinned
against a name rather than a flag.

Three details of the page are worth keeping:

- **An absent subrace keeps its button.** `SUBRACE<n>` == 0 disables the button, ORs in `NO_IMAGE` and
  clears its text (`:46–49`) instead of leaving the control out, so the page's layout is identical for a
  human and an elf. A port that skipped the missing buttons would look right only for the races whose
  subraces happen to fill slots 2–4.
- **`GetValue` on a cell the table does not have is 0.** The C++ returns an int, and the 2DA default
  marker `*` is that same "no value" case; the port's `tableGetValue` returns the marker string, so
  `SubRaces.cellInt` maps `*`/absent to 0 and leaves any real name (`WILD`) non-zero. Without it the
  empty case would take the subrace branch and build a racetext row named `ELF_*`.
- **The value bound to `Race` here is the row's `ID`**, not the row index — the same law as `Race.py`'s
  `BaseRace`, and the one `CharGen3` then splits into `IE_RACE` (`BaseRace`) and `IE_SUBRACE`
  (`Race`, low byte, or 0 when it equals the base). Back scraps both.

Pinned by `r1998-iwd2-subraces.test.js` (5): the pure plus named-subrace fill with its `{PURE}_{SUBRACE}`
rows and `Race` ids, the emptied-but-present absent subraces, the per-pick description, both back/next
tails, and the two refusals (missing `subraces.2da`, unknown base race) as named log lines.

## 2026-12-07 — the class page's two passes, and one helper for table cells

`iwd2/Class.py` (GUICG2, r1999) is the page behind the "Class" step, and it is the first chargen page
that is not a flat list: it makes **two passes over the same twelve buttons**. `SetupClassList`
(`:60–111`) fills them with the base classes (`classes.2da` `CLASS` column 0) that `clsrcreq` allows for
the race the player already picked, labels each from `ClassText.LOWER` and binds it to its **1-based row
index** in `Class`. Picking a class that has kits rewrites those buttons with that class's kit rows
(`CLASS` == the class's `CLASSID`, `:133–146`), which bind the same variable the same way — so `Class` is
a row index in both passes and only `NextPress` (`:172–181`) decides what it meant: a kit's `CLASS` is
already its base class' index, a base class pick is its own, and that value becomes `BaseClass` for
`iwd2/CharGen4.py` to split into `IE_CLASS` + `IE_KIT`.

Two laws of the page are easy to lose in a port that only looks right:

- **Done means "no kit is owed" only in the first pass.** A class whose `CLASSID` some row names as its
  `CLASS` has subclasses (`:28–36`), and Done stays disabled until a kit is picked (`:38–41`, `:120`);
  a class without subclasses unlocks Done on the press (`:39`). The second pass' back button
  (`BackPress2`) therefore has to rebuild the whole list, and it lands back in `AdjustTextArea` with the
  kit still chosen — a kit's `CLASSID` names nothing, so Done comes back **enabled**. That looks like a
  bug and is not: it is the same two lines running on a different value.
- **`CLSREQ` is keyed by row names on both axes.** `clsrcreq` is indexed `[class name][race name]`, not
  by ids, and it is read with `GTV_INT` (`:83`) because the cell is compared (`Allowed == 0`), never
  displayed. The same is true of the `CLASS`/`CLASSID` pair: an int read, so the port asks for one
  explicitly instead of letting a textual cell through as `"*"`.

The duplication that three pages had grown (Race, SubRaces and now Class each resolved a 2DA cell into a
control label) collapsed into one port-addition helper, `GUIClasses.setCellText` — a numeric cell is a
strref and is looked up, a textual one (a `NAME`/`LOWER` label, or 2DA's `*`) is used as it is. Upstream
hands the cell to `SetText` and resolves at draw time; the port draws resolved text, and this is the one
place that decides which is which.

Pinned by `r1999-iwd2-class.test.js` (8): the base-class pass with its `clsrcreq` gate (a paladin keeps
its label and stays shut for an elf), the kit rewrite with its row-index bindings, the kit-less class
unlocking Done, `ClassPress2`/`BackPress2`, `BaseClass` for a kit against a base class, the Back tail
that zeroes `IE_CLASS`/`IE_KIT`, and the two refusals as named log lines.

## 2026-12-07 — the colour page, and three functions that were living in the wrong file

`iwd2/Appearance.py` (GUICG13, r2000) is 46 lines and almost all hand-off, but porting it turned up
three placement problems that would have turned into divergent copies:

- **`ColorStatsFromPortrait` / `ColorStatsFromEETables` were in `GUICG13.js`.** They are `PaperDoll.py`
  functions (`:19–63`) and the IWD2 colour page needs the first one, so `GUICG13.js` was on its way to
  becoming the home of a shared colour law. Both moved to `PaperDoll.js`, `GUICG13.js` now imports
  `colorStatsFromPortrait`, and its tests stayed green (they never named the function directly — which is
  exactly why the wrong home survived this long).
- **`FindPortraitTableRowName` was not ported at all** (`GUIPortraitCommon.py:155–160`). The page needs
  the row _name_, not the index `FindPortraitRow` answers, plus the gender fallback: if the row the
  portrait file lands on is the wrong gender, the first row of the wanted one is used. It now sits next
  to `FindPortraitRow` in `GUIPortraitCommon.js`, and a test pins the fallback (a male portrait name with
  a female character reads the female row's colours).
- **`PaperDoll.StanceAnim = "G11"` is an import-time assignment upstream** (`Appearance.py:16`) because
  GemRB loads a GUI script when it runs it. The port imports every GUI module once at boot, so the same
  line at module scope would change the paperdoll of _every_ game — BG2's included. It is therefore set
  at `OnLoad` (the moment this page appears) with the reason in the file header and in the test
  (`getStanceAnim()` is `"G11"` after the page loads). This is a load-order deviation forced by the
  port's eager imports, not a change of behaviour.

Two smaller findings worth recording: `colorStatsFromPortrait` spreads its fixed colours over **all four
bytes** (`0x17` → `0x17171717`), which is easy to get wrong in an expectation and was — the first draft
of the test asserted `0x171717`; and only Done writes the colours (`NextPress` → `SaveStats`), so Back
must leave the actor untouched, which the test asserts by checking nothing was written at all.

Pinned by `r2000-iwd2-appearance.test.js` (5): the portrait row's colour set (including the three fixed
bands), the gender fallback, Done writing all seven stats and advancing to `CSound`, Back leaving them
alone and returning to `CharGen7`, and the missing `pictures.2da` refusal as a named log line.

## 2026-12-07 — the import page: a page that makes a character instead of editing one

`iwd2/ImportFile.py` (GUICG20, r2001) is the only chargen page that does not edit a character — it
**creates** one. `CharOverview`'s Import button records `NextScript` in a token and switches to this
page (`CharOverview.py:292–295`), which keeps the overview frame open behind it with three of its
buttons disabled (`ImportFile.py:44–47`); picking an entry from the `CHR_EXPORTS` list calls
`CreatePlayer(name, slot | 0x8000, 1)`. The high bit is GemRB's "this is a PC being created" flag
(`GUIScript.cpp:5305–5345`, ported as `createPlayer` in r1590), and it is what makes the created
creature land in the chargen slot rather than beside it. Only after that call do the portraits exist,
so `SelectFile` copies them into `CHARNAME`/`SmallPortrait`/`LargePortrait` and only then unlocks Done.

Three things the port keeps rather than tidies:

- **Done and Cancel are both two-window closes.** `DonePress` closes the page and the frame and sets
  `ImportedChar` (`:66`) before handing to `CharGen7`; `CancelPress` closes the same two and returns to
  `GetToken("NextScript")` (`:75`). Closing only one of the two leaves the overview frame up with its
  buttons disabled — a dead end — so the test asserts both counters.
- **Upstream's own comment says the hand-off is fuzzy** (`:60–65`): the character is a complete object
  while chargen has no object of its own. The port keeps the behaviour and the note, and does not invent
  a stat-merge that upstream explicitly declined to write.
- **The list is `CHR_EXPORTS`, wired through `ControlAction.Select`.** `TextArea::Action::Select` is
  `ACTION_CUSTOM(0)` (`TextArea.h:220`), which is why `OnSelect` maps to the same numeric key as
  `CustomAction` — the port spells the constant `ControlAction.Select` so the page reads like upstream.

Pinned by `r2001-iwd2-import-file.test.js` (5): the two windows with the frame's three buttons dark and
Done shut, the selection's `0x8000` call with its three tokens and the portrait, Done's flag plus
`CharGen7`, Cancel's return through the token, and the two refusals (missing frame, missing list) as
named log lines.

## 2026-12-07 — the voice-set page: two sources of order, and selecting is playing

`iwd2/CSound.py` (GUICG19, r2002) is the only chargen page whose content is not a table: the list is the
`CHR_SOUNDS` resource directory (`:41`), and the page never reads a table for it. What the table
supplies is something else entirely — `CHARSND.2DA`'s **row order** is the order the previews speak
(`:24–25`), so `VerbalConstants` is the row _names_ in table order and `SoundIndex` walks them. Two
sources of order for one list is exactly the kind of thing a port can flatten without noticing: the list
order only decides what the player sees, the table order decides what is heard.

Three more laws the round pinned:

- **Selecting is playing.** `SelectSound` is `PlayPress` (`:70–72`), so a list click writes the voice set
  with `SetPlayerSound(Slot, choice)` and speaks the next constant immediately. There is no separate
  confirm step, and no separate "current selection" to keep.
- **The default entry is gendered**: `Sound` = 0 for a female character and 21 for anyone else
  (`:42–45`), set _before_ `SetVarAssoc("Sound", 0)` binds the list — so the dictionary value and the
  list's own association disagree on purpose for a male character, and the press handlers read the list.
- **The cursor wraps at the table's size** (`:87–92`). That wrap is also the page's only loop bound: the
  index is never more than the row count, which is what rule 21 asks for instead of an arbitrary cap.

Roadmap note: `Autodetect` is the last non-overlay script and it is **not** a page — it is
`AutodetectCommon.CheckFiles` over `os.listdir` of the game path plus `GemRB.AddGameTypeHint`, and the
port has neither the directory-listing seam on the facade nor the hint global. That deserves its own
round with the filesystem seam rather than a page-shaped shortcut.

Pinned by `r2002-iwd2-csound.test.js` (6): the table-ordered constants with the female and male defaults,
Play's `SetPlayerSound` plus the advancing constant, selecting doing the same, the wrapping cursor, both
back/next tails, and the two refusals as named log lines.

## 2026-12-07 — the load window: the row index lives in the button, and the list is `mpsave`

`iwd2/GUILOAD.py` (GUILOAD 0/1, r2003) is the first page ported here that reaches into the save system
rather than a 2DA, and its shape is decided by two upstream choices:

- **The row index travels in the button.** Each of the five rows gets `SetValue(i)` on its Load and its
  Delete button (`:36`, `:42`) and the handler reads `btn.Value` (`:112`, `:145`) instead of closing over
  the loop variable. That is also why the delete confirmation copies the _sender's_ value onto its own
  Delete button (`:174`): the confirmation knows nothing but the offset, and it must survive the page
  being redrawn underneath it. The port keeps the argument-passing shape (`loadGamePress(svc, btn)`),
  which is what `Control::PerformAction` gives every handler anyway (`h(this)`,
  `core/GUI/Control.js:320`).
- **The save directory is fixed before anything is read.** `SetToken("SaveDir", "mpsave")` (`:23`) runs
  before `GetSaveGames()`, and IWD2 has no campaign chooser to change it — so the same `mpsave` the
  party-formation page enters the game with is the one the load window lists.

The redraw (`:68–107`) is one loop over five rows and a nested one over `min(6, MAX_PARTY_SIZE)`
portraits; everything it paints comes off `SaveGame`'s own accessors (`core/SaveGame.js:49–95`:
`getSaveID`, `getName`, `getDate`, `getGameDate`, `getPortrait`, `getPreview`), so the page has no save
knowledge of its own. Two refusals were added on the port side and logged (rule 12) where upstream would
have thrown an `IndexError` past the end of the list: a Load or Delete whose row no longer exists.

Quick load lives in the same file and has the quirk worth naming: the quick save is `GetSaveID() == 1`,
**except in the expansions, where it is simply the second entry** (`:127`) — so the walk breaks on the
first match of either rule rather than sorting.

One vestigial upstream global, `TextAreaControl` (`:16`), is never assigned in this file; the port
omits it rather than carrying dead state.

Pinned by `r2003-iwd2-guiload.test.js` (7): the five rows with their values and locked previews, the
redraw's filled and empty rows, Load's `TopIndex + value`, the delete flow through the confirmation with
its stepped top index, the confirmation's own wiring and modal shadow, quick load's three cases, and the
two out-of-range refusals as named log lines.

## 2026-12-07 — `GameType=auto` runs the real autodetect, and the mount root gets its own listing

Until now `detectGameType` (`core/Resources/game-sources.js`) guessed: `engine.lua` next to the data
meant EE, everything else meant classic BG2. GemRB has a mechanism for exactly this moment, when the
game type is not configured yet and no game data has been imported: `GUIScript::Autodetect`
(`GUIScript.cpp:13256–13283`) walks every directory under `GUIScriptsPath/GUIScripts`, executes each
one's `Autodetect.py` (`:13260–13268`), and then reads the weighted hint the modules left behind
(`:13271–13279`). It is a _file-probing_ mechanism, not a data one — which is why it can run before
`GameData` exists. **r2004 ports it**: `GUIScripts/AutodetectCommon.js` (the dictionary and
`CheckFiles`, `AutodetectCommon.py:9–34`), `GUIScripts/Autodetect.js` (BG2's five files → hint 90, plus
the two demo TTFs that set `BG2Demo`, `bg2/Autodetect.py:9–29`), `GUIScripts/iwd2/Autodetect.js` (IWD2's
eight files → hint 100, `iwd2/Autodetect.py:9–24`), and `autodetectGameType` in the GUIScript plugin
(the walk, `:13256–13283`), with `AddGameTypeHint`/`getGameTypeHint` as the hint itself
(`:12654–12655`, `:12679–12681`).

Four decisions inside that, three of them the port's own:

- **The mount root needs a listing the port did not have.** `AutodetectCommon.py:12–19` is
  `os.listdir(GamePath)` plus, if a `DATA` entry is present, `os.listdir(GamePath/data)` — the whole
  point being that these are _loose files that no importer has opened yet_. The VFS's
  `DirectoryIterator` (`VFS.cpp:655–774`) cannot do it for the usual GamePath, which is the mount root:
  `DirExists("")` answers false before the host is ever asked (`VFS.cpp:196–197` keeps that), so the
  iterator is empty and every probe would fail at boot. Rather than weaken `DirExists` (which many
  callers rely on) the port adds one seam, `listDirectory(path)` in `core/System/VFS.js`: the host's
  `listSync` names, `[]` and a WARNING when there is no host filesystem or the listing throws, which
  is `os.listdir`'s shape minus the exception. `DirectoryIterator` still governs every path that has a
  name; nothing else routes through the seam.
- **The dictionary is built by an explicit call, not at import.** Upstream reads
  `GetSystemVariable(SV_GAMEPATH)` and fills `fdict` when the module is first imported, and the module
  is imported once. The port imports every GUI module once at boot with no game path in hand, so
  `loadFileDict(gamePath)` takes it and the detector calls it; `resetAutodetectCommon()` exists for
  test isolation only. Same contents (`START.CHU` and `KITLIST.2DA` are one set, the `data` directory
  itself never an entry), same answers.
- **The walk is a registry, not a directory scan.** Upstream lists `GUIScripts/*/` on disk and executes
  what it finds. The port has no script files to list — it has modules — so `boot.js` holds
  `AUTODETECT_MODULES = { bg2, iwd2 }` and the runner walks that. This is safe _because of_
  `AddGameTypeHint`'s rule (`:12679–12681`): only a strictly heavier weight replaces the hint, so the
  result is the maximum over the modules that ran and cannot depend on their order. The honest gap is
  the modules that do not exist yet: `bg1`, `iwd`, `how`, `pst` and `demo` have no ported
  `Autodetect`, so their data would find no hint here — they are Phase 9 games (BG1 pack) and PST
  (Phase 8), and each gets its registry entry with its module.
- **`auto` with no hint falls back instead of failing.** Upstream's `Autodetect` returns false and
  `GameType` stays unset, after which the first `GUIScripts/<game>/…` lookup fails and the boot with it
  (`:13279` logs "Failed to detect game type."). The port logs the same ERROR, names the deviation, and
  then still answers with the old `engine.lua` heuristic so a boot can proceed — a deliberate host-side
  kindness, recorded here because it is a deviation from a mechanism, not a convenience in one. When
  every targeted game has its module the fallback becomes unreachable and gets deleted.

The demo flag follows the same shape: `GemRB.BG2Demo` (`bg2/Autodetect.py:20–29`) is `isBg2Demo()` here,
and `boot.js` asks it instead of probing `benevent.ttf` inline for the chargen path — one mechanism, one
place. Pinned by `r2004-gametype-autodetect.test.js` (7): the dictionary over a real tree (root, the
`data` descent, upper-casing, `data` itself excluded), `CheckFiles`' listing-then-`HasResource` order
with `Silent=True`, BG2's five files and the demo pair, IWD2's eight and `SUBRACES.2DA`, the
heaviest-hint-wins and tie-keeps-first rule, the runner's two announcements and its failure line, and
`detectGameType`'s three cases (explicit type untouched, hint wins, no-hint fallback named).

## 2026-12-07 — IWD2 keeps its own world overlay, and its plot death is a strref away

Upstream ships `GUIScripts/GUIWORLD.py` for BG2/PST and a _separate_ `GUIScripts/iwd2/GUIWORLD.py`;
they share function names and little else. **r2005 ports IWD2's copy** as
`GUIScripts/iwd2/GUIWORLD.js` and registers it under `GAME_SCRIPT_MODULES.iwd2.GUIWORLD`, so every
`RunFunction("GUIWORLD", …)` the core makes (`Interface.cpp:1934–1954`, `DialogHandler.cpp:167`,
`Game.cpp:1660`, `Actor.cpp:5746–5749`, `FXOpcodes.cpp:1507–1509, 4346–4349`) resolves to the IWD2
body when the mount is IWD2 — the same `sys.path`-order trick the port already uses for `QuitGame`,
`Game`, `Start` and the rest.

The differences are all structural, which is why a branch in the shared file would have been wrong
(rule 15):

- **The pack places the continue button.** IWD2 calls `LoadWindow(9, pack, WINDOW_BOTTOM|WINDOW_HCENTER)`
  (`iwd2/GUIWORLD.py:23`) and does nothing else; the shared file loads it unpositioned and then moves it
  under `MSGWIN` (`GUIWORLD.py:32–42`). The port passes the position flags through and never touches the
  frame.
- **`DialogStarted` sizes the pane, it does not close the top window.** IWD2 omits the shared
  `CloseTopWindow()` and instead calls `MessageWindow.UpdateControlStatus()` after setting `GS_DIALOG`
  (`iwd2/GUIWORLD.py:28–39`), which is what grows the message pane to `LARGEDIALOG`. Because the port's
  `MessageWindow.updateControlStatus` is the bound pane handler, the effect is observable: the same
  facade that leaves `controlStatus` at `GS_DIALOG` under the shared module reaches
  `GS.LARGEDIALOG | GS.DIALOG` under IWD2's — that pair is the pin.
- **No demo, no tooltip suppression, no focus hand-off.** The two openers use strrefs 9371/9372
  unconditionally (the shared file swaps in 67/66 for the GemRB demo and sets
  `IE_GUI_BUTTON_NO_TOOLTIP`), and `NextDialogState` does not push focus to `MSGWIN`. Ported as
  written, with the demo case pinned as a contrast against the shared module.
- **Two death entries, one window.** IWD2 has `DeathWindow` (reason 16498) _and_ `DeathWindowPlot`
  (reason 32848, a plot-critical creature died). Both change the music instead of playing the death
  movie, hide the GUI, store the reason in `QuitGame1`, and schedule `DeathWindowEnd` ten ticks out;
  `DeathWindowEnd` reads the variable back (`:103`) instead of hardcoding 16498 as the shared file does.
  This matters beyond IWD2: `Actor.cpp:5746–5749` and the two wipe checks in FXOpcodes call
  `DeathWindowPlot` **on every game**, so on BG2 it is a no-op — upstream `RunFunction(..., false)` is
  silent about it (`GUIScript.cpp:13424–13430` only logs when `report_error`), and the port's existing
  named-miss log for a missing GUI function is the rule-12 addition there, not a new behaviour.
- **`DeathWindowEnd` loads window 17 with no position flags** (`:100`), where the shared file passes
  `WINDOW_BOTTOM|WINDOW_HCENTER` (`GUIWORLD.py:119–122`) — IWD2's CHU carries its own geometry.

Three functions are the shared ones verbatim (`CloseContinueWindow`, `QuitPress`, `LoadPress`, whose
upstream copies differ only in whitespace) and are imported rather than duplicated — including the
port's `returnToStart`/`openLoadWindow` host seams, which keep working the same on both games. The one
place the port adds a refusal is `DialogEnded`: IWD2 indexes `ContinueWindow` without checking, so a
close without an open button would raise `AttributeError` after the action-bar refresh; the port names
it and keeps the refresh (rule 12).

Pinned by `r2005-iwd2-guiworld.test.js` (9): the resolver picking IWD2's module for `iwd2` and the
shared one for `bg2`/`how`, the position flags and the untouched frame against the shared move, the
`GS_DIALOG` pane sizing with the shared module as the contrast, no top-window close, the two strrefs
against the shared demo pair, `DialogChoose` from `DialogOption` with the window left open, both death
entries' `QuitGame1` values, the modal death window with its Load/Quit pair and the three shared
functions, and `DialogEnded`'s named refusal.

## 2026-12-07 — IWD2's journal is the chapter diary, and its day is spelled differently

bg2's journal (`GUIScripts/bg2/GUIJRNL.py`, 279 lines) has four section radios, a date/name sort
toggle and a user-note editor with a delete confirmation. **IWD2's has none of that** — 102 lines that
paint one chapter at a time — and where the two files do the same thing they disagree on a token name.
**r2006 ports IWD2's copy** as `GUIScripts/iwd2/GUIJRNL.js` under `GAME_SCRIPT_MODULES.iwd2.GUIJRNL`,
so the journal the player opens in an IWD2 game is IWD2's script, not bg2's.

What the port had to keep straight:

- **`GAMEDAY`, not `GAMEDAYS`.** Both files stamp the date from `YEARS` (`STARTTIME // 4500`,
  `STARTYEAR`) and publish `HOUR`, `YEAR` and the `DAYANDMONTH` variable identically, but IWD2 writes
  the day count into `GAMEDAY` (`iwd2/GUIJRNL.py:70`) while bg2 writes `GAMEDAYS`
  (`GUIJRNL.py:112` — the shared port's `getGameTime` says so in a comment). The 15980 format string is
  a game-data string, so the token name is the whole contract; a cross-wired name prints an empty date
  with no error anywhere. The pin asserts `GAMEDAY` is written and `GAMEDAYS` is not.
- **The title is composed, not a strref.** `Window.GetControl(5).SetText("[color=FFFF00]" +
GetString(16202+Chapter) + "[/color]")` (`:52`) — bg2's uses `SetText(15873)` and lets the chapter
  number come from the `CurrentChapter` token inside that string. Both are ported as written; neither
  is generalised into the other.
- **One repaint per entry.** `Text.SetText(JournalText)` sits _inside_ the accumulate loop (`:76`), so
  a five-entry chapter repaints five times with a growing string. It is redundant work, and it is what
  upstream does; the port keeps the call where upstream indents it and the pin counts the repaints
  (two entries → two `setText` calls, the first carrying only the first entry).
- **No alias, no state that the file does not have.** The module global is `JournalWindow` (kept, for
  the two arrows), and there is no `AddAlias("WIN_JRNL")`, because nothing in IWD2's file reads the
  journal by name — only bg2's `ToggleOrderWindow` does. `Chapter` is clamped by
  `GetGameVar("chapter")` on the way forward (`:94–95`) and by zero on the way back (`:84–85`); the
  commented-out `GetJournalSize(Chapter+1)` test above the forward check is dead upstream and stays dead.
- **The top-window pair is the shared one.** `ToggleJournalWindow` / `OpenJournalWindow` are
  `CreateTopWinLoader(2, "GUIJRNL", ToggleWindow|OpenWindowOnce, InitJournalWindow, None, True)`
  (`:78–79`) — identical arguments to bg2's, with IWD2's initer. The port wires it through the same
  `createTopWinLoader` helper, so the pause bookkeeping and the `WIN_TOP` focus gate are shared code
  (already pinned by `r1879-topwindow-lifecycle.test.js`), not a second implementation.

Two refusals were added where upstream would raise or silently do nothing: a missing `YEARS` table is
an ERROR line before the seed maths (the maths then reads 0), and a press with no window logs
"no journal window" instead of throwing on `JournalWindow.GetControl` (rule 12). A missing table for a
non-BG2 game is a real risk here, because `YEARS` ships per game.

Pinned by `r2006-iwd2-guijrnl.test.js` (6): the resolver for `iwd2`/`bg2`/`bg2ee`, `InitJournalWindow`'s
seed + event proxy + two global hotkeys + first paint from the game's chapter, the `GAMEDAY`/`HOUR`/
`YEAR`/`DAYANDMONTH` stamps with the year roll at day 366, the in-loop repaint counts, the null-entry
skip, both arrows' clamps, and the two named refusals.

## 2026-12-07 — IWD2 builds its own HUD; the pane swap waits for the scripting-id half of AddSubview

Every other GUI file this port has taken from `GUIScripts/iwd2/` differs from its bg2 twin in
details. `iwd2/MessageWindow.py` differs in _architecture_: it takes no window from the host, it
loads the entire bottom HUD — the options pane (which carries the small message area), the portrait
pane stacked above it, and a separate hidden window carrying the large message area
(`iwd2/MessageWindow.py:17–65`) — and its `UpdateControlStatus` (`:67–140`) never resizes a pane. It
**swaps the two text areas between the windows** when a dialogue starts, and fills the speaker's
portrait into the large window while it is up.

**r2007 ports the first half** — `GUIScripts/iwd2/MessageWindow.js` with `onLoad` and the flag half of
`updateControlStatus` — and stops, on purpose, before the swap:

- The three loads, the seven aliases and the cheat-field removal are ported as written, including
  `OptionsWindow.AddAlias("MSGWIN")` (`:27`), which is the whole trick: the options pane _is_ the
  small message window, so `GetView("MSGWIN")` in `updateControlStatus` returns it.
- The portrait pane is `PortraitWindow.OpenPortraitWindow(0, WINDOW_BOTTOM|WINDOW_HCENTER)` (`:43`),
  whose `needcontrols = 0` selects **window 1** of the pack (`PortraitWindow.py:255–260`; window 26
  only for HOW with controls). The port's portrait module splits load from bind, so this file loads
  window 1 and calls `bindPortraitWindow(act, svc, 0)` with the same flag.
- `UpdateControlStatus` reads `GetGUIFlags()` once and keeps the size and the dialog flag apart
  (`:70–73`); a dialogue forces `GS_LARGEDIALOG` and shows the large window (`:78–84`), otherwise the
  large window hides. `MTASize` short-circuits an unchanged size (`:101–102`).
- **The swap is parked, and says so.** `:104–139` does
  `smallMW.RemoveSubview(smallMTA)`, `largeMW.AddSubview(smallMTA, None, largeID)` and
  `AddAlias(..., True)` in both directions. The port has every primitive, but upstream's `AddSubview`
  _replaces_ the view's scripting ref with the new id, while `registerScriptableControl` adds a second
  ref — the engine then refuses it (`Alias Control 1 refused: id already taken in that group`) and the
  alias keeps pointing at the old window. A standalone probe of the four-step swap
  (`grb-tmp/r2007-swap-probe.mjs`) reproduces exactly that, so the slice ends with a named ERROR line
  instead of half-moving views. Slice 2 is: port the id half of `View_AddSubview` (remove-then-add, as
  `View::AddSubview` does), then the swap, the inventory `MsgSys` overlay (`:86–99`) and the
  portrait-button tail (`:124–138`).
- **The module is not registered yet**, and that is deliberate: `GAME_SCRIPT_MODULES.iwd2.MessageWindow`
  would replace the working shared binder with a file whose half of `UpdateControlStatus` is missing,
  so an IWD2 mount keeps bg2's pane until slice 2 lands. The pin asserts the registry still resolves
  the shared module, so registering early would fail loudly.

Two smaller notes. `UpdateControlStatus` reaches the engine through the global `GemRB` module upstream
and takes no arguments, while the port's dispatcher calls name-resolved functions without a facade —
so the services are bound by `onLoad` into a module global, the same shape the shared
`bindMessageWindow` uses. And `resetIwd2MessageWindow()` also drops the scripting aliases `onLoad`
installed (they are process-global by design), because two HUDs in one process would otherwise find
each other's windows by name; that is test-isolation scaffolding, marked as such.

Pinned by `r2007-iwd2-messagewindow.test.js` (4): the three loads with their position flags, the
aliases and the ids they carry, the cheat field's removal and the scrollbar's resize flags, the
portrait pane's frame shift, the dialog flag's effect on the large window in both directions, the
named swap gap, the unbound refusal, and the "not registered yet" switch.

## 2026-12-07 — `View_AddSubview` takes the id, so a control can change windows

IWD2's HUD moves a control from one window to another and passes the _new_ scripting id with it:
`largeMW.AddSubview(smallMTA, None, largeID)` (`iwd2/MessageWindow.py:116`, mirrored at `:120`). That
id is upstream's optional third argument to `View_AddSubview` (`GUIScript.cpp:1009–1085`), and the
port ignored it — the binding took `(superView, subView, sibling)` only. **r2008 adds it.**

What upstream does with it (`GUIScript.cpp:1045–1066`): after `AddSubviewInFrontOfView`, a control with
an id gets `RegisterScriptableControl(subView, id)` — a **new** ref under the given id, while the old
ref stays registered (it lives in the previous window's group, and Python objects may still hold it).
The port cannot keep that twin: `registerScriptableControl` → `assignScriptingRef` refuses an id that
is already taken in the target group (`View.js:986–989`), and in a process whose windows are not
registered as scripting windows (`registerScriptableWindow`) both refs land in the same generic
`control` group, so the new one is refused outright — the alias then keeps pointing at the old window
and the HUD would half-swap. The probe under `grb-tmp/r2007-swap-probe.mjs` shows exactly that
(`Alias Control 1 refused: id already taken in that group`).

So the port **replaces** the ref: `registerScriptableControl(subView, id, subView.firstScriptingRef())`
— one ref per view, carrying the new id in the new group. Recorded as a deviation with its reason: the
port has no scripting objects that outlive the move, a stale ref has no reader, and the refusal it
causes is worse than the missing twin. This is `View.cpp:894–912`'s `ReplaceScriptingRef`, which the
C++ side already has for the `__DEL__` branch of the same binding.

With that, IWD2's HUD body is finished and pinned: the pane swap in both directions, the inventory
`MsgSys` overlay (`createTextArea(0x0fff0000, x+3, y+3, w, h, "NORMAL")`, its whitish colour, the
`msgta` background and the main area hidden behind it), and the dialogue portrait tail (locked button,
`NO_IMAGE` when nobody is talking, else the speaker's sprite). Two things are deliberately _not_ done:
the module is still not in `GAME_SCRIPT_MODULES.iwd2` — the host builds the bottom HUD through the
shared binder, and wiring is a host change, not a port one — and the pin asserts that switch, so
flipping it is a deliberate act next round rather than a silent one.

Pinned by `r2007-iwd2-messagewindow.test.js` (5, up from 4): the three loads and their aliases, the
dialog-flag visibility pair, the swap with both areas found in their new windows and the portrait
button locked, the no-op on an unchanged size, the scroll-to-bottom on leaving a dialogue, the
inventory overlay (one created area, `MsgSys` 1 aliased, the main area hidden, `MTASize` untouched by
that branch), the unbound refusal and the still-shared registry.

## 2026-12-07 — the `View_AddSubview` id, pinned at the binding

r2008 changed the binding to honour upstream's optional id; r2009 pins it where the law lives
instead of only through IWD2's HUD. Four cases in `r2009-view-addsubview-id.test.js`:

- **no id** (`GUIScript.cpp:1045–1053`): the view moves and keeps the ref it had — same object, same
  `controlId`, still reachable by name;
- **with an id** (`:1054–1066`): the move happens, the view answers to the new id, one ref carries it,
  the old id no longer reaches the moved view, and no alias-refusal line appears — the refusal is what
  the previous "add a second ref" shape produced, so its absence is the pin for the replace decision
  r2008 recorded;
- **`-1`** (`:1016–1018`): upstream's sentinel for "no id" changes nothing;
- **a missing view**: the named refusal every binding gives (rule 12).

Two facts about the engine worth writing down, because both cost time to find and neither is obvious
from the names: a `Window` parents its controls through `window`/`controls`, not through
`subViews` — `subViews` is the draw list, which for a window holds its content view; and the
scripting registry (`ScriptEngine.GUIDict`) is process-global, so a test that moves views by name
must clear it per case or a previous case's ref answers `GetControl`.

## 2026-12-07 — IWD2's inventory starts with a transposition table

`iwd2/GUIINV.py` opens with a puzzle worth stating before any code: the game's five ground-item
buttons are authored **transposed**, with one outlier, and the real order hides in the CHU's `Cycle`
field (`:26–31`). The table is `68→68, 69→70, 70→72, 71→69, 72→71, 81→81`; control 66 is the ground
scrollbar and 81 is its own slot. **r2010 ports slice 1** of the file — that table with a
`horizontalSlot(id)` lookup, the IWD2 paperdoll stance, `ChangeWeaponPressed` and the quick-slot law —
and leaves the window itself for the following slices.

Two decisions inside the small slice:

- **`PaperDoll.StanceAnim = "G11"` is a call, not an import side effect.** Upstream assigns the module
  global when `GUIINV.py` is imported (`:23`), and every later `GetActorPaperDoll` appends it. The port
  imports every GUI module once at boot, before a game type exists, so assigning at import would put
  IWD2's stance on a BG2 paperdoll. `applyInventoryStance()` sets it, the value is the same constant,
  and the window slice calls it when an IWD2 mount opens — the same pattern `Appearance` (r2000) uses
  for its stance.
- **The quick-slot state is painted twice, on purpose.** `UpdateInventoryWindow` writes
  `SetVar("Equipped", Equipped)` and calls `SetVarAssoc("Equipped", i)` on the four radios
  (`:150–156`), and _then_ loops again to `SetState` exactly one of them (`:157–161`) — upstream's own
  comment calls the radios "eeh, radio buttons" because the association alone does not settle their
  visual state after the variable is rewritten. The port keeps both loops and pins both: the variable
  write, each binding's `varName`/`value`, and the single `SELECTED` on row `Equipped` with the other
  three merely `ENABLED`. Collapsing the loops would look correct and would leave the previously
  selected radio lit.

The two refusals are the port's (rule 12): `ChangeWeaponPressed` with no selected PC names it instead
of throwing on the actor, and a missing radio in 109–112 is logged per control and skipped, where
upstream would raise `AttributeError` and lose the rest of the loop.

Pinned by `r2010-iwd2-guiinv-slice1.test.js` (5): the table cell by cell plus the two non-slots, the
stance, the `-1` weapon change with its refusal, the quick-slot write/bind/paint triple, and the
missing-radio refusal.

## 2026-12-07 — reading the call graph before the next inventory slice

No code this round: the reading that decides the next one. `iwd2/GUIINV.py`'s `RefreshInventoryWindow`
(`:172–265`) looks like straight-line label painting, but its ground-slot loop installs three shared
callbacks per button — `InventoryCommon.OnDragItemGround` and, on right/shift/double press,
`OpenGroundItemInfoWindow`/`OpenGroundItemAmountWindow` (`:238–250`). Of those, `OnDragItemGround` and
the amount window are ported (`InventoryCommon.js:601` `openItemAmountWindow`); **the info window is
not** — it is `DisplayItem` (`InventoryCommon.py:369–381`), which is `UpdateItemDisplay`
(`:383–470`), the item-description window with its own seven strrefs, per-itemtype layout and
identification state.

So the remaining inventory work is not "three more scenes of the same window": it is one shared seam
first. The plan's slice order is rewritten accordingly — item-description window, then
`InitInventoryWindow`, then `RefreshInventoryWindow` — because porting the refresh first would mean
either calling a function that does not exist or writing a throwaway description pane that the real
`DisplayItem` would then replace, which is exactly the "port a stand-in, then delete it" churn rule 13
tells us to avoid. Slice 1's `horizontalSlot` lookup and `applyInventoryStance` are the pieces the
init slice will consume.

## 2026-12-07 — the description window is six helpers, and five of them are missing

r2011 said the item-description window was the next slice. Reading its body before writing it (`r2012`)
says it is a cluster. The text half is already done — `getItemDescription` and its three IWD2 usability
helpers were ported with the shared file (`InventoryCommon.js:744,768,809,855`) — so the remaining code
is `DisplayItem` (`InventoryCommon.py:369–381`) plus `UpdateItemDisplay` (`:383–520`). The second one
installs six actions on its buttons, and the port has exactly one of them:

| action                                               | upstream | port        |
| ---------------------------------------------------- | -------- | ----------- |
| `ReadItemWindow`                                     | `:897`   | present     |
| `ConsumeItem`                                        | `:872`   | **missing** |
| `OpenItemWindow`                                     | `:953`   | **missing** |
| `DialogItemWindow`                                   | `:960`   | **missing** |
| `IdentifyItemWindow`                                 | `:996`   | **missing** |
| `AbilitiesItemWindow`                                | `:1036`  | **missing** |
| `ItemPress` (the closure factory all six go through) | `:363`   | **missing** |

Writing `UpdateItemDisplay` now would mean shipping it with five dead buttons and a stand-in `ItemPress`,
i.e. exactly the port-then-delete churn rule 13 forbids; disabling them instead would ship a window that
looks finished and silently does nothing, which rule 12 forbids. So the slice splits: **3a** the four
simple tails (`ItemPress`, `ConsumeItem`, `OpenItemWindow`, `DialogItemWindow`), **3b** the two real
windows (`IdentifyItemWindow`, `AbilitiesItemWindow`), **3c** `DisplayItem`/`UpdateItemDisplay` on top.
The plan carries the table and the order; this note is the reason the order exists.

## 2026-12-07 — a dependency census must search behaviour, not `export function`

r2012 concluded that five item helpers were missing, from a search for `export function <Name>`. r2013,
about to port them, found every one: `ItemPress` (`InventoryCommon.js:882`), the `ConsumeItem` body
(`:963`), `dialogItemWindow` (`:1222`), `openAbilitiesWindow` (`:1232`) and `openErrorWindow` (`:1211`).
The port keeps such helpers **private behind its exported windows** — the shared file exports the
windows a GUI script loads, not the pieces they call — so an export-keyword probe systematically
over-reports what is missing. `OpenItemWindow` is the extreme case: there is nothing to port, because
the port calls `PY_BINDINGS.EnterStore` where upstream calls `GemRB.EnterStore` (`:498`).

Recorded as `disproven` row FA-12 in [`found-issues.md`](found-issues.md), with the corrected picture:
the only genuinely absent pair is `DisplayItem` + `UpdateItemDisplay`, the description window's own
body, whose buttons now all have their targets. The rule for every later census: look for the
_behaviour_ — the call site, the comment, the binding — never for the export keyword. Two of this
session's rounds were spent on the wrong side of that mistake, which is why it is a ledger row and not
just a plan edit.

## 2026-12-07 — the description window was never missing, only renamed

Chasing the `IE_INV_ITEM.IDENTIFIED` constant instead of the function name found
`openItemInfoWindow(svc, button, ground)` (`InventoryCommon.js:891`) — the item-description window,
already ported, with a header that cites `InventoryCommon.py:376–553, 571–603` and says "BG2". Upstream
splits that window in two: `DisplayItem` (`:369–381`) computes the itemtype from the identified flag
and the ground flag, and `UpdateItemDisplay` (`:383–520`) paints it. The port folded both into one
exported function named after the _other_ entry point (`OpenItemInfoWindow`, `:571`). So three rounds
of "missing" reports were chasing naming, not absence — FA-13 `disproven`.

What that changes is the next action, not its size: IWD2's right-press info window is _assumed_
correct until the three game branches upstream's body carries are read against the port's single body —
the description icon is skipped for IWD1/IWD2 (`:439–446`), the container button is 24891 on IWD2/HOW
but 44002 on BG2/EE (`:512–517`), and spell learning is gated by `IE_LEVELMAGE` on IWD2 instead of by
`"MAGE"`/`"BARD"` in the class name (`:502–508`). Those three are the whole remaining work for slice
(3); if the port's body has them, the slice closes with a pin and no code, and if it lacks them the fix
is three small branches inside one function.

The census rule from FA-12 earned its keep immediately: the behaviour was found by grepping the
_constant_ the function uses, which is what "search the behaviour" means in practice.

## r2015 — the coverage read closed slice (3), and the container arm's host hook went with it

The r2014 hand-off named the next action: read the port's single `openItemInfoWindow` body against the
three game branches upstream's `UpdateItemDisplay` carries. Done, and the answer is "all three present":
the description icon is gated `!isIWD1 && !isIWD2` (`InventoryCommon.js`, `InventoryCommon.py:439–446`),
the container caption is 24891 on IWD2/HOW, 44002 on BG2/EE and the literal fallback otherwise
(`:508–514`), and spell learning is `pc.getStat(IE_LEVELMAGE) !== 0` on IWD2 versus the class-name test
elsewhere (`:457–469`). Two of the three had no pin, so slice (3) closes on two new ones — INV-16 (the
icon gate) and INV-17 (the IWD2 stat gate, contrasted with a BG2 PC whose `IE_LEVELMAGE` is 0 and whose
class table says `MAGE`) — rather than on another read.

Reading the container arm for that pin is what surfaced the round's real finding. The press was
`svc.openBag(entry.ItemResRef, pc)`, and `openBag` exists nowhere in `packages/engine`: it was a hook
`apps/game` supplied. Upstream has no such hook — `OpenItemWindow` (`InventoryCommon.py:953–958`) is
`GemRB.EnterStore(ResRef)`, i.e. `Interface::SetCurrentStore` plus `EF_OPENSTORE` (`GUIScript.cpp:7047–7060`),
and `HandleEvents` is what turns that flag into GUISTORE's `OpenStoreWindow` (`Interface.cpp:773–776`).
A host hook standing in for that chain is precisely the rule-13 shape the project forbids: it worked in
the browser and threw a `TypeError` everywhere else, and it quietly skipped the event-flag law. Both call
sites now go through a ported `openItemWindow(svc, entry)`; the host's `openBag`/`onOpenBag` pair is deleted.
The host flag it carried (`inventoryMode`) was redundant by upstream's own measure: `GUISTORE.py` asks the
`WIN_INV` view whether the store was opened from the inventory, which the port already does at
`GUISTORE.js:498,2030,2107` (`svc.inventoryMode ?? Boolean(view("WIN_INV", svc))`).

Two smaller consequences, both rule-driven. `Interface::SetCurrentStore` gained a WARNING when the store
resref does not resolve (`Interface.cpp:3527` is silent upstream; rule 12 wants the resref named), and the
`ItemPress` ordering test in `gui-item-description.test.js` moved off the deleted seam onto the real one
(current store + `EF_OPENSTORE`), because a pin on a host hook dies with the hook — the reason to pin the
engine call chain instead. FA-14 records the finding; INV-15 is its pin.

## r2016 — the IWD2 inventory window, and the three laws it turned out to need

`iwd2/GUIINV.py` was a slice-1 stub: the transposition table, the stance and the four-weapon change, with the
window itself promised "in the next slices". This round is that promise — `InitInventoryWindow` (`:32–129`),
`UpdateInventoryWindow` (`:139–167`), `RefreshInventoryWindow` (`:172–264`) and both loaders (`:169–170`), and
the module is now registered in `GAME_SCRIPT_MODULES.iwd2` so `runGUIScript("GUIINV", …)` reaches it.

Writing it from the oracle rather than from the bg2 module was the point. The IWD2 window is _not_ bg2's with
a flag: the six ground controls are authored transposed (68→68, 69→70, 70→72, 71→69, 72→71, 81→81) and the
refresh undoes it through `min(5, mapped - 68)`; they get no `STONSLOT` sprites at all; there are four colour
pickers (62/63 clothing, 82/83 hair/skin) instead of two; the portrait is its own control (84), not part of
the paperdoll block; the pack's sliver of an info label (`0x1000003f`) is _removed_ and the window shrunk by
167 pixels so the baked-in background cannot show; every slot gets `SetFont("NUMFONT")`; the four
quick-weapon radios (109–112) are IWD2's alone; and the ground scrollbar's clamp is a two-column law,
`max(0, (Count - 6 + 1) // 2)`, where bg2's is a one-column `count - 4`. Two functions with the same names
in two packs, six different laws. That is exactly why rule 15 keeps the packs apart.

The dependency chain produced the round's findings, both of the same shape: a seam called by its _Python-side_
name, made optional with `?.()`, silently answering zero on every real boot. `UpdateQuickSlots` read
`pc.getEquippedQuickSlot()`, a method `Actor` never had (only `setEquippedQuickSlot`), so the `Equipped`
variable was always 0 and the first radio always painted selected; behind it, the `GemRB.GetEquippedQuickSlot`
binding had dropped upstream's `NoTrans` arm entirely — the quick-index map through `PCStats.QuickWeaponSlots`
and the `core->FindSlot` tail (`GUIScript.cpp:11004–11028`). `IDLUCommon.GetRace` read `svc.GetPlayerStat`;
the facade publishes `getPlayerStat`, so IWD2's race id was 0 for everyone — invisible until something consumed
it, which this round's `GetActorPaperDollIWD2` does. Both are FA-15/FA-16 in the found-issues ledger, both fixed
with the pinning test in the same commit. The lesson joins the lessons-learned family started by the
loaded-seam work: a `?.()` on a facade name is a silent zero, and the only defence is a test that asserts the
_value_, never the absence of a throw.

`GetActorPaperDoll`'s IWD2 arm (`PaperDoll.py:85–115`) is ported in the same round because the refresh cannot
paint a paperdoll without it: the derived animation id (0x6000 + `avprefr` RACE + `avprefc` PREFIX + `avprefg`
row, with the packed-subrace `ID >> 16` re-base through `racetext`), the `avatars` `AT_1` lookup and the
elven `CEMB1` fallback, which upstream _prints_ and the port logs at ERROR (rule 12). The CommonTables guard
is a stated port addition: upstream would raise `AttributeError` on the unloaded global, and a window opened
before chargen's `Load()` should paint the fallback rather than throw out of a GUI script.

Known follow-up, not a defect of this round: the interim host HUD still imports the bg2 module's
`initInventoryWindow`/`updateInventoryWindow` directly (`apps/game/gui-window.js`), so its own inventory pane
stays bg2-shaped even on IWD2 until the CHU window path replaces that mirror. The engine now has the right
law; the host projection is the part that has not moved yet, and it is recorded here rather than papered over.

## r2017 — IWD2's spellbook opens with its book model, not with a window

The spellbook window was the largest untouched GUI module in the tree — eleven hundred lines of Python
across the shared `GUIScripts/GUISPL.py` and `iwd2/GUISPL.py`, with no `GUISPL.js` anywhere, so the
`Spellbook GUISPL ToggleSpellBookWindow` keymap row in `unhardcoded/shared.js` resolved to nothing. Landing
it in one round would have meant porting six windows and their memorisation transactions at once, which is
how a parity round turns into an untestable blob. So the split follows the module's own seam: this round is
the _model_ the window paints from, and the next ones are the window, then the memorise/remove/info windows.

What landed: `BookNames` (`:18`), `GetActiveSpellBooks` (`:73–74`), `GetBookType` (`:79–82`),
`GetMemorizedSpellsCount` (`:243–253`), the two list wrappers (`:255–259`) and `UpdateSpellBooksRow`
(`:111–126`) — the four-radio book selector in full. Plus `Spellbook.GetKnownSpellsLevel`
(`Spellbook.py:105–119`) in the shared module, because the port had the whole-book `GetKnownSpells`
(`:75–91`) and the memorised list (`:127–148`) but not the level-scoped listing the window's right column
reads; that is a missing sibling, not a second implementation of the same thing.

Two details are worth stating because they are exactly the kind a mechanical translation gets wrong.
`GetActiveSpellBooks` probes `GetMemorizableSpellsCount(pc, type, 0)` — the arguments are (PartyID,
SpellType, **Level**), so this asks for _level 0_ of each of the eight book types with `Bonus` left at its
default, not "any level" and not "type 0". The test pins the full argument triple for all eight types, so a
future refactor cannot quietly turn it into a level-1 scan. And `GetMemorizedSpellsCount` floors each stack
at one: a fully depleted spell still occupies a page (`max(MemoCount, 1)`), which is why neither `len()` nor
a plain sum of counters is correct.

Where Python would raise mid-redraw — `GetBookType` indexing the active list with an out-of-range
`SelectedBook`, `UpdateSpellBooksRow` looking up a radio the pack does not have — the port logs the named
refusal and keeps painting (rule 12), the same contract the rest of the GUI ports use.

The module is deliberately **not** registered in `GAME_SCRIPT_MODULES.iwd2` yet: it has no `OnLoad`, no
`ToggleSpellBookWindow` and no window, and `runGUIScript`'s missing-function WARNING is the honest behaviour
until the window slice lands. That is the next round: `InitSpellBookWindow` (`:21–65`),
`NewSpellBookWindow` (`:67–71`), `UpdateSpellBookWindow` (`:128–242`), `SelectedNewPlayer` (`:84–96`),
`SpellBookCycle` (`:102–109`) and the two loaders (`:99–100`).

## r2018 — IWD2's spellbook window, and the unsigned range that was collapsing it

The window half of `iwd2/GUISPL.py` now exists in `GUIScripts/iwd2/GUISPL.js`: `InitSpellBookWindow`
(`:21–65`), `NewSpellBookWindow` (`:67–71`), `SpellBookCycle` (`:102–109`), `SelectedNewPlayer` (`:84–96`),
`UpdateSpellBookWindow` (`:128–242`), the three sub-windows (`:261–297` info, `:325–348` the remove page) and
the memorisation transactions (`:298–324` memorise, `:350–361` remove, `:362–381` unmemo). With that the
module answers `OnLoad`, `ToggleSpellBookWindow`, `OpenSpellBookWindow` and the rest, so it is registered in
`GAME_SCRIPT_MODULES.iwd2` and the `Spellbook GUISPL ToggleSpellBookWindow` row of
`unhardcoded/shared.js:754` finally resolves — before this round the keymap entry pointed at a module that did
not exist.

**One real bug fell out of pinning it.** `Control_SetVarAssoc` takes its range as two _unsigned_ ints
(`GUIScript.cpp:1858–1861`, `PARSE_ARGS(… "OOO|II" …)`), and `UpdateSpellBookWindow`'s last statement is
`ScrollBar.SetVarAssoc("SpellTopIndex", SpellTopIndex, 0, known_cnt - 8)` (`GUISPL.py:241`). On a book with
three known spells that is `max = -5`, which upstream wraps to `0xfffffffb` before `Control::SetValueRange`
→ `Control::SetValue` → `Clamp(value, 0, 0xfffffffb)` leaves the scroll position alone. The port passed the
signed `-5` straight into `bindDictVariable`, so `Clamp(1, 0, -5)` collapsed the scrollbar to 0 — on every
book page shorter than eight spells the known-spell column silently jumped back to the top, and the
`SpellTopIndex` binding then mirrored that 0 into the dictionary. `controlSetVarAssoc` now wraps both bounds
with `>>> 0` exactly as the C binding does, and the test pins `[0, 0xfffffffb]` for the three-spell page.

The same `BindDictVariable` tail (`Control.cpp:190–192`: `GetDictOp() == BitOp::SET` ⇒ `UpdateDictValue()`)
explains a behaviour that looks like a port bug and is not: `InitSpellBookWindow` binds the book radios and
the level radios with `SetVarAssoc(…, i)` for `i` from high to low, so each bind mirrors _its_ value into the
dictionary and both `SelectedBook` and `SpellBookSpellLevel` end at 0 after `Init`. That is why upstream
re-sets the level explicitly in `NewSpellBookWindow` (`:70`) and why `UpdateSpellBooksRow` has to _re-read_
`SelectedBook` instead of remembering it — the window always opens on the first book and the first level.
The tests do what the player does: set the variable after the window exists.

Two smaller facts pinned so they do not get "fixed" later. The memorised page never writes a value onto its
slots (upstream sets icon, tooltip, both press handlers and the counter label only), so `UnmemoSpell`'s
`Complete` callback reads the animation control's _unset_ value and `GemRB.UnmemorizeSpell` refuses with
`Spell not found!` (`GUIScript.cpp:8749–8752`) — the port keeps that refusal and the test asserts the
GUIScript-owned message rather than inventing an index. And `GemRB.MemorizeSpell`'s `enabled` defaults to 0
(`GUIScript.cpp:8700`), which the screen passes through untouched; `spellbook.memorizeSpell(ks, 0)` is the
faithful call, not `false`.

## r2019 — IWD2's own bottom HUD, wired through the game directory

The last unwired IWD2 script was `MessageWindow`, and it was unwired in a way that reads as correct until you
follow the import: `iwd2/Game.py` does `import MessageWindow` and then `MessageWindow.OnLoad()`, and GemRB
puts the game's own `GUIScripts` dir _before_ the generic one on `sys.path` (`GUIScript.cpp:13232–13245`), so
inside that file the name is **`iwd2/MessageWindow.py`** — the module that loads the whole bottom HUD itself
(windows 0, 1 and 7, and the two text areas it swaps on a dialogue) instead of binding bg2's already-mounted
pane. The port's `iwd2/Game.js` imported `../MessageWindow.js` explicitly, and `GAME_SCRIPT_MODULES.iwd2` had
no `MessageWindow` entry, so an IWD2 boot loaded GUIW **window 12** — the very pane the host mounts for bg2 —
and IWD2's own three windows never existed. `Interface.cpp:752`'s name-resolved `UpdateControlStatus` would
have run the shared body for the same reason. FA-18 in `found-issues.md` records it.

The fix is the seam's own law applied to JS imports: `iwd2/Game.js` now imports the sibling
`./MessageWindow.js`, and the registry names that module under `iwd2`, so both the `import` and the
`RunFunction` resolve the way upstream's `sys.path` does. The pin
(`r2019-iwd2-message-window-wiring.test.js`) asserts the resolution for iwd2 _and_ for bg2/bg2ee/bgee (which
must keep the shared binder), the `EnterGame` call order, and the contrast that matters — the shared module
asks for window 12, the IWD2 one for window 0 — so the two paths can never quietly converge again. `r1966`'s
assertion had pinned the shared window, which was the bug written down as a law; it now pins IWD2's options
pane and says why.

Two notes on the `MessageWindow` module's facade use, for later rounds. It reads `svc.windowPack()`, while the
shared binder reads `svc.getWindowPack() ?? svc.pack`; the boot's facade publishes **both** names
(`boot.js`'s `windowPack` and `getWindowPack`), so the IWD2 body works on a real boot, but a test facade that
offers only one of them gets an empty pack and the module's own named ERROR — which is how this round noticed.
And the IWD2 body keeps its own module state (`mtasize`/`smallID`/`largeID`) plus the windows it loaded,
because `UpdateControlStatus` takes no arguments upstream; `resetIwd2MessageWindow()` exists for test
isolation only and drops the aliases with it, since `View::AddAlias` is process-global
(`ScriptEngine.cpp:11`).

With this, **42 of 42 `GUIScripts/iwd2/*` files are ported and wired**. The other two IWD2 loose ends are not
work: the `openItemInfoWindow` coverage read is closed with evidence (INV-14/INV-16/INV-17 already pin the
three IWD2 branches, 13/13 green), and `CRE V2.2` needs one byte sample from a real IWD2:EE install.

## r2020 — PST's engine tables are vendored, and the vendorer learned to skip directories

Phase 8's first step needs no game data: GemRB ships `unhardcoded/pst` (305 entries, 1.4 MB) as the
lowest-priority resource source every PST mount receives, exactly like the `bg2ee`/`bg2`/`iwd2`/`shared` sets
vendored earlier. It is now `data/unhardcoded/pst.js` — **304 files, 527 KB of source** (164 `.pro`, 64
`.2da`, 43 `.spl`, 19 `.vvc`, 4 `.ids`, 3 `.chu`, 2 `.bmp` and one each of `.bcs`/`.cre`/`.ini`/`.eff`/`.mos`)
— and `UNHARDCODED_BY_TYPE` carries the `pst` key, so a pst mount gets it plus `shared`
(`Interface.cpp:393–402`). Same licence reasoning as r1961: these are GemRB's own engine-distribution files,
not extracted game bytes, and the sanction is the `unhardcoded/` exception in README "Upstream GemRB".

The 305th entry is a `source/` **directory** (upstream's own `baldur.baf`), and the vendorer had always
assumed a flat directory — every set vendored so far is flat. It now collects `Dirent`s, keeps only files and
logs the skip, because a directory is not a resref `ResourceManager` can open (LB-3 in `found-issues.md`).
Two things worth remembering for the next set: the generator's output is not Prettier-shaped, so a
regeneration reformats the neighbouring `bg2.js`/`bg2ee.js`/`iwd2.js` wholesale until `biome check --write`
runs over `src/data/unhardcoded/` — after which those three come back **byte-identical**, which is the
neutrality check I used before staging anything; and `pst`'s set includes four game-resource-shaped entries
(`baldur.bcs`, `dmhead.cre`, `wmmos2b.mos`, `MPALETTE.bmp`) that upstream ships inside `unhardcoded/`, so they
are covered by the same sanction. If a PST boot ever shows they are the retail game's own bytes rather than
GemRB's, they are a one-line allowlist away from being dropped.

Deliberately **not** vendored: `override/pst`'s seven files. Four are plainly game resources (`ar1200.ini`, a
map INI; `cannon.mve`, a movie; `spwi506.spl`, a spell; `wmmos1.mos`, art) and would break rule 2 outright;
the other three (`efftext.2da`, `drmtxt2.2da`, `rndtreas.2da`) are engine tables that will be needed once
the PST milestone starts, and they get their own allowlisted row then — the same shape as IWD2's
`["iwd2", …, ["drmtxt2.2da", "efftext.2da", "skillrac.2da"]]` (r1961). Recording the split now keeps the
"game bytes never enter git" line exactly where AGENTS.md puts it.

What this does **not** do: no PST code reads these tables yet, and the milestone's own items (the GAM
BESTIARY block behind `GetBeastsINI`, the `REVERSE_DOOR` baseline, the maze runtime, PSTOpcodes depth) are
untouched. It is the mount, not the game.

## r2021 — Phase 8 opens: PST's endgame, and a plan that was older than the code

Before porting anything under Phase 8 I measured the three items the plan still listed as open, because the
last few Planes of this file taught that a stale line costs a future round a re-audit. All three were already
in the port and already pinned: the GAM **BESTIARY** block (`BESTIARY_SIZE` 260 at `Game.js:75`, the
`GetBeastsINI` gate, the read at `GAMImporter.js:986–993` and the write with upstream's PST early return at
`:1332–1339`, with `gam.test.js:341–367` pinning even upstream's four-byte-early read), the **PST maze** (the
`Game.h:138–193` layouts, the 26-byte GAM records vs the 28-byte stride, and all five bindings, pinned by
`r1518`/`r1720`) and the **`REVERSE_DOOR`/INI-spawn/`AUTOMAP_INI`** trio (`boot.js:4546`, `Map.js:2998`,
`boot.js:1578`). Nothing was re-ported; the plan's items 2 and 3 now say _verified_ with the cites, and
`found-issues.md` carries the clean-area note so a later round skips them (rule 18).

The work of the round is `GUIScripts/pst/QuitGame.js`, the first of PST's 21 GUI files. It is the clearest
example yet of why the per-game tables exist: bg2's `QuitGame` quits and picks DemoEnd/Start by `QuitGame3`,
iwd2's hands off to GUIWORLD's death window in twelve lines, and PST's _owns the whole chain_ — the four movies
(`["", "T1DEATH", "T1ABSORB", "FINALE", "CREDITS"]`) with `QuitGame1`/`QuitGame2` each played when the variable
is **set** (so a set 0 plays the empty entry — `is not None`, not truthiness), then `QuitGame3` choosing between
its own `DeathWindowEnd` (pause, window 25, the var itself as the reason strref in label 0x0fffffff, Done
17237, `GAMEWIN` disabled) and the credits-and-quit tail. Two port-side additions, both rule 12: an
out-of-range movie index is a named ERROR instead of upstream's IndexError, and each missing control on window
25 logs instead of throwing.

It also opens `GAME_SCRIPT_MODULES.pst` — the second per-game overlay, with `QuitGame` as its first entry — so
PST scripts now resolve by GameType through the same `sys.path` law as IWD2's (GUIScript.cpp:13232–13245). The
pin checks the overlay's resolution (pst → this module, iwd2 → its hand-off, bg2/bg2ee still shared, and a
non-overridden name falling through to the generic table), the two `is not None` movie plays, the falsy
`QuitGame3` tail, the death-window branch including Done's hotkey and press, and the out-of-range refusal.

The remaining PST files, in the order the milestone will need them: `Game` (the boot entry), `Start` (PST's own
main menu), `Maze` (the only game with the maze screen), then the record/inventory/book/map/journal/world
overlays, and last the small ones (`Clock`, `FloatMenuWindow`, `NewLife`, `Autodetect`). `Maze.py` is the one to
watch: it is the consumer that gives the five maze bindings their meaning, and its `GetMazeEntry` field use is
where the port's in-memory valid/accessible ordering (file order, not the struct's declaration order) will
finally be exercised — both orders are observationally identical today, because upstream's GAM reader and
writer use the same order and `SetupMaze` writes both fields the same, but `Maze.py` is the file that will prove
it or break it.

## r2022 — PST's clock dial: same names as the shared one, none of the law

`pst/Clock.py` and the shared `GUIScripts/Clock.py` both export `CreateClockButton`/`UpdateClock` and share
almost nothing else, which makes the pair a good test of the per-game overlay: bg2/iwd2's dial animates `CGEAR`,
drops a `CDIAL` hand to `(Hours+12)%24` and pauses on press; PST's animates `WMTIME` on the actions pane,
**unpauses** on press (`GamePause(2, 0)`), and publishes the time as three tokens instead of drawing it —
`CLOCK_HOUR`, `CLOCK_MINUTE` (`'%02d'`) and `CLOCK_AMPM`, derived from game seconds as
`(t % 7200) // 300` hours and `(t % 300) // 5` minutes, so a game day is twelve displayed hours of five
displayed minutes each. Noon and midnight both fold to `0` because that is what upstream's arithmetic does
(`if hours >= 12: ampm = "PM"; hours -= 12`), and the port keeps it rather than "fixing" the reading.

Two details are pinned because they are the kind a translation flips. `SetFlags(IE_GUI_BUTTON_PICTURE, OP_SET)`
**replaces** the flag word (so the button's constructor `SOUND` bit is gone, and the dial relies on the
Picture branch alone), not ORs into it. And `UpdateClock`'s `WIN_TOP` test is what makes the return-to-game
button live: it is `ENABLED` only while a top window is up, `DISABLED` otherwise — the port's test asserts both
sides rather than only the interesting one.

The module is a leaf, which is why it came before the HUD that uses it. `pst/MessageWindow.py` (116 lines) is
next: it loads the three bottom windows itself, needs this dial for `SetupClockWindowControls`, and pulls in
`ActionsWindow`/`MenuWindow`/`PortraitWindow` (shared, already ported) plus `pst/GUIWORLD.py` — so the order
from here is `MessageWindow` only after `GUIWORLD`, and `Game` after both (`pst/Game.py` does
`import MessageWindow`, which resolves inside PST's own dir: the r2019 lesson).

One more thing found and _not_ yet fixed, because it belongs with `pst/Game.py`: `runGUIScript` in `boot.js`
special-cases `Game` as `fn(guiScriptSvc())` and drops the arguments. That is fine for `EnterGame`, but
`Actions.cpp:3034–3081`'s `RunFunction("Game", "CheckKarachUpgrade", params)` passes three parameters
(`globalID`, `moraleDelta`, `0`), so when PST's `Game.js` lands the special case must become
`fn(guiScriptSvc(), ...args)`. Same round will need `GemRB.Roll` on the facade — `pst/Game.py`'s
`CheckKarachUpgrade` rolls `Roll(1, 2, 0)` to pick `dak082`/`dak083`, and `guiScriptSvc` publishes no `roll`
today even though `Interface.roll` exists and three other service objects already expose it.

## 2026-12-07 · r2023 — PST's portrait pane, and the three bindings it proved were missing

`GUIScripts/pst/PortraitWindow.py` (171 lines) is the third PST script. It is GUIWORLD:1 — the window the
shared `PortraitWindow.py` also claims — but PST's pane is a different mechanism: six slots whose
`portrait` var association (`SetVarAssoc` at `:18`, `Control.cpp:190–203`) makes `Button.Value` the party
index, the Rest press, per-slot digit hotkeys (`chr(ord('0') + pcID)`), the two green/yellow inset borders,
and one HP bar per slot.

The bar is the interesting part and is now pinned from both sides. `UpdatePortraitButton` (:132–171) makes a
`FILLBAR` picture whose clipping is the HP ratio and whose colour walks red→green
(`r = int(255 * (1 - ratio))`, `g = int(255 * ratio)`), and per slot chooses between that clipped picture and
the plain `"hp / max"` text through one bit of the `Health Bar Settings` dictionary variable — `OP_OR` with
the bit set, `OP_NAND` with it clear, so the flag toggles one bit rather than replacing the word. A slot with
no portrait hides its button, its animation and its bar outright (:135–140), and a bar with no maximum is
empty (`ratio = 0.0`) while an over-full one clamps to 1.0.

The animation is PST's own trick. There are two portraits per character — `PPPANN` (still) and `WMPANN`
(animated) — so for the six "alive" cycles the still frame is set as a **one-sprite list animation** whose
frame time is a random `500 + 500 * randint(0, 19)` ms, and its `OnAnimEnd` re-arms a second phase that rolls
`randint(0, 29) == 0` (one in thirty) to swap in `cycle + 1`, the animated partner, before re-arming the whole
update again. Cycles 6–9 (panic, petrified, helpless, dead) are single non-animated cycles that play once and
drop the chain. The precedence is dead → helpless → petrified → panic → poisoned → hurt → alive, and the test
cases the overlaps (dead wins over panic+poisoned) instead of only the disjoint states.

**The port's own gaps, not the script's.** Three things had to be added to make a faithful port possible,
recorded as FA-19 in `found-issues.md`:

- `GemRB_Button_SetAnimation`'s **sprite-list** form (`GUIScript.cpp:3583–3650`, the list branch
  `:3610–3619`) did not exist — `setAnimation` took a resref only. Upstream builds an `Animation` over the
  sprites with `fps = frames.size() / (cycle / 1000.0)`, i.e. the second argument is a **duration in
  milliseconds**, and masks `Animation::Flags::Unused` back out of the stored flags after using it as the
  GAMEANIM selector. `pst/PortraitWindow.py:125` is the only caller in the whole script tree.
- `GetSprite` (`:5650–5700`) and `GameControlLocateActor` (`:3211–3229`) existed only as inline arrows in the
  `GemRB` binding table, so no GUIScript module could import them; they are now named exports with the table
  delegating to them, which is the convention every other ported script already relies on.
- the facade had no `roll`. `GemRB.Roll` (`Interface.cpp:2250–2265`) is the engine-owned RNG and three service
  objects already publish it, but not `guiScriptSvc`. `PortraitWindow.py:118,124` roll twice per repaint.
  `random.randint(a, b)` is inclusive of both ends, so the port calls `roll(1, n + 1, 0) - 1`; the port keeps
  the engine RNG rather than Python's `random` so a headless run is reproducible.

**An upstream overlap kept, not fixed.** `GetControl(6)` is the Rest button (`:41–43`) _and_ pc 1's HP bar
(`:61`, `5 + pcID`). Upstream sets Rest's `OnPress` first and the bar's second, so the bar's handler replaces
Rest's: pressing control 6 in a real PST session flips `Health Bar Settings` bit 0 rather than resting. The
tooltip stays Rest's. The port reproduces the overwrite — reordering it to "make Rest work" would be inventing
behaviour, and the test pins the observed law (tooltip survives, press belongs to the bar, `closeTopWindow`
never fires) so a later round cannot quietly "repair" it.

Order from here is unchanged and now one step closer: `pst/GUIWORLD.py` (104 lines) → `pst/MessageWindow.py`
(116 lines, which is what pulls this pane in through `SetupPortraitWindowControls`) → `pst/Game.py`, where the
`runGUIScript` `Game` special case must start forwarding its arguments for `CheckKarachUpgrade`.

## 2026-12-07 · r2024 — PST's own bottom HUD, and the module cycle it makes with the overlay

`pst/MessageWindow.py` (116 lines) and `pst/GUIWORLD.py` (104 lines) mush together into this round
because upstream makes them a **module cycle**: the HUD does `import GUIWORLD` to wire the formation
button, and the overlay does `import MessageWindow` to reach `MWindow`'s Continue button. Python
resolves that because both only touch the other module's attributes at call time. The port keeps the
cycle rather than inventing a one-way seam — ES module live bindings behave the same way — and
publishes `getMessageWindow()` so the overlay reads the module global through a named import instead
of indexing a namespace object (which the lint rules forbid).

**PST builds its whole bottom HUD itself.** Unlike the shared bg2 binder, which takes the pane the host
already mounted, `onLoad` loads three windows: 0 (`ACTWIN`, bottom-left), 2 (`OPTWIN`, bottom-right) and
7 (`MSGWIN`, bottom-centre, with `WF_DESTROY_ON_CLOSE` _cleared_ so closing it hides rather than
destroys), then calls our `pst/PortraitWindow.OpenPortraitWindow` and shifts that window 16 px left.
Three PST-only laws are pinned rather than assumed:

- **The message text area's flag word is replaced, not OR-ed.** `MessageTA.SetFlags(AUTOSCROLL|HISTORY)`
  passes no opcode, and `SetFlags` defaults to `OP_SET` — so every bit the CHU author put there is gone.
  The port calls `setFlags(..., BitOp.SET)` on purpose; the test asserts an authored bit
  (`SCROLLBARS`) is cleared, which is what makes the assertion worth having.
- **`UpdateControlStatus` resizes nothing.** While `GetGUIFlags() & (GS_DIALOGMASK|GS_DIALOG)` it writes
  `GameGetPartyGold()` into label `0x10000003` and focuses the pane; otherwise it closes the pane. A
  consequence worth writing down: `GS_SMALLDIALOG` is **0** (`GUIDefines.py:177`), so "small dialog"
  can never be observed through that mask — upstream's own blind spot, and the test says so instead of
  looping over a case that cannot exist.
- **The dialog button lives on `MSGWIN` control 0.** `DialogStarted` blanks the text, disables it and
  ORs `IE_GUI_BUTTON_NO_IMAGE`; `DialogEnded` restores strref 28082 and clears the image flag;
  `OpenEndMessageWindow`/`OpenContinueMessageWindow` set 34602/34603 and point the press at
  `CloseContinueWindow`, which copies `DialogOption` into `DialogChoose` and **deliberately leaves the
  window open** (upstream's comment: closing it would flicker).

**`GUIWORLD.py` is the formation picker.** Pack window 27 at the bottom centre: Done at control 13
(strref 1403) closes it, and the thirteen buttons 0–12 carry the `SelectedFormation` association with
tooltip `44957 + i` — except button 6, which is 48152. `OpenFormationWindow` seeds the variable from
`GameGetFormation(0)` and paints it; `SelectFormation` is a two-state paint driven by the module global
`last_formation`, which starts `null` so the first call paints only one button, and whose `!=` guard is
what keeps a re-selected formation from flickering back to un-pressed.

Two more table-only bindings fell out (FA-20): `GameGetFormation` and `GameGetPartyGold` were inline
arrows in the `GemRB` table, so no GUIScript could import them. Both are named exports now and the
facade publishes them, because `UpdateControlStatus` takes no arguments and can only reach the engine
through a binding the HUD installed in `onLoad` — the same shape the shared module's binder uses.

One earlier pin had to move: `r2021`'s "PST has no MessageWindow, so it falls through to bg2's" was
true only while the module was missing. It now asserts the opposite for `MessageWindow` and keeps the
fall-through law with a script PST really does not override (`Console`).

Next: `pst/Game.py`, which is what calls all of this (`import MessageWindow`, then `MessageWindow.OnLoad`),
and which needs the `runGUIScript` `Game` special case to start forwarding arguments for
`CheckKarachUpgrade` (`Actions.cpp:3034–3081` passes three).

## 2026-12-07 · r2025 — PST's `Game.py`: two functions, one dispatch bug

`pst/Game.py` (66 lines) has only two entry points, and the smaller of them hid a live defect.

**`EnterGame` (:12–16)** is three statements: `GameSetPartySize(MAX_PARTY_SIZE)`,
`GameSetProtagonistMode(0)`, then `MessageWindow.OnLoad()`. `MAX_PARTY_SIZE` is not a constant — it is
`GemRB.GetVar("MaxPartySize")` (`GameCheck.py:13`) — so the port reads the facade's `maxPartySize` and
the test proves a configured 4 lands as 4, not as the default 6. The HUD hand-off is pinned through the
side effect it has (window 0 is loaded) rather than by patching a module namespace, which ES modules do
not allow.

**`CheckKarachUpgrade` (:19–66)** is Dak'kon's blade upgrade and the interesting half. Three thresholds
interact:

- the fighter level picks the **suffix** — `""` at 4, `"2"` at 7, `"3"` at 10 — tested most severe
  first so a jump of two levels lands on the higher one, and only when `oldLevel` is _below_ the
  threshold: 10 → 11 crosses nothing, so the function refuses. A `levelDiff` of 0 means "no old value"
  and resets `oldLevel` to 0.
- the morale picks the **prefix** — `"g"` crossing up through 15, `"n"` up through 6 and _down_
  through 15, `"b"` down through 6, and `"b"` again as the fallback when nothing crossed.
- `if not prefix and not suffix: return False` — and since the prefix else-chain always yields
  something, that test is only reachable through the level-4 threshold's empty suffix.

The blade is then `prefix + "karach" + suffix`, created in slot 10 (karach is his default weapon), and a
`Roll(1, 2, 0)` chooses between `dak082` and `dak083`.

**The defect (PC-1 in `found-issues.md`).** `boot.js`'s `runGUIScript` special-cased `Game` as
`fn(guiScriptSvc())` — the facade and nothing more. `Actions.cpp:3034–3081` runs
`RunFunction("Game", "CheckKarachUpgrade", …)` with **three** arguments (globalID, morale delta, level
delta), so the port dropped all of them: `IE_SPECIFIC` never compared equal to 7 and the whole chain was
unreachable in a live PST session. This was written down as a known-broken seam in r2022's entry and is
fixed now, one round before it would have mattered.

The fix is not a one-line `...args`: the rule is worth naming. There are three argument shapes in
`RunFunction` — bound modules (`Container`, `MessageWindow`) bind their own services and take nothing;
`Game` takes the facade **and** its arguments; everything else takes the facade alone (and takes no
facade at all when the caller supplied arguments). That is now one exported
`dispatchGuiScriptFunction(moduleName, fnName, gameType, svc, ...args)`, which `runGUIScript` delegates
to and which the test drives directly — so the law is pinned without booting a game, from both sides:
the three arguments reach `CheckKarachUpgrade` and produce `nkarach3`, and an unbound module with no
arguments still receives the facade in its first parameter.

## 2026-12-07 · r2026 — PST's intro and menu, and the label bug it flushed out of every pack

`pst/Start.py` (71 lines) is the smallest Start in the tree — one START window with three buttons — and
it still found a defect that had been sitting in _three_ other scripts.

**The script.** `OnLoad` plays `BISLOGO`, `TSRLOGO`, `OPENING` unless `SkipIntroVideos` is set, and the
same call sets it, so a second entry never replays them; the three are chained (`playMovie` returns a
promise in hosts that own movie support, and upstream blocks on each). Then START window 0: New Life
(control 0), Resume (2) and Quit (3, also the Escape key), the version label, `Focus()`, and **`Main.mus`**
— PST's own title theme, not the shared `Theme.mus`. `QuitPress` opens START window 3 as a **grey-shadowed
modal** (`ShowModal(MODAL_SHADOW_GRAY)`) with strref 20582 in the text area, Confirm (1, strref 23787) wired
to `GemRB.Quit` as the default press, and Cancel (2, strref 23789) closing the window on Escape.
`NewLifePress` and `ResumeLifePress` both clear `PlayMode` first — upstream's comment says the variable
distinguishes an initial start from an in-game change — then pick `NewLife` (via `LoadGame(None)`) and
`GUILOAD` respectively.

**PC-2, the real find.** `CreateLabel(…, "FONTDLG", …)` passes a fonts.2da **resref**, and the C binding
resolves it itself (`Case IE_GUI_LABEL: new Label(rgn, core->GetFont(ResRefFromPy(font)), …)`,
GUIScript.cpp:2008–2019). The port's `createWindowLabel` handed the argument straight to `new Label(...)`,
so a resref became `label.font` — a string where a Font belongs — and every caller had to pre-resolve.
`addVersionLabel` (a port addition reached from `Start.js`, `Start2.js` and `StartOpt.js`) did
`svc.getFont?.("REALMS") ?? null`, and **no facade publishes `getFont`**, so every version label in every
pack was created font-less and drew nothing. The fix is at the binding's home: `createWindowLabel` resolves
a string through `Interface::GetFont` and logs a miss (rule 12), while still accepting an already-resolved
Font; `addVersionLabel` now passes `"REALMS"` exactly as upstream does. Pinned by
`r2026-pst-start.test.js` on both sides (an unknown resref → font-less label, a Font object → passthrough,
`null` → null, and the version label itself).

**Recorded, not "fixed": `GemRB.Version` is a dead attribute.** `pst/Start.py:33` — and `bg2/Start.py:46,
:82, :148`, `GUIOPT.py:75`, `iwd2/Start.py:56`, `iwd2/Options.py:27`, `demo/Start.py:32` — read
`GemRB.Version`, while the module registers only `GEMRB_VERSION` (`GUIScript.cpp:13204`). Upstream therefore
raises `AttributeError` on that line, which aborts `OnLoad` _before_ `Focus()` and `LoadMusicPL`: no title
music, no focused menu, in every game. The port keeps going with the empty string and logs the miss at
DEBUG. Matching upstream's exception here would mean aborting a GUI script on a typo, which is not a
behaviour worth reproducing; the deviation is one line and cited.

Next: `pst/Maze.py`, then the inventory/record panes (`GUIINV`, `GUIREC`, `GUIMA`, `GUIMG`, `GUIPR`) and
the save/load pair.

## 2026-12-07 · r2027 — PST's modron maze, and the three loops that needed a bound

`pst/Maze.py` (445 lines) plus the shared `maze_defs.py` is PST's biggest non-UI script and its least
Python-ish: it does not draw anything. It fills the engine's 64-entry maze block (Game.h) with a randomly
grown spanning tree and then rewrites each maze area's exits the first time the player walks in. Every call
it makes is a `GemRB.*` binding, and `guiScriptSvc` runs through `installPythonBindings` (GUIScript.js),
which publishes every name from the module table — so this port reads like the Python, with
`svc.SetMazeEntry(...)` and `svc.GetMazeEntry(...)` rather than a bespoke seam per call.

Three laws are worth writing down because a translation gets them wrong quietly:

- **positions are packed `x * MAZE_MAX_DIM + y`**, except in the area names, which go through
  `ConvertPos(pos) = ((pos & 7) << 3) | (pos >> 3)`. That function is an involution, which is why the same
  call converts area names in both directions; the test asserts the involution for all 64 cells rather
  than a few sample points.
- **`ME_WALLS` records the wall on the room's own side**, so growing into `pos + 1` sets _south_ and into
  `pos - 1` sets _north_. The generator's `WALLBITS` table is indexed in the axis order
  (north/east/south/west) while `WALL_SOUTH` is 1 and `WALL_NORTH` is 2 — two different orderings in the
  same file, and both are preserved.
- **`GetPossible` prepends** (`possible[:0] = [newpos]`), so the candidate list comes out in the reverse of
  the check order. That is not cosmetic: the caller picks with `Roll(1, len, -1)`, so a list built with
  `push` would grow a different maze from the same seed.

**MB-1, the round's one deviation.** Upstream has three `while` loops with no termination argument:

- the trap probe walks forward from a random cell and _wraps to 0_ at the end of the table — if every cell
  were taken it would never exit. Bounded at one full sweep (64 probes) with a named log.
- `while not MainRoomFits(...)` re-rolls a random 2×1 slot until one lands; on a crowded grid that is
  unbounded. Bounded at `dims²` rolls, falling back to the last slot with a log.
- the foyer `while x != nordomx and dims-1 != nordomy` has a **conjunct** condition — note the `and`, which
  makes it exit as soon as `x == nordomx`. The port reproduces the condition as written (its oddity
  included) and only adds a sweep bound.

That is the whole deviation surface: nothing else about the maze is "improved". The `easymaze` 2da path,
the 4/6/8 × 5/12/20 difficulty table, the `AR13FD`/`AR13WZ`/`AR13FY`/`AR13EN` special-area links, the
`CLOW`/`CMOD`/`CHIGH` spawn with its `RNDTRE06`/`RNDTRE07` treasure, the `Trap<letter>`/`1300trp<n>` region
and the `ME_VISITED` one-shot guard are all pinned by `r2027-pst-maze.test.js` (14 tests).

Next: the inventory/record panes (`GUIINV`, `GUIREC`, `GUIMA`, `GUIMG`, `GUIPR`), then the save/load pair
and the options/journal panes.

## 2026-12-07 · r2028 — PST's inventory page, and the `SlotMap` remap it needed in `UpdateSlot`

`pst/GUIINV.py` (263 lines) is the first PST pane whose law reaches **out** of its own file: PST does not
draw its sheet from the authored CHU layout at all. `InitInventoryWindow` walks `GetSlotType(-1)["Count"]`
and wires whatever control each `slottypes`-style row names, then `UpdateInventoryWindow` installs the
character's own `avslots.2da` row as `InventoryCommon.SlotMap` (`:147–148`) and calls
`InventoryCommon.UpdateSlot` for the 46 visible slots (`:150–152`). The remap therefore lives in
`InventoryCommon.updateSlot` (`:760–791`), where the doc block had recorded it as the one unported arm
since r1883 — that note is now gone, the arm is ported, and the non-PST path is byte-for-byte what r1883
pinned.

Three display laws come with it: a display slot may show **another real slot's** item
(`GetSlotType(SlotMap[slot]+1)`), an inaccessible `-1` row shows **nothing at all** — not even its own
background, because PST keeps invisible items such as `MORTEP` in those slots (`:764–771`, `:841–845`) —
and when nothing is equipped the first quick-weapon button displays the _default weapon_ (fists), which
must not be draggable (`using_fists`, `:774–778`, `:816–818`). The dropped item still goes to the
quick-weapon slot, which is why only `OnPress` is cleared.

Two wire-level details are preserved rather than tidied:

- **the `ItemButton` var is 0-based here** (`SetVarAssoc("ItemButton", slot)`, `:69`) while every other pack
  binds `slot + 1` and the shared `MouseEnterSlot`/`MouseLeaveSlot` subtract one unconditionally
  (`InventoryCommon.py:219`, `:232`). A PST hover therefore re-runs `UpdateSlot` for `slot - 1`. That is
  upstream's own off-by-one; "fixing" it here would make the port disagree with the game, so it is cited
  and pinned instead (`r2028-pst-guiinv.test.js`).
- **the border colour pair is one mutated dict** upstream (`:74–77`: set border 0, swap `r`/`b`, set
  border 1). C++ `SetBorder` copies the colour per call, so border 0 is blue and border 1 red; the port
  builds two `Color`s because its `setBorder` stores the reference. Same pixels, different mechanism, and
  the test asserts both colours.

Port additions (rule 12 only, no behaviour change): an uninstalled `SlotMap` would raise `TypeError` on
`len(None)` upstream — the port logs and answers `GetSlotType(slot+1)`, the same shape as the
out-of-range arm; a missing or non-numeric `avslots` cell raises upstream (`list(map(int, …))`) — the port
logs the row and installs an empty map, so the page is empty rather than half-drawn; and an empty
`GetActorPortrait` answer clears the portrait after naming the miss, exactly the way `SetPicture("")` does.

The ground pile reuses the shared `bindItemSlotActions` (`InventoryCommon.py:804–813`, `:849–851`) instead
of re-typing the handler set, the same call BG2's page makes — with the difference the port already chose
for BG2: an empty ground button also drops its stale `DRAG_DROP_CRT` handler.

`r2028-pst-guiinv.test.js` (14 tests) pins the registry, the five `UpdateSlot` laws from both sides
(mapped item, out-of-range, `-1` blanking, fists shown, fists not draggable, no map installed), the init
wiring (0-based var, border pair, alignment, NUMBER font, ground styling, scrollbar, portrait drop target,
encumbrance button, the three tooltips, the white info label, TopIndex reset), the update wiring
(`SlotMap` installation from the `SPECIFIC` row, the scrollbar `TopIndex` clamp, the close hook, 46 slots
visited, a malformed cell), the refresh laws (name/short and long, AC, hp pair, gold, class strref,
single-button encumbrance, the ground pile's four states, stack text, unidentified border, the "nothing
here" 4273 tooltip, cleared presses) and PST's own `OnAutoEquip` DUSTROBE hack. `r1883-inventory-slots`
now installs a `SlotMap` for its PST `IVSLOT` case, since that path only exists once a page has been
there.

Next: `GUIREC`, then `GUIMA`/`GUIMG`/`GUIPR`, the save/load pair and the options/journal panes.

## 2026-12-07 · r2029 — PST's load screen, its `Autodetect` body, and the IWD2 background bug they exposed

`pst/LoadScreen.py` (51 lines) is the third load screen in the port and the smallest, but it is a genuine
overlay: **PST has no `loadhint` table at all**. The shared bg2 file and `iwd2/LoadScreen.py` both roll a
hint row and print it into `MsgSys`; PST rolls nothing, prints nothing and jumps straight from the game's
own `STR_LOADMOS` mosaic to the skull animation. Its picture law is the other difference: when the game
string is empty the picture comes from _what is happening_ — twenty `GUILS%02d` for `LS_TYPE_LOADING`, ten
`GUISG%02d` for `LS_TYPE_SAVING`, the single `GUIDS10` for `LS_TYPE_UNLOADING` (`:25–31`) — with the `%02d`
applied to `Roll(1, 20, 0)`/`Roll(1, 10, 0)`, so the ranges are 1..20 and 1..10 and the last frames are
`GUILS20`/`GUISG10`. `SetLoadScreen` is empty here (`:16–17`): unlike IWD2 there is no per-area `areaload`
lookup, the picture is fixed for the whole screen.

The end-of-load half is the closure upstream defines inside `StartLoadScreen` (`:35–42`): the skull at
control 1 goes from `GSKULOFF` (:49) to `GSKULON` (:37), the window is re-read through its `LOADWIN` alias,
its close pauses the game (`GamePause(0, 0)`) and `SetTimer(Close, 500, 0)` closes it half a second later.
The port hoists that closure as `EndLoadScreen(svc)` so the 500 ms law can be pinned exactly
(`setTimerClock` + `updateTimers`: still open at 499 ms, closed at 500).

`pst/Autodetect.py` (21 lines) is the sixth `GameType=auto` module and the simplest: six files — the three
start-up files every game shares plus PST's `VAR.VAR`, `RESDATA.INI` and `BEAST.INI` — for a priority-100
hint. `AUTODETECT_MODULES` now carries `pst`, and it is exported so the registry itself can be asserted
(the previous registry test could only reach the runner's behaviour, not the table).

**LS-1, found in the sibling file.** IWD2's load screen called `loadScreen.setBackground(loadPic)` with the
_resref string_, where upstream's `SetBackground` is the C binding (`GUIScript.cpp:2242–2266`) that resolves
the resref through `SpriteFromPy` first. `View.setBackground` stores whatever it is given, so IWD2's load
screen handed a string to the video driver's sprite blit. The port now goes through `viewSetBackground` —
the same seam GUIOPTExtra already used, for exactly this reason (a colour dict vs a sprite) — and
`r1973-iwd2-loadscreen.test.js` asserts the resolved sprite instead of the string it used to pin. PST's own
page uses the same seam from the start.

`r2029-pst-loadscreen-autodetect.test.js` (9 tests) pins the registry (three distinct load screens), the
three picture families and the `STR_LOADMOS` preference, the `LOAD_PROG` bar with its `Progress` binding and
`EndReached` handler, the unlit skull and the modal shadow, the two logged refusals, the skull/pause/500 ms
close law, and `Autodetect`'s file list, priority and its win in the real `autodetectGameType` walk.

Next: `GUIREC` (1300 lines, the biggest remaining PST file), then `GUIMA`/`GUIMG`/`GUIPR`.

## 2026-12-07 · r2030 — PST's map page, and the world-map slot `GUIMACommon` was reading from the wrong game

`pst/GUIMA.py` (122 lines) is the twelfth PST script and the second whose law spills out of its own
file, but for a different reason than `GUIINV`'s `SlotMap`: **`GUIMACommon.MoveToNewArea` reads the
world-map control from the game's own `GUIMA` module** — upstream's `import GUIMA` resolves through
`sys.path` per GameType, so on a PST install it is `pst/GUIMA.py` that owns `WorldMapControl`. The port
had a static `import { getWorldMapControl } from "./GUIMA.js"` in `GUIMACommon.js`, which meant a travel
click on PST's pane read the BG2 module's global — always `null`, so the click did nothing at all
(`MA-1`). The slot now lives in `GUIMACommon.js` (`setWorldMapControl`/`getWorldMapControl`), both GUIMA
variants install their control there, and the `GUIMA.js → GUIMACommon.js` direction is the only one left,
which also removed a module cycle.

The page itself is PST's own shape. It is GUIMA **window 3** (BG2's is GUIMAP:2), and the note editor is
not a modal: control 4 is the editor, it is handed to the map control as its `LinkedLabel`
(`ReplaceSubview(3, IE_GUI_MAP, Edit)`, :39), and then both it and the name label are **reparented under
the map** (:59–60) so they scroll with it. The Add-Note button is the SET_NOTE switch for the map's
`ShowMapNotes` variable (:30): pressing the map in that mode clears the editor's `IGNORE_EVENTS` and
focuses it (:108–118), and the editor's Done action (`TextEdit.Action.Done`) clears the text, restores the
`MAMOSED1` background, writes the note at `MapControlX/Y` with colour 1 and puts the map back into
VIEW_NOTES (:93–106). The map name comes from `MAPNAME.2D`'s `STRING` column keyed by the current area
(:48–49) — an empty answer is left as an empty label rather than a crash.

The travel pane is GUIWMAP:0 under its own alias `WIN_PSTWMAP` (:74) — the alias `GUIMACommon` looks for
when it closes the pane after a trip — with the world map built from `FONTDLG`/`WMPTY` and **one** brown
colour `{30, 8, 0, 0xff}` passed for the normal, selected and not-visited entries (:76–77). `Travel` binds
INVALID_VALUE on the free-browse call (:78, `GUIScript.cpp:1865–1875`) and the press action only exists
when a destination was given (:82–83).

`r2030-pst-guima.test.js` (8 tests) pins the registry, the map built around the editor with both
reparented children and the `MAPNAME` label, the SET_NOTE handshake from both sides, the travel pane's
alias/colours/`Travel` binding/click action, the MA-1 handshake (PST's control _is_ the one GUIMACommon
answers, and clearing it leaves none), and the note write plus its logged refusal. `gui-guima.test.js`
(41 tests, bg2/IWD) stays green over the moved slot.

Next: `GUIREC` (1300 lines), then `GUIMG`/`GUIPR`/`GUISAVE`/`GUILOAD`.

## 2026-12-07 — PST's load window: a page the shared binder cannot draw (r2031)

`pst/GUILOAD.py` (167 lines) is the thirteenth PST script and the second whose _frame_ is entirely its own
(`GUIINV`'s was its slot map). The shared binder keys off controls 34/25 and its five rows, whereas PST
authors cancel 46, load 14–17, delete 18–21, the area previews 1–4, portraits from 22 (four rows of
`min(6, MAX_PARTY_SIZE)`), scrollbar 13, and the label blocks at `0x10000004+i` (slot name) and
`0x10000008+i` (file date). A second binder was the smaller deviation: the shared file's row handlers read
the row off the button's own value, while PST's carry it in the GUI dictionary variable `LoadIdx`
(`SetVarAssoc("LoadIdx", i)`, `:36`/`:42`) — which is also why the confirmation window carries nothing and
simply re-reads `TopIndex + LoadIdx` (`:130`).

Three upstream details are kept deliberately:

- **The page opens on its last full page** (`TopIndex = len(Games) - 4`, `:61–64`) and binds the
  scrollbar's maximum to _that_ value (`:66`); the delete path re-binds it to `max(0, len - 4)` after
  `del Games[Pos]` (`:135`). The asymmetry is upstream's, and both ends are pinned.
- **`SetVarAssoc` binds a control, it does not write the dictionary.** After a delete the dictionary still
  holds the old `TopIndex` until the bar is actually pressed, so the redraw that follows re-reads the same
  index over the shortened list. Pinned as behaviour rather than "fixed" into a write.
- **Only the slot name and the save file date are printed** (`:89`, `:96`): PST has no game-date label, and
  `GUICommon.SetSaveDir()` (`:59`) is the whole token setup, so no BG1 chapter prefix can reach the label
  even when a `CHAPTER0` token exists.

Port additions (rule 12): every control the pack does not author is logged with its id under
`pst/GUILOAD`, where upstream raises. `TextAreaControl` (`:16`) is initialised to 0 and never assigned
upstream, so the port has no equivalent slot.

Pinned by `r2031-pst-guiload.test.js` (13): the registry; the frame wiring (both `LoadIdx` bindings, the
locked picture-only previews and portraits, the escape cancel, the scrollbar proxy, the last-page seed and
focus); the short-list first page; the draw (enabled/disabled rows, name and file date, preview, portraits,
`None` on an empty row); the date having no chapter prefix; LoadGamePress (close → StartLoadScreen →
LoadGame → EnterGame, and its logged refusal); the delete question (flags, three controls,
MakeDefault/MakeEscape, grey modal); the confirmed delete (save removal, `del Games[Pos]`, the stepped
binding, the real page range, the redraw, close + focus); the emptying delete; cancel; and both
missing-pack refusals.

## 2026-12-07 — PST's mage book, and the shared spellbook page it is not (r2032)

`pst/GUIMG.py` (199 lines) is the fourteenth PST script. The shared `GUIMG.py` is BG2's 837-line
sorcerer/contingency book, so PST's file is not a variant of it but a different page: level arrows on
controls 0/1 with the global left/right hotkeys, the twelve memorized slots on 2–13 (each with a filled
`{0,0,0,160}` border and the `Memorized` dictionary binding), the twenty known-spell buttons on 14–33 (each
carrying its book index in its own value), the long name in label `0x10000027` and the `LEVEL` caption in
`0x10000026` (`:21–109`). The spell-info window is **GUIMG:4** — the shared file's is 3 — with its back
button on 4, the icon on 1, the description on 2 and the book icon's BAM on 5 as `'SPL' +
SpellbookIcon[2:]`; the unmemorize confirmation is **GUIMG:6** with the question on 2 (`:130–189`). There
is no sorcerer book, no sequencer page and no erase button: a memorized slot either unmemorizes at once or,
when it still carries `Flags` (a spent copy), asks through window 6 first.

Two details worth naming:

- **The known-spell walk starts at 0 when the book is empty** (`:103–104`: `i = -1` then
  `range(i + 1, 20)`), so an empty page blanks every button rather than only some. Pinned, because the
  natural JS rewrite (`for i in 0..known` then a trailing loop) would skip nothing and look identical.
- **`UpdateMageWindow`'s window argument defaults to the module global** (`:45–47`) and the level arrows
  call it with no argument at all; the port keeps `updateMageWindow(null, svc)` as the "use the module
  window" call and logs when that window was never opened.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUIMG`;
`BindControlCallbackParams` (GUICommon.py's `lambda: callback(*args)`) becomes a plain closure, which is
what the whole port does at every `OnRightPress` site.

Pinned by `r2032-pst-guimg.test.js` (13): the registry against the shared module; `InitMageWindow` (both
global hotkeys, twelve borders and `Memorized` bindings, the twenty button values); the long-name and
`LEVEL` caption; the memorized draw (icon, `NO_IMAGE` NAND, the unspent vs spent press, the right press,
the tooltip, the border, the empty `IVSLOT` frame, the blanked slot); the known draw and the empty-book
walk; the 0…8 level clamp with the caption following; the info window (window 4, Done, UseColor label,
icon, text area as event proxy, `SPL` icon BAM, grey modal); memorize (and its logged refusal); the
unmemorize confirmation (window 6, three controls, default/escape, the redraw becoming an empty frame) and
the direct unmemorize; both top-window loaders; and the missing-pack refusals.

## 2026-12-07 — PST's priest book: the draw owns the button values (r2033)

`pst/GUIPR.py` (206 lines) is the fifteenth PST script and the priest twin of r2032's mage page, but it is
not a copy with two strings swapped. The shared `GUIPR.py` binds the twelve slots through
`SetVarAssoc("Memorized", i)` and carries a remove window; PST's page is the plain 12-memorized / 20-known
grid with the arrows on 0/1 (global left/right), the name in `0x10000027`, the `LEVEL` caption in
`0x10000026`, the info window GUIPR:4 and the unmemorize confirmation GUIPR:6 (`:20–201`).

What is genuinely different from PST's own mage page, and therefore worth pinning:

- **The page stops at level 5, not 8** (`:126`), and each arrow redraws the _module_ window
  (`UpdatePriestWindow(PriestSpellWindow)`, `:122`/`:130`) rather than passing nothing.
- **The known buttons get their `SetValue(i)` in the draw** (`:106`), not in the init: a button that falls
  out of the known list therefore keeps its previous value, and a button that comes back in gets the fresh
  index. The mage page initialises all twenty up front. Both shapes are upstream; the pin keeps them apart.
- **Every memorized slot re-installs its `{0,0,0,160}` border on each redraw** (`:64–66`), on top of the
  same call in the init (`:31–35`). Harmless upstream, but it means a redraw resets a border that a
  `EnableBorder` left off.
- **The page carries `AdjustWindowVisibility(Window, pc, CantUseSpellbookWindow(pc, True))`** (`:49`) — the
  priest flag reads `DRUIDSPELL` _and_ `CLERICSPELL`, and a class that cannot cast either disables the whole
  window. PST's mage page has that call commented out upstream.
- **The used module global is `PriestSpellWindow`**, while `PriestWindow = None` is declared at `:17` and
  never touched. The port keeps one `priestSpellWindow` slot and says so, instead of "fixing" the name.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUIPR`,
and both window refusals name the window id.

Pinned by `r2033-pst-guipr.test.js` (12): the registry against the shared file; the init (arrows, twelve
borders and `Memorized` bindings, the known buttons left untouched); the visibility gate for a cleric and
for a monk; the memorized draw with the re-installed border, the spent/unspent press split, the empty
`IVSLOT` frame and the right press; the known draw with the values written by the draw and the empty-book
walk; the 0…5 clamp; the info window (window 4, `SPL` icon, event proxy, grey modal); the confirmation
(window 6, default/escape, the removal reaching the book) and the direct unmemorize; both top-window
loaders; and the two refusals.

## 2026-12-07 — PST's save windows: two toggles, a hidden page and an extra row (r2034)

`pst/GUISAVE.py` (296 lines) is the sixteenth PST script and `pst/GUILOAD.py`'s twin with one extra row: the
list opens on `max(0, len(Games) - 4 + 1)` — "one more for the 'new game'" (`:79`) — and the row just past
the last save is the "Empty" slot (strref 28647) that starts a save, savable but not deletable (`:101–106`).
The frame is the load page's (cancel 46, save 14–17 with strref 28645, delete 18–21 with 28640, previews
1–4, portraits `22+i*6+j`, scrollbar 13, labels `0x10000004+i`/`0x10000008+i`) with the row variable named
`SaveIdx`; the previews and portraits are picture-only here — unlike the load page's LOCKED ones (`:66–73`
vs `GUILOAD.py:44–55`).

Four shapes this file owns and the shared `GUISAVE.py` does not, all pinned:

- **Both windows are toggles.** `OpenSaveWindow` with a page up closes it and returns (`:33–41`), which is
  exactly what `CancelPress` is (`:180–182`), and `OpenSaveDetailWindow` closes the dialog it finds
  (`:187–192`) — the detail window's own Cancel button is bound to that call (`:211`).
- **The delete question hides the page instead of shadowing it**: `SaveWindow.SetVisible(False)` then
  `ConfirmWindow.Focus()`, with no `ShowModal` (`:158–178`), and the question is GUISAVE **3**. Upstream
  never shows the page again; its Escape toggle closes it, so the flow is kept verbatim (this is a PST
  quirk, recorded rather than repaired).
- **The confirm/cancel asymmetry of `ConfirmWindow`**: `DeleteGameCancel` clears the global (`:154`),
  `DeleteGameConfirm` deliberately does not (`:137–140`). The port keeps the one slot and the asymmetry.
- **`CloseSaveWindow` re-enters the page to close it** (`:290`) and then either quits to `Start`
  (`QuitAfterSave`, `:291–294`) or hands over to `GUIOPT.OpenOptionsWindow` (`:296`); the load-screen call
  `ConfirmedSaveGame` would make is commented out upstream (`:278`) and stays out.

One seal this round needed: PST's `QuickSavePressed` uses `GemRB.SaveGame`'s _slot_ prototype
(`SaveGame(1, -1, preview)`, `GUIScript.cpp:4304`, `:4358–4365`), while the facade only carried the
`(save, name, preview)` form. The facade now also exposes `saveGameSlot(index, preview)` →
`CreateSaveGameAtIndex(slot, MultipleQuickSaves, preview)`, so the second prototype is reachable —
`pst/GUISAVE.py:286` is its first caller.

Port additions (rule 12): every control the pack does not author is logged with its id under `pst/GUISAVE`;
the empty-name return in `ConfirmedSaveGame` (`:272–273`) and both "window is gone" guards log, where
upstream is silent.

Pinned by `r2034-pst-guisave.test.js` (20): the registry against the shared binder; the preview taken
between two GAMEWIN states; the frame wiring (`SaveIdx` bindings, picture-only previews and portraits, the
event proxy); the `len - 4 + 1` seed with no scrollbar range; the page toggle; the three-way row draw
(save / Empty / blank) with the file date in the list; the detail window (Overwrite vs Save, the game-date
label, the name edit's ValueChange/Done, the captured preview, the portrait flags, the grey modal and the
focus _after_ it); its toggle; the empty-name Save button; `ConfirmedSaveGame` (save call, both toggles, and
the logged empty name); the slot-form quick save; the delete question (hidden page, GUISAVE 3, default and
escape, focus without a modal); the confirmed delete (removal, the dictionary write the load page does not
do, the `len - 4 + 1` range, the redraw, the page left hidden); cancel vs confirm's global; both
`CloseSaveWindow` paths; and the three refusals.

## 2026-12-07 — PST's journal has no chapters: quests and beasts are recomputed (r2035)

`pst/GUIJRNL.py` (361 lines) is the seventeenth PST script and shares almost nothing with the shared
journal: PST has **no chapters, sections or user entries**. Its four windows (menu 0, quests 1, bestiary 2,
log 3) recompute their contents from `quests.ini` / `beasts.ini` every time they open, and the log is a
read-only dump of the last entries.

The quest law (`:156–234`) has two traps that a "tidy" implementation would lose, both pinned:

- **The ending suffix is `chr(ord('A') + e)` for the loop index `e`** (`:185–188`), so the first _suffixed_
  ending is `B`, not `A`: `possibleEndings = 2` reads `completeChecks` (plain) and `completeChecksB`.
- **A block with zero checks counts as satisfied.** `completed`/`assigned` start at 1 and the loop may not
  run, so a quest whose `completeChecks` is absent is _completed_ with the default description "0"
  (`:189–199`), and one that has completion checks but no `assignedChecks` is _assigned_ (`:207–218`). A
  quest is only invisible when a real check fails in both blocks — which is why the two lists are rebuilt,
  never patched.

The bestiary (`:313–325`) filters by `GameIsBeastKnown` and files each beast under its own INI `class` cell
(0 = PC-side, 1 = NPC-side), then sorts both lists; the picture button is not authored in the CHU at all —
`CreateButton(8, 19, 19, 281, 441)` (`:266–267`) — and its `SetPicture` goes through `SpriteFromPy`
(`GUIScript.cpp:3371–3399`), so the port resolves the resref (`svc.getImage`) and logs a miss instead of
handing a string to the button.

The log (`:330–361`) walks `range(size - 250, size)`, i.e. **250 iterations even for a short journal**;
`GetJournalEntry` answers None for the negative indices and the loop skips them, so nothing is printed for
entries that do not exist. The day header is `[color=FFFF00]` + strref 19310 + ` 1 + int((STARTTIME +
GameTime) / 86400)` + `:[/color]`, with `STARTTIME/VALUE` read from the `YEARS` table when the menu page
opens (`:53–55`) — the log page depends on that module global, which is why it never reads the table itself.

Port additions (rule 12): a missing `YEARS` table, an unknown quest condition, a cleared selection in either
list and every unauthored control are logged; upstream raises or prints.

Pinned by `r2035-pst-guijrnl.test.js` (17): the registry; the `YEARS` read and the menu wiring; both
"missing table" and "missing control" refusals; the four conditions plus the unknown one; the suffix-B
ending, the assigned fallback and the both-blocks-fail case; the rebuild-not-append law; the quests page
(filters, Back/Escape/focus, Done, the `SelectedQuest` binding, the event proxy); the `- <title>` list and
its cleared pane; the description select; the bestiary (known-only, class split, sort, the runtime
`CreateButton` frame and flags, `default` → `imageKnown` pictures, the PC/NPC switch); the log (250-frame
walk, the day header, the strref text, the focus) and its empty case; and the two top-window loaders.

## r2036 — PST's character generation and level-up page (`GUIScripts/pst/NewLife.py` → `pst/NewLife.js`)

PST's GUICG 0 is one script for two jobs, and the port keeps that shape: `openLUStatsWindow(svc, type,
levelDiff)` (`NewLife.py:39–152`) builds the page for chargen (`type` 0) or for a level-up (`type` 1), and
every press handler is a named export the CHU's `OnPress`/`OnMouseEnter` can reach, exactly like the Python
module-level functions.

- **The level-up form is TNO's alone** (`:46–51`): `LevelUp` is the `Type` argument, and the page returns
  without loading a window unless `GetPlayerStat(pc, IE_SPECIFIC) == 2` and `LevelDiff != 0`. Chargen instead
  calls `CreatePlayer("charbase", 1)` (`:53`).
- **The pools are the page's own module state**, not the character's: `TotPoints = 21` for chargen after
  seeding every stat to 9 (`:66–69`), `TotPoints = LevelDiff` with `StatLimit = [25]*6` for a level-up
  (`:60–65`), and `StatLowerLimit` is captured from the actor's _base_ stats on the level-up path (`:63`) but
  stays `[9]*6` on chargen (`:28`). The port mirrors that with `getPlayerStat`/`setPlayerStat`'s base flag —
  `base = 1` maps to `actor.getBase`, so a level-up's floor is the unmodified stat.
- **The STR row is a ladder, not a number.** `strPress` walks `extras = (30, 60, 90, 99, 100)`: 18/0 → 18/30,
  18/30 → 18/0, 18/100 → 19 and back, 19 → 18/100, anything else ±1 (`:251–280`); the description then reads
  `strmod[s]` and adds `strmodex[strEx]` when `s == 18 and strEx` (`:282–290`), swaps to-hit and damage when
  to-hit is 0 (the STR 16 row prints one number, `:284–287`), and prints the **19** row when `strEx > 60`
  (`:292–293`) — a description-only substitution, the stat stays 18/xx.
- **AC and HP are previews this page computes itself** (`:167–183`): level-up reads the actor's
  `IE_ARMORCLASS`/`IE_HITPOINTS`; chargen starts at 10/20 and applies `−(DEX − 14)` above 14 and
  `(CON − 9)·2` plus `(CON − 14)` above 14. Accept on chargen writes `hpinit[CON].HP` to `MAXHITPOINTS` and
  `HITPOINTS = x + 100` (`:211–217`) before `FillPlayerInfo(1)`/`EnterGame` (`:219–221`).
- **The 18/xx label and the ladder disagree on purpose**: the label prints `18/` + ("00" when `strEx == 100`)
  (`:157–162`), which is why `18/100` renders as `18/00` while the description row is 19.

Port additions (rule 12): a missing `abcomm`/`hpinit`/`strmod`/`strmodex` table, an unknown string ref and a
non-numeric stat all log; `pyFormat` (`{}`/`{n}`/`{{`/`}}`) stands in for Python's `str.format` on the TLK
description strings (`:294`, `:300`, `:322`) because the C++ engine hands the port a raw `GetString` result.

Pinned by `r2036-pst-newlife.test.js` (14): the registry; chargen's charbase/21/9 frame; the level-up gate
and its pool; the label formatter (18/45, 18/00, DEX/CON previews); Accept's spent-pool question, the
level-up close, the hpinit tail and the `EnterGame` call; Cancel's question and its disabled state; the six
description presses; the ladder in both directions; the strmod/strmodex formatting; and Increase/Decrease's
pool, limit and floor.

## r2037 — PST's right-click wheel (`GUIScripts/pst/FloatMenuWindow.py` → `pst/FloatMenuWindow.js`)

PST is the only Infinity Engine game with `HAS_FLOAT_MENU`, and its wheel is a module of seven modes
driving five slot buttons (`FloatMenuWindow.py:26–55`). The port keeps one exported function per Python
`def` (the GUI script dispatcher names them) plus the module state getters the tests read.

- **Opening pauses the game and hijacks the selection handler** (`:96–115`, `:207–213`): `OnClose`
  restores whatever `SelectionChangeHandler` was installed before, unpauses, and then _uses_ the row that
  was selected — quick item (`:104–105`), quick weapon (`:106–107`) or spell (`:108–111`). There is no
  Confirm press: closing the wheel is the action. The port reads the previous handler from
  `GUICommonWindows.getSelectionChangeHandler` instead of the Python closure capture, which is the same
  slot upstream.
- **The wheel is rebuilt, not reused**: `OpenFloatMenuWindow` calls `LoadWindow(3, "GUIWORLD")` every time
  (`:123`), deletes the redundant 6–10 band (`:179–182`) and re-binds the five slots' `ItemButton` var, font
  and anchor (`:184–191`) before painting. `PST` then pulls `SetButtonAnchor`'s inset to y=1 through
  `GUICommon.py:816`.
- **Weapons mode always ends with Guard in slot 0**: `UpdateFloatMenuItem` paints `10+i`, but `i == 4` calls
  `UpdateFloatMenuGroupAction(0)` (`:352–355`), which repaints _slot 0_ with `ACT_DEFEND`. So a quick-weapon
  wheel shows the four slots plus Guard and the identified item at index 0 is overwritten — upstream
  behaviour, pinned by the test rather than "fixed".
- **The two icon painters reset each other**: items use `SetSprites('AMGENS'|'AMHILITE', 0, 0, 1, 0, 0)`
  plus `SetItemIcon(..., 6)` (`:346–361`), spells clear `NO_IMAGE` and OR in `PICTURE` (`:396–402`).
  Both are ported literally.
- **Spells are paged through the encoded index**: `Spellbook.GetUsableMemorizedSpells` stores
  `SpellIndex + 1000 * (1 << BookType)` (`Spellbook.py:57`), `SetVarAssoc("Spell", …)` publishes it
  (`:417`) and `SpellPressed` decodes `Type = Spell // 1000`, `Spell % 1000`
  (`ActionsWindow.py:1142–1144`). The port's `decodeSpellIndex` is that decode, and `ActionsWindow.js`
  gained `pressSpell(pc, type, index)` because its SpellPressed replacement is a closure over the bound bar.
- **`UseSpell` double-shifts the book mask** (`:60` after `:325`): `spelltype` already holds `1 << book`,
  and `SpellCast(pc, 1 << spelltype, slot)` shifts again. Kept and cited (rule 1) — it is what the C++
  binding would receive too.
- **The spell-book gates read the class row, not the actor**: `CLERICSPELL == "*"` picks the mage book
  (`:317–321`, `:87–90`) and a missing `BOOKTYPE` makes the spell press a no-op (`:500–502`).

New canonical helpers this round (rule 4 — one home each): `Spellbook.getUsableMemorizedSpells`
(`Spellbook.py:32–73`), `GUICommon.usingTouchInput` (`:741–742`) and `GUICommon.setButtonAnchor`
(`:813–817`, now also used by `InventoryCommon.js`). `GUICommon.openFloatMenuWindow`'s PST arm calls the
facade's `openFloatMenuWindow` hook, which boot binds to the module — the previous "not ported yet"
refusal is gone (the r1638 pin was re-pinned to the hook).

Deviations (rule 12): the records press logs a refusal because PST's `GUIREC` is not ported yet; every
unauthored GUIWORLD control is logged instead of raising; `GUICommon.SetButtonAnchor`'s PST branch is
selected from the facade's `gameType`, the same check `GameCheck.IsPST` makes.

Pinned by `r2037-pst-floatmenu.test.js` (18): the constants; the no-PC refusal; the pause/target-mode/load
frame, tooltips, hotkeys and ignored handles; the deleted 6–10 band; the anchored NUMBER slots; SINGLE vs
GROUP mode selection; the five page buttons; the records refusal; the group actions (including close-then-act);
the weapons painter with Guard; `SelectItem`'s toggle and touch close; `refreshSpellList`'s book choice; the
spell row (icon, memo text, encoded `Spell` var, decode); the three `Use*` helpers; the OnClose use; the
pager wrap; the portrait pagers; and the mode switches with the touch dialog close.

## r2038 — PST's options pages (`GUIScripts/pst/GUIOPT.py` → `pst/GUIOPT.js`)

Eight pages and two packs in one upstream file (`:8–17`), all built on `GUIOPTControls`. The port keeps
one exported function per Python `def`; the two module-level `CreateTopWinLoader` values (`:85–86`) become
`toggleOptionsWindow`/`openOptionsWindow`, because the Python constants are closures over the `GemRB` global
the facade replaces.

- **The main page pauses once and force-saves** (`:34–35`): `GamePause(1, 1)` then `SaveConfig`, and it
  closes an open container window first (`:37`). Its Load Game label is whitespace-normalised —
  `" ".join(GetString(2592).split())` (`:52–54`) — to squeeze the German double space.
- **The GemRB-options button is laid out from the Audio button's frame** (`:80–81`):
  `AddGemRBOptionsButton(Window, frame, 115, 80, "OSSAVE")`, which is why the port asserts the created
  `Button` lands at `(frame.x + 115, frame.y + 80)`.
- **Audio Cancel restores a snapshot**: the seven volume/processing variables are read into a module
  dictionary when the page opens (`:145–146`) and written back only when the `Cancel` var is 1 (`:135–137`),
  then the ambients are refreshed (`:138`). `Done` keeps the new values — both are pinned.
- **The gamma sliders act as they move** (`:118–121`): brightness is the raw value / 5 (the 0–40 range
  `GemRB.SetGamma` validates, `GUIScript.cpp:10930–10950`) and contrast / 20 (0–5), so the port clamps to
  those and calls the facade's `SetGamma`.
- **The feedback page is a pair of shifted variables**: `Circle Feedback` is set from
  `GUI Feedback Level - 1` on open (`:219`) and written back as `+1` from its OnChange (`:243`); the five
  checkboxes are bits 1/2/8/32/64 of `Effect Text Level`, in PST's own order (`:234–238`).
- **The autopause page is seven bits of one variable** (`:258–264`) — "checkboxes OR the values if they
  associate to the same variable".
- **The key map is data, not a window**: a literal `key_list` of `(label, key)` pairs with `None` marking a
  section header (`:339–356`), 60 rows per page, headers painting the name cell cyan and leaving the key
  cell blank, actions binding both cells to `KeyAction` (`:399–416`). `OnActionLabelPress` (`:420–436`) is
  ported but deliberately unbound — upstream's two `OnPress` lines are comments (`:410`, `:415`).
- **The movie list is the `MOVIDESC` table**: options are column 0 of every row (`:464`), `SelectedMovie`
  starts at 0, and Play resolves the row _name_ (`:473`) — the movie resref — before `PlayMovie(key, 1)`.

New helpers in the shared `GUIOPTControls.js` (rule 4 — the canonical home upstream is
`GUIOPTControls.py`): `optHelpText` (`:133–141`, aliases `OPTHELP` and keeps the strref as the control's
value so mouse-leave handlers can restore it), `optBuddyLabel` (`:143–164`, PST paints the buddy with
`GPERBU10` and sets its text because only drawn pixels take events) and `hasMouseOver` (`:170–171`).

Deviations (rule 12): a missing `MOVIDESC` table is a logged refusal on both the open and the play paths
(upstream would raise on `GetRowCount`); `TrySavingConfiguration` logs a failed `SaveConfig` where upstream
`print`s; the quiet path when the page has no help textarea is logged by the shared helper.

Pinned by `r2038-pst-guiopt.test.js` (15): the key-list constants; the save-config log; the main page's
pause/save/buttons/squished label/version/extra button; the Quit and Load presses opening their windows; the
video page's help alias, Done/Cancel with PST's `Cancel` binding, modal and focus; the gamma mapping; the
audio snapshot and Cancel/Done; `UpdateVolume`'s two groups; the gameplay page's live tooltip delay and mouse
speed plus the PST page-button help; the feedback slider mapping; the autopause bits; the load/quit strrefs,
Save's `GC` gate, `QuitAfterSave` and `Start`; the key map's cells and bindings; and the movie list.

## 2026-12-07 — r2039: PST's record sheet, slice 1 (`pst/GUIREC`), and two seams it defined

`GUIREC.py` is the largest remaining PST script (1300 lines), so it lands in two slices; slice 1 is
`GUIREC.js:1–599` — the four window globals and the level-up module state (`:43–55`), `InitRecordsWindow`
(`:59–108`) and `UpdateRecordsWindow` (`:116–243`) with its nine help hotspots, the handlers
(`:249–364`), `GetCharacterHeader` (`:366–422`), PST's own `GetNextLevelExp` (`:425–435`) and
`GetStatOverview` (`:438–598`). The module is **deliberately not registered** in the
`GAME_SCRIPT_MODULES.pst` overlay yet: `OpenInformationWindow` and `OpenLevelUpWindow` are named rule-12
refusals, so a records press still reaches r2037's logged refusal in `FloatMenuWindow` rather than opening a
half-bound window. Slice 2 (the information/biography windows and the whole level-up chain, `:600–1300`)
registers it and deletes both stubs plus that FloatMenu refusal.

Four upstream laws the round pins rather than tidies:

- **TNO's header is per class** (`:373–390`): the Nameless One reads the level/XP _pair of his current
  class_ (`LEVEL`/`XP`, `LEVEL2`/`XP_MAGE`, or `LEVEL3`/`XP_THIEF`) and has no second class; everyone else
  is single-classed or a multiclass pair whose XP is **halved** (`:396`) and whose second row is
  `Classes.GetRowName(3)` unless `HasMultiClassBits` says 3 — the "fighter/mage" id — in which case row 0.
- **`GetNextLevelExp` is PST's own** (`:425–435`): below 20 it is `xplevel[Class, Level+1]`, at 20 and past
  it extrapolates `LVL21PLS[Class].XPGAP · (level − 19)` on top of the level-20 cell. The shared
  `LUCommon` helper stops at the last NextLevel column and answers 0, so this is not a duplicate but a
  different law — it stays local to the file.
- **The record rows are `GUIRECCommon.TypeSetStats` data, not layout**: `'s'` rows carry a _stat id_ (the
  formatter reads base and modified from the actor), `'d'` rows are already-resolved strings, and an
  all-zero block emits the PST "none" strref 41275 rather than a blank.
- **`18/xx`** is `%02d` of `STREXTRA % 100` (`:163–166`) and every label reddens when the modified stat
  differs from the base, white otherwise (`:171–173`).

Two port additions, both marked at the call site and recorded as **GR-1** in `found-issues.md`:

1. The state row's `states.NAME_REF` is read with `GTV_REF` upstream (`:469`) and pushed into a `'d'` row,
   so GemRB would print the bare strref digits; the port resolves it through `GetString` first.
2. The faction/alignment help cells are likewise `GTV_REF`s that upstream concatenates into a `str + int`
   (`:254`, `:267`) — a Python `TypeError`; `helpText` resolves them.

Seams reused, not invented: `getValidSkill` (`GUIRECCommon.py:486–500`) needs `clskills` and the class/kit
row, so `GetStatOverview` threads `tables.ClassSkills` into it; `TextArea.Append` is the port's
`appendText`, and `.format(bon1, bon2)` is `pst/NewLife.js`'s `pyFormat` — the same `{}`/`{0}`/`{1}`
semantics, reused instead of re-implemented.

Pinned by `r2039-pst-guirec.test.js` (20): the init wiring and the nine hotspots; the `abcomm` refusal; the
level-up gate; name and STATS portrait; AC/HP/HP-max with their strref tooltips; the six stats with
`18/51`, red vs white; the race row's three arms plus the plain `SPECIES − 1`; sex/class; the alignment
frame `(3·18//16 + 18%16) − 4 = 1` and its help; the faction frame and help; the overview ↔ hotspot
switching; the strength row's formatted bonuses and the plain `-1` form; the other five hotspots' columns;
TNO's header; a multiclass pair's halved XP and lowercased rows; `GetNextLevelExp` below and past 20; the
overview's class block, AC/"p", resistance/"%", APR `1½`, THAC0 `'s'`, no backstab for a fighter and no
free-slot row; TNO's free slots and the cleric's `4239` bonus row; the two rule-12 refusals; and the state
getters/reset.

## 2026-12-07 — r2040: PST's information and biography pages, and the facade's missing `GetPCStats`

`pst/GUIREC.js` slice 2 ports `GUIREC.py:600–740`, the two pages the record sheet's buttons open:

- **`OpenInformationWindow`** (`:600–707`) — GUIREC:5. Its four distinct laws: the two party shares are
  Python's floor division of the PC's kill totals over the party's (`:661`, `:667`), so 300 of 1000 XP is
  `30%` and a party with no kills answers `0%` rather than dividing; the strongest-kill row answers the
  PST "none" strref **41275** only for the sentinel `BestKilledName == -1` (`:644–646`); the time row is
  the pair `SetCurrentDateTokens(stat, True)` (tokens only) + strref **41277** (`:648–650`), which is why
  the label must be resolved _through_ `GetString` for `<GAMEDAYS>`/`<HOUR>` to appear; and the eight
  value labels are repainted white on every open (`:677–700`) — upstream sets them unconditionally, so a
  label the pack did not author is a logged refusal here instead of a silent skip.
- **`OpenBiographyWindow`** (`:708–740`) — GUIREC:12, the `bios.2da` `BIO` cell of the PC's `SPECIFIC`
  row cast through `int()`. Missing table, missing row and missing window are three separately named
  logs (upstream raises on the first two).
- **The toggle pair** (`:604–611`, `:712–718`): a second press on either page closes it, but the
  information page closes a biography _on top of it_ first, and closing the biography re-shows the
  information page's grey modal shadow. Both are pinned as state transitions, not just as text.

**FA-21 (fixed here).** The facade had no `GetPCStats`: `GUIScript.cpp:5721–5772` is ported in
`GUIScript.js`, but no facade object exposed it, so a GUI script written against the facade could not
read the performance dict at all (PST's page would have been a silent no-op, and IWD2's would have kept
its "no PCStats" refusal). The facade now carries `getPCStats`, and the binding accepts **either** a
party slot (what upstream's Python holds) **or** the actor handle the port's scripts carry — the same
actor/integer convention the rest of the port uses. Pinned by `r1720-python-bindings-gui.test.js`.

**FA-22 (recorded, not fixed).** While checking whether IWD2 already used that dict I found the whole
`iwd2/` GUI-script family calling a facade shape that does not exist anywhere in the engine: 67 sites in
`iwd2/GUIREC.js` alone use `svc.GetVar`/`svc.GetString`/`svc.GetPCStats`, i.e. Python's capitalised
binding names, while every facade in `boot.js` is lowercase camel and defines no capitalised key. Those
pages therefore throw under a live IWD2 boot and only pass because each unit test's fake `svc` authors
the capitalised names. Fixing it is the IWD2 milestone's own round (plan §10): it needs a per-call-site
audit plus a live-boot pin, not a blind rename inside a PST round.

Pinned by `r2040-pst-guirec-info.test.js` (11): the GUIREC:5 load and its two buttons; the name, class,
kill, time (with the real `GAMEDAYS`/`HOUR` tokens from a 3-day 2-hour clock) and favourites; the
`-1`/`41275` sentinel row; the two party shares and the zero-total case; the eight white labels; the
Done toggle; the biography's `bios.2da` row, its Done toggle and its modal; and the six logged refusals
(no stats, no GUIREC:5, no GUIREC:12, no `bios` table, no `bios` row, closing a biography with no
information page under it). `r2039-pst-guirec.test.js` keeps 19 (its combined refusal test became the
Level-Up-only one) and `r1720` gains the actor-handle assertion.

## 2026-12-07 — r2041: PST's level-up arithmetic (GUIREC slice 3a) and upstream's proficiency quirk

`pst/GUIREC.js` slice 3a ports everything `OpenLevelUpWindow` computes before it paints, so the window
round can stay about wiring: `GetNewTNOSaves` (`GUIREC.py:1184–1217`), `IsNewMaxTNOLevel` (`:1220–1224`),
`GetSingleClassHP` (`:1226–1251`), `GetConHPBonus` (`:1253–1269`), `GetThac0` (`:1271–1279`),
`GainedWeapProfs` (`:1281–1297`) and `RedrawSkills` (`:881–888`).

Four laws worth naming, each pinned rather than tidied:

- **TNO's saves are a best-of-three.** `GetNewTNOSaves` reads `SAVEWAR`, `SAVEWIZ` _and_ `SAVEROG` at each
  class's own level (the levelling class at the level being reached) and keeps the lowest value per row;
  a class at level 21 or past it is skipped because the tables end there. So the answer is the
  per-row minimum across all three, not the levelling class's table.
- **New ground, not raw levels.** `IsNewMaxTNOLevel` compares the level being reached with
  `max(Level - LevelDiff)` — TNO's previous best in _any_ class — and `GetSingleClassHP`/
  `GetConHPBonus` use it twice: repeats pay a flat 1 HP and no CON bonus, and only the genuinely new
  levels roll `hpclass` → the per-class table (`SIDES`/`ROLLS`/`MODIFIER` through `core->Roll`, with the
  _row_ clamped at 20 while the level keeps climbing).
- **`Level`/`LevelDiff` are arrays.** Upstream's `LUCommon.GetNextLevels` answers one entry per class and
  the helpers index them positionally, so the module state (and `getLevelUpState`) now carries arrays;
  r2039's pin was re-pinned to that shape.
- **`RedrawSkills` treats an unset `SkillPointsLeft` as locked.** `GetVar` answers `None` for a missing
  key and `None == 0` is false upstream, so "no variable" must not unlock Done. The port compares
  `=== 0` rather than `?? 0` for exactly that reason.

**GR-2 (recorded as `disproven`, mirrored).** `GainedWeapProfs`' first arm tests
`avatar_header['PrimClass'] != "FIGHTER"`, but `GetCharacterHeader` lowercases `PrimClass` before storing
it (`:420–421`), so the arm is always true for TNO: GemRB never grants him proficiency points, neither
from `charprof` nor from the after-level-20 one-per-three-levels rate. That is upstream's behaviour, and
parity is the law, so the port mirrors it with a comment naming the quirk and a pin that would fail if
someone "fixed" it locally. A real fix has to change GemRB first.

Pinned by `r2041-pst-guirec-level-helpers.test.js` (14): the three-table save minimum and the level-21
skip; TNO's new-ground maths both ways; the HP roll, its level-20 clamp and the flat repeat; the CON
columns and the paired halves; THAC0's clamp; `charprof`'s level-row/name-column shape; TNO's
zero-points arm; the after-20 rate; and `RedrawSkills` with 0, a positive pool and an unset variable,
plus each helper's logged refusal when its table is missing.

## 2026-12-07 — r2042: PST's level-up accept and specialisations (GUIREC slice 3b, part 1)

`AcceptLevelUp` (`GUIREC.py:741–783`) and `HandleSpecializationBonuses` (`:785–879`) are the half of the
PST level-up chain that writes the actor; the window that calls them (`OpenLevelUpWindow`, `:890–1183`)
is the next round. Both are ported as written upstream, with the module state the window will read.

- **The class level goes where `LEVEL_STATS` says.** Upstream picks the stat with
  `LEVEL_STATS[switcher_class]` and falls back to `IE_LEVEL` when the class has no row
  (`:753–762`) — the switcher being the class the _chosen_ proficiency belongs to, resolved through
  `namelessOneClass` and the `clastext` row name. The port reproduces that two-step lookup instead of
  guessing a stat from the class id, so a kit or a dual-class shape lands where GemRB lands.
- **Both HP pools are written, and the repeat is flat.** `hp` and `hp2` take
  `GetSingleClassHP(... )` — the same helper that already pays a flat 1 HP on a repeat level — so the
  AC/HP in the record sheet and the level-up preview can never disagree.
- **Specialisation is a matrix of strings, not of numbers.** `HandleSpecializationBonuses` looks the class
  up in `GLOBAL("Specialist")` (1–9), bumps the matching stat or grants the class's first bonus, then
  floats `FloatMessage(<globalID>, strref + 1000000)`. The port keeps the `+1000000` and the `GLOBAL`
  read verbatim; the messages live in `SPECIALIST_MESSAGES` keyed by the stat they describe.
- **`setGlobal` is a host facade, because upstream's `GLOBAL` is a script-runtime write.** GemRB reaches
  it through `GameScript::SetVar`, which resolves the sender's `LOCALS`/`MYAREA` scope; the port's
  scripts carry the same actor/area handles, so the binding delegates to
  `script.runtime.variables.setVariable` with the scope the sender implies, and logs (rule 12) when the
  runtime or the sender is absent instead of dropping the write silently.

Pinned by `r2042-pst-guirec-accept.test.js` (14): the five save writes and the two HP pools; the
proficiency pool against `FREESLOTS` and the overflow into the chosen weapon; the `LEVEL_STATS` and
`IE_LEVEL` arms; `skills.save()` + `saveNewSpells` + the window close and the skill-window hand-off with
its characteristic points; the `GLOBAL("Specialist")` 1–9 lookups and their float messages; and the
logged refusals when the class table, the level row or the runtime is missing.

## 2026-12-07 — r2043: PST's level-up page closes the chain (`pst/GUIREC` complete)

`OpenLevelUpWindow` (`GUIREC.py:890–1183`) is the last piece of PST's record sheet: GUIREC:4 with
Accept, the avatar/class/AC labels, the five saving throws, both HP pools and the overview text. With
it the module is registered in the `GAME_SCRIPT_MODULES.pst` overlay and
`pst/FloatMenuWindow.js`'s records press opens the page (its old named refusal is gone).

- **Two `LUCommon` helpers were missing and are now ported.** `GetNextLevels` (`LUCommon.py:27–59`)
  is the only place that knows TNO draws from three separate XP stats (`IE_XP`/`IE_XP_MAGE`/
  `IE_XP_THIEF`) while every other character divides its XP by the class _count_; `GetLevelDiff`
  (`:61–78`) applies `max(0, Level - current)` with the dual-swap's stat order. The PST page is their
  first caller, but the law is generic — the helpers live in `GUIScripts/LUCommon.js`, not in the
  game's file.
- **Upstream's level-count loop needs a progress bound.** `while avatar_header['XP'] >=
GetNextLevelExp(NextLevel, Class)` (`:999–1001`, `:1049–1052`, `:1076–1079`) terminates only
  because the PST `GetNextLevelExp` (`:425–436`) extrapolates past level 20 with `LVL21PLS`'s XPGAP.
  A class row whose XPGAP is 0 makes the Python loop spin forever, so the port requires the threshold
  to _rise_ at every step and otherwise stops with a logged warning (rule 21). The bound is the
  helper's own arithmetic, not an invented iteration cap.
- **`LevelUp.getNewSpells` takes the port's `(old, new)` pair.** Upstream reads
  `Level`/`LevelDiff` out of its module globals; the port's helper takes `{name, level, newLevel}`
  objects, so the page builds them from `getNextLevels`/`getLevelDiff` at the call site — the same
  arithmetic upstream performs on `Level1 = Level - LevelDiff` (`:988–990`).
- **`LUSkillsSelection.setupSkillsWindow` keeps its port signature.** Upstream's last two arguments
  are `classid, scroll`; the port injects `services` in that position (its `classid`/`scroll` live in
  an options object), so the PST call passes `{classid: 0, scroll: false}` — the same `0, False`.
- **GR-2 shows end-to-end here.** A TNO never gains proficiency points (`GainedWeapProfs` compares
  the lowercased `PrimClass` with "FIGHTER"), so the overview's generic proficiency line never
  appears for him; the page is pinned to that, not worked around.

Pinned by `r2043-pst-guirec-levelupwindow.test.js` (11): `GetNextLevels`/`GetLevelDiff` for a single
class, a multiclass pair and TNO's three pools; the avatar/class/AC labels and the Accept strref; the
save labels (a save never gets worse), both HP pools and the class die that rolled them; the overview
lines (HP, CON, THAC0 written on open, the specialist text, GR-2's missing proficiency line); the
multiclass arm's halved HP and both save tables; the two logged refusals; the flat-XPGAP bound; the
Accept wiring and Done gate; and the state the accept press reads. r2039's refusal pin became the
"no GUIREC:4" refusal it now is, and r2037's records-press title follows the wiring.

## 2026-12-07 — r2044: `TextContainer.cpp` read, and why the port's GUI cites were stale

§8's per-file loop reached the largest remaining seam file. The census flagged five of its 58 rows;
all five are faithful, and the read's real product was the cite sweep around them.

- **The flags were questions, and the answers were "no gap".** `ImageSpan::DrawContentsInRegions`
  scores OVERLOAD because the port's one body serves both upstream overloads; `RemoveContent`'s two
  rows are the 1-arg/2-arg pair the port spells `removeContent`/`removeContentInternal`;
  `DeleteContentsInRect` scores SHALLOW because the port carries a logged no-layout guard upstream
  asserts against (`:618`), which _adds_ branches while removing none; `AppendText` is the same
  overload-pair story and `TextContainer::DrawContents` scores _above_ upstream for the same reason.
- **The port's GUI cites had drifted because it was written against an older oracle.** The GUI files
  were ported before the `_blobs_/gemrb-master` checkout reached its current revision, so a doc block
  naming a function carried the span that function had _then_. `TextContainer.cpp` gained lines
  steadily (its `RemoveContent` was `378–382`, it is `396–399` now; `DrawContents` was `702–729`, it
  is `734–760`), so a single offset cannot repair them — each range has to be re-derived from the
  function the doc block names. This round did that for the 26 mismatches the census's span pairing
  reported, including the inline cites inside the bodies (`:392` → `:410`, `:600` → `:629`,
  `:609` → `:640`, `:636` → `:664`, `:725–727` → `:756–757`, `:728` → `:759`) and the two duplicated
  doc blocks the drift had left behind (`SizeChanged`, `FindContentForChar`, `setMargin`).
  `port-depth --cite-outside` now reports 0 for the file, down from 7.
- **The checker cannot see everything, so the read still matters.** Two doc blocks legitimately cite
  two spans at once (`TextSpan`'s ctors `:24–27`/`:29–32`, `DidFocus`/`DidUnFocus` `:816–826`) and
  stay as they are: the census pairs each with one overload, so its mismatch report will keep
  listing them. That is the documented limit of the instrument, not a defect to paper over.
- **A wrong claim, not a wrong cite (GUI-7).** The `LayoutInFrameAtPoint` guard was commented
  "upstream asserts a font (TextContainer.cpp:46)". Upstream asserts no font at all — it takes the
  holder `LayoutFont()` answers and asserts the _sizes_ it computes (`:60, :64, :71, :75`); line 46 is
  inside `LayoutFont`. The guard itself is a legitimate rule-12 seam addition (missing metrics must
  be reported, not dereferenced), so only the comment changed.

One side effect worth stating: the doubled doc blocks were also _double-counted_ by
`verify-status` as mechanical ports, so its population moves 971 → 970 with this round. That is a
corrected double-count, not lost coverage — the single surviving marker still names the same pin.

Pinned by `r2044-textcontainer-gui-rows.test.js` (12): the first-region-only image blit with the draw
offset; `RemoveContent`'s removal/parent-clear/layout-drop, its `doLayout` switch (false skips the
relayout, the 1-arg overload always asks from the removed slot) and the foreign-span `null`;
`DeleteContentsInRect`'s intersection loop with the RESIZE_HEIGHT reset plus its logged no-layout
path; `AppendText`'s empty-string no-op, alignment/colour inheritance and `TextLen` accumulation;
`DrawContents`' caret gating (editable + focused + inside), the sprite's own `Frame.y`, the `printPos`
advance and the logged missing-sprite refusal; and the two `SetMargin` overloads.

## 2026-12-07 — r2045: `TextArea.cpp` read — the selection index, and 17 more drifted cites

§8's per-file loop reached `core/GUI/TextArea.cpp` (48 rows, one flag).

- **The flag is compression, not a gap.** `SpanSelector::OnMouseUp` (`:187–202`) walks
  `subViews.rbegin()` to turn the clicked span into an option index; the port replaces the walk with
  `spans.indexOf(span)`. Those agree _because_ upstream resolves the same index through an equally
  reversed `TextAtIndex` (`:160–169`): the two reversals cancel, so the observable law is "a press
  selects the span under the pointer". The port keeps every index forward (the same law, one
  invariant fewer) and the new pin includes the last-span case, which is exactly where a one-sided
  "fix" toward upstream's iterator would start selecting the wrong option.
- **Seventeen more drifted cites, same cause (GUI-5).** The port was written against an older
  revision of the file, so doc blocks carried the spans of that revision: `SizeChanged` `78–95` →
  `78–100`, `UpdateScrollview` `311–348` → `311–358`, `AppendText` `446–515` → `446–510`,
  `UpdateState` `539–570` → `541–570`, `SetSelectOptions` `687–714` → `680–715`, `ClearText`
  `729–750` → `729–751` and the rest of the set, plus the inline pair inside `SetSpeakerPicture`
  (`253–257` → `254–258`) and `ClearSelectOptions` (`637–650` → `639–650`). Two cites deliberately
  cover two upstream functions at once (`GetMargins / SetMargins` `267–277`,
  `DidFocus / DidUnFocus` `582–587 + 589–594`) and now say so.
- **What the checker will keep reporting, and why that is fine.** `--cite-outside` still lists five
  hits, all class-level doc blocks the census attributes to a constructor row while they legitimately
  cite a _different_ function (`:102–115` KeyEvent+OnKeyPress, `:245–265` DrawSelf+SetSpeakerPicture,
  `:326` the `DIALOGUE_SCROLLS` check inside `UpdateScrollview`). Those are the documented limit of
  the instrument (r2044 recorded the same class for `TextSpan`'s ctors), not drift.

Pinned by `r2045-textarea-gui-rows.test.js` (13): the option spans in option order and the numbered
`"N. - "` prefix; press-to-select with the reported index and the last-span case; a press over no
span keeping the selection; the digit keyboard law and its refusals; the recolour of old/new spans
and the already-selected no-op; hover/leave restoring the plain _or_ selected colour; `textAtIndex`'s
bounds; the plain append; and a fresh `TextArea` having no options installed.

## 2026-12-07 — r2046: `Window.cpp` read — two folds confirmed, 15 cites re-derived

`core/GUI/Window.cpp` (47 rows) carried the seam set's last two census flags, and both are
compressions the port documents rather than gaps:

- **`TrySetFocus` (`:293–314`) is `setFocused` + `#changeFocus`.** Upstream's three exits are the port's
  three guards in the same order (same target; the target `CanLockFocus()` false; the current focus
  `CanUnlockFocus()` false), and the happy path calls the old view's `DidUnFocus` before the new one's
  `DidFocus`. The one shape difference is that upstream assigns `focusView = newFocus` on _every_ path
  — with `newFocus` still the old focus when a guard trips, so it is a no-op there; the port returns
  early instead, which is the same state.
- **`RegisterHotKeyCallback` (`:629–644`) scores SHALLOW on a dead branch.** Upstream looks the key up
  and erases it before `HotKeys[key] = std::move(cb)`; a `std::map` assignment replaces the value
  anyway, so the erase only costs a lookup. The port's `hotKeys.set(key, callback)` is the same law,
  and the guard that matters — `key < ' '` refused (`:631–633`) — is preserved.
- **15 drifted cites, the GUI-5 class again.** The port was written against an older revision, so its
  doc blocks named spans that have since moved (`Close` `27–46` → `31–52`, `DidDraw` `191–213` →
  `181–210`, `DispatchEvent` `489–611` → `485–616`, `SetPosition` `262–280` → `262–282`,
  `UseScaleBuffer` `718–736` → `718–735`, `OnMouseDrag` `658–669` → `656–666`, …). The two blocks
  that cite a _pair_ of upstream functions now say both spans
  (`FocusLost / FocusGained` `54–59 + 61–66`, `SubviewAdded / SubviewRemoved` `80–91 + 93–119`,
  `RegisterHotKeyCallback / UnRegisterHotKeyCallback` `629–644 + 646–654`). Doc-block mismatches for
  the file: 15 → 0.
- **What stays reported.** `--cite-outside` still lists 16 hits, all deliberate cross-references: the
  `DispatchEvent` doc names the sub-laws it dispatches to (`DispatchMouseMotion`'s `:350–384`,
  `:373–376`, `:379–381`, the key/touch arms at `:395–419`) and `onMouseLeave` cites the shared
  drag-radius test (`:372`, `:379–381`). Same instrument limit as r2044/r2045, recorded rather than
  "fixed" by deleting honest cross-references.

Pinned by `r2046-window-gui-rows.test.js` (9): the no-op focus set; the cannot-lock and cannot-unlock
guards each leaving the seat untouched and calling nothing; the happy path's old-then-new order;
`setFocused(null)`; the hotkey `' '` boundary both ways; a second registration replacing the first in
one map slot; `dispatchKey` reaching the window hotkey first; and `unRegisterHotKeyCallback` removing
only the callback that matches.

## 2026-12-07 — `IWDOpcodes`: spans re-derived from the census, the skill factory written out (r2047)

Plan §10 item 3 had no coverage left (r1963b settled that) and one measurable debt: the depth census read
`SHALLOW=1 UNCITED=63` for the plugin. Reading those 63 rows showed they were all **documentation**, never
behaviour, and the round settled them the same way r2044–r2046 settled `TextContainer`/`TextArea`/`Window`:
the census already parses the oracle into `name → span`, so the doc spans were **re-derived from the map**
rather than re-typed by hand (83 rewritten ranges, 15 new per-handler doc lines). The map is the authority
here because it is a parse of the same `_blobs_` checkout the cites name; a hand edit is exactly how the
drift got in (`fx_chill_touch` cited `:480–487`, really `:485–492`; `fx_umberhulk_gaze` `:907–950`, really
`:920–972`).

Three choices worth recording:

- **The `skillHandler` factory is gone.** Eight IWD2 skill modifiers shared one factory whose comment cited
  `IWDOpcodes.cpp:1149–1247`; upstream writes eight separate five-line `STAT_MOD` handlers at
  `:1943–2006`, and the shared cite was wrong for all of them. Rule 11 (stay close to the sources) and the
  census instrument agree here: a factory that hides eight opcode identities behind one comment is a
  compression the depth tool is right to distrust. They are eight explicit functions in upstream order,
  behaviour unchanged, all eight `NewStat` calls already pinned by `batch58-iwdopcodes.test.js` (whose own
  title carried the same stale range and was corrected).
- **Two `--cite-outside` hits were kept, not silenced.** `fx_barbarian_rage`'s body cites `:2903` for
  `static const ResRef FatigueRef` and `fx_shroud_of_flame2`'s cites `:1463` for `resref_sof1`/`resref_sof2`
  (`:1460–1464`) — both are file-scope statics declared _above_ their handler, so the cite is correct and
  outside the function span by construction. The doc blocks now say so. The instrument's report-only nature
  is the point: an honest cross-reference is not drift, and rewriting it to point inside the body would make
  the cite worse.
- **The last SHALLOW flag stays as a recorded false flag, threshold untouched.** `ChillTouchPanic`
  (`:496–515`) is a one-line-per-branch compression: `if (Parameter2) state = … else state = …` becomes one
  ternary, and the `TimingMode`/`HasFeature` arms are both there — the JS body scores **more** branch points
  than upstream (4 vs 3) and trips only the `LOC < 40 %` rule (5 vs 15 lines, because upstream spreads each
  statement on its own line). Per plan §14 a flag is cleared by a read plus a pin, never by loosening the
  ratio; the read is in [found-issues](found-issues.md) with the numbers, and r2045 already pinned this
  opcode's two arms.

Result: `node scripts/port-depth.mjs plugins/IWDOpcodes/IWDOpcodes.cpp` → `113 rows  bound=112/113
SHALLOW=1 UNCITED=0` (the unbound row is the `EffectDesc` table's `nullptr` terminator, not a handler), and
`--cite-outside` reports the two statics above. Verified with `batch58-iwdopcodes`, `r1456`, `r1514`
(registry: every `fx_` handler is still registered) and `r1590` — 53 tests, all green.

## 2026-12-07 — `View::SetFrame` split back into upstream's two steps (r2048)

`core/GUI/View.cpp` had been read twice (r1931's flagged rows, r1935's UNCITED sweep) and both times the
port's one-method `setFrame` was accepted as an equivalent fold of upstream's `SetFrame` →
`SetFrameOrigin` → `SetFrameSize` chain. Re-reading it for this round's census pass showed the fold was
equivalent only for frames that actually changed:

- **Upstream returns early, twice** (`View.cpp:612`, `:623`). A `setFrame` with the same origin and the same
  size therefore never reaches `MarkDirty`. The fold had no early returns and dirtied the view, so a no-op
  move requested a repaint of an unchanged view. That is invisible in a screenshot and cheap in a frame, but
  it is a different invalidation law, and the dirty flag is what `NeedsDraw()` (and therefore the whole
  `Draw` path and the VIEWS debug overlay's red/green) reads.
- **`OriginChanged` was dropped.** It is a virtual no-op with **no overrides anywhere in GemRB**
  (`View.h:116`) — grep of `core/` + `plugins/` finds exactly the declaration and the one call — so nothing
  was drawn wrong, but the hook belongs to the shape of `SetFrameOrigin` and is now there (a marked no-op
  with the cite) so the method reads like upstream's.
- **The size comparison is raw, the clamp comes after** (`:623` vs `:626–627`). The fold compared the
  clamped size against the stored one, which quietly fixed an upstream quirk: a permanently-negative
  request never converges upstream — every call compares `-5` with the clamped `0`, runs the body and fires
  `SizeChanged`. The port now keeps the quirk, and the pin asserts it, because "upstream looks wrong here"
  is not a porting reason (rule 13) and a later reader should see the behaviour on purpose.

The dirty law that survives is upstream's: an origin change dirties from `SetFrameOrigin` (`:616`) and a
size change dirties from `ResizeSubviews`' trailing `MarkDirty` (`:601`) — the same trailing call r1935 had
to add. `setFrameSize` is a real body again (the census's STUB flag on it is gone), so the round's only new
test file, `r2048-view-setframe.test.js` (9), pins the two-step order, both early returns, the raw-vs-clamped
comparison, both `ResizeSubviews` arms (a single side moves, both sides stretch), both `MarkDirty`
overloads, the redundancy of `ContainsView`'s direct-child test, and that `setFrameSize` alone resizes.

## 2026-12-07 — `Interface.cpp` read to the last key, and the census learns about shims (r2049)

`core/Interface.cpp` was the largest flagged file left in the engine (12 flags, 10 of 166 rows). The read
found nine of the ten are the port's structure, not gaps, which is worth writing down because the same three
shapes will keep appearing in later censuses:

- **A law split into named functions.** `InitAudio` (six `initAudio*` steps plus the tail), `LoadGemRBINI`
  (`loadGemRBFeatures` + `loadGemRBINIScalars` + boot's resref/tooltip/palette consumers), `ReadGameTimeTable`
  (`TimeStruct.readGameTimeTable`), `SanitizeItem` (`Inventory.sanitizeItem`) and `Roll` (`RNG.roll`) all
  score SHALLOW or FEATURE-DROP on the row the census pairs with the thin entry point, while the bodies that
  carry the branches and the feature checks sit one call away, with their own cites. Before treating such a
  row as a gap, grep for the callee.
- **An overload pair.** `GetString` (`:1376–1379` is the `HCStrings` form) and `ReadItem` (`:3221–3227` is
  the allocating wrapper) are both one-line compositions upstream; the port keeps the real overload and
  composes the other at its call sites. Nothing is missing.
- **A delegation wrapper.** `Roll`, `SanitizeItem` and the two `GetMessage*` getters forward; the interface
  exports keep upstream's names (rule 2's faithful-mirror goal) while the law lives in its canonical module.

The one thing that was missing: **IF-1**. gemrb.ini's `[resources] WindowTitle` (`:1545–1555`) is the only
key of `LoadGemRBINI` the port never reads, because its consumer is `config.GameName` → `CreateDisplay`
(`:457–465`) and the port's display-creation seam is test-only today (the host builds its own canvas).
Reading the key without a consumer would be inert, and porting the title before the mechanism that shows it
is exactly the ordering rule 13 forbids, so the row is recorded as `open` with the condition that closes it.

The round also fixed the instrument, because the read exposed a lie in it (**LB-4**): `followForwarder`
measures a one-line shim's _callee_ (right — the shim is not the body), but the cite that names the upstream
function lives in the shim's doc block, so every faithful delegation scored UNCITED. The row builder now
credits the shim's doc block when it covers the row's span (the same `citeCoversSpan` test the rest of the
census uses), bounded by the existing `FORWARD_LIMIT`. Engine-wide UNCITED went 9 → 7 with no other flag
moving, and `scripts/port-depth.test.js` pins both directions — a covering cite counts, a cite naming a
different span does not.

## 2026-12-07 — the opcode census asks the helpers, and PST's spans are re-derived (r2050)

`plugins/FXOpcodes/FXOpcodes.cpp` was the next-largest flagged file (8 flags over 334 rows, 48.3 % depth) and
every flag turned out to be about _where_ the census looks, not about missing opcode behaviour: two factory
rows whose law lives in the `pre` function they are handed (`chrPre`/`strPre`), one handler whose
`RULES_3ED` arm is a named helper (`diseaseSlowArm`), one whose `IWD_MAP_DIMENSIONS` choice is a boot seam
(`panicFlee`), and four compressions that are faithful bodies (one statement per upstream line, or a shared
prelude pulled into `eyeOfFortitude`).

Two of those were the instrument's fault and are fixed (**LB-5**), in the same spirit as r1954's fix on the
regular path:

- **The opcode path never filled `helperText`.** `censusOpcodes` went straight from `jsFunctionMetrics` to
  `flagsFor`, so any feature check the handler moved into a named helper counted as FEATURE-DROP. It now
  runs `helperBodiesFor` for function, factory and inline rows alike.
- **A factory row's arguments are part of its body.** `makeMainStatModifier(IE_CHR, chrPre)` keeps the PST
  de-dup and the IWD 18/00 clamp in `chrPre`/`strPre`; `parseHandlerExpr` now returns the call's `args`, and
  `factoryArgBodies` reads the bodies of the identifiers among them (unknown names such as `IE_CHR` are
  skipped, the same rule `helperBodiesFor` follows; bounded at 8 bodies).

Engine-wide FEATURE-DROP went **8 → 5** with no flag increasing anywhere, and the one remaining opcode
FEATURE-DROP (`State:Panic`) is the boot seam, which the census cannot follow by design — a service seam is
listed as such rather than taught to the scanner.

The same pass swept `plugins/PSTOpcodes/PSTOpcodes.js`: its 19 handler doc spans were written against an older
oracle revision (`fx_prayer` `:573–600` → `:1073–1105`, …), which had put three faithful bodies in UNCITED.
Re-derived from the census map, the plugin is now **clean** (0 flags, `--cite-outside` 0), so all three
opcode plugins read clean except FXOpcodes' recorded artefacts.

## 2026-12-07 — the census sweep closes: 66 flags, 66 verdicts (r2052)

Nine rounds after it started (r2044–r2052), the flag-by-flag sweep of `port-depth`'s output is finished: all
**66** engine-wide flags have been read, and not one of them was missing behaviour. The distribution is worth
recording because it says what the instrument is _for_: 60 are the port's own structure — a law split into
named functions, a limbed body extracted into `#`-private helpers, an overload pair, a one-line delegation to
a canonical module — and four are the instrument's own blind spots, each now fixed where it could be fixed
(**D-1** class-aware pairing, **LB-2** `static` formatters, **LB-4** forwarded-shim cites, **LB-5** opcode
helper and factory-argument bodies). Two more are deviations that already had their records (`AC-1`'s
`GameType` gate, `TTFFontManager`'s one-call face seam, `VFS`'s mmap surface). What the sweep actually found
in code is one open item (`IF-1`, blocked on display creation moving into the engine) and one doc defect:
`TextArea`'s joint `DidFocus / DidUnFocus` block wrote its second range as a bare `+ 589–594`, which the cite
parser cannot read, so a faithful one-liner read as UNCITED. Both ranges now carry the file name.

That is the intended way for the census to end: it is a **reading order**, not a task list (§14's first risk
is a padded body passing the ratio; the reverse — a faithful body failing it — is why every flag needs a
human read before it counts). With the list read out, later rounds take their work from somewhere with
authority to name it: a failing pin, a `pending` ledger row, an oracle gap found while porting a new file, or
one of the milestone items (IWD2/PST live checks, both short of real data).

The sweep also leaves the instrument better than it found it: two false-positive families (shim cites,
opcode helper text) and one false-negative family (factory arguments) are closed, each with a pin in
`scripts/port-depth.test.js`, and `port-depth --check` still reports 0 drifted / 0 unresolved over the ledger.

## 2026-12-07 · r2053 — display creation moves into the engine (IF-1: `WindowTitle` becomes the window title)

The census sweep's last open row was not a missing read but a missing **caller**. Upstream
never leaves the window title to the host: `LoadGemRBINI` fills `config.GameName` from
`[resources] WindowTitle` while the default still stands (`Interface.cpp:1545–1553`, the read
defaulting to `GEMRB_STRING`), and the constructor hands that string to
`VideoDriver->CreateDisplay(Size(config.Width, config.Height), config.Bpp,
vars.Get("Full Screen", 0), config.GameName.c_str(), config.CapFPS == 0)` (`:451`, `:457–465`),
whose failure is `ThrowException("Cannot initialize shaders.")` (`:465–467`). The SDL driver
makes the argument the window title (`SDL20Video.cpp:140`). The port had the whole ported
mechanism — `Video.createDisplay` (`core/Video/Video.js:248–262` ← `Video.cpp:39–52`),
unit-tested — and no production caller: each host built its own canvas at construction with
`""`. So the read was inert and the row stayed open.

Rule 13's order (port the mechanism → make it the visible path → delete the stand-in) applied:

- `InterfaceConfig.js` gains `GEMRB_STRING` (`InterfaceConfig.h:20`; the port keeps the bare
  name and lets a host append its own version, where upstream's define bakes in the version);
  `CoreSettings.GameName` uses it.
- `loadGemRBFeatures(ini, config)` fills `config.GameName` (`Interface.cpp:1545–1553`),
  keeping upstream's missing-key (`"GemRB running GemRB"`) and empty-value
  (`"GemRB running unknown game"`) branches, and never overwriting a name the host set.
- `boot.js` calls the display seam right after `initVideo` (`Interface.cpp:457–465`) with all
  five upstream arguments and throws on `GEM_ERROR`.
- The adapters apply the title: `createDriverDisplay(title)` in `platform-web`'s canvas and
  pixi drivers routes it through `SetWindowTitle` (`Video.h:121`, i.e. `SDL_SetWindowTitle` /
  `Emscripten_SetWindowTitle`). An empty title — the surface a host builds at construction,
  before boot knows the game — leaves the page title alone.

**Deviation, recorded at the call site:** the display size is the driver's own `screenSize`,
not `Size(config.Width, config.Height)`. This host's canvas _is_ the window, and boot receives
a partial config from `apps/game` (the same reason `engineScreenSize` exists, r1699); a driver
that is told a size its surface does not have would clip against the wrong rectangle. Every
other argument — bpp, the "Full Screen" var, `CapFPS == 0` → vsync — is upstream's.

`loadGemRBINI`'s two-way bg2ee/bg2 table selection is untouched: IWD2's and PST's own
`WindowTitle` values arrive with those games' rounds.

Pin: `packages/engine/test/r2053-interface-display-title.test.js` — the four `GameName`
branches, the boot-level call (`"GemRB running Baldur's Gate 2"` on the keyless bg2 harness,
`"GemRB running Baldur's Gate 2 EE"` under `gameType: "bg2ee"`, so the title follows the
game's own table per rule 15), and the `Cannot initialize shaders.` refusal. **IF-1 closed**;
the row is archived.

## 2026-12-07 · r2054 — `LoadGemRBINI` reads the running game's own setup

`LoadGemRBINI` never names a table: it asks the resource manager for the `gemrb` resref
(`Interface.cpp:1499`) and the mounted `unhardcoded/<GameType>` set answers (`:388–402`). The
port has carried the same sets as data since r1961 (iwd2) and r2020 (pst), but `boot.js`'
`loadGemRBINI` still chose between bg2ee and bg2 with a ternary, so an IWD2 or PST boot parsed
BG2's `[resources]` — and that section is the function's entire input: every `GFFlags` feature,
`FistStat`, `StepTime`, `MaxFXOpcode`, the cursor/font resrefs and the palettes. Both games'
branches (`3EdRules`, `PSTStateFlags`, and everything gated on them) could therefore never be
taken by their own boots, which is precisely what rule 15 forbids in the other direction.

`GEMRB_INI_BY_TYPE` now maps `bg2`, `bg2ee`, `iwd2` and `pst` to their vendored sets, and a
type with no set (the unsequenced packs of §12: `bg1`, `how`, `iwd`) keeps bg2's setup with a
logged warning — the old silent fallback made visible (rule 12). Nothing about BG2:EE changes:
its table was already the one read, and the pin keeps a bg2ee case beside the two new ones.

Pin: `packages/engine/test/r2054-gemrb-ini-per-gametype.test.js` — the titles
("GemRB running Icewind Dale 2" / "… Planescape: Torment" / "… Baldur's Gate 2" / "… Baldur's
Gate 2 EE", which proves _which_ ini answered), `RULES_3ED` on iwd2 only, `PST_STATE_FLAGS` on
pst only, `HAS_EE_EFFECTS` on bg2ee only, and the fallback warning. Recorded as **GFF-1**.

## 2026-12-07 · r2055 — text decoding: one law (`Interface::TLKEncoding`) instead of two guesses

`Interface::LoadEncoding` (`Interface.cpp:1606–1629`) exists to fill one struct, and the port had it
— but two other rules were doing its job, and both were BG2:EE-shaped:

- boot froze `const gameEncoding = gameType === "bg2ee" ? "utf-8" : "windows-1252"` and handed that
  string to the CRE/GAM/TLK seams, so **bgee/iwdee/pstee** text decoded as windows-1252;
- the TLK cache chose the charset by the _path_ it found `dialog.tlk` at (root → windows-1252,
  `lang/xx_YY/` → UTF-8), which matches BG2:EE by accident and nothing else.

Both now ask one exported function, `textEncodingLabelFor(gameType, config.Encoding)`, which is
LoadEncoding's law spelled out in one place: an EE game type is UTF-8 by suffix (`:1608–1612`);
otherwise the `config.Encoding` table from the vendored `unhardcoded/shared` set — the same INI
upstream opens through the mount, `chinese/japanese/korean.ini` — decides; otherwise the
`EncodingStruct` default ISO-8859-1 (`StringConversion.h:13–18`). The TLK cache takes it as a
`textEncoding` option (a standalone cache, e.g. a preview, still defaults to the classic charset),
and every importer seam reads it at use time rather than at boot's line 2552.

Two defects fell out of following the law through:

- **`EUCKR` had no decoder label.** `korean.ini` says `TLKEncoding = EUCKR` — an iconv name, not a
  WHATWG label, and `Tlk.getStringSync` built `new TextDecoder("EUCKR")` directly, so the first
  Korean string threw `ERR_ENCODING_NOT_SUPPORTED` (seen at boot as a `RangeError` inside
  `probeEndingNewline`). `StringConversion` now owns the mapping (`EUCKR → euc-kr`; GBK/BIG5/SJIS/
  UTF-8/ISO-8859-1 are already labels) and the TLK importer decodes through that one home.
- **An unreadable charset was silent.** The old catch returned `""` at DEBUG, so a mislabelled
  encoding looked exactly like an empty talk table; it is an ERROR now (rule 12) that still reads.

Pin: `packages/engine/test/r2055-text-encoding-law.test.js` — the label per game type and per
`Encoding` table, the three charset decodes, a BG2:EE boot over a UTF-8 `dialog.tlk`, a classic boot
over the same text in windows-1252, and a `korean` boot decoding EUCKR bytes (which is the pin that
would have caught the RangeError). The test helper `buildTlk` gained an `encode` hook so a fixture
can carry any charset. Recorded as **GFF-2**; plan §15 item 6 now lists the read-out era's three
"law with two homes" rounds.

## 2026-12-07 · r2056 — `GameCheck` is the one home for the game-family questions

`GUIScripts/GameCheck.js` ports every function of `GameCheck.py` with its citation, and boot was
answering six of the same questions itself: `isAnyEE: gameType === "bg2ee"` in the `finishChargen`
options, in `prepareLevelUp`, in `levelUp` and in the GUIScripts façade's `isEE`; `isBG1:
gameType === "bg1"` beside three of them; the chargen BIO strref behind `bg2 || bg2ee`; and one
`gameType === "iwd2"` special case.

The module's answer is not the shortcut's: `IsAnyEE()` is
`IsBG2EE() or IsBGEE() or IsPSTEE()` (`GameCheck.py:51–52`) — bgee and pstee included, IWD:EE
deliberately not. So the four `isAnyEE` sites read `false` for every EE install that is not
BG2:EE, and the same held for `IsBG2OrEE` (:39–40) and `IsIWD2` (:27–28).

Every site now reads `guiGameFamilyFlags()`, the object boot already built from the ported module
over one bounded resource probe — so there is one evaluation, one probe cache and one law. The
explicit-bg2 autodetect gate (`bg2/Autodetect.py:18–29`) asks `isBG2({ gameType })` directly
because it runs before GameData exists and needs nothing but the type. The name collision between
the ported `bg2/Autodetect.js` probe (`isBg2Demo()`, the `BG2Demo` flag) and `GameCheck.IsBG2Demo`
(the `GemRB.BG2Demo` attribute) is upstream's and is now commented at the call site.

Deliberately **not** changed: `auxOptions.combined`, still `gameType === "bg2ee"`
(`boot.js:5409`). Upstream's `CTlkOverride` has no `combined` flag — it is a port-only option on
`TlkOverride` — so the faithful condition needs a real read of `TlkOverride.cpp`'s
`LocateString`/`GetAuxTlk` path; a feature test (`ALL_STRINGS_TAGGED`) would also switch IWD2,
which is a behaviour change that must not ride in on a dispatch cleanup. Recorded in
`found-issues.md` (GFF-3) as the next instance of the same family.

Pin: `packages/engine/test/r2056-gamecheck-single-home.test.js` — `IsAnyEE`/`IsBG2OrEE`/`IsBG1OrEE`/
`IsIWD2` over all eleven game types (including the IWD:EE quirk), the façade's `isEE` per booted
type, and the family object the façade carries.

## 2026-12-07 · r2057 — "combined" aux talk tables are the port's EE save reading, not a game type

The last literal family test in boot was `auxOptions.combined = gameType === "bg2ee"`. Reading the
oracle to settle it changed what the flag is:

`CTlkOverride` knows exactly one layout: the `default.toh`/`default.tot` pair
(`TlkOverride.cpp:23–31, 287–330`), with `ResolveAuxString` locating a strref in the TOH records
(`:251–284`), and `TLKImporter::GetString` consulting it **only** for reserved refs — the empty
ref, `>= OVERRIDE_START`, and the `BIO_START..BIO_END` window (`TLKImporter.cpp:359–372`). There is
no combined table anywhere in the tree. So `TlkOverride.js`'s combined branch (`COMBINED_ENTRY_SIZE`,
a `TLK V2`-style version) is the port's reading of how an **EE save** stores its strings — a real
format difference, but a port-side adaptation, which is exactly the kind of deviation rule 11 wants
stated at the seam rather than hidden behind `gameType === …`.

The EE save layout is a property of the game's feature set, and the same function had already
decided it that way two lines below (`gamOptions.enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)`).
One `const enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)` now feeds both: the aux format and the
GAM/SAV writer cannot disagree, and a game whose ini sets `HasEEEffects` gets the EE layout
regardless of its type name (which is what bgee/pstee will need).

`boot.js` now holds **no** `gameType === "…"` comparison at all; a scan test keeps it that way so
the family cannot grow a third home again (recorded as **GFF-4**). The mechanism pins stay where
they were: `tlk-override.test.js` (combined and TOH/TOT formats) and `gam-write.test.js`
(`hasEEEffects`).

## 2026-12-07 · r2058 — the census re-measure, and the three citations it still called missing

Six rounds of parity work (r2053–r2057) all touched code the census watches, so this round started by
re-measuring the whole engine instead of trusting the last statement: `port-depth --all --seams`
reported **44 files / 65 flags / 3 UNCITED**. The three UNCITED rows were all documentation, and all
of one shape — a faithful body whose doc block does not name its span:

- `Window.focusGained` and `Window.unRegisterHotKeyCallback` were documented only by a _joint_ block
  sitting above the first body of their pair (`FocusLost / FocusGained (…54–59 + 61–66)`,
  `RegisterHotKeyCallback / UnRegisterHotKeyCallback (…629–644 + 646–654)`);
- `ContentContainer.setMargin`'s second overload range was written `/ :288–291` after the file cite,
  which the cite parser cannot read — the same defect r2052 fixed in `TextArea`.

Each is now a doc block of its own with the full `File.cpp:NNNN`. No body changed: the three laws were
already faithful and already pinned (`gui-control-window.test.js:128,358–366`,
`gui-console-window.test.js:129`, `gui-controls.test.js:138`, `gui-draw.test.js:275`), which is why the
rows were documentation and not missing ports. The census now reads **62 flags, UNCITED 0**.

The round's real product is the generalization: [`lessons-learned.md`](lessons-learned.md) gains a
refresh entry after the six-round streak, with the two families worth a pre-flight check — **a law
with two homes** (the r2053–r2057 class, with the `rg 'gameType\s*==='` recipe and the ported-module
answer) and **the joint doc block** (one block per body, full file name per span, re-measure UNCITED
after any annotation pass).

## 2026-12-07 · r2059 — the classic data gate, run at last: one regression, three stale pins, one leaky fixture

`npm run test:data` (classic BG2 demo, `GRB_TEST_DATA=1`) had not been run during this streak — rule 8
wants it before a final commit, and it did its job: **3 failures against 8169 passes** on the first run
(two stale pins), then **2 against 8171** once they were re-pinned, and **8173 / 0** when the round closed —
none of those failures visible in the EE-default suite.

**One was a real regression from r2055.** `Interface::TLKEncoding` now gives a classic install
`ISO-8859-1` (`StringConversion.h:13–18`), but `recodedStringFromString` special-cased only the literal
label `"windows-1252"`, so `TlkOverride`'s writer took the mod-256 latin-1 projection while the reader
decoded through `TextDecoder` — whose canonical name for `ISO-8859-1`/`latin1` _is_ `windows-1252`. A
biography's `œ` came back as `S` and its `—` as `\x14`. The fix is not a second table but a single law:
`canonicalDecoderLabel(label)` wraps `new TextDecoder(label).encoding`, and the cp1252 branch asks it. An
unknown label keeps its spelling and falls through to the existing logged projection — one refusal line
per encoding, not two (that is why the new helper does not log: the caller already does, and GemRB's own
`RecodedStringFromWideStringBytes` logs once per failure, `StringConversion.cpp:94–124`). Pinned in
`r2055-text-encoding-law.test.js`; the `GRB_DEBUG_ENCODING` probe line added while chasing it is gone.

**Two pins had stopped describing the port** — `bam-font.test.js` still asserted the pre-unification
`fnt.glyphs.size` (`loadBamFont` returns a `Font` with an `Atlas` now) and `boot-scripts.test.js`
asserted that a Thieving self-click does not spend the mode, which the oracle contradicts
(`GameControl.cpp:2353–2355` has no self-checker, `:2585` calls `ResetTargetMode()` before the switch
queues `PickPockets([-1])`). Both re-pinned to the law; neither engine body changed.

**The guard's own fixture was load-sensitive.** `scripts/mem-guard.test.js` built its 320 MiB on a 10 ms
`setInterval`; with four workers and two suites the timers stretched past the test's 30 s wall-clock bound,
so the run reported `143` (the helper's SIGTERM) instead of the guard's `137`. The fixture now allocates in
one tick — the breach is visible on the next 250 ms snapshot on any machine, and the test runs in 308 ms
instead of 30 s. That is a pin made honest, not a ceiling moved: rule 22's 4 GB stands untouched.

Verified: `npm test` 7962 passed / 211 skipped, `npm run test:data` **8173 passed / 0 failed**, `npm run
check`, `npm run build:web`, `npm run port:report`. The classic gate stays green from here on; it is the
only suite that exercises the demo's latin-1 text end to end.

## 2026-12-07 · r2060 — `UseAsLibrary` is a `bool`: one shape for a flag with five homes

The census had four `FEATURE-DROP` rows left, and the first (`Interface::SanitizeItem`) turned out to
be an **instrument artefact**: the law is fully ported in `core/Inventory.js:143–187`, but
`core/Interface.js:2762` holds a bare-call wrapper and `port-depth`'s `followForwarder` only follows a
`return name(...)` body, so the census measured the wrapper (`loc: 1`) and read every feature branch as
missing. Recorded as **UAL-1** (`open`) — fixing it means resolving an import alias across scanned files,
which moves the census baseline, so it gets its own round.

Following the row's seam instead found a real defect of the family this streak keeps meeting: **one flag,
two shapes, five homes**. `core->config.UseAsLibrary` is a `bool` member upstream (`Interface.cpp:404,
456, 547, 561, 634, 1532, 3118, 3246, 3262, 3409`; `IWDOpcodes.cpp:1074`; `FXOpcodes.cpp:5319–5341,
5901–5911`). The port shipped it as:

- a **function** on `fxServices` (`() => Boolean(config.UseAsLibrary)`), which `FXOpcodes/handlers.js`
  then tested as a value — a function object is truthy, so `Protection:Spell2` could never `FX_ABORT`
  a same-resref re-apply (`FXOpcodes.cpp:5901–5911`) and `State:HoldNoIcon` returned `FX_APPLIED` for a
  non-matching IDS without holding (`:5319–5341`). Both are live BG2:EE behaviour, not tool-mode-only;
- **nothing** on `actorServices`, `mapServices` and the game-data services, so `SanitizeCharges`'
  library-mode early return (`Interface.cpp:3262`), `readItem`'s IWD gold roll (`:3246`),
  `GameData::ResolveRandomItem` (`:3409`), `Map`'s animation-sort and `initActors` skips
  (`Map.cpp:1718–1728`) and AREImporter's library branches were all dead — the injected `false` default
  won everywhere;
- a `bool` `false` default in each consumer's own `svc()` literal, plus one **fallback second home** at
  `TileMap.js:237` (`?? services.config?.UseAsLibrary`) that hid the drift.

The fix is the shape that matches upstream: the seam carries the `bool`, boot computes
`Boolean(config.UseAsLibrary)` once per bag (`fxServices`, `actorServices`, `mapServices`,
`createGameDataServices`), `IWDOpcodes.js:567` reads it instead of calling it, the `TileMap` fallback is
deleted, and a scan pin refuses a `useAsLibrary(` call form anywhere under `packages/engine/src` — the
same guard idea the r2056/r2057 family got. Pins in `r2060-use-as-library.test.js`: both handlers in
both modes, the boot bags (tiny boot for `fxServices` + game data; a real demo boot for the actor bag,
`Inventory.svc()` and `map.services`), and `AvatarRemoval` (`IWDOpcodes.cpp:1074`).

Lesson for the pre-flight list (added to `lessons-learned.md`): a flag that a dozen call sites test as a
value must reach them **as that value from one place**. A seam key that is a function on one bag and
absent on three is worse than a missing key, because the truthy object makes some readers think the
feature is always on while the rest think it is always off.

Verified: `npm test` 7968 passed / 0 failed / 211 skipped; `npm run test:data` **8179 passed / 0 failed**;
`npm run check`, `npm run build:web`, `npm run port:report`; `port-depth --all --seams` unchanged
(62 flags, UNCITED 0, UAL-1 the only known artefact).

## 2026-12-07 · r2061 — the opcode surface, measured instead of claimed

The ledger's `opcodes-iwd2` pending note has said since r1514 that registration parity is closed and
that only behavioural depth remains (it needs a live IWD2 run). Nothing pinned that on a **real
install**, and the failure it guards is silent: `EffectQueue::ApplyEffect` looks a handler up by the
name `effects.ids` gives the opcode, so a body that was ported — and even pinned — but never wrapped
into an `EffectDesc` resolves to "no handler" and the effect simply does nothing. r1650 W10-OPC-5 was
one instance (`PSTOpcodes` exported, never registered).

This round turned the claim into `test/r2061-opcode-surface.test.js`:

- **counts**: FXOpcodes 375, IWDOpcodes 113, PSTOpcodes 25 — exactly the live `EffectDesc` rows of
  `effectnames[]` in each oracle plugin (`IWDOpcodes.cpp:260`'s `PreventAISlowDown` stays out because
  upstream comments it out), and no name is claimed by two plugins (513 distinct descriptors feeding
  the one registry, as `Globals::Init` does);
- **no orphan bodies**: every `function fx_*(` in the IWD/PST modules is referenced by a `wrap(...)`
  (105 and 22 today) — the scan form is the guard for the r1650 class;
- **the real install**: booting `_blobs_/Baldur's Gate II Enhanced Edition` and walking its
  `effects.ids` gives **354 symbols, 0 unresolved**, and `State:Panic` answers a real descriptor — the
  first time the whole BG2:EE surface is proven to resolve, not sampled.

No production code changed, so the pins are the whole product; that is the point of a read-out round.
Recorded as OPS-1..3 (`verified clean`) in `found-issues.md`. The pending item stays: what it names as
remaining is behavioural depth inside registered handlers, which this round neither claims nor touches.

Verified: `npm test` **7971 passed / 0 failed / 211 skipped**; `npm run test:data` **8182 passed / 0
failed**; `npm run check`, `npm run build:web`, `npm run port:report` (port-depth `--check`: 0 drifted,
0 unresolved).

## 2026-12-07 · r2062 — every seam an effect handler reads must exist: three did not

r2060 closed a seam _shape_ bug; the obvious next question was whether every seam the effect handlers
read is supplied at all. It was not a rhetorical question. Parsing every `ctx.<name>` of
`FXOpcodes/handlers.js`, `IWDOpcodes.js` and `PSTOpcodes.js` against what `boot.js` puts on the effect
context turned up **three** dead laws, each hidden by the `ctx.x?.()` optional call (lessons-learned
r1708, rule 12):

- **`playMovie`** — `fx_play_movie` (opcode 0x98, `FXOpcodes.cpp:4983`) played nothing in any game. The
  boot supplied `playMovie` to the GUIScript façade (`guiScriptSvc.playMovie`) and to `Game`
  (`game.services.playMovie`) but never to `fxctx`, and `fxPlayMovie` is the only caller that needs it.
- **`setMoveViewPort`** — PST's `MoveView` (`PSTOpcodes.cpp:1108–1116`) never scrolled the viewport: the
  mover lived on the `GameControl` services (`timer.setMoveViewPort`), not on the effect context.
- **`getStringBlock`** — the `IsVariable` branch of `fx_display_string` (`FXOpcodes.cpp:4525–4536`, the
  "you hear a voice" path that `mrttaunt.src` uses) resolves the string's `Sound` ref and plays it. The
  method existed on `displayStringSvc()`, which is passed to `displayStringCore`'s callers but never
  spread onto `fxctx`, so the branch logged "no GetStringBlock service" and stayed silent.

The fixes are three one-line suppliers on `fxctx` (`playMovie`, `setMoveViewPort`, `getStringBlock`
through the TLK's `getStringBlock`), but the round's product is the **guard**:
`test/r2062-fxctx-seams.test.js` parses every `ctx.<name>` read (comments stripped) against the union of
what boot supplies — `fxctx.NAME =` assignments, the `const fxctx = {…}` literal, the `fxServices`
literal and the copied-key list — plus each plugin builder's own default context, and fails naming the
offending `file: ctx.name`. It was checked in both directions: removing `fxctx.playMovie` makes it fail.

Lesson for the pre-flight list: an optional call (`ctx.x?.()`) is the port's way of tolerating a seam a
_test_ does not supply, and it is exactly what makes a _production_ miss invisible. When a seam name is
new, grep the whole boot for it — supplied to one consumer is not supplied to all of them.

Verified: `npm test` **7974 passed / 0 failed / 211 skipped**; `npm run test:data` **8185 passed / 0
failed**; `npm run check`, `npm run build:web`, `npm run port:report` (port-depth `--check`: 0 drifted,
0 unresolved).

## 2026-12-07 · r2063 — a process static turned into a phantom seam: `GameControl::DebugFlags`

The seam hunt from r2062 continued one bag further out: not a handler's `ctx.*` but the `services.*`
the world reads. A scan of every `.services.<name>` read in `packages/engine/src` against what any bag
or `svc()` literal supplies turned up a small set of names with no supplier anywhere; reading them
separated the legitimate ones (host seams: `savePath`, `movieBuffer`; `?? fallback` threads:
`stepTime`, `getGameData`, `createActor`; documented deviations: `honourCoverAnims`) from one that is a
plain dead law.

`GameControl::DebugFlags` is a **process static** upstream (`GameControl.cpp:80`), seeded from the INI's
`GCDebug` by `Interface::SetupInputStatics` (`Interface.cpp:325`) and flipped by the cheat keys
(`GameControl.cpp:1117–1130`). Three readers ask it: `Map::IsVisible`/`IsExplored`
(`Map.cpp:2711–2719`) and `MapControl::DrawSelf` (`MapControl.cpp:151`). The port keeps the static
(`GameControl.DebugFlags`, `Interface.js:874` seeds it) but its readers go through a service seam,
`this.services.getDebugFlags?.()`, and nothing supplied it — not boot, not a host, not a test. So the
debug fog views (`DEBUG_SHOW_FOG_INVISIBLE` 0x1000, `_UNEXPLORED` 0x0800) were inert: `IsVisible` always
answered from the bitmap, `DrawSelf` always painted fog.

The fix is one line on `mapServices`, read live rather than captured, because the cheat keys mutate the
static at runtime: `getDebugFlags: () => GameControl.DebugFlags`. The pin is a real-data one
(`r2063-debug-flags.test.js`): boot the demo, load AR0602, set/clear the static and watch
`IsVisible`/`IsExplored` flip — checked in both directions (removing the supplier fails both tests).

The general lesson has a second half now. r2062 said _a seam supplied to one consumer is not supplied to
all of them_; r2063 adds _a seam wrapping a process static must wrap the static itself_ — a `?? 0`
fallback on a debug/option static is not tolerance, it is a law that cannot be turned on.

## 2026-12-07 · r2064 — the flag-name bridge gets a pin, and the ratchet is turned

Two small pieces of housekeeping that make the gate honest, both found by reading rather than by a
failing test.

**1. The GFFlag loader's case bridge.** `Interface::LoadGemRBINI` sets every flag from its
`[resources]` key and clears it otherwise (`Interface.cpp:1584–1591`), so the _spelling_ is the law. The
port keeps upstream's key names in one table (`core/Interface.js` `game_flags`, `"HasBeastsIni"`,
`"HasPartyIni"`), while the vendored `unhardcoded/*/gemrb.ini` files spell those two `HasBeastsINI` and
`HasPartyINI`. It works only because the INI tag keeps a case-insensitive key map (`INIImporter`'s
`set`, the _tag_ map — `INIImporter.cpp:60–65` is just the section lookup), and nothing pinned that. If
the map went away, `HAS_BEASTS_INI`/`HAS_PARTY_INI` would silently read false and both INI-driven laws
(beast.ini quests/bestiary reload, iwd2 Party.ini) would stop. `r2064-flag-name-case.test.js` pins the
loop in both spellings plus the real vendored `bg2ee/gemrb.ini` (HAS_EE_EFFECTS on,
EnhancedEffects/3EdRules off — the file's own values).

**2. The verification ratchet.** `verify-status --strict` has printed "improved to 969 verified … run
`--update-baseline` to ratchet" for several rounds; the baseline file still said 965, so the gate only
hinted. It now records **969 verified / 0 unsupported**: a lost pin fails `npm run check` instead of
printing advice. This is the deliberate direction for that file — it may only rise unless a round lowers
it on purpose with a reason here.

Verified: `npm test` **7978 passed / 0 failed / 211 skipped**; `npm run test:data` **8189 passed / 0
failed**; `npm run check` (with the new floor), `npm run build:web`, `npm run port:report`.

## 2026-12-07 · r2065 — a symbol census is not a binding census

r1336 pinned the _registry_: every link name in upstream `GameScript.cpp`'s trigger/action/object/IDS
tables has an engine link behind it. That is a statement about our link arrays. It says nothing about
whether the game's own `Action.IDS` can _reach_ those links — and the two answers differ, by design:

`FindLink` (`GameScript.cpp:1285–1297`) takes the IDS symbol name up to its `(`, then accepts the first
link whose name matches for that many characters. So a row binds only to a link **at least as long** as
its symbol. A registered link that is shorter than the shipped symbol is unreachable for that row, and
upstream logs the row as unbound (`:1443,1498,1550 "Couldn't assign function to {}"`). The registry
census cannot see this; only a boot over the real IDs can.

Measured on stock BG2:EE: actions bind **395 of 472** dispatch slots, triggers **244 of 269**, and the
entire setup emits exactly four diagnostics — `37 followpath`, `override 93 leaveareaname` and
`override 399 applyspellpointres` twice (the row is in `Action.IDS` _and_ the override table). All four
are **parity, not gaps**: the oracle has no `followpath` or `applyspellpointres` link at all, and for
`leaveareaname` it registers only the shorter `leavearea` (`GameScript.cpp:779`), so its own prefix
compare fails and it prints the same warning. No collision (`:1402,1463,1518`), synonym
(`:1441,1495,1547`) or out-of-range (`:1395,1456,1511`) line appears on stock data at all.

`r2065-script-bindings-census.test.js` pins that read-out: the exact four-row unbound multiset, ratchet
floors on both bound counts, and zero wrong-bind diagnostics — a collision would mean `actionAliases` lost
an EE synonym, a synonym line that a row bound to the wrong id, "too high" that the opcode decode broke.
Mutation-checked: a bogus expected row fails the multiset test and leaves the second green.

The transferable rule: pin a law at the data it runs on, not only at the table it came from. A handler
the game's own IDS can never reach is a dead port that every registry test passes.

Verified: `npm test` **7980 passed / 0 failed / 211 skipped**; `npm run test:data` **8191 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2065 — a symbol census is not a binding census

r1336 pinned the _registry_: every link name in upstream `GameScript.cpp`'s trigger/action/object/IDS
tables has an engine link behind it. That is a statement about our link arrays. It says nothing about
whether the game's own `Action.IDS` can _reach_ those links — and the two answers differ, by design:

`FindLink` (`GameScript.cpp:1285–1297`) takes the IDS symbol name up to its `(`, then accepts the first
link whose name matches for that many characters. So a row binds only to a link **at least as long** as
its symbol. A registered link that is shorter than the shipped symbol is unreachable for that row, and
upstream logs the row as unbound (`:1443,1498,1550 "Couldn't assign function to {}"`). The registry
census cannot see this; only a boot over the real IDs can.

Measured on stock BG2:EE: actions bind **395 of 472** dispatch slots, triggers **244 of 269**, and the
entire setup emits exactly four diagnostics — `37 followpath`, `override 93 leaveareaname` and
`override 399 applyspellpointres` twice (the row is in `Action.IDS` _and_ the override table). All four
are **parity, not gaps**: the oracle has no `followpath` or `applyspellpointres` link at all, and for
`leaveareaname` it registers only the shorter `leavearea` (`GameScript.cpp:779`), so its own prefix
compare fails and it prints the same warning. No collision (`:1402,1463,1518`), synonym
(`:1441,1495,1547`) or out-of-range (`:1395,1456,1511`) line appears on stock data at all.

The round also caught a defect in its own instrument, and that is the more useful half. The first cut of
`r2065-script-bindings-census.test.js` captured only `warning`/`error` from the boot logger, so the test's
`/is a synonym/` clause was checking a stream `CheckSynonym` never writes to — it logged `message`. It
passed for the wrong reason, and it hid the one deviation the real data does exercise: EE's `Action.IDS`
lists `RestParty()` _then_ `RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)` at id 230, so the port's
first-wins walk reaches the `restpartyex` branch and replaces the classic handler
(`ScriptTables.js` `supersedes`) — the recorded GE-1 override, live and correct. The test now keeps
`message` too and pins both halves: exactly one supersede line, and `rt.actions[230]` **is** the
`restpartyex` handler object (not merely a handler that logs the right thing).

The transferable rules: pin a law at the data it runs on, not only at the table it came from (a handler
the game's own IDS can never reach is a dead port that every registry test passes); and check the
**capture level** of a log-based pin before trusting a zero count — an assertion that no `message`-level
line appeared, over a logger that never received `message`, is green for the wrong reason.

Verified: `npm test` **7981 passed / 0 failed / 211 skipped**; `npm run test:data` **8192 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2066 — the GUI scripts read 70 facade names that do not exist

`FA-22` (r2040) recorded that the `iwd2/` GUI-script family calls the facade with Python's capitalised
names (`svc.GetVar`, `svc.GetString`, `SetVar`, `GetCombatDetails`, …) while "no facade object defines a
capitalised key". Checking it was one measurement: `guiScriptSvc()` (`boot.js:5908`) ends with
`return installPythonBindings(svc)` (`GUIScript.js:4529`), which installs every row of upstream's
`GemRBMethods[]` table (`GUIScript.cpp:12810–13136`) — either as a wrapper or as an alias of a camel
seam (`PY_BINDINGS`). A live boot answers all of those names as functions, so the `iwd2/` calls resolve.
`FA-22` is **disproven**.

The same measurement, run in the other direction, found the real defect — 3× larger. Comparing every
`svc.<name>` the ported GUI scripts read against the live facade: **70 names, 254 code sites, are
`undefined` on it** (258 distinct names read in all). Two shapes:

- **20 names are the wrong spelling.** The upstream binding is installed and the script uses a
  camelCase form nobody defines — `setGlobal`/`SetGlobal`, `getGameVar`/`GetGameVar`,
  `useItem`/`UseItem`, `restParty`/`RestParty`, `getJournalEntry`/`GetJournalEntry`,
  `loadSymbol`/`LoadSymbol`. The fix needs no new behaviour: call the upstream name.
- **50 names are Python module helpers the port flattened onto `svc` and never wrote.** `getPC` (40
  sites) is `def GetPC()` at `GUISTORE.py:990` — a module-local helper, not a `GemRB` binding; the
  port's `GUIINV.js:93` calls it inside a colour-picker click, and `Container.js:109` passes
  `svc.getFont` (also undefined) to `setEncumbranceLabels` as a callback. Same for `optionsWin`,
  `portraitWin`, `actionsWin`, `refresh`, `canLevelUp`, …. One capitalised name,
  `Spellbook_GetKnownSpells` (`iwd2/CharOverview.js:245`), has no upstream `METHOD` row at all.
  These are a `TypeError` — or an `undefined` handed to a function — the instant the window path runs.

Why the suite never noticed: every GUI-script test builds its own `svc` fake, and the fake authors
exactly the names the module reads. That is `FA-22`'s hiding mechanism, one layer over, and it is the
reason the census has to run against the _real_ facade a boot returns, not a fake.

The round also caught its own instrument. The first scan matched raw file text and reported 74 names;
four of them — `selectAll`, `readTextFile`, `openBag`, `cantUseSpellbook` — appear only in doc comments
quoting the Python source. Stripping comments first gives 70. A pin built on the raw-text number would
break the day a comment was reworded.

Deliverables: [`audit-svc-names-r2066.md`](audit-svc-names-r2066.md) (report first, rule 20, with the
per-name table and the fix order) and `r2066-svc-names.test.js` — a shrink-only allowlist of the 70
names over a live boot's facade, plus a check that the 20 upstream spellings behind the renames stay
bound. Mutation-checked: adding one `svc.zzzNowhere()` call to a GUI script fails the census.

Verified: `npm test` **7983 passed / 0 failed / 211 skipped**; `npm run test:data` **8194 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2067 — `FA-23` slice 1: the clock read the wrong bag

The r2066 census ranked `getGameTime` low (4 sites), but the count said nothing about the consequence:
the camel `getGameTime` is **not on the GUI facade at all** — it belongs to the _effect_ context the
opcode plugins receive. So every `svc.getGameTime?.() ?? 0` in the GUI scripts answered **0**: the BG2
and PST clock dials never left hour 0 (`Clock.py:30–52` paints `(hour+12)%24`), and the journal's editor
title always printed `0 days, hour 0, year …`.

The upstream name is `GetGameTime` (`GUIScript.cpp:4775–4782`, installed by `installPythonBindings`), and
the four call sites (`Clock.js:65,83`, `GUIJRNL.js:351`, `pst/Clock.js:29`) now use it. Two details make
this more than a rename:

- **The binding and the camel seam are not the same code.** The seam divides by
  `timeStruct.defaultTicksPerSec || 15`; the binding divides by `game.time?.defaultTicksPerSec ?? 15`.
  Upstream has no zero guard, so the binding is the faithful one and the port's `|| 15` was its own
  invention. Behaviour is identical on any real install (the INI always sets a non-zero value).
- **The camel name is still live — on the other object.** Renaming the fakes in `r1456`, `r1516` and
  `r1517` broke them, because those fakes stand in for the _effect_ seam, not the facade. They keep
  `getGameTime`; the GUI-script fakes (`r2022`, `r1655`, `r1702`, `gui-hud`, `gui-journal`) switched to
  the upstream key, and `gui-hud`/`gui-journal` now assert the real hour/day instead of 0.

`r2067-svc-getgametime.test.js` pins the law against a real boot: `svc.GetGameTime` is a function,
equals `Math.trunc(game.gameTime / defaultTicksPerSec)`, follows the clock on a second read (live, not a
snapshot), and `svc.getGameTime` is `undefined` — the two objects cannot re-merge silently.

Census after the slice: **69 names / 250 sites** (was 70/254), 19 of them the mechanical renames and 50
the unported Python helpers. The shrink-only allowlist in `r2066-svc-names.test.js` and the report
[`audit-svc-names-r2066.md`](audit-svc-names-r2066.md) are updated together.

Verified: `npm test` **7985 passed / 0 failed / 211 skipped**; `npm run test:data` **8196 passed / 0
failed** (three runs; one earlier run reported a single failure while the fakes were mid-edit and did
not reproduce); `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2068 — `SetGlobal` had no variable store

`FA-23` slice 2 renamed the GUI scripts' `setGlobal`/`getGameVar` (24 sites) to the upstream
`SetGlobal`/`GetGameVar`. The rename is behaviour-safe on real data: the port's `ieVarsMap` folds keys to
upper case, exactly like upstream's `unordered_map<ieVariable, ieDword, CstrHashCI>` (`ie_types.h:108`),
so the camel seam's extra `.toUpperCase()` guarded nothing, and the binding's `Number(value) | 0` is what
`SetGlobal` stores anyway.

Switching the callers exposed why the binding had never been exercised, and it is `FA-24`: `SetGlobal`
resolved its store with `gs.getGame?.()?.variables ?? gs.variables`, and the port keeps the store on the
script runtime (`ScriptVariables`, `GSUtils.js:2147` — the peer of upstream's `GSUtils.cpp:1753–1795`),
so **both** lookups were `undefined` and every GUI `GemRB.SetGlobal` answered the logged refusal
`SetGlobal: no variable store`. The APPEARANCE disguise pair (`InventoryCommon.py:111,148`), PST's
Specialist (`GUIREC.py:810`) and the tutorial lesson flag therefore wrote nothing through the binding.
`boot.js`'s `guiScriptSvc()` now exposes `variables` — the same instance the script engine writes
through — so the binding addresses `game->locals` (GLOBAL), an actor's or an area's store through the
ported `ScriptVariables`, and `GetGameVar` reads back what `SetGlobal` wrote.

Two boundaries the slice had to draw, both from breaking tests:

- **A module-internal option bag keeps its camel keys.** `GUISAVE`'s `bindSaveWindow`/`saveTime`
  (`GUISAVE.js:113,136,272`) take `{ getGameVar }` from their callers and translate it to the facade's
  `svc.GetGameVar`. Renaming those test bags broke `r1661`; they are module contracts, not facade
  names, and only the sites reading the facade were renamed.
- **The host's facade bag is a second home for the same interface.** `apps/game/gui-window.js`
  answered `getGameVar` but not the upstream name, so the HUD journal (which reads
  `svc.GetGameVar("chapter")`) broke the moment the GUI script used the real name. The bag now supplies
  `GetGameVar` and the previously missing `SetGlobal`, both delegating to the engine's own seams.

`r2068-svc-globals.test.js` pins the law on a real boot: `SetGlobal` then `GetGameVar` under three
spellings of the name, an unknown variable reads 0, the engine seam and the binding share one store, and
the camel names are absent from the facade. Census 69 → **67 names / 231 sites** (17 mechanical, 50
helpers), report and allowlist updated together.

Verified: `npm test` **7987 passed / 0 failed / 211 skipped**; `npm run test:data` **8198 passed / 0
failed**; `npm run check` (970 mechanical ports, 0 unsupported markers), `npm run build:web`,
`npm run port:report` (no report change).

## 2026-12-07 · r2069 — `FA-23` slice 3: four bindings nothing called

Seven `svc.*` names moved to their upstream spellings (14 sites): the journal trio
(`GetJournalSize`/`GetJournalEntry`/`SetJournalEntry`, `GUIScript.cpp:4985–5121`), `SetMapnote`,
`RevealArea`, `SetMouseScrollSpeed` (`:11559–11569`) and `UpdateTooltipDelay`. The journal trio is a
straight swap because both the binding and the port's seam call the same three helpers
(`plugins/GUIScript/GUIScript.js:2064/2079/2106`). The other four had **no** camel seam on the facade
at all, so their old call sites (`svc.setMapnote?.()`, `svc.revealArea?.()`, `svc.setMouseScrollSpeed?.()`,
`svc.updateTooltipDelay?.()`) were the `?.`-with-default no-op shape: map notes never appeared, the
unexplored fog never cleared, and the GUIOPT sliders changed nothing.

`r2069-svc-bindings.test.js` pins the surface: all seven are facade members, their camel spellings are
absent, the map bindings answer `null` with a _named_ console refusal on a menu boot (`SetMapnote: no
map`, `RevealArea: no map` — rule 12), an empty journal reads 0, and both GUIOPT setters are callable.

**One rename was reverted, on evidence.** `createMovement` (2 sites) has a facade-visible binding, but
the host drives travel through its own `windowServices` bag: pointing the module at `svc.CreateMovement`
made the _engine_ binding run instead of the host's seam, and the GUIW10 travel test lost its
`prepareArea` request (`gui-guima.test.js:1383`) — the module consumed the click and the binding failed
before the host path could. That is a host-seam question (which bag the GUI scripts receive), not a
rename, so `createMovement` stays in the allowlist for its own round.

The slice also drew the census's own limit: a text scan cannot tell _which_ bag a `svc.<name>` is read
from, and several of the remaining rows are local-bag contracts rather than facade names (`leaveStore`
on the store bag, `refresh`/`portraitWin` on window bags). A rename that ignores ownership trades a
no-op for a wrong-law.

Census 67 → **60 names / 217 sites** (10 mechanical, 50 helpers). Verified: `npm test` **7991 passed /
0 failed / 211 skipped**; `npm run test:data` **8202 passed / 0 failed**; `npm run check` (970 mechanical
ports, 0 unsupported markers), `npm run build:web`, `npm run port:report` (no report change).

## r2070 — FA-23 slice 4: the GUI scripts get ONE facade, and `RestParty` speaks StrRefs

Eight more `svc.*` call sites moved to the upstream spelling: `getCombatDetails` → `GetCombatDetails`,
`getPlayerPortrait` → `GetPlayerPortrait`, `setEquippedQuickSlot` → `SetEquippedQuickSlot`, `useItem` →
`UseItem`, `loadSymbol` → `LoadSymbol`, `prepareSpontaneousCast` → `PrepareSpontaneousCast`,
`runRestScripts` → `RunRestScripts`, `restParty` → `RestParty`. `RestParty` is also called positionally
now (`MenuWindow.py:319` `GemRB.RestParty(15, dream, 1)`) instead of with an options object the binding
never parsed. Three of the eight are the _actor_ trio: the port's GUI scripts hold Actor objects where
upstream holds a global id, and `GetPlayerPortrait` now accepts both (the same duck-typed bridge
`actorOf` makes at `GUIScript.js:2516`; `GUIScript.cpp:6029–6075` parses an int). Renaming an Actor's
own method was the trap this slice hit: `Actor::UseItem` (`Actor.cpp:9819`) is a different API, and a
blanket rename of a test fake's `pc.useItem` produced `actor.useItem is not a function` out of
`hasSpecialItem` — only _facade_ reads get renamed.

**FA-25 (fixed here): the host had a second facade.** Running the HUD path after the rename showed the
Rest button no longer running the party's pre-rest scripts. The cause was structural, not a typo:
`apps/game` bound the ported GUI scripts to a hand-written camelCase bag, so _every_ upstream-spelled
read (`svc.RunRestScripts`, `svc.RestParty`, `svc.GetGameTime`, …) was `undefined` on the only path a
player uses, while the r2066 census — which measures `eng.guiScriptSvc()` — stayed green. The
module-facing bag is now `{ ...eng.guiScriptSvc(), ...hostSeams }`, so host and headless boot hand the
scripts the same facade and the census keeps meaning something.

The hooks bag stays host-only on purpose. The engine facade carries `playMovie` and `runGUIScript`,
which route _back_ into `guiHooks.windowServices`: spreading the facade into the hook made
`playGameMovie` call itself through `windowServices.playMovie` until the stack overflowed (rule 21 —
bounded by construction now: hooks = host seams only). That is a marked port addition, not an upstream
shape: GemRB has one `GemRB` module and no second provider to get wrong.

**FA-26 (fixed here): `RestParty.ErrorMsg` was a `strings.2da` row name, not a StrRef.** The port's
`Game.canPartyRest` reports the row it refused on (`Game.js` — a documented deviation), and the binding
returned it raw, so `MenuWindow.py:331` `DisplayString(info["ErrorMsg"], ColorRed)` and PST's error
window (`:321–329`) resolved nothing: a refused rest drew no text. Upstream's `*err` is a StrRef
(`DisplayMessage::GetStringReference(HCStrings::…)`, or `ieStrRef(fx->Parameter1)` at `Game.cpp:1758`).
The row → StrRef step now lives in the binding (`plugins/GUIScript/GUIScript.js` `restParty`, with the
generic MayNotRest fallback of `GUIScript.cpp:11611–11617` and a logged refusal when `strings.2da` is
missing); boot's duplicate `restErrorRef` is deleted and `boot.js` delegates — one canonical home (rule 4).

Pins: `r2070-svc-actor-bindings.test.js` (REST-1…5: row → StrRef, numeric passthrough, fallback,
Area|NoRepeats masking, logged no-game refusal; PORTRAIT-1/2: Actor object and party id) and the
shrunk census (`r2066-svc-names.test.js`, allowlist 60 → **52 names / 205 sites**, plus a
`RENAMED` list so a drifted call site fails). `apps/game/hud-entergame.test.js` pins the host half: the
dream script owns the rest again, and the refusal reaches the stock message pane.

Census **60 → 52**; FA-23 is 18/70 names done. Verified: `npm test` **7998 passed / 0 failed /
211 skipped**; `npm run check:fix && npm run check`; `npm run build:web`; `npm run port:report`.

## r2071 — FA-23 slice 5: `getPC` and the store shopper that never was

The biggest remaining name in the census, 42 sites. Upstream defines `GetPC()` exactly once
(`GUISTORE.py:990–1008`) and every other module calls `GemRB.GameGetSelectedPCSingle()` directly
(`GUIRECCommon.py:57,123…`, `InventoryCommon.py:35,48,70…`, `bg2/GUIINV.py:108,130`,
`PaperDoll.py:331`, `GUIPortraitCommon.py`, `pst/GUIINV.py`, `iwd2/GUIINV.py`). The port had flattened
all 42 onto a facade-level `svc.getPC` — a name that exists nowhere — so **every consumer of the
selected PC got `undefined`**: the store panes had no shopper at all (FA-27: `undefined` reached
`getSlotItem`, the buy/sell/steal handlers and `GulpDrink`), `InventoryClosed` and the drag handlers
threw, and the records/portrait pages fell back to their constructor actor.

The fixed shape follows upstream: the 17 store reads go through the module's own `storePC()` — the r1702
port of `GetPC`'s PC-change law (four indices, `closeRighthandStore`, unselect) — and the other 25 call
`svc.GameGetSelectedPCSingle()`. Two port laws had to be re-seated as a consequence, both found by tests:

- `openStoreWindow` now seeds `PreviousPC`. Without the seed a shopper left over from the _previous_
  store fired the reset **inside** `GulpDrink`'s own `GetPC` call, zeroing `TopIndex` between "read the
  row" (`TopIndex + row`) and "charge for the row": the tavern test caught it paying for the wrong drink.
  `GUISTORE.py:993–1007` is the same trap upstream; its `PreviousPC` is the module global, and the port's
  module outlives a store, so the open is the equivalent of a fresh interpreter.
- `Store::IsItemAvailable` accepts `services.GameGetSelectedPCSingle` ahead of its camel fallbacks.
  `Store.cpp:59` uses `game->GetSelectedPCSingle()`; GUI callers hand the facade in, so the binding is
  the faithful name to read first (the camel pair stays for engine-side callers, marked as a port fallback).

Pin: `r2071-svc-getpc.test.js` — GETPC-1 is a _source-shape_ scan (no `svc.getPC` / `services.getPC` reads
anywhere in `GUIScripts/`), GETPC-2/3 pin `storePC`'s binding read, its reset and the open's seed. GETPC-1
was mutation-checked by re-introducing one call site in `GUIREC.js` (fails, then restored). Behaviour stays
pinned by `r1666`/`r1690`/`gui-inventory`/`gui-records`.

The lesson worth keeping: **a ported helper that nothing calls is not a ported law.** `storePC` existed and
was correct; two of nineteen call sites used it. Grepping the helper's name across its module is now part
of reading a slice before declaring it live.

Census **52 → 51 names / 205 → 163 sites**; FA-23 is 19/70 names done. Verified: `npm test` **8001 passed /
0 failed / 211 skipped**; `npm run test:data` **8212 passed / 0 failed**; `npm run check:fix && npm run check`;
`npm run build:web`; `npm run port:report`.

## r2072 — FA-23 slice 6: `getFont` becomes a declared port addition

The fourth-largest census name (34 sites) is the first one that is **not** a misspelling of a GemRB
binding. There is no `GemRB.GetFont` upstream: `core->GetFont` is C++-internal, and every binding that
takes a font ResRef resolves it itself (`Control_SetFont`, GUIScript.cpp:2552–2572; the TextArea/Label
constructors, :2005–2015; `SetButtonFont`, :2563). Upstream's scripts never need a Font because they hand
over the _name_: `Button.SetFont("NUMBER")`, and `Window.CreateLabel(id, …)` → `CreateSubview`
(`GUIClasses.py:154–158`) → `GemRB.CreateView(id, IE_GUI_LABEL, frame, "NUMBER", text, flags)`
(`GUIClasses.py:352–355`).

The port's label helper — `createButtonLabel(button, id, font, text, flags)`, the `Button.CreateLabel`
port in `InventoryCommon.js` — takes the resolved Font, and 34 call sites read it from `svc.getFont(...)`.
That name existed nowhere, so every one of them handed `undefined` to the text painter: the container,
store, spellbook and portrait labels drew nothing, and the PST icon fonts were unset.

Decision, in two parts:

- **`getFont` is a port addition**, declared as such in `boot.js` `guiScriptSvc()` and wrapping
  `Interface::GetFont` (Interface.cpp:1665–1672) over the fonts.2da map, with a logged miss. It is the
  thinnest seam that lets the ported label helper keep upstream's _effect_ while our label creation is a
  module helper instead of a Python wrapper. `Control_SetFont` stays the preferred path wherever a script
  is setting a control's font, which is what upstream's call sites actually do.
- **The five sites that match an upstream `Button.SetFont(...)`** now call the real binding
  (`svc.Control_SetFont`): `Container.py:156,165,183`, `PortraitWindow.py:185`,
  `InventoryCommon.py:1075`. The remaining 29 are label construction and `createView` font options, where
  no upstream binding exists to route through.

Pin: `r2072-svc-font.test.js` — FONT-1 resolves `NUMBER` on a real BG2:EE boot and checks the Font's
metrics surface, FONT-2 asserts an unknown ResRef is a quiet `null` with a logged line (rule 12), and
FONT-3 asserts `GetFont` is **not** in `GemRBMethods[]` (`PY_BINDINGS`), so the deviation cannot silently
become "a binding we forgot to port".

Census **51 → 50 names / 163 → 129 sites**; FA-23 is 20/70. Verified: `npm test` **8004 passed / 0 failed /
211 skipped**; `npm run test:data` **8212 passed / 0 failed**; `npm run check:fix && npm run check`;
`npm run build:web`; `npm run port:report`.

## r2073 — FA-23 slice 7: `PlaySound`'s int arm, and the name invented for it

`GemRB.PlaySound` parses its arguments twice (`GUIScript.cpp:3746–3773`): an **int** first argument is a
defsound.2da row and goes to `PlayDefaultSound(index, channel)` (`:3750`), with the channel defaulting to
GUI (`:3743`) and a channel _name_ resolved through `AudioSettings::GetChannelByName` (`:3747–3749`);
anything else is a sound ResRef played with the ScreenAction preset.

The port had only the ResRef arm under `playSound`, and the GUI scripts called the index arm on
`svc.playDefaultSound` — an invented name, defined nowhere, at five sites. So the identify chime
(`InventoryCommon.py:979,992`), the stolen/sold stings (`GUISTORE.py:1595,1132`) and the drunk slur
(`:1929`) never played at all: a `?.()` on an undefined member is exactly the silent shape rule 12
forbids, and no test could see it because every GUI-script fake authored the name the module read.

Fixed by giving the facade the whole binding: an int goes to `playDefaultSoundIdx(index, channel)` with
GUI as the default and name resolution when a string channel is passed; a ResRef still delegates to the
host's audio seam (the browser has no SDL mixer, so that arm stays a platform seam, not engine code).
The five call sites now say `svc.PlaySound(...)` — the upstream spelling.

Pin: `r2073-svc-playsound.test.js` — SOUND-1 intercepts the installed `AudioPlayback` and asserts
`PlaySound(30)` → `playDefaultSound(30, SFXChannel.GUI)`; SOUND-2 asserts a channel name resolves to a
non-default channel; SOUND-3 asserts a ResRef reaches the host seam; SOUND-4 is a source scan proving the
invented name is gone from `GUIScripts/`.

Census **50 → 49 names / 129 → 124 sites**; FA-23 is 21/70. Verified: `npm test` **8007 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2074 — FA-23 slice 8: `CanLevelUp`, one bool law in three invented shapes

Upstream has no `GemRB.CanLevelUp`. The level-up check is the _script-layer_ function
`LUCommon.CanLevelUp(actor)` (`LUCommon.py:80–128`) and it returns a **bool** — demo pack off, then the
class row, multiclass/dual-class placement, level-drain/hold, and the class XP table. Three GUI scripts
read it: `GUIREC.py:108`, `PortraitWindow.py:338`, `pst/GUIREC.py:125–129`.

The port read `svc.canLevelUp`, defined nowhere, and the three sites had already drifted into three
different shapes: `Boolean(fn(pc))` in the portrait, a `capability()` probe in GUIREC that tolerates
either a bool or `{can}`, and `fn(pc)?.can` in PST. On a real boot all three were `undefined`: the
portrait's level-up icon never lit and the PST records page never enabled Level Up. That divergence is
itself the tell — three shapes for one value means the law was never placed anywhere.

Fixed by exposing `canLevelUp(actor) → bool` on the GUI-script facade over the already-ported
`core/LevelUp.js` law (which carries the LUCommon arms plus the boot-injected GameCheck opts, r1648), and
normalising the three call sites to that bool. It stays a **port addition** (like `getFont` in r2072)
because upstream's function lives in a Python module the port flattened into its shared `*Common.js`
layer; the doc block in `boot.js` says so and cites `LUCommon.py:80`.

Pins: `r2074-svc-canlevelup.test.js` — LEVELUP-1 the facade answers a `boolean`, not an object;
LEVELUP-2 the XP threshold decides (0 XP false, 10M XP true on a fighter); LEVELUP-3 a missing actor is
`false`, never a throw. `r2039-pst-guirec.test.js`'s fake now returns the bool, matching upstream.

Census **49 → 48 names / 124 → 121 sites**; FA-23 is 22/70. Verified: `npm test` **8011 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2075 — FA-23 slice 9: `GetCombatDetails` had three names, and the camel one lost the report

`GemRB.GetCombatDetails(globalID, leftOrRight)` is one binding (`GUIScript.cpp:12089–12179`): it masks
the hand flag (`leftorright & 1`), picks `actor->weaponInfo[leftorright && actor->IsDualWielding()]`,
and returns the AC / `ToHitStats` / `DamageStats` / `Style` dictionary. The port reached it under three
spellings — `svc.GetCombatDetails` (the installed binding), `svc.getCombatDetails` (removed at r2070) and
`svc.combatDetails`, which exists nowhere upstream.

The three surviving sites are exactly upstream's three uses: the records sheet (`GUIREC.py:257` →
`GUIREC.js:758`), the dual-wield offhand "to hit" row (`GUIREC.py:429` → `GUIREC.js:555`), and
`GetACStyleBonus` (`GUICommon.py:783` → `GUICommon.js:208`), which decodes `cdet["Style"] % 1000` for
the style row and `// 1000` for the specialisation stars before reading `stylbonu.2da`. On a real boot
all three read `undefined`, so the offhand row silently repeated the main-hand total
(`?? { Total: tohit.Total }`) and the weapon-style AC bonus was always `0` — which is upstream's
`if not cdet: return 0` arm, the one reserved for a dead actor.

Renamed to `svc.GetCombatDetails` at all three sites. `getACStyleBonus` keeps upstream's shape by
taking the lookup as a parameter (`getACStyleBonus(actor, gameData, svc.GetCombatDetails)`) rather than
reaching for the facade itself, so `GUICommon.py:778–791`'s "hand the law in" structure survives.

The round also corrected the census's own arithmetic. The report's site totals had been carried forward
as successive decrements; a full recount against `HEAD`'s sources read **123**, not the 121 the r2074
row quoted, so `audit-svc-names-r2066.md` now marks the recalibration explicitly and every later row
quotes a measured number.

Pins: `r2075-svc-getcombatdetails.test.js` — COMBATDETAILS-1 the facade answers an object with
`ToHitStats`; COMBATDETAILS-2 an actor and a global id answer the same report through
`GET_ACTOR_GLOBAL`'s `> 1000` rule (`GUIScript.cpp:123–130`); COMBATDETAILS-3 the hand flag changes the
report; COMBATDETAILS-4 a source scan proves no camel `combatDetails` survives in any of the three
script families. The GUI-script test fakes were renamed with it (`gui-control-window`, `gui-inventory`,
`gui-records`, `r1893-guiinv-refresh`).

Census **48 → 47 names / 123 → 120 sites**; FA-23 is 23/70. Verified: `npm test` **8015 passed / 0 failed /
211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2076 — FA-23 slice 10: nineteen token writes behind an `?.`

GUI scripts write TLK tokens with `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`). The
binding's shape is the whole law: `Py_None` **erases** the entry (`:3915–3917`), anything else is
stored as its string form (`PyString_AsStringObj`, :3918). There is no `GetTokenDictionary` in
`GemRBMethods[]` at all — `Interface::GetTokenDictionary` (`Interface.cpp:2016–2019`) is C++-internal.

Four scripts nevertheless reached for `svc.getTokenDictionary?.()`, which is `undefined` on a real
boot, so the optional call swallowed 19 writes: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/
`NEXTLEVEL` header (`GUIREC.py:291,316–323,346–354,364–390` → 15 writes), the priest bonus-slot
`SPELLLEVEL` (`GUIRECCommon.py:577`), the HLA points counter (`bg2/LUHLASelection.py:181`) and the
spell picker's `number`/`SPELLLEVEL` (`LUSpellSelection.py:372,476`). Every TLK string that embeds
those tokens painted the raw `<CLASS>`/`<LEVEL>`/`<number>` text.

Fixed by calling `svc.SetToken` at the four sites. The seam itself was also wrong: it stringified
`null` into `"null"` instead of deleting, so both facade bags (the option bag and the GUI-script bag)
now install one `setTokenSeam` over the one shared dictionary — upstream has exactly one.

Pins: `r2076-svc-settoken.test.js` — SETTOKEN-1 `SetToken` → `GetToken` → `eng.getTokenDictionary()`
(the dictionary `Interface::GetString` substitutes from); SETTOKEN-2 a `null` value erases, and
`"null"` never appears; SETTOKEN-3 a number stores its printed form; SETTOKEN-4 a source scan proves
no GUI script reads a dictionary accessor while the four writers call `SetToken` (19 writes).

Known divergence left for the next slice: `GUICommon.setCurrentDateTokens` /
`setGamedaysAndHourToken` still write through `game.services.getTokenDictionary()` (the engine's own
`core->GetTokenDictionary`), and `Clock.js:66` calls `svc.setGamedaysAndHourToken?.()` — a host-bag
name no facade defines, so the clock tooltip's `<GAMEDAYS>`/`<HOUR>` never refresh. Folding those
into `svc.SetToken` and pointing `Clock.js` at the ported `GUICommon` function is r2077's work.

Census **47 → 46 names / 120 → 116 sites**; FA-23 is 24/70. Verified: `npm test` **8019 passed / 0
failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2077 — FA-23 slice 11: the clock's date law lived in the host

`Clock.py:48–51` refreshes the dial's tokenised tooltip by calling the **module** function
`GUICommon.SetGamedaysAndHourToken()` — a plain import, no engine seam. The port's `Clock.js` asked the
host instead (`svc.setGamedaysAndHourToken?.()`), which had two consequences: the law lived in
`apps/game/gui-window.js`, so a headless boot never refreshed the tokens and the clock tooltip showed
raw `<GAMEDAYS>`/`<HOUR>`; and the host version additionally ran
`setCurrentDateTokens(pc.PCStats, …)` (a party-date write) as a side effect of a _clock_ refresh, which
upstream never does at that point.

The helpers themselves were shaped around a back channel: `setCurrentDateTokens(stats, game, time,
getString)` and `setGamedaysAndHourToken(game, getString)` reached for `game.services` and a `Time`
object. Upstream reaches the `GemRB` global: `GetGameTime()` — which returns SECONDS
(`GUIScript.cpp:4775–4782`) — `GetString`, and `SetToken` (`:3909–3922`). Both are now
facade-shaped, refuse with a logged line when a seam is missing (rule 12), and write through
`svc.SetToken`. `Clock.js` imports `setGamedaysAndHourToken` from `GUICommon.js`; the host seam, its
bag entry and the two `apps/game` imports are deleted. `svc.time` — a fabricated payload two call
sites read off the facade — disappears with the refactor.

Three tests changed shape with the law: `r1626` and `r1655` now hand the helper a facade, and the
`gui-spellbook-window` pin no longer asserts that closing a spell page writes `GAMEDAYS` (that was the
host stand-in's side effect, not upstream's behaviour). `gui-records`, `r1980`, `r2040` and
`ee-real-data` fakes gained the two seams their modules now ask for.

Pin: `r2077-clock-date-tokens.test.js` — CLOCKTOKENS-1 the seven date tokens from game seconds;
CLOCKTOKENS-2 `UpdateClock` refreshing them against a real `Button` dial; CLOCKTOKENS-3 the refusal is
logged, not silent; CLOCKTOKENS-4 `Clock.js` imports the module law and `apps/game` declares no such
seam; CLOCKTOKENS-5 no GUI script reads `svc.time`.

Census **46 → 44 names / 113 sites** (116 → 113); FA-23 is 26/70. Verified: `npm test` **8024 passed /
0 failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2078 — the 79 camel token readings move onto the binding

Upstream has exactly two token bindings: `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`,
`Py_None` erases, everything else stringified) and `GemRB.GetToken(name)` (`:4023–4034`, None when
missing). The port's scripts spelled the pair five ways on five receivers: `svc.setToken` (48 sites),
`services.setToken` (11), `svc.gs.setToken` (3), `svcInner.setToken` (1) and `svc.getToken` (16), plus
one string-keyed dispatch (`call(svc, "setToken", …)` in `iwd2/SPPartyFormation.js:204`).

All 79 now name the binding. The census could not see this family — `setToken`/`getToken` are the
port's own camel seams and therefore _resolve_, so they never entered the unbound count (44 names /
113 sites, unchanged). That is precisely how FA-32 hid last round: a writer that looked camel-local.

There was no behavioural defect to fix. A live probe (`gs.setToken("ITEMNAME", …)` →
`eng.getTokenDictionary().get("ITEMNAME")`) proved the three `svc.gs.*` sites wrote the same
`Interface` dictionary the facade writes, so the store rows' ITEMNAME/ITEMCOST substitute either way.
The round is rule-11 consistency and is recorded as verified-clean in `found-issues.md`, so nobody
re-audits it as a suspected store bug.

The sweep surfaced two test shapes that matter for future renames: fakes that run
`installPythonBindings` (`r1977`) must keep the **camel** seam, because `PY_BINDINGS` aliases the
binding onto it (`SetToken: "setToken"`); and the port's own helper bags (`saveTime`'s
`{ getString, getGameVar, getToken }`) are not facades at all — their camel keys are correct.

Pin: `r2078-svc-token-spellings.test.js` — no camel token read in any script family; the live facade
round-trips both bindings through one dictionary (`null` when missing); the store rows write through
the facade and never through the engine-side `guiScript`; the string-keyed dispatch names the binding.

Census unchanged at **44 names / 113 sites**; FA-23 stays 26/70. Verified: `npm test` **8028 passed /
0 failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## r2079 — FA-23 slice 12: the store's backpack accessor, and the row/id law underneath it

Four store-window sites (`GUISTORE.js:417,606,793,1178`) read `svc.getBackpack()`, a name no facade
defines, so opening a store, the identify picker or the steal pane threw a `TypeError` on a real boot
(the unit suite hid it: every store fake authored `getBackpack`). The callers had also drifted apart
about what they wanted — two the filled backpack, one the empty rows, one both counts.

The law is `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])` (`GUIScript.cpp:8993–9050`): the slot-table
rows whose type matches the mask, `flag > 0` filled (the default), `0` all, `< 0` empty. Upstream's
five store calls are `GUISTORE.py:451` (filled, the party column), `:1239` (`-1`, the empty rows behind
the bag button), `:524` (identify) and `:616` (steal). All restored; the binding now also applies
GET_ACTOR_GLOBAL's id law (`:123–130`), so a party slot, a global id and a live actor resolve alike.

**The larger find (FA-35, left `open`):** `GetSlots` answers slot-TABLE ROWS (upstream pushes the loop
index, `:9029`), while the inventory is keyed by slot ID, and `GemRB.GetSlotItem(globalID, idx[,
translated])` translates via `core->QuerySlot` unless `translated` is set (`:8851`). The port's
`getSlotItem` seam never translates — it always behaves as `translated=1`. Real BG2:EE data makes the
difference unavoidable: 39 slot-table rows, essentially none of which maps to itself (row 0 → id 10,
row 22 → id 18). So every ported script that hands a GetSlots row to `GetSlotItem` reads the wrong
slot. r2079 fixes the four store sites with an explicit `slotIds()` translation citing
Interface.cpp:2813–2819, and the seam plus the remaining callers get their own round — that one needs a
per-site decision (which space each site speaks), not a blanket change.

Pin: `r2079-svc-getslots.test.js` — the three flag arms partition the backpack; a party slot, a global
id and a live actor answer the same rows; the four store sites call the binding with upstream's flags;
`svc.getBackpack` was never defined. `gui-inventory`'s harness now delegates `GetSlots` to the real
binding and derives its column order the same way the store does.

Census **44 → 43 names / 113 → 109 sites**; FA-23 is 27/70. Verified: `npm test` **8032 passed / 0
failed / 211 skipped**; `npm run test:data`; `npm run check:fix && npm run check`; `npm run build:web`;
`npm run port:report`.

## 2026-12-07 — r2080: `GetSlotItem` speaks two index spaces, and its dict is not a `CREItem`

`FA-35`/`FA-36`. `GemRB.GetSlots` answers slot-table **rows** (`GUIScript.cpp:8993–9050`) while the
identity machinery and `Inventory` are keyed by slot **id**; `Interface::QuerySlot`
(`Interface.cpp:2813–2819`) is the binding between them. Upstream's `GetSlotItem`
(`GUIScript.cpp:8837–8880`) therefore translates its index through `core->QuerySlot` **unless** the
caller passes the optional third argument, and it answers a dictionary, not the item.

The r2079 store round found the seam translating differently: it passed the argument straight into
`inventory.getSlotItem`, i.e. it always behaved as `translated=1`. On real BG2:EE data the two spaces
differ for essentially every one of the 39 slot-table rows (row 0 → id 10, row 22 → id 18), so the
first counter row a store script read was the wrong item.

Decision: the facade seam stops re-deciding the law and delegates to the already-ported
`plugins/GUIScript/GUIScript.js` `getSlotItem`, which carries the translation (`:8851`), the
`GET_ACTOR_GLOBAL` id law and the `translated` flag. Each script site keeps the space it actually
speaks: `GUICommonWindows.js:150` passes a row from `GetSlots`, `iwd2/GUIREC.js:1331` passes a
translated id, `:1343` a row from `GetEquippedAmmunition`. That is upstream's own split, not a
convention we invented.

The dict it returns was wrong in a second way (`FA-36`): the port answered the raw `CREItem`, and the
engine helper's dictionary omitted `LauncherSlot` (`:8855–8858`, `Inventory::FindSlotRangedWeapon`,
reset to 0 when the slot is the fist slot). The BG2:EE panes read only `ItemResRef`/`Flags` and so
never noticed; the iwd2 weapon pane's ammo line reads `Usages0`/`Header`/`LauncherSlot` and got
nothing. The dict is now complete: `ItemResRef`, `Usages0–2`, `Flags`, `Slot` (the index as passed),
`Header` (`PCStats->GetHeaderForSlot`), `LauncherSlot`.

Trap worth recording for every future facade seam: it must be a **method**, not a
`(gs, …)`-shaped arrow. `installPythonBindings` resolves the camel alias through
`callAlias(svc, name, impl, args)` → `impl.apply(svc, args)`, so a function whose first parameter is
the facade reads the script's first argument instead. The pin caught it immediately
(`getSlotItem(4001, 0)` → `undefined`), but the shape is easy to write again for the ~40 names still
queued.

Pins: `r2080-svc-getslotitem.test.js` — SLOTITEM-1 (row vs `translated=1` id agree, and asserts
`row !== id` on real data), SLOTITEM-2 (wrong index space answers null), SLOTITEM-3 (dict keys incl.
`LauncherSlot`, `Usages0 ≥ 1`), SLOTITEM-4 (global id resolves; emptied slot contrasts; `99999`
logs and answers null).

## 2026-12-07 — r2081: the message pane's background law, and what one dead binding hid

`FA-37`…`FA-41`. The round started as a census name (`getBackgroundSprite`, 4 sites) and ended with
five defects, because the name was the visible end of a chain: the GUI scripts called an invented
seam, that seam had no upstream law, the binding it should have used had no camel counterpart, the
gradient table behind one of its branches was missing, and the sprite copy it recoloured shared its
format object with the cached sprite.

1. **The law (`FA-37`).** `MWinBG` (`MessageWindow.py:85–122`) asks two _bindings_:
   `GemRB.HasResource(bg, RES_MOS)` (`:108`) and `GemRB.GetSprite(bg, -1, 0, 0, 1)["h"]` (`:118`).
   The port read `svc.getBackgroundSprite(name)`, a name no facade defines, so on a real boot
   `setMWSize` threw a `TypeError` and the pane never resized; the `TextScreen` pair
   (`TextScreen.py:116,119`) is the picture half of the same law — `SetBackground`/`SetPicture`
   resolve their argument through `SpriteFromPy` (`GUIScript.cpp:2252–2263`, `:3380–3395`).
   Both script modules now read the binding names, and the two picture paths go through the ported
   `spriteFromPy`/`viewSetBackground`. This is the r2078 lesson again: the upstream spelling is the
   contract, and the census only sees the names that have no seam at all.

2. **`GetSprite` was half a port (`FA-38`).** Upstream (`GUIScript.cpp:3519–3563`) tries the BAM
   factory, then `SpriteFromPy` — which is what makes a MOS background a picture at all — and its
   fifth argument answers the _image's_ dimensions instead of the picture (`:3533–3541`), the only
   way `MessageWindow.py:118` can size the pane. Neither existed, and the `palidx >= 0` branch was a
   logged no-op. `spriteFromPy` gained upstream's `Size*` out-parameter (only the ImageMgr branch
   fills it, `PythonConversions.cpp:94–107`) and `getSprite` now reproduces the whole body, with
   `applyGradient` shared with `setBAM`.

3. **The binding had no seam (`FA-39`, `FA-40`).** `PY_BINDINGS.GetSprite: "getSprite"` resolves
   through `callAlias`' `fn.apply(svc, args)`, and the facade never defined `getSprite`, so every
   `GemRB.GetSprite` call from a script logged "the facade has no 'getSprite' seam; the call does
   nothing" and returned undefined. The same shape on `getPalette16`: `setBAM`'s Forma palette and
   the new gradient both read it, the facade did not define it (it lived on the fx bag), so both
   skipped the recolour with no log. Both seams are now on the GUI-script facade, and — the trap
   r2080 recorded — **as methods**, because `callAlias` applies the script's arguments onto the
   facade.

4. **`Sprite2D.copy` shared its format (`FA-41`).** Upstream's copy constructor takes `obj.format` by
   value (`Sprite2D.cpp:45–49`), so a copy owns its own `PixelFormat` and `SetPalette` on it cannot
   reach the source (`:100–112`). The port passed `this.format` by reference, so
   `sprite.copy(); copy.setPalette(...)` — exactly the gradient pattern — rewrote the **cached**
   sprite's palette in place and every later draw of that BAM used it. `PixelFormat.copy()` now
   exists (every field by value, the palette Holder shared, as C++'s `Holder<Palette>` is) and
   `Sprite2D.copy()` uses it, carrying upstream's `freePixels = false`.

Pins: `r2081-messagewindow-background.test.js` — MWBG-1 (a MOS is a picture, and the size flag
answers its height), MWBG-2 (`RES_MOS` vs `RES_BAM`), MWBG-3 (the `GetSprite` binding resolves),
MWBG-4 (SetMWSize takes the pane height from the size dict at both expansions), MWBG-5 (entries
4..15 of a copy take the gradient, and a snapshot proves the cached source kept its own), MWBG-6
(`SetBackground(resref)` → `SpriteFromPy`, `None` clears). Suite 8042 passed / 0 failed / 211
skipped. Census 43 → 42 names, 109 → 105 sites.

## 2026-12-07 — r2082: the HUD's panes and help text are view aliases, and the port held them as properties

`FA-42`/`FA-43`. Six census names, one shape: `optionsWin`, `portraitWin`, `actionsWin`,
`helpControl`, `pack`, `onPaneChange` — 33 reads that the port invented where upstream calls
`GemRB.GetView`, `GUICommon.GetWindowPack` or nothing at all.

**The panes.** `MessageWindow.py` does not receive the HUD's side panes; `OnLoad` _creates_ them
(`:44–63`: LoadWindow 25 or 0 for the options pane, `PortraitWindow.OpenPortraitWindow`, LoadWindow 3)
and every later use is an alias read: `ToggleMenuWindow` (`:81–82`), `ToggleWindowMinimize`'s
`key == GemRB.GetView("OPTWIN").ID` (`:144` — ids, not object identity),
`ToggleActionbarClock`'s `actwin.GetControl(62)` (`:148–152`), and `UpdateControlStatus`'s two
minimize flags (`:222–225`). The port read `svc.optionsWin`/`portraitWin`/`actionsWin`, none of which
any facade defines, so the side panes never minimized and the clock never toggled.

Decision: the panes reach the binder as its third argument — the port's honest stand-in for the
windows upstream builds itself, because the host mounts the CHU HUD today (`apps/game/gui-window.js`
and every harness). Everything _after_ binding reads the alias, so a pane the tree registered itself
works whether or not the binder was told about it; the bound pane is only the fallback for a tree
whose alias is not up yet. The host's repaint hook (`onPaneChange`) moved into that same argument:
it is a view concern, not a facade member, and rule 14 keeps it out of the engine's namespace.

**The help text.** Each options page's first statement after `LoadWindow` is
`GUIOPTControls.OptHelpText(<textarea id>, <default strref>)` (`GUIOPT.py:138,214,248,300,349,386`),
which writes the default _and_ aliases the textarea `OPTHELP` (`GUIOPTControls.py:139`); the helpers
and the sub-pages then find it with `GetView("OPTHELP")` (`:36`, `:88`, `:159`). The port skipped the
registration and threaded the bare control id through a `{...svc, helpControl: N}` bag, so a page
opened through `GUIOPT.js` had no alias at all — exactly the mechanism whose absence also hid
`FA-37`'s `GetSprite`. The six pages now call `optHelpText` at upstream's own lines and the helpers
read the alias.

`pack` went the same way: it is `GUICommon.GetWindowPack()` (`MessageWindow.py:88–90`), the facade's
`getWindowPack` seam, and the MWinBG retry names its fallback pack as an argument (upstream's second
positional), never as a facade property.

Pins: `r2082-window-alias-globals.test.js` — WIN-1 (OPTWIN minimize → the ACTWIN clock through the
alias, then `GS_PORTRAITPANE` minimizing PORTWIN on init), WIN-2 (`ToggleMenuWindow`), WIN-3
(`optHelpText` registers OPTHELP, and the buddy label's click writes through it). Suite 8045
passed / 0 failed / 211 skipped. Census 42 → 36 names, 105 → 72 sites.

## 2026-12-07 — r2084: the version label, and the upstream name that does not exist

`FA-45`. The tested surface is small and the finding is upstream's: `GemRB.Version` does not exist.

The GUIScript module registers exactly one version constant, `GEMRB_VERSION`
(`PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`, `GUIScript.cpp:13204`), whose
value is `"GemRB v" VERSION_GEMRB` (`InterfaceConfig.h:18–20`). Every script that shows the engine
version reads `GemRB.Version` instead — `bg2/Start.py:46,82,148`, `Start2.py:43`, `StartOpt.py:26`,
`GUIOPT.py:75`, `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26` — so upstream raises
`AttributeError` at that line: the labels stay at whatever the CHU authored, and on PST's `OnLoad`
the rest of the function never runs. The port had invented a `svc.version` and filled the label with
`""`, which is neither upstream's value nor its behaviour.

Decision: publish the constant that exists. `core/InterfaceConfig.js` gains `VERSION_GEMRB`
(`"0.9.5-git"` — the stamp of the pinned `_blobs_/gemrb-master`, the canonical home for
`InterfaceConfig.h`) and `GEMRB_VERSION = "GemRB v" + VERSION_GEMRB`; the GUI facade carries
`GEMRB_VERSION` as the module-level constant `GUIScript.cpp:13204` publishes, and the eight sites
read it. `GEMRB_STRING` stays the bare name, because the port's window-title law compares against it
(`Interface.cpp:1546–1553`) and only the version label wants the stamp.

**Deviation, recorded here and in `found-issues.md` (`FA-45`):** upstream's label is empty because of
the typo; the port's shows `GemRB v0.9.5-git`. That is the one place this sweep chooses the constant
over the script's spelling, on the grounds that the constant is what upstream _publishes_ for exactly
this purpose (its doc name says `GEMRB_VERSION`, its callers all want the version) and that a dead
label is a bug rather than a behaviour worth preserving. No other name in this family got such a
licence: the rest were renamed to the binding they should have used.

Pins: `r2084-gemrb-version.test.js` — VER-1 (the constant's value and the bare `GEMRB_STRING`),
VER-2 (the booted facade publishes `GEMRB_VERSION` and no `version`), VER-3 (`addVersionLabel` writes
it into the `0x0fff0000` label, and an empty facade leaves the label empty rather than writing
"undefined"). Suite 8048 passed / 0 failed / 211 skipped. Census 36 → 35 names, 72 → 64 sites.

## 2026-12-07 — the camera that walked off the map: JS references where C++ copies

Live-play report: during a fight the camera jumped to a random spot and the map stayed black
until a portrait click re-centred it. It is not a host bug — the engine was writing the
invalid sentinel into its own viewport.

`GlobalTimer` keeps three views of the camera while panning and shaking it, and GemRB stores
all three **by value** (`GlobalTimer.cpp`): `currentVP = gc->Viewport()` (`:46`, `:104`,
`:266`), `goal = gc->Viewport().origin` (`:88`), and `Point shakeP = gc->Viewport().origin`
(`:99`). The port assigned the live `Region` and its live `origin` `Point` instead, so `goal`
was an alias of the camera position rather than a snapshot of it. From there the failure is
mechanical: `DoStep` pans by calling `MoveViewportTo(currentVP.origin, false)`, which for an
already-current position returns false (`GameControl.cpp:1733`), and that limb refreshes
`goal`. The next `DoStep` finds nothing to move, takes the `!ViewportIsMoving()` early return
and runs `goal.Invalidate()` (`:64`) — straight into the camera, `(-1,-1)`, an off-map origin
the world raster draws as black.

The reachable trigger is ordinary combat: a critical hit sets `attackProjectile.Shake = 10`
(`Actor.cpp:11762`) and the projectile payload calls `SetScreenShake(Point(Shake, Shake),
Shake)` (`Projectile.cpp:413–416`), whose shake ticks enter exactly that limb. The shake also
mutated the live origin object (`shakeP.x += rnd.x`) instead of a copy, so it moved the camera
outside `MoveViewportUnlockedTo` — no listener-position update, and `currentVP` stopped
snapshotting anything.

The fix restores the value semantics at the four sites (a `snapshotViewport` helper for the
Region copies; fresh `Point`s for the goal and the shake point) and records why in the code,
because the same shape recurs anywhere a C++ getter returns by value and JS returns an
object reference.

Verified in the real host (`?game=/game&debug=1&area=AR0300`, three real mephits with their
BCS scripts): before the fix the camera sat at `(-1,-1)` from the first crit and the map was
black; after it, the shake fires 18 times through `moveViewportUnlockedTo`, jitters ±10 px
and returns to exactly its pre-shake origin, with two mephit deaths rendering normally.

Pinned by `globaltimer-viewport-aliasing.test.js` (5): the shake leaves the camera inside its
pre-shake neighbourhood and never `(-1,-1)`; `goal`, `currentVP` and `currentVP.origin` are
copies, never the live objects; a pan the control cannot reach (the clamped limb) does not let
`goal.Invalidate()` touch the camera; the shake point is not the live origin; and
`SetMoveViewPort` centres on the _snapshot_ size.

## 2026-12-07 — r2085: the inventory repaint is a host seam, not a facade member

`FA-46`. Seven `svc.refresh` calls in `InventoryCommon.js` — after a drop to the ground, to a party
member, to the paperdoll, into a bag, after an auto-identify and after the quick-item dialog — read a
name no script owner defines, so on a real boot every one of them was `undefined`: the page kept
showing the pile it had before the drop.

Upstream has nothing to rename them to. `GemRB` owns no `Refresh`; the HUD is refreshed by
`Interface::HandleEvents`' `EF_*` flags (`Interface.cpp:716–805` — `EF_PORTRAIT` runs
`PortraitWindow.UpdatePortraitWindow`, `EF_ACTION` runs `ActionsWindow.UpdateActionsWindow`) and every
window is redrawn from `Interface::DrawWindows` each frame, which is why `InventoryCommon.py`'s
handlers simply `return` after `DropDraggedItem` (`:45–62`, `:64–78`, `:161–171`). The port's interim
CHU/DOM layer has no frame to be redrawn on, so it does need telling.

Decision: the telling is a **module-level host seam**, `setInventoryRefreshHandler(handler)` — the
same shape as `GUICommonWindows`' `setSelectionChangeHandler`, which is the established pattern for
"the engine did something the interim view must repaint". `apps/game` registers the WIN_INV repaint
where it builds its services, and the GUIINV harness registers its own; the seven sites call a local
`refreshPage()`. With nobody registered the call is a one-time warning (rule 12) and nothing else —
never a silent no-op, never a crash.

Rule 13's order is respected: the mechanism upstream has (event flags + per-frame drawing) stays the
engine's; the seam exists only at the platform boundary the interim host genuinely cannot cross, and
it lives outside the engine's facade namespace so no future script mistakes it for a binding.

Pins: `r2085-inventory-refresh-handler.test.js` — REFRESH-1 (a drop onto a party member runs the
installed repaint), REFRESH-2 (a non-party target returns before it, `:164–165`), REFRESH-3 (no
handler is a logged no-op; re-installing re-arms it), REFRESH-4 (a throwing `refresh` getter proves
the drop path never reads the old name). Suite 8057 passed / 0 failed / 211 skipped. Census
35 → 34 names, 64 → 57 sites.

## 2026-12-07 · r2086 — the campaign exit belongs to the engine, and the host reload was a stand-in

The r2066 facade census listed `returnToStart` among the names a GUI script reads and the facade
never defines. Reading it upstream flips the finding: there is no helper to name. `GUIOPT.py:475–476`,
`GUISAVE.py:315–317` and `GUIWORLD.py:144–147` each inline the same two calls, in this order:

```python
GemRB.QuitGame ()
GemRB.SetNextScript ("Start")
```

`QuitGame` assigns `QuitFlag = QF_QUITGAME` (`GUIScript.cpp:377–381`). The next `HandleFlags` sees
`QF_QUITGAME | QF_EXITGAME`, closes every window first (the close handlers still need `game` and
`gamectrl` alive), runs `Interface::QuitGame(exit=false)` and then, for the whole
`QUITGAME|EXITGAME|LOADGAME|ENTERGAME` set, removes the game control, hides the game window, resets
the `GlobalTimer` and clears `QF_QUITGAME` (`Interface.cpp:821–838`). In the same pass
`QF_CHANGESCRIPT` is consumed to `LoadScript(nextScript)` + `RunFunction(nextScript, "OnLoad")`
(`:889–893`). `Start` is the campaign chooser, so the pair takes the player back to the start screen
_inside this process_ — nothing about it needs a host to "go back".

The port had that pair, but as the fallback: `returnToStart` first asked `svc.returnToStart`, and
`apps/game` always supplied it (`returnToCampaign` = delete the URL params + `location.assign`). So
on the real host the engine's exit never ran, and the host owned a decision the engine already makes
— rule 13's exact shape (a host stand-in in front of an upstream mechanism, with the stand-in
chosen first).

Decision: the helper is the pair, unconditionally. The host members are deleted
(`hostWindowServices.returnToStart`, `main.js`'s `onQuitGame` wiring), and the rule-12 refusal stays
for a facade that lacks either call — a broken boot should say so, not throw. `returnToCampaign`
survives where it belongs: the campaign button's own navigation.

Not done here, deliberately: the host's `openLoadWindow` member (`GUIOPT.js:90`, `GUIWORLD.js:202`)
is the same family — upstream's `LoadGamePress` is a bare `GemRB.SetNextScript ("GUILOAD")`
(`GUIOPT.py:454–456`) and `LoadPress` is `QuitGame` + that (`GUIWORLD.py:149–152`) — but removing it
moves the load list from a host-built window to the engine's `CHANGESCRIPT` pump, which also retires
`GUILOAD.openLoadWindow`'s `afterGameOver` parameter (`GUILOAD.py:22–67` has neither the flag nor the
modal). That is its own round, with its own host-test re-pin, and it stays on the census.

Pins: `r2086-exit-pair.test.js` (EXIT-1 order, EXIT-2 `QuitPress`, EXIT-3 the logged refusal,
EXIT-4 a source guard against either host member returning); `r1881-guicommonwindows-tail.test.js`
rewritten — a throwing `returnToStart` getter proves the seam is never read. The host's
`hud-entergame.test.js` now asserts the engine's `nextScript` (`Interface.h:344`) instead of counting
a host callback. Census 34 → 33 names, 57 → 55 sites.

## 2026-12-07 · r2087 — one law, two facades: `SetVar` gets its `UpdateActorConfig` back

The r2066 census listed `vars` (3 sites, all `GUIINV.js`) as a facade name the scripts read and the
facade never defines. Upstream's three sites are plain bindings —
`GemRB.SetVar ("TopIndex", 0)` (`bg2/GUIINV.py:100`), `GemRB.GetVar ("TopIndex")` (`:115`), `:195` —
so the slice looked mechanical. It was not: reading the binding showed the port had **two**
implementations of it in `boot.js`, and the GUI scripts were getting the wrong one.

- `guiScriptSvc()` — the object every GUI script receives — wrote the dictionary and stopped.
- `guiScript` (the object the GUIScript plugin helpers take as `self`) carried the faithful law.

`GemRB_SetVar` (`GUIScript.cpp:3971–3978`) is not just a dictionary write: it ends with
`UpdateActorConfig ()`, and upstream's comment says why — _"this is a hack to update the settings
deeper in the core"_. `UpdateActorConfig` (`Actor.cpp:1570–1633`) refreshes `CFGCache` from the
dictionary: the critical-hit shake strength, the feedback level (`core->SetFeedbackLevel`), the
selection/command sound frequencies, the footsteps/war-cries flags, and the difficulty trio
(`gameDifficulty`, `difficultyDamageMod`, `difficultyLuckMod`, plus the Story Mode immunities). The
port re-ran it at `LoadGame` (`Interface.cpp:2583`) and through GUIOPT's slider seam
(`setGameplayOption`), and nowhere else — so a control whose `OnMouseUp` calls `SetVar` (the
autopause toggles, the effect-text level, anything a later script writes) left the cached values
stale until the next load. `GetVar` had the same split: the faithful version round-trips
`Py_NoneAsInt` (`GUIScript.cpp:3924`), the script-facing one deleted the key instead.

Decision: the script-facing facade adopts the faithful law — `String(name)`, `Number(value) | 0`
coercion, `PY_NONE_AS_INT` for None, `getVar` mapping the magic and missing keys to `null`, and the
`UpdateActorConfig` call. `PY_NONE_AS_INT` moved above both objects so there is one declaration for
it. Because `refreshActorConfig`'s getter reads `Game::difficulty` for the `Difficulty Level` key
(the canonical store an earlier round established), `setVar` writes that too — the same two-write
law `setGameplayOption` already followed — otherwise a script-written difficulty would land in the
dictionary and never reach the cache.

Not done here, deliberately: the two facades still exist, and only the `getVar`/`setVar` pair was
reconciled. Whether `guiScript` and `guiScriptSvc()` should be one object is a structural question
(a rule 11/13 "one canonical home" sweep of `boot.js`), not a bug fix; it is recorded as the next
step of this family rather than guessed at now.

Pins: `r2087-svc-setvar-law.test.js` — SETVAR-1 the cached shake strength follows `SetVar`,
SETVAR-2 the difficulty trio (slider 2 → `CFGCache.gameDifficulty` 3, 0 → `Difficulty.Easy`),
SETVAR-3 the None round-trip and a missing key, SETVAR-4 no `vars` bag on a real facade.
`r1893-guiinv-refresh.test.js` keeps the three inventory sites honest: its fake svc now has a
throwing `vars` getter. Census 33 → 32 names, 55 → 52 sites.

## 2026-12-07 · r2088 — `getWindow`: the host mirrored the engine, so nobody noticed

The census listed `getWindow` as an unbound facade name with three sites. Upstream's three sites are
all `GemRB.GetView`:

- non-PST `UpdateSlot` — `Window = GemRB.GetView ("WIN_INV")` (`InventoryCommon.py:756`);
- PST map notes — `MapWindow = GemRB.GetView ("WIN_MAP")` (`pst/GUIMA.py:112`);
- PST auto-equip — `UpdateInventoryWindow (btn.Window)` (`pst/GUIINV.py:259`), the control's own
  window.

And `bg2/GUIINV.py:27` is where `WIN_INV` comes from: `Window.AddAlias("WIN_INV")` on the inventory
page itself. So the registry is the law, and every module that needs the page reads the alias.

The port's `apps/game` supplied `getWindow: () => getScriptingView("WIN_INV", 0)` — an exact mirror of
that law, which is precisely why nothing broke and why the name survived: the HUD path got the right
window through a substitute, the engine path was never exercised, and the PST variant
(`svc.getWindow?.() ?? null` after a real `WIN_MAP` read) was dead weight. Two of the three sites had
already been written "the right way, with a fallback to the wrong way", which is the signature of a
seam somebody meant to retire.

Decision: all three read the registry, no facade name. The PST auto-equip keeps `btn.Window` (as
upstream) and logs a control with no window instead of guessing a view (rule 12). The host member is
deleted.

Test consequence worth recording: three harnesses built plain-object "windows" and handed them to
`svc.getWindow`, so the alias path was never exercised. Each now gives its fake the two `View` methods
a real window has (`assignScriptingRef`, and a `removeScriptingRef` that really unregisters, since
`View.AddAlias`'s overwrite path evicts the incumbent), clears the process-global group first
(`ScriptEngine.GUIDict.delete("win_inv")` — the registry outlives a harness), registers it as
`WIN_INV`, and exposes `getWindow` as a **throwing** getter. That last part is the general
prevention now in `lessons-learned.md`: a fake that quietly authorises the name under test cannot
distinguish a fixed path from a broken one.

Pins: `r1883-inventory-slots.test.js`, `r1893-guiinv-refresh.test.js`, `r2028-pst-guiinv.test.js`
(aliased fake windows + throwing `getWindow`), plus the census test. Census 32 → 31 names,
52 → 49 sites; the PST family reads zero.

## 2026-12-07 · r2089 — a binding that spoke the engine's signature, and the names invented around it

The store family's smallest census name was `getActorById` (one site): the temple cure pane looked the
store owner up itself before passing it as the spell's caster. That lookup existed because the binding
table carried `ApplySpell: "applySpell"` — a bare alias to the port's _engine_ face, whose signature is
`(ref, target, caster, level)`. Upstream's binding is a different function:

```
GemRB.ApplySpell (globalID, resref[, casterID])
```

`PARSE_ARGS(args, "iO|i")` (`GUIScript.cpp:11305`), the target resolved by GET_ACTOR_GLOBAL (:11308),
and the caster by upstream's own chain — `casterID < 1000 → game->FindPC`, otherwise the **current
area's** `GetActorByGlobalID`, then the game's, and the target itself when nothing resolves
(:11310–11318) — then `core->ApplySpell(resref, actor, caster, 0)`. So in upstream's world the caller
passes _ids_, and the binding owns every lookup.

Five scripts in the port call it in upstream's order — `bg2/Game.py:40,46` (the Edwin and Anomen
epilogue spells), `GUICommon.py:197` (`AddClassAbility`'s `AP_*` arm), `LUHLASelection`'s `AP_*` list,
and `GUISTORE.py:1885–1892`'s temple cures — so each one handed an actor object to the _resref_
parameter. Through the bare alias that meant `core->ApplySpell("[object Object]", …)`: a lookup miss and
a silent no-cast, on paths that run in the real game (companion epilogues, class abilities, temple
healing). The one site that used the engine's order had to re-implement GET_ACTOR_GLOBAL in script
code, which is where `getActorById` came from.

Decision: fix the binding, not the five callers. It now takes upstream's signature, accepts a live
Actor or an id on each side through the port's `actorOf` (the established GET_ACTOR_GLOBAL equivalent),
follows the caster chain exactly, and answers `null` with a rule-12 log for an unresolvable target or a
missing resref instead of casting into the void. The five sites call it in upstream order; the temple
pane passes `StoreOwnerID` and lets the binding resolve it; the host's `applySpell` and `getActorById`
store-bag members are deleted.

Worth recording as a pattern: three of this sweep's findings (`svc.refresh`, `svc.getWindow`,
`svc.getActorById`) were _compensations_ — script-side code working around a binding or seam that did
not match upstream. The census name is the symptom; the defect is one layer underneath, in the binding
table, and only reading the `.cpp` signature shows it. The same table still carries a few aliases whose
upstream argument shapes have not been compared — that comparison is the next sweep of this family.

Pins: `r2089-applyspell-binding.test.js` (APPLY-1..5, including the whole caster chain and both logged
refusals), `r1918-store-heal.test.js` re-pinned on `casterID`, and `gui-inventory.test.js`'s four store
fakes moved to the binding's shape. Census 31 → 30 names, 49 → 48 sites.

## 2026-12-07 · r2090 — an argument the seam dropped, and a bag that was pure noise

Two smaller findings closed together because they are the same shape: an argument upstream passes that
the port's seam did not carry.

**`svc.classTables` (3 sites).** `DualClass.js` and `LUProfsSelection.js` handed a
`{Classes, ClassText, KitList, …}` bag to `GUICommon`'s `getClassRowName`/`getKitRowName`/
`getActorClassTitle`. Upstream keeps those tables in `CommonTables`' module globals
(`CommonTables.py:41–54`, loaded once by `CommonTables.Load()`), and the port mirrors that exactly
(`CommonTables.js` state + `getCommonTables()`), with `resolveTables(tables)` falling back to the
globals whenever no bag is passed. None of the three bags was ever supplied by a host, so the helper's
fallback limb was doing the work; had anyone filled one, it would have silently _overridden_ the
canonical cache with a second copy — the "two homes for one law" shape this sweep keeps meeting. The
arguments are deleted.

**`GemRB.GetString`'s flag word.** The binding is `PARSE_ARGS(args, "O|i")` with `flags = 0`, then
`core->GetString(strref, STRING_FLAGS(flags))`; `Interface::GetString` uses that word twice — `NONE`
lets it apply the dictionary's "Strref On", `STRREFOFF` suppresses it, and the ALL_STRINGS_TAGGED
feature or's in `RESOLVE_TAGS` (Interface.cpp:1353–1372). The facade's seam was
`getString: (ref) => getString(ref)`, which forwarded `undefined` as `options`: on any game without
ALL_STRINGS_TAGGED (classic BG2, IWD, PST) `flags | undefined` is NaN and "Strref On" is lost, and a
script that passed flags had them dropped on the floor. It is now
`getString: (ref, flags = STRING_FLAGS.NONE) => getString(ref, flags)` — the default belongs on the
seam, because the binding's own default is Python's `0`.

Both are pinned by `r2090-gui-seam-args.test.js`, including a source guard on the facade shape: the
regression is invisible to behaviour tests (a NaN flag word simply resolves fewer tags), so the guard
is what keeps it fixed.

Census 30 → 29 names, 48 → 45 sites. FA-52, FA-53.

## 2026-12-07 · r2091 — three module calls the facade was standing in for

The `svc.*` census (`audit-svc-names-r2066.md`) keeps finding names the port invented, but these three
are a different shape from the previous slices: they are not misspelled or missing **bindings**, they
are Python **module** calls (`GUICommonWindows.CloseTopWindow`, `Button.SetBAM`, `Button.SetSprites`)
that a script reaches through an `import`, so no `GemRB.*` binding was ever going to exist. The port
had flattened each into a facade member, and the flattening also moved the law:

- `MenuWindow.py:93,308` → `GUICommonWindows.CloseTopWindow` (`GUICommonWindows.py:130–136`). The port
  already exports `closeTopWindow(svc)`; `restPress` and the Esc button now call it. The new
  `MenuWindow → GUICommonWindows` edge is upstream's own `import GUICommonWindows`, and it closes the
  cycle that already ran the other way (`GUICommonWindows → MenuWindow` for
  `UpdateMenuWindowControls`); both sides are function declarations, so the ESM cycle is harmless at
  call time. The old `svc.closeTopWindow?.()` was additionally silent on a real boot (rule 12).
- `PortraitWindow.py:69` → `hpBar.SetBAM("GUIHITPT", band, 0)`. `Button.SetBAM` is
  `SetPicture(GetSprite(resref, pal, cycle, frame))` (`GUIClasses.py:343–344`), so the severity band is
  the **cycle**. The port's `getAnimationFactory(...).getFrame(band, 0)` passed the band as the _frame_
  — a wrong argument slot that only an IWD2 boot would have shown. It now calls `setBAM`. Rule 12's
  warning survives as `!hpBar.picture` after the call (upstream's `GetSprite` is silent).
- `LUProfsSelection.py:365` → `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, i.e. `Button_SetSprites`
  (`GUIScript.cpp:2386–2419`). The pre-check on the BAM goes away because upstream calls
  unconditionally and the binding logs its own missing-resource error.

**The one that had to stay indirect.** `GUICommonWindows.py:288–291` is
`import GUIINV; GUIINV.OpenInventoryWindow ()` inside a **shared** module. Python's `sys.path` puts the
game's own GUIScripts directory first (`GUIScript.cpp:13245`), which the port mirrors in
`resolveGuiScriptModule` — so a static `./GUIINV.js` import would have been a BG2-ism leaking into
PST/IWD2 (rule 15), exactly the class of bug the old host seam was hiding: the host always filled
`hudServices.openInventoryWindow` with the BG2 window. The click now dispatches
`RunFunction("GUIINV", "OpenInventoryWindow")` (`Interface.cpp:1959–1967`) — the port's own resolution
of that same order, and an argument-less call passes the facade, which is the binding law upstream
relies on. The host member is deleted (rule 13).

Census 29 → 26 names, 45 → 39 sites. FA-54, FA-55, FA-56.

## 2026-12-07 · r2092 — the load list the host was opening for the engine

`GUIOPT.py:453–455` (`LoadGamePress`) and `GUIWORLD.py:149–152` (`LoadPress`, the death window's Load
button) are the shortest bodies in the GUI scripts: the first is `GemRB.SetNextScript ("GUILOAD")`, the
second `GemRB.QuitGame (); GemRB.SetNextScript ("GUILOAD")`. The port read an invented
`svc.openLoadWindow` first — a host member — and used the script hand-off only as the fallback. Two
consequences, both user-visible on the web host: the authored buttons opened the host's list without
raising QF_CHANGESCRIPT (so no GUILOAD script state existed), and the death window `return`ed before
`QuitGame`, i.e. the dead session kept running underneath the load list.

Both bodies are upstream's again; the host keeps its own HUD toolbar Load member, which is the host's
API rather than a script seam. Restoring the pair exposed three host assumptions the seam had masked,
and each was resolved toward the engine rather than around it:

- **The list arrives a frame later.** QF_CHANGESCRIPT is drained by `Interface::HandleFlags`
  (`Interface.cpp:889–893`), so `apps/game`'s HUD test pumps one Main frame instead of expecting a
  synchronous hand-off. That is the upstream ordering, not a host quirk: `SetNextScript` only sets the
  flag (`Interface.cpp:4238–4242`).
- **The game-over Load really quits.** With `QuitGame` first, HandleFlags closes the window stack
  (`:824`) and the list opens over it — the death window does not survive to return to. The test now
  asserts that end state instead of a host-era "Cancel returns to the game-over choices".
- **The page name is a projection.** `hud.getTopPage()` returned null for a page the engine opened
  itself; it now derives the page from the scripting group the top window was registered under
  (`RegisterScriptableWindow`, `GUIFactory.cpp:14–22`) and keeps the host's own tags only as a hint.
  Same rule as elsewhere: the engine owns the window stack, the host names what it sees.

Census 26 → 25 names, 39 → 35 sites. FA-57.

## 2026-12-07 · r2093 — the bag that could never open, and the resref the Function word read

`GUISTORE.isContainer` asked `svc.storeExists(item.Name)`. No facade defines that member, so on a real
boot `canOpenBag` was always false and the shop pane could not open a bag — a container item simply sat
there. Upstream's test is `Item['Function'] & ITM_F_CONTAINER` (`GUISTORE.py:1148`, `:1694`), and that
word is not a store-window concern at all: `GemRB.GetItem` computes it (`GUIScript.cpp:9164–9206`), with
CAN_DRINK/CAN_READ/CAN_SELECT/CAN_STUFF. The port already owns the computation once, as `itemFunction`
in `InventoryCommon.js` (built for the item-description window), so `isContainer` now asks it.

Wiring the canonical law exposed a second defect in it: the CAN_STUFF limb called `gamedata->Exists` with
`item.ItemResRef`, but an engine `Item` carries its own resref as `Name` (`Item.js:195`; `ItemResRef` is
the slot-side field, `CREItem`). So the STUFF bit had never been set for **any** real item — the
existing pin in `gui-item-description.test.js` passed only because its fake authored `ItemResRef`, the
same fixture-authors-the-name hazard as FA-22. `itemFunction` now takes upstream's resref explicitly
(`(gs, item, resref = item.Name)`), matching `GemRB.GetItem`'s argument, and the fake carries `Name` as
the engine does.

Same round, same family: the invented `svc.inventoryMode` override is gone. Upstream is
`Inventory = GemRB.GetView ("WIN_INV") is not None` (`:174`), which the port already had as the `??`
fallback; the two fixtures that had been _authoring_ the override (r1919, r1920) now answer the alias
lookup instead — close enough to a boot that the real BG2:EE store test opens BAG06 through the same
path.

Census 25 → 23 names, 35 → 30 sites. FA-58.

## 2026-12-07 · r2094 — the game control is a view, not a facade bag

Two `svc.gameControl` reads, both invented. Upstream's game control is not a `GemRB.*` binding at all:
`Interface::StartGameControl` aliases the control view into the scripting group `"GC"`
(`Interface.cpp:701–710`, `viewAddAlias(target, "GC", 0)`), and `GUICommon.py:770` pins it once as a
module global — `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")`. The port had flattened that
global into a facade bag nobody defines, so each read fell through to its `??` fallback and both
fallbacks were the wrong law.

`Container.py:128` is `ContainerWindow.SetEventProxy (GUICommon.GameControl)`. A proxied view is how
GemRB forwards a window's keys and clicks to the control (`View.cpp:673–684`); with `null` the loot
window kept every event to itself, so the party could not be walked or acted with while looting.
`GUICommon.js` now exports `gameControlView()` = `getScriptingView("GC", 0)` — the module global,
resolved per call exactly as Python resolves the attribute — and the container assigns that.

`GUICommonWindows.py:319` is `GameControl.GetTargetMode()`, the binding at `GUIScript.cpp:3231–3241`.
The old read made an armed-target press on a portrait _select_ that PC instead of casting/using on
them, because `TARGET_MODE_NONE` was the only answer it could ever get. The press now asks the bound
`gameControlGetTargetMode`, logging an ERROR and falling back to `TARGET_MODE_NONE` when a host omits
it (rule 12) rather than inventing a second source.

The pin earned a strengthening pass: the container fixture aliases a real `View` through
`viewAddAlias(view, "GC", 0)` before opening, so `window.eventProxy === getScriptingView("GC", 0)`
no longer passes on two nulls.

Census 23 → 22 names, 30 → 28 sites. FA-59.

## 2026-12-07 · r2095 — two laws the ported scripts asked a member nobody defines

`InventoryCommon.OnDragItem` (`InventoryCommon.py:92`) refuses an armour swap with
`GemRB.EvaluateString ("ActuallyInCombat()", True)`. The port asked `svc.inCombat?.()`, which no facade
member answered. The web host carried a stand-in for it (`() => eng.evaluateString("ActuallyInCombat()")`),
which is exactly the rule-13 shape that hides a defect: on the browser the law worked, and on every other
boot — headless probes, the CLI, a harness — `inCombat?.()` was `undefined`, so **armour could be swapped
in the middle of a fight** and the AC changed under the player without the refusal message.

The site now asks the real binding, the facade's `EvaluateString` (`GUIScript.cpp:7930–7944`, which sends
the current area the way upstream does), logs an ERROR when a host has no such member, and the host's own
`inCombat` member is deleted rather than kept beside the law.

`GUICommonWindows.GetActorRaceTitle` (`GUICommonWindows.py:68`) is `GUICommon.GetRaceRowName (actor)` — a
Python _module_ call. The port had flattened that onto the facade too (`svc.getRaceRowName`), and again
nothing defined it: every IWD2 race title resolved through the empty-string row. It now calls the port's
canonical `getRaceRowName` (`GUICommon.js:156`), passing the IWD2 branch flag and the facade the IWD2
subrace lookup needs — the same function the chargen pages already use.

Both fixes came with the fixtures that had been _authoring_ the invented names. Each armour-law harness
(`r1884`, `gui-inventory`, `r1889`, `r1653`) now answers the exact trigger text and asserts it, so a
drifted call fails instead of passing on a name the test itself supplied; the race-title pin drives a real
`racetext` table with its `ID` column.

Census 22 → 20 names, 28 → 26 sites. FA-60.

## 2026-12-07 · r2096 — the journal edit whose binding landed on the other facade object

The personal-note editor is a documented port extension (2026-12-06): selecting a saved note reopens the
editor on it and Done rewrites the text, a flow upstream's own Python leaves as a TODO — "too annoying
to implement" (`GUIJRNL.py:220–222`). The engine half was ported and pinned
(`GUIScript.js`'s `updateJournalNote`, which writes the note's text through the TLK override table
exactly as `SetJournalEntry` allocates one), and `boot.js` did expose it — on `guiScript`, the
host-facing object, not on `guiScriptSvc()`, the bag the GUI scripts are bound with.

So `svc.updateJournalNote` was `undefined`, and the Done handler's `!svc.updateJournalNote?.(…)` took
its refusal branch: "Could not update journal note", the editor never closed, and the edit was lost.
A fixture that supplied the member hid it, the FA-22 shape again. The binding now sits on the facade
beside `createString`, with the same TLK seam.

The pin drives the whole flow instead of the add path only: the editor seeds the saved text, Done writes
the new text and the window closes with its alias cleared. Writing it also pinned the override-table
contract the fake had wrong — the engine passes `INVALID` to mean "allocate a fresh ref" and an existing
override ref to mean "update in place", so a note edit legitimately moves the journal entry's `strRef`.
Census 20 → 19 names, 26 → 25 sites. FA-61.

## 2026-12-07 · r2097 — an action handed to the trigger evaluator

Talking to an item is `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)", pc)`
(`InventoryCommon.py:960–968`). The binding's second argument is the **sender**, so `Myself` is that PC
(`GUIScript.cpp:7878–7899`); the port's own binding accepts the Scriptable directly for exactly this kind
of in-tree caller. The script asked an invented `svc.executeStringForActor(pc, text)`.

The web host did provide it — and there the defect hid behind the wrong half of the script engine: both
`executeStringForActor` and the host's `executeString` called `eng.evaluateString(sender, text)`, the
_trigger_ evaluator (`GameScript.cpp:1994–2018`). An action text handed to `generateTrigger` does not
parse, so it silently executed nothing: the item dialog never started, `SetCursorState(0)` in the death
window's body never ran, and `AdvanceTime` from the area-info pane never advanced anything.

The site now calls the facade's `ExecuteString` in upstream's order, with a logged ERROR when a host lacks
it, and both host members are deleted so the engine's action law is the only path (rule 13). The pin
asserts the exact string _and_ that the PC arrives as the sender, so `Myself` provably resolves to that
actor. Census 19 → 18 names, 25 → 24 sites. FA-62.

## 2026-12-07 · r2098 — the Dual Class button that was never pressable

`GUIREC.py:101` asks `GUICommon.CanDualClass (pc)` — a module call, like the `GetRaceRowName` case one
round earlier. The port had flattened it onto the facade (`svc.canDualClass`), nothing bound it, and the
records page built its control 0 state from `undefined`: the Dual Class button was DISABLED on every
boot, so no player could begin a dual-class from the records screen.

`GUICommon.js` owns the module function again — `canDualClass(actor, gameData, tables)` — and the rule
itself stays in its one home, `core/DualClass.js` (the port already had it there for the host's
`eng.canDualClass` and for `DualClass.js`'s commit path). The only real question was the actor table set:
`initActorTables` builds `id2ClassName`, `dualSwap`, `classcount`… and is far too heavy to run per
repaint, while upstream's `CommonTables` globals are built once. So the port memoises it per game data in
a `WeakMap` (nothing retains a discarded GameData) and logs a WARNING when the game data has no
`classes.2da` rather than letting upstream's FATAL exit take a host down (rule 12).

The pin is a real BG2:EE boot. The harness PC is a blank sheet, so it could not dual-class for a reason
that had nothing to do with the wiring — the test now raises the six base stats to the `abdcscrq` /
`abdcdsrq` minimums, proves `eng.canDualClass(pc).can`, and asserts the button is UNPRESSED; the fake
`canDualClass` member it used to author is deleted, so the assertion can only pass through the real law.
Census 18 → 17 names, 24 → 23 sites. FA-63.

## 2026-12-07 · r2099 — `Gears` was an argument, so every window got the clock

`def SetupMenuWindowControls (Window, Gears = None, CloseWindowCallback = None)` (`MenuWindow.py:81`). The
port read `svc.gears ?? true`, i.e. it turned a _parameter_ into a facade global and then gave every call
site the same fallback. Upstream's callers disagree on purpose: `MessageWindow.py:60` and
`iwd2/MessageWindow.py:24` pass `1` (the pause/clock button, and the control id the rest button takes),
while `pst/MessageWindow.py:74` passes nothing. So PST's option pane grew a clock button upstream never
creates there, sitting where its rest button should be.

The function takes upstream's parameter again (`gears = false`, the two MessageWindow sites pass `true`,
PST passes nothing), which is the whole fix — one call site never had an opinion, it had a default it
should not have seen.

The pin is a **throwing** getter: the HUD fixture defines `get gears() { throw … }`, so re-introducing a
facade read fails loudly instead of quietly defaulting, and the existing clock-dial assertions keep
proving the BG2 sidebar really is built with `Gears = 1`. Census 17 → 16 names, 23 → 22 sites. FA-64.

## 2026-12-07 · r2100 — the IWD2 race lookup read a facade member nobody defined

`IDLUCommon.GetRace (pc)` (`iwd2/IDLUCommon.py:41–46`) is two `GetPlayerStat` calls and
`CommonTables.Races.FindValue ("ID", Race)` — the module global the port already loads through
`CommonTables.js`. The port had `tables ?? svc.tables ?? null`: a third optional argument is fine (several
in-tree callers pass their own set), but the _fallback_ pointed at a facade member nothing defines. So
every caller that passed no table set got `null` — the module's own `SetupSavingThrows` (`:58`) and the
IWD2 paperdoll path — and the subrace-packed race row never resolved.

The fallback is `getCommonTables()` again, which is what upstream reads. The pin proves both directions:
the globals answer when no argument is given (served through `loadCommonTables`), and an explicit
argument still beats a deliberately wrong `svc.tables` — so the test cannot pass by accident on either
side. Census 16 → 15 names, 22 → 21 sites. FA-65.

## 2026-12-07 · r2101 — the store module's state goes back where upstream keeps it

`GUISTORE.py` holds `Store`, `Bag`, `inventory_slots` and `ItemButtonCount` as **module globals**, and
`OpenStoreWindow ()` takes no arguments at all — its first act is `Store = GemRB.GetStore ()`
(`:166–260`). The port instead threaded a host-built `session` bag (the engine's `StoreSession`) into every
pane. Seven binders read it, three of them through `const { session, getString } = svc`, which is why the
facade census only ever saw four sites: the destructuring hid the rest from a `svc\.` scan. Alongside it
went `tab` (which service to open on, a host argument where upstream reads `store_buttons[0]`),
`storeRef`, and two host members standing in for real bindings — `leaveStore(ref)` and
`reopenInventory()`.

The consequences ranged from "nothing opens without the host bag" to a state leak the user could see:
`CloseStoreWindow` never called `GemRB.LeaveStore ()` (`GUISTORE.py:123`, `GUIScript.cpp:7062–7075`), so
the core kept the old store current and the next merchant visit traded the previous shop's stock. It also
skipped `SetSelectionChangeHandler (None)` and `CloseTopWindow ()` on the non-inventory branch
(`:135–142`), so the selection handler and the top window outlived the pane.

Now: the session is bound where the engine creates it (`openStoreSession` → `bindStoreSession`), every pane
reads the module global and logs an ERROR if a host opens one unbound (rule 12), the first service is
`store_buttons[0]` again, and `closeStoreWindow` runs upstream's body line for line — `LeaveStore`, then
`GUIINV.OpenInventoryWindow ()` or `GamePause(0, 3)` + `SetSelectionChangeHandler(None)` + `CloseTopWindow()`.
The fixture side had to move too: 8 test helpers used to put a `session` on their svc bag and now bind it,
and `r1666`'s CloseBag pins count `svc.LeaveStore` (the binding) instead of the invented member.

Census 15 → 10 names, 21 → 13 sites. FA-66.

## 2026-12-08 · r2102 — the quick-weapon law goes back into ActionsWindow

`ActionQWeaponPressed (which, reset = True)` (`ActionsWindow.py:549–567`) is a **module function** in the
GUI script, called by the quick-weapon button (`:232`) and by `SelectWeaponSet (setIdx)` with `reset =
False` (`:299–302`). The port had the law one layer down, in `plugins/GUIScript/GUIScript.js`
(`pressQuickWeapon(gs, actor, slot)`), reached from the bar through a boot host service and from the host
through its own member — the shape rule 13 warns about, and the copy had drifted from upstream in three
places while it sat there:

- the current set was recomputed as `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf(...)`
  instead of `GemRB.GetEquippedQuickSlot (pc, 1)` (`:552`) — the binding's own translation law, including
  what it answers when the equipped slot is not one of the four quick-weapon slots;
- the IWD2 `reset` clamp was missing (`:554–556`, "on the main action bar we always present the same
  slot"), so an IWD2 bar press could ask for a set other than the one it draws;
- the magic slot was tested by comparing inventory slots, where upstream tests the slot-table row
  (`qs == 38`, `:558–559`).

The law is now `actionQWeaponPressed(svc, pc, which, reset = true)` in `ActionsWindow.js`, module level with
the binding surface passed in — the same shape as `quickSpellButton` in the same file, so the rule pins
without a CHU window (rule 8). The plugin function, the boot service member and the host member are
deleted. Upstream's literal 38 is the BG2 slot-table row for the magic slot; the port asks the game's own
slot table for that row so IWD2 and PST compare their own number (rule 15 — identical on BG2, where the
row is 38).

Two supporting divergences surfaced while wiring it and are fixed in the same round:

- `GameControlSetTargetMode` in the facade set `targetTypes` to the default filter only. Upstream
  (`GUIScript.cpp:3205–3221`) does `gc->SetTargetMode(TargetMode(Mode & GA_ACTION))` and
  `gc->targetTypes = (Mode & GA_ACTION) | Types`, with `Types` an optional second argument. The attack arm
  of the quick-weapon law passes `GA_NO_DEAD | GA_NO_SELF | GA_NO_HIDDEN` and relies on the mode bits being
  OR'd in, which is exactly what the old copy dropped.
- The facade carried no `displaymsg`. Every GUIScript.cpp entry point can print through
  `core->GetDisplayMessage()`, and `GemRB_SetEquippedQuickSlot` does — the curse refusal and the set
  feedback (`GUIScript.cpp:10939–10984`). A bag-bound `svc.SetEquippedQuickSlot (pc, …)` therefore threw on
  `gs.displaymsg.displayConstantString` before it could say anything; the facade carries it now, which also
  un-breaks the IWD2 chargen and PST float-menu callers of the same binding.

Census 10 → 9 names, 13 → 11 sites. FA-67. Pins: `quickslot.test.js` on real BG2 demo data (cursed set
refused with the HC string, the switch equips, the next press arms attack with the exact filter word, the
one after clears it) and `r1652-wave10-guisc.test.js` (the keymap's `ActionQWeapon2Pressed` still equips
set 2, now through the real binding rather than a recorded host member).

## 2026-12-08 · r2103 — world-map travel: the name, and the binding behind it

`GUIMACommon.MoveToNewArea` ends with `GemRB.CreateMovement (travel["Destination"], entrance,
travel["Direction"])` (`GUIMACommon.py:34`). The port read `svc.createMovement` — a camelCase spelling no
facade defines — and the defect stayed invisible because this module is bound with two different bags. The
host's authored map page (`apps/game` `windowServices`) carried its own `createMovement` member calling
`eng.createMovement`, so a click on the world map worked. Boot's `RunFunction("GUIMA",
"OpenTravelWindow", d)` path (`ScriptableRuntime`) hands the module `guiScriptSvc()`, which has no such
member, so that travel pane logged "no CreateMovement seam" and refused every destination.

Looking at the real binding to fix the spelling turned up a second, worse defect: `CreateMovement` read
`gs.game?.currentArea`, and `Game.currentArea` is the area-name **string** (`Game.js:216`, `:457`) — the Map
is `Game::GetCurrentArea()`. Every call therefore fell into `scriptError("CreateMovement", "no map")`. Both
halves were dead code that nothing exercised, which is exactly why the census matters.

Now there is one implementation, module level in `plugins/GUIScript` (`createMovement(gs, area, entrance,
direction)`), doing upstream's work: `TEAM_MOVEMENT` decides `CT_WHOLE` versus `CT_GO_CLOSER`
(`GUIScript.cpp:2779–2783`), `GetCurrentArea()` gives the Map, and `Map::MoveToNewArea` receives
`direction >>> 0` as upstream's `(unsigned int)` cast does. The port's one platform deviation stays where
it was and is now inside the binding rather than beside it: `Map.cpp:263` loads the destination
synchronously, while a web host must prepare it, so `game.services.prepareArea` (wired in `apps/game
main.js`) is awaited and the promise is handed back to `GUIMACommon.py:35–40`'s travel feedback. Every
refusal logs (no map, destination unprepared, source area changed, load error).

The boot API keeps `eng.createMovement` as a one-line delegate to that function (the host's keymap travel
still uses it), and `windowServices` no longer carries a `createMovement` member at all — the facade's
`CreateMovement` is what the script finds there now.

Census 9 → 8 names, 11 → 9 sites. FA-68. Pins: `gui-guima.test.js` (the harness bag speaks the binding
name; the no-seam path still logs and stops; the promise branch still defers the travel feedback) and its
real BG2:EE case, which travels on a destination click through the binding with the asynchronous ARE
preparation.

## 2026-12-08 · r2104 — the chargen overview step calls the function it imports

`CharGen6.py:97` ends with `return DisplayOverview ()`, the `CharGenCommon` module function. `CharGen6.js`
already imported that exact function — and still asked `svc.displayOverview (6)`, with `onLoad` manufacturing
the member (`{ ...svc, displayOverview: (step) => displayOverview(step, svc) }`). Nothing bound it on the
engine facade, so any caller that reached the chargen-6 step through the real bag got `undefined` back
instead of the overview, silently.

The host was leaning on the same seam in the opposite direction: `apps/game/random-hero.js` passed
`displayOverview: () => null` purely to keep the overview window from opening while it generated a
character. That is a host convenience standing where the engine seam belongs (rule 13), and it also made the
invented name look intentional.

Now the body calls the imported `displayOverview(6, svc)` and nothing else, and the first half of
`CharGen6.py`'s OnLoad — the skills/profs/spells reset and the arcane/divine slot rebuild (`:21–95`) — is
exported as `resetCharGenSkillPicks(pc, svc)`. The host's generator calls that, so it runs the engine's
picks law and simply does not ask for the GUI step it never wanted.

Census 8 → 7 names, 9 → 8 sites. FA-69. Pins: `gui-chargen-skills-overview.test.js` now observes the step
the honest way — through the window `DisplayOverview` loads (`loadWindow(0, "GUICG")`) and the `Step` var it
publishes — instead of a fake callback; `gui-chargen-overview.test.js` continues to drive the overview
against the real CHU, and `apps/game/random-hero.test.js` covers the generator path.

## 2026-12-08 · r2105 — two `core->` values that had been living on host bags

`GUIOPTExtra.PrepareINIKeyList` parses `GamePath + "/gem-" + iniFile` with Python's configparser
(`GUIOPTExtra.py:110–113`), and GemRB's Console control joins its history file onto
`core->config.GamePath` (`Console.cpp:142,152`). Both are `core->` state, and the port had both on host
bags rather than on the facade:

- `getIniText` was defined on the boot API and then re-exposed by `apps/game`'s `windowServices` so the
  "Hidden options" pane could list a `gem-<INIConfig>` file. Any bag without that hand-wiring — the engine
  facade included — read `undefined`, and the pane listed nothing.
- `gamePath` never existed anywhere: `consoleServices()` forwarded `svc.gamePath`, and no facade defines
  it, so the console's history path fell back to `"."` and the load/save of `gemrb_console.txt` pointed at
  the process's working directory instead of the game.

`boot.js` owns one `readIniText(name)` now: the engine's own `FileStream` first (the platform filesystem
the engine was given), then the mounted install through the resource scheduler, decoded as `windows-1252`
like upstream's byte read. It is bound on the facade as `getIniText` and the boot API delegates to it, so
there is a single implementation (rule 11) and the host member is gone (rule 13).

`gamePath` rides the facade as `config.GamePath`. In the port that is the empty mount root, because the
platform filesystem handed to the engine is already rooted at the install — which resolves
`pathJoin("", "gemrb_console.txt")` to the same place upstream's `<GamePath>/gemrb_console.txt` lands, next
to `dialog.tlk` and `chitin.key`.

Census 7 → 5 names, 8 → 6 sites. FA-70. Pin: `r2066-svc-names.test.js` gains a case that boots real
BG2:EE data and asserts `svc.gamePath` is the mount root and that `svc.getIniText` answers for a missing
`gem-…` file without throwing.

## 2026-12-08 · r2106 — the IWD2 spell list, and the load flag the host always set

Two more bag members that should never have existed, each with a screen behind it.

`iwd2/CharOverview.py:234–252` opens its spell-book section with `import Spellbook` and
`KnownSpells = Spellbook.GetKnownSpells (MyChar, bt)` (`:235`, `:240`). The port had long since ported that
function (`GUIScripts/Spellbook.js:getKnownSpells`, the `Spellbook.py:75–91` law) and even imported its
sibling `getKnownSpellsDescription` elsewhere — but the overview asked `svc.Spellbook_GetKnownSpells`, a name
with no upstream counterpart at all (no `METHOD` row in `GUIScript.cpp`), so every one of the eight books
(bard, cleric, druid, paladin, ranger, sorcerer, wizard, domain) came back empty and the IWD2 overview
printed no spells. It calls the module function now.

`LoadGamePress` decides whether loading must first ask permission with `if GemRB.GetView ("GC")`
(`GUILOAD.py:133–137`, complete with upstream's own "FIXME: is this the best way to know if we are ingame?").
The port already used that probe for `loadConfirmation`, and then took a separate host boolean,
`loadReplacesSession`, for the same question — which `apps/game` passed as `true` unconditionally, so the
pending-load UI state (cancel disabled, `update()` in flight) also ran when the load list was opened from
the main menu, where no `GC` exists. `openLoadWindow` computes `inGame` from `GetView ("GC")` once and uses
it for both answers; the host member is gone.

Census 5 → 3 names, 6 → 4 sites. FA-71, FA-72. Pins: `r1975-iwd2-charoverview.test.js` (the overview),
`r2003-iwd2-guiload.test.js` and `r2031-pst-guiload.test.js` (the load panes), `gui-options.test.js`.

## 2026-12-08 · r2107 — the store's own dispatch stops living on the bag

The store's service bar is four radio buttons whose presses are, upstream, plain module calls:
`OpenBuySellWindow ()`, `OpenIdentifyWindow ()`, `OpenStealWindow ()` and so on (`GUISTORE.py:68–104`), each
reading the module's `Store`/`Window` globals and ending in `ChangeStoreView` (`:172–180`). The port had the
dispatch correct — the tab table, the "not ported yet" warning, the pane switch — but wrote it as a closure
inside `openStoreWindow`, and then published it **onto the service bag** (`svc.openService = openService`) so
the footer binder, bound much later and from a different function, could call it.

That assignment is the whole defect. The bag the store is opened with is the host's shared `windowServices`
object, so one store visit left an `openService` closure on it for the rest of the session, closing over that
visit's `svc` and `storeWindow`; and the census could see the name only because the module had put it there.

Now `openStoreService(tab, svc)` and `changeStoreView(svc, fn)` are module-level functions over the module's
own `storeTab`/`storeWindow` globals, which is what upstream's globals are. `bindStoreFooter` calls
`openStoreService(tab, svc)` with the bag it was bound with, and `openStoreWindow` starts the store through
the same function. Nothing is written to the bag.

Census 3 → 2 names, 4 → 2 sites. FA-73. Pins: `gui-inventory.test.js` now drives the footer's steal tab and
asserts the pane the real dispatch loads (`GUISTORE:6`) instead of faking a member, and the store suites
(`gui-store-rent`, `r1666`, `r1653`, `r1918`, `r1690`) stay green.

## 2026-12-08 · r2108 — the last two names, and the census goes empty

The `svc.*` census ends here: `0 names / 0 sites`, with `UNBOUND = []` in `r2066-svc-names.test.js` so a
new name fails the suite instead of joining a list. Both of the last two were missing **seams** rather than
wrong spellings.

`Console.Exec` is `eval (cmd, globals(), locals0)` in Python (`Console.py:97`), with `sys.stdout` swapped
for a capture object that appends into the window's output area (`:85–96`). A JS engine has no Python `eval`
to borrow, so the port asked `svc.evalConsoleCommand` — and nothing ever supplied it, which is why the debug
console logged "no evalConsoleCommand seam" and dropped every line a player typed. `GUIScripts/Console.js`
now owns `evaluateConsoleCommand (cmd, scope, write)`: it builds one function from the line, hands it the
`consoleScope` shorthands as parameters (including a new `print`, which is what the captured stdout is),
evaluates it, and returns the value so `Exec` can hand it back to the console control. This is the port's
one place that evaluates source text, marked as such. A host whose policy refuses `new Function` (a browser
CSP) installs its own evaluator under `svc.evalConsoleCommand` with the same `(cmd, scope, write)` shape,
and `exec` prefers it; the facade binds the engine one so the console works with no host wiring at all.

The other was the BG2:EE portrait pane's magnifier. `bindRevealDetails` is a marked port addition — GemRB
wires no such control, since its highlight flag is ALT-driven (`GameControl.cpp:587–590`) — and the
behaviour it toggles lives on `GameControl.toggleRevealDetails`. The script called
`svc.toggleRevealDetails`, which the facade did not carry, so the button did nothing on the very UI
(BG2:EE's right pane) the port targets first. The facade exposes it now, delegating to the control and
logging an ERROR if the control has no toggle (rule 12).

Census 2 → 0. FA-74, FA-75. Pins: `gui-console-window.test.js` (the engine evaluator evaluates `1 + 1`,
captures `print`, and lands a syntax error in the window) and the census test's empty allowlist.

## 2026-12-08 · r2109 — the host bags stop shadowing the facade

Every GUI script in this port is bound with a service bag built as `{ ...eng.guiScriptSvc (), ...host }`
(`apps/game/gui-window.js` for the two production bags, `boot.js` ~5943 for the facade and ~6618 for the
module-seam `guiScript`). Spread order is the law here: the engine's bindings come first and the host's
own members are laid over them, so **a host member named like a binding replaces the engine's behaviour
for every script bound with that bag** — silently, because the member exists and calls something. That is
exactly the r2097 defect (`executeString` fed the trigger evaluator) one layer out, and nothing was
watching for it: the `svc.*` census that closed at r2108 asks _the script read a name nothing binds_, not
_the script read a host member instead of the binding_.

So r2109 turns it into a census rather than a hunt. `apps/game/host-facade-shadow.test.js` strips comments
from `boot.js`, `apps/game/gui-window.js` and `plugins/GUIScript/GUIScript.js` (a quote-aware scanner, so
`//` inside a string cannot truncate the file and a brace inside a string cannot end an object), extracts
the member names of `const svc = {`, of `PY_BINDINGS`, of `const hostWindowServices = {` and of
`const hudServices = hud && {`, and asserts that the intersection is exactly a **shrink-only** `SHADOWED`
list — the same discipline the `svc.*` allowlist had, and it fails on the first new overlap. The parsers
guard themselves (`facade.size > 80`, `pyBindings.size > 200`) so a matcher that stops matching cannot
make the test vacuous.

The census found 32 overlaps. Four were pure forwards to the very call the facade already makes —
`gamePreview: () => manager.getScreenshotPreview (eng.video)`, `updateVolume: (type) =>
eng.guiScriptSvc ().updateVolume (type)`, `getSaveGames: () => eng.getSaveGames ()`, `setGUIFlags: (value,
mode) => eng.game.setControlStatus (value, mode)` — and are deleted; the facade's own binding (or the
`guiHooks.windowServices?.gamePreview` lookup it already had as a fallback) is what scripts see now. The
remaining 28 stay listed with the reason each has to exist: the four injection points the facade itself
looks up (`loadWindow`, `gs`, `playSound`, `saveConfig`), and the members built on services the engine
cannot own (filesystem reload, screen mode, the journal editor's repaint, the EE-only magnifier).

The round's trap is worth keeping: the census first read the journal six (`GetJournalSize`,
`GetJournalEntry`, `SetJournalEntry`, `updateJournalNote`, with `GetGameVar`/`SetGlobal` beside them) as
more forwards and deleted them, and `hud-entergame.test.js:816` failed — the journal editor's stored entry
vanished (actual 2, expected 3). They are not forwards: they go through `eng.guiScript` (the module seam,
which is _not_ `guiScriptSvc ()`) and carry the window refresh that keeps the page in step with
`GemRB.SetJournalEntry` (`bg2/GUIJRNL.py:118–122`, `:179–260`). Restored, and recorded as FA-77
(`disproven`) with the failing assertion as its evidence — a name is not a forward until its body says so.
FA-76; pins `host-facade-shadow.test.js`, `hud-entergame.test.js`, `save-window.test.js`.

## 2026-12-08 · r2110 — the map is not the resref

r2109 left 24 host-bag members that shadow the engine facade. Working the journal/map end of that
queue turned up the defect the host members had been standing in for: `Game::CurrentArea` is the area
**resref** (`Game.h:266`), while upstream's `GET_MAP ()` is `GetCurrentArea ()` — the `Map`. Ten
bindings read `gs.game?.currentArea` as if it were the map: findInfoPoint's info-point scan, SetGlobal's
MYAREA sender, RevealArea, ExploreArea, StealFailed's owner lookup, SetMapDoor, SetMapnote,
SetMapAnimation, ApplySpell's caster and LoadRighthandStore. A resref string has no `tileMap`, no
`addMapNote`, no `getActorByGlobalID`, so all ten failed their `?.` guard and refused — silently, because
the browser path only looked fine thanks to `apps/game`'s own `RevealArea`/`SetMapnote` copies doing the
work, which is the host stand-in rule 13 says to delete rather than rely on. They call `getCurrentArea ()`
now, and the assertion that proved the family is real was already in the tree: `hud-entergame.test.js`'s
BG2:EE map-note editor (right-click the authored area map, type, save, read the ARE) went `0 !== 1` once
the host copy was gone, and green once the binding asked the accessor. The two unit suites that had
pinned the wrong shape (`r1720-python-bindings-gui.test.js`, `r2089-applyspell-binding.test.js`) keep
`currentArea` a string in their fakes and add `getCurrentArea ()`: a fake that models the defect cannot
catch it.

Two more defects fell out of the same read. `PY_BINDINGS.SetJournalEntry` spread its arguments into
`setJournalEntry`, whose text branch needs the `core->UpdateString` allocator (`GUIScript.cpp:5104–5108`);
without one it logged "no string table for new text" and returned, so a bag whose `SetJournalEntry` was
the binding dropped every note the journal editor stores (`bg2/GUIJRNL.py:118–122`) — again masked by a
host member. The binding threads `gs.createString (INVALID, text)` (the facade's `Interface::UpdateString`,
`:5525–5534`), pinned by `r2110-journal-binding.test.js` (allocated ref stored, the chapter-global and
delete paths, and the logged refusal when a facade genuinely has no allocator). `LoadRighthandStore`
ignored its own argument, reading a `TextScreen` off the resref string instead (`:6677–6692`); it loads
the store it is asked for and saves the replaced one through `gameData.saveStore`.

Hardening, not a reproduced bug: the facade's `game` member was the shorthand `game,` — a **snapshot**
of the boot-scope variable taken when the literal was built. A facade constructed before
`StartGame`/`LoadGame` therefore pinned `null` for all 55 `gs.game` reads, and even a live facade never
followed a later load. It is a getter over `gameRef` now, like the `getGame ()` beside it; the whole
suite stays green, which is the only claim made for it.

FA-78 … FA-80. Host bag: eight members deleted (RevealArea, SetMapnote, GetGameVar, SetGlobal,
GetJournalSize, GetJournalEntry, SetJournalEntry, updateJournalNote); shadow census 32 → 24. `gs`/`game`
stay on the host bag even though the facade carries both, because the same literal is
`guiHooks.windowServices` — the hook bag, which is _not_ spread over the facade, and a script handed it
directly (`gui-dualclass.test.js` does) reads them there and nowhere else.

## 2026-12-08 · r2111 — the shadow queue goes to five

r2109's census found 32 host members whose names the engine facade also carries, and the bag is
`{ ...eng.guiScriptSvc (), ...host }` — so each one replaced engine law for every script bound with it.
r2109 removed the four that were pure forwards, r2110 the eight journal/map ones; r2111 removes the
nineteen left: `canLevelUp`, `createString`, `displayString`, `gamePause`, `gameSwapPCs`, `getFont`,
`getGUIFlags`, `getOption`, `getScrollbarTemplate`, `getSpell`, `getSystemVariable`, `getVar`, `playSound`,
`setFullScreen`, `setOption`, `setTimedEvent`, `setToken`, `setVar`, `toggleRevealDetails`. Each was a
second copy of a binding — mostly `<eng.x>` or `eng.guiScript.<x>` forwards, three of them (`getGUIFlags`,
`getSpell`, `getOption`) byte-identical to the facade body — and the two host locals that existed only to
feed them (`gamePause`, `getSystemVariable`) go too. What is left on the bag is five names, each with a
reason: `loadWindow` and `saveConfig` (the facade's own `guiHooks.windowServices?.X` injection points),
`loadGame` (the browser reload boundary no engine can perform), and `gs`/`game` (the same literal is also
`guiHooks.windowServices`, the hook bag, which is _not_ spread over the facade — a script handed it
directly reads them there).

The point is not the line count. A GUI script that read `svc.getVar (...)`, `svc.setVar (...)`,
`svc.getOption (...)`, `svc.playSound (...)`, `svc.setFullScreen (...)` or `svc.canLevelUp (...)` was
reading the host's copy; it now reads the engine's binding, so the dictionary/None round-trip, the
`UpdateActorConfig` refresh, the `ScreenAction` preset and the level-up check are the ported law in one
place instead of two. Nothing else changes for the player — the host copies were equivalent or worse —
but the class of bug that hides behind "equivalent" (r2109's journal six, r2110's map accessor) has one
fewer place to hide.

`gui-dualclass.test.js` failed on the deletions and taught the round's lesson: it bound
`eng.guiHooks.windowServices` — the raw hook bag — as if it were the bag production hands the scripts,
which is `{ ...eng.guiScriptSvc (), ...hostWindowServices }` (`gui-window.js:594`, and the same shape at
`:602` for `hudServices`). It passed only because the host duplicated 24 bindings; with `getVar` gone the
chain's `svc.getVar` was `undefined` and its modal-focus assertion read window 5 instead of 7. The test
builds the production bag now (FA-81) — a harness that models a shape production never uses is pinning its
own gap, not the port's behaviour.

Census: 32 → 24 → **5**. Pins: `apps/game/host-facade-shadow.test.js`, `gui-dualclass.test.js`,
`hud-entergame.test.js`, `save-window.test.js`; full unit suite 8083 passed.

## 2026-12-08 · r2112 — a verification round, not a feature round

Three rounds of binding repair (r2109–r2111) deserve proof before the next feature, and rule 17 owed a
lessons refresh at the same time. Both are cheap and both produce evidence.

**The boot is quiet and the noise it makes is upstream's.** A probe over a real BG2:EE campaign load
(`grb-tmp/r2112-boot-warnings.mjs`) records 61 log lines and exactly four script-table setup diagnostics:
`Couldn't assign function to action: 37 followpath`, `… override action: 93 leaveareaname`, `… 399
applyspellpointres` (twice). None is a port gap — `Actions.cpp` has no handler for any of the three, so
GemRB's own `SetupActions`/`SetupOverrideActions` print the same lines (`GameScript.cpp:1443`, `:1610–1615`),
and all four already stand as accepted entries in `known-issues.md:31`/`:34`. What the probe adds is the
check that nothing _else_ was hiding among them: 57 non-matching lines, all of them ordinary boot messages.

**The classic gate is green.** `npm run test:data` (both the demo and the EE install): 8294 passed, 0
failed, 0 skipped. That matters because r2110's fix rewrote ten bindings that the classic game drives too —
`RevealArea`, `SetMapnote`, `SetMapDoor`, `ApplySpell`'s caster lookup, `SetGlobal`'s MYAREA sender — and the
EE-default suite structurally cannot see a classic regression. It is the same lesson r2059 taught about the
encoding law: a binding round that touches a shared path runs the classic gate in that round, not only at
the last commit.

**Lessons refresh (rule 17).** `lessons-learned.md` gained "Round refresh (r2102–r2111)" with the three
generic families these rounds produced, each phrased as prevention + detection + test rule:

1. _a container's accessor name is not its type_ — `game.currentArea` is the resref, `getCurrentArea ()`
   the Map; check the upstream field type, and keep a fake's field the real type or the fake pins the bug
   (r2103 fixed one site and left the comment that the other ten ignored);
2. _one object literal, two roles_ — `hostWindowServices` is both the scripts' spread source and the
   engine's raw hook bag, so a "duplicate" can be the only supplier in the other role (`gs`/`game`, FA-81);
3. _a census parser must know the syntax it parses_ — teach it `get/set`, and assert a floor on what it
   matched so "nothing found" can never read as "nothing wrong".

FA-82 records (a) and (b) as verified-clean rows. No code change this round; the pins remain the four test
files named in plan items 57–58.

## 2026-12-08 · r2113 — the audit was binding the hook bag, and the PLT noise is the data

`npm run chu:live` is the closest thing this repo has to "boot the game and click everything": it opens
each authored panel through the ported GUI scripts against the real install, renders it, and drives every
control. It had been exiting 0. After r2111 it exited 1 with one line — `inventory FAILED: svc.getFont is
not a function` — and that one line is the whole lesson, because the panel had been _outside_ the audit
without saying so: the tool bound `engine.guiHooks.windowServices`, the **hook** bag, as if it were the bag
the scripts get. Production builds `{ ...eng.guiScriptSvc (), ...hostWindowServices }` for the scripts and
publishes the host literal raw only as `guiHooks.windowServices`; the two are the same object in one role
and different objects in the other. While the host still duplicated 24 facade bindings the tool could not
tell the difference; the first deletion it noticed was `getFont`, which `GUIINV.js:109`/`:229` needs for the
encumbrance numbers.

So the fix is the same one r2111 made for `gui-dualclass.test.js`, in the tool this time: build the bag
production builds, and say which is which in the comment above it. The census test grew a second case that
scans `tools/*.mjs` for the direct `= engine.guiHooks.windowServices;` assignment and fails naming the tool
— mutation-checked by restoring the old line (it fails) and putting the fix back (it passes). With that, all
seven panels audit: inventory 75 controls/18 clicked, records 45/39, journal 13/13, mage 53/53, priest
51/51, map 6/6, options 12/6, exit 0. The inventory paperdoll and encumbrance labels are inside the sweep
for the first time.

The run then hands over 101 warning/error lines, and triaging them is the second half of the round. Ninety-five
were already accepted entries. Two families were not, and neither is a defect:

- four `PLT plt:<ref> could not be loaded: Invalid PLT header` lines (the `pdolls.2da` set). The EE install's
  `data/PaperDol.bif` stores those entries as **BAMCV1** streams — probed: 1076 bytes, signature `BAMCV1  `,
  while the real `BAM V1` paperdoll art sits in `data/GUIIcon.bif` under the same name and a different
  extension. `BAMCV1` is decompressed only by `BAMImporter` (`:24`); `PLTImporter::Import` accepts the
  literal `PLT V1  ` and nothing else (`:25–28`), so upstream refuses the same bytes. This install's own
  `GemRB.log` shows its VFS not even resolving the refs (`Cache file Cache/PaperDol.bif not found`), so the
  two engines reach the same place by different roads: no PLT, and `Button_SetPLT` takes its paperdoll-BAM
  branch with the palette colours (`GUIScript.cpp:3474–3479`). Our warning is the rule-12 face of the refusal;
  documented, not "fixed", because the pinned law is the oracle's.
- two alias lines (`Alias PORTWIN 0 refused: id already taken in that group`, `Window alias GUIINV 3
registered over an existing alias`). `View::AssignScriptingRef` (`View.cpp:937–946`) hands the ref to
  `ScriptEngine::RegisterScriptingRef`, which refuses a duplicate group+id; upstream then deletes the new ref
  **silently**. A panel re-initialised in one session (the audit opens the portrait and inventory windows more
  than once) re-adds the same alias and lands exactly there. The state after the refusal is upstream's; only
  the line is ours.

Both are now `known-issues.md` entries with their evidence, which is the point of that file: the next round
that sees them does not re-dig. FA-83, FA-84.

## 2026-12-08 · r2114 — rule 12 gets an instrument

Rule 12 has been the project's hardest rule since 2026-11-21 — every failure names itself in the dev
console — and it has been enforced by reading, one catch at a time. r2113's audit run printed 101 lines
and the triage worked; that is the same shape of work rule 12 wants, and it does not scale. So this round
turns the rule into a census.

`r2114-rule12-catches.test.js` walks every non-test `.js` under `packages/engine/src`, `apps/game`,
`packages/platform-node` and `packages/platform-web`; strips comments (a comment that _says_ "rule 12" must
not satisfy the check); matches each `catch` body's braces with a quote-aware, always-advancing scan; and
asks whether the body reports — `Log`, `logData`, `logTo`, an injected `log`/`logger` hook, `scriptError`,
`warnOnce`, `console.*`, a `throw`, or the documented forwarding helpers (`failed (...)`,
`reportBootFailure`, `fail`). The result: **145 catches, 140 report, 5 do not**, and the five are deliberate
and listed with their reasons — the formatter whose logger would recurse into it
(`Format.js`), the decoder-label fallback whose _caller_ reports the refusal once
(`StringConversion.js`, documented at length), `Interface`'s movie `failed (error)` forward (which logs the
ref and the message), and the host's own log-console storage pair (the thing that _is_ the logger). The list
is keyed `path#ordinal`, not line numbers: a line shift does not churn it, an inserted catch above one does,
which is exactly when a human should re-read it. A second assertion fails on a stale entry — a fixed block
still listed — so the list cannot rot upward.

The census found one real defect, FA-85: `NodeFilesystem.userProfilePath ()` caught _every_ `statSync`
failure and answered `false`. `VFS.cpp:523–560` walks four candidate profile folders and takes the first
that is a directory, so "does not exist" and "EACCES" were the same answer — the EE install's
`characters/`, `portraits/`, `sounds/` and `override/` folders could drop out of the save path with nothing
in the console. That is precisely the failure class rule 12 was written for. The catch names the folder and
the errno now, at debug level because the loader already logs the profile it settles on.

Mutation-checked both ways: silencing a `GameData` store-save log fails the test naming the message, and
restoring it passes; the non-vacuity floor (`> 100` catches seen) makes a broken scanner fail instead of
going quiet. Full unit suite 8085 passed.

## 2026-12-08 · r2115 — two hard rules get instruments

Rule 14 and rule 21 are the two of the owner's hard rules that no check could see. Both now can.

**Rule 14 — the engine never hears about the host.** `scripts/engine-purity.mjs` scans
`packages/engine/src/**` for host vocabulary in code _and prose_, and it had been reporting two warnings
since r2108: `boot.js`'s `PlaySound` comment ("the browser has no SDL mixer") and `Console.js`'s evaluator
doc ("a browser CSP that refuses `new Function`"). Both were written by this sweep, which is the useful part
of the finding — the checker works, and the prose drifts back the moment a round is busy with something else.
Both say "the host" now and the checker reports **0 errors, 0 host-vocabulary warnings across 505 engine
files**. That number is the round's evidence, not a claim: it is the same command the gate runs.

**Rule 21 — a loop needs a proof it ends.** The census looks for the shape that cannot have one: `while
(true)` / `for (;;)` with a block body, comment-stripped and brace-matched quote-aware, across the engine,
both platform packages and the host. The port has **19**, and all 19 leave through a condition the data
drives — `readLine` returning null at EOF (Interface, StatTriggerLinks, ParseBCS, 2DAImporter ×2, WorldMap's
BFS queue), an index past the end (Map's queue and animation cursors, TextContainer's line search,
FXOpcodes' table walk), the `MAX_ACTIONS_PER_TICK` budget (`Scriptable.ProcessActions`), a one-shot retry
after a PVRZ decompress (`PVRZImporter`), a VFS path walk that advances `from` past each delimiter. None is
bounded by a counter we invented, and none depends on a wrap-around. So the test's shrink-only allowlist is
**empty** — and it should stay that way: a new unconditional loop with no exit fails here.

The test is honest about its limit: a `break` in an unreachable branch satisfies the scan, so a flag is a
_question_ ("read the escape"), never a verdict. Non-vacuity floor: 15 loops. Mutation-checked by dropping a
scratch `while (true) { i++; }` into `packages/engine/src`, which fails the test with that path named, and
deleting it, which passes.

FA-86 records both as verified-clean rows; the full unit suite is 8086 passed.

## 2026-12-08 · r2116 — the doc's promise becomes a test

[`known-issues.md`](known-issues.md) opens with a promise: "if a log line matches an entry here, it is accepted".
That makes the file the project's exemption list for rule 12, and nothing checked it — a new warning could ship
unlisted (it had: the headless video-driver line, twin of the accepted audio one) and a fixed one could linger
forever. r2114 gave rule 12 a catch census and r2115 gave rule 14 and rule 21 checkers; this round does the same
for the list itself.

The measured baseline on a real BG2:EE campaign-template boot: **61 log lines, 25 warning/error**, 24 matching an
accepted family — the 25th was `Core: No Video Driver Available (headless harness).`, which needed a row rather
than a fix (it is the documented r1625 headless pair, present upstream's way: `SDL_VideoInit` has no device and
the driver reports unsupported, `Logging.cpp:98–118`).

`r2116-known-log-lines.test.js` makes three assertions, because each guards a different failure. (1) Every
warning/error must match an accepted family: new noise fails the run instead of quietly joining the file. (2) Every
family must still appear: once a path is fixed the test fails, forcing the row out of the doc — the test is
shrink-only in spirit, same as the rule-12 allowlist. (3) Each family's text must still exist in
`known-issues.md`: the code and the doc cannot drift apart, so a reworded log line is a diff in both. The messages
are rebuilt through the logger's `(owner, "{}", message)` contract, since `logTo` passes a format placeholder.

Mutation check: a `Core r2116 mutation line` warning added to `boot.js` fails the test naming that line; removing
it restores the pass byte-for-byte. The suite runs only under `GRB_TEST_EE=1` (it needs the real install), so the
unit-only gate skips it — the EE gate is where it bites.

## 2026-12-08 · r2117 — license hygiene gets a checker

Rule 2 ("GPL-2.0-or-later everywhere") had no instrument, and the census showed why it needed one: **83 source
files carried no `SPDX-License-Identifier` at all** — the whole `_archive_/` tree, the vendored GemRB tables under
`packages/engine/src/data/`, `apps/cli/index.js`, and ~60 engine tests — and **21 more had the identifier glued to
the tail of a prose line**, so the last sentence of the port note ran straight into
`SPDX-License-Identifier: GPL-2.0-or-later`. No SPDX reader sees a header there.

The cause is a generator gap worth naming, because it will recur otherwise: `port-files.mjs` seeds the identifier
when it _creates_ a mirror (`:105`) and preserves one that already exists (`:190`), but it never repairs a file that
has none. A module authored by hand — or a vendored table, or archived code — therefore stayed headerless forever,
and the doc-level rule could not notice. The 21 glued lines are the trace of the opposite: something appended the
identifier without a leading newline.

All 104 files are fixed (identifier inserted where absent; glued lines split back into prose + header), and
`scripts/check-license-headers.mjs` enforces the rule inside `npm run check` — same shape as the r2114 catch census
and the r2115 loop census. It walks every `.js`/`.mjs` outside the data/vendor/throwaway trees (`_blobs_`,
`node_modules`, `grb-tmp`, build/test output), includes `_archive_/` because archived code is still committed GPL
code, and requires `GPL-2.0-or-later` within the first 120 lines. There is **no allowlist**: a headerless file is a
bug to fix, not an exception to record. A 1 900-file non-vacuity floor makes a broken walk fail loudly instead of
reporting a clean tree (rule 12's failure mode), and the walk throws when a directory cannot be listed.

Placement is deliberately free — first line, after a shebang, after the generated metadata block, or inside a port
note (52 files keep it there; the deepest is line 67). Reordering those description blocks to satisfy a checker
would churn far more than it proves, so the checker accepts all four shapes and the test pins each one.

`check-license-headers.test.js` covers eight cases (accepted placements, missing, truncated value, wrong license,
glued line, skip trees, scope, broken walk) and the guard is mutation-checked by dropping a headerless module into
`packages/engine/src`, which fails the gate naming that file.

One process note: the first repair probe "repaired" values it had misread from a 600-byte window and clobbered 121
files' prose. It was reverted with `git checkout HEAD --` before anything was staged, and the real census was redone
reading whole files — the numbers above come from the second pass.

## 2026-12-08 · r2118 — rule 8 gets a floor

Rule 8 says a port increment is not done until its law is exercised headlessly, and nothing checked that a ported
module was exercised at all. `scripts/check-test-pins.mjs` supplies the floor: it parses every relative specifier
out of the **1 213** `*.test.js` files (a `from` clause — including a wrapped specifier list, since the `from` sits
on its own line — a literal `import("x")`, and a bare side-effect `import "x"`), walks the resulting graph, and
reports any engine module whose code the suite never loads.

The census is clean and worth recording as such: **452 of 505** engine modules are reached, and the 53 that are not
are _exactly_ the 53 comment-only counterparts — the navigation modules `port-files.mjs` creates for an upstream
file whose implementation lives elsewhere (`replaced`/`seam`: `core/Callback.js` for `std::function`, or a moved
target like `plugins/FXOpcodes/FXOpcodes.js`, whose body is `handlers.js`). `reached + counterpart = modules`, so
there is no unclassified residue, and the exemption is _measured_: a module is exempt only when a
comment-and-blank stripper leaves its body empty. A module that is merely unimported is an error.

Three deliberate choices. First, the guard says in its header what it does **not** prove: loading is not asserting,
and a test that boots `Game.js` transitively loads 300 modules without pinning each. This is the floor rule 8 was
missing, not a substitute for the rule. Second, the blind spots are written down — a module reached only through a
computed `import(path)` is invisible to a static graph (none today; if one appears it fails loudly and the fix is a
literal specifier), and a specifier quoted in a trailing comment could add a phantom edge, so comment lines are
skipped. Third, the non-vacuity floors (500 modules, 1 100 tests, 440 reached) exist because the first version of
this guard resolved its specifiers against the wrong base and cheerfully reported **0 of 505** modules loaded —
every module untested. A guard that can fail in that direction needs a floor that fails before it does.

`check-test-pins.test.js` pins the shapes: direct, transitive, unloaded, exempt-counterpart, the counterpart that
gains one line of code and stops being exempt, literal vs computed dynamic import, the floors, and the specifier
parser. Mutation-checked by dropping a three-line `__mutation-unpinned.js` into `packages/engine/src/core`, which
fails the guard naming the file.

## 2026-12-08 · r2119 — the found-issues ledger gets a guard

Rule 18 says a fixed row moves verbatim to the archive in the same session. Nothing checked that, and the ledger had
drifted exactly as you would expect: **FA-23** still read `open` — "43 of 70 facade names remain" — eleven rounds
after the census closed at r2108, when `r2066-svc-names.test.js` emptied its `UNBOUND` allowlist; and **ST-10, ST-6
and ST-8** each carried an `open` row beside their own `fixed r1920` row, so one Id asserted two opposite things in
one file. A reader could not tell which store captions worked.

The verification came first: `r2066-svc-names.test.js` re-run under `GRB_TEST_EE=1` is 3/3 green (the facade read
against a live BG2:EE boot's `guiScriptSvc()`, `unbound.length === 0`), and it bites — a `svc.r2119MutationName()`
call inserted into `GUIScripts/GUIINV.js` fails it with `✖ every svc.<name> a GUI script reads exists on the boot
facade`, and reverting the file passes again. FA-23's status is now `fixed r2108`, and its section moved to the
archive with that record rather than being deleted.

`scripts/check-found-issues.mjs` then makes the discipline mechanical, in `npm run check`: one Id both open and
resolved in the live file; an Id still open while the archive records its fix; an Id resolved twice with different
dispositions. Two parsing decisions are load-bearing. The status is the **last** cell, not the sixth — findings quote
code containing a pipe (`!(Flags & SF_HOSTILE) || damage`), and the file has only three escaped pipes, so a
positional split reports the wrong column for ~100 rows and would have produced a guard that cried wolf. And the
vocabulary is _not_ enforced: statuses legitimately carry prose ("`open` (blocked: needs IWD2 data)", "**fixed
r1887** (`it…`"), so a strict enum would rewrite history instead of checking it; the counts print instead, which is
what makes a shrinking corpus visible.

Cleanup: the live file went from 315 rows to **306** (12 open, 245 fixed), the archive from 123 to **130**. The r1920
section (seven rows, all fixed or recorded) moved wholesale, and the superseded `open` copies of ST-6/ST-8/ST-10 were
removed — their Id and law live on in the archived `fixed` row, which is the record rule 18 asks for.

`check-found-issues.test.js` covers each fault (parallel open+fixed, open-after-archive, double disposition, the
pipe-in-a-cell regression, the floors, the real ledger, `disposition` spellings) and the guard is mutation-checked by
re-opening ST-10 in the real ledger — exit 1 naming the Id — then restoring the file byte-for-byte.

The 245 `fixed` rows still sitting in the live file are the next target: rule 18 wants them archived, and with the
guard in place the move can proceed section by section without risking a lost record.

## 2026-12-08 · r2120 — RS-6: `SetFlags` is SET, not OR

The last open row of the r1923 store sweep was a P4 with a sharp edge: `SetFlags` with no second argument. Upstream's
binding is `PARSE_ARGS(args, "OI|i", &self, &Flags, &Operation)` over `BitOp Operation = BitOp::SET`
(`GUIScript.cpp:2290–2297`), and the doc block says it plainly — "the bit operation to use, defaults to SET" (`:2280`).
The GUI scripts lean on that default: `Console.py:29`'s `consoleOut.SetFlags (IE_GUI_TEXTAREA_AUTOSCROLL)` replaces the
area's authored flag word rather than adding a bit. The port OR-ed it in two places — the console output area and
`MessageWindow.py:28–29`'s pane — so an authored `IE_GUI_TEXTAREA_EDITABLE` bit survived in the port and would not
have upstream. Both are `BitOp.SET` now, each with the cite and the reason in place.

The interesting part is the pin, because the law lives in a script that needs a window. For the message pane the test
drives the real `bindMessageWindow` with a view-shaped double (a Proxy: known members record, unknown ones answer a
no-op) and asserts the op and the mask the area receives — `BitOp.SET`, `AutoScroll | ClearHistory`, matching
`GUIDefines.py:58–59`. For the console the call sits behind the console window factory, which needs a Console view
replacing the history area and a live control tree; two attempts to fake it only moved the failure deeper
(`textArea.setAction`, `parent.addSubview`), which is the signal that the fake, not the law, was being tested. So the
test reads that one call from the source, says so in its header, and keeps the semantics pinned behaviourally on the
message pane. The third assertion records why all of this matters: `BitOp.SET` is `0` and not `BitOp.OR`, so an OR
default would have made every no-argument upstream call additive and both port sites harmless.

Mutation-checked both directions: flipping either site back to `BitOp.OR` fails the pin (2 of 3 tests red), restoring
passes 3/3. RS-6's section — r1923, RS-1..RS-5 fixed, RS-6 now too — moved to the archive, so the live ledger is down
to 11 open rows.

## 2026-12-08 · r2121 — ST-21: the identify charge is aggregate, not per item

The row said "upstream charges `IDPrice × len(toID)` before the per-item transfer, so a refused identify is paid for;
the port charges per success". Reading the oracle showed the split is cleaner than that: `ChangeStoreItem (pc, slot,
SHOP_ID)` reaches `StoreActionFlags::ID`, and that arm's whole body is `si->Flags |= IE_INV_ITEM_IDENTIFIED; res =
ASI_SUCCESS` (`GUIScript.cpp:7541–7552`) — the C++ never touches gold. The charge is `IdentifyPressed`'s
(`GUISTORE.py:1458–1483`): `EndGold = gold - IDPrice * len(toID)`, one negative-total gate, then
`GemRB.GameSetPartyGold (EndGold)` **inside** the loop. Absolute assignment, not a debit, which is why a failed
transfer still costs.

The port had the money in `StoreSession.identify` (per item, with its own `partyGold < cost` gate) and the GUI
`continue`d past a failed slot — two errors that cancelled into "a failing transfer is free". Both halves are now
where upstream puts them: the session marks the item and moves nothing; the script assigns the aggregate total at the
end of each iteration (with the log an ERROR when there is no game to charge, rule 12).

Pins: `r2121-identify-charge-law.test.js` builds a real `StoreSession` over a `storeFromRecord` fixture and asserts
gold is untouched for one item and for several, that the three refusal reasons (`identified`, `no-identify`,
`missing`) never debit, and reads the GUI's assignment from the source — the closure lives inside the identify
window's binder, and reaching it means building the CHU window tree, so the test states what it reads instead of
pinning a fake. Mutation-checked both ways: re-adding the session debit or dropping the assignment turns 3/3 red.

One pre-existing assertion had pinned the divergence: `store-session.test.js` asserted `.cost === 30` and the title
of its test claimed identify charges gold. Both now assert the upstream law — the test was pinning the bug, which is
the quiet way a divergence survives a suite.

## 2026-12-08 · r2122 — FM-1: the action bar's private spell list is gone

The row described three divergences between the action bar's private `getUsableMemorizedSpells` and the canonical one
in `GUIScripts/Spellbook.js`. Reading the oracle showed they are one bug with three symptoms: the private copy
computed its own index from a `(type, level, resref)` scan of `spellinfo`, hard-wired `NonHostile` to 0, and handed
`spellPressed` a raw per-type index that the GUI layer upstream never uses — `Spellbook.py:310` stores
`SpellIndex = index + 1000 * (1 << BookType)` and `ActionsWindow.py:1142–1144` decodes it back
(`Type = Spell // 1000; Spell = Spell % 1000`). Because the raw scan only differs when the vector has a gap, the
divergence was invisible in every test whose book happened to be dense.

The fix is the one the row asked for: the action bar now calls the canonical `getUsableMemorizedSpells(gs, pc, t)` and
maps the Python dict to its local shape in one place (`toActionBarSpell`), so the port has one spell-list law. The
click path passes `spell.encoded` and `spellPressed` performs upstream's decode; the spontaneous-casting path
re-encodes `PrepareSpontaneousCast`'s returned index (`spell.type * 1000 + index`), which is the same value upstream
writes into the `Spell` variable before `SpellPressed` reads it.

Two checks that it is fixed rather than moved. `r2122-actionbar-spellindex.test.js` builds the gap deliberately: a
real `Spellbook` whose `spellinfo` holds `SPWI101`, `SPPR101`, `SPWI303`, so the third mage row's raw slot is 2 and its
per-type index is 1; the canonical list must answer `SpellIndex = 1001`, and the decode must give type 1 / index 1 —
with the two-part `NonHostile` test beside it (hostile flag, damage opcode, harmless). Mutation-checked by dropping
`FindSpellInfo`'s offset or the `NonHostile` expression: 2 of 3 red. And `gui-spellbar.test.js` still drives the real
BG2:EE action bar — Cast opens the sub-row, a click casts, the quick-spell assignment still lands — 5/5, which is the
part that would have caught a refactor that merely relocated the bug.

`ActionsWindow.js` is ~30 lines shorter with the private copy deleted; the ledger's FM-1 row is closed and archived.

## 2026-12-08 · r2123 — GUI-15, and the refresh: a pin that passes against the bug pins nothing

GUI-15 was recorded as "equivalent, not fixed" — `View::ContainsView` refuses a null view first (`View.cpp:536–538`)
and matches a direct child before recursing (`:545–547`), and the port had neither, answering correctly only because
the recursion bottomed out. Both tests are in place now, and the pin makes the difference observable: the test's child
double throws if it is ever descended into, so "the identity test answered" is a real assertion instead of a claim.

Writing that pin taught this round's lesson the hard way. Its first version asserted `containsView(null) === false` —
which the pre-fix code also answered, so the test went green against the bug it was written for. Only reverting the
fix and watching two of three tests go red proved it. Hence the rule-17 refresh for r2112–r2122 records four families,
all meta rather than emulated law:

1. **A probe that "repairs" what it cannot parse destroys the thing it measures.** The license census read a 600-byte
   window, so fourteen headers straddling byte 600 looked truncated; the repair path rewrote those lines and clobbered
   the prose of 121 files before it was reverted. A census reads whole files; a repair tool may only insert where
   nothing exists, and a rewrite needs an exact full-line match.
2. **A test can pin the bug.** `store-session.test.js` asserted the per-item identify debit that ST-21 called a
   divergence, and its title claimed the law. When a row says "the port diverges at X", grep the tests for X's diverged
   value before writing the fix.
3. **An instrument needs three parts.** A non-vacuity floor, a stated limit, and a mutation check — and the mutation
   must be the revert, because a pin that passes against the pre-fix code pins nothing.
4. **A source assertion must match the statement, not the formatting.** Run `check:fix` before the run that certifies a
   source pin; biome merged an import and broke a literal regex in the gate (8 120 passed, 1 failed).

The ledger's GUI-15 row is closed and archived; the live file is down to 8 open rows.

## 2026-12-08 · r2124 — UAL-1: the census learns to follow a wrapper out of its file

`followForwarder` existed for one shape: a body that is exactly `return name(args)`, resolved against the same file's
definitions. `Interface.js`'s `SanitizeItem` is neither — it is a bare-call wrapper,
`sanitizeItem (item, svc) { inventorySanitizeItem (item, svc); }`, importing `sanitizeItem as inventorySanitizeItem`
from `Inventory.js`. So the census measured one line and reported the row as dropping the whole flag law that lives one
module away.

Two additions, both mechanical. The body form is now "one call, with or without `return`", which is the mutating-wrapper
shape and nothing else — anything with a second statement still stops the walk. And the callee resolution goes through
a real import map: `scanJsFunctions` records every `import … from "…"` binding (named, aliased as `x as y`, default,
namespace), and `resolveCallee` walks `local → imported name → that module's scan`. The alias half is what UAL-1 needed:
the _local_ name is `inventorySanitizeItem`, the module defines `sanitizeItem`, and a resolver keyed on the local name
finds nothing. Returning the target module's scan is not cosmetic — the depth read slices `scan.masked` by the
definition's offsets, so keeping the wrapper's scan would have measured Inventory's byte range inside Interface's text.

Two exclusions keep the walk honest. `core/Logging/` is refused by path: a single-call wrapper that logs is not
forwarding a law, and following it would score the logging library's depth as the row's. A bare package specifier is
refused because there is no scanned module behind it.

The measured effect is the evidence that this is a measurement fix and not a rescoring: `Interface::SanitizeItem`
goes from 1 to 36 LOC and `core/Interface.cpp` from 49.7% to 50.9%, and no other file in the census moved. Pinned by
four cases in `scripts/port-depth.test.js` — the import map (aliases and namespace included), the alias hop, both
refusals, and `followForwarder` binding the row to Inventory's body with a body-length floor so a silent fallback to
the wrapper fails the test. Mutation-checked by disabling the import hop and by restoring the `return`-only form: 2 red.

`port-manifest.json` still records 49.7; refreshing it is `npm run port:ledger`, and that file belongs to the
concurrent session this round. `port-depth --check` lists the drift as report-only, so the gate is green and the
handoff is written into the ledger row and this entry rather than silently skipping the refresh.

## 2026-12-08 · r2125 — the classic gate is green, and a tracker closes on measurement

Two verifications, no port changes.

**The classic gate.** Rule 8 asks for `npm run test:data` before a final commit once the EE data works, and the last
run was r2112 — before the spell bar moved onto the canonical list (r2122), before the identify charge moved to the GUI
(r2121), before `ContainsView`'s leading tests (r2123) and before the census learned to follow wrappers (r2124).
Re-run: **8 339 passed, 0 failed, 0 skipped** (r2112: 8 294 — the difference is the four rounds' new pins and their
classic-data variants), 137 s, tree peak **3.43 GiB** against the 4 GiB ceiling. The classic demo path is intact.

**LB-1 closed as superseded by measurement.** The row said the hand `portPercent` values "run 68–99 %" beside a method
census of 1259/1259, with nothing behind them. That is no longer the shape of the ledger: each partial file carries the
hand `portPercent` _and_ the measured `depthPercent` from `scripts/port-depth.mjs`, `port-depth --check` fails the build
when the recorded measurement drifts (one known exception, the r2124 Interface.cpp handoff), and the generated report
prints the measured table — the mitigation r1928 recorded. Measured across the 25 partial files that carry both
numbers: the row's own example, `core/Inventory.cpp`, now reads **99**, not 68; `Container.cpp` was the one genuine
hand correction (82 → 99 at r1944, after all thirteen bodies were re-read); and 24 of the 25 satisfy
`portPercent ≥ depthPercent`, which is the intended direction — completeness is a claim about the file, depth is what
the bodies reproduce, and a hand number ahead of the measurement is normal.

The single exception is a real defect and gets its own row rather than dying inside a tracker: **FA-90**,
`plugins/IWDOpcodes/IWDOpcodes.cpp` records 50.0 while measuring 50.8. The census backs the measurement — all 113 rows
resolve, no stubs, and the shallow bodies are IWD2's skill modifiers, whose upstream form is a one-line stat read. The
fix is one number (`portPercent: 50 → 51`) on the next `npm run port:ledger`, left open for the same reason as r2124's
refresh: this round does not own `port-manifest.json`.

That is what rule 18 is for — the tracker that cannot be finished honestly becomes a row that can, with the invariant
named and the exact edit recorded.

## 2026-12-08 · r2126 — GUI-5: the cite tracker gets an honest baseline, and 57 cites are settled by reading

The row's backlog number (1017 named cites "whose range never mentions the name") could not be worked: reading the
first file showed the count mixed two different things. Drift is a lie: the cited lines are a neighbouring function, so
the number says a law that is not there. A **sub-line pointer** — `Interface::HandleFlags`'s three branches at
`Interface.cpp:832–836, 845–851, 889–893`, `GetSprite`'s palette lines at `GUI/TextContainer.cpp:3555–3562` — is the
more precise citation, and the check was flagging it because the function's _name_ is not repeated inside its own body.
At the first measurement **127 of the 1005 were that shape** (131 by the end of the round, after the other files).

So the checker learned the shape instead of the cites being reworded around it: a named cite also passes when its range
lies inside the named symbol's own definition, found by brace-matching the definition line to the next `}` at column 0
(`check-oracle-cites.mjs`, `definitionSpans`). It reports those separately — **131 accepted, backlog 829, not 1017** —
because "inside the function" and "the name is on these lines" are different claims and a reader should see which one
holds. `--suggest` now prints, under every real drift, the line the cite actually points at and the nearest lines that
do mention the name; `--only <path>` narrows the scan to one file. Both are report-only by default, so `npm run check`
stays a gate, not a chore list.

Then 57 cites were settled, each read against its body:

- **`TextSystem/TextContainer.js` (12) + `GUI/TextArea.js` (1) + the r1611 pin (3)** — a whole stale header numbering:
  `ContentFrame` 41→48, `DrawContentsInRegions` 44→52, `ContentRemoved` 190→223, `Editable` 214→255,
  `TextColors` 220→279, `Font` 221→280, `TextFont` 222→281, `SetAlignment` 223→282, the class 197–287→**230–295**;
  in the `.cpp`, `DeleteContentsInRect` 588–610→**618–641**, `CursorHome/CursorEnd` 885–895→**928–941**,
  `AdvanceCursor` 897–906→**943–953**, `FindContentForChar` 909–924→**955–969**. Every body was read before its number
  moved; the getters are one-liners in `TextContainer.h:48–282`, so the numbers are the whole claim.
- **`plugins/GUIScript/GUIScript.js` (39)** — written against a much older `GUIScript.cpp`: `GetModalState` 11887→11078,
  `IsValidStoreItem` 7218→7206, `GetINIQuestsKey` 5230→5194, `Window_SetupEquipmentIcons` 10691→10633,
  `AddJournalEntry` (Game.cpp) 1042→**1029–1097**, `GET_ACTOR_GLOBAL` 1180→the macro itself **123–132**. Re-anchored
  by definition span, not by guesswork: four spans were re-read end to end (`GetModalState` 11078–11086,
  `IsValidStoreItem` 7206–7284, `GetINIQuestsKey` 5194–5205, `Window_SetupEquipmentIcons` 10633–10726) and every
  rewritten range now ends on its function's closing brace. `GetSlotItem`'s `:8837` was **already right** — the shared
  doc block named two functions and the check matched the second name against the first range — so that line was
  reworded, not renumbered.
- **`core/Interface.js` (21)** — `LoadEncoding` 3045–3093→**1607–1662** plus its three in-body sub-cites
  (`:3047–3051`→`:1609–1614`, `:1620–1622`→`:1617–1619`, `:3063`→`:1630`); `AskAndExit` 1090→**1988–2007**;
  `initAudio`'s statement map corrected by the +3 the function actually has (driver 1097–1105, music manager 1107–1111,
  music list 1113–1125, resdata 1127–1137, SFX table 1139–1143, `SetScreenSize` 1145, the four managers 1147–1151);
  `Main` 1029–1083→**the do-loop 1030–1079**, which is the frame the port actually implements.

Two lessons for `lessons-learned.md`'s next refresh, both seen here: a _tracker_ is code and drifts like code (the
enclosure test is the fourth instrument repaired this sweep after `port-depth`'s wrapper following, `isUnresolved` and
the `PrintAction` static), and a bulk re-anchor must be driven by a span that was read — the first pass through
`GUIScript.js` ended every range one line short of its `}` because the brace matcher returned a 0-based index as a
1-based line, which is exactly the class of error that a second, independent check (does the range end on `}`?)
catches in seconds.

## 2026-12-08 · r2127 — GUI-5 in `boot.js`: a cite names a statement as often as a definition

Continuing the row by file, `boot.js` was the largest block (43 rows → 9). Its seams are `core->`/`game->` wiring, so
the citation almost never points at a C++ function body: it points at the **statement** the seam supplies, or at the
**definition** whose value the seam exposes. Both shapes must be read before a number moves, and the difference decides
the edit:

- _statement pointers_ stay one line: `core->Time.GetHour` is the DAYTIME targeting row at `EffectQueue.cpp:2405`, cited
  as `2425` (twenty lines into the IWD2 stat rows); `game->GetGlobal("CHAPTER", 0)` is the CHAPTER_CHECK row at `:2451`,
  cited `2444`; `EventMgr::MouseDown` is `GameControl.cpp:1289`, cited `1288`; `EF_TEXTSCREEN` is `Interface.cpp:805–806`,
  cited `803` (the function's closing brace).
- _definition pointers_ take the whole span: `GlobalTimer::SetScreenShake` `:266–278` (cited 150–156 — a different
  function's tail), `Interface::IsAvailable` `:1287–1290` (cited 543–546), `DisplayMarkupString`
  `DisplayMessage.cpp:139–144` (cited 133–138), `GameControl::SetScreenFlags` `:2775–2781` (cited 315–320),
  `DrawSelf` `:577–623` (cited 576), `CheckItemType` `:3019–3022` (cited 3011–3014), `LoadEncoding` `:1607–1662`
  (cited 3045–3093), `LoadGemRBINI` `:1497–1604` (cited 1497–1591).
- _numbers right, shape wrong_ → reworded, never renumbered: `GameGetPartyGold`/`GameGetFormation`
  `GUIScript.cpp:4877–4887,:4931–4953` was already correct (the check matched the second name against the first range);
  the same for `Projectile.cpp:222` (`DisplayMessage` is the class of `displaymsg`) and `:1560,1491` (the `VVC`
  pointers). `GameData::ModifyColor (:573)` + `GetColorName (:575)` replaces one drifted range that contained neither.
- _wrong file, not drift_: `Interface::SetEventFlag` is a header inline (`Interface.h:715`, cited as
  `Interface.cpp:617–620` — a different member) and `HandleFlags (GUIScript.cpp:355–358)` names a file that never
  mentions it. Both stay **open** rather than being "fixed" to a plausible line: the next block has to find what the
  seam really mirrors.

One measurement kept a checker rule out. `GameScript.cpp:360` is `{ "objitemcounteq", GameScript::NumItems, 0 }` — the
registration row a `StatTriggerLinks.js` cite means, and a shape no rule can match against the JS's uppercase keyword.
Before teaching the checker a lowercase-quoted-string rule I counted the class: **25 of 806 rows**. Too few to justify
weakening the check; they are settled by reading, like the rest.

The tooling stayed throwaway (`grb-tmp/cite-fix.mjs`), and its second strategy was the round's first lesson: the
`--suggest` output alone cannot tell a definition from a call, so the tool now prefers a definition-shaped mention and
falls back to a call-shaped one, marking the latter with `*`. Every applied span was then verified against its body —
four `boot.js` definitions re-read end to end, and the remaining spans all end on their `}`.

## 2026-12-08 · r2128 — GUI-5 in `StatTriggerLinks.js`: three shapes, one file clean

The trigger table was the next block (25 rows → **0**, the first file in the sweep with no drift left). Every row was
one of three shapes, and the shape decided the edit rather than the number:

- **Registration rows** (`// ObjItemCountEQ (GameScript.cpp:360)`). All seventeen numbers were _right_: the line is
  `{ "objitemcounteq", GameScript::NumItems, 0 }`, the row upstream's keyword table uses. What could never pass is the
  name: the JS spells the trigger in its document/keyword form, the C++ table is lower-case. Rather than teaching the
  checker a lowercase-string rule (measured at 25 of 806 rows last round — too few), each became a plain cite that says
  what it is: `X = the registration row at GameScript.cpp:NNN, aliasing <handler>`. The range check still guards the
  number; the sentence now carries the fact the name was standing in for.
- **Grouped pointers** (`// Race / Gender / General / Specifics (Triggers.cpp:1898–1927,471–505)`) were split per name
  pair — `Race / Gender (Triggers.cpp:1898–1927), General / Specifics (Triggers.cpp:471–505)` — because the first range
  covers the first two definitions exactly and the second covers the other two. A grouped cite is only checkable per
  group.
- **Real drift**, four neighbours of the same family: `Acquired` 1217–1230 → **1201–1212** (1217 is `PartyHasItem`),
  `PartyHasItemIdentified` 1246–1260 → **1232–1244**, `InventoryFull` 1262–1276 → **1246–1258** (1262 is mid-body),
  `CalendarDay` 3231–3244 → **4237–4244** (3231 is `AnimationID`'s tail), `CheckItemType` 3011–3014 → **3019–3022**.
  Each new end line was read (`1212`, `1244`, `1258`, `4244` are the closing braces).

Two rows named something the oracle does not contain, and both were reworded against the evidence instead of being
renumbered to a plausible line: `Interface::Setup (Interface.cpp:322)` — there is no `Interface::Setup` in the checkout;
line 322 is the `EventMgr::TouchInputEnabled` latch inside the **constructor**, so the comment now says "the Interface
ctor". `Format truncates at the NUL (CString.h:160)` — `NUL` is the concept, and the cited line genuinely holds
`str[LEN] = '\0';`; the number was never wrong, only the name-shape.

The pattern worth carrying: in table-driven ports the cite names a **row**, not a symbol, and the checker can only ever
verify symbols. Converting those to a plain sentence (number + what the row registers) keeps the check's power where it
applies and stops it from producing a permanent false positive.

## 2026-12-08 · r2129 — GUI-5 in two test files: titles that name an effect, lines that are a handler

Both blocks this round were test _titles_, and both had the same root: a title names a player-facing **effect/trigger**,
the citation points at a **handler**, and the two never share a spelling. 42 rows, both files now at 0.

`test/fxopcodes.test.js` (29 → 0). The fix is uniform and makes the title truer than it was: name the handler the line
really is, after an em dash — `Protection:Projectile sets IMM_PROJECTILE — fx_protection_from_projectile
(FXOpcodes.cpp:3317)`. Handler names are `snake_case`, so these become plain cites: the file/range check still guards
every number, while the CamelCase check (which only ever matches UpperCamelCase symbols, by design) stops producing a
permanent false positive. Reading the numbers was not a formality:

- **a wrong name**: `// RemoveEffectsFromLevel (EffectQueue.cpp:843)` — nothing by that name exists in the checkout; the
  law it describes is `EffectQueue::RemoveLevelEffects` at **:1655**. The cite had been pointing at a `EffectRef`
  initialiser.
- three spans off by a few lines: `FistHitModifier`'s **label** (7679) instead of its handler (7680, `fx_fist_to_hit_modifier`);
  `TimelessState` cited at 7958, which is the opening brace (handler 7957); `FindTraps` cited at 4878, mid-body (handler
  4840, label 4831).
- `Alignment:Invert`/`Change` cited two label lines (2601 mid-comment, 2636); the handlers are 2606/2637.
- every other number (about 30 across the titles) was read against its `int fx_*` definition and left alone.

`test/stat-trigger-links.test.js` (13 → 0) had the mirror-image defect: each title listed N trigger names against M≤N
line numbers, so the checker paired the _last_ name with the _first_ number and could never pass. Rewriting them as
ordered per-name pairs (`IsTeamBitOn (Triggers.cpp:242) / InPartySlot (:336) / …`) is the only form that is checkable,
and doing it exposed three entries that were not merely unverifiable but **wrong**:

- `AnyPCOnMap` had no number at all — the list skipped it and shifted the rest (`InActiveArea` was cited at the
  `AnyPCOnMap` line). True lines: 2881, **2895**, 2909, 4017, 4324.
- `HasImmunity` had no number, and no such handler exists: the trigger runs `HasImmunityEffects` (`:4169`).
- `ActionListEmpty` cited **1493**, which is `ObjectActionListEmpty`; `ActionListEmpty` is `:1507`. Upstream registers
  both (`GameScript.cpp:359` comments "same function"), so the title had quietly converged two triggers.

The general lesson goes to `lessons-learned.md`'s next refresh: a _list-shaped_ citation (several names, several
numbers) cannot be verified positionally by a checker that matches one name to one range — and it hides omissions,
because a missing number just shifts the rest. Split the list; then every element is a claim someone can check.

## 2026-12-08 · r2130 — GUI-5: the tracker learns Python, and two more files close

Two things kept the backlog inflated, and only one of them was a cite.

**Python has no closing brace.** The enclosure test added at r2126 (a range that lies _inside_ the named function's
own definition is a sub-line pointer, not drift) only knew C++ — `}` at column 0. GUIScripts are indentation-scoped, so
every precise Python pointer in a GUIScript was still reported: `CloseStoreWindow (GUISTORE.py:117–121)` is inside
`def CloseStoreWindow` at 111, `StealPressed (1584)` was cited at 1593, and so on. `definitionSpans` now derives a
`def`/`class` span the way Python defines one — the header line, then every following line until the next **non-blank**
line indented no deeper than the header. That accepted **38** rows tree-wide and is the same claim the C++ branch makes;
nothing was reworded to dodge a check.

**`GUIScripts/GUISTORE.js` 18 → 0.** The remaining rows were real: `IncreaseReputation` cited
`GUIScript.cpp:7754–7769`, which is `GetDrink`'s body (the handler is `GemRB_IncreaseReputation` at **4845–4862**);
`QueryInteger` was cited into `GUIScript.cpp:10536–10542` but is `QueryInteger` in **`GUIClasses.py:266`**;
`ChangeStoreItem` cited 7471, a `Flags ^=` line (handler **7605**); `IsValidStoreItem` cited 7245–7285 where its span is
**7206–7284**; and the four `OpenStore*Window` globals (`Identify` 517→535, `Heal` 742–743→804, `Donate` 699–700→702,
`Rent` 965–966→967) each pointed at a body line instead of their `CreateTopWinLoader` assignment — the assignment _is_
the definition of those names, which is why the Python span test could not rescue them. `BuySum / SellSum` and
`SHOP_ID|SHOP_SELECT` are not symbols at all; they became plain cites with their true homes (`GUISTORE.py:1210–1230`,
`GUIDefines.py:305`).

**`core/Scriptable/Actor.js` 10 → 0.** Every row was a _prose_ name in the `Name (File:range)` shape — `Time`,
`EffectRefs`, `DamageInfoMap`, `Game::Ticks`, `HP`, `Mage`, `Image`, `Pos`, `PCFs`. One hid a real number drift: the
CON-bonus block was cited `2837–2840`, a blank line, while the `newHP` math starts at **2829**. The rest were reworded
so the prose word is not standing where the cited symbol should be (`core->Time — the game's TimeStruct
(Interface.h:100–117)`, `Eye of the Mage — EXTSTATE_EYE_MAGE (Actor.cpp:4341–4349)`), which also made two of them
more precise: the DamageInfoMap insertion is `:951`, the label `ReadDamageTypeTable` is `:937`.

Standing rule for the remaining rows, now that both languages are covered: if a cite names a symbol, its range must
either mention it or lie inside its definition; if the comment is naming a _concept_, the concept goes before an em
dash and the number keeps its plain cite. Anything else is drift and gets read.

## 2026-12-08 · r2131 — GUI-5: the whole-file anchor, and the end of the GUIScript tail

Two files closed (49 + 18) and the re-anchoring tool got its last significant correction.

**The tool now reads the whole oracle file.** Until this round it consulted only the three nearest mention lines that
`--suggest` prints, so a definition sitting further away was invisible and the fallback ("the nearest call") fired
instead — which is exactly how `GUIScript.js` drifted in the first place. `grb-tmp/cite-fix.mjs` indexes the oracle
tree by basename, finds the **nearest definition-shaped line in the file** (first call-shaped token on the line, no
`;`, no `(` before the name), and only falls back to a call line if there is none. It also had to learn that a
`PyDoc_STRVAR` continuation (`**Prototype:** GemRB.SetGlobal (...)\n\`) is documentation: without that, the tool
"fixed" `Roll` onto the doc example at 4568 instead of the handler at 4572.

**`plugins/GUIScript/GUIScript.js` 49 → 0.** Forty-six rows landed on their `static PyObject* GemRB_<Name>` definitions,
which closes the file's story from r2126: it was written against a much older `GUIScript.cpp`, and the fixes are large
(`GameControlLocateActor` 3211–3229 → 3249–3266, `AddGameTypeHint` 344–357 → 12672–12685, `GetJournalEntry` 4707 →
5043–5064, the whole `SaveGame_Get*` block 2072–2142 → 4410–4526, the `SetMap*` block 4780–4925 → 9842–9984). Three
rows could not be mechanical and were read: a **section header** whose two ranges are sections and not symbols
(`Table / Symbol — 695–896, 923–1005`), a **two-name doc block** (`GetJournalSize` 5004–5013 / `GetJournalEntry`
5043–5064), and an **enumerator** (`StoreActionType::Optional` is Store.h:**38**; :44 is `Donate`).

**`core/Interface.js` 18 → 0.** These were member/enum/define cites, and four of them named something that does not
exist in the checkout: `InitSlotTypes` (the law is `struct SlotType` at Interface.h:80–88 plus the ctor's slottype
block at Interface.cpp:2730–2800), `SetINIConfig` (the member is `INIConfig`, Interface.h:695), `Interface::Init` (the
cited lines are `LoadGemRBINI`'s `ASSIGN_RESREF` block) and `MainLoop` (`Interface::Main`). The rest were simply far off:
`symbols` 336→298, `GameFeatures` 698→306, `SlotTypes` 80→369, `EventFlag` 186→366, `gameToLoad` 268→367,
`GetCutSceneRunner` 451→453, `ControlStatus` (Interface.h:68 → **Game.h:262**, the CS_* bits are Game.h:73), `MOUSE_ALL`
(InterfaceConfig.h:78 → **WindowManager.h:39**), and `EventFlags` (Interface.h:154–167) — where the _range_ was exactly
right and only the name was wrong: those sixteen lines are the `EF_*` defines.

The remaining 604 are now a long tail distributed over `GUIScripts/pst/GUIJRNL.js` (13), `core/Map.js` (10),
`GUICommonWindows.js` (10) and singles; every one of them names either a concept (reword), a table row (plain cite) or
a symbol (fix the range), and the reader decides which.

## 2026-12-08 · r2132 — GUI-5: four files, and the ambiguity that was not drift

Forty-one rows in four files, and one of them was not a cite error at all.

**`GUIScripts/pst/GUIJRNL.js` 13 → 0: the cite was ambiguous, not wrong.** Five GUIScripts variants ship a file called
`GUIJRNL.py` (`bg1`, `bg2`, `iwd`, `iwd2`, `pst`). This module is the PST journal, so the oracle it mirrors is
`pst/GUIJRNL.py` — but the cites said `GUIJRNL.py:NNN`, and a bare name resolves to whichever variant the checker
indexed first. Every number was therefore being compared against _another game's_ journal, and every row looked drifted.
Qualifying the path (`pst/GUIJRNL.py:78–133`, `:222–262`, `:315–358`) made the numbers line up against the pst
functions, and the spans were re-derived from the pst file's own `def` dedents. The general lesson belongs in
`lessons-learned.md`: **a cite into a multi-variant tree must name the variant**; an unqualified name is not "shorter",
it is a different file's line numbers, and the checker cannot tell the two apart.

**`core/Map.js` 10 → 0.** The Map.h accessors are inline one-liners and had been cited 30–80 lines off
(`GetAllActors` 363→446, `GetAmbients` 392→561, `GetAnimationCount` 417→412, `GetFirstAnimation` 425→395), plus
`IsExplored` (720–725→2716–2719), `UpdateSpawns` (2210–2219→2915–2932) and `HasActor` (1773–1795→2578–2586) in the
`.cpp`. Three rows named a concept (`DebugFlags`, `Overloads`, `Dump`) and became plain cites — `MAP_DEBUG_FLAGS` is
Map.h:228–245 and `Map::Dump` does not exist in this checkout.

**`core/Strings/CString.js` 8 → 0.** `NoTransform` 11–14→33–36, `CopyFrom` 71–84→93–106, and six rows the tool cannot
reach by design: a cite may name a **type**, and `struct CstrHash {` has no call to match. Mapped by reading the header:
CstrHash 38–54, CstrHashCI 56, CstrLess 58–70, CstrLessCI 72, CstrEq 74–82, CstrEqCI 84.

**`GUIScripts/GUICommonWindows.js` 10 → 0.** Every function was about eighteen lines early (`SetTopWindow`
231–268→224–252, `OpenWindowOnce` 270–277→254–260, `ToggleWindow` 279–291→262–273, `SelectionChanged`
361–379→343–363); `DragButton` and `DiscWindow` are module globals, so they are pinned at their assignment
(`:19` for `DiscWindow = None`) with the opener noted.

The tool gained three corrections this round, all from cases it got wrong first: an inline member
(`... Foo() const { return x; };`) is a definition whose span is its own line; a member's body closes at **its own
indentation**, not at column 0 (without that, `CopyFrom` spanned to 311); and a single-line cite is written
`File.h:363`, not `File.h:363–363`, so the rewrite has to try both forms.

## 2026-12-07 · r2133 — GUI-5: thirteen files (83 rows), and four rows that were not drift

The cite tracker is a _naming_ check, not a range check (r2126): a `Name (File:range)` pair is right when the
name appears in those lines or the range lies inside that name's own definition. This round the failures were
mostly the boring kind — every function in a block cited a few lines early (`MVEPlayer.js`'s whole `FrameResult`
chain, `DPadSoftKeyboard.js`'s six members, `SaveGame.js`'s seven header getters) — but four rows had a wrong
_subject_, and those are the ones worth recording:

- **`GUIFactory::LoadWindowPack` does not exist.** `GUIFactory.h:37` declares it pure virtual; the implementation
  is `CHUImporter::LoadWindowPack` (`CHUImporter.cpp:479–497`), and it is the one that calls
  `gamedata->GetResourceStream(ref, IE_CHU_CLASS_ID)`. A pause in the base class is not where the read happens.
- **`Interface::RunFunction (Game.cpp:869–872)`** pointed at `core->LoadProgress(100)` — a `GEM_ERROR` return.
  The LoadScreen calls are `Game.cpp:856–859`, and `RunFunction` itself is `ScriptEngine::RunFunction`
  (`ScriptEngine.h:203`).
- **`SECONDS (GUIScript.cpp:4775–4782)`** put a _unit_ in the name slot. The lines were right; the name was the
  contract, not a symbol. It is now `GemRB_GetGameTime` — whose body is exactly the ticks ÷ `defaultTicksPerSec`
  division the host seam mirrors.
- **`GameControlLocateActor` is not a GameControl method.** It is a GUIScript binding
  (`GemRB_GameControlLocateActor`, `GUIScript.cpp:3249–3266`) that ends in `gc->SetLastActor(actor)`; the host's
  `locateActor` seam supplies that binding, so the binding is what it should cite.

Two classes recurred and were settled by shape, not by renumbering:

- **The camelCase-keyword class** (`DialogLinks.js`, 6 rows): a table row is `{ "numberoftimestalkedto",
GameScript::NumTimesTalkedTo, 0 }`, so a CamelCase name can never match it. Each row became
  `keyword → Symbol (GameScript.cpp:NNN)`, keeping the (correct) number and naming the handler.
- **The member-declaration class** (`BufferCache.js`): `AudioPlayback (Playback.h:54)` names the class but cites its
  `AudioBufferCache bufferCache { 40 };` member. Written as the member it is, with both capacity rows in one
  sentence.

`plugins/CREImporter/CREImporter.js` had the two spell holders **swapped** (`GetKnownSpell`/`GetMemorizedSpell`),
which is the kind of error a range check alone would never catch: both numbers were valid line numbers.

Both tool corrections from r2128–r2130 held; nothing new was needed. Every C++ span written this round was
re-read end-to-end against the oracle (signature, closing brace, blank line) before the cite was saved.

## 2026-12-07 · r2134 — GUI-5: five files (25 rows) and the rule-17 refresh (r2123–r2133)

`core/Video/Video.js`, `core/Region.js`, `core/Projectile.js`, `core/GUI/View.js` and
`GUIScripts/InventoryCommon.js` are clean; the backlog is 455. Two rows in `Region.js` were
_overload pairs_ — `Region.h` defines `IsZero`/`IsInvalid` twice (point at 43/44, region at
136/137), so which one a cite means has to be read from the port body, not from the name.

Three rows named the **port's own method** where the upstream site is a _block inside_ another
function: `missileSound` is the `ConfigPresetByChannel(SFXChannel::Missile) … Play(FiringSound)`
sequence inside `Projectile::Setup` (:327–332), and `explosionSound` spans two sites —
`InitExplodingPhase1` (:1490–1492) and `SpawnChildren`'s `AreaSound` branch (:1787). A port
method that merges two upstream sites cites both, it does not cite one and imply the other.
`TypeError (Projectile.cpp:1517–1518)` is a **concept in the name slot** (a JS error type): the
slot says "there is a symbol called TypeError in this file", which is false. Reworded as prose.

`InventoryCommon.js`'s `core->GetString` row pointed at `GemRB_GetString` — a real binding, but
not the one on this path: the tooltip strref is resolved by `SetViewTooltipFromRef`
(GUIScript.cpp:1399–1405), reached from `GemRB_View_SetTooltip`. Citing the generic binding when
the law is the specific helper is the same class as naming the base class for an override.

**Rule 17 refresh (r2123–r2133), appended to `lessons-learned.md`:** a reference is a claim about
a _subject_ and the numbers only locate it (the range-only checker let `GetKnownSpell` and
`GetMemorizedSpell` cite each other); a cite may name a type, an enumerator, a table row or a
concept, and each has its own truthful form; a multi-variant tree needs the variant in the path;
a grouped `A / B (File:x–y)` cite hides the first name entirely; the tracker is code and drifts
like code, so its count deserves a hand-checked sample before it is trusted; and a span's end is
read (signature, closing brace, blank line) before the cite is saved.

## 2026-12-07 · r2135 — GUI-5: five files (20 rows); a cite one line early is still wrong

`SDLVideo.js`, `MUSImporter.js`, `Strings/String.js`, `ScriptEngine.js` and `GUIOPTExtra.js` are
clean; the backlog is 435. Two of these files show a shape the earlier rounds had not isolated:

**A cite that sits on the line _above_ its symbol.** `String.h` wraps every helper in
`template<typename STR>` on its own line, and each port cite had been written against that header
line rather than the signature below it (`FindFirstOf` 30→41, `RTrimCopy` 93→101, `LTrim` 100→108,
`TrimString` 106→114). The same shape appears in `ScriptEngine.h`, where the three pure virtuals
follow a comment line (`Init` 196→199, `LoadScript` 197→201, `ExecString` 213→215) — and in
`MUSImporter.h`, where the `Initialized` member follows a blank/`private:` line (28→31). The
numbers are "close enough" only if the check is a range check; to a reader the line lands on a
declaration that does not contain the thing being cited.

**A cite that drifted to a sibling constant.** `TA_COLOR_NORMAL (GUIDefines.py:139)` pointed at
`IE_FONT_ALIGN_MIDDLE` — a real constant in the right file, in the wrong block. Both this and the
SDLVideo rows (`InCutSceneMode`, `DisableGameControl` cited on _neighbouring_ Interface methods)
share one cause: the cite was written from memory of the file's layout rather than read from it.

`GUIOPTExtra.js`'s `OnChange` row is the deliberate opposite: the law is a _lambda assignment_
(`secondCtrl.OnChange (lambda: GemRB.SetVar (key, int(secondCtrl.QueryText())))`), which has no
`def` to brace-match, so `:216` — the assignment line itself — is the correct span.

## 2026-12-07 · r2136 — GUI-5: five test files (20 rows); a fix that lowers coverage is not a fix

`batch62-actor.test.js`, `truthfulness-sweep.test.js` and the three `r18xx` FX-pin files are
clean; the backlog is 415. Every row was the r2129 shape — a title names an _effect or stat_
while the cite lands on the _handler_ signature, so the two can never match by name.

The first pass rewrote them as `… — fx_wild_surge_modifier (FXOpcodes.cpp:7595–7600)`, which
reads well and is range-correct — and it **removed the last checkable name from two of the
files**. `NAMED` accepts a symbol starting uppercase; every FX handler is a lowercase `fx_*`
free function, so the cite became unverifiable and `r1803`/`r1809` dropped to 0 named cites.
That is the same defect the row was about, moved one level up: a citation nobody checks is
how the drift started.

The form that holds both properties: **cite the constant on its own body line, and the handler
as a span** — `IE_SURGEMOD (FXOpcodes.cpp:7598), in fx_wild_surge_modifier (:7595–7600)`. The
body line is where the title's claim actually lives (`STAT_MOD(IE_SURGEMOD)`), it is uppercase
and therefore checked, and the handler span still tells a reader where the law begins. Coverage
returned to 3/4/3 named cites across the three files with the same row count.

This is lesson 3 of the r2123–r2133 refresh applied to its own remedy: an instrument that
reports "0 problems" over an emptier population is decoration, and a fix must be measured on
the instrument's coverage, not only on its backlog.

## 2026-12-07 · r2137 — GUI-5: six source files (18 rows); a port name is not an upstream name

`SDL20Video.js`, `GamepadControl.js`, `CHUImporter.js`, `TraversabilityCache.js`,
`OverHeadText.js` and `Highlightable.js` are clean; the backlog is 397.

`core/TraversabilityCache.js` is the clearest case yet of a cite whose numbers were **right**
and whose name was **wrong**: upstream's state holder declares lowercase members
(`void CachedActorsState::clear()`, `erase(const size_t)`, `emplace_back(...)` at 277/285/293)
while the port class exposes `clear`/`erase`/`emplaceBack` in the house camelCase. Three rows
wrote the port's spelling in the `Name (File:range)` slot, which the checker can never match and
a reader can never find. Written as `CachedActorsState::clear (TraversabilityCache.cpp:277–283)`
the citation is both checkable and searchable — the `Class::member` form is what a lowercase
upstream method needs.

Two `CHUImporter.js` rows were **concepts in the name slot**: `TEXTEDIT` (a CHU control-type
name, not a symbol) and `ResRefs` (a struct field mentioned in a neighbouring comment). Both are
prose now, with the branch's real lines cited (`new TextEdit` + `SetFont` at :248–252).

`SDL20Video.js`'s `SetWindowTitle (SDL20Video.h:228)` pointed at the **destructor** declared
three lines above the inline setter (:232) — the third time this sweep has found a cite on the
line _above_ the symbol (r2135's `template<typename STR>` rows, `ScriptEngine.h`'s comment line,
`OverHeadText.h`'s `Empty`/`IsDisplaying`). It is cheap to check and easy to get wrong when the
cite is written from a diff hunk rather than from the file.

## 2026-12-07 · r2138 — GUI-5: five test files (15 rows); the registration row is a name's home

`r1808-*`, `r1800-*`, `r1702-audit-fixes`, `r1666-wave10-guis2-1-bag` and
`r1608-effectqueue-queries` are clean; the backlog is 382.

The FX rows settled into a third form this round, for effects whose handler body contains no
all-caps constant to cite: **the `EffectDesc` registration row**. `EffectDesc("ExploreModifier",
fx_explore_modifier, 0, -1)` at `FXOpcodes.cpp:543` is the one line in the file where the effect's
own name appears, it is uppercase-initial (so `NAMED` checks it), and it names the handler — so
`ExploreModifier (FXOpcodes.cpp:543)` is checkable, searchable and honest, where
`fx_explore_modifier (:7339)` would have been none of the first two. The three forms now in use
for this file family: **constant on its body line** (r2136), **effect name on its registration
row**, **handler span for the block**.

`test/r1702-audit-fixes.js` had two more concept-in-slot rows worth naming: `Sender` is a
_parameter_ (every `GameScript::` handler takes one), and `SHADOW_MARK_2` is a **race-range
comment** — `race >= 53 && race <= 55` — not an identifier at all. A citation that names a
parameter or a comment is not locating a law; it is quoting the prose that described one.

`test/r1608-effectqueue-queries.js` was pure drift on a header comment: all three functions were
cited 30–2 000 lines away from their definitions (`ModifyAllEffectSources` 2324 → **349**).
Header comments age worst because nothing executes them — the same reason the GUI-5 tracker
exists at all.

## 2026-12-07 · r2139 — GUI-5: six test files (18 rows); a paired cpp/h cite checks only the first half

`batch58-iwdopcodes`, `batch4-image-mgr`, `batch299-map-cursor-notes`,
`batch294-gamedata-colors`, `actor-damage` and `ee-real-data` are clean; the backlog is 364.

`batch4-image-mgr.js`'s three titles were written as one cite covering both files —
`ID tag + abstract GetSprite2D (ImageMgr.cpp:11, .h:26)`. The checker pairs the name with the
_first_ range, so `GetSprite2D` was being looked for on the `const TypeID ImageMgr::ID` line: the
title was wrong in a way that reads as an off-by-file. Split, both halves land
(`ImageMgr.cpp:11` the ID tag, `ImageMgr.h:26` the pure virtual). **A paired-file cite is the
grouped-cite problem (r2133 §4) in another dress: one name, one file, one range.**

Two rows named the _port's_ seam instead of an upstream symbol: `NewStat`
(`batch58`) is the JS service the IWD skill modifiers call, and `GetColorName` (`batch294`) is a
DisplayMessage method named on the `ModifyColor` line. Both now anchor on the upstream constant or
function that really carries the claim (`STAT_MOD(IE_DIPLOMACY)` at :1980, `ModifyColor`
:573–576).

`actor-damage.js`'s `IF_ACTIVE (Actor.cpp:4455–4538)` is the narrowest miss of the sweep: the
flag write is on **4539**, one line past the range. A range that stops one line short of the
statement it is cited for is indistinguishable from drift.

## 2026-12-07 · r2140 — GUI-5: seven source files (21 rows); two names that were renamed upstream

`LRUCache.js`, `MusicLoop.js`, `AreaAnimation.js`, `Game.js`, `GSUtils.js` and both
`PortraitWindow.js` variants are clean; the backlog is 343.

Three of the rows were not drift at all but **name changes the port never followed**:

- `Control::SetVarAssoc` no longer exists. The port's `bindDictVariable` mirrors
  `Control::BindDictVariable` (`Control.cpp:179–200`), whose `GetDictOp() == BitOp::SET` branch
  calls `UpdateDictValue()`. A cite to a deleted function reads as plausible and is unfindable.
- `Interface::OpenStore` no longer exists either. `BARTER_PC` is written by
  `Interface::SetCurrentStore` (`:3534`) and cleared by `CloseCurrentStore` (`:3514`) — the port
  cited the 3514–3534 span, which is two functions' worth of lines either side of the write.
- `WF_BORDERLESS` / `IE_GUI_VIEW_IGNORE_EVENTS` are **GUIDefines.py** spellings. In C++ the same
  bits are the enumerators `Borderless` (`Window.h:59`) and `IgnoreEvents` (`View.h:64`). A Python
  constant in a C++ name slot is the same defect as a port-local name (r2137) in a different
  dialect.

`GSUtils.js` carried the third _swapped-pair_ this sweep has found (`DisplayStringCore` cited at
the VC function's lines and vice versa) — the pattern to watch is a two-name/two-number comment
written in one pass: the numbers are usually both right, only their order is not. And
`Game.js`'s grouped two-range form `A / B (x–y,z–w)` is the same class: split it and both halves
verify.

## 2026-12-07 · r2141 — GUI-5: twelve GUIScripts files (18 rows); section labels are not symbols

Twelve GUIScripts are clean (`CharGenEnd`, `DualClass`, `GUICG4/6/9/22`, `Container`,
`GUIINV`, `GUIMG`, `GUIOPT`, `GUIPR`, `GUIREC`); the backlog is 325.

`GUIREC.js`'s three rows were the clearest **section-label** family yet: `Stats`,
`Alignment` and `Gender` are the port's own comments on blocks of `UpdateRecordsWindow`, and
each had been written in the `Name (File:range)` slot against _neighbouring_ field lines (139
is hp-max, 184 is a `SetColor`). Written as "the stats block (`GUIREC.py:142–184`)" they are
plain range cites that read correctly; the label belongs in prose, not in the slot.

Two more rows cited a **variant's line in the other variant's file**: `OnLoad` is 26 in both
bg1 and bg2 `GUICG6.py` but 20 (bg2) vs 25 (bg1) in `GUICG9.py`, and both port files had line
18 — `def RedrawSkills`. Qualifying `bg2/` (r2132's rule) is what makes those numbers mean
something. `GUICG4.js` carried a **three-range group** (`239–244,256–260,264–269`) for three
handlers that share a head; split per name, all three land.

`GUIMG.js` and `GUIPR.js` had the same wrong binding: `View_SetText` does not exist —
`GemRB_Control_SetText` (`GUIScript.cpp:1332–1357`) is the one that resolves a StrRef, and the
cited 1391–1397 was `GemRB_TextArea_Append`. Two files, one wrong name: when a name is wrong,
grep the whole tree once and fix every file that copied it.

## 2026-12-07 · r2142 — GUI-5: fourteen small files (17 rows); the body is not the signature

Fourteen files are clean (`GUIRECCommon`, `GUIWORLD`, `LoadScreen`, `PaperDoll`, `Spellbook`,
`iwd2/Abilities`, `iwd2/Enemy`, `iwd2/GUIINV`, `iwd2/GUIREC`, `iwd2/IDLUCommon`,
`pst/QuitGame`, `core/Animation`, `core/AnimationFactory`, `core/Audio/Ambient`); the backlog
is 308.

`LoadScreen.js` repeated r2133's wrong address exactly — `SetLoadScreen (Game.cpp:869–872)`
points at the `core->LoadProgress(100)` **error return**, while the two `RunFunction("LoadScreen",
…)` calls are `:856–859`. Two files, two rounds, one address: the `LoadProgress` tail of
`Game::LoadMap` is where a cite lands when the author searched for the function's name and took
the first hit in its body.

`iwd2/GUIINV.js` named a function that **does not exist in any variant** (`UpdateQuickSlots`);
the iwd2 law is `GetEquippedQuickSlot` at `:148`. `iwd2/GUIREC.js`'s `PC` is a _parameter_
that every record painter takes. And `Spellbook.js` cited `GetSpelldataIndex` at 8446–8460 —
the **body** of the binding whose signature is at 8435; `core/AnimationFactory.js` did the same
in miniature (the `GetFrame`/`GetFrameWithoutCycle` declarations one line above).

`pst/QuitGame.js` wrote a three-number group `(QuitGame.py:19,21,27)` that matches neither the
bg2 nor the pst variant; a plain qualified range (`pst/QuitGame.py:19–28`) is what the claim
actually needs. Small files fail the same ways big ones do — they just fail one row at a time.

## 2026-12-07 · r2143 — GUI-5: fourteen core files (18 rows); four names that are not things

Fourteen core modules are clean (`AudioBackend`, `Avatars`, `BucketPriorityQueue`, `Calendar`,
`CharAnimations`, `CharGen`, `Core`, `DisplayMessage`, `Effect`, `EffectQueue`, `EnumIndex`,
`GUI/Button`, `GUI/GUIAnimation`, `GUI/GUIFactory`); the backlog is 290.

Four rows named something that is not a symbol at all:

- `FX_RESULT (EffectQueue.h:33–42)` — there is no such enum. The effect results are six
  `#define`s (`FX_ABORT 0` … `FX_INSERT 4`) at `EffectQueue.h:31–40`, which the port's object
  mirrors. Same for `FX_ABORT` itself, cited as "`ABORT`" at a `const EffectDesc&` line
  (`:1226` is the definition).
- `SetupSpellSlots` — not in any GUIScripts file. The port helper mirrors the _block_ inside
  `LevelUp` (`:565–591`), so the citation is a range, not a name.
- `WindowManager::SetGUIFactory` — no such method: the factory is a **constructor argument**
  (`WindowManager.h:106`), and the setter the port mirrors is `GUIFactory::SetWindowManager`
  (`:30`). A cite can name the relationship it _assumes_ instead of the code.
- `IDs` (`CharAnimations.js`) — the literal word "IDs" from "stance IDs" landed in the slot;
  `DELAY_LIMITED` was the middle of `FX_DURATION_DELAY_LIMITED`; `GUIScript` was the binding
  that reads a key.

One real _file_ error: `EnablePulsating` has no `.cpp` body — it is a header inline
(`Button.h:130`), so a cite into `Button.cpp:151–158` could never resolve.

## 2026-12-07 · r2144 — GUI-5: fourteen core files (19 rows); a header inline is not a .cpp body

Fourteen core modules are clean; the backlog is 271. The instruction for the batch was also
corrected: after two failed whole-line replacements, the edits were made on the **cite substring**
only, which is unique per file and immune to the line's prose.

Two rows were the same class the GUI-5 tracker exists to catch:

- `ClearDialogStart (TextArea.cpp:604–607)` — `MarkDialogStart` is at 604; `ClearDialogStart`
  **has no `.cpp` body at all**, it is `TextArea.h:167` (`{ dialogScrollTarget = -1; }`). A
  two-name/one-range pair hid the fact that the second name lives in another file.
- `HasFeature (Interface.cpp:1408)` — 1408 is inside the `GFFlags` **name table**
  (`"LowerLabelText"`), where the method's own name cannot appear; the body is `:1397–1400`.

`ScriptLinks.js` had the two trigger-table shapes again: `NextTriggerObjectID` cited the
`{ "nexttriggerobject", NULL, 0 }` **dispatch row** (the inline handling is `:1592,1604`), and
`EnemyOfType` cited a neighbouring row while the law is the `EighthNearestEnemyOfType`
copy-paste trio (`:1130,:1131,:1133`, one of them a `//bg2` alias). `ScriptTables.js` cited
`SetupSavedTriggers` at `LoadActionFlags`'s body (`1341–1370` → `1637–1664`).

Two-of-two on struct/class spans: `SpawnEntry` and `VariableSpec` were cited at the fields of
the _enclosing_ `SpawnHeader`-style struct rather than at their own declarations
(`IniSpawn.h:91–97`, `104–111`).

## 2026-12-07 · r2145 — GUI-5: fourteen core files (15 rows); a name can live in another file

Fourteen more core modules are clean and the backlog is 257. This batch was mostly
off-by-a-few-lines drift, but three rows were not drift at all and are worth naming.

**A name can be in the wrong file entirely.** `FileCache.js` cited `ResolveCase
(FileCache.cpp:24–25)`; `FileCache.cpp` never mentions it. The case-insensitive cache
lookup is upstream's `FileExists (FileCache.cpp:25)` plus `ResolveCase
(System/VFS.cpp:349)`, so the honest cite is two cites, one name each — the same
"one name, one file, one range" rule that `A / B (x–y)` broke in r2144, now applied
to a pairing that spans two files.

**An enum is a header declaration, not a .cpp function.** `BundleDirectory` is
`System/VFS.h:40–44`; `VFS.cpp:139–151` is only the Apple `switch` over it. Same
family as r2144's `ClearDialogStart` header inline: the port mirrored a _use_ of the
declaration and cited the use as if it were the definition. The sibling `BundlePath`
was two lines early (`133–165` for `135–165`).

**Case is part of the name.** `PathFinder.js` wrote `StepRadius (PathFinder.cpp:613)`
over its own `STEP_RADIUS`; upstream spells the constant in SCREAMING_SNAKE, so the
cite could never resolve in the name slot. The upstream spelling is the citation.

Two more shapes worth keeping:

- A name in the slot that belongs to an enclosing construct: `Searchmap.js` had
  `Region (Region.h:88–90)`, but that span is the `SEARCHMAP_TILE_*` block — the
  class is at `:147`. `Table.js` cited `TableMgr::npos` at `:30`, inside the class's
  own doc comment (the member is `:36`).
- A range whose tail runs into the next function: `MBStringFromString
(StringConversion.cpp:138–148)` stops inside `TLKStringFromString`. The "too wide"
  class from r1940 again, and this time the checker caught it because the name no
  longer appeared anywhere in the window.

`Sprite2D::GetPitch` was cited at 103 (`UnlockSprite`), `STODrink::Strength` at 103
(`DrinkName`'s neighbour), `PosixFile::Length`'s range started after its own
signature, and `VEFObject::CreateCell` cited the tail of the function above it
(`AddCell`'s `entries.push_back` at 68).

Method note: all fifteen replacements were applied by exact-substring assert-and-replace
under `grb-tmp/`, one occurrence required per edit, so a prose drift aborts instead of
silently mangling a line.

## 2026-12-07 · r2146 — GUI-5: twenty port files (23 rows); the name slot collects prose words

Twenty files are clean and the backlog is 234. This batch was the richest yet in _shapes_
rather than drift, and one word explains most of it: the cite's name slot collects whatever
word happens to precede the parenthesis.

**Three rows were prose, not identifiers.** `Inventory.js` cited `IDs (Inventory.h:33–34)`
out of "extra slot IDs"; `SClassID.js` cited `IDs (SClassID.h:80–91)` out of "Plugin IDs";
`Particles.js` cited `Phase (Particles.h:28–30)` out of upstream's own comment
("global phase for the while spark structure"). All three spans were _nearly_ right — the
constant block is where the prose promised — so the fix was to name what actually lives
there: `SLOT_AUTOEQUIP`/`SLOT_ONLYINVENTORY` (`Inventory.h:36–37`), `PLUGIN_OPCODES_CORE`
(`SClassID.h:79–89`), `P_GROW`/`P_FADE`/`P_EMPTY` (`Particles.h:29–31`). The r2143
`CharAnimations.js` "IDs" row was the same defect; it is now three-of-three, so the sweep
rule is: **a name slot must hold an identifier that the oracle file actually defines.**

**A name group over one range hides two more bodies.** `Movable.js` cited
`BumpAway + FindBumpSpot + IsOutOfTheWayOf (Movable.cpp:246–268)`, and 246–268 is exactly
`BumpAway`. The other two are `:203–244` and `:188–200`. Same for
`AREFormat.js`'s `PutEffects and PutTraps (AREImporter.cpp:1699–1713,2575–2586)`: 1699 and
2575 are _call-site locals_ inside `Save`, while the bodies are `:2413–2443` and
`:2445–2485`. Two names in one slot means at most one of them is checked — and here
neither range pointed at a definition at all.

**Two rows were names that do not exist.** `PutInfoPoint` is not an upstream function:
infopoints are written inside `PutRegions` (`:2111–2166`, the tail at `:2149–2163` is the
`INFOPOINT_DIALOGS` / `WriteFilling(36)` law the port names). And `Video/AreaView.js`
cited `GetLighting (AREImporter.cpp:192–268)` — the wrong _file_: lightmaps become
`TileProps` there, and `Map::GetLighting` is `Map.cpp:2288–2292`.

Off-by-a-line-or-two drift on the rest: `Stdio.cpp` `WriteLogMessage` (88–124 → **77–112**,
the cite started inside the function) and `Flush` (20–23 → **27–30**), `Palette.h`
`HasAlpha` 44 → **47**, `Palette.cpp` `TranslucentShadowColor` 81–86 → **78–84**,
`Element` 18–21 → **34–37**, `CRESpellMemorization` 69–76 → **85–94**, `SpellExtHeader`
77–92 → **95–112**, `SrcMgr::IsEmpty` 27 → **33**, the `SrcMgr` class 30–35 → **36**,
`DIV255` 149 → **152**, `CHARGE_COUNTERS` 134 → **135**, `IsStar` 188–192 → **193–196**,
`ReadSamplesIntoChannels` 102–132 → **99–125**, `GetCycleCount` 47 → **48–51**. In each
case the cited line was the _declaration above_ the body or a neighbouring member — the
line-above-the-symbol class from r2136, still the single most common shape in the backlog.

## 2026-12-07 · r2147 — GUI-5: eighteen plugin files (19 rows); the src tree is done

The plugin tree is clean and **every `packages/engine/src` row that remains is now inside
the two files the concurrent session owns** (`GameControl.js` 5, `Scriptable.js` 2) — 7 rows,
down from the 1 017 the tracker started with. What is left of the 215 is test files, whose
cites are pinned expectations rather than port-law comments; those come next.

Four rows were names that simply do not exist upstream, and each needed the _law_ found
before the cite could be written:

- `SyncVersion (GAMImporter.cpp:68–77)` — no such function. `resolveGamVersion` mirrors the
  GAMEV signature dispatch that is the front of `GAMImporter::Import` (`:29–65`, including
  the unknown-signature ERROR branch the port returns `null` for).
- `PutInfoPoint` (r2146) and `MOSImporter::Import`/`PVRZImporter::Import` cited against
  `Plugin.h`: the importer classes' `Import` is a _pure virtual declaration_ (`Plugin.h:43`),
  so a span `46–57` there is `DecompressStream`, not the importer's body. The sentence now
  cites what the span really holds and names the importer in prose.
- `RUN_BLOCK` is an enumerator in **`BIKPlayer.h:88`**, while the 16 scan patterns the JS
  table mirrors really are `binkdata.h:108` — the file was wrong, the range was right.

Three more two-name groups collapsed to their real owners: `GetActor and GetPCStats
(GAMImporter.cpp:352–356,423–452,509–532)` — the first two ranges are both inside `GetActor`,
only the third is `GetPCStats`; `STOImporter::Open + GetStore (…22–46, 48–151)` — the checker
only ever saw the first range, so the second name was unchecked (and its end was 152);
`Audio flags … read in InitializeAudio (MVEPlayer.cpp:148–155)` — 148 is inside the function
(the body is 114–145).

The rest was drift of the usual two shapes: cited the comment line above the `#define`
(`DC_START_BITS` 1009 → 1010), or cited a neighbouring function's lines by a few
(`PUT2x2` 1058 → 1072, `M_SQRT1_2` 201 → 196, `SetAttackMoveChances` 78 → 112,
`CreateArchive` 57 → 72, `CreateSprite` 340 → 351, `SetOccluded` 56 → 52 and `SetPitch`
57 → 53, both of which cited a blank line and `GetID`).

`Resurrect (FXOpcodes.cpp:1613)` was the right _line_ but half a law: 1613 is the
`Parameter2 & 0x10000` test, 1614 the call; the branch is `:1613–1615`, and the port's one
line mirrors all three.

## 2026-12-07 · r2148 — GUI-5 reaches the test pins (30 rows); a positional title lies to a name checker

`packages/engine/src` is clean of everything the sweep owns, so the backlog moved into
`packages/engine/test` — 215 → 185 across twenty-six files. Test cites live in `test("…")`
titles and section banners, and they fail in two shapes the src comments did not have.

**A positional title lies to a name-based checker.** `SetTeamBit/ChangeStat/ChangeStatGlobal
(Actions.cpp:517,371,394)` lists three names and three numbers _in order_; a reader who
checks only the name adjacent to the parenthesis pairs `ChangeStatGlobal` with 517, which is
`SetTeamBit`. Every such title became one name / one file / one range —
`SetTeamBit (Actions.cpp:517) / ChangeStat (Actions.cpp:371) / ChangeStatGlobal
(Actions.cpp:393)`. Same for `SetHPPercent/AddHP`, `VVCSort / AddVVCell`,
`HasPlayerClass / IsMultiClassed`, `ResetPartyCommentTimes + StartRainOrSnow`,
`GetNPCCount / GetLoadedMapCount`, `Set / Test`, `SetAt / Lookup`, and `SetCaster / GetCaster
/ SetIdentifiers`.

**A prose word in the slot is even easier to write in a title** than in a comment, because
titles read like sentences: `… vs stat DC (Actor.cpp:3287–3312)`, `… at/above SLOTS
(OccupancyBitmap.h:76)`, `… gates at 30 FPS (Particles.cpp:227–229)`, `… switches to NONE
(…)`, `… PCs + controllable NPCs (Game.cpp:2606)`, `… does not create CHAPTER
(Game.cpp:1381)`. Each was re-worded so the identifier sits against the parenthesis
(`IsTargeted (Game.cpp:2606–2619): PCs + controllable NPCs`) or replaced by the real
constant (`EFX_PROFILE_REVERB_INVALID`, `MapReverb.cpp:45`).

The spans themselves were mostly the _neighbouring function_, because these pins were
written from a test's assumptions rather than read out of the oracle: `GetSavingThrow` is
**3279–3399** (cited 3287–3312, the middle), `GetNextExplosionState` **1715–1806** (cited
1400–1430 — a light region in a different body), `LoadCRTable` **1190** (cited 1534),
`GetXPFromCR` **1209** (cited 1553), `SendHotKey` **526** (cited 1333), `IncrementChapter`
**1378** (cited 1381, one branch), `UpdatePhase` **435** (cited 475), `IsMultiClassed`
**10649** (cited at `HasPlayerClass`), `LRUCache` `SetAt` **71** / `Lookup` **102**.

One row was a wrong _resource_, not a wrong line: `are-writer.test.js` called `linkedInfo`
an "InfoPoint NAME" over `AREImporter.cpp:874–877`. It is a **door** field — read by
`GetDoor` (`:874–884`) as a 24-byte NUL-padded string under `AUTOMAP_INI`, written by
`PutDoors` (`:1962–1967`). The pin's payload was right; its comment named the wrong record
type, which is exactly the kind of thing the round-tripped fixture would hide.

## 2026-12-07 · r2149 — GUI-5: eighteen test files (16 rows); the lessons list takes the sweep's families

185 → 169. Two shapes recurred, both already recorded in the new Lesson 49 rather than
re-learned here.

**A header inline inside a .cpp title.** `GetTargetMode (GameControl.cpp:2652–2659)` and
`InDialog (GameControl.cpp:2783–2787)` put two _header_ inlines into the .cpp span of their
setter siblings — `GetTargetMode` is `GameControl.h:164`, `InDialog` is
`GameControl.h:169`. The title now splits them by file, which is the same rule as r2144's
`ClearDialogStart` and r2145's `BundleDirectory`, arriving from the test side.

**A wrong file, again two rows.** `FT_TOHIT` is `Interface.h:244` — `GUIOPT.py:360` is the
checkbox that _sets_ the flag, and the title had fused the two into one cite. And
`Mix_PlayChannel` is SDL_mixer called from `plugins/SDLAudio/ChannelManager.cpp:44`; the
port's own body is `SDLAudio.cpp:99–123`, which is `LoadSound`, so the chain now reads
`LoadSound (SDLAudio.cpp:99–123) → Mix_PlayChannel (ChannelManager.cpp:44)`.

**Neighbouring-function spans.** `ShareXP` was cited at 1573–1605 (it is **1228–1271**; 1573
is `RestParty`'s body), the journal trio at 1783–1864 (they are 1009–1130 — the cited range
is `RestParty`'s rest checks), `Map::HasActor` at 250–323 (it is **2578**),
`Map::GetActorCount`/`GetActorByGlobalID`/`GetActorByScriptName` at 488–522 (they are 1987 /
1859 / 2184), `CountSpells` at 281–301 (it is **187**; 281 is `HaveSpell`'s ResRef overload),
`TileOverlay`'s tint branch at 27–31 (it is 31–34), `SpriteSheet::operator[]` at 33–36 (it is
37–40), `GetExtHeader` at 218–223 (it is **171**). Each was read end-to-end before writing.

The lesson refresh (rule 17) is in this commit: **Lesson 49** folds the five families the
sweep has produced since r2143 — prose in the name slot, an identifier in another file, an
identifier nowhere upstream, a grouped name/range pair that checks only its neighbour, and a
span that starts above the symbol or ends in the next function.

## 2026-12-07 · r2150 — GUI-5: twenty-six test files (27 rows); two relapses and a job they do not exist in

169 → 142. Two of the fixes were relapses of r2149's own edits, and the checker caught them
because it was re-run immediately after the batch instead of at commit time:

- `CoreInitializationException is an Error (InterfaceConfig.h:28–31)` — the range moved but
  the _slot_ still held `Error`. Reordering it to
  `CoreInitializationException (InterfaceConfig.h:28–31) is an Error` fixed the citation.
- `SDLAudioBackend::LoadSound (SDLAudio.cpp:99–123)` — I had moved the neighbour
  (`Mix_PlayChannel`) correctly but left `LoadSound` naming 99–123, which is not its body:
  `LoadSound` is **371–402**. A name and a span must move together or the row just changes
  which lie it tells.

The lesson is procedural, and it is now how each batch runs: apply, re-run the checker, fix
what it still reports, and only then gate.

Two rows were names borrowed from a _display_ string rather than the law. `Container.py` has
no `INVALID_VALUE` anywhere — an empty ground slot is `LeftIndex is None`
(`Container.py:264–266`), and the native `SetVarAssoc("LeftIndex", None)` at `:67,:70` is
where it comes from. And `CS_HIDEGUI` is `Game.h:73`, not `Interface.h`: the control-status
bits live with `Game`, while `Interface.h` merely forward-declares the windows the toggle
hides.

Everything else was the neighbouring-line family again — `CursorMouseUp` 516 → **518**,
`Slider`'s `GetValue` 50 → **51**, `BlitFlags::NONE` 150 → **151**, `SetModState` 207 →
**146**, `StringSizeWidth` 136 → **539**, `AddSlotItem` 6940 → **6977**, `SEPIA` 113 → **175**
— plus three declaration-vs-body pairs (`ControllerButton` enum at **70**, `EnablePulsating`
in the header at **130**, `ReplaceSubview` in `GUIClasses.py:145`).

## 2026-12-07 · r2151 — GUI-5: forty-eight test files (46 rows); the concept in the slot

142 → 96, the biggest round of the sweep, and it settled the family the tracker keeps
meeting: a name slot holding a **concept** rather than a symbol.

- `Upstream (…)`, three files — the word "Upstream" labelled a span three times. The cite is
  now `DisplayMessage.cpp:374–388 — upstream:`: the range stands on its own and the prose
  moves out of the slot.
- `ERRORs (EffectQueue.cpp:1256–1280)`, `WARNING (SDLPixelIterator.h:18)`,
  `Tuning`-style variants: a log _level_ is not a function. They read "is logged" now, which
  is lowercase and therefore honestly unchecked.
- `SPWI101 (GSUtils.cpp:151–166)` named the _result_ of the code; the code is
  `ResolveSpellName` and the suffix table is `spell_suffices` at `:147`.
- `StoredObjects IDs (Objects.cpp:156–458)` and `PlayerN/PlayerNFill/PartySlotN` named port
  vocabulary. Upstream calls them `LastTrigger`, `LastMarked`, … `LastProtectee`, and
  `Player1`, `Player1Fill`, … so the titles say those.
- `ERROR (Inventory.cpp:45–49)` was a level again — and the cited 45 is `[[noreturn]]`, with
  `InvalidSlot` at `:46–49`.

Wrong _subsystem_ on four rows, all resolved by grepping the identifier: `FT_TOHIT` is
`Interface.h:244` (GUIOPT.py is the checkbox), `MOUSE_NONE` is `WindowManager.h:42`
(InterfaceConfig has no cursor enum), `GameControl::SetDisplayText` is
`GameControl.cpp:2876` (Game.cpp only calls it), and `GameSetScreenFlags`'s function is
`GUIScript.cpp:3136` (`:3989` is `GetGUIFlags`, whose name the title had already used).

Everything else was the neighbouring-body family, and the bodies were read end-to-end:
`Game::SetControlStatus` 1405–1412, `AskAndExit` 1988–2007, `Main` 995–1081, `LoadEncoding`
1607–1662, `Map::Shout` 1623–1642, `Map::InitActors`/`JumpActors`/`SelectActors`
1718/2001/2015, `PlayArmorSound` 11800, `Movable::Stop` 943–975, `TrimStaleLeadingSteps`
585–615, `LeftDialog` 577–580, `PartyMemberDied` 1339–1376, `AddProjectileImmunity` 10461,
`UpdatePosCounter` 11844, `ForceScriptCheck` 8390–8400, `TranslateStat` 659, `ClearAllActions`
4915, `TakePartyItem` 4151–4189 / `TakePartyItemAll` 4190.

## 2026-12-07 · r2152 — GUI-5: thirty-eight test files (38 rows); a dict key is not a symbol

96 → 58. The new family this round is **a name that exists but not as a symbol of the cited
kind**:

- `QuitAfterSave` is a _dictionary key_, set by `GemRB.SetVar("QuitAfterSave",1)` at
  `GUIOPT.py:462` — one line below the comment the cite had landed on.
- `QF_EXITGAME` is port vocabulary: upstream's `QuitGamePress` calls `GemRB.Quit()`
  (`GUIOPT.py:467–469`), and the QF flag is the engine-side consequence.
- `EXT_BY_TYPE` is the port's table object; upstream has one `TypeExt` table and a
  `extToType` lookup (`ResourceManager.cpp:29`).
- `CLERIC` is a _row name_ in clastext.2da, not a token in `GUICommon.py` — the keyed table
  is `CommonTables.ClassSkills` at `GUICommon.py:105–106`. The title had cited a line of
  unrelated save/kit translation at `:313`.
- `TranslucentBlt`/`StaticAnims` are option names inside `OptCheckbox(..., 'TranslucentBlt')`
  — the call is at `:167`, one below the cited line.

Two relapses also landed here, both from my own earlier fixes: `Upstream (…)` in `r1662`
(the third of the family), and `r1372`'s `AddEffect` — 1191 is inside **`ApplyEffect`**, and
`AddEffect` appears at 677 only as a commented-out call, so the name check could not accept
it. The lesson stands: re-run the checker after every batch, including the fixes.

The rest was the neighbouring-body family, read end-to-end: `TryToDefend` 1810–1814,
`TryToPick` 1819–1841, `ReadGameTimeTable` 896–916, `SetLastTrigger` 2575–2579,
`Control::OnKeyPress` 326–332, `IniSpawn::IniSpawn` 51–120, `IE_TRAPS` 274, `PLLoop` 112,
`SetStat` 2524, `GetHighestLevel` 10803, `DelMap` 747–826, `HandleBonus` 876–890,
`SetSubtitles` `MoviePlayer.cpp:21`, `Length` `PosixFile.cpp:33–40`, `AddLRSuffix` 2369,
`GetPartySize` 4754.

## 2026-12-07 · r2153 — GUI-5 closes: forty-eight test files (47 rows), backlog 58 → 8

The sweep's own scope is done. 1 017 named cites were off their definition when the tracker
started reporting properly; **8 remain, and all 8 are in the two files the concurrent session
owns** (`GameControl.js` 5, `Scriptable.js` 2) plus `r1464-cheat-keys.test.js`. 8 228 named
cites are checked, 0 are stale.

Three rows this round were **relapses of my own earlier edits**, and the immediate re-run is
what caught them: `TranslucentBlt`/`StaticAnims` — the `OptCheckbox` calls are at
`GUIOPT.py:168/:169`, one below where I had just moved them; `LeftTopIndex` — my split left
the old `104–109` range, but the `SetupScrollBar` call is at `:446`.

Two **port-only identifiers** were the last of that family: `TriggerClick` (a triggernames
row, not a C++ symbol — the cite is prose now) and `SetAndGetColor` (upstream is
`Palette::SetColor`, `:55–59`). Two **2da/alias names**: `CAN_STUFF` lives in
`ITMActions` at `GUIScript.cpp:9110` while `GUISTORE.py:1148` is the row that tests it, and
`FILLBAR` is the BAM name handed to `ButtonHP.SetBAM` at `PortraitWindow.py:63`.

The rest was the neighbouring-line family, read end-to-end: `FX_PERMANENT` 2794,
`Parameter2` 7713/7761, `RestoreSpellLevel` 7250, `IE_BOUNCE` 5820, `fx.Pos` 4033,
`FX_NOT_APPLIED` 5240, `ChangeName` 3585, `FX_DURATION_JUST_EXPIRED` 1327, `PASSABLE`
`PathFinder.h:204`, `CachedActorsState` 68, `GetPreview` 144, `CanMoveItem` 9407,
`DCMainSkillsPress` 443, `GemRB.Roll` 4572, `GetItem` 9212, `IE_GUI_BUTTON_PICTURE`
`Button.h:29`, `EnterGame` `Game.py:12–17`, `Resource` 4985, `CheckSynonym` 1438,
`GetGameVar` 4156, `PointInside` `Region.h:139`, `PurchasedAmount` 320, `Xor` 615,
`GEM_ERROR` 146, `CreateSprite` 351–366, `CreateStats`/`SetActionButtonRow`/`InitButtons`
6522/9081/9978, `ContainsDamageOpcode` 357, `ContainsTamingOpcode` 373, `ResetMC` 10570,
`SetupFist` 10098, `RemoveItem` 326, `RemoveItemByName` 337, `SEARCHMAP_TILE_DIAGONAL` 531,
`GetDistance` 483, `WorldMapArray` 542.

**What the sweep proved about the tracker.** A name-checked cite is a claim about _one
identifier in one file_: prose in the name slot, a grouped `A / B (x–y)` pair, a header
inline cited as a `.cpp` body, a renamed or port-invented name, and a range that starts on
the line above or ends in the next function were 95 % of the 1 009 rows. All five are now
Lesson 49 in `lessons-learned.md`, and each round's rule is: apply, re-run the checker, fix
what it still reports, then gate.

## 2026-12-07 · r2154 — ST-20 closes: the row's blocker did not exist

`found-issues.md` carried "‘Button’ has no ‘SetSprites’ port yet, so this waits for the IWD CHU
sprite pack" since the store panes were first read. Both halves of that claim were wrong:

- **`SetSprites` is not a `Button` method upstream.** It is the `Button_SetSprites` _binding_,
  and the port has had `setSprites` (`plugins/GUIScript/GUIScript.js:1442`) since the GUI-script
  work — with two live callers (`iwd2/GUIINV.js:245`, `GUIOPTControls.js:73`). A
  `Button.h`/`Button.cpp` grep finds nothing and makes the row look blocked; grepping the name
  the note itself used finds the port in one step.
- **The oracle span was the price label.** `GUISTORE.py:499–500` is `IDPRICE`/`SetText("0")`;
  the law is `:507–508`, inside `for i in range (ItemButtonCount)` at `:503`.

So `bindStoreIdentifyWindow` gains the two lines upstream has, in upstream's order —
`bindDictVariable("Index", i)` (`:505`) → `setSprites(svc.gs, button, "GUISTMSC", 0, 1, 2, 0, 3)`
(`:507–508`) → `setupBorders` (`:510`) — and nothing else. The sprite _data_ needs an IWD
install; the _law_ needs none, which is why the pin is a fixture `gameData` that hands back
distinguishable frames rather than a game-data dependency.

Pins live in the identify pane's one pin file (`r1921-store-identify.test.js`), both
directions: IWD/HOW/IWD2 must request `cycle 0` frames `1,2,0,3` for every row (6 rows on
IWD2, 4 elsewhere — `ItemButtonCount`'s own family arm), and BG2/bg2ee/bgee/PST/pstee must
request none. Mutation-checked: deleting the call turns 1 of 7 red, restoring it turns all 7
green. ST-20 moves verbatim to `found-issues-archive.md` with that status.

The rule is the one the plan now records as item 73: **a row that says "waits for <data>"
deserves one grep before it is believed** — and the grep must use the name the note used, not
the class the note guessed.

## 2026-12-08 — rule 12 gets a floor: every catch must say something (r2155)

The hard owner rules mostly have instruments now — purity, oracle cites, licence headers, test
pins, the found-issues ledger, the memory guard, the depth census. Rule 12 ("no silent failures —
every failure is logged to the dev console") did not, and the file that rule 12 itself cites as the
cost of silence (the browser-save outage that "did nothing for days") is exactly the shape a
`sweep-by-reading` misses.

The instrument is `scripts/check-catch-logs.mjs`, wired into `npm run check`. A catch body passes
when it (1) contains a reporting call — any callee whose _name_ carries a log/warn/error/fail/report
word, including the receiver of a method call, so `logger.once?.(…)`, `mainLogger.event(…)` and
`this.log?.("warning", …)` all count; (2) rethrows; or (3) carries a `rule 12: exempt` comment
naming why it cannot report. Everything else fails the check.

Two things are worth keeping from building it. First, **the marker had to be tightened against the
guard's own output**: with `rule 12:` as the marker, the comment written on the SF-1 fix exempted
the very body it was fixing, and the mutation check (delete the log line → expect red) came back
green. `rule 12: exempt` and a test case for "merely cites the rule" closed it. Second, **the
receiver rule is not a convenience**: without it, `logger.once?.(…)` and `this.log?.(…)` read as
silent, which would have produced 27 false positives and made the check something people turn off.

The sweep's census, for the record: **145 catch bodies in 561 files** across `packages/engine/src`,
the three platform packages and `apps/game`. Two were silent — `apps/game/main.js`'s game-copy path
(SF-1) and `apps/game/lab.js`'s action runner (SF-2) — both fixed with `mainLogger.error` beside the
status line, and both are the shape rule 12 names in its own words ("a `catch` that only updates UI
status"). Four are marked exempt, all four being the reporter itself: `core/Strings/Format.js`
(logging through the formatter would recurse into the formatter), `core/Strings/StringConversion.js`
(the caller reports the unknown encoding once), and `apps/game/log-console.js` twice (the log console
reading and writing its own persisted filter).

Scope is deliberate: the check reads **catch bodies only**. Rule 12 also covers guard early-returns
and `false`/`GEM_ERROR` results, and those have no cheap static signature — a `return false` is a
refusal in one function and an ordinary answer in the next. The check is a floor, and its header says
so, the same way `check-found-issues` checks bookkeeping rather than truth.

Gates: see the commit. SF-1/SF-2 are recorded in `found-issues.md` with the sweep's verified-clean
note; the plan records the round as item 74.

## 2026-12-08 — the refusal half: `GEM_ERROR` gets a branch-level guard (r2156)

`check-catch-logs` (r2155) closed the caught-exception half of rule 12. The other half —
"every error, refusal, guard early-return, `false`/`GEM_ERROR` result" — has no cheap static
signature in general: a `return false` is a refusal in one function and an ordinary answer in
the next. But `GEM_ERROR` is different. It is the engine's one unambiguous refusal value, the
population is **37 sites in 494 engine files**, and that is small enough to review by reading
once and then keep honest mechanically.

`scripts/check-refusal-logs.mjs` does that. Two versions were tried and the mutation check
picked between them: the first asked that the _function_ containing the `return GEM_ERROR` log
somewhere, and deleting `OpenArchive: cannot open '{}'` still passed, because a sibling branch
logged. The shipped rule is the **innermost `{…}` block** that holds the return, or a
`rule 12: exempt` marker on the function. On the tree: 37 sites, 1 exempt, 0 unlogged, and
deleting any single log fails at that exact line.

The read found **eleven** refusals GemRB reports with nothing on the console, on two paths that
matter:

- `SaveGameAREExtractor.copyRetainedAREs`/`extractByEntry` (3) — the path that puts an area back
  after a save is loaded. A missing SAV stream or a refused decompression left a blank area and
  no reason.
- `BIFImporter.openArchive`/`readBIF` (7) — an unopenable BIF, five different ways (no file, an
  unknown signature, a decompressor that produced no stream, a stream that is not a BIF, an
  empty index, a truncated entry table). Each one makes an archive's whole contents unreachable.

All eleven are marked port additions (`rule 12 port addition`, upstream silent, cite included),
following the rule's own instruction for exactly this case. Two of them are pinned behaviourally
rather than only by the guard, because a log nobody can observe is not a pin:
`batch31-savegamearextractor.test.js` captures the two extractor lines, `bif.test.js` the
`OpenArchive` one.

Scope, stated so the guard is not mistaken for more than it is: `false`/`-1` results stay out (no
reliable signature), and a log written _after_ the return does not count — it is unreachable. The
header says both.

## 2026-12-08 — rule 21's loop half gets the same treatment (r2157)

Rule 21 has two failure classes: unbounded loops and memory that never shrinks. The memory
half has had an instrument since `mem-guard`; the loop half has been kept by reading, and a
`while (true)` is precisely the construct whose escape a later edit can remove without breaking
a single test.

The population turned out to be small and finite: **20 `while (true)`/`for (;;)` loops** in the
engine, the SDL proxy and the browser host. All 20 were read in this round. **None is unsound.**
The arguments are ordinary, which is the point of writing them down: stream EOF (`DataStream::ReadLine`),
an index that advances, a rectangle that shrinks, a list that drains, an explicit
`MAX_ACTIONS_PER_TICK`, a level threshold that must rise, a two-pass inflate, Bresenham's step, and
upstream's own `goto retry` phase walk. Not one wanted a code change; each now carries a `bound:`
line above it saying which argument applies.

`scripts/check-loop-bounds.mjs` keeps it that way, inside `npm run check`: a `while (true)` or
`for (;;)` needs a `bound:` comment in the **two lines above it**. The window is deliberately
narrow — the first version allowed three, and a function's own doc comment could satisfy it, so the
guard was measuring the wrong comment. The implication for future work is stated in the header: if
a loop's bound is upstream's, cite upstream's; if the bound is a rule-21 cap this port added
(`Scriptable.ProcessActions`), say so in the line.

Same trade as `check-catch-logs` (r2155) and `check-refusal-logs` (r2156): the guard cannot prove
termination, and does not pretend to. It forces the review to happen once, in front of the loop, and
then makes the _next_ such loop arrive reviewed instead of discovered later by a hung test.

## 2026-12-08 — a report's "remaining" sentence is a claim too (r2158)

Three rounds of instruments (r2155–r2157) had just measured the tree clean, so the obvious next
question was: what is the _report_ still claiming, and is it true? The P0 row — "Complete the
authored BG2 opening and playable campaign" — ended with

> Remaining: VVC rotated/sequenced subset details (vvc-full, P3) and frame-timing polish.

Both halves are stale, and one of them had been stale for six hundred rounds. `vvc-full` was removed
from the queue at r1514 for exactly this reason (the module is a 1:1 port; the only unhandled flags
are the eight upstream marks `// TODO: implement`). The bodies the sentence gestures at were re-read
against the oracle in this round: `Draw` (`ScriptedAnimation.cpp:588–649`) matches line for line, and
so does the whole `UpdatePhase` timing machine (`:434–516`) — the delay arithmetic with its integer
truncations, LIGHTSPOT, the forever-`Duration` shift, the `goto retry` walk, FREEZE, the HOLD fade.
Six `Draw` and eleven `UpdatePhase` cases already pin them.

The finding is recorded as **DOC-4** with the exact replacement sentence, because the file that
carries it (`port-manifest.json`) is owned by the concurrent session this round — the same handoff
FA-90 has been waiting on. The general rule it adds: a status sentence is a claim about code, so it
decays exactly like a cite does, and the round that proves an area clean should check what the report
still says about it in the same pass.

The rule-17 refresh for r2149–r2157 landed as **Lesson 50**: a guard is only as good as the mutation
that proves it. Three of this session's four checkers were written, run green, and still wrong — the
marker that exempted its own fix, the function-level rule that cannot see a branch, the three-line
window that let a function's doc comment answer for its loop. Each was caught by writing the defect
back for one minute.

## 2026-12-08 — the specs are the law, so their cites get a guard (r2159)

Rule 10 makes `docs/engine/specs/` authoritative: "later work cites the docs and must not re-read
upstream C++ for questions the docs already answer". That only holds if the cite can be opened. But
`check-oracle-cites` deliberately skips `docs/`, for a good reason — the decision log and the audit
reports record history, and a dated entry quoting a range as it stood must not be rewritten. The
specs are the other case: they are read _now_, as instructions. Nothing was checking them.

`scripts/check-spec-cites.mjs` does, inside `npm run check`: **2 630 cites in 55 spec files**,
each resolved against the vendored oracle. Two deliberate policy choices:

- **Any same-named file may satisfy the span.** The oracle carries `GUIJRNL.py` in both
  `GUIScripts/` and `GUIScripts/pst/`, so a bare `GUIJRNL.py:200` is accepted when _some_ candidate
  has 200 lines. A cite that names a directory must match it as a path suffix, which is what catches
  `core/Game/Game.cpp` (the real file is `core/Game.cpp`).
- **The span must fit the file** — `1 ≤ start ≤ end ≤ lineCount` — because an overrun is exactly how
  the three clipped spans appeared (`GUIAnimation.cpp:14–95` in an 84-line file).

It found **21 unresolvable cites in 8 of the 55 files**, in two shapes. Seventeen were a path
_remembered_ rather than looked up: `core/Game/Game.cpp`, `core/Map/Map.cpp`, `core/View.cpp`,
`core/GUIScriptInterface.cpp` and `plugins/GUIFactory/…` (all of those live under `core/GUI/`),
`Scriptable/Actions.cpp` (`core/GameScript/Actions.cpp`), `Scriptable/PSTOpcodes.cpp`
(`plugins/PSTOpcodes/…`), `plugins/CreImporter/…` (the directory is `CREImporter`), and one file
that does not exist at all — `misc/Globals.h:158` for the `hour_sec`/`hour_size` constants, which are
`core/Interface.cpp:908–909` with the fields at `core/Interface.h:108–109`. Four were spans that
overran their file, and one pointed at a blank line (`core/Game/Game.cpp:676`; the `GetMap`
overloads start at 677).

Every replacement was read in the oracle before it was written — `Game::CheckPartyBanter` really does
close at 2543, `GUIAnimation.cpp` ends at 84, `SAVImporter::AddToSaveGame` starts at 83. That is the
point of the guard's placement: a spec fix is a _port_ claim, so it gets the same "look at the three
lines" discipline a code cite gets, not a search-and-replace.

Floors, as with the other guards: the tree test fails below 2 500 cites or 50 spec files, so a broken
regex cannot report clean; the mutation (re-breaking `SAVImporter.cpp:83–132`) fails at
`savegame.md:65`.

## 2026-12-08 — 78 sections leave the live ledger, and a three-way id collision falls out (r2160)

Rule 18 asks the live ledger to stay short; r2119 named the next step (archive the fixed rows) once
the guard existed to make the move safe. This round did it: **78 sections with no `open` row — 1 203
lines — moved verbatim** to `found-issues-archive.md`, taking the live file from 320 sections / 5 055
lines to 242 / 3 889. Nothing was rewritten; the sections are byte-identical, only relocated.

Moving them exposed a defect the live file could hide: **three findings shared the id `ST-2`** — the
Actor stat-index row (`fixed r1622`), the store heal-sound row (`fixed r1918`), and the `currentareais`
row (`disproven r1835`). While two of the three lived in different files the guard's "one Id cannot be
open and resolved" and "resolved twice" rules never saw them together; after the move, two of them sat
in the archive with different dispositions and the guard fired. Resolution respects the references:
`ST-2` stays with `currentareais`, because `remaining-parts-plan.md` and this log cite that id by name;
the other two become **ST-22** and **ST-23**, each row carrying its own "renumbered r2160" note, and the
archive preamble explains the collision for a reader who meets an old `ST-2` in an audit report.

Two follow-throughs so the next migration is mechanical rather than brave: the guard's floors moved
with the file (200/90 → 145/270, with the migration recorded in the comment that holds them), and its
test now reads the floors **from the guard** instead of hard-coding 200/90 — the previous test would
have passed a ledger that had lost a third of its rows.

## 2026-12-08 — the parked subsystem gets its law written down (r2161)

Spec coverage, measured: of the oracle's 60 largest must-port `.cpp` files, seven are cited by no
spec. Six are the movie codecs and the legacy SDL1 driver; the seventh is `InterfaceConfig.cpp`. The
movie block is the one that matters, because it is **fully ported** — `MousePlayer`'s seam,
`MVEPlayer` and its three decoders, `BIKPlayer` and its seven helpers, 3 000+ lines — and AGENTS.md
parks it ("Skipped for now: movies, sounds"). Parked is exactly how a subsystem becomes ported,
pinned and undocumented at once.

Reading it against the oracle found no divergence, which is worth recording as a result: the member
law (`MoviePlayer`'s protected buffer contract and public API), the blocking `Play` loop (video buffer
centred over the window, the 50-row `DISPLAY_ALPHA` subtitle buffer, `DecodeFrame` → `Stop()`, the
`SwapBuffers` gate, the controls subview added and removed), `Interface::PlayMovie` (the `mvesnd.2da`
override, the music/ambient/speech shutdown _before_ the picture, all **three** subtitle variable
spellings, the `IESubtitles` palette row, `sound_override`, the cutscene flag restored only when it
was not already set, the borderless modal window, `vars.Set` + `SaveConfig`) and both codec families.

Two rules for the spec itself. It **does not restate the codec bitstreams**: those files carry their
own line-level oracle headers and their laws are pinned case by case, so a decoder change reads the
decoder — the spec says so in its scope note, which keeps it from becoming a second, drifting home
(rule 5 of the porting conventions: one canonical home). And it **keeps the inherited hazard
visible**: upstream's `timer_wait` spins forever when `frameWait` is 0; the port refuses it and logs
once (a marked rule-21 addition), and the spec says a later change must keep that refusal rather than
"restore fidelity".

The spec went through r2159's cite guard, which caught two off-by-one spans before they landed — the
sound-override block starts at 2208, not 2207, and the header cite started a line late. That is the
guard doing the job it was built for, one round later.

## 2026-12-08 — a default is behaviour: the settings struct gets a guard and a spec (r2162)

`struct CoreSettings` (`core/InterfaceConfig.h:37–117`) is the aggregate every subsystem reads —
`MaxPartySize` is the party limit the player sees, `CheatFlag` gates the debug keys, `GUIEnhancements`
picks the UI variant, `PathfinderThreadsCount` sizes the worker pool — and its defaults are exactly
what holds when the user's `gemrb.cfg` says nothing. A drifted constant there is a behaviour change
with no symptom, and nothing was checking it.

**Decision: a default is behaviour, so the defaults are guarded like behaviour.** `scripts/check-config-defaults.mjs`
parses both sides — the oracle's `struct CoreSettings` and the port's constructor — and compares them
field by field rather than by count: 54 oracle fields, 66 in the port, 0 missing, 0 mismatched. It is
in `npm run check` (alias `check:config`), it logs a skip when the oracle checkout is absent instead of
scoring zero, and it was mutation-checked by setting the port's `MaxPartySize` to 5 (it fails naming
the field) and back.

Two boundaries are stated rather than silently tolerated:

- **`GemRBPath` is the one documented exception.** Upstream defaults it to `GemDataPath()` — the
  resources directory derived from the executable's own location. A port has no executable location to
  derive it from, so the host supplies it; the guard allowlists that single field by name and reason,
  not the whole file.
- **The twelve port-only fields are host wrappers, not extra settings.** The guard prints them so the
  next round can see the shape of the divergence instead of a bare pass.

`docs/engine/specs/interface-config.md` carries the law the guard cannot see (rule 10: dig once). The
CFG reader is line-oriented with its own quirks worth writing down — blank and `#` lines skipped, the
split on the **first** `=` only, both sides trimmed; the search order that ends in `./GemRB.cfg` and
treats "no config at all" as legal; the three consuming lambdas that **erase** every key they take, so
a typo lands in `vars` instead of being ignored; and every clamp, because a clamp is a rule the player
feels: `MaxPartySize` to `[1, 10]`, a negative `PathfinderThreadsCount` meaning "detect" through
`Clamp(hardwareThreads - 1, 2, 8)`, the `immediate`/`queued` whitelist for the main-thread mode, the
`CDn` candidates constructed from `GamePath` when the config is silent, and the `chitin.key` parent
probe that lets a config with no `GamePath` still boot.

Writing the spec produced the round's real finding, and it is the reason both halves are in one commit:
**nine bare `:NNNN` cites in `core/InterfaceConfig.js` pointed at the wrong lines** — the
`MaxPartySize` clamp cited `:175` for `:179`, the demo fallback `:270` for `:272`, `LoadFromStream` `41–70`
for `42–73`, and six more. `check-oracle-cites` never saw them because it requires a
`File.cpp:` prefix, so a bare span in a file whose header already names the source is a shape that
nothing checks. That gap is now recorded as DOC-8 with the corrected spans, and the spec half is
covered permanently by `check-spec-cites` — which is what caught the first draft's `InterfaceConfig.h:48–145`
in a 128-line file before it landed.

## 2026-12-08 — a bare `:NNNN` is half a citation, so the gate resolves the other half (r2163)

`check-oracle-cites` resolves `File.cpp:123`; a port comment usually names the file once and then
writes the rest of the spans bare — `the clamp (:179)`, `LoadEncoding's silent false (:1620–1622)`.
Measured: **6 726 bare spans in 505 engine files**, none of them checked, and r2162 had already found
nine of them pointing at the wrong lines in a single file.

**Decision: the gate resolves bare spans, and ships as a ratchet rather than a wall.** Attribution is
the whole difficulty — a span belongs to a file named somewhere a reader can see it, not necessarily
the nearest one — so the rule is deliberately generous: the files named in the same comment run, the
module header (a ported module names its primary source there, which is what makes `boot.js`'s
`(:2338)` mean `Interface.cpp`), and the last file named before it. Any candidate may satisfy the
span. Then two arithmetic laws: it must fit in one candidate, and a single-line span must not land on
a blank line in every candidate. What survives is a **suspect**, not a verdict — `boot.js`'s fifteen
rows are attribution noise, `iwd2/Enemy.js`'s ten are the same remembered-snapshot drift as the family
fixed here — and the report says so.

The ratchet, not a clean-tree assertion, because the backlog predates the gate: `--check` fails when
the count rises above `CEILING` (136) or when the scan finds fewer than `FLOOR` (6 000) spans, so a
new drifted cite cannot land quietly and a scanner that stops seeing comments cannot look clean.
Fixing a family lowers the ceiling in the same commit; the number is the file's own memory of how
much of the citation record is still unread.

The fix half is one family, re-read span by span: **all 76 spans in `GUIScripts/iwd2/Abilities.js`
were wrong**, and the drift was not a constant. `calcLimits` cited `+4` (its `GameGetSelectedPCSingle`
line at `:32` is 28), `rollPress` `+2…+3`, `openAbilitiesWindow` `0` then `−1…−4`, `rightPress`
`−13`, `leftPress` `+1`, and `RightPress (149–189)` named a body that runs `162–187`. Both directions
inside one file rules out an arithmetic correction, so every span was matched to the oracle line **by
its content** — `:32` was accepted as the PC line because the PC line is what it says — and that is
the procedure the audit report hands to the next round.

## 2026-12-08 — the second bare-cite family, and the limit of the instrument (r2164)

r2163 shipped the bare-cite ratchet at 136 suspects and corrected one family. This round takes the
next: `GUIScripts/iwd2/Enemy.js`, **74 spans, all of them wrong**, and the drift runs opposite to
`Abilities.js` — `DisplayRaces` **+2**, `OpenEnemyWindow` **−3**, the scrollbar trio **−1…−4**, and
three function headers starting late. Two spans were not offsets at all but wrong _references_:
"nine racial-enemy slots" cited `:25–26` (the `def DisplayRaces` header) for `22–23`, and "the last
one never generated" cited `:111` for `129`.

One span named the wrong **file**: `MODAL_SHADOW_GRAY` was cited `GUIDefines.py:120` and lives at
`218`. Line 120 of that file is not blank, so the gate sees nothing — which is the honest statement of
what this instrument is for. It catches arithmetic drift (past EOF, into a blank line, attributed to a
file that cannot hold it). It cannot catch a cite that lands on a real but unrelated line, or one that
names the wrong file at a plausible index. Those need a reader, which is why the audit report says so
in the same paragraph as the numbers and why the ratchet — 136 → **126** this round — is only ever
lowered by a family that was actually read.

Two families down, 51 files and 126 suspects to go, the biggest being `boot.js` (15, mostly
attribution noise because its bare spans belong to `Interface.cpp`, which that module never names) and
`plugins/SDLAudio/SDLAudio.js` (14, likely the same drift as the GUI scripts).

## 2026-12-08 — the audio plugin's cites drift in both directions (r2165)

Third family of the bare-cite sweep: `plugins/SDLAudio/SDLAudio.js`, **87 spans**. Its shape is new
and is the reason the sweep cannot be automated: the drift **changes sign at the class boundary**.
Everything inside `SDLSoundSourceHandle::Enqueue` and `Feed` cites one line early (`Mix_VolumeChunk`
`:107` where the oracle has it at `:108`, `ChannelManager::Request` `:113` for `114`,
`SDL_ConvertAudio` `:239` for `238`), while the whole `SDLAudioBackend` block cites one line late
(`audioRate` `:328` for `326`, `Housekeeping` `:350` for `348`, `Mix_QuickLoad_RAW` `:396` for `395`).
An "add one everywhere" pass would have doubled the error in half the file.

The header carries the same drift in its class-layout ranges — `SDLSoundBufferHandle` was `17–31` for
`19–33`, `SDLSoundStreamSourceHandle` `72–94` for `71–92`, `MixCallbackState` `96–104` for `94–101`,
`SDLAudioBackend` `106–131` for `103–129` — and two prose notes quoted the shifted numbers into the
file's own header (the `SDL_Delay(5)` ring-space window and the `resumeBlocked` loop condition), so
the wrong numbers were propagating through the documentation, not just sitting in it.

All 87 were re-read against `SDLAudio.cpp` (437 lines) and `SDLAudio.h` (132 lines); the nine named
spans still resolve (`check-oracle-cites`), the plugin reports clean under `check-bare-cites`, and the
ratchet drops 126 → **112**. Two families down and one plugin: what remains is `MVEPlayer.js` (9),
`core/Interface.js` (7), `AudioBackend.js` (7), `Actor.js` (6), and `boot.js`'s fifteen rows, which
are attribution noise rather than drift — the guard's own report says which is which, which is why
the count is a ceiling and not a to-do list.

## 2026-12-08 — the movie plugin: a whole-function offset, and a check the other way (r2166)

Fourth family: `plugins/MVEPlayer/MVEPlayer.js`, **32 spans**. `InitializeVideo` cited **+4** and
`ProcessChunk` **−2**, but the interesting half is `UpdateVideoMode`/`UpdatePalette`, which cited
numbers belonging to a **different function**: the six-byte read at `:322–325` is `298–301`, the
`UpdatePalette` header span `333–344` is `309–344`, and the four colour shifts `:359`–`:362` are
`335–338`. That is a copy of a neighbour's numbering, not an offset, and it is why every round ends
with a re-read instead of an arithmetic pass.

The round also checked the direction the guard _cannot_ check. The member-init block at the top of the
port cites `MVEPlayer.h:30–44`, and those spans are correct because they name the header's members —
the same line numbers in `MVEPlayer.cpp` are the constructor's `palette.SetColor` calls. A reader
following the guard's candidate list could "fix" them into the constructor and make the file worse,
so the audit report records that the block was verified as-is. Ratchet 112 → **103**.

## 2026-12-08 — the audio core, where a file was half right and one defect was invisible (r2167)

Fifth family of the bare-cite sweep: the audio core, 82 spans over four files. It settles the last
hope of an arithmetic fix.

`core/Audio/AudioBackend.js` counted each class from `class` where the oracle counts from
`class … public:`, so every member sits one line later than the cite (`STREAM_QUEUE_MIN_SIZE` is `:17`
for the cited `:15`, `AudioBufferFormat` `19–33` for `17–31`, `SoundSourceHandle` `42–59` for
`40–57`), with two- and three-line shifts further down. `core/Audio/Ambient.js` is worse than drift:
it is **structural**. The class is `Ambient.h:23–60`, the field block `48–59`, the flag macros
`16–21` — and its getters are off by four. But its `Ambient.cpp` half (`GetTotalGain`,
`GetTotalInterval`, `GetTotalPitch`) was already correct, so the file mixed right and wrong spans;
a rewrite driven by one offset would have broken the good half while "fixing" the rest.
`PlaybackConfig.h` needed only the class line (`30`, not `29`).

The round also found the defect class the gate **cannot** see, and fixed it anyway:
`core/Audio/SpatialMonitor.js` cited three call sites as `(:3080)`, `(:3113)`, `(:1791)`, which are
`Map.cpp:3080`, `Map.cpp:3113` and `GUI/GameControl.cpp:1791`. They are correct, they are not flagged
by any guard (no file name in the run, no oracle candidate), and they cannot be checked by anyone.
Naming them is the only fix, and it is the reason the total span count itself moved (6 726 → 6 723)
rather than only the suspect count (103 → **89**).

## 2026-12-08 — the tick loop's cites were one line early, and it mattered (r2168)

Sixth family of the bare-cite sweep: three core modules, 24 spans. The important one is
`core/Interface.js`, because its cites are not decoration — they are the argument.

`Interface::Main` keeps `time` across iterations and refreshes it _after_ the timer sweep. The port's
comment says exactly that, cites `:1024` for the seed and `:1052`/"`:1029–1039`" for the refresh and
the sweep (S1-18 in the parity audit, r1740) — and the refresh is at `:1053`, the sweep at
`1031–1038`. Every downstream number was one line early too (`oneTick` `:1055`, `GameLoop()` `:1058`,
`AdvanceTime` `:1061`, `lastGameUpdate = time` `:1062`). So the comment that justifies the tick gate
was pointing a reader at the wrong side of the line it argues about. The same file also had
`InitAudio`'s spatial-monitor store (`:1146` → `1149`), the resource-data log (`:1126` → `1129`) and
`worldmap = std::move(new_worldmap)` (`:2650` → `2648`).

`core/BucketPriorityQueue.js` was the mechanical case: the header's field block six lines early
(`bucketHead` `303`→`301`, `occupancy` `310`→`309`, the chunk vectors `286`/`287`/`291`/`292` →
`290`/`291`/`293`/`294`, `dirtyLo` `307`→`305`, `minBucket` `312`→`311`) and `Clear()` four lines early.
`GUIScripts/pst/GUIJRNL.js` was **half right**: the quest page's cites were correct and the beast page
drifted by sixteen lines (`desc0` `284`→`268`, `imageKnown` `286`→`271`, the whole
`PopulateBeastsList` block `302–309`→`288–294`, `beastcount` `317`→`300`), which is why each file was
re-read whole instead of patched where the guard pointed. Ratchet 89 → **76**.

## 2026-12-08 — the guard was wrong about four of its own rows (r2169)

`Scriptable/Actor.js` was the next family, and it produced two real findings — the `hitby` trigger is
`Actor.cpp:4501`, not `4502`, and `InternalFlags |= IF_ACTIVE` is `:4539`, not `4538` — plus four
false ones that were the gate's fault, which is the more important half.

`BARE` matched `\d{1,4}`. `Actor.cpp` is 11 904 lines, so `(:11494–11497)` was read as the span
`:1149` followed by a stray `4`: the range was **never checked**, and a cite into any file past 9 999
lines was silently verified against a four-digit truncation of itself. Two "blank `:1149`" rows were
that artefact. Separately, `fmt::format("0x{:4X}", …)` contains `:4X`, which matched as the cite `:4`
— so a comment quoting a printf/fmt string was scored as a citation into line 4 of whatever file the
module happened to name.

Both are fixed in the parser (five digits, plus a `(?![A-Za-z0-9])` boundary so a format spec cannot
pass) and pinned by two new cases. The consequences are visible in the numbers: seven of the 6 723
"spans" never were cites (6 716 now), and the suspect count drops with them.

The lesson is the one this sweep keeps re-learning: an instrument that mis-parses its population
produces work orders as confidently as it produces findings, and the only defence is to read the
parser when a row looks odd instead of patching the row. Four rows here pointed at the tool, not the
port.

## 2026-12-08 — `boot.js`'s "noise" was the defect (r2170)

Earlier rounds filed `boot.js`'s seventeen suspects under _attribution noise_ — the guard could not
tell which file their bare spans meant, so they were left alone while cleaner families were fixed.
That was the wrong call, and this round says why: a bare `:NNNN` whose file is **never named anywhere
in the module** cannot be resolved by a guard and cannot be followed by a reader. The noise _is_ the
defect.

Naming all seventeen turned up seven wrong cites — `LoadEncoding`'s EE branch (`1608–1612` →
`1609–1613`), `GetDictionary` (`2012–2015` → `2010–2013`), `GetAudioDrv` (`1316–1319` → `1319–1322`),
`GetResRefFrom2DA` (`:2628` → `Interface.cpp:4108`), `GetAudioPlayback().Play` (`:498` → `1329`),
`GameGetFirstSelectedPC` (`5603–5613` → `GUIScript.cpp:5940`) and the "GemRB.cfg has priority" note
(`:2338` → `2341–2345`). Two more were not oracle cites at all but **port-self references**
(`Actor.js:11309`, `Interface.js:4403`) — a bare span may point at the port, which is exactly why
nothing could resolve it, and the fix is to write the file name so the two kinds are distinguishable.
Two others repeated the `:1052` tick-sample error r2168 corrected in `Interface.js` (`Interface.cpp:1053`,
with `1060` → `1062` beside it), and `TooltipFontResRef` had a declaration and an assignment
(`Interface.h:317` / `Interface.cpp:1519`) written as one range.

Ratchet 68 → **52**; the span total also drops (6 716 → 6 699) because seventeen bare spans became
checkable named ones.

## 2026-12-08 — the iwd2 spell pages: right head, drifted tail (r2171)

The bare-cite sweep reached `GUIScripts/iwd2/Spells.js` (13 spans), `GUISPL.js` (3) and `Feats.js` (2).
`Spells.py` is the sharpest example of the family pattern the sweep keeps meeting: the port tracks the
oracle line for line down to `:34`, then slides two lines, inverting sign partway through one function
(`SetNextScript("CharGen7")` cited `61`, really `58`; the `GetPlayerStat` level read cited `70`, really
`68`) — both are drift against a revision whose comment block was shorter, so the head of each span is
right and a spot check cannot see the tail. All twenty spans were re-derived from the `def` bodies, the
two header ranges recomputed from the `def` lines, eight rows flagged (DOC-18), and the gate ratcheted
52 → 44. The backlog is now 28 files of one or two rows each; they stay in the sweep in that order after
`core/GUI/GameControl.js`, which belongs to the other session's branch work and is left untouched.

## 2026-12-08 — the pst GUI pages: one file rebuilt, one header, one survivor (r2172)

The bare-cite sweep reached the pst GUI scripts. `pst/Maze.js` was off on every one of its 161 spans,
by one to three lines, with the offset changing inside single functions — `LoadMazeFrom2da` starts one
line early and ends three early, `CreateMaze` starts right, ends two short and drifts by two in the
middle (`dims = 4` cited `200`, really `202`) — so instead of patching the two flagged rows the whole
cite set was re-derived from `Maze.py` (445 lines) in one pass: 158 spans corrected, and the
`maze_defs.py:37/:38` header kept as the one part that was already right. `pst/NewLife.js` is the
inverse case: its body matched the oracle line for line and only the header had gone stale
(`:354–412` past a 380-line file, an Accept range that stopped before `EnterGame`, and a
`str.format` note pointing at a comparison and a blank line instead of the six description formats).
`pst/FloatMenuWindow.js` gave the sweep its third face of the guard's blind spot: `16–21` resolves, is
not blank, and describes the control ids while actually landing on the import list (`28–41`). Ratchet
44 → 39 (DOC-19).

## 2026-12-08 — five iwd2 chargen pages, and a pointer file whose pointer was unreadable (r2173)

The sweep moved to IWD2's character generation. Two of the five files, `CharGen5.js` and `CharGen7.js`,
are nothing but a line saying the next page consumes their GUI variable — and that line cited the page
as a **bare** `CharGen9.NextPress :183` / `:201`, which the guard resolved against the 11-line
`CharGen5.py` itself, so the span overran and the reader was sent to the wrong file. Both now name
`CharGen9.py:181` and `CharGen9.py:197`. `CharGen3.py` (18 lines) had been given a phantom first line —
cited `9–19` with every body cite one late. `Name.py` matches to `:16` and then falls one behind for
the whole control-wiring block, and its globals are `9–11` for a cited `10–12` whose last line is blank.
`SPPartyFormation.py` carried four stale pointers. The pass also found `CharGen9.js` and
`CharOverview.js` drifting one to five lines across whole blocks; both are queued as their own rounds
rather than half-fixed (DOC-20), and the ratchet drops 39 → 34.

## 2026-12-08 — CharGen9: one flagged row, 65 wrong spans (r2174)

The guard flagged a single blank landing in `iwd2/CharGen9.js` (`:190`). Re-reading the file against
`CharGen9.py` (230 lines) found the drift throughout: the globals cited `15–19` for `16–20`, `OnLoad`
`21–28` for `22–27`, `SetRaceAbilities` `30–42` for `29–43`, the four bio functions one early each,
`BioPress`'s five control blocks three early and `NextPress`'s starting-gold block **five** early
(`dice` `:190` for `185`, `Roll` `:200` for `195`), with the reputation block three early and the tail
two. 65 spans were corrected and the file now resolves completely. The rule the sweep draws from this
(and writes into the audit report): a clean guard row means only "nothing landed on a blank line" —
it never means the numbers are right, and only a content re-read settles a file. Ratchet 34 → 33
(DOC-21).

## 2026-12-08 — CharOverview: the shared frame behind every chargen page (r2175)

`iwd2/CharOverview.js` had one guard suspect (a blank landing at `:134`) and 41 spans to correct. It
matters more than its row count because every other chargen page calls it, so its one-to-three-line
drift was inherited by all of them: the description half of `UpdateOverview` ran one line early
throughout, the class block three early (`:161–165` for `166–169`), the ability block three early
(`:174–182` for `177–186`) and the skills/feats block three early at both ends (`:185–248` for
`188–252`). Its globals were cited `18–28`, a range that starts inside the **import list** — the state
is `22–28` — and the three field comments at the file's tail pointed at `import IDLUCommon`, the
`GUIDefines` import and `from ie_stats` while describing the frame window, the text pane and the
persistent-button table. That is the resolves-but-wrong class first recorded for `FloatMenuWindow.js`,
and the second time it has hidden a whole block from the guard. The tail drifted the other way:
`StartOver`'s buttons two late, `CancelPress`'s `CreatePlayer` `:265` for `266`, `import CharGen9`
`:258` for `259`. Ratchet 33 → 32 (DOC-22).

## 2026-12-08 — wave 17 closes: the readiness figures now carry the audit's debt

Six auditors re-verified the tree against the oracle (report:
`audit-parity-wave17-2026-12-08.md`, six slice files, 52 rows in `found-issues.md`). The verdict is
the one wave 16 reached one layer out — the machinery is complete, the wiring and the record are not —
so this entry records what that does to the **status numbers**, not the findings themselves.

`port-status.md` had two overclaims, both now computed instead of asserted:

- **`verified` was read as "faithful".** It means "a named test exists", and 13 open P2 divergences
  live in code carrying the marker. The report now parses `found-issues.md` and prints the open rows
  in _At a glance_ (`59 rows — 0 P0 · 0 P1 · 13 P2 · 42 P3`), a new _Open verification findings_
  section right above _Where everything lives_, and a third gap in the verification paragraph that
  says the proven figure is an upper bound. The generator imports the ledger parser from
  `scripts/check-found-issues.mjs` rather than growing a second one.
- **A `removed` entry was reported as a broken target.** `port-status` checked every path token in
  every `entries` target, including the r1629 area-census row whose target cell is the prose that
  explains the deletion — so the single source of truth carried a permanent "missing target" warning.
  `removed` rows are now skipped (they exist to record a deletion).

The ledger's own claim was corrected where a P2 disproved it: `core/MoviePlayer.cpp` (the host never
runs the ported law, W17-S1-01), `core/Streams/FileCache.cpp` (W17-S1-03), `plugins/AREImporter/AREImporter.cpp`
(the IWD2 alt-point write-back, W17-S2-01) and `core/Spell.cpp` (the spellfocus/spldurat seams,
W17-S4-02) drop from `verified` back to `ported`, each with the row in its `notes`; `port:files`
regenerates their "Readiness:" headers from that status. `plugins/GUIScript/GUIScript.cpp` keeps
`done` on purpose — its kind is `replaced` (the Python GUI is replaced, not ported), so its status is
a disposition, not a verification claim; the P2 in its JS counterpart rides the queue instead. The
pending queue grows from 11 to **19** contracts: eight P2 items, one per fixable family
(`wave17-default-ticks`, `-efftext-feedback`, `-effectref-names`, `-python-bridge-bags`,
`-guiscript-stale-refusals`, `-spell-focus-duration`, `-iwd2-altpoint`, `-movie-host`). The structural
coverage figure does **not** move (93.7%): the audit found no missing file, method or registry entry,
so nothing became structurally unported — what changed is what may be called faithful.

Two instruments changed with it. The ledger guard (`scripts/check-found-issues.mjs`) only recognised
`^[A-Z]{2,4}-\d+$`, so all 45 wave-16 and 52 wave-17 rows were invisible to it — a row could carry
any status, including a contradiction, and the count never moved; wave ids are parsed now and pinned
by a test that builds a self-contradicting wave row. And `Actor.checkOnDeath`'s marker drops out of
the tier population entirely (968 verified / 1 reviewed): its r1553 pin never covered the
`${scriptName}_DEAD` limb upstream guards at `Actor.cpp:5867–5876` (W17-S3-01), and neither "verified"
nor "reviewed against upstream" is true of a body an audit has just disproved. The ratchet baseline
(`docs/engine/verification-baseline.json`) is lowered deliberately with it — the only sanctioned way
to move it down — and `check-test-pins`/`verify-status --strict` stay green on the new numbers.

## 2026-12-08 — wave 17's first fix round: a table nobody passed, a value nobody read, four names nobody defined

Six of the thirteen open P2 rows were silent — no log, no failing test, no stale cite, and every
generated percentage called the subsystem verified. They share one shape: a correct mechanism whose
supplier was missing in a way nothing checks.

`Globals::Init` (EffectQueue.cpp:65–123) loads `efftext` itself and stamps each bound opcode's Strref
from it. The port implemented that half exactly — `OpcodeRegistry.init` takes the table,
`lookupEffText` scans the rows — and boot called `init(effectsIds, { hasFeature })`. So every
EffectDesc kept `ieStrRef.INVALID` from `makeEffectDesc`, `applyEffect`'s feedback limb
(EffectQueue.js:1247) hit `DisplayMessage.cpp:345`'s INVALID early-return, and the "effect applied"
line never printed for any opcode on any game. boot now passes `gameData.loadTable("efftext", true)`
— the oracle's own `gamedata->LoadTable` — and logs a marked warning when the file is absent, where
upstream is silent. Against real BG2:EE the five live rows resolve: 13 → 14026 "Death", 25 → 14017
"Poison", 39 → 20438 "Unconscious", 68 → 14065 "Unsummoned", 134 → 14127 "Petrification".

The tick seam was a type mismatch rather than a missing link. boot supplies
`defaultTicksPerSec: timeStruct.defaultTicksPerSec` — the **number** 15, as `core->Time` holds it —
and ten handler sites in the two opcode plugins called it as a function. With the real builder ctx
`convertTiming`, `Overlay` and `AreaEffect` threw `TypeError`, and `EffectQueue.applyEffect` has no
try/catch, so a PST Overlay effect took the whole apply down. Upstream reads the field as a value
everywhere (PSTOpcodes.cpp:738, IWDOpcodes.cpp:2447), so the sites read it and the two plugin fallback
ctxs carry the number. **The pins were part of the bug**: `batch57-pstopcodes.test.js:342` and
`batch58-iwdopcodes.test.js:775,791` supplied `() => 15`, a fixture that agreed with the code instead
of with boot — the same lesson as effectqueue.test.js:372, which had already recorded that this seam
is a number. They now supply `15`.

Four effect-reference **strings** resolved to `-2`: PST's `fx_overlay` asked for
`"ArmorClassModifier"` where the oracle's ref is `"ACVsDamageTypeModifier"` (PSTOpcodes.cpp:688) at
five sites — four PST shield spells lost their AC limb and logged an ERROR per cast — IWD2
`LichTouch` asked for `"HoldCreature"` for `"State:Hold"` (:299), simulacrum for `"LevelDrain"` for
`"LevelDrainModifier"` (FXOpcodes.cpp:826) and the DisplayString guard for
`"Protection:DisplayString"` for `"Protection:String"` (:830). A name is not a cite: the registry's
375 rows are the only vocabulary, so `wave17-effectrefs.test.js` diffs every literal this tree hands
to `resolveEffect`/`createEffect`/`createEffectCopy`/`applyEffectCopy` against them (76 distinct
names, 0 unresolved) and that sweep is the gate the wave asked for.

Pins: `wave17-efftext-wiring.test.js` (6 cases — the row scan, the `#12` commented-row quirk that
`valid_signednumber` rejects, the no-table control, and the real-EE boot),
`wave17-default-ticks.test.js` (Overlay's pain-mirror/guardian-mantle arms bake exactly `25 × 15` and
`75 × 15` ticks, AreaEffect stops throwing, plus a static guard against `defaultTicksPerSec(`), and
`wave17-effectrefs.test.js` (the sweep, the four corrected spellings, and the shield arm's copied
names). The six rows move to `found-issues-archive.md` and the three `wave17-*` contracts are
retired — the queue is 16 items, the ledger 53 open rows.

## 2026-12-08 — wave 17, second fix round: five refusals of ported code, and the four pages that could not open

The wave-17 script-layer auditor's sharpest finding was not a missing port. Five functions logged
"not ported yet" and returned while the module they named sat in the same directory, ported: the
IWD2 racial-enemy picker (`iwd2/Enemy.py`, 289 lines), PST's record sheet (`pst/GUIREC.py`, 1 708
lines — its `openRecordsWindow` was even _imported_ by the refusing file and never called),
`IDLUCommon.Levels`, `CharOverview.PositionCharGenWin` and `GUISPL.OpenSpellBookSpellInfoWindow`.
A refusal is worse than a missing branch: "not ported yet" reads as a deliberate gap, so nothing
downstream treats the step as broken and no generated percentage notices. Every one is now wired,
and their old pins — which asserted the refusal — are re-pinned to assert the target
(`r1987-iwd2-kit.test.js`, `r2037-pst-floatmenu.test.js`).

`LUNextPress` (`iwd2/GUIREC.js`) and `DoSingleAction` (`pst/FloatMenuWindow.js`) call the ported
functions; `_SetupLevels` reads `IDLUCommon.LEVELS`, the eleven per-class level stats in classes.2da
order, instead of the BG2 triple (`LUCommon.py:160–162`); the IWD2 appearance arm calls the IWD2
frame positioner (`GUIPortraitCommon.py:80–82`); the IWD2 spell right-click builds upstream's faked
`ActionBar` button and opens `GUISPL:3` (`ActionsWindow.py:1192–1199`). One thing the auditor listed
turned out **not** to be needed: nothing dispatches `Enemy` through
`core->GetGUIScriptEngine()->RunFunction` — upstream reaches it with a Python `import` at
`GUIREC.py:1429`, which is a static import here — so the module table is not where this belonged.

Fixing the records press exposed the round's real bug, and the reason two "ported" PST pages were
unreachable in the first place. `GUICommonWindows.CreateTopWinLoader` returns a _closure_
(`GUICommonWindows.py:176–229`): every `Open*Window = CreateTopWinLoader(...)` binding upstream
creates **is** that closure, so calling `OpenRecordsWindow()` builds and shows the page. Forty-two of
the port's forty-five call sites end in `)(button)`; PST's four did not, so `OpenRecordsWindow()` and
`OpenOptionsWindow()` answered a function object, the caller discarded it, and the record sheet and
options page could never open — silently, because nothing threw. All four now invoke the loader with
upstream's optional button, and the census that reads the tree with a paren matcher is the guard
(`census: every CreateTopWinLoader call site invokes the closure it is handed`, mutation-checked by
reverting one `)(btn)`).

`profsColumnOf` (`LUProfsSelection.js`) had the same "right answer, wrong gate" shape: upstream loads
`clasweap.2da` for IWD1/BG1 only and then uses the class's **row ordinal** as the weapprof column
(`LUProfsSelection.py:167–173,231–232`). The port gated on the table _existing in the game data_, so
a BG2:EE install carrying one took the pre-IWD2 branch and a kitted PC lost its kit proficiency
column. The gate is now the game check, the column is the row, and `profsColumnOf` is exported so the
five-case pin can name both games and the no-table fallback.

Two censuses ride along in `wave17-stale-refusals.test.js`: the loader-invocation shape, and a
shrink-only allowlist of the eight `not ported` strings left in `GUIScripts/**` — every one names a
target that genuinely has no port (BG1/IWD1's chargen heritage and one service seam). A new refusal
fails the test; so does deleting one of the eight without removing its allowlist row.

Rows moved to `found-issues-archive.md`: S6-02, S6-11, S6-12, S6-13, S6-14, S6-15 and the new
S6-20 (the PST loaders). The `wave17-guiscript-stale-refusals` contract is retired — the queue is 15
items (1 P0 · 3 P1 · 6 P2 · 5 P3), the ledger 47 open rows.

## 2026-12-08 — wave 17, third fix round: the PST maze's Python table calls

`GW_Maze.py`'s authored path (`LoadMazeFrom2da`) is the only consumer of `easymaze.2da`, and the port
had written it against **Python's** table API: `GetValue`/`GetRowCount`/`GetRowName` on a
`core/Table.js` instance, whose methods carry the C++ spellings (`queryField*`, `getRowCount`,
`getRowName`). A `TypeError`, not a silent miss: `EF_CREATEMAZE` → `Maze.CreateMaze` takes that branch
whenever `EnginInMaze` is set (Interface.cpp:783–786), so a table-driven maze could never load. The
whole-tree sweep the auditor asked for found the file alone.

One cell needed the oracle to read right. `GetValue (-1, -1)` is not an error: `TableMgr::index_t` is
unsigned, so -1 fails `QueryField`'s bounds test and the call answers the 2DA's **DEFAULT** cell
(2DAImporter.cpp:102–108), which GUIScript's binding returns as a number when it parses
(GUIScript.cpp:639–677). `easymaze` keeps the maze dimension there, so `queryFieldSigned(-1, -1)` is
the size, and the row reads are `queryFieldSigned(rowName, col)` — the numeric arm of the same binding.
`wave17-maze-table-api.test.js` drives an easymaze-shaped table through the real `core/Table` and pins
the setup call, the twelve cell writes, the trap census (a `TRAPTYPE` of -1 does not count, 0 does) and
the special-room block; a source guard keeps the Python spellings out.

Ledger: 46 open rows, archive 350 (312 fixed). No contract retires — `wave17-maze`'s siblings (the
bridge bags, `spellfocus`/`spldurat`, IWD2's `altPoint`, the movie host) are still open.

## 2026-12-08 — wave 17, fourth fix round: the SpellTables statics

`Spell::GetEffectBlock` reads three things from `SpellTables::Get()` (Spell.cpp:28–68): the `splfocus`
matrix that turns a spell-school stat into a save bonus (:163–182), the PST state-flags latch that
enables `AdjustPSTDurations` (:140–160), and the `spldurat` row that override reads. The port had
modelled all three as **injected services** — the faithful shape for a platform-free engine — but no
call site supplied `spellfocus` or `spldurat`, and the per-actor bag the casting path spreads had no
`pstflags` either. So the PST duration/onset override and IWD2's spell-school save bonus were
unreachable, each silently behind a `?? false` / `[]` default, while the record called `Spell.cpp`
verified. That is the "DEAD seam" family again, one layer deeper than the efftext row: there the table
was never passed, here the _derived_ statics were never built.

`buildSpellTables` (core/Spell.js) is the C++ constructor: the `Damage` EffectRef, the
`PST_STATE_FLAGS` feature, and the `splfocus` matrix built once from `gamedata->LoadTable("splfocus",
true)`; `spldurat` stays a per-call row lookup, exactly where upstream loads it. Both loads are
upstream's _silent_ variant, so their misses log at debug level rather than warning on every BG2:EE
boot (which has no such tables) — rule 12 kept, without a new line in the known-log census.

boot builds it once right after `GameData` and spreads the three seams into `fxServices` (the bag the
projectile and opcode callers spread), `actorServices` (the cfb path's `this.services`) and the
opcode-plugin ctx key list (so the two IWD2 handlers' own default bag carries them too).

The pin found a second, smaller divergence in the same function: `addSpellFocusBonus` switched on
`caster.Modified[stat]`, and a sparse stand-in read `undefined`, which falls into upstream's `default`
arm (val2) instead of `case 0` (nothing). `Modified` is a stat-indexed array in C++, so the read is now
`?? 0`; `spell.test.js` had pinned the wrong reading and now pins all three arms. **The pins were part
of the bug** for the third round running.

Contract `wave17-spell-focus-duration` retired — queue 15 → 14 (1 P0 · 3 P1 · 5 P2 · 5 P3); ledger 45
open rows, archive 351 (313 fixed).

## 2026-12-08 — wave 17, fifth fix round: one bag for the scripts' `GemRB` and a binding's `gs`

GUIScript.cpp installs its method table on the very object it hands the scripts, so upstream's `gs`
and the scripts' `GemRB` are one dictionary: `GemRB.UseItem` reads `gs->gameControl`
(GUIScript.cpp:11194–11279) and calls straight through it. The port had split the `core`/`displaymsg`
seams across two objects — `guiScriptSvc()` for the scripts, `guiScript` for the plugin's module
services — and the facade was missing seven of them (`gameControl`, `itemTypes`, `generateAction`,
`setCurrentContainer`, `getPlt`, `getPalette256`, `getTranslucentShadows`). `svc.UseItem(...)` from
`InventoryCommon.js`'s quick-item press therefore threw `Cannot read properties of undefined` on a
default BG2 path. The 278-name surface census could not see it: the _names_ are all installed, and only
the bag they read from was incomplete — a census of names cannot prove a bag is whole.

boot now builds one `scriptCoreSeams` object and spreads it into both bags, and `guiScript`'s
duplicate copies are deleted, so there is one canonical home per seam. The pin is a real-BG2:EE boot
(`wave17-guiscript-bag.test.js`): the seven types on the facade, `gs.gameControl.setupItemUse` and
`tryToCast` — the exact dereference that threw — and the upstream (non-camel) binding names.

Contract `wave17-python-bridge-bags` retired — queue 14 → 13 (1 P0 · 3 P1 · 4 P2 · 5 P3); ledger 44
open rows, archive 352 (314 fixed). Remaining P2s: the movie host (rule-13 decision to delete the
`<video>` stand-in) and IWD2's `AlternatePoint` write-back.

## 2026-12-08 — wave 17, sixth fix round: the IWD2 `AlternatePoint` goes back out

`GetInfoPoint` reads the IWD2 info-point tail's two `AlternatePoint` dwords only for games that set
`IWD2_SCRIPTNAME` (AREImporter.cpp:592–600) and `PutInfoPoint` writes them under the same check
(:2150–2153: two dwords and 28 reserved bytes, where every other game writes a 36-byte fill). The
port had both halves of the _format_ — the reader decoded it into the record and `InfoPoint.fromARE`
stored it on the actor — and neither half of the _wire_: `exportArea`'s record dropped `ip.AltPoint`,
and nothing ever set the writer's `hasIwd2Scriptname`, so an IWD2 area change or save wrote `0,0` over
every info point's alternate target. That is the same shape as the efftext row: the mechanism is
faithful and the supplier is missing, so nothing fails loudly.

Both halves are wired now — the record carries `altPoint: point(ip.AltPoint)` and the area carries
`hasIwd2Scriptname: hasFeature(GFFlags.IWD2_SCRIPTNAME)`, the exact feature the reader already used to
decide where the two dwords sit. The pin drives the file format rather than the record shape: one info
point through `serializeAre` and `parseAre` round-trips `{x:7,y:9}` on the IWD2 layout, and the other
layout's 36-byte fill reads no alt point at all.

Contract `wave17-iwd2-altpoint` retired — queue 13 → 12 (1 P0 · 3 P1 · 3 P2 · 5 P3); ledger 43 open
rows, archive 353 (315 fixed). The last open wave-17 P2 is the host movie leak (S1-01), which is a
rule-13 decision plus host work rather than an engine seam.

## 2026-12-08 — wave 17, seventh fix round: `PlayingMovie()` answers with the playing movie

`Interface::PlayingMovie` is `moviePlayer->IsPlaying()` (Interface.cpp:4278–4282) over the
`Interface.h:358` member, and the SDL driver's cutscene gate reads it through
`core->GetMoviePlayer()` (SDLVideo.cpp:135) to let the skip key through while a movie runs.
The port had the whole law — `MoviePlayer`'s state machine, `MoviePlayerControls`,
`IESubtitles` — and **no member and no supplier**: the web host answered
`getMoviePlayer: () => null` while installing its own `<video>` element, so `PlayingMovie()` was
false for the entire movie and `blocksEvents` swallowed every key. Two implementations, the
engine's invisible (rule 13).

Three parts, all now on the engine's own path:

1. **The member.** `core/Interface.js` carries `currentMoviePlayer` again (:3889) with
   `getMoviePlayer()` / `isPlayingMovie()` (:3892/:3897), set before `play()` and cleared when
   the sync value, the promise or the error path settles (:4035–4046). `boot` re-exports both
   (:7797–7798) and the host answers with them (`apps/game/main.js:1242`) instead of `null`.
2. **The player is the ported class.** The browser's decoder is the `<video>` element — the
   codec seam, libVLC's counterpart, exactly as `VLCPlayer` models libvlc as a platform backend
   — so `BrowserMoviePlayer extends MoviePlayer` (`platform-web/src/video.js:95`) rather than a
   bare `{ play }`. Inherited: `isPlaying` across playback (MoviePlayer.cpp:68),
   `isPlayingNow()` (:36–39), `SetSubtitles`/`EnableSubtitles`; `Stop()` (:96–101, used by
   `Interface::StopMovie` :1994) aborts the element and still counts as a played movie (:2244).
3. **The controls law is on the element's events**: `'s'` toggles subtitles, any other key or a
   press on the picture stops the movie (MoviePlayer.cpp:128–141, MoviePlayer.h:116–120) — the
   host's old Escape-only listener was a stand-in for exactly this.

Recorded deviation, not claimed: subtitle **rasterisation** still has no web path (the base class
draws through the video seam's pushed buffers; the element paints its own pixels), so `'s'`
toggles state that no web painter reads yet. `decisions.md` records it here instead of the pin
pretending otherwise.

Contract `wave17-movie-host` retired — queue 12 → 11 (1 P0 · 3 P1 · 2 P2 · 5 P3); ledger 42 open
rows, archive 354 (316 fixed). No `wave17-*` contract remains, and the last open wave-17 P2 is
closed: 35 P3 rows are the tail.

## 2026-12-08 — the oracle's own suite is opt-in and narrow; its maintenance model is recorded, not inherited

The round's question was whether GemRB ships unit tests, and behind it whether upstream's
tests can carry any of our verification weight. They cannot — and the dig is written down so it
is not repeated (rule 10): [`gemrb-test-suite-audit.md`](gemrb-test-suite-audit.md).

What the checkout actually says. `USE_TESTS` is `OFF` by default (`CMakeLists.txt:64`), so a
default build compiles none of it; `CMakeLists.txt:122–128` finds GoogleTest and enables CTest
only when a builder opts in, and CONTRIBUTING.md:152 states the consequence in their own words.
The suite is 20 files / 7,430 lines / 233 case declarations (164 `TEST`, 31 `TEST_F`,
38 `TEST_P`) against 172,471 lines of `core` + `plugins` — pathfinding, strings, the VFS, five
importers, the bucket queue, palettes and one audio ring buffer. `Actor`, combat,
`FXOpcodes`, `GameScript`, `WindowManager`, controls and fonts have nothing. Every test file
carries a 2023–2026 copyright year while 174 of 308 `core` files still carry 2003: the suite is
a late retrofit, not what carried the project. Two rough edges worth remembering before
trusting a green run: `Test_SaveGame.cpp:6` compiles itself out on Apple/Windows and OpenGL
builds under a `// FIXME`, and the genuinely valuable piece — `LiveGameFixture.h`, a headless
`Interface` on the demo — is used by one test file.

What carried it instead, recorded with the respect it deserves: the original games in the
hands of players who know them. CONTRIBUTING.md:37 makes "_try playing a game with GemRB and
make note of any bugs_" the first suggested task, and :78 names the method — "_power users
tested features in great detail, comparing the original with GemRB behaviour_". Around that:
47 plugin seams so a format change cannot break a sibling, `unhardcoded/` + 2DA tables so many
rule fixes are data edits, user-editable and hot-reloadable GUIScripts/BCS, warnings-as-errors
(`CMakeLists.txt:66`) with `SANITIZE` (`:56`) and valgrind helpers, a "each commit should
compile and run" ladder (:170), 382 open `FIXME`/`TODO`/`XXX` markers as the to-do list, and a
CI whose real end-to-end step boots `gemrb/tests/minimal` under `GameType=test` — whose
`GUIScripts/test/Start.py` `OnLoad()` is `GemRB.Quit()`.

The decision this round is documentation, not policy. Rule 8 already says the pin is ours;
what was missing was the _why_, in a form later rounds cannot re-litigate.

1. **`docs/engine/gemrb-test-suite-audit.md`** — the audit: coverage table, wiring, file dates,
   the maintenance mechanisms with cites, the costs stated without blame, and a reproduce block.
2. **`reference-sources.md`** gains the operative line: a green upstream test says nothing about
   the ported JavaScript; only a pin of our own does.
3. **README** gains the preservation argument the finding makes — _why not just keep the C++
   alive?_ — because the model depends on a pool of players that cannot be inherited by a new
   engine, and the safety net therefore has to be part of the artifact.

Recorded position, for the tone as much as the content: this is not a finding against GemRB's
maintainers, who built 172k lines of working engine on volunteer time and no budget, and whose
suite is a substantial late addition on top of it. Their model was _right_ for a project whose
oracle is a game the players already own and can compare frame by frame. It simply does not
transfer: we inherit the C++ and its bug surface, not the crowd that found those bugs, so the
net has to be constructed deliberately (2,321 test files, the memory guard, the mechanical
checkers). Recording this is how the next contributor understands why this repo is test-heavy
and why a green upstream run is not evidence of anything here.

The argument the README leads with is the owner's framing, and the reason the tone matters:
preservation here means the game must be maintainable by people who cannot be assumed to read
172k lines of C++ — the cohort that can is small, aging and shrinking, and it will not be the
cohort around in 2045. When the last developer who knows how the Infinity Engine is _supposed_
to feel has moved on, the pins are what remember the law on their behalf. That is the whole
case for "rewrite in modern tech": not speed, not elegance, but a successor who can change one
behaviour, run `npm test`, and learn in seconds whether anything else moved.

The owner sharpened the argument once more, and it belongs here because it changes the scheduling
of the whole port: **the oracle expires too.** Tier 1 — the original executables on the hardware
and OSes of 2000, in front of someone who remembers how the game felt — loses a leg at a time:
32-bit support, period GPUs and software renderers, then the people. GemRB is a derived reading of
it, and a re-release cannot settle a classic-vs-EE disagreement. So the questions only tier 1 can
answer are a **depleting budget**, and the capture duty is now written down operationally in
`reference-sources.md` ("The oracle is a depleting asset"): a settled question becomes a pin
literal plus a spec line in the same session, the observed value outranks the derived formula
where they differ, and the record says which tier it came from. The audit doc carries the
three-tier table, and the honest note that this checkout can consult tier 1 not at all: it holds a
real BG2:EE install (a re-release, which cannot settle a classic question) and the GPL demo, so
our real-data contact is EE files through our own engine plus the demo.

Also corrected while there: `reference-sources.md` still pointed at `packages/core/test/`,
deleted with `@grb/core` — now `packages/engine/test/`.

## 2026-12-08 — wave 17, eighth fix round: the save gate, the cache path, a bounded TLK memo

Three P3 rows with one shape: the upstream mechanism is ported, and the value that makes it run
never arrives.

1. **`WriteGame`'s size gate** (W17-S1-02). Upstream sizes the GAM through the importer
   (`GetStoredFileSize`, GAMImporter.cpp:568–677) _before_ creating the stream and refuses a
   non-positive answer (Interface.cpp:3821–3827, :3838–3841). The port asked
   `services.getStoredFileSize?.(game) ?? 1` — no caller supplied it, and the `1` made the gate
   unreachable — and it created the stream first, so a refusal left an empty `.gam` behind. The
   gate now runs first; `gamStoredFileSize` (GAMImporter.js) is the canonical importer answer
   (“the bytes `putGame` would write, or -1 for a layout the writer does not emit”), so the seam
   only exists for an injected importer.
2. **`CachePath`** (W17-S1-03). `path_t CachePath = "./Cache2"` (InterfaceConfig.h:48), read from
   the config (Interface.cpp:281); the port hard-coded `"Cache"` in `FileCache.js`, so neither
   upstream's default nor a host's value reached an entry. It is now an `export let` +
   `setCachePath()` fed from `config.CachePath` in boot; an empty value is refused and logged
   rather than writing entries under a bare separator.
3. **The `dialog.tlk` memo** (W17-S1-05, rule 21). Four unbounded `Map`s keyed by a
   caller-supplied strref, while the same file bounds its resource memos at 512. Upstream caches
   nothing (TLKImporter.cpp:381–447), so the memo is ours to bound: 4096 entries per map, oldest
   evicted and re-read on its next use, with `cacheSizes()` exposing the sizes so the bound is
   pin-able.

Tests: `gam-write.test.js` grew the two refusal shapes and the size-is-the-written-bytes pin;
`area-swapout.test.js` pins `CachePath`'s default/host value/empty refusal; the new
`wave17-tlk-memo-bound.test.js` pins the eviction and the re-read. The cache prefix change rippled
through every test that had hard-coded `"Cache/…"` — those now use the `CachePath` binding, which
is what a test should pin.

Ledger 39 open rows, archive 357 (319 fixed); 32 wave-17 rows are still open, all P3.

## 2026-12-08 — wave 17, ninth fix round: a drag that is not a drop, a detach upstream never had

- **W17-S5-03 (closeWindow).** `WindowManager::CloseWindow` nulls `trackingWin` and nothing else
  (WindowManager.cpp:281–283). The port routed that through its lost-capture helper
  (`cancelPointerTracking` → `Window.#endDrag` → `DragOp.dispose`), so `CompleteDragOperation` —
  a drop — ran when a window closed mid-drag. `closeWindow` now assigns `trackingWin = null`
  exactly like upstream; the helper stays as the host lost-capture addition it was written as.
- **W17-S5-04 (SetScrollbar).** Upstream dereferences the bar on its first line
  (TextArea.cpp:652–654) and models no detach. The port had an early return, a previous-area
  detach (`setScrollbar(null)` recursion over its own back-pointer) and a callback into the
  previous bar. All three are gone; a null bar is a logged refusal (rule 12) and the template
  restore is `SetVScroll(null)`'s sole property (ScrollView.cpp:111–146), which is where the pin
  now points. The `ScrollBar.textarea` back-pointer stays as a reference only — nothing acts on
  it — because the real-data pins read the area↔bar link through it.
- **W17-S6-05 (restParty cite).** The comment had regressed to a self-overlapping `5566–5570,
5565–5570` that named neither `RestParty` (:5520–5527) nor `RestPartyEx` (:5529–5537); it now
  cites all three functions it ports.

Ledger 36 open rows, archive 360 (322 fixed); 29 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, tenth fix round: the invented deadline, two cites, one window id

- **W17-S6-04 (`displaystringwait`).** Upstream's second tick compares `GameTime` against
  `int2Parameter`, where the first tick stored `gt + (target.GetWait() || round_size)`
  (Actions.cpp:1770–1774, 1777–1781). The port stored a start tick in `int1Parameter` and preferred
  `sender.GetWait()` on the second tick — a deadline upstream never reads, divergent whenever the
  target is not the sender. Both are gone; `int1Parameter` is untouched now.
- **W17-S6-06 / W17-S6-07 (cites).** The GUILOAD comment's bare `:355–359` (attributed to
  GUILOAD.py, 217 lines) is `Interface.cpp:852–854`, the `QF_ENTERGAME` → `CloseAllWindows` block;
  `SkillsHide` cites `LUSkillsSelection.py:435–445`, the file's last function. The bare-cite ratchet
  is lowered 32 → 30 in the same commit, per the script's own instruction.
- **W17-S6-08 (`OpenItemAmountWindow`).** GUISTORE.py:1302–1310 picks the amount window by game
  type — 20 for IWD1/IWD2, 16 for BG2/EE, nothing for the rest — where the port always loaded
  `GUISTORE:16`. Now the id follows the game type and the unsupported families are refused with a
  log (rule 12).

Ledger 32 open rows, archive 364 (325 fixed); 25 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, eleventh fix round: the S2 spine — one gate, one writer offset, five records

- **W17-S2-03 (`UseAsLibrary`).** `TileMap::CleanupContainer` keeps an emptied pile in library mode
  (TileMap.cpp:228). The port's method already read `services.useAsLibrary`, but `boot.js` built
  the tile map as `new TileMap({})`, so the parsed `config.UseAsLibrary` never arrived and a library
  area deleted the pile. boot passes it now (through the ctor's `services` bag — the first attempt
  put it at the top level, which the pin caught).
- **W17-S2-05 (WMP header offset).** `PutWorldMap` hard-coded `16` and derived the area-entry table
  from it. Upstream writes the `WorldMapsOffset1/2` words `Open()` memorised
  (WMPImporter.cpp:230–244) and computes `AreaEntriesOffset = WorldMapsOffset + count * 184`
  (:323). `parseWmp` keeps both words, `buildWorldMapArray` carries them (a port addition: the
  importer's members have no other home here) and `putMap` takes the offset; a map array built
  without a parsed file logs the fallback to 16.
- **Five records** (S2-02, S2-04, S2-06, S2-07, S2-08): the AREImporter round number is r1766
  (`git log -S`), `Map::UpdateScripts` emits the backoff-expiry `LogDebugPathfinder` line
  (Map.cpp:530–537), `readSpawnGroups`' guard is labelled as the deviation it is (Map.cpp:56–84),
  the AreaAnimation cites carry the file name on both sides (dropping the bare-cite ratchet 30 → 29),
  and the AreaView header describes the night/water code the same file contains.

The comment rows are pinned by reading the source — the comment is the artefact — and the two code
rows functionally: `batch66-tilemap.test.js` (pile kept in library mode) and
`wave17-s2-guards.test.js` (a synthetic WMP with offset 40 round-trips the header word and the
derived table offset).

Ledger 25 open rows, archive 371 (332 fixed); 18 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, twelfth fix round: the S3 stats, the item refcounts, and a parse that bound what GemRB skips

- **Death-variable guard (S3-01).** `checkOnDeath`'s `${scriptName}_DEAD` global was the third and
  last site that built an `ieVariable` key without the 32-character buffer (CString.h:156–165) and
  without upstream's `ERROR` (Actor.cpp:5871). All three now go through one `deathVariable(text,
name, suffix)` helper on `Actor` — `incrementDeathVariable`, the resurrect `deathVarOf`, and
  `checkOnDeath` — so the truncation and its log cannot drift apart again. Port shape, not
  behaviour: the C++ uses the `ieVariable` type at each site; JS has no fixed-size string, so the
  helper is where the type's contract lives.
- **Stat sources on the level-up path (S3-02, S3-03).** The racial saving-throw column reads
  `getBase(IE_CON)` (LUCommon.py:207 — the port's _other_ copy already did), and `setupHP` adds the
  new hit points to the **modified** current HP (`getStat(IE_HITPOINTS)`) while storing the sum as
  base; `MAXHITPOINTS` stays base, as upstream (LUCommon.py:455–456). Both were reachable on every
  BG2 level-up: an item-boosted CON moved the save column, and a wounded character gained hit
  points off the base value.
- **IDS split (S4-03) — the decision the row asked for: match upstream.** `IDSImporter::Open`
  splits with `Explode<std::string, std::string>(line, ' ', 1)` (IDSImporter.cpp:26–29), one
  literal space. GemRB's own vendored `unhardcoded/{iwd2,pst}/effects.ids` are tab-separated, so
  upstream binds **none** of their 370 / 215 rows. The port had been splitting on any whitespace
  and thereby binding them. Two ways to read that: a GemRB data bug to fix, or the oracle to copy.
  Rule 1/11 decides it — the reader mirrors the C++, so `parseIds` now uses `indexOf(" ")` and skips
  a tab row. The consequence (IWD2/PST effect symbols do not resolve through this reader) is
  upstream's own behaviour, and is recorded here rather than patched away; if GemRB changes the
  separator, the port follows then.
- **Item refcounts (S4-04).** Every `GetItemPointer`/`GetItem` read upstream is paired with
  `gamedata->FreeItem(itm, resref, false)`; without the pair the RCCache refcount only rises and
  `FreeItem(…, true)` — the sole eviction path — can never reach zero. Eight of nine
  `#getItemPointer` callers skipped it, and the in-code note had rationalised that as "the engine
  cache owns the lifetime". The note is gone; a private `#releaseItem(ptr)` now does the pair and
  every read site releases before it returns, `continue`s or falls out of its loop: `GetShieldItemType`,
  `GetArmorItemType`, `GetEquipExclusion`, `FindRangedProjectile`, `FindSlotRangedWeapon`,
  `FindTypedRangedWeapon`, `AddSlotEffects`, `CanEquipRanged`, `EquipBestWeapon`, `GetEquipmentInfo`,
  `UpdateWeaponAnimation`, plus `CountItems`/`HasItem`'s direct reads. Two are marked port additions
  because upstream itself returns early and leaks there (the cursed paths in `CanEquipRanged`
  :1774–1777 and `EquipBestWeapon` :1807, and the BOW `continue` at :1811). The seven remaining
  direct reads (`depleteItem`, `equipItem`, `getEquippedExtHeader`, `cacheWeaponInfo`,
  `chargeAllItems`, `providesCriticalAversion`, `enforceUsability`) are filed as **W17-S4-12**
  instead of being folded into this round.
- **Cites (S3-04).** `DLGImporter.cpp:26–30` (the v1.0/v1.0.4 quirk) and `:222–257`
  (`GetActionLength`) replace `:100–110` / `:222–264`; `DialogHandler.cpp:168` replaces `:167` — the
  comment line above the call.

Pins: `wave17-s3-stats.test.js` (truncation + log + call-site; the base-CON save fixture; the cite
assertions), `r1641-levelup-hp.test.js` (modified-HP sum, base max), `ids-decode.test.js` (tab row
bind nothing, space row binds), `r2190-inventory-item-refcounts.test.js` (GetItem/FreeItem counts
balance per public entry point, every release `free = false`). Also de-flaked a pre-existing
`batch79-casting-helpers.test.js` assertion that capped `Timers.nextComment` at 350 while the
constructor rolls `100 + RAND(0, 350)`.

Ledger 13 open rows, archive 377; 7 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, thirteenth fix round: two store indicators that could not answer, and a quirk put back

- **The backpack icon (S6-16).** `GetSlots(pc, SLOT_INVENTORY)` already returns only _filled_
  slots, so `slots.every(([, entry]) => entry)` was true whenever the list existed at all and the
  icon read PRESSED for an empty backpack. Upstream asks for the **empty** ones and shades the
  icon when there are none (`GUISTORE.py:1236–1243`); the port had the expression 30 lines up in
  the steal pane (`freeSlots()`), so the shopping pane now uses it too.
- **The steal row (S6-17) — a re-quirk, on purpose.** Each `SWLBTN` binds `LeftIndex` to its row
  (`:568–569`); `SelectSteal` computes the absolute `btn.Value + LeftTopIndex` for its own
  `SHOP_SELECT` call and never writes it back (`:1041–1042`); `StealPressed` then feeds the raw
  variable to `ChangeStoreItem` (`:1584–1592`). After scrolling, GemRB therefore steals whatever
  sits at the _row_ index — a bug. The port had been passing the absolute index (the obvious
  intent) and so deviated silently. Rules 11/13 settle which one to ship: the oracle's behaviour,
  with the deviation candidate recorded here. The pane now keeps `selectedRow` beside `selected`:
  the highlight (and the `SHOP_SELECT` marking) stays on the absolute entry, the theft uses the
  row.
- **The dead `*` guard (S6-03).** `Number(cell) || 0` ran first, so `"*"` became 0 and every
  non-caster class in the IWD2 record sheet read `IE_HITPOINTS` on every redraw. The guard now
  tests the raw cell (`GUIREC.py:146–148`), and the stat index is derived only after it.
- **S6-19 disproven.** The `nextPress` doc block no longer claims the spells window is unported;
  r2179 rewrote it to name `iwd2/Spells.py` and its dispatcher. The row was filed against a
  pre-r2179 snapshot.

Pins: `wave17-s6-store.test.js` (full/partial/empty backpack icon states; a scrolled page stealing
row 2 rather than store item 6, with the highlight still on the absolute row; a full backpack
disabling the button) and a new `W17-S6-03` arm in `r1979-iwd2-guirec-core.test.js` (a levelled
`*`-casting class is dropped before any `getPlayerStat`, the numeric cell is still read).

Ledger 9 open rows; 8 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, fourteenth fix round: the console's symbol format, and a seam no boot supplied

- **`printFunction` (S6-09) — the port had the fmt semantics backwards.** `AppendFormat("{} {:*^{}}",
value, str, len)` with `len = str.find_first_of('(')` centres a field _narrower_ than its text,
  and a narrow fmt field does not truncate — it only pads a shorter string, which cannot happen here
  because the `(` sits at `len`. So both branches print the symbol whole, and the port's
  `slice(0, paren)` was inventing a truncation upstream never performs. The three call sites also
  differ in which half they format: triggers print `poi->Name` (the registered link, :1404), actions
  and objects print the new IDS name (:1464, :1521). And the `else if (InDebugMode(…))` synonym
  limb — "{} is a synonym of {}" at DEBUG — was missing, so a second name resolving to an
  already-registered id was silent. All three are now mirrored; the process-wide
  `setDebugMode`/`inDebugMode` pair gates the debug line exactly as `DebugMode::ACTIONS`/`TRIGGERS`
  does. Real-data consequences are visible: stock BG2:EE's four unbindable rows now print
  `followpath()`, `leaveareaname(o:target*)`, `applyspellpointres(p:target*,s:spellname*)` — the
  expectations in `r2065-script-bindings-census.test.js` and `ee-real-data.test.js` were updated to
  that upstream text.
- **The `readTextFile` seam (S6-10) — provided, not just documented.** `GameCheck.HasMod` reads
  `weidu.log` through `svc.readTextFile`; nothing in a production boot supplied it, so mod
  detection always answered "no" and `GetWindowPack`'s widescreen branch was unreachable. Python's
  `open()` blocks, and the engine's JS shape of a blocking read is the platform filesystem's
  synchronous pair — `openSync`/`readSync`, the same pair `game-sources.js` reads the resource index
  with. Boot's GUI-script facade now wires `createLooseTextReader(filesystem)`: latin-1 decode
  (the decoder the module's own doc names), `null` + a DEBUG line on a missing file, never a throw
  into a GUI script. The helper avoids the substring `FileReader` because
  `scripts/engine-purity.mjs` flags that browser API by name (the first name chosen tripped it —
  a false positive worth knowing about, not worth loosening the gate for). `apps/game/main.js` now
  passes `hasWideScreenMod: hasWideScreenMod(eng.guiScriptSvc())`, so the host asks the engine
  instead of defaulting the answer to false (GUICommon.py:44).

Pins: `script-tables.test.js` (whole-symbol `printFunction`, the trigger-vs-action collision halves,
the debug synonym limb, with the two EE expectations updated) and `wave17-s6-gamecheck.test.js`
(latin-1 read, missing file, a filesystem without `openSync`, a throwing `openSync`, `HasMod` /
`HasWideScreenMod` / `HasTobEx` over a weidu.log with the `[Uninstalled]` marker, plus source
assertions for the boot wiring and the host call).

Ledger 14 open rows (7 of them wave-17), all P3.

## 2026-12-08 — wave 17, fifteenth fix round: the conditional asks the clock, not the parser

`COND_TIMEOFDAY` synthesised a `TimeOfDay(N)` string and pushed it back through
`evaluateString`, i.e. through the script parser and the install's `trigger.ids`. Upstream builds a
`Trigger`, sets `int0Parameter = fx->IsVariable` and calls `GameScript::TimeOfDay(nullptr,
parameters)` (FXOpcodes.cpp:6585–6590); the band law reads that word and nothing else
(Triggers.cpp:3965–3981). The round trip therefore added a dependency on the IDS prototype — a
different spelling or a missing row answered false — while computing what a two-line band check
computes. The opcode now calls a `timeOfDay(which)` seam on its services bag, wired in boot as
`timeOfDay(timeStruct.getHour(game.gameTime), which)`; the string path is gone, and the pin records
the word that reaches the law.

Ledger 13 open rows (6 of them wave-17), all P3.

## 2026-12-08 — wave 17, sixteenth fix round: the donation clamp is upstream's own

`W17-S6-18` was filed as a silent quirk fix in the donation pane. Reading the oracle end to end
shows the opposite: `SetItemAmount` (`GUISTORE.py:668–675`) clamps the +/− arithmetic to `[0, gold]`,
`UpdateStoreDonateWindow` (`:688–698`) clamps the field on every redraw and rewrites its text, and
`DonateGold` (`:1813`) reads `int("0"+Field.QueryText())` and subtracts it **unclamped**. The port
has all three, one for one (`setAmount`, `update`, `donateGold`), so the typed overdraft is honoured
exactly where upstream honours it. The row is disproven, and a pin now holds the quirk down: arm the
button, leave a larger number in the field, press — the full amount leaves the party (40 → −460) and
buys the reputation, while the redraw arm still rewrites the field to the gold.

Ledger 12 open rows (5 of them wave-17), all P3.

## 2026-12-08 — wave 17, seventeenth fix round: the PLT key comes back to the format

`PLTImporter::GetSprite2D` ends by marking the sprite's transparency as a colour key
(`fmt.HasColorKey = true; fmt.ColorKey = green_mask`, PLTImporter.cpp:63–66). The port had folded
that law into the decode loop — a green palette entry was skipped — and left the format bare, which
is the kind of "the mechanism lives nowhere" shape wave 17 keeps finding. The format now carries the
pair (green with alpha `0xff`, i.e. `0x00ff00ff`, because the port's `rgba32Bit` is r,g,b,a while
upstream's masks are b,g,r,a), and the decode loop stays the enforcement.

Keeping the loop is not a shortcut: `ReadRGBA` tests the key only in the branch _after_ the alpha
mask, and the 32-bit pixel word includes the alpha byte, so `pixel == ColorKey` is unreachable
whenever alpha is present — upstream has exactly the same arithmetic (Pixels.cpp:194–201). Both
sides therefore rely on the decoder; the format field is the declaration, the loop is the effect,
and the pin asserts both.

Ledger 11 open rows (4 of them wave-17), all P3.

## 2026-12-08 — wave 17, eighteenth fix round: the follow-up refcounts

The seven direct `svc().getItem` reads that `W17-S4-04` left behind (and filed as `W17-S4-12`) now
release like the rest: `depleteItem`'s weapon probe, `equipItem`'s final, `getEquippedExtHeader`,
both `cacheWeaponInfo` loads (launcher and weapon — the weapon one keeps upstream's own "make sure
we use 'false'" note because `wi.item` retains the pointer), `chargeAllItems`,
`providesCriticalAversion` and `enforceUsability`. Upstream's early-return paths that leak are kept
as they are: the point is to stop the refcount from only rising, not to add releases the oracle does
not perform.

Two traps worth remembering: `equipItem` and `setEquippedSlot` end with the same three lines
(`cacheAllWeaponInfo(); updateWeaponAnimation(); return …`), so a tail-anchored edit lands on the
wrong one — the EE boot caught it immediately with `itm is not defined`; and the launcher release
must sit inside the branch where a launcher exists, since the port's rule-12 path is exactly the
missing-launcher case.

Ledger 10 open rows (3 of them wave-17), all P3.

## 2026-12-08 — wave 17, nineteenth fix round: the effect sounds' argument slots

Seven `playSound` sites in the opcode handlers passed the **Actor** where the services seam takes a
`Point` (`ctx.playSound(ref, pos, preset, channel)`), so the audio layer received an object with no
`x`/`y`; the same sites also dropped the preset and channel upstream states at every call. They now
pass `target?.Pos` with `"spatial"` and the upstream channel word (`hits`, `actions`, `magic`,
`monster`). The three sites that already had the right shape (`:2882`, `:2921`, `:5295`) are untouched.

Ledger 9 open rows (2 of them wave-17), all P3.

## 2026-12-08 — wave 17, twentieth fix round: the GUI-script facade's three missing seams

The ported `GUIScript.js` reads three names off its `gs` facade that `boot.js`'s `scriptCoreSeams`
never supplied: `getCurrentContainer` (`core->GetCurrentContainer`, `GUIScript.cpp` container
bindings), `log` (`Log(INFO, "GUIScript", …)`, `GUIScript.cpp:11238–11245`) and `setEventFlag`
(`GemRB.SetEventFlag`). Eleven call sites had been written `gs.log?.(…)`, `gs.setEventFlag?.(…)` and
`gs.getCurrentContainer?.()`, so a missing name failed silently exactly per rule 13's "guarded read"
trap: the seven refusal traces never printed, the selection repaint never fired, and
`GetContainerItem`/`ChangeContainerItem` always answered "no container".

The seam now supplies all three (`interfaceGetCurrentContainer()` and the module-level
`setEventFlag`, both already imported in `boot.js`) and the guards are deleted — a missing name now
throws instead of hiding. The `guiscript-spellcast` fixture gained a `log: () => {}` for the same
reason.

Ledger 8 open rows (1 of them wave-17 — the 83-cite record sweep), all P3.

## 2026-12-08 — wave 17, last fix round: the named-cite gate can finally see 1–9 lines

`W17-S1-04` was not a cite bug but an **instrument** bug: `check-oracle-cites` accepted a named cite
whenever any line of its range mentioned the name, so a cite displaced 1–9 lines early — the range
still covering the right function or its doc comment — passed, and the gate printed "no stale cites"
over 21 337 cites while 83 named ones were approximate.

The gate now resolves a named cite's **start** against the definition line, with two corrections the
sweep itself proved necessary: a comment that names a function (`// Must precede
Map::UpdateScripts() below`) is not its definition, and a name may legitimately have several
definitions (`#if defined(__arm__)` branches in `BIKPlayer.h`, overloads), so a cite that starts on
any of them is correct. It fails by default (the `--strict-names` spelling is gone), and `--root`
now resolves `<root>/_blobs_/gemrb-master/gemrb` instead of the caller's, so the gate can be pinned
against a throwaway oracle (`scripts/check-oracle-cites.test.js`, three arms).

Then the record: 637 cite lines in 253 files moved onto their definitions. Two traps worth keeping:
a naive `Name(` matcher treats a _prose_ mention in the oracle's own comment as a definition (13
shifts had to be reverted by diffing against `HEAD` and testing the new start line for a comment
marker), and extending a span by the same delta can run past EOF (17 ranges were clamped). The 14
pre-existing name drifts `--strict-names` used to report were re-derived by hand: the GameControl
header getters (152/164/165/168/169), `Interface::AskAndExit` (1988–2007), `RestUntilHealed`
(5566–5570), `Scriptable::SetPos` (398–402), `Game::ReversePCs` (153–159), and `Interface.h:358`,
which is the `moviePlayer` member, not a `GetMoviePlayer` function.

Ledger 0 open rows; wave 17 is closed.

## 2026-12-08 — wave 18 fix round: two importers, two armed traps (W18-S5-05, W18-S5-07)

**W18-S5-05 — the MOS V1 colour key is the format's, not a decoder trick.** Upstream builds the V1
frame format with **amask 0** (`MOSImporter.cpp:167`) and publishes `HasColorKey`/`ColorKey` on it
(`:146–170`); `Pixels::ReadRGBA` then answers `pixel == ColorKey ? 0 : 255` for alpha
(`Video/Pixels.cpp:193–201`). The audit row suggested copying `Col[bp].a` verbatim into the pixels;
that would blank every V1 page on this host, whose renderer reads the RGBA buffer directly (retail
`ar0100.mos` carries 0 in that byte for every entry — measured). The port therefore keeps the
oracle's _arithmetic_ (the whole pixel word, `Col.a` included, against `green_mask`) and publishes the
missing format pair. A faithful follow-up, if the host ever gains a real `ReadRGBA` path, is amask 0
plus a key pass in the host's `textureFor` — recorded here so it is not re-dug.

**W18-S5-07 — the PVRZ dimension refusal is a deliberate, marked deviation.** Upstream logs ERROR on a
negative/overflown dimension and continues (`PVRZImporter.cpp:76–78`); the port throws
`BinaryFormatError`. Continuing here means `0xFFFFFFFF` reaches an allocation or a `RangeError` with
no name, which rule 21 (unbounded loop / OOM) forbids outright. The refusal is therefore kept, marked
with the cite and the row id in code, and pinned (`wave18-s4s5-pvrz-harden.test.js`). Deviation
reason: rule 21 beats a silent upstream continue on adversarial input.

## 2026-12-08 — the 75 GB / 120 GB night: a failing assert was the bomb, and the caps moved inside the process (r2202)

A stale pin (`assert.equal(fallback.textarea, area)`, the field W18-S5-08 removed from `ScrollBar`)
compared `undefined` with a `TextArea`. The assertion failed — correctly — and node then built the
failure report from the operand: `TextArea` → `ScrollView` → `ScrollBar` → `Control`/`View` is a
**cyclic** graph, and a full-depth `util.inspect` of one 20-line TextArea is **16 MB of text**
(measured: 170 ms, +210 MB RSS). Feeding that into the assertion/diff machinery grew the process past
**1.26 GiB in under 250 ms** — synchronously, so no timer can observe it, and
`--max-old-space-size` does not stop it (measured with a 512 MB cap). Two unguarded runs reached
**75 GB** and **120 GB**; the guard killed both instantly when it was used. `gui-scrollview.test.js`
now pins the real link (`fallback.superView === area.scrollview`) and cites
`core/GUI/ScrollBar.h` + `TextArea.cpp:652`.

Prevention, in the order it protects (all measured this round):

1. **`scripts/test-assert-bounds.mjs`** (new, `--import`ed by `npm test`): equality asserts decide
   equality cheaply (`Object.is`/`isDeepStrictEqual`) and, when a failure involves a class instance,
   throw a bounded `AssertionError` carrying short _strings_ — never the live operands. The same
   failing assert now reports 1,082 chars in 1 ms at 48 MB RSS. `scripts/test-assert-bounds.test.js`
   pins it.
2. **`scripts/test-env.mjs`** refuses to start (exit 70) unless `GRB_MEM_GUARDED=1`, which only
   `scripts/mem-guard.mjs` sets (also via `systemd-run --setenv`). A bare `node --test` — the exact
   bypass that produced the 120 GB — can no longer run.
3. **`scripts/test-memory-probe.mjs`** samples in-process RSS every 100 ms and exits 137 at
   `GRB_TEST_MEM_HARD_MB` (default 1280): the defence that travels with the process and covers
   external memory the heap flag ignores (verified: 225 MB ≥ 200 MB ceiling, heap only 5 MB).
4. **`scripts/mem-guard.mjs`** now samples the first time at 60 ms and switches to 40 ms above 60% of
   the ceiling (a synchronous external spin overshot a 400 MiB ceiling to 1.8 GiB at a flat 250 ms
   cadence; adaptive cadence brought that overshoot down, but see the limit below). `npm test` also
   carries `GRB_MEM_GUARD_MAX_MS=2700000` (45 min wall clock) and `--test-timeout=180000`.
5. **`npm test` wall-clock + timeout**: an async hang now fails at 180 s, not at the 6 h default.

The honest limit, recorded so nobody re-tests it: **V8 on Node 26 cannot cap external memory.**
`--max-external-memory` is rejected by node's option parser; `--external-memory-accounted-in-global-limit`
with `--max-old-space-size=256` and with `--max-heap-size=400` were both measured and a typed-array
spin still reached 1.5–1.8 GiB before the external guard killed it. A synchronous loop that allocates
only ArrayBuffers therefore has exactly one defence: the external supervisor (rule 22's wrapper) plus
rule 21's bounded loops. That is why the guard stays mandatory rather than optional.

## 2026-12-08 — wave 19 fix round (r2204): 43 of 46 rows, four kept deviations, one baseline lowered

Wave 19's audit (`audit-parity-wave19-2026-12-08.md`, r2203) filed 46 ledger rows. This round fixed
43 of them and moved them verbatim to `found-issues-archive.md`; `W19-S4-06`, `W19-S4-07` and `CO-3`
stay open (the store's `StoreSession` shopper-bag quartet, `IWDOpcodes`' TurnUndead token write, and
the 324/238-cite range backlog). Every fix carries the oracle cite it was re-derived from and a pin
under `packages/engine/test/wave19-*` (or `scripts/*.test.js` for the two instruments) that fails
when the patch is reverted.

**Order of construction, again (W19-S1-01 / W19-S4-01).** Wave 18's own FX-context fix was inert:
`boot.js` built the opcode plugin from a _copy_ of `fxctx` taken before the fill-in loop added
`getGameControl`/`getEffect`/`setDictionaryValue`/`useAsLibrary`. The plugin builder now runs after
the loop, and the pin asserts the object the handlers receive, not the source one — the lesson the
archive now states twice: **a facade filled after its consumer copied it is not filled.**

Four deviations are kept deliberately, all logged (rule 12) and all on a failure branch:

1. **`saveConfig` answers `false` where upstream answers `true`.** `Interface.cpp:2418–2421` truncates
   the target, writes zero bytes and still reports success. The port resolves the `defaults` whitelist
   (`:2399–2401`) _before_ opening the file and refuses, because two shipped callers read the answer
   (the movie tail, `Interface.cpp:2244–2246`; `pst/GUIOPT.js:90`). Two silent-failure rows
   (`W19-S1-02`, `W19-S1-10`) close on that ranking: a refusal that reports beats a success that lies.
2. **ACM `amplitude` refuses out-of-domain quantizer indices** instead of reading the table out of
   bounds; the row's sibling claim `W19-S1-07(a)` is **disproven** — `CSubbandDecoder::block_size` is
   `1 << lev_cnt`, not ACM's block size, so no arithmetic port is owed.
3. **`subtitleAtFrame`'s end-of-table branch logs and stops**; upstream dereferences past the table.
4. **`applyNamedEffect` (`GUIScript.js:328`) takes no timing parameter**, so `selectBardSong` uses
   timing 9 where `ActionsWindow.py:752` asks for 1. The facade's signature is the subject of a later
   row, not of this round.

**Instrument changes, and the one number that went down.** `check-oracle-cites.mjs` now enforces
"a named cite's START is its declaration line" (`inside` exempt) with ceilings **324 total / 238
early**, and `--range-ceiling` sets both; the backlog is `CO-3`, deliberately not a wave's blind
sweep (r2199 grew the class by 637 cites). `report-unsupplied-services.mjs` strips comments and reads
the widened supplier shapes (16 names, was silently short). `port-methods.mjs` prints its denominator
beside the figure (`CO-2`). And `verify-status`'s verified tier moved **969 → 968**: `dumpMaxValues`
sits inside an `#if 0` block upstream (`Actor.cpp:4990–5003`), so it cannot honestly claim a parity
pin; the pin now covers the port's own diagnostic, and `docs/engine/verification-baseline.json` was
lowered on purpose with this entry as the reason (S3-03/S3-05).

Two fixtures forced port additions rather than engine shortcuts: `Map.updateTraversabilityCache`
answers "not updated" for a map whose `tileProps` are still null (upstream's `Map` is only
constructed with its TileProps; `PathFinderScheduler.cpp:477–481` now walks every map), and
`cheatEnabled` answers "off" with a DEBUG line when no boot config is injected
(`Interface.h:710–713`). Both log, both are pinned, and neither adds a host stand-in.

## 2026-12-08 — r2205: wave 19's last two engine rows, and the range gate learns to read a name list (CO-3)

`W19-S4-06` and `W19-S4-07` close the wave-19 engine findings. TurnUndead's `<RESOURCE>` write now
targets the **token** dictionary (`IWDOpcodes.cpp:1584` — `core->GetTokenDictionary()["RESOURCE"]`),
the same law `W19-S4-03` applied to `EffectQueue`/`FXOpcodes`; its old pin asserted the GUI store the
opcode never touches, so the harness lost its `setDictionary` seam and reads the token store instead.
`Store::AddItem`'s bag became `StoreSession.storeServices` (`{ game, getItem, hasFeature }`), because
`AddItem` reaches `IdentifyItem` (:263–278), `ReChargeItem` (:246–261) and `FindItemExact` →
`IsItemAvailable` (:50–63 ⇒ :59) — the four session sites and `AddStoreItem` (`Actions.cpp:7833`,
which built no bag at all) now hand it in.

**CO-3 step 1 — what the range rule was actually measuring.** 47 of the 324 "cites whose start is off
their declaration" were correct cites of the shape `Init/Update/RedrawStoreStealWindow
(GUISTORE.py:537–630,1603–1641)`: a name _list_ for a range _block_, where the last name belongs to
the second range. The gate took the last name and measured it against the first range, so the model —
not the tree — was wrong. A name preceded by `/` is now counted as `multiNameCites` (91 today,
printed in the summary so the exemption cannot hide a family) instead of judged, and the ceilings
dropped **324 → 277** and **238 → 210**. The remaining 277 are single-name cites that really do start
off their declaration (210 in the symbol above, 67 on a later overload or row), plus three
`core/Interface.js` false positives the row names (`PC (Interface.cpp:3561)`,
`DeathVarFormat (Interface.cpp:168–169)`, `EventFlag (Interface.h:366)`) — those need the name
resolution to stop matching substrings, which is CO-3 step 2, not a ceiling change.

No sweep: r2199 grew this class by 637 by re-anchoring without reading. Every batch stays a reading
batch, and each one lowers the two constants by exactly what it fixed.

## 2026-12-08 — r2206: CO-3 closes, and it was mostly the instrument (the range-cite gate measures declarations)

`CO-3` filed 324 "named cites whose start is off their declaration" as a backlog for reading batches.
Working it showed that two thirds of the number was the gate's model, not the tree, so the row closed
at **0/0** after six rules and ~110 re-anchored cites:

1. **A name list is prose.** `A/B`, `A / B`, `A, B`, `A and B` and `A + B` all name several symbols
   for one range block (`Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1603–1641)`); the
   gate used to take the LAST name and measure it against the FIRST range. 343 such cites today,
   counted as `multiNameCites` in the summary.
2. **Several ranges for one block** (`ReleaseFamiliar (InventoryCommon.py:524–528, 865–870)`): which
   range the name belongs to is prose. 57 today, `multiRangeCites`.
3. **`GemRB.X (GUIScript.cpp:N)` names the binding `GemRB_X`**, not the same-named method — the cite
   of `GemRB.SetPlayerStat` pointed at `GemRB_SetPlayerStat:6171` and was measured against
   `GameScript::SetPlayerStat:5276`, a 900-line "drift" that never existed.
4. **A declaration is not only a call.** `int EventFlag = EF_CONTROL;` (`Interface.h:366`),
   `static const char* DeathVarFormat = …` (`Interface.cpp:169`) and `typedef struct AVFrame`
   (`BIKPlayer.h:97`) are the declarations their cites name; a `return GEM_OK;` is not (the first
   version of this rule matched 7 `return` lines and was caught by the new early-drift report).
5. **A name matches as a whole word.** `PC (Interface.cpp:3561)` resolved to every function whose name
   ends in `PC` (`GetFirstSelectedPC(`) and was reported 2 000 lines late.
6. **Judge against the nearest span, not the earliest.** A bare `PortraitWindow.py` matches BG2's and
   `GUIScripts/pst/`'s; taking the earliest measured a BG2 cite against the other game's file. The
   same applies to overloads.

Every rule is pinned in `scripts/check-oracle-cites.test.js` with a fixture that FAILS when the rule is
removed (checked by reverting two of them and watching the case fail) — a rule that only accepts more
is indistinguishable from turning the check off. The gates are also visible: both names of the
exemption counts (`multiNameCites`, `multiRangeCites`, sub-line pointers) print in the summary, so no
exemption can hide a family.

The other third is real: ~110 cites across `core/`, `plugins/` and the test pins were re-anchored onto
the declaration they name, each read against the oracle at both the old cited line and the declaration
line. A few subjects were prose and were reworded instead (`View (View.cpp:846–892)` became
`View::OnControllerButtonDown`, `InParty (Triggers.cpp:3726–3740)` became `IsPlayerNumber`,
`Spell::Name` now cites `Spell.h:95`, `StoreButtons` rows say `the temple row of StoreButtons`).

Result: `check-oracle-cites` reports 0 off-definition, 0/0 off-start, 0/0 early, 0 stale, and both
ceilings are **0**, so the strict rule is the default and any new drift fails the gate. New switches
(`--range-list-limit`, `--drift-json`) exist so the next batch can list and diff the whole backlog
instead of re-deriving it.

## 2026-12-08 — r2208: the full quality review, and the four seams a player could feel (R20-*)

The round the user asked for a project-wide quality and completeness review, with a specific
question — do all the game mechanics and all the UI windows work? — so the round was **behavioural**
rather than another reading pass: the gates, every permanent soak harness against a retail BG2:EE
install, the real host driven in headless Chromium, and seven auditors who had to produce executable
evidence. Report: [`audit-review-2026-12-08.md`](audit-review-2026-12-08.md).

Breadth came out clean: 8 611 tests green; `npm run check` green across fifteen gates; every item
(2 867), spell (1 648), store (172), dialog (2 884) and creature (4 735) of the retail install ran
through the port with no exception; 476/476 authored windows render, 4 449/4 449 controls answer
input, and the stock menu → intro → campaign-select → single-player chain works in a browser.

What failed was **wiring**, in four places a player would feel, and every one of them was invisible
to the test that claimed the area. All four are fixed with pins that fail when the patch is reverted:

1. **Scroll scribing was impossible** (R20-MAGIC-01). `Spellbook.js:239/:241` called
   `pc.getAbilityBonus(IE_INT, column, intelligence)` — `Actor::GetAbilityBonus`, the AD&D `stat/2-5`
   modifier, which ignores the column and answered -5/-4 for every intelligence. `known >= -4` is
   always true, so every scroll reported "spellbook full". Upstream's three-argument form is the
   GUIScript binding `GemRB.GetAbilityBonus` → `GetIntelligenceBonus` (GUIScript.cpp:10373–10415),
   which the port already had. Pin: `r2208-scroll-scribing.test.js` (the fake actor throws if
   `getAbilityBonus` is touched at all).
2. **Five modal action-bar buttons did nothing** (R20-S5-01). The bar called `Actor::SetModal`
   directly instead of `GemRB.SetModalState` (ActionsWindow.py:791–879), so `Modal.Spell` stayed
   empty and the skill check never ran: Search, Turn Undead, Bard Song, Dance and Stealth were inert
   from the bar. Stop had the same shape (`clearActions` vs `GemRB.ClearActions`). Pins:
   `r2208-store-and-actionbar-seams.test.js` drives the authored GUIW row and asserts the binding.
   The same audit found `GUIScript.js` reading `actor.modal` where the field is `Modal`
   (Actor.h:488) — a real `TypeError` on `SetModalState`, hidden by a test whose fake fabricated
   the lowercase field (that fake is corrected too).
3. **Inn rooms charged and never rested; drinks and donations never produced a rumour**
   (R20-S3-01/-02/-03). `GUISTORE` asked for `svcInner.restParty` / `svcInner.getRumour`, camelCase
   names the GUIScript service object does not carry — the bindings are `RestParty` and `GetRumour`
   (GUIScript.js:4387/:4352). Behind `?.`, so nothing failed loudly: gold left the party, no rest
   happened, the error box was blank.
4. **Every outdoor area drew its night tiles from the day page** (R20-CO-01). `pvrzName` builds
   `{first char}{4 digits}{page}`, following TISImporter.cpp:112–121 — whose own comment says the
   suffix is "the four digits of the area code, **the optional 'N' from night tilesets**", while its
   `{:.4}` truncates that 'N' away. The install ships both families (`A030000…` and `A0300N00…`):
   measured on AR0300N, 5 229 of 5 324 tiles decoded from the wrong image and 95 asked for a region
   outside the page. **Deliberate deviation, recorded here per rule 1:** the port keeps the night
   marker, and falls back to the day page (upstream's literal result) only when an install has no
   night page, logging the fallback. 31/31 night tilesets in the retail key carry `…N` pages, so no
   game is served by the truncated name. Pin: `r2208-night-pvrz-pages.test.js`, including a real-data
   case that decodes all 5 324 tiles of AR0300N with 0 refusals.

Smaller fixes in the same round: the SBGLOB scrollbar template now picks the game's own BAM and
frame order (GUIClasses.py:15–39) instead of hardcoding BG2's pair — a caller with no game type keeps
the old default; `TextArea`'s touch spacing reads `EventMgr.TouchInputEnabled` (the class static,
EventMgr.cpp:49) instead of a property nothing assigns; `window.__grbBoot` is set when the engine
exists, so `scripts/shot.mjs` no longer reports "boot never happened" on the campaign menu; the
generated status page derives its round from the decision log instead of a hand-kept counter that had
drifted thirty rounds, and its open-findings severity buckets now sum to the row count (four ledger
rows carry severity prose the bucket loop dropped); `soak-creatures` unpauses per creature — a
creature script that pauses the game stops `Map::Update`, so nothing was cleaned up and the run OOM'd
at 1 GB with 302 actors left on the map (unpaused: 5).

The lasting quality finding is the **docs**: 90 evidence links across `mechanics/` and `specs/` still
point at `packages/sim/`, deleted rounds ago, and the pages' "grb-js" columns contradict the shipped
engine in both directions (they call implemented mechanics missing — dual-wield, monk APR, backstab,
the die-XP chain, weapon-style AC — and describe absent ones as present). Those are filed open, not
rewritten here: a page rewritten from a stale snapshot is how this happened.

Post-fix verification (same round): every fix above switched a script to a **binding name**, and a
green unit test only proves the name the test's fake carries — so the real facade was probed on the
retail install (`grb-tmp/probe-svc-bindings.mjs`). `SetModalState`, `ClearActions`, `RestParty`,
`GetRumour`, `GetAbilityBonus` all resolve on `guiScriptSvc()`; `GetAbilityBonus(IE_INT,1,18)` = 9 and
`(IE_INT,2,18)` = 18 off `intmod` (so `known >= 18` is the real full-book threshold, not the `-4` the
round found), `SetModalState(pc,4)` writes `Modal { State: 4, Spell: 'TURN' }`, `ClearActions` clears
it, and `RestParty(18,1,0)` answers the refusal dict. The probe also found `R20-MAGIC-06`:
`GemRB.GetAbilityBonus` threw `TypeError: selector.toLowerCase is not a function`, because
`Game.findPC` took only a party index or a scripting name while the binding calls the upstream shape
`game->FindPC(game->GetSelectedPCSingle())` (GUIScript.cpp:10373) and the port's getter answers the
Actor overload (Game.cpp:552–561). Fixed in `core/Game.js` (`findRosterActor` returns an
already-resolved roster member, a stranger answers null like upstream's `nullptr`), pinned by
`r2208-findpc-actor-selector.test.js`. Lesson for `lessons-learned.md`: a test that asserts a binding
**name** against a hand-built fake pins the fake; only the real facade answers whether the name
exists.

## 2026-12-08 — r2209: save-state breadth, and the two false positives a probe must survive

The P1 queue item `save-writing` ("verify native save-state parity") asks for _breadth_, not a new
pipeline: `r1347` already pinned the EE write → parse → reboot → load path for the party, the current
area, one area local and the actors. This round widened the round-trip matrix to the state a player
would notice going missing and pinned each item: party gold, XP, hit points, the character name, an
area local, the whole backpack (resref by resref), the known-spell book, the journal count and the
party formation. All nine survive save → reboot → load unchanged on the retail disc
(`packages/engine/test/r2209-save-state-matrix.test.js`, EE-gated).

Two things the probes flagged looked like defects and are not — recorded here so a later round does
not "fix" upstream behaviour:

- **Party gold can grow when a loaded map first refreshes.** `pcf_gold` (Actor.cpp:1277–1287) makes a
  party member donate `BaseStats[IE_GOLD]` to the pool once and zero the stat; a harness that adds an
  actor with `addActor` (rather than `setMap`) never runs that refresh before saving, so the donated
  stat is written and paid out on load. Upstream behaves identically. Gold is exact immediately after
  the load (GAM `partyGold` → `game.partyGold`), which is what the test asserts.
- **`addKnownSpell` answers `false` for a parsed `Spell`.** Its argument is a CRE known-spell record
  (`Spellbook::AddKnownSpell(Holder<CREKnownSpell>)`, Spellbook.cpp:503–550), not
  `gamedata->GetSpell()`. `CREKnownSpell` (or `{Type, Level, SpellResRef}`) is the shape.

One record fix in the same round: `port-manifest.json`'s `meta.round` — the _fallback_ the status
page uses when the decision log cannot be read — was still **2177** while the tree was at r2208. It is
refreshed to 2209 and now gated (`scripts/port-metadata.test.js`: the fallback may not be behind the
newest `rNNNN` in the log), because a hand-kept counter with no reader is how R20-CO-02's drift
happened one layer up.

## 2026-12-08 — r2210: the journal's User page was blank, and two instruments that could not see it

The three `R20-TEST-*` rows left open by the review round were test debt, but one of them carried a
player-visible defect:

1. **The journal's "User" page rendered empty** (R20-TEST-05). `GUIJRNL.js` saw `Section == 0`,
   installed a TextArea option list over the notes and returned — where upstream's
   `UpdateLogWindow` (`GUIScripts/bg2/GUIJRNL.py:229–244`) runs ONE loop and, inside it, prints a
   user note as the date in `[color=003d00]` followed by the note text. Upstream's "too annoying to
   implement" note (`:218–220`) is about click-to-edit, not about drawing the page; the port had
   turned the unimplemented affordance into a missing page. Restored to upstream's single loop
   (click-to-edit stays unimplemented, as upstream leaves it).
2. **The hit comparison had no pin** (R20-TEST-01). `r1340-combat-ee` and `boot-combat` assert only
   "the target lost HP", so `roll + rollMod > (ReverseToHit ? tohit : defense)`
   (Actor.cpp:7561–7575) could flip to `>=` with every test green. The non-critical half is now one
   exported function, `resolveNonCriticalAttack`, called from `attack()` with exactly upstream's
   order (critical → immobile/sleep autohit → natural 1 → comparison), so the tie, the natural 1 and
   the ReverseToHit branch are each pinned directly.
3. **The unbound-service census could not see its own class of defect** (R20-TEST-02). It matched the
   literal `svc.`, so `svcInner.restParty` / `svcInner.getRumour` — the two dead bindings of r2208 —
   never entered it, and it reported "0 unbound" on the tree that carried them. It now matches
   `svc`/`svcInner`/`svc2` (the same parameter under its local aliases) and passes over all 174 GUI
   script modules, which is the evidence that nothing else hides behind an alias.

Consequence recorded, not hidden: the option list was also the **only entry point** for the port's
note-editing extension (r2096). With upstream's text page restored, a saved note can no longer be
re-opened from the journal — which matches upstream exactly (it cannot edit a saved note at all),
but it does retire the extension's UI. The engine capability is untouched and still pinned
(`addUserEntry(svc, entry)` + `updateJournalNote`, `test/gui-journal.test.js`), so re-seating it
later is a seam-level override of the proven page (rule 13's order), not a rewrite. The host test
that exercised the list (`apps/game/hud-entergame.test.js`) now asserts what the page shows: the
authored date string, the note text, and no option list.

## 2026-12-08 — r2211: the docs' evidence trail — 313 broken links, then a gate

`R20-DOC-01` filed 90 dead links into `packages/sim/`. Fixing them measured the real number:
**313 broken relative links across 154 targets**, in three families —

- **250 mis-relatived** (a page linking `05-gui-render-animation.md` from `docs/engine/` while the
  file lives in the sibling `audit-parity-2026-12-05/`, or an archive page linking `specs/x` from
  `docs/engine/archive/`);
- **42 archived-package** (`packages/sim/**` → `_archive_/sim/**`, `apps/web/**` →
  `_archive_/web-ui/**`);
- **21 hand fixes** (`packages/core/**` deleted by the absorption — the links now point at the engine
  readers that took the code over: `plugins/STOImporter`, `plugins/WMPImporter`,
  `plugins/PROImporter`, `plugins/ACMReader`, `core/GameScript/ParseBCS`, `core/Map`).

Repair order was mechanical then surgical: unique-basename resolution rewrote 250 links, the
archival plus sibling-directory pass 51, and 12 were hand-done with the target chosen against the
tree. Every link now resolves: 1 956 relative links over 251 markdown files.

The gate (`scripts/check-doc-links.mjs`, in `npm run check`) is strict rather than a ratchet — the
tree is at zero — with one guard in the other direction: a run that finds fewer than `FLOOR` links
fails, so a broken scanner cannot report a clean tree. It strips code fences and inline code first
(a `post_change_functions[stat](...)` snippet is not a link, which is how a naive scan invented one
phantom), accepts anchors/titles/directory links, and treats an absolute or out-of-repo target as
broken — a doc must not point outside the checkout.

What this does **not** fix is the content: `R20-DOC-02/03/04` (the stale gameplay claims in
`mechanics/` and `specs/`) stay open. But their root cause is gone — a claim can no longer hide
behind a link that leads nowhere, and the next reader can follow every one of them.

## 2026-12-08 — r2212: the mechanics pages were describing a package that no longer exists

`R20-DOC-02/-03/-04` were all the same failure: pages written against `@grb/sim` (archived rounds
ago) still spoke as if that were the port, so they called engine mechanics missing and credited the
sim's `castSpellNow` as "the current casting code". Every claim was re-verified against
`packages/engine` and the retail disc **before** rewriting — a doc that merely sounds right is how
the first version happened:

- **`mechanics/combat.md`** claimed 60-tick rounds, no initiative delays, no dual-wield, no monk APR,
  a ranged "reach heuristic", and the death chain "outside the port". Measured this round:
  `attack_round_size` = **100** on BG2:EE; dual-wield is `weaponInfo[usedLeftHand]`; monk APR is
  `GetMonkBonus(0, level, actor)` = levels / `clswpbon` `UNARMED_DIVISOR`, cap 6; `Projectile` is the
  real class (`CheckTrigger`, AOE pass, cones); `Actor::Die` is implemented in full. The page now
  describes the engine with its own line cites, and its hit-roll section names
  `resolveNonCriticalAttack` (r2210's extracted, pinned comparison).
- **`specs/stat-mods.md` + `specs/equipment-effects.md`** called weapon-style AC "dead / unported".
  Both halves were false: the block is ported (`Actor.js:4749–4760`) and `stylbonu.2da` answers
  0/1/1 AC for 0/1/2 stars on the retail disc. The original mistake was reading "no shipped CRE
  carries the pips" (0 of 4 735) as "nothing writes them" — BG2 trains proficiency stats 111–114 at
  level-up. The same pass found _five more_ stale "unported" claims in `equipment-effects.md`
  (resistances, `WEAPON_BYPASS`, the invisibility/DEX strip, `Timers.checkHP`, portrait icons, the
  rest fast-forward): all ported. That file now contains zero "unported" assertions.
- **`mechanics/magic.md` + `specs/casting-time.md`** claimed no slot expenditure, no countdown,
  `HaveSpell` ignoring the usable flag, no area detonation, and `round_size = 60`. All false:
  `haveSpell(resref, flags)` honours the flag and spends under `HS_DEPLETE`;
  `Scriptable.spellCast` applies mental speed and `clamp(0,10) × round_size / 10`; `Projectile` has
  the explode/AOE/cone passes; `round_size` is **90** (so N → N × 9 ticks), `attack_round_size`
  **100**. `specs/casting-window.md` is a round-261 design record, so it is now annotated as
  historical — naming `castSpellNow`/`sim.game.worldTick` as belonging to the deleted package and
  pointing at `Scriptable.spellCast` instead.

The pattern worth carrying forward (`lessons-learned.md` material): a page that names a deleted
package's file or function is not a doc bug to patch cosmetically — it is a _claim_ that must be
re-measured, because the tree moved and the words did not.

## 2026-12-08 — r2213: the last two doc rows — six corrections and one disproven claim

`R20-DOC-05/-06` closed the review's documentation debt. Seven claims were checked against the
engine and the retail disc; six held, and **one was wrong in the ledger itself**:

- **`character-creation.md` / `progression.md`** (R20-DOC-05): the New Game handoff _is_ composed
  (`gui-start.test.js` clicks the authored menu through to a campaign for BG2 and EE), and the party
  reputation _does_ ride the GAM both ways (`GAMImporter.js:142,:351`) with `GetReaction` ported
  (`GSUtils.js:297`, `batch71-reaction.test.js`). Both pages corrected. **Disproven:** the page's
  "defaults to maximum HP" is right — `setupHP` rolls only at `Difficulty Level >= 3` with
  `Maximum HP` off, which is upstream's own condition (`LUCommon.py:435–436`). The audit that filed
  the row had measured at core difficulty and read the roll branch as the default. Recorded as
  `disproven` in the archive rather than "fixed", because the prose was never wrong.
- **`exploration.md` / `commerce.md`** (R20-DOC-06): five corrections — fog on by default with
  `?nofog` as the debug opt-out (it _adds_ the engine's `SHOW_FOG_*` flags rather than skipping the
  renderer); travel time is `WorldMap::GetDistance` feeding the `TravelTime` caption
  (`WorldMap.js:520`, `WorldMapControl.js:172`); visit state is written on arrival
  (`WorldMap.js:531`); ambush resolution runs the link's encounter chance/areas
  (`WorldMapControl.js:184–205`); the buy price applies the charisma term (`StorePricing.js:36`);
  tavern drinks set intoxication and roll the rumour (r2208); and donations use `repmod` row 8 plus
  `reputati` row 4 instead of "one point per 100 gp" (`GUISTORE.js:1661–1667`).

Method note for `lessons-learned.md`: a findings row is a claim like any other. Re-verifying the
prose _against the code_ is what caught the one bad row — the same discipline the rows demand of the
pages they describe.

## 2026-12-08 — r2214: the HP law twice — the divergence was dice, and the debt is real

`R20-TEST-04` says the `Setup*` stat laws exist twice. I took the measurable half — `setupHP` in
`GUIScripts/LUCommon.js` (authored chargen/level-up, LUCommon.py:331–457) versus `core/CharGen.js`
(what `core/LevelUp.js`, the host facade's `eng.levelUp`, calls) — and probed both on the retail disc.

The first probe "found" a divergence (26 vs 23, 21 vs 30, 14 vs 17). It was wrong: `setupHP` rolls
dice whenever `Difficulty Level >= 3` and `Maximum HP` is off, and my probe had left difficulty at
its default. With difficulty below 3 both laws take upstream's deterministic `rolls × sides + bonus`
branch and answer **50 / 49 / 28** for fighter 5, mage 9 and fighter/mage 5 — identical.

So the finding is narrower than the row and still worth fixing:

- `core/CharGen.js`'s copy is a **documented single-class-focus subset** (its header says the
  multi/dual-class limbs are simplified), while the GUI copy is the full port;
- it **throws** if a caller omits the `tables` argument (`Cannot read properties of null (reading
'id2ClassName')`), where the GUI law reads from `svc`;
- the roll branch cannot be compared value-for-value at all, because each copy draws its own dice —
  which is exactly the class of bug a duplicated random law produces and a test cannot see.

Filed `R21-HP-01` (P2, open) with a guard: `r2214-hp-laws-agree.test.js` pins the max-HP agreement
for three actor shapes, so the moment either copy drifts the suite fails. The fix is rule 11's:
delete the `core/` copy and inject `LUCommon.setupHP` through boot, moving the tests that pin the
core signature to the GUI law. That is a dedicated round, not a tail-end change to this one.

## 2026-12-08 — r2215: SetupHP's arithmetic gets one home — and IWD2's divisor was halving HP

r2214 filed `R21-HP-01` with the fix sketched as "delete the `core/` copy and inject
`LUCommon.setupHP` through boot". Reading upstream's `SetupHP` (LUCommon.py:331–457) again shows why
that specific fix is wrong: the function is two layers. **Resolution** (which class rows, which
levels, which level diffs) is built on `GUICommon.isMultiClassed` / `isDualClassedDetailed` /
`getAllClasses`, and `core/` may not import `GUIScripts/` (rule 14). **Arithmetic** (the
hpclass→hp-table hop, the level-range clamp, the dice, the CON minimum roll, the multiclass
division, at least 1 HP per level) needs nothing but tables.

So the arithmetic moved into one function, `core/CharGen.js hpTableGain` (LUCommon.py:408–452), and
both callers hand it their resolved rows: the LevelUp facade (`core/CharGen.js setupHP`, which keeps
its option-based signature and its five test files) and the authored pages (`GUIScripts/LUCommon.js
setupHP`, which keeps every `GUICommon` helper call and its dual-class early return). Resolution
stays duplicated where upstream itself has it in two places; the numbers — the part that could
diverge silently — exist once.

Merging the copies paid for itself immediately, with two defects the duplication had hidden:

- **`R21-HP-02`: IWD2's divisor is 1.** `LUCommon.py:390–394` sets `divisor = 1` and reuses the main
  loop with `NumClasses = len(levels)`, because IWD2 classes advance their own level stats. The
  `core/` copy divided by `classes.length` for every game, so a two-class IWD2 character gained
  **half** the HP the pages grant (10 vs 20 on the fixture). `setupHP` now takes `isIWD2` (the facade
  already threads it from boot) and passes `divisor: 1`.
- **The `tables: null` throw is gone.** `tables.className2ID[c.name]` was dereferenced unguarded
  whenever `isAnyEE` was on. The class id now falls back to `classes.2da`'s `CLASSID` column — the
  same number `GUICommon.GetClassRowName` reads — so the EE kit arm works without the precomputed map,
  and the new pin drives exactly that path (`tables: null`, isAnyEE, DWARVEN_DEFENDER → d12).

The guard was widened rather than replaced: `r2214-hp-laws-agree.test.js` now also checks a real
**DWARVEN_DEFENDER** kit on retail data (asserting the kit changes the die — HPBARB, not HPFIGHTER)
and the **roll branch** with both runs seeded identically. The last one is the property the two
copies could not give: with one arithmetic the dice sequence cannot drift. A probe note for the next
round: `createPartyMember` rolls starting gold, so an actor must be built **before** seeding the RNG
or the second run starts one gold roll late — that was the only failure the new roll pin produced.

Pins: `packages/engine/test/r2215-hp-law-single-arithmetic.test.js` (9) and the widened
`r2214-hp-laws-agree.test.js`. Ledger: `R21-HP-01` and new `R21-HP-02` → both `fixed r2215`, rows
moved to `found-issues-archive.md`.

## 2026-12-08 — r2216: the multiclass harness member was 5/1, and the three remaining Setup* laws agree

`R20-TEST-04`'s other half is saves/THAC0/lore existing twice. The probe for it compares the GUI copies
(`GUIScripts/LUCommon.js`) with `core/CharGen.js` on retail BG2:EE in both shapes the engine uses —
chargen (both read the actor) and level-up (explicit levels on the page side, resolved rows on the
facade side, as LevelUp.py:148–182 does).

It first reported a lore divergence (28 vs 40) on a fighter/thief. That was the fixture, not the law:
`createPartyMember` set `IE_LEVEL` from its `level` option and left `IE_LEVEL2`/`IE_LEVEL3` at the
CHARBASE template's 1, so a "level 5" multiclass member was **5/1** — and `_SetupLevels`, `SetupHP`,
saves, THAC0, lore and `CanLevelUp` all read those stats per class. Any host spawning a multiclass PC
had the same nonsense character. The factory now writes every class's level stat from
`classTables.levelStats` (CharGen.js:520–543), the table `_SetupLevels` itself reads.

Two facts worth keeping in the docs, since both tripped the probe:

- **`IE_CLASS` is 1-based on BG2:EE** (`id2ClassName`: 1 MAGE, 2 FIGHTER, 3 CLERIC, 7 FIGHTER_MAGE,
  9 FIGHTER_THIEF, 10 FIGHTER_MAGE_THIEF). The r2214 HP pin's comments said 8 = mage and 9 =
  fighter/mage; they are FIGHTER_CLERIC/FIGHTER_THIEF (its DWARVEN_DEFENDER case did use FIGHTER,
  so the kit measurement was sound). Labels corrected in place.
- **A multiclass test actor must be built with real levels**, or every per-class law measures the
  template. The new pin asserts the factory's levels _and_ the law agreement, so the two cannot drift
  apart again.

With that, the three laws agree across five class shapes and both engine shapes
(`r2216-setup-laws-agree.test.js`) — recorded as verified clean in the ledger rather than as debt.
`R21-MC-01` is the one row this round opened, and it is fixed.

## 2026-12-09 — r2217: the level-up facade and the page functions, compared end to end

`R20-TEST-04`'s coverage half: run the level-up the way the engine does and compare every stat the two
paths write. `prepareLevelUpActor` (core, from LevelUp.py:148–182) against the authored
`GUIScripts/LUCommon.js` calls with explicit levels and level diffs.

Result: **agreement** — HP, the five saves, THAC0 and lore — for a single class, two multiclasses, and
the case where the split XP advances only one class. Pinned as `r2217-levelup-facade-parity.test.js`.

Two probe lessons, both about reading the API rather than the law:

- `canLevelUp` answers `{name, level, newLevel}`; the page functions take the NEW level and the diff.
  Passing `level` applied the old levels and manufactured an off-by-one (saves 16 vs 15, lore 25 vs 21)
  that a careful reader of the shapes would have caught immediately.
- A multiclass XP number is the total, split evenly: 40 000 for a 5→6 fighter/thief, not 20 000. The
  total that advances one class is the more interesting fixture and the one the pin keeps.

Nothing to fix this round; the ledger gets a verified-clean section instead of a row.

## 2026-12-09 — r2218: the Setup* refusals get a voice

The four `Setup*` laws were read branch by branch to pin the level-up parity (r2217), and every early
return in them was a bare `return;`. Upstream is silent; the port kept the silence, which is the exact
failure rule 12 forbids — "level-up did nothing" with nothing in the console.

Ten branches now log (WARNING for the shape mismatches and the dual hold, ERROR for a missing table),
each naming the numbers it decided on, marked a port addition. The returns stay in the same order and
the same conditions, so behaviour is bit-identical; `r2218-setup-refusals-logged.test.js` asserts both
halves on fakes: the line exists, and no stat was written.

Worth a general note for the family: a silent refusal is invisible to every gate we have, because
`check-refusal-logs` only sees `return GEM_ERROR` and `check-catch-logs` only sees `catch` bodies. A
bare `return;` in a `Setup*`-style law is a third shape, and reading the function is still the only
way to find it.

## 2026-12-09 — r2219: rule 18 gets an instrument (a ceiling, not a big-bang archive)

Rule 18 (a fixed row moves to the archive in the round that fixes it) had no checker, and the ledger
showed why it needs one: 22 unbackticked `fixed` rows sat in fourteen all-fixed sections and 136
backticked ones stayed in the open file, so its own summary read `136 fixed` beside `9 open`.

Two moves, on purpose different:

- The 22 rows' sections moved **verbatim** into the archive (headings demoted), leaving a pointer for
  `S-2`, the only one whose section still carries an open row.
- The 136 legacy rows are a **ratchet**: `FIXED_CEILING = 136`, a 137th refused, the count printed in
  the summary. Archiving 136 rows in one commit would be an unreviewable diff and would bury the
  section narratives that give them meaning; a ceiling forbids new strays and each later round lowers
  it as it drains. This is the same instrument `check-bare-cites` uses, and for the same reason.

The instrument is pinned by `scripts/check-found-issues.test.js`: 136 fixture rows are clean, 137 are
one problem naming the ceiling. Worth remembering when adding a rule: a convention without a count is
a convention nobody keeps.

## 2026-12-09 — r2220: the CHU audits re-run on the post-r2219 tree (verified clean)

r2215–r2219 touched the level-up laws, the party-member factory and two gates. The authored CHU pack is
the surface that would notice a window regression first, so both permanent audits were re-run on this
tree: **476/476 windows rendered** (`chu:gallery`, 35 packs, 2.40 GiB peak) and **4 449/4 449 controls
dispatching with 0 exceptions and 0 missing controls** (`chu:interact`, 1.98 GiB peak). The suite is
8 664/0/211 on the same tree.

The only log lines are the two already accepted in `known-issues.md`. No fix this round; the ledger gets
a verified-clean section so the next round can trust this baseline instead of re-running the sweeps.

## 2026-12-09 — r2221: the dual-class level-up branch is pinned (verified clean)

`SetupHP`'s dual arm was the last unpinned branch: it holds HP until the new class passes the old level
(`LUCommon.py:355–358`), then uses the **new** class's die, and upstream passes a dual's levels
new-class-first (`LevelUp.py:139–142`) so that the hold reads `Levels[0] <= Levels[1]`.

Built the fixture on the retail disc — `IE_CLASS 7` (FIGHTER_MAGE) + `MC_WAS` bits `0x0008` (FIGHTER) +
levels 5/3 — and compared the facade against the page functions at three XP totals: mage 5 (equal to the
old level: both hold, max HP stays 20), 6 and 8 (both take the mage die). Saves, THAC0, lore and HP agree
in all three; the pin asserts the hold as well, so deleting it fails the suite.

Two fixture lessons, both recorded in the ledger: `IE_CLASS` is 1-based over `clastext` CLASSID (7 is
FIGHTER_MAGE, 10 is FIGHTER_MAGE_THIEF — a three-class row, which `canLevelUp` refuses as
`unsupported-class`), and the HP/lore argument is the number of gained levels, not `1`.

## 2026-12-09 — r2222: the two spell-slot laws are measured, and the specialist term is upstream's asymmetry

The page's `getNewSpells` and the facade's `setupSpellSlots` both read MXSPL by different addressing (row
and column _labels_ versus _indices_), so they were compared on retail data: mage 9→10, cleric 7→8 and a
conjurer 9→10 all answer the same delta on the page as the actor's `SlotCount` gains. Pinned by
`r2222-spell-slot-laws.test.js`.

The specialist case is not a divergence and must not be "fixed" as one: `GetNewSpells` adds +1 to every
non-zero level for a specialist (`LevelUp.py:632–645`) and `SaveNewSpells` commits it, while the
slot-commit block at `LevelUp.py:565–591` — the one `setupSpellSlots` ports — writes the plain table
value. Two upstream functions, two behaviours; our copies mirror each. Recorded in the ledger so the next
round touches it deliberately.

Constants worth remembering (both cost a probe iteration): priest book type is 0 and wizard 1, and kits
are keyed by `kitlist`'s `ROWNAME` column, not by the row label.

## 2026-12-09 — r2223: the facade's level-up state machine is pinned (verified clean)

The level-up numbers were pinned in r2217/r2221; this round pinned the machine around them. On retail
BG2:EE a fighter 5 at 32 000 xp levels once (level 6, +10 max HP on the max-HP branch, THAC0 and lore one
step up), a second call with the same XP answers `not-enough-xp` and writes nothing, and 64 000 xp levels
again. Pinned by `r2223-levelup-e2e.test.js`.

The repeat-call assertion is the one that matters: `levelUpActor` runs `prepareLevelUpActor` and then its
`commit`, so a `commit` that did not write the level stat would let any caller re-grant the same level
forever — a silent double-level that no stat comparison would notice until HP looked wrong.

## 2026-12-09 — r2224: the bare-cite ceiling goes to zero, because every suspect was a wrong cite

`check-bare-cites` had a ceiling of 29 and 21 suspects. The tempting reading was "some of those are the
scanner's own noise". Re-deriving each said otherwise: 4 pointed past the end of the named file, 17 landed
on a blank line. Two named the wrong file outright (`Movable`'s `:2693` is `Map.cpp`; `Tooltip`'s `:1979`
is `Interface.cpp`), six in `OGGReader` were one family off by eighteen lines, and six in `IniSpawn.js`'s
header were the port's own JS line numbers — written bare inside a paragraph that named oracle files, so
the scanner read them as oracle spans and so would a later human.

All 21 corrected from the oracle text, the ceiling set to **0**, and the number pinned in
`check-bare-cites.test.js`. The general lesson: a ratchet held above zero invites the belief that the
remainder is noise; when a family is small enough to read, read it and take it to zero.

## 2026-12-09 — r2225: the report stops claiming finished work is remaining (DOC-4), and DOC-10 closes with the ratchet

The P0 row's `detail` in `port-manifest.json` ended with `Remaining: VVC rotated/sequenced subset details
(vvc-full, P3) and frame-timing polish`. `vvc-full` was removed from the queue at r1514 because it
described finished work, and both bodies the sentence pointed at were re-read and pinned then. The row was
only held open because the round that wrote it did not own the manifest — this round does, so the sentence
now reads `Remaining: none identified in the VVC/phase law (vvc-full closed r1514, pinned by r1868/r1870)`
and the regenerated report says the same.

`DOC-10` documented the bare-cite ratchet at 44 suspects. r2224 took the count to zero and pinned
`CEILING = 0`, so the row closed with it: a suspect now fails the gate instead of being judged one by one.

A status sentence is a claim, and the report is the one place a reader checks it. Leaving a finished item
listed as remaining costs the reader exactly the trust the report exists to earn — worth remembering when
a row's fix looks like "someone else's file".

## 2026-12-09 — r2226: R20-TEST-04 was three rounds of stale claims in one row, and only its host half is real

`R20-TEST-04` had been narrowed by r2215–r2223 one claim at a time without anyone re-reading the whole
row, so this round re-checked each claim against the files rather than against the previous round's text.
Every engine-side part was wrong:

- The chain **is** pinned end to end by a single test. `test/gui-chargen-dispatch.test.js` is one
  `test()` per edition (`:48`) whose body runs `setNextScript("CharGen")` — the call `Start2.py:124–131`
  NewSingle makes — through every GUICG chooser window, then `CharGenEnd`, and asserts
  `getQuitFlag() & QuitFlags.ENTERGAME` (`:414`) before the export-only branch reaches `ExportFile` (`:425`).
  The row had said "no single test spans chooser → `CharGenEnd` → `QF_ENTERGAME`"; nobody had grepped
  `ENTERGAME`. The file header now names the span so the next reader cannot conclude otherwise.
- The two `Setup*` families are pinned **against each other** on retail BG2:EE by
  `r2217-levelup-facade-parity.test.js` — HP, the five saves, THAC0 and lore, for a single class, two
  multiclasses, the XP-split case and a fighter→mage dual. The "differ in the dual-class class list"
  caveat is measured and dead, and HP has had one home (`hpTableGain`) since r2215.
- `runCharGenScreen` genuinely has no test — but it is `apps/game` code (canvas, `requestAnimationFrame`,
  window listeners), i.e. the e2e class rule 8 keeps out of the per-commit gate, so it was never an
  engine gap the unit suite could close.

The row is now the host-only gap it actually is, with its engine scope recorded as verified. The lesson is
about the ledger itself: a row narrowed incrementally, round after round, can end up describing work that
no longer exists anywhere, and a future round will trust it. Re-read the whole row, then the files.

## 2026-12-09 — r2227: the kit arm of the two `Setup*` families is measured, not argued

`r2217` pinned facade-vs-pages agreement for unkitted classes and one dual. The kit arm stayed unmeasured
even though it is the one that actually broke before: r1648 fixed a kit that gained its base class's die
because the EE `kitlist.2DA CLASS` branch of `LUCommon.py:389–404` was missing.

The two implementations reach the kit's class through different numbers by design —
`core/CharGen.js setupHP` compares `getKitRow().classId` (kitlist `CLASS`) with `classIdOf(className)`
(the class row's `CLASSID` column, the GUICommon.GetClassRowName source), while
`GUIScripts/LUCommon.js setupHP` compares `kitlist.CLASS` with the raw `IE_CLASS` the level loop carries.
Whether `CLASSID` and `IE_CLASS` are the same number space for kits is a property of the retail tables, so
`r2227-kit-parity.test.js` measures it: fighter 5→6 at 32 000 XP, difficulty 1 (the deterministic
`rolls × sides + bonus` branch), for BERSERKER, DWARVEN_DEFENDER and KENSAI.

They agree in all three cases, and the die each kit gains is the level's hpclass value — 10, **12**, 10 — so
the Dwarven Defender's HPBARB row is being taken and a regression to the d10 base die now fails the pin,
not just the format of the code. HP, saves, THAC0 and lore included.

The general point: "two copies agree" is only a law inside the population you built. A fixture family that
never sets a kit cannot see a kit bug, however many classes it loops over.

## 2026-12-09 — r2228: the pathfinder's diagnostics are complete where the port has the branches, and gated

`Movable.cpp` carries nineteen `LogDebugPathfinder` calls; the port had two (r1783). Thirteen more are
transcribed with upstream's own format strings and the `MoveTag` prefix, which turns a pathfinder hunt from
"the actor stopped moving" into "request 42 came back with 1 node, first=(96,72), I'm at (88,66)".

Two decisions inside that:

- **`WalkTo`'s merged refusals became two branches.** The port read `if (pathAbandoned || SMPos == Des)`
  and tracked a local `abandoned` flag; upstream has two blocks with different traces and different tails.
  Splitting them keeps behaviour identical (the old `if (!abandoned) SetStance(HEAD_TURN)` was exactly the
  same-cell case) and lets each refusal say what it is.
- **The four `doStep` traces of the near-goal/wall family stayed out** (`:460`, `:466`, `:489`, `:511`).
  Their arguments live in branches the port collapses; filling a DEBUG line with values reconstructed
  for the occasion would be an invented mechanism (rule 11), so they wait for the round that ports those
  branches' shape.

The pin (`r2228-movable-pathfinder-traces`) asserts both directions of the gate: the lines appear with
`DebugMode.PATHFINDER` set and **nothing** appears with it clear. That is the property `PathFinder.h:33–39`
exists for — a plain debug build must not drown in per-request output — and it is the one a careless port
loses first, because a bare `Log(DEBUG, …)` still reads correctly in review.

Also fixed: `r1612`'s fake area had `getBlockedInRadius` but not `getBlocked` — a fake shaped by the
production code's call list rather than the real `Area` (`R20-TEST-03`'s family). It showed up as a
`TypeError` the moment a trace asked for the other read, which is the good outcome; a fake that answers
whatever is asked would have hidden it.

## 2026-12-09 — r2229: the CHU windows' logic, reviewed one window at a time

The review ran every ported GUI script against its `GUIScripts/*.py` with the real-data harness
(`chu:live`, `chu:gallery`) as evidence: each `Log()` line a window raised was a lead. The record is
[`audit-chu-windows-logic-2026-12-08.md`](audit-chu-windows-logic-2026-12-08.md): 27 rows, 25 fixed,
2 disproven, none open. Decisions made along the way:

- **`LoadWindow` owns the pack alias.** `WindowManager::LoadWindow` already registers it, so a script
  that registers it again (the colour picker, CHU-2) or aliases another script's window (MSGWIN aliasing
  `PORTWIN`/`ACTWIN`, CHU-4) is refused every time. The fix deletes the extra registration rather than
  making the registry forgiving. Test fixtures follow the same law: a mock `loadWindow` that hands back a
  bare window never fires `Closed`, because `Window::Close` gates the handler on the scripting ref
  (`Window.cpp:31–39`, CHU-13).
- **`MakeDefault` is a window hotkey, not an edit action.** `Window::DispatchKey` runs hotkeys before
  the focused view (`Window.cpp:463–469`), so Return in GUISAVE's name field reaches the Save button.
  The port's own `CustomAction` on the field is gone, and so is its extra `\` sanitizing; upstream
  replaces only `/` (CHU-12).
- **Game branches stay branches.** The IWD biography editor (window 51, CHU-16), the spell picker's
  per-game Cancel (CHU-10) and the BG2 demo's Start captions (CHU-11) had each been collapsed to the
  BG2 arm. All are now ported as upstream writes them (rule 15). The BG1 arm of the spell Cancel joins
  the allowlisted `not ported` refusals (`wave17-stale-refusals`), alongside the rest of BG1's chargen.
- **Two suspected deviations were upstream's own.** The journal clears its sort label for section 0
  (`bg2/GUIJRNL.py:215–216`), and the BG2:EE spell picker's Done is control 42
  (`LUSpellSelection.py:135–138`). Both are recorded as disproven so nobody re-audits them.
- **Upstream's sound preview order is ported literally, quirk included (CHU-17).** `PlaySoundPressed`'s
  `while … else: NextSound()` plays the sample _after_ the first present one, so a sparse voice set
  previews a missing file. The port had "fixed" that on its own. Rule 11 says the quirk is upstream's
  to fix, not ours. The one place Python raises (`IndexError`, "default" past index 12) becomes a
  logged abort.
- **The engine owns the fog renderer (CHU-21).** `Interface.cpp:404–405` builds it in the constructor,
  so boot does now, and the web host's copy is deleted. A host that never thought about fog (the CHU
  harness) no longer draws maps without it.
- **Hosts state the video mode; boot opens the display (CHU-6).** The CHU-1 fix applied to the web
  host's `createSDLVideo`. There is one `CreateDisplay` per boot, as upstream does.
- **The in-process memory caps ride with `test-env.mjs` (CHU-18).** The 3.07 GiB failure was a guarded
  single-file run that imported only `test-env.mjs`, so it had neither the assert bounds nor the RSS
  probe. Every test process must import that file, so it now loads both. The bounded failure costs
  171 ms and 111 MB.
- **The click sweep closes sub-windows and keeps going (CHU-20).** Stopping at the first one hid half
  the options panel from the audit.
- **Full coverage needed the sweep to survive its own Done buttons (CHU-23).** Walking control
  positions and reopening a panel that its close button shut took records to 45/45 and map to 6/6.
  The last map control found a real bug (CHU-22): the GUI script bag had no
  `core->timer.SetMoveViewPort`, so clicking the area map never recentred the game view.
- **BG1/IWD1 helper modules stay out of this round.** The reviewed BG2:EE scripts keep upstream's
  branch to `bg1/CharGenCommon` and log a refusal there; porting that module is the BG1/IWD1
  chargen milestone (AGENTS.md sequencing), recorded in the audit's scope section.
- **Every CHU-loading script is now on the record.** The audit ends with an inventory of all 93
  engine scripts that load a CHU window: 56 walked line by line in this round, 21 covered by earlier
  audits (named per row), and 16 PST scripts out of scope until IWD2:EE is complete. None is left
  unwalked. The IWD2 overlay walk produced CHU-24 to CHU-27.
- **A `?.()` on a method the object lacks is a silent failure (CHU-26, CHU-27).** `largeMTA.scrollTo?.(0, -9999)`
  passed the wrong shape, and `bioWindow.Close?.()` named a method Window does not have (it has
  `close()`). Both did nothing and logged nothing, and the second left the player stuck in IWD2's
  biography modal. A sweep of PascalCase `?.()` calls over all GUIScripts found only svc aliases,
  which resolve through `PY_BINDINGS`. Rule 12 applies: optional chaining is for objects upstream
  may lack, not for hiding a misspelt method.
- **Python module globals persist across revisits (CHU-24).** `GUIScript::LoadScript` imports through
  the module cache (`GUIScript.cpp:13299`), so module-scope state such as CSound's `SoundIndex` survives
  a reopen. Only what the `.py` resets in `OnLoad` is reset in `onLoad`. The converse also holds: a
  Python function local (CharGen9's `SaveBio` `BioData`) stays local in the port.

## 2026-12-09 — r2230: CHU window logic review, pass 3

Eleven scripts that had only earlier audits were walked against their `.py` sources: Start, StartOpt,
DemoEnd, LoadScreen, GUISONGS, GUIMOVIE, GUIWORLD, LUHLASelection, Console, TextScreen and BG2 GUILOAD.
The inventory now stands at 67 walked, 10 prior-only and 16 PST out of scope. Four rows were fixed
(CHU-28 to CHU-31) and one stays open (CHU-32). Decisions:

- **A mock may not define an engine API the engine lacks (CHU-28).** DemoEnd read `table.getValue`,
  which `core/Table` never had, and its test passed because the mock table defined it. Every slide
  was blank on real data. The test now builds a real `core/Table`, and mock buttons borrow
  `Button.prototype.makeEscape`/`makeDefault`. Rule: a mock records calls, but the methods it stands
  in for come from the real class.
- **`Button_SetPicture` has one home (CHU-29).** The binding's body is exported as `buttonSetPicture`
  from `plugins/GUIScript/GUIScript.js`, and GUI scripts pass the **script svc** as `gs`, the same
  object `installPythonBindings` hands every binding. `svc.gs` is a different facade without the
  picture accessors (`getImage`/`getMosaic` live on the script svc, boot.js `guiScriptSvc`). The three
  older copies in CharGenCommon, GUIPortraitCommon and PartyReform fall back to `getAnySprite`, so
  folding them in is left open (CHU-32) until each site is checked against real data.
- **`SetStatus(ENABLED)` is `SetState(UNPRESSED)`, not `setDisabled(false)` (CHU-30).** The binding
  maps a button's status to its state (`GUIScript.cpp:1772–1795`). Clearing only the disabled bit
  leaves a stale state behind.
- **`MakeDefault`/`MakeEscape` are called, not inlined (CHU-31).** `Button.makeDefault`/`makeEscape`
  port `GUIClasses.py:346–350`. An inlined `setHotKey` drifts: two sites had dropped the `0, false`
  arguments.
- **LUHLASelection's merged structure is accepted.** It folds five upstream handlers into
  `openHLAWindow` but matches upstream's behaviour step by step. Splitting it back into upstream's
  function names is a refactor with no behaviour change, so it is left for a structural pass.
- **BG2 GUILOAD's async load handling is the filesystem boundary.** A save loads through the async
  filesystem seam, so the window disables its rows while the load is pending and restores them if
  the load fails. Upstream's steps and their order are unchanged.

## 2026-12-09 — r2231: CHU-32, the last `Button_SetPicture` copies fold onto `buttonSetPicture`

CharGenCommon, GUIPortraitCommon and PartyReform each carried their own `Button_SetPicture`. They now
call the shared `buttonSetPicture` (`GUIScript.cpp:3371–3399`) with the script svc. Decisions:

- **`SpriteFromPy` reads only `ImageMgr` plugins (`PythonConversions.cpp:94–107`).** The portrait and
  party-reform copies fell back to `GameData.getAnySprite`, which tries a BAM first. A BAM is an
  `AnimationMgr`, never an `ImageMgr`, so that fallback was not upstream's lookup; it is gone.
- **Checked against real data before the fold.** In the BG2:EE `chitin.key` every `NOPORT*` default
  is a BMP with no BAM of the same name, and the old BAM fallback only ran after the BMP lookup
  missed, so no portrait changes resolution. The probe stays in `grb-tmp/key-lookup.mjs`.
- **PartyReform hands the binding both arguments.** `Button.SetPicture (portrait["Sprite"],
"NOPORTSM")` (`PartyReform.py:56–58`) is now passed through as-is: a sprite passes through
  `SpriteFromPy`, and a missing one falls to the resref.
- **Test fakes supply the real seam.** The portrait-window test fed pictures through
  `gameData.getAnySprite`; it now supplies `svc.getImage`, the seam `spriteFromPy` reads.

## 2026-12-09 — r2232: CHU window logic review, pass 4

The last ten prior-only scripts were reviewed. iwd2/Enemy, iwd2/Abilities, iwd2/CharOverview and
Container were read line by line against their `.py` sources. CharGenCommon, DualClass,
GUICommonWindows, GUIPortraitCommon, LevelUp and MenuWindow went through a function inventory and six
bug-class sweeps (method record in the audit's "Pass 4" section), not a line-by-line read. Twelve rows
were fixed (CHU-33 to CHU-40, CHU-42 to CHU-45) and one PST row stays open (CHU-41). Decisions:

- **Scripts call the binding, not a guessed control method.** The engine TextArea has `appendText`
  and `clearText`, not `append`/`clear`; a View has `Frame()`, `setFrame()` and `setFrameSize()`, not
  `getFrame`/`setPos`/`setSize`. Each GUIClasses wrapper is a binding (`TextArea_Append`,
  `View_GetFrame`, `Control_SetText`) or a frame change (`SetPos`/`SetSize` are `SetFrame` with one
  half kept, GUIClasses.py:112–122). Optional chaining had turned the missing methods into silent
  no-ops: the IWD2 overview and record sheet were empty, and BG2's identify feedback never reached
  `MsgSys` (CHU-34).
- **`Table.GetValue` is `tableGetValue`, never `queryField`.** `queryField(row, col)` returns the raw
  cell and ignores a third argument; `GetValue`'s number/strref/stat conversion lives in
  `tableGetValue` (GUIScript.cpp:632–660). Passing a GTV type to `queryField` silently did nothing
  (CHU-42, CHU-43).
- **`GetPlayerStat` (the binding) for ids; `getPlayerStat` (the seam) only for actors.** The binding
  resolves a party id or an actor; the camelCase seam takes an actor and throws on an id (CHU-33).
- **Upstream quirks stay.** `if AlignName:` hides a row-0 alignment, and `'%+d' % (abl / 2 - 5)`
  truncates a float, so 9 reads `+0` and 7 reads `-1`. Both are kept and pinned (r1935 precedent).
- **Test fakes carry the real API.** Every recurring finding of this review traced back to a fake
  that defined a method the real class lacks. Fakes touched here use the real method names, borrow
  `Button.prototype` helpers, or route through the real `PY_BINDINGS` entry. The Enemy fake's
  camelCase `getPlayerStat` now throws on a party id, as the real seam does, and fails three tests
  without the fix. The sweep probes are in `grb-tmp/` (`svc-name-sweep.mjs`, `gui-method-sweep2.mjs`).

## 2026-12-09 — r2233: CHU window logic review, pass 5

The six scripts pass 4 had only swept (MenuWindow, GUICommonWindows, LevelUp, DualClass,
CharGenCommon, GUIPortraitCommon) were read line by line; six rows were fixed (CHU-46 to CHU-51).
Every non-PST CHU script has now been walked line by line. Decisions:

- **`Button_SetPicture(None, default)` clears and never tries the default** (GUIScript.cpp:3380–3382).
  An empty portrait holder reaches Python as `None` (PythonConversions.h:53–60, :88), so a
  portraitless PC's portrait button is blank upstream; only a picture that fails to load (a missing
  resref, `""`) falls back. `buttonSetPicture` now treats `null`/`undefined` as `None`. This
  reverses the r2231 PartyReform pin, the r1720 binding pin and the HUD records pin, which had encoded "null takes the
  default"; both are rewritten with the reason. Callers that upstream feeds `""` (GUIREC with no PC,
  `GUIREC.py:122`) now pass `""`.
- **`buttonSetPicture` takes the script `svc`, not `svc.gs`.** `getImage` (SpriteFromPy's ImageMgr
  lookup, boot.js:6256) lives on `guiScriptSvc`; the module facade `svc.gs` lacks it, so a resref
  default handed through `svc.gs` could never resolve. Every caller now passes `svc`, as r2231's did.
- **A deleting `RemoveSubview` also drops the scripting aliases.** `RemoveSubview(view, True)` is
  `RemoveView` with delete (GUIClasses.py:160–161, GUIScript.cpp:1944–1949); the port mirrors it
  with `removeFromSuperview()` plus `clearScriptingRefs()` (~View, View.cpp:35–47). Detaching alone
  left IWD2's `MsgSys` 1 alias pointing at a dead view (CHU-47).
- **LevelUp's HLA flags quirk is kept.** `SetFlags(IE_GUI_BUTTON_DISABLED, OP_OR)` ORs the state
  constant 3 into the flags (NO_IMAGE|PICTURE), blanking the HLA button when there are no picks;
  pinned on real BG2:EE data (r1935 precedent, CHU-48).
- **Python `str.rstrip(chars)` takes a set.** `rstrip("[ms]")` strips `[`, `m`, `s` and `]`; the
  r1620 pin that said `]` survives was wrong and is corrected (CHU-50).
- **CHU-41 closed early.** The PST portrait window read party ids through the actor-only
  `getPlayerStat` (the CHU-33 class). PST is not the active target, but the fix is the same
  one-name change, so it landed with pass 5 rather than waiting; no CHU row remains open.
- **The PST scripts got the same sweeps** (CHU-52 to CHU-54): strrefs handed to a control's own
  `setText`, Dak'kon's blade upgrade reading the global ID that Actions.cpp passes through actor-only
  seams, and a portrait read through `getAnySprite`. Rule kept from pass 4: a script calls the
  `GemRB.*` binding upstream calls (`Control_SetText`, `GetPlayerStat`, `CreateItem`,
  `Button_SetPicture`), never a camelCase seam that only accepts the port's own object shapes.

## 2026-12-09 — r2234: CHU window logic review, pass 6 (PST walk begins)

Every PST script was walked (GUIREC last, pass 7), then the 2DA-read class was swept over every script (pass 8); then the facade census (pass 9) and the host-shadow census (pass 10); fifteen rows fixed (CHU-55 to CHU-69), then the LoadWindow diff (pass 12, CHU-70/71). Decisions:

- **A seam the real svc lacks is a bug even when the fake has it.** pst/LoadScreen called
  `svc.getPicture`, which guiScriptSvc does not define, so the skull never lit on a real boot.
  Pictures go through `buttonSetPicture(svc, …)`; test fakes answer `getImage`, the name the
  real svc carries.
- **A number handed to `SetText`/`SetTooltip` is a strref** (Control_SetText, View_SetTooltip).
  A control's own `setText`/`setTooltip` stores whatever it gets, so script ports resolve the
  strref first (`svc.Control_SetText`, `setViewTooltip`, `getString`).
- **`GameGetSelectedPCSingle` is a slot upstream; the seam returns the actor.** pst/PortraitWindow
  compares `pc.InParty` to the button's slot. The fake returned a number and hid the NaN compare.
- **No hand-rolled SpriteFromPy copies remain in `pst/`.** The three left (journal beast picture,
  NewLife photo, records portrait) fold onto `buttonSetPicture`, completing CHU-32's fold.
- **`SetOptions(list, varname, val)` is two calls.** GUIClasses.py:300–303 runs
  `TextArea_SetOptions` and then `SetVarAssoc(varname, val)`; port callers do both
  (`textAreaSetOptions` + `controlSetVarAssoc`). A `-1` value is stored as the ieDword
  0xFFFFFFFF (CHU-62).
- **`""` is not `None` for SetPicture.** A script value that upstream passes as an empty string
  stays `""`, so the load failure is logged as upstream does (CHU-60).
- **Read a 2DA cell the way the script reads it.** `Table.GetValue` answers an int for a numeric
  cell and the resolved string for GTV_REF; `queryField` is raw text. Script ports call
  `tableGetValue(table, row, col[, type, getString])` wherever upstream calls GetValue, so a
  strref cell never reaches a label as digits (CHU-62, CHU-63). GTV_STR stays text, even when
  the cell is a strref (pst/GUIREC.py:198 prints the digits upstream; kept).
- **Script fakes must not grow methods the real objects lack.** `setSprites` on a control and
  `LoadSymbol` on the svc existed only in the r2039 fakes; Button_SetSprites and LoadSymbol are
  bindings. The facade's IDS adapter now carries `getValue` (CHU-64).
- **Test tables answer text.** A fake 2DA whose `queryField` returns numbers hides the CHU-65
  class (`1 + "4"`); new pins use the real `Table` and load CommonTables through
  `loadCommonTables`, never an unread global.
- **Work a GUI script does upstream belongs on the script facade, not the host bag.** The
  level-up preparation and the dual-class switch are LevelUp.py/DualClass.py logic; the port
  runs them in core/, and `guiScriptSvc()` now carries the seams (one definition with the
  engine object). The host's copies, its `canDualClass`, its `locateActor` hover and its
  `getSingleSelection` stand-ins were deleted; the r2066 census (empty allowlist) forbids a
  script reading a host-only name, even as a fallback (CHU-66, CHU-67, rule 13).
- **A host bag may not shadow a facade binding with its own copy.** `{...facade, ...host}` lets a
  host member silently replace a ported law; the HUD bag's item-drop copy added gates upstream
  lacks (CHU-68). `apps/game/r2234-hud-shadow.test.js` keeps the shadows to an allowlist of
  identical reads.
- **The selection setters take what the getters give.** The port's GameGetSelectedPCSingle and
  GameGetFirstSelectedPC answer actors (a standing deviation), so GameSelectPCSingle accepts an
  actor or a slot, and slot arithmetic reads `InParty` (CHU-69).
- **A shared script's per-game tables are ported as tables.** GUISTORE.py swaps whole
  `windowIDs`/`strrefs`/`storebams` tuples per game; the port keeps them as
  `storeWindowIDs`/`storeStrrefs` and the footer's per-family branches. Literals copied from one
  column are a rule-15 bug (CHU-71). A same-named upstream body is not assumed to be a
  duplicate: GUIOPT.OpenMovieWindow differs from GUIMOVIE.OnLoad in window, alias and modality
  (CHU-70).
- **Game-branch numbers are a mechanical check.** A number inside an upstream `GameCheck.Is*()`
  branch that the port module never mentions is almost always a dropped branch (5 of 7 in pass
  13, CHU-72). Tests that only exercise one family's strrefs under another family's game type
  pin the bug instead of the law; four such pins were corrected in passes 12–13.
- **BG:EE runs the bg2 script pack, so bg2 modules must not refuse it.** A guard like
  `isBG2OrEE` at a bg2 module's entry is a rule-15 bug when upstream branches on IsBGEE inside
  (CHU-73). BG1 and IWD1 stay out of target. Their unported folders and four shared-module
  branches are listed in the CHU audit rather than ported now.
- **A ported helper that nothing calls is a missing dispatch arm.** SetOffHandButton existed
  while SetupActionButton had no ACT_OFFHAND branch (CHU-77). When a body is ported, its
  upstream call site is ported in the same change.
